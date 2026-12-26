// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.72.0, cash batches (auto-linking, option 4), in Bank vs app, in their own card. An admin who pays members' cash in at the bank
// ticks those cash payments here first. The app gives a short code (CB-1001) and the total; the admin types the code as the deposit's
// reference at the bank. When the statement shows the code and exactly the total, the app ties that line to all the batch's payments
// by itself. A line with exactly the total but no code is only likely: one admin asks, a different full admin approves. A batch can
// be changed until it is tied, or deleted, with a reason; everything is in the activity log. No money moves. Full admins only.
// 2.90.0: a page of its own, Money > Cash paid in together (it was at the end of Bank vs app).
// The HTML builders are pure (the unit tests read them); wireCash talks to the server.
import { esc } from './format.js';
import { rr, day } from './bankfix.js';
import { S, $ } from './state.js';
import { run, toast, sentToSecond, view, backMoney, loading } from './shell.js';
import { askSure, askText } from './todoitems.js';

/** What the reference at the bank must be: the code without the dash ("CB1001"), which banks always accept. */
export const refOf = (no) => String(no || '').replace('-', '');
const today = () => new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10);

/** Where a batch stands, in a few plain words. */
export function stateOf(b) {
  if (b.status === 'tied') return b.tie && b.tie.how === 'app' ? 'Tied by the app ✓' : 'Tied ✓';
  if (b.status === 'deleted') return 'Deleted';
  if (b.certain) return 'On the statement: the app ties it tonight, or tap Tie now in Bank and fixes';
  if ((b.waiting || []).length) return `On the statement: tied once ${b.waiting[0].nos.join(', ')} ${b.waiting[0].nos.length === 1 ? 'is' : 'are'} confirmed`;
  if ((b.likely || []).length) return 'A line looks like it (no code): ask a second admin';
  if ((b.issues || []).length) return b.issues[0];
  return 'Waiting for the statement';
}

/** One batch, compact: code, total, payments, day, where it stands, and its small buttons. */
export function batchHtml(b) {
  const open = b.status === 'open';
  const likely = (b.likely || [])[0];
  return `<div class="bgrow mrow nt cbrow" data-cb="${esc(b.no)}"><div class="mbody"><p class="mhead"><span><b class="cbcode">${esc(b.no)}</b> · ${b.payNos.length} ${b.payNos.length === 1 ? 'payment' : 'payments'} · <span class="nw">${esc(day(b.day))}</span></span><b class="amt">${rr(b.total)}</b></p>
    <p class="mwhy">${b.status === 'tied' ? `<span class="chip ok">${esc(stateOf(b))}</span>` : esc(stateOf(b))}</p>${likely ? `<p class="muted mdesc">Bank: ${rr(likely.bank)} on ${esc(day(likely.d))}. ${esc(likely.why)}</p>` : ''}
    ${open ? `${likely ? `<button class="btn" type="button" data-cbask="${esc(b.no)}">Ask a second admin to tie it</button>` : ''}<div class="mcact mlinks"><button class="link inl" type="button" data-cbedit="${esc(b.no)}">Change</button><button class="link inl" type="button" data-cbdel="${esc(b.no)}">Delete</button></div>` : ''}</div></div>`;
}

/** The card: one main button, then the open batches and the last few tied ones. */
export function cashHtml(r) {
  const open = r.batches.filter((b) => b.status === 'open'), done = r.batches.filter((b) => b.status === 'tied').slice(0, 5);
  const free = r.cash.filter((p) => !p.batch).length;
  return `<details class="card fold" id="cb-card"${open.length ? ' open' : ''}><summary><span class="fold-t"><h2>Cash batches</h2><small class="muted">${open.length} open · ${free} cash ${free === 1 ? 'payment' : 'payments'} not in a batch</small></span></summary>
    <button class="btn" type="button" id="cb-new"${free ? '' : ' disabled'}>Make a cash batch</button>
    <div id="cb-pick"></div>
    ${open.map(batchHtml).join('')}${done.length ? `<details><summary>Tied (${done.length})</summary>${done.map(batchHtml).join('')}</details>` : ''}
    <details><summary>How this works</summary><ol class="steps"><li>Before you pay members' cash in at the bank, tap Make a cash batch and tick the cash payments you are paying in.</li>
    <li>The app gives a code, like CB-1001, and the total. Pay in exactly that total, and type the code without the dash (CB1001) as the reference.</li>
    <li>When the statement is saved, the app ties the line with that code and total to all the batch's payments. No money moves.</li>
    <li>Forgot the code? A line with exactly the total, within 3 days, is shown here: tap Ask to tie, and a different full admin approves.</li>
    <li>Wrong payments ticked? Change the batch, or Delete it, with a reason, until it is tied.</li></ol></details></details>`;
}

/** The tick list of cash payments (those already in another batch are left out). */
export function pickHtml(r, mine = null) {
  const pays = r.cash.filter((p) => !p.batch || (mine && p.batch === mine.no));
  const have = new Set(mine ? mine.payNos : []);
  return `<div class="card cbpick"><h2 style="margin-top:0">${mine ? `Change ${esc(mine.no)}` : 'Tick the cash you are paying in'}</h2>
    ${pays.length ? pays.map((p) => `<label class="bgtie"><input type="checkbox" data-cbp="${esc(p.no)}" data-amt="${p.amount}"${have.has(p.no) ? ' checked' : ''}><span class="mbody"><span class="mhead"><span><b class="nw">${esc(p.no)}</b> · <span class="nw">${esc(p.bp)}</span></span><b class="amt">${rr(p.amount)}</b></span><span class="muted mdesc">${esc(day(p.paidOn))}${p.status === 'to-check' ? ' · waiting for a check' : ''}</span></span></label>`).join('') : '<p class="muted">No cash payments to pay in.</p>'}
    <label for="cb-day">Day you pay it in at the bank</label><input id="cb-day" type="date" value="${esc(mine ? mine.day : today())}" max="${today()}">
    <p class="bgbig" id="cb-total">R0.00</p>
    <button class="btn" type="button" id="cb-save" disabled>${mine ? 'Save the change' : 'Make the batch'}</button><button class="link" type="button" id="cb-cancel">Cancel</button></div>`;
}

/** What the admin sees once a batch is made: the code, big, and what to type at the bank. */
export const madeHtml = (b) => `<div class="card ok cbmade" role="status"><p class="muted">Your batch code</p><p class="bgbig cbcode">${esc(b.no)}</p>
  <p>Pay in exactly <b>${rr(b.total)}</b> and type <b>${esc(refOf(b.no))}</b> as the reference.</p><button class="btn alt" type="button" data-copy="${esc(refOf(b.no))}" id="cb-copy">Copy ${esc(refOf(b.no))}</button></div>`;

/** Money > Cash paid in together. */
export function cashView() {
  view(`<section>${backMoney()}<h1>Cash paid in together</h1><div id="bg-cash">${loading()}</div></section>`);
  S.cur = 'cash';
  return paintCash();
}
export async function paintCash(again) {
  const box = $('bg-cash');
  if (!box) return;
  let r;
  try { r = await run('adminCashBatches', {}, false); } catch (e) { box.innerHTML = `<p class="msg err">Cash batches: ${esc(e.message)}</p>`; return; }
  if (!$('bg-cash')) return;
  box.innerHTML = cashHtml(r);
  wireCash(r, again || (() => paintCash()));
}

function wireCash(r, again) {
  const box = $('bg-cash'), byNo = new Map(r.batches.map((b) => [b.no, b]));
  const pick = (mine) => {
    $('cb-pick').innerHTML = pickHtml(r, mine);
    const ticks = [...$('cb-pick').querySelectorAll('[data-cbp]')];
    const sum = () => { const on = ticks.filter((t) => t.checked); $('cb-total').textContent = `${on.length} ${on.length === 1 ? 'payment' : 'payments'} · ${rr(on.reduce((a, t) => a + Number(t.dataset.amt), 0))}`; $('cb-save').disabled = !on.length; return on.map((t) => t.dataset.cbp); };
    ticks.forEach((t) => { t.onchange = sum; }); sum();
    $('cb-cancel').onclick = () => { $('cb-pick').innerHTML = ''; };
    $('cb-save').onclick = async () => {
      const payNos = sum(), d = $('cb-day').value;
      if (!mine) {
        run('adminCashBatch', { op: 'make', payNos, day: d }, 'Saving…').then((x) => {
          $('cb-pick').innerHTML = madeHtml(x.batch);
          $('cb-copy').onclick = () => navigator.clipboard.writeText(refOf(x.batch.no)).then(() => toast('Copied.'), () => toast('Could not copy: write it down.', 'err'));
        }, (e) => toast(e.message, 'err'));
        return;
      }
      const reason = await askText(`Change ${mine.no}?`, { label: 'Why? (kept in the activity log)', ok: 'Save the change' });
      if (!reason) return;
      run('adminCashBatch', { op: 'edit', no: mine.no, payNos, day: d, reason }, 'Saving…').then(() => { toast('Changed.'); again(); }, (e) => toast(e.message, 'err'));
    };
  };
  if ($('cb-new')) $('cb-new').onclick = () => pick(null);
  box.querySelectorAll('[data-cbedit]').forEach((b) => { b.onclick = () => pick(byNo.get(b.dataset.cbedit)); });
  box.querySelectorAll('[data-cbdel]').forEach((b) => { b.onclick = async () => {
    const x = byNo.get(b.dataset.cbdel); if (!x) return;
    const reason = await askText(`Delete ${x.no}?`, { label: `${rr(x.total)}, ${x.payNos.length} payments. The batch is kept in the log, and its payments can go in another batch. Why?`, ok: 'Delete it' });
    if (!reason) return;
    run('adminCashBatch', { op: 'delete', no: x.no, reason }, 'Saving…').then(() => { toast('Deleted.'); again(); }, (e) => toast(e.message, 'err'));
  }; });
  box.querySelectorAll('[data-cbask]').forEach((b) => { b.onclick = async () => {
    const x = byNo.get(b.dataset.cbask), l = x && (x.likely || [])[0]; if (!l) return;
    if (!(await askSure(`Tie the ${rr(l.bank)} line of ${day(l.d)} to ${x.no} (${x.payNos.length} payments)? It has no code, so a different full admin approves. No money moves.`, 'Ask to tie'))) return;
    run('adminCashBatch', { op: 'ask', no: x.no, key: l.key, reason: `Cash batch ${x.no}: the line is exactly its total` }, 'Sending…').then((a) => { if (!sentToSecond(a)) toast('Sent.'); again(); }, (e) => toast(e.message, 'err'));
  }; });
}

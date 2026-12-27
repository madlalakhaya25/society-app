// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.101.0, Joining fees groups (Money, Bank and fixes): the bank deposits of before 1 December 2026 that show no payer, kept together with
// the joining fees that have no bank line, under one name. Nothing says which deposit paid which member: that is not known. Records only:
// no money moves. One full admin asks, a different full admin approves (Approvals). A deposit and a payment can be taken out at any time,
// the same way, and then tied to each other. What the deposits do not cover is always said, and stays on the list. Full admins only.
// The server decides what fits and checks everything again (its lib/joinfees.js); the sum here is the same one (a unit test compares them).
// The HTML builders and the sum are pure (the unit tests read them); wire() talks to the server.
import { esc } from './format.js';
import { rand } from './fmt.js';
import { rr, day } from './bankfix.js';
import { S, $ } from './state.js';
import { run, toast, sentToSecond, view, back, loading, readFailed } from './shell.js';
import { askText } from './todoitems.js';
import { tickBarHtml, wireTicks } from './ticks.js';

const many = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
const R = (cents) => rand(cents / 100);
/** The sum in words, of rows as the server sends them (lines: { amount, holds }, pays: { amount }, in cents). fee: the joining fee, in cents. */
export function sumLine(lines, pays, fee) {
  const add = (l, k) => l.reduce((t, x) => t + x[k], 0), held = add(lines, 'holds'), short = pays.length - held;
  const gap = short > 0 ? `At least ${many(short, 'fee')} (${R(short * fee)}) ${short === 1 ? 'is' : 'are'} not covered by these deposits.`
    : short < 0 ? `At least ${many(-short, 'fee')} (${R(-short * fee)}) in these deposits ${short === -1 ? 'is' : 'are'} not in the app.` : 'These deposits can hold all of these fees.';
  return `${many(lines.length, 'deposit')}, ${R(add(lines, 'amount'))}. ${many(pays.length, 'joining fee')}, ${R(add(pays, 'amount'))}. ${gap}`;
}
const lineTop = (l) => `<span class="mhead"><span><b class="nw">${esc(day(l.d))}</b>${l.holds > 1 ? ` · <span class="nw">${l.holds} fees</span>` : ''}</span><b class="amt">${rr(l.amount)}</b></span><span class="muted mdesc">${esc(l.desc)}</span>`;
const payTop = (p, link) => `<span class="mhead"><span><b class="nw">${esc(p.no)}</b> · ${link ? `<button class="link inl nw" type="button" data-bp="${esc(p.bp)}">${esc(p.bp)}</button>` : `<span class="nw">${esc(p.bp)}</span>`}</span><b class="amt">${rr(p.amount)}</b></span><span class="muted mdesc">${esc(day(p.paidOn))}${p.method ? ` · ${esc(p.method)}` : ''}</span>`;
const lists = (g) => `<details><summary>Deposits (${g.lines.length})</summary>${g.lines.map((l) => `<div class="bgtie"><span class="mbody">${lineTop(l)}</span></div>`).join('')}</details>
    <details><summary>Joining fees (${g.pays.length})</summary>${g.pays.map((p) => `<div class="bgtie"><span class="mbody">${payTop(p, true)}</span></div>`).join('')}</details>`;

/** One group: its name, the honest sum, what is in it, and its buttons. ask: a request about it that waits for a second admin. */
export function groupCard(g, ask = null) {
  const open = g.sum.short || g.sum.over;
  return `<div class="card jfgroup" data-jf="${esc(g.no)}"><h2 style="margin-top:0">${esc(g.name)}</h2><p class="muted"><span class="nw">${esc(g.no)}</span> · <span class="nw">${esc(day(g.from))}</span> to <span class="nw">${esc(day(g.to))}</span></p>
    <p class="msg ${open ? 'warn' : 'ok'}">${esc(g.words)}</p>${g.over ? `<p class="muted">${esc(g.over)}</p>` : ''}
    ${g.sum.short ? '<p>Ask the members in this group for a slip, or ask the admin who recorded it.</p>' : ''}
    ${lists(g)}
    ${ask ? `<p class="muted">${esc(ask.op === 'undo' ? 'Undoing it' : 'A change')} waits for a second admin (${esc(ask.fix)}).</p>` : `<button class="btn alt" type="button" data-jfedit="${esc(g.no)}">Add or take out</button><div class="mcact mlinks"><button class="link inl" type="button" data-jfundo="${esc(g.no)}">Undo this group</button></div>`}</div>`;
}
/** A new group that waits for a second admin. */
const waitCard = (w) => `<div class="card"><h2 style="margin-top:0">${esc(w.name)}</h2><p><span class="chip info">Waits for a second admin</span></p><p>${esc(w.words)}</p><p class="muted">Asked by ${esc(w.by)} (${esc(w.fix)}). ${w.mine ? 'A different full admin approves it in Approvals.' : 'Approve it in Approvals.'}</p>${lists(w)}
    <button class="btn alt" type="button" data-go="inbox">Open Approvals</button></div>`;

/** The page: how it works, the groups, those that wait, and the button for a new one. */
export function pageHtml(r) {
  const on = r.groups.filter((g) => g.status === 'on'), gone = r.groups.filter((g) => g.status !== 'on'), fresh = r.waiting.filter((w) => w.op === 'make'), can = r.free.lines.length && r.free.pays.length;
  return `<div class="card"><p style="margin-top:0">Some deposits of before 1 December 2026 show no payer, and some joining fees have no bank line. Put them in one group here. Nobody has to guess which deposit is whose.</p>
    <p class="muted">No money moves, and members see nothing. It is not proof that one payment is in the bank. A different full admin approves.</p>
    ${can ? `<button class="btn" type="button" id="jf-new"${fresh.length ? ' disabled' : ''}>Make a group</button>${fresh.length ? '<p class="muted">Decide the group that waits first.</p>' : ''}` : '<p class="muted">Nothing more fits in a group now.</p>'}</div>
    <div id="jf-pick"></div>${fresh.map(waitCard).join('')}${on.map((g) => groupCard(g, r.waiting.find((w) => w.no === g.no))).join('')}
    ${gone.length ? `<details class="card fold"><summary><h2>Undone (${gone.length})</h2></summary>${gone.map((g) => `<p><span class="nw">${esc(g.no)}</span> · ${esc(g.name)}</p>`).join('')}</details>` : ''}
    <details class="card fold"><summary><h2>How this works</h2></summary><ol class="steps"><li>Tap Make a group. The deposits and joining fees that fit are ticked. Untick any that do not belong.</li>
    <li>The app says how many joining fees the deposits can hold. A deposit of ${R(r.fee)} or ${R(r.fee + 500)} is one fee; ${R(r.fee * 2)} to ${R(r.fee * 2 + 1000)} is two.</li>
    <li>What is not covered stays on the list in Bank and fixes, with the BP numbers to ask.</li>
    <li>Found out who paid a deposit? Take that deposit and that payment out of the group. Then tie them in Bank and fixes.</li></ol></details>`;
}

/** The form: the name, the dates, and the two tick lists. g: the group being changed (its own rows are first, and ticked). */
export function formHtml(r, g = null) {
  const lines = [...(g ? g.lines.map((x) => ({ ...x, tick: true })) : []), ...r.free.lines.map((x) => ({ ...x, tick: x.tick && !g }))], pays = [...(g ? g.pays.map((x) => ({ ...x, tick: true })) : []), ...r.free.pays.map((x) => ({ ...x, tick: x.tick && !g }))];
  const row = (kind, id, d, x, top) => `<label class="bgtie" data-jfd="${esc(d)}"><input type="checkbox" data-jf${kind}="${esc(id)}"${x.tick ? ' checked' : ''}${x.off ? ' disabled data-off="1"' : ''}><span class="mbody">${top}${x.hint ? `<span class="muted mdesc">${esc(x.hint)}</span>` : ''}</span></label>`;
  return `<div class="card cbpick jfpick"><h2 style="margin-top:0">${g ? `Change ${esc(g.no)}` : 'A new group'}</h2>
    <label for="jf-name">Name</label><input id="jf-name" type="text" maxlength="60" value="${esc(g ? g.name : 'November 2026 joining fees')}">
    <label for="jf-from">First day</label><input id="jf-from" type="date" value="${esc(g ? g.from : '2026-11-01')}" max="${esc(r.last)}">
    <label for="jf-to">Last day</label><input id="jf-to" type="date" value="${esc(g ? g.to : r.last)}" max="${esc(r.last)}">
    <h3>Deposits in the bank</h3><div id="jf-lines">${tickBarHtml('jfl', lines.length)}${lines.map((l) => row('l', l.key, l.d, l, lineTop(l))).join('')}</div>
    <h3>Joining fees in the app</h3><div id="jf-pays">${tickBarHtml('jfp', pays.length)}${pays.map((p) => row('p', p.no, p.paidOn, p, payTop(p))).join('')}</div>
    <p class="msg" id="jf-sum" role="status" aria-live="polite"></p>
    <button class="btn" type="button" id="jf-save" disabled>${g ? 'Ask to change it' : 'Ask to make this group'}</button><div class="mcact mlinks"><button class="link inl" type="button" id="jf-cancel">Cancel</button></div></div>`;
}

/** Money, Bank and fixes, Joining fees groups. */
export function joinFeesView() {
  view(`<section>${back('bankgap', 'Bank and fixes')}<h1>Joining fees groups</h1><div id="jf-out">${loading()}</div></section>`);
  S.cur = 'joinfees';
  return paint();
}
async function paint() {
  if (!$('jf-out')) return;
  let r;
  try { r = await run('adminJoinFees', {}, false); } catch (e) { if ($('jf-out')) readFailed($('jf-out'), e, paint); return; }
  if (!$('jf-out')) return;
  $('jf-out').innerHTML = pageHtml(r);
  wire(r);
}

function wire(r) {
  const box = $('jf-out'), byNo = new Map(r.groups.map((g) => [g.no, g]));
  const send = (data, words) => run('adminJoinFeesAsk', data, 'Sending…').then((a) => { if (!sentToSecond(a)) toast(words, 'done'); paint(); }, (e) => toast(e));
  const form = (g) => {
    const at = $('jf-pick');
    at.innerHTML = formHtml(r, g);
    const lineOf = new Map([...(g ? g.lines : []), ...r.free.lines].map((l) => [l.key, l])), payOf = new Map([...(g ? g.pays : []), ...r.free.pays].map((p) => [p.no, p]));
    // Only what is in the dates is on the list and in the sum.
    const on = (k) => [...at.querySelectorAll(`[data-jf${k}]`)].filter((c) => c.checked && !c.disabled).map((c) => c.dataset[`jf${k}`]);
    const sum = () => {
      const keys = on('l'), payNos = on('p'), ok = keys.length && payNos.length;
      $('jf-sum').textContent = ok ? sumLine(keys.map((k) => lineOf.get(k)), payNos.map((n) => payOf.get(n)), r.fee) : 'Tick at least one deposit and one joining fee.';
      $('jf-save').disabled = !ok;
      return { keys, payNos };
    };
    const dates = () => { const a = $('jf-from').value, b = $('jf-to').value; at.querySelectorAll('[data-jfd]').forEach((x) => { const out = !(x.dataset.jfd >= a && x.dataset.jfd <= b), c = x.querySelector('input'); x.classList.toggle('hide', out); c.disabled = out || !!c.dataset.off; }); drawL(); drawP(); };
    const drawL = wireTicks($('jf-lines'), 'jfl', '[data-jfl]', sum), drawP = wireTicks($('jf-pays'), 'jfp', '[data-jfp]', sum);
    $('jf-from').onchange = dates; $('jf-to').onchange = dates; dates();
    $('jf-cancel').onclick = () => { at.innerHTML = ''; };
    $('jf-save').onclick = async () => {
      const x = { ...sum(), name: $('jf-name').value, from: $('jf-from').value, to: $('jf-to').value };
      const reason = await askText(g ? `Change ${g.no}?` : 'Make this group?', { label: `${$('jf-sum').textContent} No money moves. Why?`, ok: 'Send it' });
      if (reason) send({ op: g ? 'change' : 'make', ...(g ? { no: g.no } : {}), ...x, reason }, g ? 'Changed.' : 'The group is made.');
    };
    at.scrollIntoView({ block: 'start' });
  };
  if ($('jf-new')) $('jf-new').onclick = () => form(null);
  box.querySelectorAll('[data-jfedit]').forEach((b) => { b.onclick = () => form(byNo.get(b.dataset.jfedit)); });
  box.querySelectorAll('[data-jfundo]').forEach((b) => { b.onclick = async () => {
    const g = byNo.get(b.dataset.jfundo); if (!g) return;
    const reason = await askText(`Undo ${g.no}?`, { label: `Its ${many(g.lines.length, 'deposit')} and ${many(g.pays.length, 'joining fee')} go back on the list, each by itself. No money moves. Why?`, ok: 'Send it' });
    if (reason) send({ op: 'undo', no: g.no, reason }, 'Undone.');
  }; });
}

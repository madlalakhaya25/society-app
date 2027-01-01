// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.91.1, "Reject several" (full admins): a fold under Payments to check, and under the pairs in Possible doubles, with a tick on each
// payment whose own Reject is there, one reason the member reads (the payreasons.js list, as on Reject), an optional note for the admins,
// and "Reject ticked". At most 25 a tap, sent in batches as Approvals sends them (apbatch.js): the server stops before its time runs out
// and the rest go in the next call; after a call that fails, To do is read again so the count is the true one (rejectrows.js).
// The server rejects each payment on its own, as the single Reject does (adminrejectmany.js); one it refuses says why on its own.
import { esc, R, fmtDate } from './format.js';
import { S, full } from './state.js';
import { run, toast, loadTodo } from './shell.js';
import { renderTodo, updateTitle, changedSince } from './todo.js';
import { checkingNow, askSure } from './todoitems.js';
import { PAY_REASONS, payReasonText } from './payreasons.js';
import { sendInBatches } from './apbatch.js';
import { BULK_MAX, payTicks, doubleTicks, tickProblem, rejectSummary } from './rejectrows.js';

const rowsOf = (kind) => (kind === 'dbl' ? doubleTicks(S.todo.doubles, { checking: checkingNow }) : payTicks(S.todo.payments, { checking: checkingNow }));
// The ticks: each payment's number with the amount that stood on its row (2.126.0): with another amount it is ticked again by the admin.
const ticked = { pay: new Map(), dbl: new Map() }, opened = { pay: false, dbl: false }; // kept while the list is drawn again

const goWord = (kind) => (kind === 'pay' ? 'Reject Ticked' : 'Reject ticked');
/** The fold, or '' (not a full admin, or fewer than two payments to tick). kind: 'pay' (Payments to check) or 'dbl' (Possible doubles). */
export function rejectBar(kind) {
  const rows = rowsOf(kind);
  if (!full() || rows.length < 2) return '';
  const keep = ticked[kind];
  for (const [k, amount] of [...keep]) if (!rows.some((r) => r.key === k && r.amount === amount)) keep.delete(k);
  // 2.91.1: the rows look like Approvals' (aprows.js, approvals.js rowHtml): the tick box, the payment and its amount, then the rest small.
  const line = (r) => `<div class="mrow apline"><label class="bgtick"><input type="checkbox" data-rjk="${esc(r.key)}" data-amt="${esc(r.amount)}" aria-label="Tick ${esc(r.no)}"${keep.has(r.key) ? ' checked' : ''}></label>
    <div class="mbody"><p class="mhead"><span>${esc(r.no)}${cap ? ',' : ' ·'} ${esc(r.bp)}</span><b class="amt">${esc(R(r.amount))}</b></p>${r.paidOn || r.pair ? `<p class="muted mdesc">${esc([r.paidOn ? `paid ${fmtDate(r.paidOn)}` : '', r.pair ? `same money as ${r.pair}` : ''].filter(Boolean).join(cap ? ', ' : ' · '))}</p>` : ''}</div></div>`;
  const first = kind === 'dbl' ? 'double' : '', cap = kind === 'pay'; // 2.126.0: the short labels of Payments to Check have capitals
  return `<details class="card fold rjm" data-rjm="${kind}"${opened[kind] ? ' open' : ''}><summary><h2>${cap ? 'Reject Several' : 'Reject several'}</h2></summary>
    <p class="muted">${kind === 'dbl' ? 'The waiting copy of each pair whose other payment is confirmed. ' : ''}Each one is rejected on its own, as with its own Reject: the member reads the reason you choose, and holds and money paid ahead are worked out the same way. At most ${BULK_MAX} a tap.</p>
    <div class="aplist rjrows"><div class="aptools"><div class="mlinks"><button class="link inl" type="button" data-rjall>Tick ${rows.length > BULK_MAX ? `${cap ? 'the First' : 'the first'} ${BULK_MAX}` : cap ? 'All' : 'all'}</button></div></div>${rows.map(line).join('')}</div>
    <label for="rjw-${kind}">Why? (the member reads this)</label><select id="rjw-${kind}"><option value="">${cap ? 'Choose One' : 'Choose one'}</option>${PAY_REASONS.map(([k, label]) => `<option value="${k}"${k === first ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select>
    <p class="muted" id="rjws-${kind}"></p>
    <label for="rjn-${kind}">Note for the admins (optional, no phone, ID or account numbers)</label><input id="rjn-${kind}" maxlength="120" autocomplete="off">
    <button class="btn bad" type="button" data-rjgo>${goWord(kind)} (${keep.size})</button></details>`;
}

/** Wires the fold drawn by rejectBar inside box. */
export function wireRejectBar(box, kind) {
  const f = box && box.querySelector(`[data-rjm="${kind}"]`);
  if (!f) return;
  const keep = ticked[kind], go = f.querySelector('[data-rjgo]'), why = f.querySelector(`#rjw-${kind}`), said = f.querySelector(`#rjws-${kind}`);
  f.ontoggle = () => { opened[kind] = f.open; };
  const count = () => { go.textContent = `${goWord(kind)} (${keep.size})`; };
  const show = () => { said.textContent = why.value ? `The member reads: "${payReasonText(why.value)}"` : 'The member reads one short sentence, in their language.'; };
  why.onchange = show; show();
  f.querySelectorAll('[data-rjk]').forEach((c) => { c.onchange = () => { if (c.checked) keep.set(c.dataset.rjk, Number(c.dataset.amt)); else keep.delete(c.dataset.rjk); count(); }; });
  f.querySelector('[data-rjall]').onclick = () => {
    keep.clear();
    [...f.querySelectorAll('[data-rjk]')].forEach((c, i) => { c.checked = i < BULK_MAX; if (c.checked) keep.set(c.dataset.rjk, Number(c.dataset.amt)); });
    count();
  };
  go.onclick = () => send(kind, why.value, f.querySelector(`#rjn-${kind}`).value);
}

/** What was ticked is not what waits now (another amount, or decided by another admin): said, nothing is rejected, and the list is drawn again. */
function changed(kind, seen) {
  const words = changedSince(seen, rowsOf(kind)); if (!words) return false;
  toast(`${words} Nothing was rejected.`, 'problem', { stay: true }); renderTodo(); return true;
}
async function send(kind, memberWhy, note) {
  if (document.getElementById('ask')) return;
  const seen = [...ticked[kind]].map(([no, amount]) => ({ no, amount })); // what the admin ticked: each number with the amount beside it
  const bad = tickProblem(seen.map((r) => r.no), memberWhy, note);
  if (bad) return toast(bad, 'hint');
  if (changed(kind, seen)) return;
  const rows = rowsOf(kind).filter((r) => ticked[kind].has(r.key));
  if (!(await askSure(`Reject ${rows.length} ${rows.length === 1 ? 'payment' : 'payments'}: ${rows.map((r) => `${r.no} (${R(r.amount)})`).join(', ')}? Each member reads: "${payReasonText(memberWhy)}"`, `Reject ${rows.length}`))) return;
  if (changed(kind, seen)) return;
  const pairs = Object.fromEntries(rows.filter((r) => r.pair).map((r) => [r.no, r.pair]));
  const out = await sendInBatches('reject', rows.map((r) => ({ key: r.key })), { step: BULK_MAX },
    (keys, text) => run('adminRejectPayments', { nos: keys, memberWhy, amounts: Object.fromEntries(seen.filter((r) => keys.includes(r.no)).map((r) => [r.no, r.amount])), ...(note ? { note } : {}), ...(Object.keys(pairs).length ? { pairs } : {}) }, text.replace(/^Turning down/, 'Rejecting')));
  let waitingNow = null;
  try { await loadTodo(); waitingNow = [...(S.todo.payments || []).map((p) => p.no), ...(S.todo.doubles || []).flatMap((x) => [x.a, x.b]).filter((p) => p && p.status === 'to-check').map((p) => p.no)]; } catch { /* the summary says it could not tell */ }
  const s = rejectSummary(out, waitingNow);
  for (const r of out.results.filter((x) => x.ok)) ticked[kind].delete(r.key);
  toast(s.bad.length ? `${s.text}\n${s.bad.join(' · ')}` : s.text, s.bad.length || out.stopped ? 'problem' : 'done');
  renderTodo(); updateTitle();
}

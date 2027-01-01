// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// "Approved by mistake?" on a support request (the server's callstop.js): before any money is paid to the family, one full admin asks to
// stop its contribution, a different full admin approves (To do, Needs your approval). What members paid becomes their money paid ahead,
// and the request needs more checks again. The server decides everything here again, and works out every amount.
import { esc, fmtDate, R } from './format.js';
import { $, S, full } from './state.js';
import { run, toast, sentToSecond, pageCheck, twoStep, shareWa, kv, readFailed } from './shell.js';
import { reasonHtml } from './reasons.js';

const members = (n) => `${n} ${Number(n) === 1 ? 'member' : 'members'}`;
/** The words for what moves: from the server's figures (adminStopCall see, or the fix's data). [[label, words]] */
export function stopRows(x) {
  return [['Paid for it', `${members(x.members || 0)}, ${R(x.total || 0)} in all`], ['Becomes money paid ahead', R(x.total || 0)],
    ...(x.givers ? [['Help to finish goes back', `${R(x.gifts)} to ${members(x.givers)}`]] : []), ...(x.pot ? [['Goes back to the boost pot', R(x.pot)]] : []),
    ...(x.waiting ? [['Payments still to check', `${x.waiting}: confirm them as usual. The money becomes money paid ahead`]] : [])];
}
/** On the card in Needs your approval. */
export const stopAsk = (x) => (x.kind === 'stopCall' ? stopRows(x.data || {}) : []);
/** Once it was approved (todoitems.js fixDoneNote): r is the server's answer. */
export const stopDone = (r) => `${r.callId} is stopped. ${r.done ? `${members(r.members)} got ${R(r.total)} back as money paid ahead${r.givers ? `, and ${R(r.gifts)} help to finish went back to ${members(r.givers)}` : ''}.` : 'Giving the money back is not finished yet: the app goes on by itself. Money shows how far it is.'} The request needs more checks now (Support requests). The text for the group is there too.`;
/** The WhatsApp text for the members' group: never the family's name, never why. */
export function stopText(id, soc = {}) {
  const site = String(soc.memberUrl || '').replace(/\/$/, '');
  return `${soc.name || 'Busizwe Phuthuma'}: Contribution ${id} was stopped. Nobody owes it any more, and nobody's support is on hold for it.\n\nIf you paid for it, your money is safe. It becomes your money paid ahead, once your payment is checked. It pays what you still owe first, then your next contribution. You do not need to do anything.\n\nIf you have not paid it yet, please do not send money for ${id}.${site ? `\n\nYou can see your money in the app: ${site}` : ''}\n\nThank you for your patience. Izandla Ziyagezana.`;
}
const textBtn = (id) => `<a class="btn wa" href="${esc(shareWa(stopText(id, S.soc || {})))}" target="_blank" rel="noopener">Tell the members' group</a>`;

/** The fold on an approved request whose contribution opened and nothing was paid to the family yet; '' when it is not offered. */
export function stopBox(x, i) {
  if (!full() || x.status !== 'approved' || !x.callId || (x.parts || []).length || (S.me.bp && x.bp === S.me.bp)) return '';
  return `<details class="card fold" data-cstop="${i}" data-no="${esc(x.no)}"><summary><h2>Approved by mistake?</h2></summary><p>Two full admins can stop ${esc(x.callId)} before any money is paid to the family. Do not pay the family meanwhile.</p>
    <p class="muted">What members paid for it becomes their money paid ahead. Nobody owes it any more, and nobody's support is on hold for it. The request then needs more checks: reject it, or approve it again.</p><div id="cs${i}-st"></div></details>`;
}
/** On a request that was stopped before and is still being checked. */
export function stoppedNote(x) {
  const s = ['pending', 'disputed'].includes(x.status) && (x.stops || []).slice(-1)[0];
  if (!s) return '';
  return `<div class="card infocard"><p><b>${esc(s.callId)} was stopped</b> on ${esc(fmtDate(s.at))} (${esc(s.by || '')}): ${esc(s.why || '')}</p><p class="muted">No money was paid to the family. What members paid for it is their money paid ahead. Phone the family, check the request again, then approve it (a new contribution opens) or reject it with a reason.</p>${textBtn(s.callId)}</div>`;
}
/** A stopped contribution under Money, Closed contributions. */
export function stoppedCard(c) {
  const s = c.stopped, stuck = s.stuck || [];
  return `<details class="card fold"><summary><span class="fold-t"><h2>${esc(c.id)}</h2> <span class="chip ${s.doneAt ? '' : 'warn'}" data-desc>${s.doneAt ? 'Stopped' : 'Stopped, not finished'}</span></span></summary>
    <p>Stopped on ${esc(fmtDate(s.at))} by two full admins, before any money was paid to the family. Nobody owes it.</p>${kv([['Request', s.no || c.requestNo || ''], ...stopRows(s)])}
    ${s.doneAt ? '' : `<p class="msg warn">Not finished yet. The app goes on by itself, within 15 minutes.${stuck.length ? ` Still to do: ${esc(stuck.map((y) => `${y.bp} (${y.why})`).join('; '))}.` : ''}</p>`}${textBtn(c.id)}</details>`;
}

/** Opened: what would move, or why it cannot be stopped now. Read from the server only when it is opened (low data). */
async function load(el, i, again) {
  const x = ((S.todo || {}).requests || []).find((r) => r.no === el.dataset.no), box = $(`cs${i}-st`); if (!x || !box) return;
  box.innerHTML = '<p class="muted">Loading…</p>';
  let r;
  try { r = await run('adminStopCall', { no: x.no, op: 'see' }, false); } catch (e) { delete el.dataset.on; readFailed(box, e, () => load(el, i, again), { sure: true }); return; }
  if (r.asked) { box.innerHTML = `<p class="msg ok">Already asked: ${esc(r.asked)}. A different full admin approves it in Approvals.</p>`; return; }
  if (r.block) { box.innerHTML = `<p class="msg warn">${esc(r.block)}</p>`; return; }
  box.innerHTML = `${kv(stopRows(r))}${reasonHtml(`cs${i}-r`, 'stopCall', { label: 'What went wrong? (only admins see this)' })}<button class="btn bad" type="button" id="cs${i}-go">Ask to stop ${esc(r.callId)}</button><p class="muted">Nothing changes until a different full admin approves it.</p>`;
  $(`cs${i}-go`).onclick = (ev) => { if (pageCheck([[`cs${i}-r`, 'reason', 'Choose what went wrong, or type it.']])) twoStep(ev.target, () => run('adminStopCall', { no: x.no, op: 'ask', reason: $(`cs${i}-r`).value }, 'Sending…').then((y) => { sentToSecond(y); again(); }, (e) => toast(e))); };
}
/** After the requests are drawn. again: draws them again. */
export function stopWire(root, again) {
  root.querySelectorAll('details[data-cstop]').forEach((d) => { d.addEventListener('toggle', () => { if (d.open && !d.dataset.on) { d.dataset.on = '1'; load(d, Number(d.dataset.cstop), again); } }); });
}

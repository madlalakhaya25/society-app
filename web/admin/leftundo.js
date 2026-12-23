// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// "Marked as left by mistake" on the member page (the server's leftundo.js): one full admin asks, a different full admin approves (To do,
// Needs your approval). It counts as if the member never left. The server decides everything here again.
import { esc, fmtDate, first, nameCase } from './format.js';
import { $, full } from './state.js';
import { run, toast, sentToSecond, pageCheck } from './shell.js';
import { reasonHtml } from './reasons.js';

/** The last time they were marked as left (the server's lastLeft): { leftAt, reason, back }, or null. */
export function wrongLeft(m) {
  const x = (m.pastLeaving || []).slice(-1)[0];
  if (m.status === 'left') return m.leftAt ? { leftAt: m.leftAt, reason: m.leftReason || '', back: null } : null;
  return m.status === 'active' && x && x.backAt && x.leftAt ? { leftAt: x.leftAt, reason: x.reason || '', back: x.backAt } : null;
}

/** The folded card, '' when there is nothing to undo. own: the admin's own membership. */
export function leftCard(m, own) {
  const x = full() && wrongLeft(m);
  if (!x) return '';
  const who = esc(first(m.name));
  return `<details class="card fold"><summary><h2>Marked as left by mistake?</h2></summary><p class="muted">Marked as left on ${esc(fmtDate(x.leftAt))}${x.reason ? ': ' + esc(x.reason) : ''}.${x.back ? ` Brought back on ${esc(fmtDate(x.back))}.` : ''}</p>
    <p>Only when it was our mistake and ${who} never left. It then counts as if they never left: no new 30 days, and a death in between is treated like any other.</p>
    <p class="muted">What ${who} owed stays owed. For a contribution they could not pay because of the mistake, they get 5 days from the day ${x.back ? 'they were brought back' : 'it is undone'}. If they really left, use Bring back.</p>
    ${reasonHtml('lu-r', 'leftUndo', { label: 'What went wrong?' })}<button class="btn" type="button" id="lu-go"${own ? ' disabled' : ''}>Ask to undo it</button><p class="muted">A different full admin approves it.</p></details>`;
}
export function leftWire(m, again) {
  if ($('lu-go')) $('lu-go').onclick = () => pageCheck([['lu-r', 'reason', 'Choose what went wrong, or type it.']])
    && run('adminLeftUndo', { bp: m.bp, reason: $('lu-r').value }, 'Sending…').then((r) => { sentToSecond(r); again(); }, (e) => toast(e.message, 'err'));
}
/** The name and the first reason on the card in Needs your approval (the summary has numbers only). */
export const leftAsk = (x) => (x.kind === 'leftUndo' ? [['Member', nameCase((x.data || {}).name || '')], ['Reason when marked', (x.data || {}).was || 'None written']] : []);

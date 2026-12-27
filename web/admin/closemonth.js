// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.107.0 (WO-13), "Close a month" on Bank and app: what stands under the two sides of a statement. Balanced: a super admin sees "Close this
// month"; it waits for a different full admin, who sees Approve here and in Approvals. Closed: when, by whom, and "Re-open it" for a super
// admin (with a reason; again a different full admin approves). A line a closed month holds has no buttons, only a short line that says why.
// The server decides all of it (lib/closestate.js says it, lib/closemonth.js refuses): this file is only the words and the taps.
import { esc, fmtDate, fmtWhen } from './format.js';
import { S, $ } from './state.js';
import { run, toast, twoStep, sentToSecond } from './shell.js';
import { askSure, askText } from './todoitems.js';
import { rs, spanWords } from './banknext.js';

/** Why a line has no buttons (pure). x.shut: the dates of the closed statement that holds it. */
export const shutHtml = (x) => (x && x.shut ? `<p class="muted bxshut">No buttons here: ${esc(x.shut)} is closed. Re-open it first (two admins).</p>` : '');
/** The line of the head when the month is closed (pure), or '' when it is not. */
export const closedWords = (c) => (c && c.state === 'closed' ? `Balanced and closed${c.closed && c.closed.at ? ` on ${fmtDate(c.closed.at) || ''}` : ''}` : '');

/** An ask that waits: what for, who asked, and Approve for an admin who may. Turning it down is in Approvals, with its reason. */
function waitHtml(w) {
  const open = w.kind === 'reopenMonth';
  return `<p class="clwait"><span class="apchip wait">Waiting for a second admin to ${open ? 're-open' : 'close'} it</span></p>
    <p class="muted bxsmall">${w.mine ? 'You asked' : `Asked by ${esc(w.by)}`}${w.at ? `, ${esc(fmtWhen(w.at))}` : ''}.${open && w.reason ? ` Why: ${esc(String(w.reason).replace(/[.\s]+$/, ''))}.` : ''}${w.mine ? ' A different full admin approves it.' : ''}</p>
    ${w.may ? `<button class="btn" type="button" id="cl-yes" data-no="${esc(w.no)}">Approve</button>` : ''}<button class="link inl" type="button" data-go="inbox">Open Approvals</button>`;
}
/**
 * Under the head (pure). c: the server's gap.close (closestate.js closeState); balanced: both sides are R50 or less (when they are not, the
 * head says what must change). sup: this admin is a super admin.
 */
export function closeHtml(c, { balanced, sup = false } = {}) {
  if (!c) return ''; // a server older than 2.107.0
  if (c.state === 'closed') {
    const x = c.closed || {}, s = x.sides || {};
    return `<div class="clbox" id="bg-close"><p class="muted bxsmall">Asked by ${esc(x.askedBy || '')}, approved by ${esc(x.by || '')}. At the close the bank had ${rs(s.bankMore)} more and the app had ${rs(s.appMore)} more. Its bank lines and payments cannot change until two admins re-open it.</p>
      ${c.moved ? '<p class="msg warn">The two sides are not what they were at the close. Look at what changed below.</p>' : ''}
      ${c.wait ? waitHtml(c.wait) : c.may ? '<button class="btn alt" type="button" id="cl-open">Re-open it</button>' : ''}</div>
      ${c.alone ? `<div class="clhint"><p class="muted">Two closed months in a row. You may not need "Super admin confirms alone" any more.</p><button class="link inl" type="button" data-go="society" data-tab="alone">Open that setting</button></div>` : ''}`;
  }
  if (c.wait) return `<div class="clbox" id="bg-close">${waitHtml(c.wait)}</div>`;
  if (!balanced) return '';
  if (c.may) return '<div class="clbox" id="bg-close"><button class="btn" type="button" id="cl-ask">Close this month</button><p class="muted bxsmall">A different full admin approves it. After that its bank lines and payments cannot change until two admins re-open it.</p></div>';
  return `<div class="clbox" id="bg-close"><p class="muted bxsmall">${esc(c.why || (sup ? '' : 'A super admin can ask to close this month.'))}</p></div>`;
}
/** The taps. g: the statement shown; again: draws the page again. */
export function wireClose(g, again) {
  const go = (name, data, words) => run(name, data, words).then((r) => { S.approvals = null; if (!sentToSecond(r)) toast('Approved and done', 'done'); again(); }, (e) => { toast(e); again(); });
  const name = spanWords(g.from, g.to);
  if ($('cl-ask')) $('cl-ask').onclick = async () => {
    if (await askSure(`Close ${name}? The bank has ${rs(g.sides.bankMore)} more and the app has ${rs(g.sides.appMore)} more. A different full admin approves it. After that its bank lines and payments cannot change until two admins re-open it.`, 'Ask to close it')) go('adminCloseMonth', { id: g.id }, 'Sending…');
  };
  if ($('cl-open')) $('cl-open').onclick = async () => {
    const reason = await askText(`Re-open ${name}?`, { label: 'Why? (kept with the month and in the log) A different full admin approves it.', reasons: 'reopenMonth', ok: 'Ask to re-open it' });
    if (reason) go('adminReopenMonth', { id: g.id, reason }, 'Sending…');
  };
  if ($('cl-yes')) $('cl-yes').onclick = () => twoStep($('cl-yes'), (b) => go('adminFixDecide', { no: b.dataset.no, decision: 'confirmed' }, 'Saving…'));
}

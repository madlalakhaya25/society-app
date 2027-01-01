// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.39.0 (the owner, 20 December 2026): the member's payment history with its warnings (from adminPayHistory: worked out on the server),
// and the "Robot, read this" line, without page or server access, so the unit tests check them. 2.126.0: the closed row is paycheck.js's.
// Warnings only advise: Reject and Slide to Confirm are the same with or without them.
import { esc, fmtDate, fmtWhen, R, itemText } from './format.js';
import { icon } from './ui.js';

/** How each payment of the history stands, in the site's colours. */
const STATUS = { confirmed: 'ok', restored: 'ok', waiting: 'warn', undone: 'bad', rejected: 'bad' };
const status = (s) => `<b class="${STATUS[s] || 'mut'}">${esc(s ? s.charAt(0).toUpperCase() + s.slice(1) : '')}</b>`;
/** "L-0010, Joining fee, R75 credit": what one payment paid (confirmed) or is for (waiting). */
export function paidWords(row) {
  const items = (row.paid || []).map((it) => (/^L-\d+$/.test(it) ? it : itemText(it)));
  if (Number(row.credit) > 0) items.push(`${R(row.credit)} credit`);
  return items.join(', ');
}
/** How many warnings the history has, on the payment while their words are still on the way: it goes to Payment History, so nobody confirms past them unseen. */
export function histPointer(n, i) {
  if (!(n > 0)) return '';
  const words = `${n} ${n === 1 ? 'warning' : 'warnings'}`;
  return `<button class="link inl phgo" type="button" data-histgo="${i}" aria-label="${words}: see Payment History">${icon('warn', 'i iw')}${words}</button>`;
}
/** A warning's words as a sentence: with its full stop. */
export const dot = (t) => (/[.?!]$/.test(t) ? t : `${t}.`);
/** The warnings at the top of the history, or one calm line that there are none. */
export function warningsHtml(list) {
  if (!(list || []).length) return '<p class="muted phok">No warnings: no other payment of this amount within 7 days, no same slip, no credit added by hand of this amount, and no bank line tied twice.</p>';
  return `<div class="msg warn phw" role="note"><p><b>Look before you confirm</b></p>${list.map((w) => `<p>${esc(dot(w.text))}</p>`).join('')}<p>Advice only: look at the proof and the bank before you confirm.</p></div>`;
}
const noDay = (t) => String(t || '').replace(/^\D+?, /, ''); // "25 Nov, 11:12"
/** 2.126.0: under Payment History on the payment: "Owes R75 now, paid ahead R75". */
export const owesLine = (h) => (h && !h.error ? `${(h.owes || []).length ? `Owes ${R(h.owesTotal)} now` : 'Owes nothing now'}, ${Number(h.credit) > 0 ? `paid ahead ${R(h.credit)}` : 'nothing paid ahead'}` : 'What they owe, and their other payments');
/**
 * The Payment History of one payment, from adminPayHistory: what the member owes and has paid ahead now, the warnings, their payments
 * (newest first; this one marked) and their credit history, each with "Show All" when there are more. i: the payment's place in the list
 * (for the Show All button). 2.126.0: a page of its own on a phone, in the look of the drawings. warn false: under the payment on a laptop,
 * where the warnings are above the slide already, so they are not said twice; that there are none is still said.
 */
export function historyHtml(h, i, { warn = true } = {}) {
  if (!h) return '';
  if (h.error) return `<p class="muted">${esc(h.error)}</p><button class="btn alt sm" type="button" data-histload="${i}">Try Again</button>`;
  const owes = (h.owes || []).map((o) => (o.no === 'REG' ? 'Joining fee' : o.no)).join(', ');
  const pay = (p) => `<li class="prow${p.here ? ' here' : ''}"><span class="l"><b>${esc(R(p.amount))}</b><small>${esc(p.no)}${p.here ? ', <b>this one</b>' : ''}</small>${paidWords(p) ? `<small>${esc(paidWords(p))}</small>` : ''}</span>
    <span class="r">${status(p.status)}<small>${p.paidOn ? `Paid ${esc(noDay(fmtDate(p.paidOn)))}` : 'No paid date'}</small>${p.receivedAt ? `<small>In the app ${esc(noDay(fmtWhen(p.receivedAt)))}</small>` : ''}</span></li>`;
  const cr = (e) => `<li class="prow phc"><span class="l"><b class="${e.amount < 0 ? 'out' : 'in'}">${e.amount < 0 ? '−' : '+'}${esc(R(Math.abs(e.amount)))}</b><small>${esc(e.reason || '')}</small></span><span class="r"><small>${esc(noDay(fmtWhen(e.at)))}</small></span></li>`;
  const more = (n, what) => (n > 0 ? `<button class="btn alt" type="button" data-histall="${i}">Show All (${n} More ${what})</button>` : '');
  return `<dl class="phnow"><div><dt>Owes Now</dt><dd>${(h.owes || []).length ? esc(R(h.owesTotal)) : 'Nothing'}</dd>${owes ? `<dd class="muted">${esc(owes)}</dd>` : ''}</div><div><dt>Paid Ahead</dt><dd>${esc(R(h.credit || 0))}</dd></div></dl>
    ${warn || !(h.warnings || []).length ? warningsHtml(h.warnings) : ''}
    <h3 class="fsec">Payments</h3>${(h.payments || []).length ? `<ul class="flist phl">${h.payments.map(pay).join('')}</ul>` : '<p class="muted">No payments yet.</p>'}${more(h.morePayments, h.morePayments === 1 ? 'Payment' : 'Payments')}
    <h3 class="fsec">Credit History</h3>${(h.credits || []).length ? `<ul class="flist phl">${h.credits.map(cr).join('')}</ul>` : '<p class="muted">No credit changes.</p>'}${more(h.moreCredits, h.moreCredits === 1 ? 'Credit Line' : 'Credit Lines')}`;
}

/**
 * "Robot, read this" (the owner, 20 December 2026): under the slip line, for a payment with a slip that Claude has not read yet.
 * Asked already: "Waiting for the robot (asked by …, at …)". A full admin (canAsk) presses it once; Claude reads it at the next
 * robot run. Nothing here calls an AI service: the app has no key for one. With a reading, the card shows it (robotPayHtml) and
 * whether it matches (robotMatchHtml).
 */
export function robotAskHtml(x, i, canAsk) {
  if (!x || !x.file || x.robotRead) return '';
  if (x.robotAsk) return `<p class="muted robotwait">Waiting for the robot (asked by ${esc(x.robotAsk.by || 'an admin')}, at ${esc(fmtWhen(x.robotAsk.at))})</p>`;
  return canAsk ? `<button class="btn alt sm robotask" type="button" data-robotask="${i}" aria-label="Robot, Read This: ask Claude to read the slip of ${esc(x.no)}">Robot, Read This</button>` : '';
}
/** With a reading Claude was sure of and nothing different from what was captured: one green line that it matches. diffs: robotPayDiffs. */
export const robotMatchHtml = (rr, diffs) => (rr && rr.amount != null && ['high', 'medium'].includes(rr.confidence) && !(diffs || []).length ? '<p class="robotok">Claude\'s reading matches the payment.</p>' : '');

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.39.0, payments to check fold out (the owner, 20 December 2026). The pieces of a payment's fold-out that need no page or server
// access, so the unit tests check them: the closed row (P number, BP number, amount, paid date and the badges), the member's
// payment history with its warnings (from adminPayHistory: worked out on the server), and the "Robot, read this" line.
// Warnings only advise: the card's Reject and Slide to confirm are the same with or without them.
import { esc, fmtDate, fmtWhen, R, itemText } from './format.js';
import { icon } from './ui.js';

/** The status chips of the history, in the site's colours. */
const STATUS = { confirmed: 'ok', restored: 'ok', waiting: 'warn', undone: 'bad', rejected: 'bad' };
const chip = (s) => `<span class="chip ${STATUS[s] || ''}">${esc(s ? s.charAt(0).toUpperCase() + s.slice(1) : '')}</span>`;
/** "L-0010, Joining fee, R75 credit": what one payment paid (confirmed) or is for (waiting). */
export function paidWords(row) {
  const items = (row.paid || []).map((it) => (/^L-\d+$/.test(it) ? it : itemText(it)));
  if (Number(row.credit) > 0) items.push(`${R(row.credit)} credit`);
  return items.join(', ');
}
/** The warning badge on a closed fold-out: a drawn warning sign and "2" (2.91.6: no longer the ⚠ symbol, an emoji on some phones; nothing when there are none or they are not counted yet). */
export function warnChip(n) {
  if (!(n > 0)) return '';
  return `<span class="chip warn" title="${n} ${n === 1 ? 'warning' : 'warnings'} in Payment history">${icon('warn', 'i iw')}${n}<span class="sr-only"> ${n === 1 ? 'warning' : 'warnings'}</span></span>`;
}
/**
 * The closed fold-out (its summary): the P number, BP number and amount, then the paid date and the badges the card would show:
 * the warning count, held for the Doubles page, in the bank, another admin checking it, and Claude asked or Claude differs.
 * b: { warn, held, bank, checking, robotAsked, robotDiffers, payer }
 */
export function foldSummary(x, b = {}) {
  const badges = [`<span data-wno="${esc(x.no)}">${warnChip(b.warn)}</span>`, b.held ? '<span class="pill">Held</span>' : '', b.payer ? '<span class="chip bad">Check the payer</span>' : '',
    b.robotDiffers ? '<span class="chip bad">Claude: check</span>' : '', b.bank ? '<span class="chip ok">In the bank</span>' : '',
    b.checking ? `<span class="chip warn" data-chk="${esc(x.no)}">${esc(b.checking)}</span>` : '', `<span class="chip info robotasked"${b.robotAsked ? '' : ' hidden'}>Robot asked</span>`].filter(Boolean).join(' ');
  return `<summary><span class="srq"><span class="srqh"><b>${esc(x.no)}</b> · ${esc(x.bp)} · <b>${esc(R(x.amount))}</b></span>
    <small class="srqs"><span>Paid ${esc(fmtDate(x.paidOn) || 'no date')}</span> ${badges}</small></span></summary>`;
}

/**
 * On the card, after the BP number and how they paid: " · ⚠ 2 warnings", which goes to Payment history, so nobody confirms past
 * them unseen. On that short line rather than a line of its own, so the card stays one screen (2.35.0).
 */
export function histPointer(n, i) {
  if (!(n > 0)) return '';
  const words = `${n} ${n === 1 ? 'warning' : 'warnings'}`;
  return ` · <button class="link inl phgo" type="button" data-histgo="${i}" aria-label="${words}: see Payment history">${icon('warn', 'i iw')}${words}</button>`;
}
/** The warnings at the top of the history, or one calm line that there are none. */
export function warningsHtml(list) {
  if (!(list || []).length) return '<p class="muted phok">No warnings: no other payment of this amount within 7 days, no same slip, no credit added by hand of this amount, and no bank line tied twice.</p>';
  return `<div class="msg warn phw" role="note">${list.map((w) => `<p>${esc(w.text)}</p>`).join('')}<p class="muted">Advice only: look at the proof and the bank before you confirm.</p></div>`;
}
/**
 * The Payment history section of one fold-out, from adminPayHistory: the warnings, what the member owes and their credit now,
 * their payments (newest first; this one marked) and their credit history, each with "Show all" when there are more. i: the
 * card's place in the list (for the Show all button).
 */
export function historyHtml(h, i) {
  if (!h) return '';
  if (h.error) return `<p class="muted">${esc(h.error)}</p><button class="btn alt sm" type="button" data-histload="${i}">Try again</button>`;
  const owes = h.owes && h.owes.length ? `<b>${esc(R(h.owesTotal))}</b> (${esc(h.owes.map((o) => o.no === 'REG' ? 'Joining fee' : o.no).join(', '))})` : 'nothing';
  const pay = (p) => `<li${p.here ? ' class="here"' : ''}><span class="phr"><b>${esc(p.no)}</b> ${chip(p.status)} <b class="pha">${esc(R(p.amount))}</b></span>
    <small>Paid ${esc(fmtDate(p.paidOn) || '?')}${p.receivedAt ? ` · in the app ${esc(fmtWhen(p.receivedAt))}` : ''}${paidWords(p) ? ` · ${esc(paidWords(p))}` : ''}${p.here ? ' · <b>this one</b>' : ''}</small></li>`;
  const cr = (e) => `<li class="phc"><span><b class="${e.amount < 0 ? 'out' : 'in'}">${e.amount < 0 ? '−' : '+'}${esc(R(Math.abs(e.amount)))}</b> ${esc(e.reason || '')}</span><small>${esc(fmtWhen(e.at))}</small></li>`;
  const more = (n, what) => (n > 0 ? `<button class="btn alt sm" type="button" data-histall="${i}">Show all (${n} more ${what})</button>` : '');
  return `${warningsHtml(h.warnings)}
    <p class="phnow">Owes now: ${owes}<br>Credit now: <b>${esc(R(h.credit || 0))}</b></p>
    <h4>Payments</h4>${(h.payments || []).length ? `<ul class="phl">${h.payments.map(pay).join('')}</ul>` : '<p class="muted">No payments yet.</p>'}${more(h.morePayments, h.morePayments === 1 ? 'payment' : 'payments')}
    <h4>Credit history</h4>${(h.credits || []).length ? `<ul class="phl">${h.credits.map(cr).join('')}</ul>` : '<p class="muted">No credit changes.</p>'}${more(h.moreCredits, h.moreCredits === 1 ? 'credit line' : 'credit lines')}`;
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
  return canAsk ? `<button class="btn alt sm robotask" type="button" data-robotask="${i}" aria-label="Robot, read this: ask Claude to read the slip of ${esc(x.no)}">Robot, read this</button>` : '';
}
/** With a reading and nothing different from what was captured: one green line that it matches. diffs: robotPayDiffs. */
export const robotMatchHtml = (rr, diffs) => (rr && rr.amount != null && !(diffs || []).length ? '<p class="robotok">Claude\'s reading matches the payment.</p>' : '');

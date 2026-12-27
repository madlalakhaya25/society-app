// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.102.0, "We already have this payment" (the owner, 27 Dec 2026). An admin records a payment from the bank statement because the money is
// in the bank and not in the app. Later the member sends the slip of the same payment. It must not count twice, and the member must not
// read that their payment was not accepted. These are the rules for when a slip may belong to a payment recorded from the bank; the member
// page (before a slip is sent), the server (again, when it saves) and To do use the same file.
//   - the recorded payment came from a bank line (source 'statement' or 'deposit'), still counts (waiting or confirmed) and has no slip of
//     its own. The picture of the statement line that Claude adds is not the member's slip;
//   - the same amount. For cash at a bank or an ATM R5 more or less is the same money (the cash deposit fee, topup.js CASH_FEE);
//   - a date of the slip within 3 days of the bank line's date.
// Only a question to a person: nothing is ever linked because of this alone. No page or server access, so the unit tests can check it.

/** At most this many days between a date of the slip and the bank line's date (rules.js SECOND_DAYS is the same). */
export const MATCH_DAYS = 3;
/** The cash deposit fee, as topup.js CASH_FEE (a unit test compares them). */
export const CASH_DIFF = 5;
const DAY = 864e5, CENT = 0.005;
const LIVE = ['to-check', 'confirmed'];
/** The payments recorded from the bank (claim.js WITHDRAW_SOURCES is the same). */
const BANK = ['statement', 'deposit'];
const CASH = /\b(?:cash|atm)\b/i;
const YMD = /^20\d\d-\d\d-\d\d$/;

const daysApart = (a, b) => (YMD.test(String(a)) && YMD.test(String(b)) ? Math.abs(Date.parse(a) - Date.parse(b)) / DAY : Infinity);
/** A file is kept for this payment (in the app, or in the owner's Google Drive). */
const hasFile = (p) => !!(p.file || p.driveUrl || p.archived);
/** The only file on it is the picture of the bank line that Claude added. */
export const bankPictureOnly = (p) => !!p && BANK.includes(p.source) && hasFile(p) && !!p.proofAddedVia && !p.slipLink;

/** Recorded from the bank, still counts, and no slip of the member's yet: a slip may be linked to it. Never a top-up (topup.js). */
export const wantsSlip = (p) => !!p && LIVE.includes(p.status) && BANK.includes(p.source) && !p.topUpOf && (!hasFile(p) || bankPictureOnly(p));
/** A slip, still waiting for its first check: sent by the member (or their buddy), or recorded by an admin from the member's slip. */
export const isSlip = (p) => !!p && !BANK.includes(p.source) && p.source !== 'cash' && !p.topUpOf && (hasFile(p) || !!p.fileHash);

/** Was this payment cash paid in at a bank or an ATM (from the bank line's words, or how the member says they paid)? */
export const bankCash = (p) => !!p && (p.cash === true || p.method === 'Cash deposit' || CASH.test(String(p.from || '')));
/** The same money: the same amount, or R5 more or less when one of them was cash. */
export function sameAmount(rec, slip) {
  const gap = Math.abs(Number(rec && rec.amount) - Number(slip && slip.amount));
  return gap < CENT || (gap <= CASH_DIFF + CENT && (bankCash(rec) || bankCash(slip)));
}
/** Every date known for a slip: the day the member chose, and what Claude or the phone read on it. */
export const slipDays = (p) => [...new Set([p && p.paidOn, ...(((p || {}).proofRead || {}).dates || []), ((p || {}).robotRead || {}).date].filter((d) => YMD.test(String(d || ''))))];
/** Does the slip fit the recorded payment: the same money, within MATCH_DAYS? (Whose payments they are is checked by the caller.) */
export const slipFits = (rec, slip) => sameAmount(rec, slip) && slipDays(slip).some((d) => daysApart(d, rec.paidOn) <= MATCH_DAYS);

/**
 * The payments a slip may belong to, the closest date first. list: the member's own payments (from the server: noSlip says that wantsSlip
 * is true there, reads.js); slip: { amount, paidOn, method }.
 */
export function recordedFor(slip, list) {
  const gap = (p) => Math.min(...slipDays(slip).map((d) => daysApart(d, p.paidOn)));
  return (list || []).filter((p) => p && (p.noSlip === true || wantsSlip(p)) && slipFits(p, slip)).sort((a, b) => gap(a) - gap(b) || (String(a.no) < String(b.no) ? -1 : 1));
}
/**
 * The two payments of a pair, when one is a slip still waiting for its first check and the other was recorded from the bank with no slip,
 * for the same money of the same member: { from (the slip's payment), to }. Else null. The dates are for the caller (the pair is already
 * on the list of possible doubles, or slipFits).
 */
export function linkPair(a, b) {
  for (const [from, to] of [[a, b], [b, a]]) if (from && to && from.bp === to.bp && from.status === 'to-check' && isSlip(from) && wantsSlip(to) && sameAmount(to, from)) return { from: from.no, to: to.no };
  return null;
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Paying a family in parts (2.20.0, the owner's decisions of 11 December 2026). One file kept the same in two places: the server
// (supabase/functions/api/lib/parts.js) and the admin site (web/admin/parts.js). A test (tests/unit/copies.test.mjs) keeps the
// copies the same, so the "Can pay now" an admin sees is worked out by the rule the server checks. Plain functions only: no
// database, no page. Unit tests: tests/unit/parts.test.mjs.
//
// The rules (the owner approved all eight recommendations):
//   1. every part except the final one is at least R2,000; the final part has no minimum;
//   2. the family asks by WhatsApp or in writing from the cellphone on file, and a screenshot of the ask is kept with the part;
//   3. at most 3 payments for one death: two parts, then the final part;
//   4. R300 is kept back on the early parts (in case a payment is undone); nothing is kept back on the final part;
//   5. collection ends when R15,000 is collected and confirmed, 7 days after the contribution opened, or when a full admin closes
//      it; the final part is due then;
//   6. no top-up from the society fund: the family receives everything collected, up to R15,000, and nothing more;
//   7. never paid straight to the undertaker (the payee checks of every payout stay);
//   8. a bank account other than the account on file sets off a red flag for every approver, and approval is locked until a
//      phone call to the claimant is recorded.
// Progress, posts and pictures count everything collected and never subtract a part; the thank-you comes once, after the final part.

export const PART_MIN = 2000;
export const MAX_PAYMENTS = 3;
export const KEEP_BACK = 300;
export const COLLECT_DAYS = 7;
const DAY = 864e5;

const whole = (v) => { const n = Math.round(Number(v)); return isFinite(n) ? n : 0; };
const msOf = (v) => (!v ? 0 : typeof v === 'number' ? v : typeof v.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : (Date.parse(v) || 0));

/** The parts already paid to the family on a request (oldest first). Requests paid before 2.20.0 have none. */
export const partsOf = (r) => (r && Array.isArray(r.parts) ? r.parts.filter((p) => p && whole(p.amount) > 0) : []);
/** What the family has received so far, in parts (bank fees for paying through an admin are not counted: they come from the fund). */
export const paidSoFar = (r) => partsOf(r).reduce((t, p) => t + whole(p.amount), 0);
/** The last part paid, or null. */
export const lastPart = (r) => partsOf(r).slice(-1)[0] || null;

/**
 * Has collection ended? R15,000 (the limit) collected and confirmed, 7 days since the contribution opened, or the contribution
 * closed by a full admin. Returns { ended, why: 'limit' | 'closed' | 'days' | '', endsMs } (endsMs: when the 7 days end).
 */
export function collectionEnded({ collected, limit, open, openedAt, now = Date.now() }) {
  const opened = msOf(openedAt), endsMs = opened ? opened + COLLECT_DAYS * DAY : 0;
  const l = whole(limit);
  if (l > 0 && whole(collected) >= l) return { ended: true, why: 'limit', endsMs };
  if (open === false) return { ended: true, why: 'closed', endsMs };
  if (endsMs && now >= endsMs) return { ended: true, why: 'days', endsMs };
  return { ended: false, why: '', endsMs };
}

/**
 * What can be paid now, the one rule for the fill-in screen and for the server (checked when a part is filled in and again inside
 * the transaction that records it as paid):
 *   can be paid now = min(limit, collected and confirmed) − already paid − R300 (the R300 only on an early part).
 * collected: what members paid and an admin confirmed (or paid from money paid ahead). paid: already paid in parts. count: parts
 * already paid. ended: collection has ended (collectionEnded), so the next payment is the final part.
 * Returns { cap, paid, keep, room, final, next, min, can, finish, why }:
 *   final: the next payment is the final part. room: the most it can be. min: its smallest amount. can: a payment can be filled
 *   in now. finish: collection ended and nothing is left to pay (everything was paid in parts): two admins close it at R0.
 *   why (when it cannot): 'max' (two parts were paid: the rest is the final part, when collection ends), 'small' (less than
 *   R2,000 can be paid now), 'nothing' (nothing left to pay).
 */
export function partRoom({ collected, limit, paid = 0, count = 0, ended = false }) {
  const l = whole(limit), cap = Math.max(0, l > 0 ? Math.min(l, whole(collected)) : whole(collected)), done = whole(paid);
  const final = !!ended, next = whole(count) + 1;
  const keep = final ? 0 : KEEP_BACK;
  const room = Math.max(0, cap - done - keep), min = final ? 1 : PART_MIN;
  const out = { cap, paid: done, keep, room, final, next, min, can: false, finish: false, why: '' };
  if (!final && whole(count) >= MAX_PAYMENTS - 1) return { ...out, room: 0, why: 'max' };
  if (final && room <= 0) return { ...out, finish: whole(count) > 0, why: 'nothing' };
  if (!final && room < PART_MIN) return { ...out, why: cap > done ? 'small' : 'nothing' }; // 'nothing': nothing collected (or all paid)
  return { ...out, can: true };
}

/** Why an amount cannot be paid as this part, or '' when it can (whole rands, at least the minimum, at most what can be paid now). */
export function partAmountError(amount, room) {
  const a = Number(amount);
  if (!(a > 0) || a !== Math.round(a)) return 'Type the amount for the family in whole rands.';
  if (!room.final && a < PART_MIN) return `A part must be at least R${PART_MIN}. Only the final part can be smaller.`;
  if (a > room.room) {
    return room.final ? `The final part can be at most R${room.room}: R${room.cap} was collected (up to the limit), and R${room.paid} was already paid to the family.`
      : `This part can be at most R${room.room}: R${room.cap} was collected (up to the limit), R${room.paid} was already paid, and R${KEEP_BACK} is kept back until the final part.`;
  }
  return '';
}

/** The last 4 digits of a bank account as typed ("FNB 62 1234 5678" -> "5678"), or ''. */
export const last4 = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 4 ? d.slice(-4) : ''; };

/**
 * The account on file for a request (rule 8, and the bank confirmation letter of 2.20.0): the account on the family's bank
 * confirmation letter when its last 4 digits are known (read by the robot or typed by an admin), otherwise the account the
 * first part was paid into. Returns { last4, key, from: 'letter' | 'part', holder, bank } or null.
 */
export function accountOnFile(r) {
  const f = letterFacts(r);
  if (f && f.last4) return { last4: f.last4, key: '', from: 'letter', holder: f.holder || '', bank: f.bank || '' };
  const p = partsOf(r)[0];
  if (p && (p.accountKey || last4(p.account))) return { last4: last4(p.account), key: p.accountKey || '', from: 'part', holder: '', bank: '' };
  return null;
}

/** What is known from the bank confirmation letter: what an admin typed wins over what the robot read. */
export function letterFacts(r) {
  const b = r && r.bankLetter;
  if (!b || !b.file) return null;
  const f = b.facts || b.robotRead || null;
  return f ? { holder: String(f.holder || ''), bank: String(f.bank || ''), last4: /^\d{4}$/.test(String(f.last4 || '')) ? String(f.last4) : '', by: b.facts ? 'admin' : 'robot', confidence: f.confidence || '' } : null;
}

/**
 * The account being paid is not the account on file (rule 8). account: as typed; key: its peppered hash (the server's, or '' on a
 * page). Compared by the hash when both have one, otherwise by the last 4 digits. Returns '' or the red flag every approver sees.
 */
export function accountChangeFlag(r, account, key = '') {
  const onFile = accountOnFile(r);
  if (!onFile) return '';
  const same = onFile.key && key ? onFile.key === key : !!onFile.last4 && onFile.last4 === last4(account);
  if (same) return '';
  const was = onFile.last4 ? `••••${onFile.last4}` : 'the account on file';
  return onFile.from === 'letter' ? `The account is not the one on the bank confirmation letter (${was})` : `Different bank account from part 1 (${was})`;
}

/** The answers to the phone call about a changed account; only 'confirmed' unlocks approval. */
export const CALL_ANSWERS = { confirmed: 'The claimant confirmed the new account', 'not-confirmed': 'The claimant did not confirm it', 'no-answer': 'No answer' };
/** Approval of this payout is locked: the account changed and no phone call confirming it is recorded. */
export const callLocked = (payout) => !!(payout && payout.accountChange && !(payout.callCheck && payout.callCheck.answer === 'confirmed'));

/**
 * Two pieces of paper that must never be used for two parts: a bank reference, compared without spaces, dashes or capitals,
 * and a proof file (its SHA-256). The server keeps one small record for each, made in the same transaction (it cannot be made twice).
 */
export const refKey = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * What the family (the member who reported the death) sees while parts are paid: only what was sent, when, and the last 4 digits
 * of the account. Never what is still to come (it is not certain). Returns null when nothing was sent yet.
 */
export function familyPartsView(r) {
  const list = partsOf(r);
  if (!list.length) return null;
  const p = list[list.length - 1];
  return { sent: paidSoFar(r), lastAt: msOf(p.paidAt) ? new Date(msOf(p.paidAt)).toISOString() : '', last4: last4(p.account) };
}

/**
 * The progress a contribution card, the progress picture and the WhatsApp post show: everything collected. A part paid to the
 * family is never taken off (members would see the bar go backwards), so nothing about parts goes in. done: members who have
 * contributed; total: members who owe it; each: the amount.
 */
export function progressFigures({ done, total, each }) {
  const d = Math.max(0, whole(done)), t = Math.max(0, whole(total)), e = Math.max(0, Number(each) || 0);
  return { done: d, total: t, pct: t ? Math.round(100 * d / t) : 0, collected: d * e, of: t * e };
}

/**
 * The thank-you note and picture come once, after the final part: when the contribution (or request) has the total the family
 * received (paidAmount is written only with the final part, or with a payout made in one go before 2.20.0).
 */
export const thanksReady = (c) => !!c && whole(c.paidAmount) > 0;

/**
 * "Paid to the family so far" for the admins while parts are paid: { paid, count, proofMissing: [part numbers without proof] }.
 */
export function partsSummary(r) {
  const list = partsOf(r);
  return { paid: paidSoFar(r), count: list.length, proofMissing: list.filter((p) => !(p.proof && p.proof.file)).map((p) => p.n) };
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Paying a family in parts (2.20.0, the owner's decisions of 11 December 2026). One file kept the same in two places: the server
// (supabase/functions/api/lib/parts.js) and the admin site (web/admin/parts.js). A test (tests/unit/copies.test.mjs) keeps the
// copies the same, so the "Can pay now" an admin sees is worked out by the rule the server checks. Plain functions only: no
// database, no page. Unit tests: tests/unit/parts.test.mjs.
//
// The rules (the owner approved all eight recommendations; rule 4 changed in 2.20.1, the owner's choice of 11 December, and in 2.119.0, the
// owner's decision of 29 December 2026, "let's not hold"):
//   1. every part except the final one is at least R2,000; the final part has no minimum;
//   2. the family asks by WhatsApp or in writing from the cellphone on file, and a screenshot of the ask is kept with the part;
//   3. at most 3 payments for one death: two parts, then the final part (the release of the held amount does not count);
//   4. nothing is held back (2.119.0, KEEP_BACK): the final part is everything collected, up to R15,000, less what was already paid, and
//      the request is then paid. If less than that is paid (more came in meanwhile, or the bank has not shown all of it yet), the request
//      stays open and the rest is paid in a next payment. From 2.20.1 to 2.118.0 R500 was held back when collection ended. A family with
//      an amount held then still gets it: it is released as one last payment once no
//      payment for that contribution has been undone or rejected for 7 days after collection ended: the held amount less anything
//      undone since then, never less than R0. It goes through the same steps as a part, has no minimum, and is not one of the 3;
//   5. collection ends when R15,000 is collected and confirmed, 7 days after the contribution opened, or when a full admin closes
//      it; the final part is due then;
//   6. no top-up from the society fund: the family receives everything collected, up to R15,000, and nothing more (2.54.0: except
//      help from the boost pot, members' own extra money, once members voted for it: pot.js, familyMoney; 2.55.0: or help to finish,
//      what members chose to give that family, boost.js);
//   7. never paid straight to the undertaker (the payee checks of every payout stay);
//   8. a bank account other than the account on file sets off a red flag for every approver, and approval is locked until a
//      phone call to the claimant is recorded.
// Progress, posts and pictures count everything collected and never subtract a part; the thank-you comes once, after the final part
// (it does not wait for the release of the held amount).
import { rand } from './fmt.js';

export const PART_MIN = 2000;
export const MAX_PAYMENTS = 3;
/** Held back when collection ends: nothing since 2.119.0 (the owner's decision of 29 December 2026; it was R500 since 2.20.1). The one place to put it back. */
export const KEEP_BACK = 0;
export const COLLECT_DAYS = 7;
/** The held amount is released once no payment for the contribution was undone or rejected for this many days after collection ended. */
export const HOLD_DAYS = 7;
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
 * When collection ended, for the 7 days of the held amount: the 7th day when it ended by days, when a full admin closed it, and
 * otherwise (R15,000 reached: the moment is not stored) now, the moment the hold starts. The earliest that applies.
 * end: collectionEnded's answer; closedAt: the contribution's closedAt.
 */
export function endedAt({ end, closedAt, now = Date.now() }) {
  const t = [now];
  if (end && end.endsMs && end.endsMs <= now) t.push(end.endsMs);
  if (end && end.why === 'closed' && msOf(closedAt)) t.push(msOf(closedAt));
  return Math.min(...t);
}

/**
 * What can be paid now, the one rule for the fill-in screen and for the server (checked when a part is filled in and again inside
 * the transaction that records it as paid). 2.119.0: nothing is held back, on an early part or the final one (KEEP_BACK, R0; it was R500).
 *   can be paid now = min(limit, collected and confirmed) − already paid (the final part: less KEEP_BACK, or all of it when less is left)
 * collected: what members paid and an admin confirmed (or paid from money paid ahead). paid: already paid in parts. count: parts
 * already paid. ended: collection has ended (collectionEnded), so the next payment is the final part.
 * Returns { cap, paid, keep, room, final, next, min, can, finish, why }:
 *   keep: held back (the final part only). final: the next payment is the final part. room: the most it can be. min: its smallest
 *   amount. can: a payment can be filled in now. finish: collection ended and nothing is left for the final part (everything was
 *   paid in parts): two admins finish it with no bank payment.
 *   why (when it cannot): 'max' (two parts were paid: the rest is the final part, when collection ends), 'small' (less than
 *   R2,000 can be paid now), 'held' (collection ended and what is left is all held), 'nothing' (nothing left to pay).
 */
export function partRoom({ collected, limit, paid = 0, count = 0, ended = false }) {
  const cap = capOf(collected, limit), done = whole(paid);
  const final = !!ended, next = whole(count) + 1, left = Math.max(0, cap - done);
  const keep = final ? Math.min(KEEP_BACK, left) : 0;
  const room = Math.max(0, left - keep), min = final ? 1 : PART_MIN;
  const out = { cap, paid: done, keep, room, final, next, min, can: false, finish: false, why: '' };
  if (!final && whole(count) >= MAX_PAYMENTS - 1) return { ...out, room: 0, why: 'max' };
  if (final && room <= 0) return { ...out, finish: whole(count) > 0 || keep > 0, why: keep > 0 ? 'held' : 'nothing' };
  if (!final && room < PART_MIN) return { ...out, why: cap > done ? 'small' : 'nothing' }; // 'nothing': nothing collected (or all paid)
  return { ...out, can: true };
}
const capOf = (collected, limit) => { const l = whole(limit); return Math.max(0, l > 0 ? Math.min(l, whole(collected)) : whole(collected)); };

/**
 * The payments that undo or reject money for a contribution (callId), and the last time that happened after fromMs (0: none).
 * A payment is for the contribution when the contribution is among what it paid for (items), what it was used for (applied.paid)
 * or what became owed again when it was undone (undoOwes), now or in an earlier round (a payment undone and re-opened keeps the
 * undo in earlier). undone: undoneAt; rejected: decidedAt; a rejected payment re-opened keeps it in reopened.wasDecidedAt.
 */
export function lastUndoAt(payments, callId, fromMs = 0) {
  let last = 0;
  const has = (x) => !!x && [x.items, x.undoOwes, x.applied && x.applied.paid].some((l) => Array.isArray(l) && l.includes(callId));
  const seen = (v) => { const t = msOf(v); if (t > fromMs && t > last) last = t; };
  for (const p of payments || []) {
    if (!p) continue;
    const earlier = Array.isArray(p.earlier) ? p.earlier : [];
    if (!has(p) && !earlier.some(has)) continue;
    if (p.status === 'undone') seen(p.undoneAt);
    if (p.status === 'rejected') seen(p.decidedAt);
    if (p.reopened && p.reopened.was === 'rejected') seen(p.reopened.wasDecidedAt);
    for (const e of earlier) seen(e.undoneAt);
  }
  return last;
}

/**
 * The release of the held amount (2.20.1): one last payment to the family, after the final part (or after two admins finished a
 * final part that had nothing to pay). held: what was held back when collection ended (R500 or less). fromMs: when collection
 * ended. lastUndoMs: the last payment for the contribution undone or rejected since then (lastUndoAt). The 7 days start again
 * after each one.
 *   release = min(limit, collected now) − already paid, never less than R0: the held amount, less anything undone since collection
 *   ended, and (2.48.0) with anything members paid after that. Before 2.48.0 it was never more than the held amount, so late money
 *   for the family stayed in the fund. more: how much of it came in late. over: the family was already paid more than was finally
 *   collected and confirmed (shown in red to admins).
 * Returns { release: true, cap, paid, held, amount, undone, over, untilMs, ready, room, min, can, finish, final: false, keep: 0 }:
 *   ready: the 7 days are up. room: what can be paid now (0 before the 7 days). can: a release can be filled in now. finish: the
 *   held amount is R0 (payments were undone): two admins close the request with no bank payment.
 */
export function releaseRoom({ collected, limit, paid = 0, held = 0, fromMs = 0, lastUndoMs = 0, now = Date.now() }) {
  const cap = capOf(collected, limit), done = whole(paid), h = Math.max(0, whole(held));
  const from = msOf(fromMs), undoMs = msOf(lastUndoMs);
  const untilMs = Math.max(from, undoMs > from ? undoMs : 0) + HOLD_DAYS * DAY;
  const amount = Math.max(0, cap - done), over = Math.max(0, done - cap), ready = now >= untilMs;
  return { release: true, final: false, keep: 0, cap, paid: done, held: h, amount, undone: Math.max(0, h - amount), more: Math.max(0, amount - h), over, untilMs, ready,
    room: ready ? amount : 0, min: 1, can: ready && amount > 0, finish: amount <= 0, why: amount <= 0 ? 'nothing' : ready ? '' : 'wait' };
}

/** "R500 held until 18 Dec 2026: released if no payment is undone." day and rand: how the server or the admin site writes them. */
export const heldUntilText = (room, day, money = rand) => `${money(room.held)} held until ${day(room.untilMs)}: released if no payment is undone.`;

/** Why an amount cannot be paid as this part, or '' when it can (whole rands, at least the minimum, at most what can be paid now). */
export function partAmountError(amount, room) {
  const a = Number(amount);
  if (!(a > 0) || a !== Math.round(a)) return 'Type the amount for the family in whole rands.';
  // 2.56.1: amounts as everywhere else ("R2,500"), fmt.js rand (the same file next to this one on both the server and the site).
  if (!room.final && !room.release && a < PART_MIN) return `A part must be at least ${rand(PART_MIN)}. Only the final part can be smaller.`;
  if (a > room.room) {
    if (room.release) return `The release can be at most ${rand(room.room)}: ${rand(room.held)} was held back${room.more ? `, and ${rand(room.more)} more came in after collection ended` : ''}${room.undone ? `, less ${rand(room.undone)} undone since collection ended` : ''}.`;
    return room.final ? `The final part can be at most ${rand(room.room)}: ${rand(room.cap)} was collected (up to the limit), and ${rand(room.paid)} was already paid to the family.${room.keep > 0 ? ` ${rand(room.keep)} is held back for ${HOLD_DAYS} days in case a payment is undone.` : ''}`
      : `This part can be at most ${rand(room.room)}: ${rand(room.cap)} was collected (up to the limit), and ${rand(room.paid)} was already paid to the family.`;
  }
  return '';
}

/**
 * 2.54.0, the boost pot (pot.js): what the family can receive in all. top: the help from the pot ({ amount, collected: what had been
 * collected that day }), or none. Members who pay after that repay the pot first, then the family gets more, up to the limit.
 * 2.55.0, help to finish (boost.js): boost, what members gave the family (rands). It is added to what was collected, never above the
 * limit. A family gets help from the pot or help to finish, never both (the server refuses the second), and even so the two together
 * never pass the limit here.
 */
export function familyMoney({ collected, limit, top, boost = 0 }) {
  const got = whole(collected), t = whole(top && top.amount), b = Math.max(0, whole(boost));
  const base = t > 0 ? Math.max(got, Math.min(got, whole(top.collected)) + t) : got;
  return t > 0 || b > 0 ? capOf(base + b, limit) : got;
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

// Who must approve a payment to a family (2.42.0, the owner's decision of 21 December 2026: "pay out to families can be two
// admins"). Before, every approver on the list had to approve, so one admin away held the family up. Now any 2 different people
// on the list are enough, for every payment: a payout in one go, each part, and the release of the held amount. The rest stays:
// changing the payment clears its approvals, and a different full admin from the one who filled it in pays it at the bank.
/** How many different approvers must approve a payment. */
export const APPROVALS_NEEDED = 2;
/** The approvers on a list, each email once. */
const uniqueApprovers = (list) => { const seen = new Set(); return (list || []).filter((a) => a && a.email && !seen.has(a.email) && seen.add(a.email)); };
/** How many must approve for this list: 2, or every one of a shorter list (the server never allows fewer than 2 on it). */
export const approvalsNeeded = (list) => Math.min(APPROVALS_NEEDED, uniqueApprovers(list).length);
/**
 * The approval that counts for this person on this version of the payment, or null. An approval saved with another version number
 * never counts (since 2.42.0 each approval keeps the version it approved; older approvals were always cleared when it changed).
 */
export function approvalOf(payout, email) {
  if (!payout || !email) return null;
  const v = Number(payout.version);
  return (payout.approvals || []).find((x) => x && x.email === email && (x.version == null || Number(x.version) === v)) || null;
}
/** The people on the list now who approved this version, each once. Someone taken off the list no longer counts. */
export const approvedBy = (payout, list) => uniqueApprovers(list).filter((a) => approvalOf(payout, a.email));
/**
 * Enough different approvers on the list have approved this exact version of the payment, so it can be paid at the bank. A list
 * with fewer than 2 different people never has enough (the server refuses such a list, and one person never pays a family alone).
 */
export const enoughApproved = (payout, list) => uniqueApprovers(list).length >= APPROVALS_NEEDED && approvedBy(payout, list).length >= approvalsNeeded(list);
/** "2 of the 3 approvers", or "both approvers" when there are only 2, for the admins' words. */
export const approversWords = (list) => { const n = uniqueApprovers(list).length, need = approvalsNeeded(list); return n <= need ? (n === 2 ? 'both approvers' : `all ${n} approvers`) : `${need} of the ${n} approvers`; };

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
 * received (paidAmount is written only with the final part, or with a payout made in one go before 2.20.0). 2.20.1: it does not wait
 * for the release of the held amount; the contribution's paidAmount grows by the release when it is paid.
 */
export const thanksReady = (c) => !!c && whole(c.paidAmount) > 0;

/**
 * "Paid to the family so far" for the admins while parts are paid: { paid, count, proofMissing: [part numbers without proof] }.
 */
export function partsSummary(r) {
  const list = partsOf(r);
  return { paid: paidSoFar(r), count: list.length, proofMissing: list.filter((p) => !(p.proof && p.proof.file)).map((p) => p.n) };
}

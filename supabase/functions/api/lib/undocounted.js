// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0 (WO-09), "Undo money that should not count": the kind undoCounted of Claude's proposals. A CONFIRMED payment whose money was
// counted but is not this member's money in the bank, so that "suggest-undo" (a copy of another payment) does not fit it:
//   bank     the money is not in the bank: saved statements hold every day around it, it has no bank record, and no free line fits it
//   someone  the money is another member's: its one bank line, tied to it alone, names one other member alone
// These are the pure rules; adminundocounted.js reads the records. What the undo does to the member is never worked out here: it is
// release 2's reverse plan (reverse.js reversePlan, through adminreverse.js), and when that refuses, so does this, with the same reason.
//   who      Claude must be certain. Two admins, never who recorded the payment, never about their own membership (proposals.js).
//   never    a copy of another payment of the same member (suggest-undo does that), cash handed to an admin (it reaches the bank later, in
//            a batch), a payment two admins said is real (restored, or confirmed with "no bank line" and why), one a person saw on a
//            statement or left a note on, a top-up, or when the member would owe a contribution past its due time (owedAgainBlock: a super
//            admin decides that one with "Reverse a payment").
//   back     it cannot be put back: the payment can be recorded again.
import { cleanReason, owedAgainBlock, oneLine, oweMoreBlock, snapshotDiff } from './proposals.js';
import { bankWindow, covered, fitsIn, someoneElse } from './handkinds.js';
import { namesOnly, NEAR_DAYS, payDays } from './banktools.js';
import { isCash, seenCounts } from './banked.js';
import { rand } from './fmt.js';
import { same } from './same.js'; // the database does not keep the order of an object's keys

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const PAY_NO = /^P-\d{4,6}$/, LINE_KEY = /^L[0-9a-f]{16}$/;
const short = (k) => String(k || '').slice(0, 7);
const apart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
const hand = (why) => ({ state: 'hand', why }), stale = (why) => ({ state: 'stale', why });

/** The codes Claude sends, and why the money goes, in words that hold no name and no record of who asked (kept on the payment). The code is
 * also the reason the member reads (payreasons.js). */
export const COUNTED_CODES = Object.freeze({ bank: 'the money is not in the bank', someone: "the money is another member's" });

/** undoCounted: { payNo, code, lineKey (someone), reason }. */
export function cleanCounted(x) {
  const r = x || {}, payNo = String(r.payNo || ''), code = String(r.code || ''), lineKey = String(r.lineKey || '');
  if (!PAY_NO.test(payNo)) return { error: 'payNo must be a payment number like P-0101.' };
  if (code === 'copy' || r.copyOf) return { error: `${payNo}: a copy of another payment is not this kind. Use suggest-undo.` };
  if (!Object.hasOwn(COUNTED_CODES, code)) return { error: `${payNo}: code must be one of ${Object.keys(COUNTED_CODES).join(', ')}.` };
  if (code === 'someone' && !LINE_KEY.test(lineKey)) return { error: `${payNo}: someone needs lineKey, the bank line that names the other member.` };
  if (code === 'bank' && lineKey) return { error: `${payNo}: bank means no bank line fits it, so send no lineKey.` };
  const why = cleanReason(r.reason);
  if (why.error) return { error: `${payNo}: ${why.error}` };
  return { payNo, code, ...(lineKey ? { lineKey } : {}), reason: why.reason };
}

/** A counted payment of the same member that this one looks like a copy of, or null: the same amount, and the same bank line, the same slip,
 * or a day at most NEAR_DAYS away. mine: the member's payments; onLine: the numbers on this payment's bank lines. */
export function copyLike(p, mine = [], onLine = []) {
  const days = payDays(p);
  return mine.find((q) => q && q.no !== p.no && q.status === 'confirmed' && q.topUpOf !== p.no && c2(q.amount) === c2(p.amount)
    && (onLine.includes(q.no) || (p.fileHash && p.fileHash === q.fileHash) || payDays(q).some((a) => days.some((b) => apart(a, b) <= NEAR_DAYS)))) || null;
}

/**
 * undoCounted, checked (pure). facts: { p, member, mine (the member's payments), ties, loose (its bank records, topup.bankTies), line (the
 * line sent, saved), noted (an admin's note on it), statements (bankStatements records), lines (every saved bank line), taken (the keys with
 * a payment that counts or waits, a booking or a note), people, payers, memory, calls, requests, callRequests, reverse (the reverse plan), boss, now }.
 * Returns the reverse plan with { state: 'ok', diff, amount, other, what }, or { state: 'stale' | 'hand', why }.
 */
export function countedPlan(prop, f = {}) {
  const t = (prop && prop.target) || {}, ch = (prop && prop.change) || {};
  const { p, member, mine = [], ties = [], loose = [], line = null, reverse = null, taken = new Set(), people = [], boss = '', now = Date.now() } = f;
  if (!p) return stale(`${t.payNo} was not found`);
  if (prop.before) { const moved = snapshotDiff(prop.before, p); if (moved) return stale(`${p.no} changed since Claude proposed this: ${moved}`); }
  if (p.status !== 'confirmed') return stale(`${p.no} is ${String(p.status || 'not confirmed').replace(/-/g, ' ')} now`);
  if (!member || member.status !== 'active') return hand(`${p.bp} is not an active member`);
  if (boss && String(p.bp).toUpperCase() === String(boss).toUpperCase()) return hand(`${p.no} is the membership of the admin Claude works for`);
  if (p.topUpOf) return hand(`${p.no} is a top-up of ${p.topUpOf}: its money is on that payment's bank line`);
  if (p.restored) return hand(`${p.no} was restored by two admins as real money`);
  const copy = copyLike(p, mine, ties.flatMap((x) => x.nos || []));
  if (copy) return hand(`${p.no} looks like a copy of ${copy.no}: use suggest-undo, which undoes a copy`);
  let other = '', what;
  if (ch.code === 'bank') {
    if (isCash(p)) return hand(`${p.no} is cash handed to an admin: it reaches the bank later. Ask the admin who took it`);
    if (p.noLine) return hand(`${p.no} was confirmed with no bank line, and an admin said why`);
    if (seenCounts(p.seenOnStatement)) return hand(`a person marked ${p.no} as seen on a bank statement`);
    if (f.noted) return hand(`an admin left a note on ${p.no} in Bank and fixes`);
    if (ties.length || loose.length) return hand(`${p.no} has a bank record: it is not "not in the bank"`);
    const w = bankWindow(p);
    if (!w) return hand(`${p.no} has no paid date`);
    if (ch.window && !same(w, ch.window)) return stale(`${p.no}'s dates changed since Claude proposed this`);
    if (!covered(f.statements || [], w)) return hand(`the saved bank statements with their lines do not hold every day from ${w.from} to ${w.to}`);
    // A line of this amount that is another payment's money is not this one's; a line that names this member is always looked at by a person.
    const fit = fitsIn(p, w, f.lines || [], people).find((l) => !taken.has(l.key) || (namesOnly(l.desc, p.bp, people) && c2(l.in) === c2(p.amount)));
    if (fit) return hand(`bank line ${short(fit.key)} (${fit.d}, ${rand(fit.in)}) may be this money`);
    what = `not in the bank from ${w.from} to ${w.to}`;
  } else {
    if (!line) return hand(`bank line ${short(ch.lineKey)} is not saved`);
    const alone = oneLine(p.no, ch.lineKey, p.amount, ties, loose);
    if (alone) return hand(alone);
    const s = someoneElse(line, ch.lineKey, p.bp, { people, payers: f.payers, memory: f.memory });
    if (s.why) return hand(s.why);
    if (boss && s.other.toUpperCase() === String(boss).toUpperCase()) return hand(`bank line ${short(ch.lineKey)} names the membership of the admin Claude works for`);
    if ((t.bps || []).length && t.bps[0] !== s.other) return stale(`bank line ${short(ch.lineKey)} names another member now`);
    other = s.other;
    what = `bank line ${short(ch.lineKey)} names ${other}`;
  }
  // The reverse itself: release 2's plan, never a second copy of it. What it refuses is refused here, in its own words.
  if (!reverse || !reverse.ok) return hand((reverse && reverse.refuse) || `the undo of ${p.no} could not be worked out`);
  if (ch.steps && JSON.stringify(ch.steps) !== JSON.stringify(reverse.steps)) return stale(`undoing ${p.no} would do something else now than when Claude proposed it`);
  const fee = ((reverse.member.after.regFee || {}).status || '') !== ((member.regFee || {}).status || '');
  const why = reverse.owed.length ? owedAgainBlock(member, reverse.owed, { calls: f.calls, requests: f.requests, callRequests: f.callRequests, now }) : fee ? oweMoreBlock(member, f.requests || [], now) : '';
  if (why) return hand(why);
  if (reverse.holds.length) return hand('a hold that ended would start again on a day already past');
  return { ...reverse, state: 'ok', diff: c2(p.amount), amount: c2(p.amount), other, what, unpay: reverse.owed };
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.93.0, "Fewer money tools: one tool for each job" (the owner, 26 Dec 2026: "tools that do the same job? ... use one"). Money out
// (bookOut, moneyout.js) is the one path for any line of a saved bank statement that is no member's money. Until now it booked only
// money that went OUT (costs, bank charges, a bank fee on a family's payment); bank interest (money IN with no member) could only be
// booked by Claude's bookBankLine proposal, which stops (new ones are refused; its put-back stays until 24 Jan 2027). This is the one
// new kind of booking, moneyIn: one saved statement line of money in that names no member, booked for exactly its amount.
// The steps are bookOut's, unchanged: Claude or a super admin suggests it (outBookings, open), a super admin checks every open booking
// and asks with one reason (one F-… fix of kind bookOut), and a different full admin approves (never the one who suggested it). Made, it
// is recorded the way bank interest was already booked (bookBankLine): other money in (M-…, confirmed, on the line's date, with the line),
// its ledger entry (kind other, carrying the line, so Bank and fixes ties the two to the cent) and the line marked booked
// (statementLines how 'booked'). So the ledger check and the nightly checks read it as any other money; nothing new is counted.
// These are the pure rules (tested with made-up data); adminmoneyin.js reads the records and makes the booking.
import { whoOf } from './tiematch.js';
import { handTied } from './banklines.js';
import { rand } from './fmt.js';

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const DAY = 864e5;
const LINE_KEY = /^L[0-9a-f]{16}$/;
const short = (k) => String(k || '').slice(0, 7);
const apart = (a, b) => (a && b ? Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / DAY) : Infinity);
const GONE = ['rejected', 'undone', 'withdrawn'];
/** The kind's name in outBookings, and what an admin reads. */
export const KIND = 'moneyIn';
export const WORDS = 'Money in, no member';
/** Other money or a payment of the same amount this many days either side may be the same money (as bookBankLine). */
export const NEAR_DAYS = 3;
/**
 * Claude may suggest only the bank's own interest wording, at most R100 a line (bookBankLine's rule, the security review of #340): a
 * member's transfer with "interest" in its reference never matches. A super admin may suggest any money in that names no member.
 */
export const INTEREST = /^\s*(?:credit\s+)?interest(?:\s+(?:received|earned|paid|capitali[sz]ed))?\s*$/i;
export const ROBOT_MOST = 100;
/** Why Claude may not suggest this line (pure), or '': not the bank's own interest wording, or more than R100 (amount: the line's money in). */
export function robotStop(amount, desc) {
  if (!INTEREST.test(String(desc || '').trim())) return 'is not the bank\'s own interest wording: a super admin suggests it, if it is no member\'s money';
  if (c2(amount) > ROBOT_MOST) return `is ${rand(c2(amount))}: interest over ${rand(ROBOT_MOST)} is suggested by a person: on This statement, open this line and tap Money out`;
  return '';
}

/** The booking's id: its kind and a short hash of the line and amount (as moneyout.rowId), so it is never saved twice. */
export function inId(key, amount, hash8) { return `in-${hash8(`${key}|${c2(amount)}`)}`; }
/** The ledger entry's id is the other money's (M-…): a moneyIn booking keeps the M- number it made (other), never an entry of its own. */

/**
 * A suggested moneyIn booking, cleaned (pure). x: { kind: 'moneyIn', lineKey, amount, reason }; why: the reason as moneyout.cleanReason
 * cleaned it. Returns { row: { id, kind, amount, reason, items: [{ key, part: 'in' }] } } or { error }.
 */
export function cleanIn(x, why, hash8) {
  const r = x || {}, key = String(r.lineKey || '');
  if (!LINE_KEY.test(key)) return { error: 'moneyIn: lineKey must be a bank line key like L0123456789abcdef.' };
  const amount = c2(r.amount);
  if (!(amount >= 0.01 && amount <= 100000) || Math.abs(Number(r.amount) - amount) > 1e-9) return { error: 'moneyIn: amount must be in rands and cents, from R0.01 to R100,000.' };
  if (why.error) return why;
  const row = { kind: KIND, amount, reason: why.reason, items: [{ key, part: 'in' }] };
  return { row: { id: inId(key, amount, hash8), ...row } };
}

/**
 * A moneyIn booking, checked with the records as they are now (pure). r: the booking (r.robot: Claude suggested it). f: { line (bankLines,
 * saved), lineTie (its statementLines record), deps (deposits recorded from it), others (other money records), payments (payments of
 * this amount with no bank record at all), people (for whoOf) }. OK when the line is saved, is money in alone for exactly the amount,
 * names no member, and nothing else holds it or may be this money:
 *   gone  other money already carries the line (booked, by anyone), or the line is booked;
 *   hand  tied to a payment, recorded as a deposit, tied to money added by hand, suggested for a payment, parked or held, or other money
 *         in or a payment with no bank line of the same amount within 3 days (it may be this money: a person decides by hand);
 *         and for Claude: not the bank's own interest wording, or more than R100.
 * Returns { state: 'ok', parts: [{ key, part: 'in', amount }], day, amount, desc } or { state: 'hand' | 'gone', why }.
 */
export function inCheck(r, f = {}) {
  const hand = (why) => ({ state: 'hand', why }), gone = (why) => ({ state: 'gone', why });
  const key = (((r && r.items) || [])[0] || {}).key, k = `bank line ${short(key)}`;
  const { line = null, lineTie = null, deps = [], others = [], payments = [], people = [] } = f;
  if (!line) return hand(`${k} is not saved: upload the statement in Bank and app first`);
  const mine = (others || []).find((o) => o && o.line === key && o.status !== 'rejected' && !o.reverses && !o.reversedBy);
  if (mine) return gone(`${k} is booked already (${mine.no})`);
  if (lineTie && lineTie.how === 'booked') return gone(`${k} is booked already${lineTie.other ? ` (${lineTie.other})` : ''}`);
  const amount = c2(line.in);
  if (Number(line.out) > 0 || Number(line.fee) > 0) return hand(`${k} is not money in alone`);
  if (!(amount > 0)) return hand(`${k} has no money in`);
  if (amount !== c2(r.amount)) return hand(`${k} (${line.d}) is ${rand(amount)} in, not ${rand(r.amount)}`);
  const desc = String(line.desc || '').trim();
  const stop = r.robot ? robotStop(amount, desc) : '';
  if (stop) return hand(`${k} ${stop}`);
  const w = whoOf(desc, { people });
  if (w.bps.length || w.names.length) return hand(`${k} names a member: record it as their payment`);
  if (lineTie && ((lineTie.payNos || []).length || lineTie.bp)) return hand(`${k} is tied to a payment`);
  if (lineTie && lineTie.joinGroup) return hand(`${k} is in the joining fees group ${lineTie.joinGroup}`); // 2.101.0
  if ((deps || []).some((d) => d && d.status !== 'rejected')) return hand(`${k} was recorded as a deposit`);
  if (handTied(line)) return hand(`${k} is tied to money added by hand`);
  if (line.suggest && (line.suggest.payNos || []).length) return hand(`${k} is suggested for ${line.suggest.payNos.join(', ')}`);
  if (line.park || line.movedOff || line.untiedFrom) return hand(`${k} is set aside or held`);
  // Money of the same amount already recorded by hand, or a payment with no bank line, 3 days or less away: it may be this line.
  const near = (d) => apart(d, line.d) <= NEAR_DAYS;
  const o = (others || []).find((x) => x && x.dir === 'in' && !x.line && x.status !== 'rejected' && c2(x.amount) === amount && near(x.day));
  if (o) return hand(`${o.no} (${rand(o.amount)} in on ${o.day}) may be this money`);
  const pay = (payments || []).find((x) => x && !GONE.includes(x.status) && c2(x.amount) === amount && near(x.paidOn));
  if (pay) return hand(`${pay.no} (${rand(pay.amount)}, no bank line) may be this money`);
  return { state: 'ok', parts: [{ key, part: 'in', amount }], day: line.d, amount, desc };
}

/**
 * 2.93.0, the review of #366: Record other money (money.js adminOtherAdd, and its confirm) never books money in again that Money out
 * already booked from its bank line: the same amount, 3 days or less away, as a confirmed other money in tied to its line (booking).
 * The other order is inCheck's (a line is not booked when money of its amount was recorded by hand near it). '' when it is free.
 */
export function bookedAs(dir, amount, day, others) {
  if (dir !== 'in') return '';
  const a = c2(amount);
  const o = (others || []).find((x) => x && x.dir === 'in' && x.line && x.booking && x.status === 'confirmed' && c2(x.amount) === a && apart(x.day, day) <= NEAR_DAYS);
  return o ? `${rand(a)} in on ${o.day} is already booked from the bank statement as ${o.no}. It is not recorded again.` : '';
}

/** What the booking does, in plain words (numbers only, never a bank line's words). */
export function inWords(r) {
  return `${r.day ? `${r.day}: ` : ''}money in, no member ${rand(c2(r.amount))} (bank line ${short(((r.items || [])[0] || {}).key)}) · ${r.reason}`;
}

/**
 * The other money record a moneyIn booking makes once approved (pure): money in, confirmed, on the line's date, with the line and the
 * booking's id, as bookBankLine made bank interest (so Bank and fixes, the ledger check and the undo rules read it the same way).
 */
export function inRecord(r, c, { no, fix, askedBy, approvedBy, approvedByEmail, at }) {
  return { no, dir: 'in', amount: c2(c.amount), day: c.day, reason: String(r.reason || '').slice(0, 120), bankRef: `bank line ${short(c.parts[0].key)}`, status: 'confirmed',
    recordedBy: askedBy || '', decidedBy: approvedBy || '', decidedByEmail: approvedByEmail || '', decidedAt: at, note: `Money out booking ${r.id}${fix ? ` (${fix})` : ''}`.slice(0, 160),
    line: c.parts[0].key, booking: r.id, at };
}

/** Free money-in lines with the bank's own interest wording that name nobody (hints a super admin can suggest with one tap). */
export function inHints({ lines = [], busy = new Set(), named = new Set(), people = [] } = {}) {
  const out = [];
  for (const l of lines || []) {
    if (!l || busy.has(l.key) || named.has(l.key) || l.park || handTied(l)) continue;
    const amount = c2(l.in);
    if (!(amount > 0) || Number(l.out) > 0 || Number(l.fee) > 0 || !INTEREST.test(String(l.desc || '').trim())) continue;
    const w = whoOf(String(l.desc || ''), { people });
    if (w.bps.length || w.names.length) continue;
    out.push({ key: l.key, part: 'in', d: l.d, amount, month: String(l.d || '').slice(0, 7), desc: String(l.desc || '').slice(0, 60), interest: true });
  }
  return out.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.key < b.key ? -1 : 1));
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.48.0 (the owner, 22 December 2026): before members could pay ahead in the app, an admin recorded one contribution as a payment and
// added the rest of the same deposit as credit by hand. So a R150 bank line is an R75 payment and R75 of credit: paid in full, though
// the records did not show it. Here the two are put together again, and for a confirmed payment with no bank line the line that
// probably holds its money is named. Plain functions only: nothing is changed, and a person decides on every probable one.
import { byHand } from './payhistory.js';
import { useBackOf } from './advance.js';
import { whenMs } from './rules.js';

import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")
const c2 = (v) => Math.round(Number(v || 0) * 100) / 100;
const day = (v) => { const t = whenMs(v); return t ? new Date(t + 2 * 36e5).toISOString().slice(0, 10) : ''; };
const apart = (a, b) => (a && b ? Math.abs(Date.parse(a) - Date.parse(b)) / 864e5 : Infinity);
/** The credit was added within this many days of the bank line. */
export const HAND_DAYS = 10;
/** A line may hold this much more than the payment and the credit together (the bank's charge on a cash deposit). */
export const HAND_EXTRA = 5;
/** A line this many days or less from the paid date may be the payment's own. */
export const NEAR_LINE_DAYS = 7;
const isLine = (l) => !!l && /^L/.test(String(l.key || '')) && (l.payNos || []).length > 0;
const live = (p) => !!p && ['confirmed', 'to-check'].includes(p.status);

/**
 * The bank lines with more money on them than the payments they are tied to, after credit added by hand is taken off.
 * members: with creditLog. Returns { hand: Set of the credit entries (the same objects) a bank line proves, spare: Map(line key =>
 * rand left over), proved: Map(line key => { bp, entry }) (2.56.0: which line proves which credit, for Bank vs app) }. A credit is
 * proved by one line only, and only when the line is the payment and the credit to the rand (or up to R5 more): a guess never counts.
 */
export function lineRest({ lines = [], payments = [], members = [] } = {}) {
  const byNo = new Map(payments.map((p) => [p.no, p])), byBp = new Map(members.map((m) => [m.bp, m]));
  const hand = new Set(), spare = new Map(), proved = new Map();
  for (const l of [...lines].filter(isLine).sort((a, b) => (String(a.d) < String(b.d) ? -1 : 1))) {
    const pays = l.payNos.map((n) => byNo.get(n)).filter(live);
    if (!pays.length) continue;
    let left = c2(c2(l.amount) - pays.reduce((t, p) => t + c2(p.amount), 0));
    if (left <= 0.009) continue;
    for (const bp of new Set(pays.map((p) => p.bp))) {
      const e = ((byBp.get(bp) || {}).creditLog || []).filter((x) => byHand(x) && !useBackOf(String(x.reason || '')) && !hand.has(x) && apart(day(x.at), l.d) <= HAND_DAYS)
        .find((x) => left - c2(x.amount) >= -0.009 && left - c2(x.amount) <= HAND_EXTRA + 0.009);
      if (e) { hand.add(e); proved.set(l.key, { bp, entry: e }); left = c2(left - c2(e.amount)); break; }
    }
    if (left > 0.009) spare.set(l.key, left);
  }
  return { hand, spare, proved };
}

/**
 * The bank line that probably holds the money of a confirmed payment not seen in the bank, or null. Only lines already tied to
 * another payment of the same member, near its paid date:
 *   'spare'  the line has at least this much left over
 *   'second' that other payment has another line that covers it, so it does not need this one
 *   'date'   the line has this payment's paid date and amount, and the other payment was paid on another day
 * Returns { line, day, amount, tied: [numbers], how, why }: only record numbers and amounts.
 */
export function probableLine(p, { lines = [], payments = [], spare = new Map() } = {}) {
  const byNo = new Map(payments.map((x) => [x.no, x])), amt = c2(p.amount), all = lines.filter(isLine);
  const near = all.filter((l) => apart(l.d, p.paidOn) <= NEAR_LINE_DAYS && l.payNos.some((n) => n !== p.no && live(byNo.get(n)) && byNo.get(n).bp === p.bp))
    .sort((a, b) => apart(a.d, p.paidOn) - apart(b.d, p.paidOn));
  const say = (l, how, words) => {
    const id = `L${String(l.key).slice(1, 7)}`;
    return { line: id, day: l.d, amount: c2(l.amount), tied: [...l.payNos], how, why: `probably on bank line ${id} (${rand(c2(l.amount))}, ${l.d}): ${words}. Look at the slips, then use Bank lines` };
  };
  for (const l of near) if ((spare.get(l.key) || 0) >= amt - 0.009) return say(l, 'spare', `${rand(spare.get(l.key))} of it is not used by ${l.payNos.join(' and ')}`);
  for (const l of near) {
    if (Math.abs(c2(l.amount) - amt) > 0.009 || l.payNos.length !== 1) continue;
    const o = byNo.get(l.payNos[0]), rest = all.filter((x) => x.key !== l.key && x.payNos.length === 1 && x.payNos[0] === o.no);
    // Two lines on the same day for the same amount may be one line saved twice: that proves nothing.
    if (rest.some((x) => x.d !== l.d && c2(x.amount) >= c2(o.amount) - 0.009)) return say(l, 'second', `${o.no} has another bank line of its own`);
    if (l.d === p.paidOn && o.paidOn && o.paidOn !== l.d) return say(l, 'date', `it has this payment's date, and ${o.no} was paid on ${o.paidOn}`);
  }
  return null;
}

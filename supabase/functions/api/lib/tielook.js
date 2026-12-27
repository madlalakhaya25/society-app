// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.72.0, "Ties to look at" (auto-linking, option 1): before 2.72.0 the money check's "Save this check" tied lines with one tap on a
// loose rule (a BP number or a name, within R5 and 10 days, the closest first, with no check that nothing else fits). 702 of the 857
// ties on 24 Dec 2026 came from it, and a few look wrong. The app never changes those ties by itself: this list (super admins, read
// only) shows the ones a person should look at, with the usual Put back and Move (the same approvals as always).
// A one-tap tie is listed when all of these hold:
//   - it ties one bank line to one confirmed payment, and was made by a person with one tap (no "how": not the app, not two admins,
//     not a split or a group, not Claude); 2.104.0: also one chosen by the admin who confirmed the payment (how 'confirm', confirmline.js);
//   - another money-in bank line names that payment's member (their BP number and no other), on the payment's own paid date, for
//     exactly its amount (or R5 more on a cash deposit);
//   - that other line is free, or tied to something else (not to this payment);
//   - the tied line is not as good: it does not name only that member on the paid date;
//   - and it is not only a swap: when the other line is tied to another payment of the same member and amount and the tied line names
//     that member too, the money is the same either way.
// Pure: it only reads what it is given. Numbers only go out (P- and BP- numbers, days, amounts, line keys), never a line's words.
import { refBps, last4Of } from './payers.js';

const c = (v) => Math.round(Number(v || 0) * 100);
const DAY = 864e5;
const days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / DAY);
const isCashLine = (desc) => /\b(?:cash|atm)\b/i.test(String(desc || ''));
/** The members a line names by BP number (the one BP reader, payers.js). */
const bpsOf = (l) => refBps(String(l.desc || ''), last4Of(String(l.desc || '')));

/**
 * The one-tap ties to look at (pure).
 *   lines: every saved bank line { key, d, desc, in }; ties: every statementLines doc; payments: every payment;
 *   recorded: Map(line key => payment no) for lines recorded as a payment (deposits)
 * Returns [{ no, bp, amount (cents), paidOn, tied: { key, d, days (from the paid date), names (does it name the member) },
 *   better: { key, d, tiedTo (P- number or '') } }], by payment number.
 */
export function tiesToLook({ lines = [], ties = [], payments = [], recorded = new Map() } = {}) {
  const byKey = new Map(lines.filter((l) => l && l.key).map((l) => [l.key, l]));
  const byNo = new Map(payments.map((p) => [p.no, p]));
  const tieOf = new Map(ties.filter((t) => t && t.key).map((t) => [t.key, t]));
  const holder = (key) => { const t = tieOf.get(key); if (t && (t.payNos || []).length) return t.payNos; return recorded.has(key) ? [recorded.get(key)] : []; };
  // The money-in lines that name exactly one member, by member.
  const named = new Map();
  for (const l of byKey.values()) {
    if (!(c(l.in) > 0)) continue;
    const b = bpsOf(l);
    if (b.length === 1) named.set(b[0], (named.get(b[0]) || []).concat([l]));
  }
  const out = [];
  for (const t of ties) {
    if (!t || !/^L/.test(String(t.key)) || (t.how && t.how !== 'confirm') || t.robot || (t.payNos || []).length !== 1) continue;
    const p = byNo.get(t.payNos[0]), old = byKey.get(t.key);
    if (!p || p.status !== 'confirmed' || !old || !p.bp || !p.paidOn) continue;
    const oldNames = bpsOf(old).length === 1 && bpsOf(old)[0] === p.bp;
    if (oldNames && old.d === p.paidOn) continue; // the tied line is as good as any
    const fits = (l) => c(l.in) === c(p.amount) || (isCashLine(l.desc) && c(l.in) === c(p.amount) + 500);
    for (const l of named.get(p.bp) || []) {
      if (l.key === t.key || l.d !== p.paidOn || !fits(l)) continue;
      const has = holder(l.key);
      if (has.includes(p.no)) continue;
      // Only a swap: the other line holds another payment of the same member and amount, and the tied line names the member too.
      const swap = has.length === 1 && oldNames && byNo.has(has[0]) && byNo.get(has[0]).bp === p.bp && c(byNo.get(has[0]).amount) === c(p.amount);
      if (swap) continue;
      out.push({ no: p.no, bp: p.bp, amount: c(p.amount), paidOn: p.paidOn, tied: { key: t.key, d: old.d, days: days(old.d, p.paidOn), names: oldNames },
        better: { key: l.key, d: l.d, tiedTo: has.join(' and ') } });
      break;
    }
  }
  return out.sort((a, b) => (a.no < b.no ? -1 : 1));
}

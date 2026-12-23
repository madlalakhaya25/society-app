// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.48.0: a bank line proves only the money on it. Before, one R150 line could be saved for payments worth more than R150, and all of
// them then counted as seen in the bank. Plain functions only.
import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")
const cents = (v) => Math.round(Number(v || 0) * 100);

/**
 * The lines in next that would tie payments to less money than they are worth. Lines and payments that hang together are added up
 * together: one payment may come in on two lines, and one line may pay for two members.
 *   next: the lines being saved [{ key, amount, payNos, rest? }] (rest: a person said where the rest came in: not stopped)
 *   had:  the lines already saved; pays: the confirmed and waiting payments [{ no, amount }] (any other payment counts as R0)
 * Returns [{ key, line, pays, payNos, why }] with the totals in rand.
 */
export function overLines(next, had = [], pays = []) {
  const amount = new Map(pays.map((p) => [String(p.no), cents(p.amount)]));
  const bank = (l) => /^L/.test(String(l.key)) && (l.payNos || []).length > 0;
  const now = new Map([...had, ...next].map((l) => [l.key, l])); // a line saved again replaces what was saved
  const lines = [...now.values()].filter(bank), byPay = new Map();
  for (const l of lines) for (const n of l.payNos) byPay.set(n, (byPay.get(n) || []).concat([l]));
  const out = [];
  for (const l of next.filter(bank)) {
    if (l.rest) continue;
    const seen = new Set([l.key]), nos = new Set(), queue = [l];
    let total = 0;
    while (queue.length) {
      const x = queue.pop(); total += cents(x.amount);
      for (const n of x.payNos) {
        if (nos.has(n) || !amount.has(n)) continue;
        nos.add(n);
        for (const y of byPay.get(n) || []) if (!seen.has(y.key)) { seen.add(y.key); queue.push(y); }
      }
    }
    const worth = [...nos].reduce((t, n) => t + amount.get(n), 0);
    if (worth > total) out.push({ key: l.key, line: total / 100, pays: worth / 100, payNos: [...nos].sort(), why: `The bank shows ${rand(total / 100)}, but ${[...nos].sort().join(' and ')} ${nos.size > 1 ? 'are' : 'is'} ${rand(worth / 100)}.` });
  }
  return out;
}

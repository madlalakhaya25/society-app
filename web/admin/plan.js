// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Plain English lines for where a payment's money goes, for the admin record form and the confirm card (rules in money.js).
import { R } from './format.js';
import { allocate, ROUND, MAX_ADVANCE, advanceCount, defaultItems, planFor, quickSteps } from './money.js';
const itemName = (it, closed) => (it === 'REG' ? 'Joining fee' : 'Contribution ' + it + (closed && closed.has(it) ? ' (closed, was owing)' : ''));

/** Cash paid in at a bank or an ATM: the same as the server's rules.js cashPaid (a unit test compares them). */
export const cashPaid = (p) => !!p && (p.method === 'Cash deposit' || /\b(?:cash|atm)\b/i.test(String(p.from || '')));
/**
 * Plain lines for a plan: what is paid, what stays unpaid, what is kept as credit. kind: ok | part | no | ahead | fund.
 * closedIds: contributions known to be closed (for older payments saved before plan.closed existed). cash: paid in cash at a bank or ATM (cashPaid).
 */
export function planLines(plan, levy, closedIds = [], cash = false) {
  const lines = [], closed = new Set([...(plan.closed || []), ...closedIds]);
  const took = plan.took || {};
  (plan.paid || []).forEach((it) => lines.push({ kind: 'ok', text: `${R(took[it] ?? 0)}  ${itemName(it, closed)}` }));
  Object.entries(plan.short || {}).forEach(([it, rest]) => lines.push(took[it] > 0
    ? { kind: 'part', text: `${R(took[it])}  towards ${itemName(it, closed)}: ${R(rest)} still to pay, so it stays unpaid` }
    : { kind: 'no', text: `${itemName(it, closed)} not paid: ${R(rest)} still to pay` }));
  const l = Number(levy || 0), c = Number(plan.credit || 0);
  if (c > 0) {
    const n = l > 0 && c % l === 0 ? c / l : 0;
    lines.push({ kind: 'ahead', text: `${R(c)}  kept for ${n === 1 ? 'the next contribution' : n > 1 ? `the next ${n} contributions` : 'later contributions (credit)'}` });
  }
  // 2.55.0: help to finish (boost.js): the member's choice, kept as credit first and given when the payment is confirmed.
  // 2.62.0: one line for each family when a payment helps several (plan.helps { C-…: rands }); one family before (plan.boost).
  if (plan.helps && typeof plan.helps === 'object') Object.entries(plan.helps).filter(([, a]) => Number(a) > 0).forEach(([no, a]) => lines.push({ kind: 'ahead', text: `${R(a)}  to help finish for ${no} (the member's choice; it stays credit if that has closed)` }));
  else if (Number(plan.boost) > 0) lines.push({ kind: 'ahead', text: `${R(plan.boost)}  to help finish for a family (the member's choice; it stays credit if that has closed)` });
  if (plan.roundup > 0) lines.push({ kind: 'fund', text: plan.pot ? `${R(plan.roundup)}  for the boost pot (the member's choice)` : `${R(plan.roundup)}  ${cash ? 'cash deposit fee, kept by the society' : 'round-up kept by the fund'} (${R(ROUND)} or less)` });
  return lines;
}

/** The quick amount buttons: what is owed, then that plus 1 to 3 contributions ahead; with nothing owed, 1 to 6 ahead. */
export function quickAmounts(info) {
  return quickSteps(info).map((q) => ({ amount: q.amount, label: q.n === 0 ? `What's owed ${R(q.amount)}` : q.owed ? `+${q.n} ahead ${R(q.amount)}` : `${q.n} ahead ${R(q.amount)}` }));
}

export { allocate, ROUND, MAX_ADVANCE, advanceCount, defaultItems, planFor };

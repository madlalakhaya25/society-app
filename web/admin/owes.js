// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.32.0: the "Owes now" line under a member's name on their page (full admins), from what the server says they owe right now
// (adminOwed, the same answer Record a payment uses). One line, so an admin sees it before anything else:
//   "Owes R75 now (L-0007, due Tue, 26 Nov)", "Owes R140 now (joining fee, L-0007)", or "All paid".
// Nothing here reads the page or the server: the unit tests check it (tests/unit/owes.test.mjs).
import { rand, fmtDay } from './fmt.js';

/**
 * info: adminOwed's answer ({ owed: [{ no, amount, due }], waiting: [{ no, amount }] }). Returns { text, paid } or null when there
 * is no answer. The date is the first item's due date (the oldest: what money pays first). Payments waiting for a check are
 * already left out of what is owed; the line says so, so "All paid" never hides a payment nobody has checked yet.
 */
export function owesLine(info, now = new Date()) {
  if (!info || !Array.isArray(info.owed)) return null;
  const owed = info.owed.filter((o) => o && Number(o.amount) > 0);
  const waiting = (Array.isArray(info.waiting) ? info.waiting : []).reduce((t, w) => t + Number((w && w.amount) || 0), 0);
  const wait = waiting > 0 ? ` · ${rand(waiting)} waiting for a check` : '';
  if (!owed.length) return { text: `All paid${wait}`, paid: true };
  const total = owed.reduce((t, o) => t + Number(o.amount), 0);
  const names = owed.map((o) => (o.no === 'REG' ? 'joining fee' : String(o.no)));
  const due = owed[0].due ? fmtDay(owed[0].due, 'en-ZA', now) : '';
  return { text: `Owes ${rand(total)} now (${names.join(', ')}${due ? `, due ${due}` : ''})${wait}`, paid: false };
}

/**
 * 2.55.2: for giving back the credit of a member who left: what they were kept owing from closed contributions (member.arrears, not
 * paid since, less any part payment), or ''. Only shown to the two admins. 2.57.2: what they owed when they left is kept back from the
 * refund (the server's refunds.js refundSplit, which also counts contributions that were open when they left).
 */
export function refundOwes(m) {
  const paid = (m && m.calls) || {}, part = (m && m.part) || {};
  const kept = Object.entries((m && m.arrears) || {}).filter(([id]) => !paid[id]).sort(([a], [b]) => (a < b ? -1 : 1));
  const total = kept.reduce((t, [id, a]) => t + Math.max(0, Number((a || {}).amount || 0) - Number(part[id] || 0)), 0);
  return total > 0 ? `Kept owing when they closed: ${rand(total)} (${kept.map(([id]) => id).join(', ')}). It is kept back from the credit.` : '';
}

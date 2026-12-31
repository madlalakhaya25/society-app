// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// What a member who left was kept owing, for giving back their credit. What a member owes now is on their name card since 2.124.0
// (memberstate.js contribRow; the line "Owes now" of 2.32.0 was here). Nothing here reads the page or the server (tests/unit/owes.test.mjs).
import { rand } from './fmt.js';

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

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.38.0: "Credit used for a contribution, missing from the history", a repair (supabase/functions/api/lib/usedline.js and
// adminusedline.js). Check first (nothing is saved): who would be fixed (member, contribution, amount, the date the line gets) and
// who is not and why. Then Why and Send for approval: a different full admin approves it. Only BP and contribution numbers are
// shown, never names. 2.41.0: in Fix the money > Credit (fixmoney.js draws the check and the send step); these are its words, and
// it also finds a contribution put back to unpaid by a correction with no "Used for" line (BP-0006's kind). Only format.js is
// imported, so the words can be tested.
import { fmtDate, R } from './format.js';

export const TITLE = 'Credit used for a contribution, missing from the history';

/** When the added line is dated, in words (adminusedline.js DATED). */
const WHEN = { credit: 'when the credit paid it', source: 'just after the credit came in', opened: 'when the contribution opened', before: 'just before the correction' };
const dated = (f) => `dated ${fmtDate(f.at)} (${WHEN[f.dated] || WHEN.opened})${f.putBack ? ', then put back to unpaid by a correction' : ''}`;
/** "Run the money check now" (app.js data-mcnow: opens the Money check page and runs it). */
export const runCheckBtn = () => '<button class="btn" type="button" data-mcnow="1">Run the money check now</button>';

/** What the check found, in lines (pure: tested). r: adminUsedLineRepair's answer with dryRun. */
export function usedLineText(r) {
  const fix = r.fix || [], no = r.refuse || [];
  return {
    fix: fix.map((f) => `${f.bp} · ${f.id} · ${R(f.amount)} · ${dated(f)}`),
    refuse: no.map((x) => `${x.bp}${x.id ? ' · ' + x.id : ''}: ${x.why}`),
    head: fix.length ? `${fix.length} ${fix.length === 1 ? 'member' : 'members'} to fix: one "Used for" line each. Their credit does not change.` : 'Nothing to fix: no member meets every rule.',
    later: r.later ? `${r.later} more after these are approved: check again then.` : '',
  };
}

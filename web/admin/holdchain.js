// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.39.1: "Support holds after a restore, checked again", a one-time repair (supabase/functions/api/lib/holdchain.js and
// adminholdchain.js). Check first (nothing is saved): each hold it would change (member, contribution, from when, void or put back,
// and why) and the later holds it leaves and why. Then Why and Send for approval: a different full admin approves it. Only BP,
// contribution and payment numbers are shown, never names. 2.41.0: in Fix the money > Support holds (fixmoney.js draws the check
// and the send step); these are its words. Only format.js is imported, so the words can be tested.
import { fmtWhen } from './format.js';

export const TITLE = 'Support holds after a restore, checked again';

/** What the check found, in lines (pure: tested). r: adminHoldChainRepair's answer with dryRun. */
export function holdChainText(r) {
  const fix = r.fix || [];
  const n = fix.reduce((t, f) => t + (f.changes || []).length, 0);
  const ids = (c) => [c.callId, ...(c.also || [])].join(' and ');
  return {
    fix: fix.flatMap((f) => (f.changes || []).map((c) => `${f.bp} · ${ids(c)} · on hold from ${fmtWhen(c.since)}: ${c.how === 'void' ? 'void (paid in time)' : `put back, ends ${fmtWhen(c.until)}`}`
      + ` (was ${c.was && c.was.void ? 'void' : c.was && c.was.until ? `until ${fmtWhen(c.was.until)}` : 'on'}). Why: ${c.why}. Restored payment: ${f.from}`)),
    keep: (r.keep || []).map((k) => `${k.bp} · ${ids(k)} · on hold from ${fmtWhen(k.since)}: ${k.why}`),
    refuse: (r.refuse || []).map((x) => `${x.bp}: ${x.why}`),
    head: n ? `${n} ${n === 1 ? 'hold' : 'holds'} to change, for ${fix.length} ${fix.length === 1 ? 'member' : 'members'}. No money or credit changes.` : 'Nothing to change: every hold after a restore is already right.',
    later: r.later ? `${r.later} more members after these are approved: check again then.` : '',
  };
}

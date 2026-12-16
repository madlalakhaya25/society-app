// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.23.0, a one-off repair: the support holds that ended before 2.23.0 were deleted without a record (only the activity log has
// them). This works out each member's past holds from the log, so the hold-gap rule (rules.holdStops) sees them too. Plain
// functions with no database access, so they can be tested on their own; adminRebuildHolds (adminsuper.js) reads and saves.
import * as rules from './rules.js';

/** Two times this close (ms) are the same hold start: the log line and member.onHold.since are written in the same step. */
export const SAME_START_MS = 15 * 60e3;

/** "BP-0001: L-0003 not paid in 5 days" → { bp, callId }, or null. */
export function startOf(details) {
  const m = String(details || '').match(/^(BP-\d+):\s*(L-\d+)\b/);
  return m ? { bp: m[1], callId: m[2] } : null;
}
/** "BP-0001: joined after L-0003 was due, …" or "BP-0001: Payment time is now 5 days, …" → { bp, why }, or null. */
export function liftOf(details) {
  const m = String(details || '').match(/^(BP-\d+):\s*(.*)$/);
  if (!m) return null;
  return { bp: m[1], why: /joined after/i.test(m[2]) ? 'joined-late' : 'not-due' };
}

/** Did this confirmed payment pay contribution c? Its plan when kept (applied.paid), else the items it was for. */
const paysCall = (p, c) => (p.applied && Array.isArray(p.applied.paid) ? p.applied.paid.includes(c) : (p.items || []).map(String).includes(c));

/**
 * One member's past holds from the log, as rules.endHold would have kept them.
 *   member: as stored (onHold, holds, creditLog)   starts: [{ at, callId }] her 'Support on hold' lines   lifts: [{ at, why }] her
 *   'Support hold lifted' lines   payments: her confirmed payments
 * For each start: it ends at the first of these that comes after it (and before her next hold started: one hold at a time):
 *   - the app lifted it ('Support hold lifted'): kept void, never a stop (rules.VOID_ENDS);
 *   - a confirmed payment that paid that contribution (by when it was confirmed): the hold ends when that payment REACHED THE APP
 *     (receivedAt), never before the hold began;
 *   - credit used for it (creditLog "Used for L-…", the last 20 lines are kept): when the credit was applied.
 * A start that is her current hold is left alone (it ends the normal way); one already in member.holds is not added again (so it
 * can be run twice); one with no end found is counted as unsure and not added (an admin looks at it by hand).
 * Returns { add: [records], counts: { found, already, current, added, void: n, unsure } }. Nothing is changed.
 */
export function pastHolds(member, starts = [], lifts = [], payments = []) {
  const ms = rules.whenMs, add = [], counts = { found: 0, already: 0, current: 0, added: 0, void: 0, unsure: 0 };
  const st = starts.filter((x) => ms(x.at)).slice().sort((a, b) => ms(a.at) - ms(b.at));
  const have = Array.isArray(member && member.holds) ? member.holds : [];
  const used = ((member && member.creditLog) || []).filter((c) => c && Number(c.amount) < 0 && /^Used for L-\d+$/.test(String(c.reason || '')));
  st.forEach((x, i) => {
    counts.found++;
    const s = ms(x.at), next = i + 1 < st.length ? ms(st[i + 1].at) : Infinity, c = String(x.callId);
    if (have.some((h) => rules.holdIds(h).includes(c) && Math.abs(ms(h.since) - s) <= SAME_START_MS)) { counts.already++; return; }
    const h = member && member.onHold;
    if (h && rules.holdIds(h).includes(c) && i === st.length - 1) { counts.current++; return; }
    const ends = [];
    const lift = lifts.filter((l) => ms(l.at) >= s && ms(l.at) < next).sort((a, b) => ms(a.at) - ms(b.at))[0];
    if (lift) ends.push({ t: ms(lift.at), rec: { until: new Date(ms(lift.at)), endedBy: lift.why === 'joined-late' ? 'joined-late' : 'not-due', ref: '', void: true } });
    const pay = payments.filter((p) => p && p.status === 'confirmed' && paysCall(p, c)).map((p) => ({ p, t: ms(p.decidedAt) || ms(p.receivedAt) }))
      .filter((q) => q.t >= s && q.t < next + SAME_START_MS).sort((a, b) => a.t - b.t)[0];
    if (pay) ends.push({ t: pay.t, rec: { until: new Date(Math.max(ms(pay.p.receivedAt) || pay.t, s)), endedBy: 'payment', ref: pay.p.no } });
    const cr = used.filter((u) => u.reason === `Used for ${c}` && ms(u.at) >= s && ms(u.at) < next + SAME_START_MS).sort((a, b) => ms(a.at) - ms(b.at))[0];
    if (cr) ends.push({ t: ms(cr.at), rec: { until: new Date(ms(cr.at)), endedBy: 'credit', ref: '' } });
    const end = ends.sort((a, b) => a.t - b.t)[0];
    if (!end) { counts.unsure++; return; }
    add.push({ callId: c, since: new Date(s), ...end.rec, rebuilt: true });
    counts.added++;
    if (end.rec.void) counts.void++;
  });
  return { add, counts };
}

/** The member's holds with the rebuilt ones added, oldest first. */
export function withPastHolds(member, add) {
  const ms = rules.whenMs;
  return (Array.isArray(member.holds) ? member.holds : []).concat(add || []).sort((a, b) => ms(a.since) - ms(b.since));
}

/** Add up the counts of several members. */
export function sumCounts(list) {
  const out = { found: 0, already: 0, current: 0, added: 0, void: 0, unsure: 0 };
  for (const c of list) for (const k of Object.keys(out)) out[k] += Number(c[k] || 0);
  return out;
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.38.0, a one-time repair (the owner, 20 December 2026): "Credit used for a contribution, missing from the history". When credit
// paid an early contribution (the first one, L-0001, before the full credit history of 2.30.0), the app took the money off
// member.credit and marked the contribution 'credit', but wrote no "Used for L-…" line. The balance is right; only the line is
// missing, so the nightly money check (nightcheck.js) finds three things for each such member: "credit" (the history adds up to the
// contribution's amount more than the credit), "calls" (marked paid from credit, but no credit was used for it) and "collected"
// (the contribution collected that much less from credit). The repair adds the missing line and nothing else.
// These are the pure rules (tested with made-up data); lib/adminusedline.js asks for it and makes it after a second admin approves.
// A member is fixed only when every one of these holds (strict: anything else is "not fixed, check by hand", with the reason):
//   1. the contribution is marked 'credit' in member.calls;
//   2. the whole credit history has no "Used for <id>" for it (net of "<id> owed again" lines: nightcheck.js creditUsed);
//   3. the history adds up to exactly member.credit plus the contribution's amount (the call's amount, or the society's levy);
//   4. the contribution exists;
//   and it is the only contribution of that member with rules 1 and 2 (two missing lines cannot be told apart by one gap).
// The line is dated when the credit was used, when that is known (a support hold for that contribution that the credit ended:
// holds[].endedBy 'credit', its until), and otherwise when the contribution opened (marked approx). Nothing else changes:
// member.credit, member.calls, payments and the money ledger stay as they are.
// 2.41.0, the same repair for a second case (the owner, 21 December 2026, BP-0006): credit paid a contribution and no "Used for" line
// was written, then an admin gave the credit back with a correction ("Correction: L-0001 put back to unpaid; it had been paid from
// credit that came from P-0302") and the contribution was later paid by a payment. The contribution is not 'credit' any more, so
// rule 1 does not hold, but the history is the contribution's amount more than the credit all the same. A member is fixed for it
// when: the history has such a correction (a positive line, advance.js useBackOf) for one contribution, with fewer "Used for" lines
// for it than lines giving it back (putBackGaps); that is the only such contribution; the gap is exactly what is missing; and the
// contribution exists. The line is dated before the correction: when the credit ended a hold for it, else just after the credit
// line of the payment the correction names (P-…), else when the contribution opened, else a minute before the correction (approx
// unless the hold says when). The balance never changes.
import * as rules from './rules.js';
import { creditUsed } from './nightcheck.js';
import { useBackOf } from './advance.js';

import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const R = (n) => rand(c2(n)); // 2.58.0: as on every page
/** The name the repair puts on each line it adds (line.repair), so the line can always be told from one the app wrote at the time. */
export const REPAIR = 'credit-used-line-2.38.0';
/** What the second admin approves (fixes.js kind) and what Repair tools calls it. */
export const KIND = 'usedLine';
export const LABEL = 'Credit used for a contribution, missing from the history';

/** When credit paid this contribution, when the member's holds say so (a hold for it that the credit ended), else 0. */
export function creditUsedAt(member, id) {
  const ended = ((member && member.holds) || []).filter((h) => h && h.endedBy === 'credit' && (String(h.callId || '') === id || (h.also || []).includes(id)));
  return ended.reduce((t, h) => Math.max(t, rules.whenMs(h.until) || 0), 0);
}

/**
 * 2.41.0: contributions whose use of credit was given back by an admin's "put back to unpaid … paid from credit" correction, with
 * fewer "Used for" lines than lines giving the credit back (pure). history: the whole credit history. Returns [{ id, amount (what is
 * missing), at (the latest such correction, ms), from (the P number the correction names, or '') }], in contribution order.
 */
export function putBackGaps(history) {
  const uses = {}, backs = {}, corr = {};
  for (const e of history || []) {
    const why = String((e && e.reason) || ''), a = c2(e && e.amount);
    const u = /^Used for (L-\d+)$/.exec(why);
    if (u && a < 0) uses[u[1]] = c2((uses[u[1]] || 0) - a);
    const b = useBackOf(why);
    if (!b || !(a > 0)) continue;
    backs[b] = c2((backs[b] || 0) + a);
    if (/put back to unpaid/i.test(why)) {
      const t = rules.whenMs(e.at) || 0;
      if (!corr[b] || t >= corr[b].at) corr[b] = { at: t, from: (/\b(P-\d{4,6})\b/.exec(why) || [])[1] || '' };
    }
  }
  return Object.keys(backs).filter((id) => corr[id] && backs[id] - (uses[id] || 0) > 0.009).sort()
    .map((id) => ({ id, amount: c2(backs[id] - (uses[id] || 0)), at: corr[id].at, from: corr[id].from }));
}

/** 2.41.0: when the missing line of a put-back contribution goes (before the correction): { at (ms), dated }. */
function putBackAt(member, history, g, call) {
  const before = (t) => t > 0 && (!g.at || t < g.at);
  const held = creditUsedAt(member, g.id);
  if (before(held)) return { at: held, dated: 'credit' };
  const src = g.from ? (history || []).filter((e) => e && c2(e.amount) > 0 && (String(e.ref || '') === g.from || String(e.reason || '').includes(`(${g.from})`)))
    .map((e) => rules.whenMs(e.at) || 0).filter((t) => before(t + 1000)).sort((a, b) => a - b)[0] : 0;
  if (src) return { at: src + 1000, dated: 'source' };
  const opened = rules.whenMs(call && call.openedAt) || 0;
  if (before(opened)) return { at: opened, dated: 'opened' };
  return g.at ? { at: g.at - 60e3, dated: 'before' } : { at: 0, dated: '' };
}

/**
 * What the repair does for one member (pure). member: with creditLog as the whole credit history (credits.withFullCredit).
 * calls: { [id]: call } every contribution. levy: the society's contribution amount. Returns { fix: [one at most], refuse: [] }:
 *   fix:    { bp, id, amount, at (ms), dated: 'credit' | 'opened' }
 *   refuse: { bp, id ('' when no contribution is involved), why }
 * A member whose history adds up and who has no line missing gives neither.
 */
export function memberPlan(member, calls, levy = 0) {
  const m = member || {}, bp = String(m.bp || '');
  const history = m.creditLog || [];
  const sum = c2(history.reduce((t, e) => t + c2(e && e.amount), 0)), have = c2(m.credit), gap = c2(sum - have);
  const used = creditUsed(history);
  const missing = Object.entries(m.calls || {}).filter(([id, how]) => /^L-\d+$/.test(id) && how === 'credit' && !(used[id] > 0.009)).map(([id]) => id).sort();
  const out = { fix: [], refuse: [] };
  const apart = `credit ${R(have)}, its credit history adds up to ${R(sum)}`;
  if (!missing.length) {
    if (Math.abs(gap) <= 0.009) return out;
    // 2.41.0: a use given back by an admin's correction, with no "Used for" line for it.
    const pb = putBackGaps(history);
    if (pb.length > 1) {
      for (const g of pb) out.refuse.push({ bp, id: g.id, why: `${pb.length} contributions (${pb.map((x) => x.id).join(', ')}) were put back to unpaid with no "Used for" line; one gap of ${R(gap)} cannot tell which is which: check by hand` });
      return out;
    }
    if (pb.length === 1) {
      const g = pb[0], call = (calls || {})[g.id];
      if (!call) { out.refuse.push({ bp, id: g.id, why: `${g.id} was put back to unpaid, but there is no contribution ${g.id}: check by hand` }); return out; }
      if (Math.abs(gap - g.amount) > 0.009) { out.refuse.push({ bp, id: g.id, why: `${apart}: ${R(gap)} apart, not the ${R(g.amount)} put back for ${g.id}: check by hand` }); return out; }
      const when = putBackAt(m, history, g, call);
      if (!when.at) { out.refuse.push({ bp, id: g.id, why: `the time of the correction for ${g.id} is not known: check by hand` }); return out; }
      out.fix.push({ bp, id: g.id, amount: g.amount, at: when.at, dated: when.dated, putBack: true });
      return out;
    }
    out.refuse.push({ bp, id: '', why: `${apart}, but every contribution paid from credit has its "Used for" line. Something else made the gap (for example a correction): check by hand` });
    return out;
  }
  if (missing.length > 1) {
    for (const id of missing) out.refuse.push({ bp, id, why: `${missing.length} contributions paid from credit (${missing.join(', ')}) have no "Used for" line; one gap of ${R(gap)} cannot tell which is which: check by hand` });
    return out;
  }
  const id = missing[0], call = (calls || {})[id];
  if (!call) { out.refuse.push({ bp, id, why: `${id} is marked paid from credit, but there is no contribution ${id}: check by hand` }); return out; }
  const amount = c2(call.amount || levy || 0);
  if (!(amount > 0)) { out.refuse.push({ bp, id, why: `${id} has no amount: check by hand` }); return out; }
  if (Math.abs(gap - amount) > 0.009) {
    const part = c2(Math.max(0, Number((m.partBeforeCredit || {})[id] || 0)));
    out.refuse.push({ bp, id, why: `${apart}: ${R(gap)} apart, not the ${R(amount)} of ${id}${part > 0 ? ` (${R(part)} was part-paid before credit paid the rest)` : ''}: check by hand` });
    return out;
  }
  const usedAt = creditUsedAt(m, id), opened = rules.whenMs(call.openedAt) || 0;
  if (!usedAt && !opened) { out.refuse.push({ bp, id, why: `${id} has no opening time and the credit's time is not known: check by hand` }); return out; }
  out.fix.push({ bp, id, amount, at: usedAt || opened, dated: usedAt ? 'credit' : 'opened' });
  return out;
}

/**
 * The repair for the whole society (pure): every member's memberPlan, in BP order. members: with whole histories. calls: a list.
 * own: the asking admin's own BP number, or a list (never fixed by them: listed as not fixed). Returns { fix, refuse }.
 */
export function usedLinePlan(members, calls, levy = 0, { own = '' } = {}) {
  const byId = Object.fromEntries((calls || []).filter((c) => c && c.id).map((c) => [c.id, c]));
  const fix = [], refuse = [];
  const mine = [own].flat().map((b) => String(b || '').toUpperCase()).filter(Boolean);
  for (const m of [...(members || [])].sort((a, b) => (String(a.bp) < String(b.bp) ? -1 : 1))) {
    const p = memberPlan(m, byId, levy);
    for (const f of p.fix) {
      if (mine.includes(String(f.bp).toUpperCase())) refuse.push({ bp: f.bp, id: f.id, why: 'your own membership: a different super admin must ask for it' });
      else fix.push(f);
    }
    refuse.push(...p.refuse);
  }
  return { fix, refuse };
}

/**
 * The line the repair adds, for rules.creditNote. by and approvedBy: the admin who asked and the one who approved; at: now.
 * by 'The app' as the line the app should have written; repair names the repair, and approx says it is dated when the contribution
 * opened (the real time was not kept).
 */
export function repairLine(f, { by = '', approvedBy = '', at = new Date() } = {}) {
  return { amount: -c2(f.amount), reason: `Used for ${f.id}`, by: 'The app', at: new Date(f.at), repair: REPAIR, repairedBy: String(by || '').slice(0, 80),
    approvedBy: String(approvedBy || '').slice(0, 80), repairedAt: at, ...(f.dated && f.dated !== 'credit' ? { approx: true } : {}), ...(f.putBack ? { putBack: true } : {}) };
}

/** The same fix, for comparing what was asked with what the rules give when it is approved. */
export const fixKey = (f) => `${f.bp}|${f.id}|${c2(f.amount)}`;

/**
 * One line for Needs your approval and the log: BP and contribution numbers and amounts only, never a name. Grouped by
 * contribution: "L-0001 (R75 each): BP-0003, BP-0007 · 1 not fixed, check by hand: BP-0011".
 */
export function summaryOf(plan) {
  const by = {};
  for (const f of plan.fix) (by[`${f.id}|${c2(f.amount)}`] = by[`${f.id}|${c2(f.amount)}`] || []).push(f.bp);
  const groups = Object.entries(by).sort().map(([k, bps]) => { const [id, amt] = k.split('|'); return `${id} (${R(amt)} each): ${bps.join(', ')}`; });
  const left = [...new Set(plan.refuse.map((r) => r.bp))];
  const back = plan.fix.filter((f) => f.putBack).map((f) => `${f.bp} ${f.id}`);
  return `${plan.fix.length} "Used for" ${plan.fix.length === 1 ? 'line' : 'lines'} to add, credit not changed · ${groups.join(' · ') || 'none'}${back.length ? ` · put back to unpaid by a correction: ${back.join(', ')}` : ''}`
    + `${left.length ? ` · ${left.length} not fixed, check by hand: ${left.join(', ')}` : ''}`;
}

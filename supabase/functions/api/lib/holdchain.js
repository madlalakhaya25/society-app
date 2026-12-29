// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.39.1: after a restore, the member's later holds are checked again with all her money (the owner's case of 20 December 2026,
// data not kept here). The 2.37.0 restore (restore.js holdsCovered) put right only the holds the restored payment's own rands
// paid, one R75 for one R75 hold. It did not follow the chain: with that money back, a later payment of hers paid a contribution
// earlier, and so a later hold may never have been deserved. And when two contributions were due at once (one hold is kept for the
// older one only), it could void a hold although she was still a contribution short at the time.
// The rule here, the same for the restore and the repair (lib/adminholdchain.js), and pure (no database), so it can be tested alone:
//   - her money: what each of her confirmed payments put towards contributions (its parts, ledger.js: contrib + ahead; never the
//     joining fee or a round-up), counted from when it REACHED THE APP (receivedAt), as every hold rule does; less credit taken off
//     by hand (refunds, an admin's minus). Credit added by hand is not counted: the rule may only ever void fewer holds.
//   - what she owed: every contribution she owes (paid, kept owing, or open and joined in time), from her own due time for it (the
//     due time it had, or later with extra time two admins gave: rules.memberDue).
//   - she was short at a time when the money that had reached the app by then is less than what was due by then.
// A past hold (member.holds, not void) that began after the restored payment reached the app is:
//   - void ("paid in time") when she was not short when it began, and every time she was short in the run-up to it (from its own
//     contribution's due time, or the 72 hours before it began, rules.HOLD_GAP_HOURS, whichever is earlier) is shown by another
//     hold that is kept (one that ended no earlier than she caught up), so the 72-hour gap after paying late is never lost;
//   - put back as it was, when a restore made it void although she was short when it began (restore.js kept what it was,
//     restored.was), so a death in that time is stopped again;
//   - otherwise left as it is.
// Holds that began before the restored payment reached the app, holds the app lifted itself, and the current hold are never
// changed here. Nothing about money, credit or contributions changes: only these hold records.
import * as rules from './rules.js';
import * as ledger from './ledger.js';

const CENT = 0.005;
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const ms = (v) => rules.whenMs(v) || 0;
/**
 * The name the repair puts on each hold it changes (holds[].repair), so it can always be told apart. 2.40.0: fixed to the release that
 * brought it (it was made from the current version, so it would have changed with every release).
 */
export const REPAIR = 'hold-after-restore-2.39.1';
/** What the second admin approves (fixes.js kind) and what Repair tools calls it. */
export const KIND = 'holdChain';
export const LABEL = 'Support holds after a restore, checked again';

/** What one confirmed payment put towards contributions, in rands (its parts: contributions and money paid ahead). */
export function contribMoney(p, society = {}, callAmounts = {}) {
  const parts = p && p.applied && p.applied.parts ? p.applied.parts : ledger.paymentParts(p || {}, society, callAmounts);
  return r2(Math.max(0, Number(parts.contrib || 0)) + Math.max(0, Number(parts.ahead || 0)));
}

/**
 * Her money, oldest first: [{ at, amount, ref }]. payments: hers (others are left out); only confirmed ones with a time count.
 * Credit lines taken off by hand count as money out at their time: not "Used for L-…" (credit paying a contribution), and not
 * "Undone: P-…" (that payment is not counted unless it is confirmed again).
 */
export function moneyIn(member, payments = [], society = {}, calls = []) {
  const levy = Number(society.levy || 0);
  const callAmounts = Object.fromEntries((calls || []).map((c) => [c.id, Number(c.amount || levy || 0)]));
  const out = [];
  for (const p of payments || []) {
    if (!p || p.bp !== member.bp || p.status !== 'confirmed' || !ms(p.receivedAt)) continue;
    const a = contribMoney(p, society, callAmounts);
    if (a > 0) out.push({ at: ms(p.receivedAt), amount: a, ref: p.no });
  }
  for (const e of member.creditLog || []) {
    const a = r2(e && e.amount), why = String((e && e.reason) || '');
    if (!(a < 0) || !ms(e.at) || /^Used for L-\d+/.test(why) || /^Undone: P-/.test(why) || /, moved from L-\d+ \(C-\d+\)$/.test(why)) continue; // 2.118.0: moved help was given before: not money out again
    out.push({ at: ms(e.at), amount: a, ref: String(e.ref || 'credit') });
  }
  return out.sort((x, y) => x.at - y.at);
}

/** Her due time for a contribution: the due time it has (or the end of extra time two admins gave her). 0: none. */
export function dueFor(member, c) {
  const saved = rules.toMs(c && c.due);
  const x = member && member.extra && c && member.extra[c.id];
  const until = ms(x && x.until);
  return saved ? Math.max(saved, until) : 0;
}

/**
 * The contributions she owes, oldest due first: [{ id, amount, due }]. Owed: marked paid (any way), kept owing after closing, or
 * open and she joined before it was due (rules.joinedInTime). Counting one she may not have owed only makes the rule stricter.
 */
export function owedCalls(member, calls = [], society = {}) {
  const levy = Number(society.levy || 0), paid = member.calls || {}, kept = member.arrears || {};
  return (calls || []).map((c) => ({ c, due: dueFor(member, c), amount: r2(c.amount || levy || 0) }))
    .filter(({ c, due, amount }) => due && amount > 0 && (paid[c.id] || kept[c.id] || (c.open !== false && rules.joinedInTime(member, c))))
    .map(({ c, due, amount }) => ({ id: String(c.id), amount, due }))
    .sort((a, b) => a.due - b.due || (a.id < b.id ? -1 : 1));
}

/**
 * The times she was short: [{ from, to }] (to: 0 while she still is). Money that reached the app at a due time counts for it.
 */
export function shortTimes(money, owed) {
  const times = [...new Set([...money.map((x) => x.at), ...owed.map((x) => x.due)])].sort((a, b) => a - b);
  const out = [];
  let have = 0, need = 0, open = null;
  for (const t of times) {
    for (const x of money) if (x.at === t) have = r2(have + x.amount);
    for (const x of owed) if (x.due === t) need = r2(need + x.amount);
    const short = have < need - CENT;
    if (short && !open) open = { from: t, to: 0 };
    if (!short && open) { open.to = t; out.push(open); open = null; }
  }
  if (open) out.push(open);
  return out;
}

const inside = (s, t) => s.from <= t && (!s.to || t < s.to);
const was = (h) => ({ until: h.until || null, endedBy: h.endedBy || '', ref: h.ref || '', void: !!h.void });
/** A hold a restore (2.37.0) made void, with what it was before. */
const restoreVoided = (h) => !!(h && h.void && !h.stopped && // stopped (2.76.0): never put back, that contribution is owed by nobody
  h.endedBy === 'paid-in-time' && h.restored && h.restored.was && !h.restored.was.void && h.restored.was.until);

/**
 * What the rule does to the member's past holds that began after `after` (ms: when the restored payment reached the app).
 *   payments: hers (with the restored one confirmed)   calls: every contribution   from: the restored payment (P-…)
 * Returns { changes: [{ i, how: 'void' | 'back', callId, also?, since, until (as it becomes), was: { until, endedBy, ref, void },
 * why }], keep: [{ i, callId, since, why }] (the other holds it looked at, not void, left as they are, with why) }. Changes
 * nothing.
 */
export function chainPlan(member, { payments = [], calls = [], society = {}, after = 0, from = '' } = {}) {
  const money = moneyIn(member, payments, society, calls), owed = owedCalls(member, calls, society);
  const short = shortTimes(money, owed);
  const dueOf = new Map(owed.map((o) => [o.id, o.due]));
  const holds = (Array.isArray(member.holds) ? member.holds : []).map((h, i) => ({ i, h }))
    .filter((x) => x.h && ms(x.h.since) > after).sort((x, y) => ms(x.h.since) - ms(y.h.since));
  const changes = [], keep = [];
  const ids = (h) => ({ callId: String(h.callId || ''), ...(Array.isArray(h.also) && h.also.length ? { also: h.also.slice() } : {}) });
  // The holds as they will be (a hold put back counts as kept, a hold made void here no longer does).
  const now = new Map((member.holds || []).map((h, i) => [i, h]));
  // 1. Holds a restore voided although she was short when they began: put back as they were.
  for (const { i, h } of holds) {
    if (!restoreVoided(h) || !short.some((s) => inside(s, ms(h.since)))) continue;
    const w = h.restored.was;
    const back = { ...h, until: w.until, endedBy: w.endedBy || 'payment', ref: w.ref || '' };
    delete back.void;
    now.set(i, back);
    changes.push({ i, how: 'back', ...ids(h), since: h.since, until: w.until, was: was(h),
      why: `the member was a contribution short when it began (from ${short.filter((s) => inside(s, ms(h.since))).map(words)[0]})` });
  }
  // 2. Holds she did not deserve when they began: void, if every time she was short before it is shown by a hold that is kept.
  for (const { i, h } of holds) {
    const cur = now.get(i);
    if (cur.void) continue;
    const s0 = ms(cur.since);
    const shortThen = short.find((s) => inside(s, s0));
    if (shortThen) { if (!changes.some((c) => c.i === i)) keep.push({ i, ...ids(cur), since: cur.since, why: `not changed: the member was a contribution short when it began (from ${words(shortThen)})` }); continue; }
    const own = rules.holdIds(cur).map((id) => dueOf.get(id)).filter(Boolean);
    const start = Math.min(s0 - rules.HOLD_GAP_MS, ...(own.length ? own : [s0]));
    const before = short.filter((s) => s.to && s.to > start && s.from < s0);
    const shown = (s) => [...now.entries()].some(([j, k]) => j !== i && k && !k.void && ms(k.since) < s.to && ms(k.until) >= s.to - 1000);
    const lost = before.filter((s) => !shown(s));
    if (lost.length) { keep.push({ i, ...ids(cur), since: cur.since, why: `not changed: the member paid late before it began (from ${words(lost[0])}) and no other hold shows it, so the 72-hour gap stays` }); continue; }
    const v = { ...cur, until: cur.since, endedBy: 'paid-in-time', void: true, ref: from || cur.ref || '' };
    now.set(i, v);
    changes.push({ i, how: 'void', ...ids(cur), since: cur.since, until: cur.since, was: was(cur),
      why: `the member's payments had paid every contribution due when it began${before.length ? `; the member was short from ${before.map(words).join(', ')}, shown by an earlier hold` : ''}` });
  }
  changes.sort((a, b) => ms(a.since) - ms(b.since));
  return { changes, keep };
}

/** "12 Dec 20:09 to 16 Dec 16:21" (South African time). */
function words(s) { return `${rules.saShort(s.from, true)} to ${s.to ? rules.saShort(s.to, true) : 'now'}`; }

/**
 * Make the changes on the member (the restore's transaction, or the repair's). mark: what is kept with each changed hold
 * ({ at, by?, approvedBy?, repair? }). Each changed hold keeps what it was (chain.was), why, and the restored payment. Returns the
 * changed records.
 */
export function applyChain(member, plan, from, mark = {}) {
  const out = [];
  for (const c of plan.changes) {
    const h = member.holds[c.i];
    const chain = { from: String(from || ''), how: c.how, why: c.why.slice(0, 200), was: c.was, ...mark };
    const rec = c.how === 'void'
      ? { ...h, until: h.since, endedBy: 'paid-in-time', void: true, ref: String(from || h.ref || ''), chain }
      : { ...h, until: h.restored.was.until, endedBy: h.restored.was.endedBy || 'payment', ref: h.restored.was.ref || '', chain };
    if (c.how === 'back') delete rec.void;
    if (mark.repair) rec.repair = mark.repair;
    member.holds[c.i] = rec;
    out.push(rec);
  }
  return out;
}

/** The same change, for comparing what was asked with what the rule gives when it is approved. */
export const changeKey = (bp, c) => `${bp}|${c.how}|${c.callId}|${ms(c.since)}`;

/** One hold change in a few words (numbers only): "L-0004 from 17 Dec 00:41: void (paid in time)". */
export function changeWords(c) {
  return `${[c.callId, ...(c.also || [])].join('+')} from ${rules.saShort(ms(c.since), true)}: ${c.how === 'void' ? 'void (paid in time)' : `put back, ends ${rules.saShort(ms(c.until), true)}`}`;
}

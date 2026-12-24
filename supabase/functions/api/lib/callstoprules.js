// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.76.0 (the owner, 23 December 2026: "yes two full admins can stop it"): the plain rules for stopping a wrongly approved death request
// before the first money is paid to the family (callstop.js does it). Nothing here reads or writes the database.
//   The contribution closes as "stopped" (call.stopped) and nobody owes it. What each member paid for it becomes money paid ahead, to
//   the cent. The money stays money in: on the payment itself its share moves from "contribution" to "paid ahead" (movePay), so an undo,
//   a restore, the night checks and the bank repair read it as money paid ahead from then on. The ledger line stays as it was booked.
// When a member's money cannot be worked out for certain, nothing is stopped (stopPlan says whose): never a guess with members' money.
import * as rules from './rules.js';
import * as chain from './holdchain.js';
import { creditUsed } from './nightcheck.js';
import { rand } from './fmt.js';

const ms = rules.whenMs, r2 = (n) => Math.round(Number(n || 0) * 100) / 100, near = (a, b) => Math.abs(a - b) < 0.005;
const ROUND = 5; // before 2.30.0 a contribution up to R5 short counted as paid (rules.allocate)

/** The credit lines a stop makes. The one from a payment ends in its number, so every reader finds the payment (banked, night check). */
export const paidWhy = (id, no, amount) => `Paid ${rand(amount)} in advance (${id} was stopped, ${no})`;
export const usedWhy = (id) => `${id} was stopped: paid ahead again`;
export const giftBackWhy = (id, no) => `Given back: help to finish ${id} (${no}), contribution stopped`;

/** Has any money gone to the family, or is any on its way? Why the request cannot be stopped now, in plain words, or ''. m: its member. */
export function stopBlock(r, call, m) {
  if (!r) return 'Request not found.';
  if (r.status === 'paid' || Number(r.paidAmount || 0) > 0) return 'The family has been paid, so this can no longer be stopped.';
  if ((Array.isArray(r.parts) && r.parts.length) || r.heldBack) return 'Part of the money was already paid to the family, so this can no longer be stopped. Two full admins can use "Stop further payments".';
  if (r.status !== 'approved') return 'Only an approved request can be stopped.';
  if (!r.callId) return 'Its contribution has not opened yet. One full admin can set the request back to pending or "more checks needed".';
  if (r.payout) return `A payment to the family is filled in${(r.payout.approvals || []).length ? ' and approved' : ''}. Make sure nobody has paid it at the bank, and cancel that payment first.`;
  if (r.finishAsk) return 'Closing this request with no payment is waiting for a second admin. Turn that down first.';
  if (!call) return `Its contribution ${r.callId} was not found.`;
  if (call.paidAmount || call.payoutProof) return 'The contribution says the family was paid. Look at that first.';
  if (call.stopped) return `${r.callId} was already stopped.`;
  if (m && (m.pastMain || []).some((p) => p && p.mainRequestNo === r.no)) return 'The next of kin took over the membership because of this death. Put that back first (on the member page).';
  return '';
}

/* ---------- what one member paid for it ---------- */

/**
 * What was already paid towards contribution x before payment p, for a payment confirmed before that was kept (applied.partBefore):
 * the latest confirmed payment before it that left x short says so (as rules.js partBefore). 0 when there is none, or no dates.
 */
function partThen(p, x, mine, amounts) {
  const q = mine.filter((y) => y.applied && (y.applied.short || {})[x] != null && ms(y.decidedAt) > 0 && ms(y.decidedAt) < ms(p.decidedAt)).sort((a, b) => ms(b.decidedAt) - ms(a.decidedAt))[0];
  return q ? Math.max(0, r2(Number(amounts[x] || 0) - Number(q.applied.short[x]))) : 0;
}

/**
 * What each confirmed payment of this member put on contribution id. payments: all of the member's. full: the contribution's amount.
 * amounts: { callId: rand } of every contribution, for payments that paid several. used: the credit used for it by the member's whole
 * credit history (creditUsed), or null when not looked at.
 * Returns { pays: [{ no, amount, was: 'paid' | 'part' }], credit, total } or { error } when it is not certain.
 */
export function sharesOf(m, id, full, payments, { amounts = {}, used = null } = {}) {
  const how = (m.calls || {})[id] || '', part = r2((m.part || {})[id]), first = r2((m.partBeforeCredit || {})[id]);
  const credit = how === 'credit' ? r2(full - first) : 0, want = how === 'paid' ? r2(full) : how === 'credit' ? first : part;
  const no = (why) => ({ error: why });
  if (how && how !== 'paid' && how !== 'credit') return no(`${id} is marked in a way the app does not know`);
  if (used != null && !near(r2(used), credit)) return no(`the credit history says ${rand(r2(used))} was used for ${id}, the record says ${rand(credit)}`);
  const mine = (payments || []).filter((p) => p && p.bp === m.bp && p.status === 'confirmed');
  const old = mine.find((p) => !p.applied && (p.items || []).map(String).includes(id));
  if (old) return no(`${old.no} was confirmed before the app kept where its money went`);
  const touched = mine.filter((p) => p.applied && ((p.applied.paid || []).includes(id) || (p.applied.short || {})[id] != null)).sort((a, b) => ms(a.decidedAt) - ms(b.decidedAt));
  const pays = [];
  let had = 0;
  for (const p of touched) {
    const ap = p.applied, done = (ap.paid || []).includes(id), after = done ? r2(full) : r2(full - Number(ap.short[id])), before = ap.partBefore || {};
    if (done && ap.partBefore && !near(r2(before[id]), had)) return no(`${p.no}: the part paid before it does not match`);
    let take = r2(after - had);
    if (near(take, 0) && !done) continue; // its money ran out before this contribution
    if (take < 0) return no(`${p.no}: what was paid for ${id} does not add up`);
    if ((ap.parts || {}).contrib == null) return no(`${p.no} does not say how much of it was for contributions`);
    // All it put on contributions must be what it paid: this one, the others it finished, and part of another at most.
    const contrib = r2(ap.parts.contrib), others = (ap.paid || []).filter((x) => x !== 'REG' && x !== id);
    const halves = Object.keys(ap.short || {}).filter((x) => x !== 'REG' && x !== id && !(Number(ap.short[x]) >= Number(amounts[x] || 0) - 0.005));
    // An older payment that finished another one after a part payment: that part is worked out, and then everything must add up to the cent.
    const then = ap.partBefore ? {} : Object.fromEntries(others.map((x) => [x, partThen(p, x, mine, amounts)])), exact = others.some((x) => then[x] > 0);
    const inHalves = exact ? halves.reduce((t, x) => t + Number(amounts[x] || 0) - Number(ap.short[x]) - partThen(p, x, mine, amounts), 0) : 0, half = !exact && halves.length > 0;
    const gap = r2(take + inHalves + others.reduce((t, x) => t + Number(amounts[x] || 0) - Number(before[x] || then[x] || 0), 0) - contrib);
    // Before 2.30.0 up to R5 short counted as paid: only what was really paid comes back, when it paid nothing else.
    if (done && !others.length && !half && gap > 0.005 && gap <= ROUND + 0.005) take = contrib;
    else if (gap > 0.005 || (gap < -0.005 && !half)) return no(`${p.no}: ${rand(contrib)} of it was for contributions, and that does not match what it paid`);
    pays.push({ no: p.no, amount: take, was: done ? 'paid' : 'part' });
    had = after;
  }
  if (!near(had, want)) return no(want > 0 ? `${rand(want)} is on the record for ${id}, but the confirmed payments show ${rand(had)}` : `the confirmed payments show ${rand(had)} for ${id}, but the record does not`);
  return { pays, credit, total: r2(pays.reduce((t, x) => t + x.amount, 0) + credit) };
}

/**
 * Everyone's money for it. members: all of them, also those who left, with the whole credit history as creditLog (credits.withFullCredit).
 * amounts: { callId: rand }. Returns { rows: [{ bp, amount }] (those with money on it), members, total, unsure: [{ bp, why }] }.
 */
export function stopPlan(call, members, payments, amounts = {}) {
  const byBp = new Map(), full = Number(call.amount || 0), rows = [], unsure = [];
  for (const p of payments || []) if (p) (byBp.get(p.bp) || byBp.set(p.bp, []).get(p.bp)).push(p);
  for (const m of members || []) {
    const s = sharesOf(m, call.id, full, byBp.get(m.bp) || [], { amounts, used: creditUsed(m.creditLog)[call.id] || 0 });
    if (s.error) unsure.push({ bp: m.bp, why: s.error });
    else if (s.total > 0 && m.refund && !m.refund.paidAt) unsure.push({ bp: m.bp, why: 'a refund of their credit is filled in but not paid' });
    else if (s.total > 0) rows.push({ bp: m.bp, amount: s.total });
  }
  return { rows, members: rows.length, total: r2(rows.reduce((t, x) => t + x.amount, 0)), unsure };
}

/** The payment after the stop: its share is money paid ahead, and stoppedCalls keeps what it was. Changes nothing itself. */
export function movePay(p, id, { amount, was }, at) {
  const ap = p.applied, drop = (o) => { const { [id]: _gone, ...rest } = o || {}; return rest; }, pt = ap.parts || {};
  return {
    applied: { ...ap, paid: (ap.paid || []).filter((x) => x !== id), short: drop(ap.short), ...(ap.partBefore ? { partBefore: drop(ap.partBefore) } : {}),
      credit: r2(Number(ap.credit || 0) + amount), parts: { ...pt, contrib: r2(Number(pt.contrib || 0) - amount), ahead: r2(Number(pt.ahead || 0) + amount) } },
    stoppedCalls: { ...(p.stoppedCalls || {}), [id]: { amount, was, at } },
  };
}

/* ---------- holds ---------- */

/** When this member paid contribution x (ms): Infinity when not paid, 0 when it is not known. history: the credit history. */
function paidTime(m, x, payments, history) {
  const how = (m.calls || {})[x];
  if (!how) return Infinity;
  if (how === 'credit') return Math.max(0, ...(history || []).filter((e) => e.reason === `Used for ${x}`).map((e) => ms(e.at) || 0));
  return Math.max(0, ...(payments || []).filter((p) => p && p.status === 'confirmed' && p.applied && (p.applied.paid || []).includes(x)).map((p) => ms(p.receivedAt) || 0));
}
/** Times that touch become one hold for several contributions, as the app keeps it: [{ ids, since, until }]. */
const joined = (list) => [...list].sort((a, b) => a.since - b.since).reduce((out, x) => {
  const l = out[out.length - 1];
  if (l && x.since <= l.until) { l.until = Math.max(l.until, x.until); if (!l.ids.includes(x.id)) l.ids.push(x.id); } else out.push({ since: x.since, until: x.until, ids: [x.id] });
  return out;
}, []);
const holdFor = (x, more) => ({ callId: x.ids[0], ...(x.ids.length > 1 ? { also: x.ids.slice(1) } : {}), since: new Date(x.since), ...more });

/**
 * The member's holds as if contribution id had never been there. m: with the contribution already taken off. ctx: { calls (all), payments
 * (the member's, as they were), history (the credit history), touched (the payments that put money on it), now }.
 *   a hold only for it              ends, and is kept void ('stopped'): it never stops a death
 *   a hold for others too           stays for them, from the day they were late themselves (it is kept void for this one)
 *   another contribution paid late meanwhile (one hold is kept at a time) gets its own hold, so nothing real is lost
 *   a hold for another one that lasted longer only because this one was still owed ends when that one was paid
 * Late now for another one: callstop.js, with the hold check's own rules (rules.arrearsHold, holdAgain). Changes m.
 */
export function stopHolds(m, id, { calls = [], payments = [], history = [], touched = [], now = Date.now() } = {}) {
  const byId = Object.fromEntries(calls.map((c) => [c.id, c])), list = Array.isArray(m.holds) ? m.holds : [];
  const rest = (h) => rules.holdIds(h).filter((x) => x !== id && !(byId[x] || {}).stopped), real = (h) => !!h && !h.void;
  const named = new Set(list.concat(m.onHold || []).filter(real).flatMap(rest)), fee = ms((m.regFee || {}).paidAt) || 0;
  /** The times inside from..to in which others were late. ids: named on the hold itself (kept for all of it when not known better). */
  const late = (ids, from, to) => calls.filter((c) => c.id !== id && !c.stopped && !ids.includes(c.id) && !named.has(c.id) && rules.joinedInTime(m, c) && rules.memberDue(m, c)).map((c) => c.id)
    .filter((x) => { const t = paidTime(m, x, payments, history); return t > from && t < Infinity; }).concat(ids)
    .map((x) => ({ id: x, since: Math.max(from, byId[x] ? rules.memberDue(m, byId[x]) || 0 : 0, byId[x] ? Math.min(fee, to) : 0), until: Math.min(paidTime(m, x, payments, history) || to, to) })).filter((x) => x.since < x.until);
  const next = [];
  for (const h of list) {
    const from = ms(h && h.since), to = ms(h && h.until);
    if (!real(h) || !from || !to) { next.push(h && h.void && rules.holdIds(h).includes(id) ? { ...h, stopped: true } : h); continue; } // stopped: a restore never puts it back (holdchain.js)
    if (rules.holdIds(h).includes(id)) {
      const { also: _also, ...bare } = h;
      next.push({ ...bare, callId: id, void: true, stopped: true });
      for (const x of joined(late(rest(h), from, to))) next.push(holdFor(x, { until: new Date(x.until), endedBy: h.endedBy, ref: h.ref || '' }));
      continue;
    }
    const byThis = touched.includes(h.ref) || (h.endedBy === 'credit' && history.some((e) => e.reason === `Used for ${id}` && ms(e.at) === to));
    const paid = byThis ? Math.max(...rest(h).map((x) => paidTime(m, x, payments, history) || to), 0) : to;
    next.push(paid > from && paid < to ? { ...h, until: new Date(paid) } : h);
  }
  if (next.length) m.holds = next;
  const h = m.onHold;
  if (!h) return;
  if (!rules.holdIds(h).includes(id)) {
    if (!rules.holdPaid(m)) return; // still owed: nothing changes
    const how = rules.holdIds(h), at = Math.max(...how.map((x) => paidTime(m, x, payments, history)));
    rules.endHold(m, how.every((x) => m.calls[x] === 'credit') ? 'credit' : 'payment', new Date(at > 0 && at < Infinity ? at : now));
    return;
  }
  const from = ms(h.since) || now, blocks = joined(late(rest(h), from, now)), owed = (x) => x.ids.some((y) => !(m.calls || {})[y]);
  const { also: _also, ...bare } = h;
  m.onHold = { ...bare, callId: id };
  rules.endHold(m, 'stopped', new Date(now));
  for (const x of blocks) {
    if (owed(x)) m.onHold = holdFor(x, bare.again ? { again: bare.again } : {});
    else m.holds.push({ ...holdFor(x, { until: new Date(x.until) }), endedBy: 'payment', ref: '' });
  }
}

/**
 * The owner's "yes" of 24 December 2026: the hold counts as if it never happened. A member paid the stopped contribution, then was late
 * for the next one and went on hold. Had there been no mistake, that money would have been money paid ahead and paid the next one; when
 * it would have paid it on time, that hold is void. Worked out as a restore does (holdchain.js): all the member's money from the day it
 * REACHED THE APP (whenever an admin confirmed it), against what they owed by each due time, once with this contribution and once without.
 * A past hold (not void, not for this one) is made void (stopped: a restore never puts it back; freedBy: this one) only when:
 *   - with this contribution the member was short when it began, so it is this contribution that made it;
 *   - without it they were never short from then until the hold ended (enough for everything late, not only one of them);
 *   - every time they were short before it, in the 72 hours before it began or since its own due time, is shown by another hold that
 *     is kept, so the 72-hour gap after paying something else late is never lost (as holdchain.js).
 * Anything else stays as it is: never a guess that ends a real hold. The current hold is never changed here (something is still owed now).
 *   owedIt: { amount, due } of this contribution for the member, or null when they did not owe it   payments: the member's
 *   history: the whole credit history   society: for the levy
 * Returns [{ callId, since }] for each hold made void. Changes m.holds.
 */
export function freedHolds(m, id, owedIt, { calls = [], payments = [], history = m.creditLog || [], society = {} } = {}) {
  if (!owedIt || !(owedIt.due > 0) || !Array.isArray(m.holds) || !m.holds.length) return [];
  const who = { ...m, creditLog: history }, money = chain.moneyIn(who, payments, society, calls);
  const owed = chain.owedCalls(who, calls.filter((c) => c.id !== id && !c.stopped), society), dueOf = new Map(owed.map((o) => [o.id, o.due]));
  const without = chain.shortTimes(money, owed), withIt = chain.shortTimes(money, [...owed, { id, amount: r2(owedIt.amount), due: owedIt.due }].sort((a, b) => a.due - b.due));
  const inside = (s, t) => s.from <= t && (!s.to || t < s.to), kept = (k) => !!k && !k.void;
  const out = [];
  m.holds = m.holds.map((h, i) => {
    const s0 = ms(h && h.since), end = Math.max(ms(h && h.until) || 0, s0 + 1);
    if (!kept(h) || !s0 || !ms(h.until) || rules.holdIds(h).includes(id) || !withIt.some((s) => inside(s, s0))) return h;
    if (without.some((s) => s.from < end && (!s.to || s.to > s0))) return h; // late without it too while it lasted
    const own = rules.holdIds(h).map((x) => dueOf.get(x)).filter(Boolean), start = Math.min(s0 - rules.HOLD_GAP_MS, ...own);
    const shown = (s) => m.holds.some((k, j) => j !== i && kept(k) && ms(k.since) < s.to && ms(k.until) >= s.to - 1000);
    if (without.some((s) => s.to && s.to > start && s.from < s0 && !shown(s))) return h;
    out.push({ callId: String(h.callId || ''), since: h.since });
    return { ...h, void: true, stopped: true, freedBy: id };
  });
  return out;
}

/* ---------- one member ---------- */

/**
 * Take the contribution off one member and give what they paid for it back as money paid ahead. Changes m (credit lines through
 * rules.creditNote, so they are kept for good). payments: all of the member's, as they are now. calls: every contribution. A second run
 * finds nothing on the member and changes nothing, so nothing is ever given twice. Returns { amount, pays: [{ no, ...what to save on
 * the payment }], changed, freed (holds made void: freedHolds), owedIt (for freedHolds again once the money has paid what is owed) } or
 * { error } (then m is as it was).
 */
export function stopMember(m, call, payments, { calls = [], history = m.creditLog || [], now = Date.now(), society = {} } = {}) {
  const id = call.id, at = new Date(now), amounts = Object.fromEntries(calls.map((c) => [c.id, Number(c.amount || 0)]));
  const s = sharesOf(m, id, Number(call.amount || 0), payments, { amounts });
  if (s.error) return s;
  const mine = (payments || []).filter((p) => p && p.bp === m.bp);
  // What they owed for it and when (with extra time), before it is taken off: freedHolds compares their money with and without it.
  const owes = ['calls', 'arrears', 'part'].some((k) => (m[k] || {})[id] !== undefined) || rules.joinedInTime(m, call);
  const owedIt = owes && chain.dueFor(m, call) ? { amount: Number(call.amount || 0), due: chain.dueFor(m, call) } : null;
  const had = ['calls', 'part', 'partBeforeCredit', 'arrears', 'extra'].filter((k) => (m[k] || {})[id] !== undefined);
  for (const k of had) { const { [id]: _gone, ...rest } = m[k]; if (k === 'calls' || Object.keys(rest).length) m[k] = rest; else delete m[k]; }
  const held = [m.onHold, ...(m.holds || [])].some((h) => h && !h.void && rules.holdIds(h).includes(id));
  if (had.length || held) stopHolds(m, id, { calls, payments: mine, history, touched: s.pays.map((x) => x.no), now });
  const freed = had.length || held ? freedHolds(m, id, owedIt, { calls, payments: mine, history, society }) : [];
  const add = (amount, reason, ref) => { m.credit = r2(Number(m.credit || 0) + amount); rules.creditNote(m, { amount, reason, ...(ref ? { ref } : {}), by: 'The app', at }); };
  for (const x of s.pays) if (x.amount > 0) add(x.amount, paidWhy(id, x.no, x.amount), x.no);
  if (s.credit > 0) add(s.credit, usedWhy(id));
  // What the member is told, once (nothing when they had paid nothing); it also says a promise for this one was not broken (pledge.js).
  const told = (m.callStops || []).find((x) => x.callId === id);
  if (s.total > 0 || had.length || held) m.callStops = [...(m.callStops || []).filter((x) => x.callId !== id), { callId: id, amount: r2(s.total + Number((told || {}).amount || 0)), at }].slice(-3);
  return { amount: s.total, pays: s.pays.map((x) => ({ no: x.no, ...movePay(mine.find((p) => p.no === x.no), id, x, at) })), changed: had.length > 0 || held, freed, owedIt };
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.37.0: restore a payment undone by mistake as "the same money" as the payment it was paired with. The rules only, with no
// database access, so they can be tested on their own; adminrestore.js reads the records, asks a second admin and saves.
// Why it is needed (the owner's case of 19 December 2026, data not kept here): one slip for R150 was made into two R75 payments, A
// and B, both received the same morning. B was undone as the same money as A by mistake. B cannot be re-opened (rules.reopenUndone:
// a double is never re-opened, its money is counted on the other payment), and undoing A to fix its amount is refused once A's credit
// has paid a contribution that is now closed (rules.undoPlan). A new payment would get today's time, so the member would stay on
// hold until it is confirmed and then for the 72-hour gap, and her past holds would stay wrong, although B's money was there from
// the start. Restoring B keeps the time it reached the app and its paid date, so the hold rules see it as they would have.
import * as rules from './rules.js';
import { payOpenFromCredit } from './admincalls.js';
import * as chain from './holdchain.js';

import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")
const CENT = 0.005;
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const ms = (v) => rules.whenMs(v) || 0;
const LIVE = ['to-check', 'confirmed'];
/** "R150" or "R75.50". */
export const R = (n) => rand(r2(n)); // 2.58.0: as on every page
const words = (s) => String(s || 'not decided').replace(/-/g, ' ');

/**
 * Why payment b cannot be restored, or ''. a: the payment it was paired with when it was undone (b.undonePair). Strict:
 *   - restored once already (b.restored stays on it, also if it is undone again later): never twice;
 *   - only an undone payment, and only one undone as a copy of another payment (undonePair); any other undo is re-opened instead;
 *   - the pair must be found, confirmed and the same member's;
 *   - it must have the time it reached the app (receivedAt), which is what it keeps.
 */
export function restoreBlock(b, a) {
  if (!b) return 'Payment not found.';
  // 2.83.0, the re-review of #326: a top-up is never restored (ask for a new top-up of its payment instead).
  if (b.topUpOf) return `${b.no} is a top-up of ${b.topUpOf}. Ask for a new top-up of ${b.topUpOf} instead.`;
  if (b.restored) return `${b.no} was already restored once${b.restored.by ? ` (by ${b.restored.by})` : ''}. A payment can be restored only once.`;
  if (b.status !== 'undone') return `Only an undone payment can be restored. ${b.no} is ${words(b.status)}.`;
  if (!b.undonePair) return `${b.no} was undone for another reason${b.undoneReason ? ` ("${b.undoneReason}")` : ''}, not as the same money as another payment. Only a payment undone as a copy can be restored. To check it again, use "Re-open: back to To do".`;
  if (!a) return `${b.undonePair}, the payment ${b.no} was paired with, was not found.`;
  if (a.status !== 'confirmed') return `${a.no}, the payment ${b.no} was paired with, is ${words(a.status)}. Only a payment whose pair is still confirmed can be restored.`;
  if (a.bp !== b.bp) return `${a.no} and ${b.no} are for different members. This cannot be restored here.`;
  if (!(Number(b.amount) > 0)) return `${b.no} has no amount.`;
  if (!ms(b.receivedAt)) return `${b.no} has no time it reached the app, so there is no time to keep. Record a new payment instead.`;
  return '';
}

/**
 * The bank lines tied to the pair: bank lines recorded as a payment (deposits: payNo, and alsoPays since 2.37.0) and statement lines
 * saved as dealt with in the money check (payNos), that name a or b. deposits and lines: { ...data, id } (the record's own id).
 * Returns [{ kind: 'deposit' | 'line', id, amount (0 when the line has none saved), nos, day }].
 */
export function pairLines(a, b, deposits = [], lines = []) {
  const want = new Set([a && a.no, b && b.no].filter(Boolean)), out = [];
  for (const d of deposits || []) {
    if (!d || d.status !== 'assigned') continue;
    const nos = [d.payNo, ...(Array.isArray(d.alsoPays) ? d.alsoPays : [])].filter(Boolean).map(String);
    if (nos.some((n) => want.has(n))) out.push({ kind: 'deposit', id: String(d.id), amount: r2(Math.abs(Number(d.amount) || 0)), nos, day: String(d.date || '') });
  }
  for (const l of lines || []) {
    const nos = (l && Array.isArray(l.payNos) ? l.payNos : []).map(String);
    if (nos.some((n) => want.has(n))) out.push({ kind: 'line', id: String(l.id || l.key), amount: r2(Math.abs(Number(l.amount) || 0)), nos, day: String(l.d || '') });
  }
  return out;
}

/** Amounts read on a payment's proof: the phone's read (proofRead.amounts) and Claude's (robotRead.amount, unless it said low). */
export function slipAmounts(p) {
  const out = ((p && p.proofRead && p.proofRead.amounts) || []).map(Number);
  const rr = p && p.robotRead;
  if (rr && rr.confidence !== 'low' && Number(rr.amount) > 0) out.push(Number(rr.amount));
  return out.filter((v) => v > 0);
}

/** Does the reason name this amount ("Slip shows R150", "150.00")? The asker must say what the slip shows. */
export function amountIn(text, amount) {
  return (String(text || '').replace(/(\d) (?=\d{3}\b)/g, '$1').match(/\d+(?:[.,]\d{1,2})?/g) || []).some((s) => Math.abs(Number(s.replace(',', '.')) - amount) < CENT);
}

/**
 * What shows that the money of both payments came in, so b can count again (the owner's rule: the pair's proof, or the bank line tied
 * to it, must show at least the two amounts together). payments: { [no]: payment } for every payment on those lines. In this order:
 *   1. a bank line of a's: it must hold b too. What the live payments on it add up to with b may never be more than the line
 *      (2.30.0: one bank line backs its own money once). That line is the proof, and b is tied to it. A line of a's that cannot hold
 *      b as well is a refusal: the bank shows less than the two payments;
 *   2. with no line of a's: a bank line of b's own that holds it;
 *   3. with no bank line: a's or b's slip was read as at least both amounts;
 *   4. otherwise the asker confirms that the slip shows the full amount (ticked) and names the amount in the reason.
 * Every line b is already on must still hold its payments (a line with no amount saved cannot be checked and is never a proof).
 * Returns { how: 'bank' | 'slip' | 'asker', total, line?, tie? } or { total, error, needsTick? }.
 */
export function restoreProof(a, b, ties, payments = {}, { ticked = false, reason = '' } = {}) {
  const total = r2(Number(a.amount) + Number(b.amount));
  const live = (n) => n === b.no || LIVE.includes((payments[n] || {}).status);
  const backs = (t) => r2(t.nos.filter((n) => n !== b.no && live(n)).reduce((s, n) => s + Number((payments[n] || {}).amount || 0), 0) + Number(b.amount));
  const where = (t) => `${R(t.amount)}${t.day ? ` on ${t.day}` : ''}`;
  const known = (ties || []).filter((t) => t.amount > 0);
  for (const t of known.filter((x) => x.nos.includes(b.no))) {
    if (backs(t) > t.amount + CENT) return { total, error: `The bank line of ${b.no} (${where(t)}) would back ${R(backs(t))} with it. One bank line backs its own money only once.` };
  }
  const ofA = known.filter((t) => t.nos.includes(a.no));
  if (ofA.length) {
    const fit = ofA.find((t) => backs(t) <= t.amount + CENT);
    if (fit) return { how: 'bank', total, line: fit, ...(fit.nos.includes(b.no) ? {} : { tie: fit }) };
    if (ofA.some((t) => t.nos.length >= 5 && !t.nos.includes(b.no))) return { total, error: `The bank line of ${a.no} already has 5 payments on it. Ask a developer.` };
    const t = ofA[0];
    return { total, error: `The bank line of ${a.no} (${where(t)}) cannot also hold ${b.no}: with it, it would back ${R(backs(t))}. One bank line backs its own money only once (the bank shows less than both payments). Check the bank statement first.` };
  }
  const own = known.find((t) => t.nos.includes(b.no));
  if (own) return { how: 'bank', total, line: own };
  if (slipAmounts(a).concat(slipAmounts(b)).some((v) => v >= total - CENT)) return { how: 'slip', total };
  if (ticked && amountIn(reason, total)) return { how: 'asker', total };
  return { total, needsTick: true, error: `The app cannot show ${R(total)} for ${a.no} and ${b.no} together: no bank line is tied to them, and the slip was not read as ${R(total)}. If the slip shows ${R(total)}, tick "The slip shows the full amount" and say so in the reason, for example "Slip shows ${R(total)}".` };
}

/** The proof in a few words, for the asker, the second admin and the log. */
export function proofWords(p, a, b) {
  if (p.how === 'bank') return `the bank line ${p.line.nos.includes(a.no) ? `of ${a.no}` : `of ${b.no}`} shows ${R(p.line.amount)}${p.line.day ? ` (${p.line.day})` : ''}${p.tie ? `; ${b.no} is tied to it` : ''}`;
  if (p.how === 'slip') return `the slip was read as ${R(p.total)} or more`;
  return `the asker confirms the slip shows ${R(p.total)}`;
}

/**
 * Which holds this money would have prevented (the hold rules of 2.23.0 and 2.30.0, applied to money that is now known to have been
 * there since b reached the app). The holds that began after b.receivedAt, past ones (member.holds, not void) and the current one,
 * oldest first: b's money covers a hold when what is still uncounted of it is at least the full amount of every contribution that
 * hold is for; each rand is counted once (R75 covers at most one R75 hold, the oldest), and the first hold it cannot cover ends the
 * list (later holds stay as they are). A covered hold ends when b reached the app, never before it began (rules.endHold: the end is
 * max(receivedAt, since)); it is void, "paid in time", when b reached the app before the member's own due time for that contribution
 * (rules.memberDue; a hold from the due time, fromDue, began at it). A hold that began before b reached the app is not on the list:
 * if the money paid now ends it, it ends when b reached the app, as a confirmation would.
 * 2.39.1: short (holdchain.shortTimes, with b's money counted): a hold that began while she was still short of what was due (two
 * contributions due at once and one hold kept, for the older one) is not put right, and ends the list: b's rands paid the older
 * contribution, but she still owed the other, so she was rightly on hold. Without short, as in 2.37.0.
 *   calls: every contribution ({ id, amount, due, openedAt })   levy: the society's contribution amount
 * Returns { past: [{ i, h, void }], current: null | { void }, pot (rand left uncounted) }. Changes nothing.
 */
export function holdsCovered(member, b, calls = [], levy = 0, short = null) {
  const t0 = ms(b.receivedAt), byId = new Map((calls || []).map((c) => [String(c.id), c]));
  const need = (h) => r2(rules.holdIds(h).reduce((s, id) => s + Number(((byId.get(id) || {}).amount) || levy || 0), 0));
  const paidInTime = (h) => { const c = byId.get(String(h.callId)); const due = c ? rules.memberDue(member, c) : 0; return (!!due && t0 < due) || (!!h.fromDue && t0 < ms(h.since)); };
  const list = (Array.isArray(member.holds) ? member.holds : []).map((h, i) => ({ i, h })).filter((x) => x.h && !x.h.void && ms(x.h.since) > t0);
  if (member.onHold && ms(member.onHold.since) > t0) list.push({ i: -1, h: member.onHold });
  list.sort((x, y) => ms(x.h.since) - ms(y.h.since));
  let pot = r2(b.amount);
  const past = [];
  let current = null;
  for (const x of list) {
    const n = need(x.h);
    if (!(n > 0) || n > pot + CENT) break;
    if (short && short.some((s) => s.from <= ms(x.h.since) && (!s.to || ms(x.h.since) < s.to))) break;
    pot = r2(pot - n);
    const v = paidInTime(x.h);
    if (x.i < 0) current = { void: v }; else past.push({ i: x.i, h: x.h, void: v });
  }
  return { past, current, pot };
}

/**
 * How the current hold ends if the money paid now pays everything it is for (passed to payOpenFromCredit and rules.endHold as a
 * confirmation does): when b reached the app ("paid-in-time", void, when holdsCovered says so); or, for a hold that began after b
 * reached the app but that b's money was already counted for an older hold, now (it could not have ended before the restore).
 */
export function currentEnd(member, b, cover, at) {
  const t0 = new Date(ms(b.receivedAt)), h = member.onHold;
  if (!h) return { why: 'payment', at: t0, ref: b.no };
  if (cover.current) return { why: cover.current.void ? 'paid-in-time' : 'payment', at: t0, ref: b.no };
  return { why: 'payment', at: ms(h.since) > t0.getTime() ? at : t0, ref: b.no };
}

/**
 * Past holds b's money covers (holdsCovered.past), put right in member.holds: each record as rules.endHold would have kept it with b
 * as the payment that ended it (until max(receivedAt, since); void, "paid-in-time", when paid in time), with what it was kept under
 * restored { from: b.no, at, was: { until, endedBy, ref, void } }. Nothing else in the history changes. Changes member; returns the
 * changed records with what they were.
 */
export function rightPastHolds(member, b, cover, at) {
  const out = [];
  for (const x of cover.past) {
    const h = member.holds[x.i];
    const tmp = { onHold: { since: h.since, callId: h.callId, ...(h.also ? { also: h.also } : {}), ...(h.again ? { again: h.again } : {}) } };
    const rec = rules.endHold(tmp, x.void ? 'paid-in-time' : 'payment', new Date(ms(b.receivedAt)), b.no);
    const was = { until: h.until || null, endedBy: h.endedBy || '', ref: h.ref || '', void: !!h.void };
    const now = { ...h, ...rec, restored: { from: b.no, at, was } };
    if (!x.void) delete now.void;
    member.holds[x.i] = now;
    out.push({ was: h, now });
  }
  return out;
}

/**
 * The money of the restored payment, applied as of now and as a confirmation applies it (adminpay adminDecidePayment), so the same
 * rules decide: what the member owes now, oldest first (rules.owedItems: the joining fee, contributions kept owing, open
 * contributions; with nothing owed, money paid ahead), rules.allocate (paid only when the money covers all of it), the rest as
 * credit, then credit pays any open contribution it covers. end: how a hold this money ends is kept (currentEnd). Changes member.
 * Returns { items, applied, byCredit }.
 *   calls: every contribution ({ id, ... })   at: now   by: who restores it (for the credit line)
 *   waiting: the member's payments waiting for a check (2.55.2, rules.holdAgain)
 */
export function applyMoney(member, b, { calls = [], society = {}, at = new Date(), end, by = '', waiting = [] }) {
  const wasHeld = !!member.onHold;
  const levy = Number(society.levy || 0);
  const callAmounts = Object.fromEntries((calls || []).map((c) => [c.id, Number(c.amount || levy || 0)]));
  const open = (calls || []).filter((c) => c.open).sort((x, y) => rules.toMs(x.openedAt) - rules.toMs(y.openedAt));
  const owed = rules.owedItems(society, member, open, []);
  const items = rules.defaultItems(owed, b.amount, levy);
  const already = [...(rules.regPaid(member) ? ['REG'] : []), ...Object.keys(member.calls || {})];
  const a = rules.allocate({ amount: b.amount, items, regFee: society.regFee, levy, callAmounts, part: member.part || {}, paid: already, keepRound: rules.keepsRound(b) });
  const partBefore = Object.fromEntries(a.paid.filter((it) => Number((member.part || {})[it]) > 0).map((it) => [it, Number(member.part[it])]));
  const applied = { paid: a.paid, credit: a.credit, roundup: a.roundup, short: a.short, parts: a.parts, partBefore, restored: true };
  for (const it of a.paid) {
    if (it === 'REG') member.regFee = { ...(member.regFee || {}), status: 'paid', paymentNo: b.no, paidAt: at };
    else {
      member.calls = { ...(member.calls || {}), [it]: 'paid' };
      if (member.arrears && member.arrears[it]) { const { [it]: _done, ...rest } = member.arrears; if (Object.keys(rest).length) member.arrears = rest; else delete member.arrears; }
    }
  }
  if (Object.keys(a.part).length) member.part = a.part; else delete member.part;
  if (a.credit > 0) {
    member.credit = r2(Number(member.credit || 0) + a.credit);
    rules.creditNote(member, { amount: a.credit, reason: `Paid ${rand(a.credit)} in advance (restored ${b.no})`, ref: b.no, by, at });
  }
  const byCredit = Number(member.credit || 0) > 0 ? payOpenFromCredit(member, open, society, end) : [];
  if (rules.holdPaid(member)) rules.endHold(member, end.why, end.at, end.ref);
  if (wasHeld) rules.holdAgain(member, open, { society, waiting, now: ms(at) }); // 2.55.2: another open contribution is late too
  return { items, applied, byCredit };
}

/**
 * Everything restoring b does to the member, worked out on the member given (a copy for a dry run, the record in the transaction
 * when it is made): past holds put right, the money applied as of now, the current hold ended if the money pays it, then (2.39.1)
 * every later hold checked again with all her money (holdchain.js: void when her payments had paid everything due when it began;
 * a hold an earlier restore voided while she was still short put back). Returns what the asker and the second admin are shown:
 * { items, applied, byCredit, credit (after), took: { id: rand }, holds: [{ callId, also?, since, was, until, how: 'void' | 'ends' |
 * 'back' | 'stays', current, chain?, why? }] }.
 *   payments: all of the member's payments (2.39.1; b among them or not: b counts as confirmed). Without it, as in 2.37.0.
 */
export function restorePlan(member, b, { calls = [], society = {}, at = new Date(), by = '', payments = null }) {
  const t0 = ms(b.receivedAt);
  const theirs = (applied) => (payments || []).filter((p) => p && p.no !== b.no).concat([{ ...b, status: 'confirmed', ...(applied ? { applied } : {}) }]);
  const short = payments ? chain.shortTimes(chain.moneyIn(member, theirs(null), society, calls), chain.owedCalls(member, calls, society)) : null;
  const cover = holdsCovered(member, b, calls, Number(society.levy || 0), short);
  const past = rightPastHolds(member, b, cover, at);
  const cur = member.onHold ? { ...member.onHold } : null;
  const end = currentEnd(member, b, cover, at);
  const money = applyMoney(member, b, { calls, society, at, end, by, waiting: (payments || []).filter((p) => p && p.no !== b.no) });
  const holds = past.map((x) => ({ callId: x.now.callId, ...(x.now.also ? { also: x.now.also } : {}), since: x.now.since, was: x.was.until || null, until: x.now.until, how: x.now.void ? 'void' : 'ends', current: false }));
  if (cur) {
    const ended = !member.onHold || ms(member.onHold.since) !== ms(cur.since);
    const rec = ended ? (member.holds || []).filter((h) => h && h.ref === b.no && ms(h.since) === ms(cur.since)).pop() : null;
    holds.push({ callId: cur.callId, ...(cur.also ? { also: cur.also } : {}), since: cur.since, was: null, until: rec ? rec.until : null, how: rec ? (rec.void ? 'void' : 'ends') : 'stays', current: true });
    // 2.55.2: that hold ended, but another open contribution is late too (applyMoney): say that support stays on hold for it.
    if (ended && member.onHold) holds.push({ callId: member.onHold.callId, since: member.onHold.since, was: null, until: null, how: 'stays', current: true });
  }
  if (payments) {
    // 2.39.1: the chain. With b's money there from t0, a later payment of hers paid a contribution earlier than it did, so a later
    // hold may never have been deserved. Every hold that began after t0 is checked again with all her confirmed money.
    const plan = chain.chainPlan(member, { payments: theirs(money.applied), calls, society, after: t0, from: b.no });
    chain.applyChain(member, plan, b.no, { at });
    for (const c of plan.changes) {
      const same = holds.find((h) => h.callId === c.callId && ms(h.since) === ms(c.since));
      const line = { how: c.how, until: c.until, chain: true, why: c.why };
      if (same) Object.assign(same, line);
      else holds.push({ callId: c.callId, ...(c.also ? { also: c.also } : {}), since: c.since, was: c.was.until || null, ...line, current: false });
    }
    holds.sort((x, y) => ms(x.since) - ms(y.since));
  }
  return { ...money, credit: r2(member.credit), holds };
}

/** How one hold changes, in a few words: "void (paid in time)", "ends 6 Dec 09:12", "put back, ends …" (2.39.1), "stays on hold". */
export const howWords = (h) => (h.how === 'void' ? 'void (paid in time)' : h.how === 'ends' ? `ends ${rules.saShort(ms(h.until), true)}` : h.how === 'back' ? `put back, ends ${rules.saShort(ms(h.until), true)}` : 'stays on hold');
/** The holds in a few words (numbers only): "L-0005 void (paid in time); now on hold for L-0007: ends 6 Dec 09:12". */
export function holdWords(holds) {
  return (holds || []).map((h) => `${h.current ? 'current hold ' : ''}${[h.callId, ...(h.also || [])].join('+')}: ${howWords(h)}`).join('; ');
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0, "If you do this" (WO-08): what one of Claude's proposals changes, worked out before anyone decides. Until now an admin read
// what Claude says (a reason) and opened the slip and the bank line, but had to work out alone what the change does to the member and to
// Bank vs app. Now the server works it out when Claude proposes it, keeps it on the proposal (effect), and works it out again when it is
// accepted: when it would do something else by then, it is not accepted; the new one is shown and the admin looks again.
//   the member   what they owe, money paid ahead and hold, before and after: from the kind's own plan (the one that makes the change).
//   the sides    how much more the bank has and how much more the app has on the bank statement (bankgap.js), before and after: the
//                records are changed on a copy, in memory, the way the kind's own save changes them, and the same bankGap reads both.
// Pure rules here (tests/unit/propeffect.test.mjs checks each kind's effect against what the app really does); adminpropeffect.js reads
// the records. Nothing here moves money or decides anything.
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { bankUndo } from './withdraw.js';
import { rand } from './fmt.js';
import { same } from './same.js'; // whatever order the keys are in: the database does not keep it

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const uniq = (xs) => [...new Set(xs.filter(Boolean))];

/* ---------------- the member ---------------- */

/** What an admin needs to see of a member, numbers only: money paid ahead, what they owe now, and since when support is on hold. */
export const memberNow = (m, society, calls) => ({ credit: ledger.cents(m.credit || 0), hold: m.onHold ? rules.saDay(rules.whenMs(m.onHold.since) || 0) : '',
  owes: rules.owedItems(society, m, (calls || []).filter((c) => c.open), []).filter((o) => o.amount > 0).map((o) => ({ no: o.no, amount: o.amount })) });

/* ---------------- the bank and the app, with the change made on a copy ---------------- */

/** A list with the rows that match changed. */
const change = (list, is, f) => (list || []).map((x) => (is(x) ? { ...x, ...f(x) } : x));
const isPay = (no) => (p) => p.no === no;
const isLine = (key) => (l) => l.key === key;

/**
 * The records Bank vs app reads (adminbankgap.gapData) as they would be with the change made. Each one is written as the kind's own save
 * writes it. d: the records; x: what the kind's plan says. Never changes d.
 */
export const AFTER = Object.freeze({
  /** setAmount (applySetAmount): the payment's amount, and one more ledger entry for the difference. */
  amount: (d, { p, plan, day }) => ({ ...d, payments: change(d.payments, isPay(p.no), () => ({ amount: plan.to })),
    entries: d.entries.concat([ledger.setEntry(p, { n: ledger.setsOf(p, ledger.payRound(p)).length + 1, change: -plan.diff, parts: plan.parts, day, at: new Date() })]) }),
  /** removeCopy: withdrawn, and its bank records go as in a withdrawal (withdraw.bankUndo). hand: the money added by hand it copies. */
  withdrawn: (d, { p, key, hand }) => {
    const u = bankUndo(p.no, { deposits: d.deposits, ties: d.ties.filter((t) => (t.payNos || []).includes(p.no)) });
    if (u.stop) return d; // it cannot be made, so nothing changes
    return { ...d, payments: change(d.payments, isPay(p.no), () => ({ status: 'withdrawn' })), ties: d.ties.filter((t) => !u.untie.includes(t.key)),
      deposits: change(d.deposits.filter((x) => !u.drop.includes(x.id)), (x) => u.reopen.some((r) => r.id === x.id), () => ({ status: 'set aside', bp: '', payNo: '' })),
      lines: change(d.lines, (l) => !!l.suggest && (l.suggest.payNos || []).includes(p.no), () => ({ suggest: null })).map((l) => (hand && l.key === key ? { ...l, handTie: { entry: hand.entry, bp: p.bp, amount: hand.amount, day: hand.day } } : l)) };
  },
  /** tieHandMoney: the saved line keeps which money added by hand it is. */
  handTie: (d, { key, tie }) => ({ ...d, lines: change(d.lines, isLine(key), () => ({ handTie: tie })) }),
  /** setMethod: how the money came. */
  method: (d, { p, method }) => ({ ...d, payments: change(d.payments, isPay(p.no), () => ({ method })) }),
  /** moveToLine: the old line's records go, the new line gets its own. tie: the old line is tied to money added by hand in the same save. */
  moved: (d, { p, from, to, fee, tie, deposits }) => ({ ...d, deposits: d.deposits.filter((x) => !deposits.includes(x.id)),
    ties: d.ties.filter((t) => t.key !== from.key).concat([{ key: to.key, d: to.d, desc: to.desc || '', amount: Number(to.in), payNos: [p.no], bp: p.bp, how: 'moved', ...(fee > 0 ? { keptFee: fee } : {}) }]),
    lines: change(change(d.lines, isLine(from.key), (l) => ({ noAuto: true, noAutoWith: uniq([...(l.noAutoWith || []), p.no]).slice(-20), ...(tie ? { handTie: { ...tie, bp: p.bp } } : {}) })), isLine(to.key), () => ({ suggest: null })) }),
  /** undoCounted (adminreverse.reversePayment): undone, and a ledger entry that takes the money out again, dated today. */
  undone: (d, { p, reason, memberWhy }) => ({ ...d, payments: change(d.payments, isPay(p.no), () => ({ status: 'undone', undoneReason: reason, memberWhy, reversed: { steps: [] } })),
    entries: d.entries.concat([ledger.undoEntry(p, d.entries.find((e) => e.id === ledger.payEntryId(p.no, ledger.payRound(p))) || null, { reason, at: new Date() })]) }),
  /** pairCorrection: the other money record says which payments, and money added by hand, it corrects. */
  paired: (d, { no, corrects }) => ({ ...d, others: change(d.others, isPay(no), () => ({ corrects })) }),
  /** setPaidDate: the date on the payment, and the R0 correction that moves its ledger entry to that day. */
  paidDate: (d, { p, to, was }) => ({ ...d, payments: change(d.payments, isPay(p.no), () => ({ paidOn: to })),
    entries: d.entries.concat([ledger.paidDateCorrection(p, ledger.payEntryId(p.no, ledger.payRound(p)), { day: to, was, reason: '', at: new Date() })]) }),
  /** 2.106.0 (bankeffect.js): a payment recorded from a bank line, or one that waited, is confirmed: its ledger entry, and its line's tie. */
  confirmed: (d, { p, applied, society, callAmounts, line }) => ({ ...d, payments: d.payments.some(isPay(p.no)) ? change(d.payments, isPay(p.no), () => ({ status: 'confirmed', applied })) : d.payments.concat([{ ...p, status: 'confirmed', applied }]),
    entries: d.entries.concat([ledger.paymentEntry({ ...p, applied }, society, callAmounts, { by: '', byEmail: '', at: new Date() })]), ties: line ? withTies(d.ties, [line], [p.no]) : d.ties }),
  /** 2.106.0 (bankeffect.js): bank lines tied to payments by two admins. */
  tied: (d, { lines, payNos }) => ({ ...d, ties: withTies(d.ties, lines, payNos) }),
});
/** The ties with these lines tied to these payments; a line that already has a tie keeps it. */
function withTies(ties, lines, payNos) {
  const had = new Set((ties || []).map((t) => t.key));
  return (ties || []).concat(lines.filter((l) => !had.has(l.key)).map((l) => ({ key: l.key, d: l.d, desc: l.desc || '', amount: Number(l.in), payNos, how: 'admins' })));
}

/**
 * The saved statement a change shows on: the newest one that holds the bank line (key), or else the newest one with the day. list: the
 * statements with their dates and balances (stats/statements), recs: the ones whose lines were kept (bankStatements). null: none does.
 */
export function statementOf(list, recs, { key = '', days = [] } = {}) {
  const kept = (list || []).map((s) => ({ ...s, id: `${s.from}_${s.to}` })).map((s) => ({ s, keys: ((recs || []).find((r) => r.id === s.id) || {}).keys })).filter((x) => Array.isArray(x.keys) && x.keys.length)
    .sort((a, b) => (a.s.to < b.s.to ? 1 : -1));
  const has = (x) => days.some((day) => day && day >= x.s.from && day <= x.s.to);
  return ((key && kept.find((x) => x.keys.includes(key))) || kept.find(has) || {}).s || null;
}

/* ---------------- what the admin reads ---------------- */

const day = (d) => (d ? rules.saShort(Date.parse(`${d}T12:00:00+02:00`)) : '');
const owesWords = (m) => (m.owes.length ? `${rand(c2(m.owes.reduce((t, o) => t + o.amount, 0)))} (${m.owes.map((o) => (o.no === 'REG' ? 'joining fee' : o.no)).join(', ')})` : 'nothing');
const then = (what, a, b) => `${what} ${a} now, then ${b}.`;
const cents = (n) => rand(c2(n / 100));

/** "If you do this:", one sentence a line, numbers only. [] for a proposal saved before 2.105.0 (it has no effect). */
export function effectLines(e) {
  if (!e) return [];
  const m = e.member, out = [], s = e.sides;
  if (m && same(m.before, m.after)) out.push(`Nothing changes for ${m.bp}: what they owe, money paid ahead and hold stay the same.`);
  else if (m) {
    const { before: a, after: b } = m;
    out.push(same(a.owes, b.owes) ? `${m.bp} still owes ${owesWords(b)}.` : then(`${m.bp} owes`, owesWords(a), owesWords(b)));
    out.push(a.credit === b.credit ? `Money paid ahead stays ${rand(b.credit)}.` : then('Money paid ahead is', rand(a.credit), rand(b.credit)));
    out.push(a.hold === b.hold ? `Support ${b.hold ? `stays on hold (since ${day(b.hold)})` : 'is not on hold, before or after'}.` : b.hold ? `Support goes on hold, from ${day(b.hold)}.` : 'Support is not on hold any more.');
  }
  if (!s) out.push('No saved bank statement holds this, so Bank vs app is not worked out.');
  else if (sameSides(s)) out.push(`Bank vs app stays the same (statement to ${day(e.st.to)}).`);
  else {
    const row = (what, k) => (s.before[k] === s.after[k] ? '' : then(what, cents(s.before[k]), cents(s.after[k])));
    out.push(...[row('The bank has more:', 'bankMore'), row('The app has more:', 'appMore'), row('Explained:', 'explained')].filter(Boolean));
    out.push(`(Bank vs app, statement to ${day(e.st.to)}.)`);
  }
  return out;
}
/** The same, only what changes, for the row itself: '' when it only puts a record right. */
export function effectShort(e) {
  if (!effectChanges(e)) return '';
  const { before: a, after: b } = e.member || { before: {}, after: {} }, s = e.sides, sum = (m) => rand(c2(m.owes.reduce((t, o) => t + o.amount, 0)));
  return [e.member && !same(a.owes, b.owes) ? `owes ${sum(a)}, then ${sum(b)}` : '', e.member && a.credit !== b.credit ? `paid ahead ${rand(a.credit)}, then ${rand(b.credit)}` : '',
    e.member && a.hold !== b.hold ? (b.hold ? 'support goes on hold' : 'support is not on hold any more') : '',
    s && s.before.bankMore !== s.after.bankMore ? `the bank has ${cents(s.before.bankMore)} more, then ${cents(s.after.bankMore)}` : '',
    s && s.before.appMore !== s.after.appMore ? `the app has ${cents(s.before.appMore)} more, then ${cents(s.after.appMore)}` : '',
    s && s.before.explained !== s.after.explained ? `explained ${cents(s.before.explained)}, then ${cents(s.after.explained)}` : ''].filter(Boolean).join('; ');
}
const SIDES = ['bankMore', 'appMore', 'explained'];
const sameSides = (s) => SIDES.every((k) => s.before[k] === s.after[k]);
/** Does it change the member or a side of Bank vs app? (false: only a record is put right) */
export const effectChanges = (e) => !!e && ((!!e.member && !same(e.member.before, e.member.after)) || (!!e.sides && !sameSides(e.sides)));
/** How far each side moves. Other fixes made meanwhile change the totals, never this. */
const moves = (s) => (s ? SIDES.map((k) => s.after[k] - s.before[k]) : null);

/**
 * Would it do something else now than what the admin saw? '' when it is the same. Compared: the member before and after, when the change
 * is about them, and how far each side moves. The totals themselves move with every other fix, so they are not a reason to stop.
 */
export function effectMoved(seen, now) {
  if (!seen || !now) return '';
  const changesThem = (e) => effectChanges({ member: e.member });
  const words = [];
  if ((changesThem(seen) || changesThem(now)) && !same(seen.member, now.member)) words.push('what it does to the member');
  if (!same(moves(seen.sides), moves(now.sides))) words.push('what it does to Bank vs app');
  return words.join(' and ');
}

/** What Claude says agrees (the evidence of the proposal), in words an admin reads. [] for a proposal saved before 2.105.0. */
export function proofLines(e) {
  if (!e || !Array.isArray(e.agrees)) return [];
  const list = e.agrees.map((a) => (a === 'slip' ? 'the slip' : `the ${a}`)), last = list.pop();
  const agree = `Claude says ${list.length ? `${list.join(', ')} and ${last} agree` : `${last} agrees`}.`;
  const sure = e.sure === 'certain' ? 'Claude is certain.' : 'Claude is NOT certain, only likely: check it yourself. It is decided on its own, never with others.';
  // notes (2.108.0): what the app itself found that the admins should know (pairCorrection: was money added by hand taken off again).
  return [`${agree} ${sure}`, e.rival === 'none found' ? 'It looked for other money this could be: none found.' : `What else it could be: ${e.rival.what} (${e.rival.why}).`, ...(e.notes || [])];
}
/** A proposal Claude is not certain of: opened and decided one by one, never in a batch. */
export const isLikely = (prop) => !!prop && !!prop.evidence && prop.evidence.sure === 'likely';

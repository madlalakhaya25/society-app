// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The money cases (cases/money.mjs): the kinds of mistakes that happen with money, replayed with invented records. For each case the plain
// tests say what the app does TODAY (Bank vs app's groups, the possible doubles that stop a confirm, and what a confirm or an undo does), so
// a change that alters it is seen. A `todo` test is the outcome a later work order gives: it fails until that order lands, which does not
// fail the run. The order that lands takes the todo mark off, and changes the plain test it replaces (each says which).
// A case that shows something wrong in today's app says "BUG" and still asserts what happens; it is reported, not fixed here.
import test from 'node:test';
import assert from 'node:assert';
import { as, call, FROM, fromStore, gapOf, hasLine, S, store, TO } from './cases/build.mjs';
import * as cases from './cases/money.mjs';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import '../../supabase/functions/api/lib/app.js'; // every kind of fix is registered
import { adminDecidePayment, adminRecordFromStatement, adminSaveProofFacts } from '../../supabase/functions/api/lib/adminpay.js';
import { adminDoubleKeep, adminUndoPayment } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminUndoClosedPayment } from '../../supabase/functions/api/lib/adminclosedundo.js';
import { adminTieAsk } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { submitPayment } from '../../supabase/functions/api/lib/member.js';
import { payWarnings } from '../../supabase/functions/api/lib/payhistory.js';
import { notSeenInBank } from '../../supabase/functions/api/lib/nightcheck.js';
import { bankTies, smallerThanLine, topUpPlan } from '../../supabase/functions/api/lib/topup.js';

/** The outcome a later work order gives. */
const later = (order, name, fn) => test(name, { todo: `${order} gives this outcome` }, fn);
const confirm = (who, no, more = {}) => adminDecidePayment(as(who, { no, decision: 'confirmed', ...more }));
const stops = (k, no, member = k.members[0]) => rules.doubleStops(k.payments.find((p) => p.no === no), { mine: k.payments, sameFile: k.payments, member }).map((s) => [s.no, s.kinds.join('+')]);
const refs = (rows) => rows.flatMap((r) => r.refs);
const payIn = (docs, no) => docs[`${S}/payments/${no}`], who = (docs, bp) => docs[`${S}/members/${bp}`];
/** The ledger's money in, in rands. */
const moneyIn = (docs) => fromStore(docs, {}).entries.reduce((t, e) => ledger.cents(t + (e.dir === 'in' ? e.amount : 0)), 0);

/* ---------------- 1. one slip, two admins, two payments, one bank line ---------------- */

test('case 1, one slip recorded by two admins: the later payment waits as a possible double, and if both count one is not seen in the bank', () => {
  const k = cases.oneSlipTwice({ status: 'to-check' });
  assert.deepStrictEqual([stops(k, 'P-9001'), stops(k, 'P-9002')], [[], [['P-9001', 'double']]], 'only the later one stops');
  const { g, groups, at } = gapOf(cases.oneSlipTwice());
  assert.deepStrictEqual([g.apart, groups], [-7500, { likely: 0, notSeen: -7500 }], 'R75 more in the app than in the bank');
  assert.deepStrictEqual([refs(at('likely')), refs(at('notSeen'))], [['P-9001'], ['P-9002']]);
});

test('case 1, the second admin typed another date days later: nothing stops the copy, and the same money counts twice', async () => {
  // Confirming without a bank line changes with WO-04 (the todo below).
  const k = cases.oneSlipTwice({ status: 'to-check', typed: '2026-11-14' }), docs = store(k);
  assert.deepStrictEqual(stops(k, 'P-9002'), [], 'received more than 3 days apart, and another paid date');
  await confirm('two', 'P-9001');
  await confirm('three', 'P-9002');
  assert.deepStrictEqual([who(docs, 'BP-9001').calls, who(docs, 'BP-9001').credit, moneyIn(docs)], [{ 'L-9001': 'paid' }, 75, 150], 'R75 in the bank, R150 in the app: the copy became money paid ahead');
  const { g, at } = gapOf(fromStore(docs, k));
  assert.deepStrictEqual([g.apart, refs(at('notSeen'))], [-7500, ['P-9002']], 'only the statement shows it');
});

later('WO-04', 'case 1 wanted: the first payment takes the bank line, and the copy cannot be confirmed without one', async () => {
  const k = cases.oneSlipTwice({ status: 'to-check', typed: '2026-11-14' }), docs = store(k);
  await confirm('two', 'P-9001', { lineKey: k.lines[0].key });
  assert.ok(hasLine(docs, 'P-9001'), 'tied in the same save');
  await assert.rejects(confirm('three', 'P-9002'), /has no bank line/);
  await assert.rejects(confirm('three', 'P-9002', { lineKey: k.lines[0].key }), 'the line is not free any more');
  assert.deepStrictEqual([payIn(docs, 'P-9002').status, moneyIn(docs)], ['to-check', 75]);
});

/* ---------------- 2. two real payments, same member, same amount, same day ---------------- */

test('case 2, two real payments on one day at different times stay two payments: never collapsed', async () => {
  const k = cases.twoReal({ status: 'to-check' }), docs = store(k), [a, b] = k.payments;
  assert.deepStrictEqual(rules.sameSlip(b.no, b.proofRead, [a]), [], 'another time on the slip: not the same slip');
  assert.deepStrictEqual([stops(k, 'P-9003'), stops(k, 'P-9004')], [[], [['P-9003', 'double']]], 'it is asked once, as a possible double, and never as the same slip or file');
  // Each with its own bank line: today the confirm does not read lineKey, and with WO-04 it must still say yes to both.
  await confirm('one', 'P-9003', { lineKey: k.lines[0].key });
  await assert.rejects(confirm('one', 'P-9004', { lineKey: k.lines[1].key }), /P-9004 may be the same money as P-9003/);
  assert.strictEqual(payIn(docs, 'P-9004').status, 'to-check', 'it waits: it is not rejected');
  await adminDoubleKeep(as('two', { a: 'P-9003', b: 'P-9004', note: 'two slips, 08:10 and 17:40, two bank lines' }));
  await confirm('one', 'P-9004', { lineKey: k.lines[1].key });
  assert.deepStrictEqual([payIn(docs, 'P-9003').status, payIn(docs, 'P-9004').status], ['confirmed', 'confirmed']);
  assert.deepStrictEqual([who(docs, 'BP-9002').calls, who(docs, 'BP-9002').credit, moneyIn(docs)], [{ 'L-9001': 'paid', 'L-9002': 'paid' }, 0, 150], 'both count');
  assert.strictEqual(gapOf(fromStore(docs, k)).g.apart, 0);
});

test('case 2, Bank vs app gives each of the two its own bank line, and nothing is apart', () => {
  const { g, groups, at } = gapOf(cases.twoReal());
  assert.deepStrictEqual([g.apart, groups], [0, { certain: 0 }]);
  assert.deepStrictEqual(refs(at('certain')).sort(), ['P-9003', 'P-9004']);
  const ties = g.match.certain;
  assert.deepStrictEqual([ties.length, new Set(ties.map((t) => t.keys[0])).size, ties.map((t) => t.payNos.length)], [2, 2, [1, 1]], 'two lines, one payment each');
});

/* ---------------- 3. a payment tied to another member's bank line ---------------- */

test("case 3, a payment on another member's bank line: that row is silent, and the other member's own payment looks as if it never came", () => {
  const k = cases.wrongLine(), { g, groups, at } = gapOf(k);
  assert.deepStrictEqual([stops(k, 'P-9005'), stops(k, 'P-9006', k.members[1])], [[], []], 'two members: never a double');
  assert.deepStrictEqual([g.apart, groups], [-7500, { notSeen: -7500 }]);
  assert.deepStrictEqual(at('notSeen').map((r) => [r.refs, r.bp]), [[['P-9006'], 'BP-9004']], 'the member who did pay is the one listed; P-9005 is nowhere');
});

test('case 3, before the tie the app offers the line to the right member, but an admin can still ask to tie it to the wrong one', async () => {
  const k = cases.wrongLine({ tied: false }), { g, at } = gapOf(k);
  assert.deepStrictEqual(g.match.certain.map((t) => t.payNos), [['P-9006']]);
  assert.deepStrictEqual(refs(at('notSeen')), ['P-9005']);
  store(k);
  const r = await adminTieAsk(as('one', { ties: [{ keys: [k.lines[0].key], payNos: ['P-9005'] }], reason: 'invented mistake' }));
  assert.deepStrictEqual([r.asked, r.waiting, r.refused], [1, true, []], 'the reference on the line is not checked; only the second admin can see it');
});

later('WO-04', "case 3 wanted: a line whose reference names another member is refused when it is chosen at confirm", async () => {
  const k = cases.wrongLine({ tied: false, status: 'to-check' }), docs = store(k);
  await assert.rejects(confirm('one', 'P-9005', { lineKey: k.lines[0].key }), /another member|BP-9004/);
  assert.deepStrictEqual([payIn(docs, 'P-9005').status, hasLine(docs, 'P-9005')], ['to-check', false]);
});

/* ---------------- 4. credit added by hand, then the same deposit recorded as a payment ---------------- */
// No todo: WO-04 to WO-06 do not change this case.

test('case 4, credit added by hand and the same deposit recorded again: no double is seen, and the hand entry is not seen in the bank', () => {
  const before = gapOf(cases.handCredit({ recorded: false }));
  assert.deepStrictEqual([before.g.apart, before.groups], [0, { unrecorded: 7500, notSeen: -7500 }], 'before: one line and one hand entry, R0 apart but not tied');
  const k = cases.handCredit(), after = gapOf(k);
  assert.deepStrictEqual(stops(k, 'P-9007'), [], 'credit is not a payment, so the possible doubles do not look at it');
  assert.deepStrictEqual([after.g.apart, after.groups], [-7500, { notSeen: -7500 }]);
  assert.deepStrictEqual(after.at('notSeen').map((r) => [r.bp, r.why]), [['BP-9005', 'Money paid ahead added by hand']]);
});

test('case 4, recording the deposit after the hand credit is not stopped: only the payment card warns', async () => {
  const k = cases.handCredit({ recorded: false }), docs = store(k), l = k.lines[0];
  const { payNo } = await adminRecordFromStatement(as('one', { bp: 'BP-9005', amount: 75, date: l.d, line: `${l.d} ${l.desc}`, amounts: [l.in, l.bal], key: l.key }));
  const p = payIn(docs, payNo);
  assert.deepStrictEqual(payWarnings(p, { credits: who(docs, 'BP-9005').creditLog }).map((w) => w.text), ['R75 credit added by hand the same day ("Paid ahead by hand")']);
  await confirm('two', payNo);
  assert.deepStrictEqual([who(docs, 'BP-9005').credit, moneyIn(docs)], [150, 150], 'R75 in the bank, R150 paid ahead');
  assert.deepStrictEqual(gapOf(fromStore(docs, k)).groups, { notSeen: -7500 });
});

/* ---------------- 5. a slip that shows another bank account ---------------- */
// No todo: no order changes the account check itself. The money never came, so WO-04 (case 8) will ask about it.

test('case 5, a slip that shows another bank account: a note on the card, never a stop; the statement shows no line', async () => {
  const k = cases.otherAccount({ status: 'to-check' }), docs = store(k, { bank: { accountNumber: '9001002222' } });
  const r = await adminSaveProofFacts(as('one', { no: 'P-9008', facts: { amounts: [75], dates: ['2026-11-14'], times: ['09:00'], accounts: ['1111'] } }));
  assert.strictEqual(r.flags.length, 1);
  assert.match(payIn(docs, 'P-9008').checks, /^Paid to account …1111, not the society.s \(…2222\)/);
  assert.deepStrictEqual(stops(k, 'P-9008'), []);
  const { g, groups, at } = gapOf(cases.otherAccount());
  assert.deepStrictEqual([g.apart, groups, refs(at('notSeen'))], [-7500, { notSeen: -7500 }, ['P-9008']], 'once confirmed, it is not seen in the bank');
});

/* ---------------- 6. R5 more on a cash deposit, and on a transfer ---------------- */

/** What the top-up rules say of a case with one payment and one line. */
function topUp(k) {
  const p = k.payments[0], lines = k.ties.map((t) => ({ ...t, id: t.key })), b = { lines: k.lines, depKey: new Map() };
  return { plan: topUpPlan({ p, payments: k.payments, total: 80, ties: bankTies(p.no, [], lines, b).ties, owners: { [p.no]: p } }), list: smallerThanLine(k.payments, [], lines, b).map((r) => [r.no, r.diff]) };
}

test('case 6, R80 in cash for a payment of R75: the R5 is the cash deposit fee, everywhere', () => {
  const k = cases.fiveMore(true), { g, groups } = gapOf(k), t = topUp(k);
  assert.deepStrictEqual([g.apart, groups, g.toFix], [500, { spare: 500 }, 0], 'explained, nothing to do');
  assert.match(t.plan.stop, /R5 more on a cash deposit is the cash deposit fee \(R5, kept by the society\)/);
  assert.deepStrictEqual(t.list, []);
  assert.deepStrictEqual(stops(k, 'P-9009'), []);
});

test("case 6, R80 by transfer for a payment of R75: the R5 is the member's (a top-up), also in Bank vs app (a BUG until 2.103.0)", () => {
  const k = cases.fiveMore(false), { g, groups, at } = gapOf(k), t = topUp(k);
  assert.deepStrictEqual([t.plan.stop, t.plan.diff, t.plan.cash], [undefined, 5, false], 'the top-up rules: R5 more counts for the member');
  assert.deepStrictEqual(t.list, [['P-9009', 5]], 'and Fix the money lists it as smaller than its bank line');
  // Until 2.103.0 this row was under "A few rand more on a deposit", as explained, with "No top-up for it".
  assert.deepStrictEqual([g.apart, groups, g.toFix, g.sides], [500, { differs: 500 }, 500, { bankMore: 500, appMore: 0, explained: 0 }], 'the same difference, now something to fix');
  assert.strictEqual(at('differs')[0].why, "R5.00 more in the bank than P-9009. It came by transfer, so it is the member's own money, not a deposit fee: a top-up is due");
  assert.strictEqual(at('differs')[0].cash, undefined);
});

/* ---------------- 7. one deposit holding several joining fees ---------------- */
// No todo: WO-04 to WO-06 do not change this case, except the undo of one of them (case 9).

test('case 7, one deposit of three joining fees: not matched by the app; tied to all three, or kept as a joining fees group, it adds up', () => {
  const loose = gapOf(cases.joiningFees('loose')), tied = gapOf(cases.joiningFees('tied')), group = gapOf(cases.joiningFees('group'));
  const three = ['P-9010', 'P-9011', 'P-9012'];
  assert.deepStrictEqual([loose.groups, refs(loose.at('notSeen')), loose.g.match.certain, loose.g.match.likely], [{ unknown: 20000, notSeen: -19500 }, three, [], []], 'the app does not guess');
  assert.deepStrictEqual([tied.groups, refs(tied.at('spare'))], [{ spare: 500 }, three], 'the R5 left over is the cash deposit fee');
  assert.deepStrictEqual([group.groups, refs(group.at('joinDone'))], [{ joinDone: 500 }, three]);
  for (const x of [loose, tied, group]) assert.strictEqual(x.g.apart, 500, 'R5 apart, however it is written down');
  const k = cases.joiningFees('loose');
  k.payments.forEach((p, i) => assert.deepStrictEqual(stops(k, p.no, k.members[i]), [], 'three members: never a double'));
});

/* ---------------- 8. a confirmed payment with no line in a statement that covers its date ---------------- */

test('case 8, no bank line although the statement covers the date: shown as not seen in the bank, and only after it is confirmed', async () => {
  const k = cases.noLine(), { g, groups, at } = gapOf(k);
  assert.deepStrictEqual([g.apart, groups], [-7500, { notSeen: -7500 }]);
  assert.deepStrictEqual(at('notSeen').map((r) => [r.refs, r.why]), [[['P-9013'], 'No bank line found']]);
  const seen = notSeenInBank({ payments: k.payments, statementLines: k.ties, deposits: [], statements: [{ from: FROM, to: TO }] }, Date.parse('2026-12-20'));
  assert.match(JSON.stringify(seen), /P-9013/, 'the nightly money check lists it too');
  assert.deepStrictEqual(stops(k, 'P-9013'), []);
  // Today the confirm does not ask about the bank. WO-04 changes this part (the todo below).
  const docs = store(cases.noLine({ status: 'to-check' }));
  await confirm('one', 'P-9013');
  assert.deepStrictEqual([payIn(docs, 'P-9013').status, who(docs, 'BP-9011').calls], ['confirmed', { 'L-9001': 'paid' }]);
});

test('case 8, paid in the last 3 days of the statement: confirmed with no question, today and after WO-04 (the bank may show it later)', async () => {
  const docs = store(cases.noLine({ day: '2026-11-29', status: 'to-check' }));
  await confirm('one', 'P-9013');
  assert.strictEqual(payIn(docs, 'P-9013').status, 'confirmed');
});

later('WO-04', 'case 8 wanted: the confirm asks for the bank line, or a reason of 10 letters that is kept on the payment', async () => {
  const k = cases.noLine({ status: 'to-check' }), docs = store(k);
  await assert.rejects(confirm('one', 'P-9013'), /has no bank line/);
  await assert.rejects(confirm('one', 'P-9013', { noLineWhy: 'too short' }), 'fewer than 10 letters');
  assert.strictEqual(payIn(docs, 'P-9013').status, 'to-check');
  await confirm('one', 'P-9013', { noLineWhy: 'The bank said it comes next week' });
  const p = payIn(docs, 'P-9013');
  assert.deepStrictEqual([p.status, p.noLine.why, p.noLine.by], ['confirmed', 'The bank said it comes next week', 'Admin one']);
  assert.deepStrictEqual(refs(gapOf(fromStore(docs, k)).at('notSeen')), ['P-9013'], 'still not seen in the bank: the reason hides nothing');
});

later('WO-04', 'case 8 wanted: rejecting never needs a bank line, while confirming does', async () => {
  const docs = store(cases.noLine({ status: 'to-check' }));
  await assert.rejects(confirm('one', 'P-9013'), /has no bank line/);
  await adminDecidePayment(as('one', { no: 'P-9013', decision: 'rejected', memberWhy: 'bank' }));
  assert.strictEqual(payIn(docs, 'P-9013').status, 'rejected');
});

/* ---------------- 9. undoing a payment the usual undo cannot undo ---------------- */

const L1 = () => call(9001, '2026-11-08'), L2 = () => call(9002, '2026-11-09');
/** The four payments, each confirmed by the app itself. close: contributions closed after that. */
const UNDO = {
  joining: { set: { amount: 65, items: ['REG'], calls: [], who: { regFee: { status: 'due' } } }, says: 'P-9014 paid the joining fee. Undo it by hand.' },
  closed: { set: {}, close: ['L-9001'], says: 'P-9014 paid L-9001, which is closed. Undo it by hand.' },
  part: { set: { amount: 50 }, says: 'P-9014 paid part of L-9001. Undo it by hand.' },
  credit: { set: { amount: 150, calls: [L1(), L2()] }, close: ['L-9002'], says: 'BP-9013 does not have R75 credit left to take off. Undo it by hand.' },
};
async function confirmed(name) {
  const { set, close = [] } = UNDO[name], k = cases.toUndo(set), docs = store(k);
  await confirm('one', 'P-9014', { lineKey: k.lines[0].key });
  for (const id of close) docs[`${S}/calls/${id}`] = { ...docs[`${S}/calls/${id}`], open: false };
  return { k, docs, now: fromStore(docs, k), m: () => who(docs, 'BP-9013') };
}

test('case 9, what each payment paid before the undo (worked out by the app)', async () => {
  const of = async (name) => { const { docs, m } = await confirmed(name), a = payIn(docs, 'P-9014').applied; return [a.paid, a.credit, m().calls, m().credit, m().regFee.status]; };
  assert.deepStrictEqual(await of('joining'), [['REG'], 0, {}, 0, 'paid']);
  assert.deepStrictEqual(await of('closed'), [['L-9001'], 0, { 'L-9001': 'paid' }, 0, 'paid']);
  assert.deepStrictEqual(await of('part'), [[], 0, {}, 0, 'paid']);
  assert.deepStrictEqual(await of('credit'), [['L-9001'], 75, { 'L-9001': 'paid', 'L-9002': 'credit' }, 0, 'paid'], 'R75 paid ahead, used at once for L-9002');
  const { m } = await confirmed('part');
  assert.deepStrictEqual(m().part, { 'L-9001': 50 });
});

for (const name of Object.keys(UNDO)) {
  test(`case 9, the usual undo refuses (${name}) and nothing changes: "${UNDO[name].says}"`, async () => {
    const { docs } = await confirmed(name), was = structuredClone(docs);
    for (const dryRun of [true, false]) await assert.rejects(adminUndoPayment(as('one', { no: 'P-9014', reason: 'invented mistake', dryRun })), { message: UNDO[name].says });
    assert.deepStrictEqual(docs, was);
  });
}

test('case 9, credit used for a contribution that is still open does come back, so the usual undo works', async () => {
  const { docs } = await confirmed('credit');
  docs[`${S}/calls/L-9002`].open = true;
  const dry = await adminUndoPayment(as('one', { no: 'P-9014', dryRun: true }));
  assert.deepStrictEqual([dry.took, dry.credit, dry.owes], [75, 0, ['L-9001', 'L-9002']]);
});

test("case 9, a closed contribution has its own undo today (a super admin's), which refuses the joining fee too", async () => {
  await confirmed('closed');
  const { dry } = await adminUndoClosedPayment(as('super', { no: 'P-9014', reopen: true, dryRun: true }));
  assert.deepStrictEqual([dry.closed, dry.owes, dry.credit], [['L-9001'], ['L-9001'], 0]);
  await assert.rejects(adminUndoClosedPayment(as('one', { no: 'P-9014', reopen: true, dryRun: true })), /super admin/i);
  await confirmed('joining');
  await assert.rejects(adminUndoClosedPayment(as('super', { no: 'P-9014', reopen: true, dryRun: true })), { message: UNDO.joining.says });
});

test('case 9, a hold this payment ended: today the undo puts it back from its first day', async () => {
  // Only what happens today. Any other rule for the member's time after a mistake of ours is the owner's to decide (WO-07).
  const since = new Date('2026-11-12T06:00:00Z'), k = cases.toUndo({ who: { onHold: { callId: 'L-9001', since, reason: 'invented' } } }), docs = store(k);
  await confirm('one', 'P-9014', { lineKey: k.lines[0].key });
  const m = structuredClone(who(docs, 'BP-9013'));
  assert.ok(!m.onHold, 'the payment ended the hold');
  const { unpay, calls } = rules.undoPlan(m, payIn(docs, 'P-9014'), k.calls, 75, []);
  const back = rules.holdBack({ ...m, calls }, unpay, 'P-9014', new Date('2026-11-25T06:00:00Z'));
  assert.deepStrictEqual(back.map((h) => [h.callId, new Date(h.since).toISOString()]), [['L-9001', since.toISOString()]]);
});

/** What WO-05's plan leaves the member with: { regPaid, calls, part, credit }. */
async function reversed(name) {
  const { reversePlan } = await import('../../supabase/functions/api/lib/reverse.js');
  const { now, m, docs } = await confirmed(name), r = reversePlan(m(), payIn(docs, 'P-9014'), now.calls, [], docs[S]);
  assert.ok(r.ok && !r.refuse && r.steps.length > 0, `a plan with its steps: ${r.refuse || ''}`);
  const a = r.member.after;
  return { regPaid: rules.regPaid(a), calls: a.calls || {}, part: a.part || {}, credit: Number(a.credit || 0) };
}
later('WO-05', 'case 9 wanted: the reverse of a joining fee makes the fee owed again', async () => {
  assert.deepStrictEqual(await reversed('joining'), { regPaid: false, calls: {}, part: {}, credit: 0 });
});
later('WO-05', 'case 9 wanted: the reverse of a part payment takes only its share off', async () => {
  assert.deepStrictEqual(await reversed('part'), { regPaid: true, calls: {}, part: {}, credit: 0 });
});
later('WO-05', 'case 9 wanted: credit that was used makes what it paid owed again, and credit is never below R0', async () => {
  assert.deepStrictEqual(await reversed('credit'), { regPaid: true, calls: {}, part: {}, credit: 0 });
});

/** A reverse asked by the super admin, as WO-06 keeps it (its data may get other names there), for a different full admin to approve. */
const askReverse = (docs, no, bp) => { docs[`${S}/fixes/F-9001`] = { no: 'F-9001', kind: 'reversePayment', label: 'Reverse a payment', key: `reversePayment:${no}`, bp, data: { no, reason: 'recorded for the wrong member', memberWhy: 'other' }, summary: no,
  reason: 'recorded for the wrong member', status: 'to-check', askedBy: 'Admin super', askedByEmail: 'super@test.local', askedSuper: true, at: new Date() }; };
const approve = (by) => adminFixDecide(as(by, { no: 'F-9001', decision: 'confirmed' }));

test('case 9, a reverse is not a fix the app knows today', async () => {
  // WO-06 replaces this test with the two below.
  const { docs } = await confirmed('joining');
  askReverse(docs, 'P-9014', 'BP-9013');
  await assert.rejects(approve('two'), /This fix can no longer be made/);
  assert.strictEqual(payIn(docs, 'P-9014').status, 'confirmed');
});
for (const name of ['joining', 'part', 'credit']) {
  later('WO-06', `case 9 wanted: a reverse approved by a different full admin (${name}): undone, with its steps, and R0 left in the ledger`, async () => {
    const { docs } = await confirmed(name);
    askReverse(docs, 'P-9014', 'BP-9013');
    await approve('two');
    const p = payIn(docs, 'P-9014');
    assert.strictEqual(p.status, 'undone');
    assert.ok(p.reversed.steps.length > 0);
    assert.strictEqual(moneyIn(docs), 0, 'the entry stays, and the undo entry takes it back out');
    assert.strictEqual(fromStore(docs, {}).entries.filter((e) => e.ref === 'P-9014').length, 2);
  });
}
later('WO-06', 'case 9 wanted: a payment in a joining fees group is not reversed until it is taken out', async () => {
  const docs = store(cases.joiningFees('group'));
  askReverse(docs, 'P-9010', 'BP-9008');
  await assert.rejects(approve('two'), /P-9010 is in the joining fees group JF-9001/);
});

test('case 7 and 9, the usual undo of a payment in a joining fees group says to take it out first', async () => {
  store(cases.joiningFees('group'));
  await assert.rejects(adminUndoPayment(as('one', { no: 'P-9010', dryRun: true })), /P-9010 is in the joining fees group JF-9001/);
});

/* ---------------- 10. a slip sent after the payment was recorded from the bank ---------------- */
// linkslip.test.mjs checks every way of linking it. Here: Bank vs app and the ledger before and after, and what happens when it is not linked.

test('case 10, a slip sent after the bank line was recorded: linked, it changes nothing in the money; not linked, it is stopped', async () => {
  const k = cases.lateSlip(), docs = store(k), l = k.lines[0];
  const { payNo } = await adminRecordFromStatement(as('one', { bp: 'BP-9014', amount: 75, date: l.d, line: `${l.d} ${l.desc}`, amounts: [l.in, l.bal], key: l.key }));
  await confirm('two', payNo);
  const look = () => { const x = gapOf(fromStore(docs, k)); return [x.g.apart, x.groups, moneyIn(docs), who(docs, 'BP-9014').credit, who(docs, 'BP-9014').calls]; };
  const before = look();
  assert.deepStrictEqual(before, [0, {}, 75, 0, { 'L-9001': 'paid' }], 'the line and the payment agree');
  const slip = (n) => ({ type: 'image/png', data: Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(`made-up slip ${n}`)]).toString('base64'), name: 's.png' });
  const send = (n, more) => submitPayment(as('BP-9014', { rid: `rid-made-up-case-000${n}`, amount: 75, paidOn: '2026-11-22', method: 'EFT', file: slip(n), ...more }));
  // "No, another payment": it is saved, and it cannot be confirmed before an admin decides.
  const other = await send(1, { notSame: [payNo] });
  assert.notStrictEqual(other.payNo, payNo);
  await assert.rejects(confirm('three', other.payNo), new RegExp(`may be the same money as ${payNo}`));
  assert.deepStrictEqual(look(), before, 'waiting money is not counted');
  // "Yes, the same payment": no new payment.
  const n = fromStore(docs, k).payments.length, same = await send(2, { sameAs: payNo });
  assert.deepStrictEqual([same.linked, same.payNo, fromStore(docs, k).payments.length], [true, payNo, n]);
  assert.deepStrictEqual(look(), before);
});

/* ---------------- the pack itself ---------------- */

test('every case adds up to the cent, and uses invented numbers from 9001 only', () => {
  const all = [cases.oneSlipTwice(), cases.twoReal(), cases.wrongLine(), cases.handCredit(), cases.otherAccount(), cases.fiveMore(true), cases.fiveMore(false), ...['loose', 'tied', 'group'].map(cases.joiningFees), cases.noLine(), cases.toUndo(), cases.lateSlip()];
  for (const k of all) {
    gapOf(k); // throws when the groups do not add up to the gap
    for (const n of JSON.stringify(k).match(/\b(?:BP|P|L|JF)-?\d{4}\b/g)) assert.ok(Number(n.replace(/\D/g, '')) >= 9001, n);
  }
});

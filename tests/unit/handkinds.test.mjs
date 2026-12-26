// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.0, "Claude proposes the by-hand fixes" (handkinds.js, adminhandkinds.js): Claude proposes turning down a payment waiting for its check
// with a fixed reason (declinePending) and booking a bank line that is no member's money (bookBankLine); a full admin accepts (A), a
// different full admin opens the evidence and confirms (B); each is put back within 30 days. Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import * as H from '../../supabase/functions/api/lib/handkinds.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import { adminProposalAdd, adminProposals, adminProposalOpen, adminProposalDecide, adminProposalPutBack, adminProposalSwitch } from '../../supabase/functions/api/lib/adminproposals.js';
import { madeBefore } from './oldprops.mjs';
import { ROBOT_EMAIL, robotWhat } from '../../supabase/functions/api/lib/robot.js';
import { weekNumbers, weekText } from '../../supabase/functions/api/lib/week.js';
import { PAY_REASONS, payReasonText } from '../../web/member/payreasons.js';
import { cantConfirmText } from '../../web/admin/propwait.js';
import { adminApprovalOpen } from '../../supabase/functions/api/lib/adminapprovals.js';
import { everDecided } from '../../supabase/functions/api/lib/banktools.js';
import { payerText } from '../../supabase/functions/api/lib/payers.js';
import { saDay } from '../../supabase/functions/api/lib/rules.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => saDay(NOW - d * DAY); // the South African day, as the app counts it
const KA = 'L00000000000000a1', KT = 'L00000000000000b2', KI = 'L00000000000000c3', KF = 'L00000000000000d4', KO = 'L00000000000000e5';
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const err = (p) => p.then(() => '', (e) => String(e.message || e));
let docs;
const pay = (no) => docs[`${S}/payments/${no}`];
const prop = (no) => docs[`${S}/proposals/${no}`];
const of = (c) => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/${c}/`)).map(([, v]) => v);
const people = [{ bp: 'BP-0001', n: 'Made', s: 'Up' }, { bp: 'BP-0002', n: 'Also', s: 'Invented' }, { bp: 'BP-0003', n: 'Third', s: 'Person' }];

/**
 * BP-0001: P-0101 confirmed R75 on bank line KA; P-0102 waits, R75, recorded from the same line KA (a copy). BP-0002: P-0103 waits, R2,
 * on line KT (a bank test); P-0104 waits, R150, paid 20 days ago, no bank record, and the saved statements have no R150 line near it.
 * KI: R18.65 interest, noted by Claude. KF: R7.50 monthly fee out. Both kinds switched on (they start off). No contribution is open.
 */
function world() {
  docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/boss@test.local`]: adm('boss', { super: true }),
    [`${S}/admins/rec@test.local`]: adm('rec'),
    [`${S}/private/proposals`]: { on: true, kinds: { declinePending: { on: true }, bookBankLine: { on: true } } },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 75, creditLog: [], family: [] },
    [`${S}/members/BP-0002`]: { bp: 'BP-0002', name: 'Also', surname: 'Invented', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog: [], family: [] },
    [`${S}/stats/roster`]: { list: people },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0001', amount: 75, status: 'confirmed', method: 'EFT', paidOn: day(12), items: [], recordedBy: 'rec@test.local', decidedBy: 'Admin two', receivedAt: ago(12), decidedAt: ago(11) },
    [`${S}/payments/P-0102`]: { no: 'P-0102', bp: 'BP-0001', amount: 75, status: 'to-check', method: 'EFT', paidOn: day(12), items: [], recordedBy: 'rec@test.local', receivedAt: ago(10), source: 'statement' },
    [`${S}/payments/P-0103`]: { no: 'P-0103', bp: 'BP-0002', amount: 2, status: 'to-check', method: 'EFT', paidOn: day(9), items: [], recordedBy: 'rec@test.local', receivedAt: ago(9), source: 'statement' },
    [`${S}/payments/P-0104`]: { no: 'P-0104', bp: 'BP-0002', amount: 150, status: 'to-check', method: 'EFT', paidOn: day(20), items: [], recordedBy: 'one@test.local', receivedAt: ago(20) },
    [`${S}/bankLines/${KA}`]: { key: KA, d: day(12), desc: 'BP0001 PAYMENT RECEIVED', in: 75, out: 0, fee: 0, bal: 500 },
    [`${S}/statementLines/${KA}`]: { key: KA, d: day(12), desc: 'BP0001 PAYMENT RECEIVED', amount: 75, payNos: ['P-0101', 'P-0102'], bp: 'BP-0001', how: 'admin' },
    [`${S}/bankLines/${KT}`]: { key: KT, d: day(9), desc: 'BP0002 PAYMENT RECEIVED', in: 2, out: 0, fee: 0, bal: 502 },
    [`${S}/statementLines/${KT}`]: { key: KT, d: day(9), desc: 'BP0002 PAYMENT RECEIVED', amount: 2, payNos: ['P-0103'], bp: 'BP-0002', how: 'admin' },
    [`${S}/bankLines/${KI}`]: { key: KI, d: day(5), desc: 'INTEREST RECEIVED', in: 18.65, out: 0, fee: 0, bal: 520.65 },
    [`${S}/statementLines/${KI}`]: { key: KI, d: day(5), desc: 'INTEREST RECEIVED', amount: 18.65, payNos: [], reasonCode: 'interest', note: 'Interest paid by the bank', robot: true, by: 'Claude for Boss' },
    [`${S}/bankLines/${KF}`]: { key: KF, d: day(4), desc: 'MONTHLY ACCOUNT ADMIN FEE', in: 0, out: 7.5, fee: 0, bal: 513.15 },
    [`${S}/bankLines/${KO}`]: { key: KO, d: day(30), desc: 'PAYMENT RECEIVED', in: 90, out: 0, fee: 0, bal: 200 },
    [`${S}/private/counters`]: { nextPay: 300, nextOther: 0 },
    [`${S}/stats/statements`]: { list: [{ from: day(40), to: day(15) }, { from: day(14), to: day(1) }] },
    // The statements with their lines saved (Bank vs app): only these count for "no money in the bank".
    [`${S}/bankStatements/${day(40)}_${day(15)}`]: { id: `${day(40)}_${day(15)}`, from: day(40), to: day(15), count: 2, keys: [KO, KA] },
    [`${S}/bankStatements/${day(14)}_${day(1)}`]: { id: `${day(14)}_${day(1)}`, from: day(14), to: day(1), count: 3, keys: [KT, KI, KF] },
  };
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://files.invalid/x' }; env.waitUntil = null;
}
async function twoAdmins(no, what, a = 'one', b = 'two') {
  await adminProposalDecide(as(a, { step: 'accept', no }));
  for (const w of what) await adminProposalOpen(as(b, { no, what: w }));
  return adminProposalDecide(as(b, { step: 'confirm', no }));
}

/* ---------------- the rules (pure) ---------------- */

test('both kinds are registered: off until switched on, two admins, put back possible; the asked-for name "rejectWaiting" is never allowed', () => {
  const d = P.kindOf('declinePending'), b = P.kindOf('bookBankLine');
  assert.deepStrictEqual([d.changes, d.approvers, d.defaultOff, d.putBack, d.noDayCap], ['records', 2, true, true, true]);
  assert.deepStrictEqual([b.changes, b.approvers, b.defaultOff, b.putBack], ['money', 2, true, true]);
  // 2.91.7: no new ones; kept for reading, deciding and putting back until 24 Jan 2027.
  assert.deepStrictEqual([d.stopNew, b.stopNew, P.mayPropose('declinePending'), P.mayPropose('bookBankLine')], ['2027-01-24', '2027-01-24', false, false]);
  assert.match(P.neverKind('rejectWaiting'), /reject, waiting/);
  assert.strictEqual(P.switchedOn({ on: true }, 'declinePending'), false);
  assert.strictEqual(P.switchedOn({ on: true }, 'bookBankLine'), false);
  assert.match(H.cleanDecline({ payNo: 'P-0102', code: 'nope', reason: 'same bank line' }).error, /code must be/);
  assert.match(H.cleanDecline({ payNo: 'P-0102', code: 'bank', lineKey: KA, reason: 'no money' }).error, /send no lineKey/);
  assert.match(H.cleanDecline({ payNo: 'P-0102', code: 'copy', reason: 'same bank line' }).error, /copyOf/);
  assert.match(H.cleanDecline({ payNo: 'P-0102', code: 'someone', reason: 'bank line names BP-0003' }).error, /lineKey/);
  assert.match(H.cleanBook({ lineKey: KI, reasonCode: 'payout', reason: 'interest' }).error, /reasonCode/);
  assert.strictEqual(robotWhat('adminProposalAdd', { kind: 'declinePending', payNo: 'P-0102', code: 'copy', reason: 'never kept' }), 'declinePending P-0102 copy');
  assert.strictEqual(robotWhat('adminProposalAdd', { kind: 'bookBankLine', lineKey: KI, reasonCode: 'interest' }), `bookBankLine ${KI.slice(0, 7)} interest`);
  assert.strictEqual(robotWhat('adminProposals', { op: 'candidates', what: 'bookings' }), 'candidates bookings');
});

test('the member reads a fixed, translated reason; a bank test has its own sentence', () => {
  assert.ok(PAY_REASONS.some(([k]) => k === 'test'));
  assert.match(payReasonText('test'), /bank test/);
  for (const code of Object.keys(H.DECLINE_CODES)) assert.notStrictEqual(payReasonText(H.DECLINE_CODES[code]), 'Please speak to an admin.');
  assert.ok(!/\b(cover|covered|claim|payout|premium|insurance|fine)\b/i.test(payReasonText('test')));
});

test('"no money in the bank" needs saved statements over every day around it', () => {
  const p = { paidOn: '2026-12-01', receivedAt: new Date('2026-12-02T08:00:00Z') };
  assert.deepStrictEqual(H.bankWindow(p), { from: '2026-11-28', to: '2026-12-09' });
  const st = (from, to, count = 2) => ({ from, to, count, keys: Array.from({ length: count }, (_, i) => `L${String(i).padStart(16, '0')}`) });
  assert.strictEqual(H.covered([st('2026-11-01', '2026-11-30'), st('2026-12-01', '2026-12-31')], H.bankWindow(p)), true);
  assert.strictEqual(H.covered([st('2026-11-01', '2026-11-29'), st('2026-12-01', '2026-12-31')], H.bankWindow(p)), false, 'a gap of one day');
  assert.strictEqual(H.covered([st('2026-11-01', '2026-12-08')], H.bankWindow(p)), false, 'not to the end');
  // The security review of #340: a statement whose lines were never saved (dates only, or count without keys) proves nothing.
  assert.strictEqual(H.covered([{ from: '2026-11-01', to: '2026-12-31' }], H.bankWindow(p)), false, 'dates only');
  assert.strictEqual(H.covered([st('2026-11-01', '2026-12-31', 0)], H.bankWindow(p)), false, 'no lines');
  assert.strictEqual(H.covered([{ from: '2026-11-01', to: '2026-12-31', count: 5, keys: [] }], H.bankWindow(p)), false, 'keys not saved');
  assert.deepStrictEqual(H.statementsFor([st('2026-11-01', '2026-11-30'), st('2026-12-01', '2026-12-31', 3), st('2027-01-01', '2027-01-31')], H.bankWindow(p)),
    [{ from: '2026-11-01', to: '2026-11-30', count: 2 }, { from: '2026-12-01', to: '2026-12-31', count: 3 }]);
});

test('refused: a top-up, help to a family, a young slip, R5 or more as a test, decided before, the hold rule', () => {
  const base = { no: 'P-0200', bp: 'BP-0002', amount: 2, status: 'to-check', paidOn: day(9), receivedAt: ago(9) };
  const f = (p, more = {}) => ({ p, member: { bp: 'BP-0002', status: 'active', calls: {} }, ties: [{ key: KT, nos: [p.no], amount: p.amount }], loose: [], line: { key: KT, d: day(9), in: p.amount, out: 0, desc: 'BP0002' }, lineTie: { payNos: [p.no] }, people, otherPays: [{ no: 'P-0300', bp: 'BP-0003', amount: 75, status: 'confirmed' }], ...more });
  const pr = (code, more = {}) => ({ no: 'Q-0009', kind: 'declinePending', target: { payNo: 'P-0200', bp: 'BP-0002' }, change: { code, lineKey: KT, ...more } });
  assert.strictEqual(H.declinePlan(pr('test'), f(base)).state, 'ok');
  assert.match(H.declinePlan(pr('test'), f({ ...base, topUpOf: 'P-0100' })).why, /top-up/);
  assert.match(H.declinePlan(pr('test'), f({ ...base, plan: { helps: { 'C-0001': 2 } } })).why, /help to a family/);
  assert.match(H.declinePlan(pr('test'), f({ ...base, amount: 5 }, { line: { key: KT, in: 5, out: 0 } })).why, /less than R5/);
  assert.match(H.declinePlan(pr('test'), f({ ...base, reopened: { by: 'x' } })).why, /decided before/);
  const slip = { ...base, amount: 75, file: 'payments/P-0200.jpg', receivedAt: ago(1) };
  assert.match(H.declinePlan(pr('someone'), f(slip, { line: { key: KT, in: 75, out: 0, desc: 'BP0003 PAYMENT' } })).why, /less than 3 days old/);
  assert.strictEqual(H.declinePlan(pr('someone'), f({ ...slip, receivedAt: ago(4) }, { line: { key: KT, in: 75, out: 0, desc: 'BP0003 PAYMENT' } })).state, 'ok');
  assert.match(H.declinePlan(pr('someone'), f({ ...slip, receivedAt: ago(4) }, { line: { key: KT, in: 75, out: 0, desc: 'BP0002 PAYMENT' } })).why, /names BP-0002 itself/);
  // The hold rule and a mourning family (banktools.goneBlock) are checked last, on the member as they are.
  assert.match(H.declinePlan(pr('test'), f(base, { member: null })).why, /member was not found/);
});

test('bookBankLine refuses a line that names a member, is tied, booked with book-out, or may be other money or a payment', () => {
  const pr = { no: 'Q-0010', kind: 'bookBankLine', target: { lineKey: KI }, change: { lineKey: KI, reasonCode: 'interest', amount: 18.65 } };
  const line = { key: KI, d: day(5), desc: 'INTEREST RECEIVED', in: 18.65, out: 0, fee: 0 };
  assert.deepStrictEqual(H.bookPlan(pr, { line, people }).diff, 18.65);
  assert.match(H.bookPlan(pr, { line: { ...line, desc: 'INTEREST BP0001' }, people }).why, /not the bank's own interest wording/);
  assert.match(H.bookPlan(pr, { line: { ...line, desc: 'PAYMENT RECEIVED' }, people }).why, /not the bank's own interest wording/);
  assert.match(H.bookPlan(pr, { line, lineTie: { payNos: ['P-0101'] }, people }).why, /tied to a payment/);
  assert.match(H.bookPlan(pr, { line, lineTie: { payNos: [], note: 'by a person' }, people }).why, /a person noted/);
  assert.match(H.bookPlan(pr, { line, others: [{ no: 'M-0003', dir: 'in', amount: 18.65, day: day(6), status: 'confirmed' }], people }).why, /M-0003/);
  assert.match(H.bookPlan(pr, { line, payments: [{ no: 'P-0199', amount: 18.65, status: 'to-check', paidOn: day(4) }], people }).why, /P-0199/);
  const out = { ...pr, change: { lineKey: KF, reasonCode: 'bank-charges', amount: 7.5 } };
  const fee = { key: KF, d: day(4), desc: 'MONTHLY ACCOUNT ADMIN FEE', in: 0, out: 7.5, fee: 0 };
  assert.deepStrictEqual([H.bookPlan(out, { line: fee, people }).diff, H.bookPlan(out, { line: fee, people }).dir], [-7.5, 'out']);
  assert.match(H.bookPlan(out, { line: fee, outLine: { booked: { out: 'B-0001' } }, people }).why, /book-out/);
  assert.match(H.bookPlan(out, { line: fee, payout: { no: 'C-0002' }, people }).why, /sent to a family/);
});

test('the card text: no bank line, the statement to open', () => {
  assert.match(cantConfirmText('', false, false, false, true), /opens the bank statement on their own phone/);
  assert.match(cantConfirmText('', true, false, true, false), /opens the slip and the bank line/);
});

test('2.91.7: Claude can no longer propose either kind, read their hints or have them switched on; the switches saved for them are not used', async () => {
  world();
  const add = (data) => err(adminProposalAdd(robot(data)));
  assert.match(await add({ kind: 'declinePending', payNo: 'P-0103', code: 'test', lineKey: KT, reason: `bank line ${day(9)} R2 is a test` }), /Claude no longer proposes this \(Turn down a payment waiting for its check\)/);
  assert.match(await add({ kind: 'bookBankLine', lineKey: KI, reasonCode: 'interest', reason: `bank line ${day(5)} R18.65 interest` }), /Claude no longer proposes this/);
  for (const what of ['declines', 'bookings']) assert.match(await err(adminProposals(robot({ op: 'candidates', what }))), /Claude no longer proposes these/);
  assert.match(await err(adminProposalSwitch(as('boss', { on: true, kind: 'declinePending', reason: 'try' }))), /Claude no longer proposes this/);
  const list = await adminProposals(as('one', {}));
  assert.ok(!list.kinds.some((k) => ['declinePending', 'bookBankLine'].includes(k.kind)), 'not on the switch list');
  assert.deepStrictEqual(Object.keys(list.sw.kinds), [], 'the saved switches of the two kinds are not shown');
  assert.deepStrictEqual(Object.keys((await adminProposals(robot({}))).sw.kinds), []);
  assert.deepStrictEqual(docs[`${S}/private/proposals`].kinds, { declinePending: { on: true }, bookBankLine: { on: true } }, 'the saved switches are not changed');
  assert.ok(!of('proposals').length);
});

test('2.91.7, the review of #360: an old one is never frozen by its own switch (declinePending saved off, bookBankLine never saved); the main switch still freezes it', async () => {
  world();
  docs[`${S}/private/proposals`] = { on: true, kinds: { declinePending: { on: false } } };
  const t = await madeBefore('demo', { kind: 'declinePending', payNo: 'P-0103', code: 'test', lineKey: KT, reason: `bank line ${day(9)} R2 is a test` });
  const b = await madeBefore('demo', { kind: 'bookBankLine', lineKey: KI, reasonCode: 'interest', reason: `bank line ${day(5)} R18.65 interest` });
  // To do's line counts both for an admin who may accept them.
  const waiting = async (who) => (await adminProposals(as(who, { op: 'waiting' }))).list;
  assert.strictEqual((await waiting('one')).filter((x) => x.mayAccept === 'yes').length, 2, 'counted in To do');
  // Accepted and confirmed although their own switches are off or were never saved.
  for (const no of [t.no, b.no]) await twoAdmins(no, ['line']);
  assert.deepStrictEqual([prop(t.no).status, prop(b.no).status, pay('P-0103').status, docs[`${S}/others/M-0001`].status], ['confirmed', 'confirmed', 'rejected', 'confirmed']);
  assert.deepStrictEqual(docs[`${S}/private/proposals`].kinds, { declinePending: { on: false } }, 'the saved switches are not changed');
  assert.strictEqual(P.decideOn(docs[`${S}/private/proposals`], 'declinePending'), true);
  assert.strictEqual(P.switchedOn(docs[`${S}/private/proposals`], 'declinePending'), false, 'its own switch alone would have frozen it');
  // The main switch off still freezes an old one (accept and confirm), and To do leaves it out.
  world();
  const c = await madeBefore('demo', { kind: 'declinePending', payNo: 'P-0103', code: 'test', lineKey: KT, reason: `bank line ${day(9)} R2 is a test` });
  await adminProposalDecide(as('one', { step: 'accept', no: c.no }));
  await adminProposalOpen(as('two', { no: c.no, what: 'line' }));
  await adminProposalSwitch(as('boss', { on: false, reason: 'checking the books' }));
  assert.match(await err(adminProposalDecide(as('two', { step: 'confirm', no: c.no }))), /Claude's proposals are switched off/);
  assert.strictEqual((await waiting('two')).length, 0, 'frozen: left out of To do');
  assert.strictEqual(pay('P-0103').status, 'to-check');
});

/* ---------------- the whole way, on the small store (one made before 2.91.7, oldprops.mjs) ---------------- */

test('a copy on the same bank line: Claude proposes, A accepts, B opens the line and confirms; the member reads "counted twice"; put back', async () => {
  world();
  assert.match(await err(adminProposalAdd(robot({ kind: 'rejectWaiting', payNo: 'P-0102' }))), /may never propose/);
  const r = await madeBefore('demo', { kind: 'declinePending', payNo: 'P-0102', code: 'copy', copyOf: 'P-0101', lineKey: KA, reason: `same bank line ${day(12)} R75 as P-0101` });
  assert.match(r.words, /P-0102 BP-0001: R75 waiting, turned down: a copy of P-0101/);
  const q = prop(r.no);
  assert.deepStrictEqual([q.change.memberWhy, q.needLine, q.needStatement, q.recorders, q.slots], ['double', true, false, ['rec@test.local'], ['P-0102', `line:${KA}`]]);
  await adminProposalDecide(as('one', { step: 'accept', no: r.no }));
  assert.match(await err(adminProposalDecide(as('two', { step: 'confirm', no: r.no }))), /Open the bank line/);
  await adminProposalOpen(as('rec', { no: r.no, what: 'line' }));
  assert.match(await err(adminProposalDecide(as('rec', { step: 'confirm', no: r.no }))), /You recorded or added/);
  await adminProposalOpen(as('two', { no: r.no, what: 'line' }));
  const done = await adminProposalDecide(as('two', { step: 'confirm', no: r.no }));
  assert.strictEqual(done.results[0].status, 'confirmed');
  const p = pay('P-0102');
  assert.deepStrictEqual([p.status, p.memberWhy, p.declined.prop, p.declined.code], ['rejected', 'double', r.no, 'copy']);
  assert.strictEqual(docs[`${S}/private/proposalDays`].confirmed || 0, 0, 'records only: no rand counted');
  assert.ok(of('log').some((l) => l.action === 'Payment rejected' && /P-0102 BP-0001 R75: a copy of P-0101/.test(l.details)));
  const w = weekNumbers({ payments: of('payments'), proposals: of('proposals'), now: Date.now() });
  assert.strictEqual(w.bankTools.declines, 1);
  assert.match(weekText(w), /1 waiting payment turned down/);
  // Put back within 30 days: it waits for a check again.
  const pb = await adminProposalPutBack(as('one', { no: r.no, reason: 'the second R75 was real' }));
  await adminProposalOpen(as('two', { no: pb.no, what: 'line' }));
  await adminProposalDecide(as('two', { step: 'confirm', no: pb.no }));
  assert.deepStrictEqual([pay('P-0102').status, pay('P-0102').memberWhy, pay('P-0102').declined.back], ['to-check', '', pb.no]);
});

test('a bank test under R5 and "no money in the bank": B opens the statement of those days', async () => {
  world();
  const t = await madeBefore('demo', { kind: 'declinePending', payNo: 'P-0103', code: 'test', lineKey: KT, reason: `bank line ${day(9)} R2 is a test` });
  await twoAdmins(t.no, ['line']);
  assert.deepStrictEqual([pay('P-0103').status, pay('P-0103').memberWhy], ['rejected', 'test']);
  // A line of R150 near it stops "no money in the bank".
  docs[`${S}/bankLines/L00000000000000f6`] = { key: 'L00000000000000f6', d: day(19), desc: 'PAYMENT RECEIVED', in: 150, out: 0, fee: 0, bal: 650 };
  assert.match(await err(madeBefore('demo', { kind: 'declinePending', payNo: 'P-0104', code: 'bank', reason: `no bank line of R150 from ${day(23)} to ${day(13)}` })), /may be this money/);
  delete docs[`${S}/bankLines/L00000000000000f6`];
  const b = await madeBefore('demo', { kind: 'declinePending', payNo: 'P-0104', code: 'bank', reason: `no bank line of R150 from ${day(23)} to ${day(13)}` });
  assert.deepStrictEqual([prop(b.no).needLine, prop(b.no).needStatement], [false, true]);
  await adminProposalDecide(as('one', { step: 'accept', no: b.no }));
  assert.match(await err(adminProposalOpen(as('two', { no: b.no, what: 'line' }))), /no bank line/);
  assert.match(await err(adminProposalDecide(as('two', { step: 'confirm', no: b.no }))), /Open the bank statement/);
  const st = await adminProposalOpen(as('two', { no: b.no, what: 'statement' }));
  assert.deepStrictEqual([st.statement.from, st.statement.to, st.statement.lines.some((l) => l.in === 150)], [day(23), day(13), false]);
  await adminProposalDecide(as('two', { step: 'confirm', no: b.no }));
  assert.deepStrictEqual([pay('P-0104').status, pay('P-0104').memberWhy], ['rejected', 'bank']);
});

test('bank interest: booked as other money in for exactly the line, the line tied to it; counts in the caps; put back the other way', async () => {
  world();
  const r = await madeBefore('demo', { kind: 'bookBankLine', lineKey: KI, reasonCode: 'interest', reason: `bank line ${day(5)} R18.65 interest` });
  assert.match(r.words, /bank line L000000 \(.*\): R18.65 in booked as bank interest/);
  assert.deepStrictEqual([prop(r.no).change.diff, prop(r.no).needLine, prop(r.no).slots], [18.65, true, [`line:${KI}`]]);
  assert.match(await err(madeBefore('demo', { kind: 'bookBankLine', lineKey: KI, reasonCode: 'interest', reason: 'interest' })), /already has a proposal waiting/);
  await twoAdmins(r.no, ['line']);
  const o = docs[`${S}/others/M-0001`];
  assert.deepStrictEqual([o.dir, o.amount, o.day, o.status, o.line, o.prop, o.decidedBy], ['in', 18.65, day(5), 'confirmed', KI, r.no, 'Admin two']);
  const e = docs[`${S}/ledger/${ledger.otherEntryId('M-0001')}`];
  assert.deepStrictEqual([e.kind, e.dir, e.amount, e.line], ['other', 'in', 18.65, KI]);
  const sl = docs[`${S}/statementLines/${KI}`];
  assert.deepStrictEqual([sl.how, sl.other, sl.prop, sl.robot, sl.was.reasonCode], ['booked', 'M-0001', r.no, undefined, 'interest']);
  assert.strictEqual(docs[`${S}/private/proposalDays`].confirmed, 18.65, 'counted in the R2,000 a day');
  const chk = ledger.ledgerCheck(of('ledger'), [], [], { others: of('others') });
  assert.ok(!(chk.extra || []).length && !(chk.missing || []).some((x) => /M-0001/.test(JSON.stringify(x))), JSON.stringify(chk));
  // Put back: the same money out, and Claude's note on the line as it was.
  const pb = await adminProposalPutBack(as('one', { no: r.no, reason: 'it was not interest' }));
  await adminProposalOpen(as('two', { no: pb.no, what: 'line' }));
  await adminProposalDecide(as('two', { step: 'confirm', no: pb.no }));
  const back = docs[`${S}/others/M-0002`];
  assert.deepStrictEqual([back.dir, back.amount, back.reverses, back.line, docs[`${S}/others/M-0001`].reversedBy], ['out', 18.65, 'M-0001', KI, 'M-0002']);
  assert.deepStrictEqual([docs[`${S}/statementLines/${KI}`].robot, docs[`${S}/statementLines/${KI}`].how], [true, undefined]);
  assert.strictEqual(docs[`${S}/ledger/${ledger.otherEntryId('M-0002')}`].reverses, ledger.otherEntryId('M-0001'));
  // The security review of #340 (8): the put-back is dated the day it is made, not the booked day.
  assert.deepStrictEqual([back.day, docs[`${S}/others/M-0001`].day], [saDay(Date.now()), day(5)]);
});

test('a monthly fee: booked as other money out (with its fee) when book-out has not booked it', async () => {
  world();
  docs[`${S}/bankOut/${KF}`] = { key: KF, booked: { out: 'bank-x' } };
  assert.match(await err(madeBefore('demo', { kind: 'bookBankLine', lineKey: KF, reasonCode: 'bank-charges', reason: `bank line ${day(4)} R7.50 fee` })), /book-out/);
  delete docs[`${S}/bankOut/${KF}`];
  const r = await madeBefore('demo', { kind: 'bookBankLine', lineKey: KF, reasonCode: 'bank-charges', reason: `bank line ${day(4)} R7.50 fee` });
  await twoAdmins(r.no, ['line']);
  const o = docs[`${S}/others/M-0001`];
  assert.deepStrictEqual([o.dir, o.amount, o.reason, o.line], ['out', 7.5, 'Bank charges or fees', KF]);
  assert.strictEqual(prop(r.no).status, 'confirmed');
});

/* ---------------- the security review of #340 ---------------- */

test('review 1: statements whose lines were not saved never count; B sees each statement and its lines on the card and in the inbox', async () => {
  world();
  // Dates saved without lines (adminSaveStatement): stats/statements lists them, but no bankStatements record has lines.
  delete docs[`${S}/bankStatements/${day(40)}_${day(15)}`];
  docs[`${S}/bankStatements/${day(14)}_${day(1)}`] = { ...docs[`${S}/bankStatements/${day(14)}_${day(1)}`], count: 0, keys: [] };
  assert.match(await err(madeBefore('demo', { kind: 'declinePending', payNo: 'P-0104', code: 'bank', reason: `no bank line of R150 from ${day(23)} to ${day(13)}` })),
    /do not hold every day/);
  world();
  const b = await madeBefore('demo', { kind: 'declinePending', payNo: 'P-0104', code: 'bank', reason: `no bank line of R150 from ${day(23)} to ${day(13)}` });
  assert.deepStrictEqual(prop(b.no).evidence.statements, [{ from: day(40), to: day(15), count: 2 }, { from: day(14), to: day(1), count: 3 }]);
  await adminProposalDecide(as('one', { step: 'accept', no: b.no }));
  const st = await adminProposalOpen(as('two', { no: b.no, what: 'statement' }));
  assert.deepStrictEqual(st.statement.saved, [{ from: day(40), to: day(15), count: 2 }, { from: day(14), to: day(1), count: 3 }]);
  const ev = await adminApprovalOpen(as('two', { key: `prop:${b.no}` }));
  assert.ok(ev.facts.some(([k, v]) => k === 'Saved statements' && v === `${day(40)} to ${day(15)} (2 lines); ${day(14)} to ${day(1)} (3 lines)`), JSON.stringify(ev.facts));
  // A statement's lines taken off after A accepted: the statement is not opened, and B cannot confirm.
  delete docs[`${S}/bankStatements/${day(40)}_${day(15)}`];
  assert.match(await err(adminProposalOpen(as('two', { no: b.no, what: 'statement' }))), /do not hold every day/);
  assert.match(await err(adminProposalDecide(as('two', { step: 'confirm', no: b.no }))), /do not hold every day|Open the bank statement/);
  assert.strictEqual(pay('P-0104').status, 'to-check');
});

test('review 2: a copy is the same amount only', () => {
  const p = { no: 'P-0200', bp: 'BP-0001', amount: 75, status: 'to-check', paidOn: day(12), receivedAt: ago(10) };
  const copy = { no: 'P-0101', bp: 'BP-0001', amount: 150, status: 'confirmed' };
  const f = { p, member: { bp: 'BP-0001', status: 'active', calls: {} }, ties: [{ key: KA, nos: ['P-0101', p.no], amount: 75 }], loose: [], line: { key: KA, d: day(12), in: 75, out: 0, desc: 'BP0001' },
    lineTie: { payNos: ['P-0101', p.no] }, copy, copyTies: { ties: [{ key: KA }], loose: [] }, people };
  const pr = { no: 'Q-0011', kind: 'declinePending', target: { payNo: p.no, bp: p.bp }, change: { code: 'copy', copyOf: 'P-0101', lineKey: KA } };
  assert.match(H.declinePlan(pr, { ...f, line: { ...f.line, in: 75 } }).why, /P-0101 is R150, not R75: not the same money/);
  assert.strictEqual(H.declinePlan(pr, { ...f, copy: { ...copy, amount: 75 } }).state, 'ok');
});

test('review 3: "someone": the payer memory linking both members, or no payment of that amount for the named member, is refused; both members are on it', async () => {
  const p = { no: 'P-0200', bp: 'BP-0002', amount: 150, status: 'to-check', paidOn: day(20), receivedAt: ago(20) };
  const line = { key: KT, d: day(20), in: 150, out: 0, desc: 'BP0003 THIRD PERSON' };
  const f = { p, member: { bp: 'BP-0002', status: 'active', calls: {} }, ties: [{ key: KT, nos: [p.no], amount: 150 }], loose: [], line, lineTie: { payNos: [p.no] }, people,
    otherPays: [{ no: 'P-0300', bp: 'BP-0003', amount: 150, status: 'confirmed' }] };
  const pr = { no: 'Q-0012', kind: 'declinePending', target: { payNo: p.no, bp: p.bp }, change: { code: 'someone', lineKey: KT } };
  assert.strictEqual(H.declinePlan(pr, f).state, 'ok');
  assert.match(H.declinePlan(pr, { ...f, otherPays: [{ no: 'P-0300', bp: 'BP-0003', amount: 75, status: 'confirmed' }] }).why, /BP-0003 has no payment of R150/);
  assert.match(H.declinePlan(pr, { ...f, otherPays: [{ no: 'P-0300', bp: 'BP-0003', amount: 150, status: 'rejected' }] }).why, /no payment of R150/);
  const memory = new Map([[payerText(line.desc), [{ bp: 'BP-0003', n: 4 }, { bp: 'BP-0002', n: 2 }]]]);
  assert.match(H.declinePlan(pr, { ...f, memory }).why, /linked to BP-0002 too/);
  // On the small store: the proposal names both members (an admin who is either one never confirms it).
  world();
  const KS = 'L00000000000000f7';
  docs[`${S}/bankLines/${KS}`] = { key: KS, d: day(20), desc: 'BP0003 THIRD PERSON', in: 150, out: 0, fee: 0, bal: 650 };
  docs[`${S}/statementLines/${KS}`] = { key: KS, d: day(20), desc: 'BP0003 THIRD PERSON', amount: 150, payNos: ['P-0104'], bp: 'BP-0002', how: 'admin' };
  const add = () => madeBefore('demo', { kind: 'declinePending', payNo: 'P-0104', code: 'someone', lineKey: KS, reason: `bank line ${day(20)} R150 names BP-0003` });
  assert.match(await err(add()), /BP-0003 has no payment of R150/);
  docs[`${S}/payments/P-0105`] = { no: 'P-0105', bp: 'BP-0003', amount: 150, status: 'confirmed', method: 'EFT', paidOn: day(20), items: [], recordedBy: 'rec@test.local', receivedAt: ago(20) };
  const r = await add();
  assert.deepStrictEqual([prop(r.no).target.bp, prop(r.no).target.bps], ['BP-0002', ['BP-0003']]);
});

test('review 4: "no money in the bank" is out of date when the paid date or the arrival changed; the snapshot holds both', async () => {
  const p = { no: 'P-0104', paidOn: day(20), receivedAt: ago(20), amount: 150, status: 'to-check' };
  const snap = P.paySnapshot(p);
  assert.deepStrictEqual([snap.paidOn, snap.receivedAt], [day(20), ago(20).getTime()]);
  assert.match(P.snapshotDiff(snap, { ...p, paidOn: day(25) }), /paid date or arrival changed/);
  assert.match(P.snapshotDiff(snap, { ...p, receivedAt: ago(3) }), /paid date or arrival changed/);
  const { paidOn, receivedAt, ...old } = snap;
  assert.strictEqual(P.snapshotDiff(old, { ...p, paidOn: day(25) }), '', 'a snapshot from before 2.88.0 does not compare them');
  const pr = { no: 'Q-0013', kind: 'declinePending', target: { payNo: p.no, bp: 'BP-0002' }, change: { code: 'bank', window: H.bankWindow(p) } };
  const plan = H.declinePlan(pr, { p: { ...p, paidOn: day(25) }, member: { bp: 'BP-0002', status: 'active', calls: {} }, people });
  assert.deepStrictEqual([plan.state, /dates changed/.test(plan.why)], ['stale', true]);
  world();
  const b = await madeBefore('demo', { kind: 'declinePending', payNo: 'P-0104', code: 'bank', reason: `no bank line of R150 from ${day(23)} to ${day(13)}` });
  await adminProposalDecide(as('one', { step: 'accept', no: b.no }));
  await adminProposalOpen(as('two', { no: b.no, what: 'statement' }));
  docs[`${S}/payments/P-0104`] = { ...pay('P-0104'), paidOn: day(30) };
  assert.match(await err(adminProposalDecide(as('two', { step: 'confirm', no: b.no }))), /changed/);
  assert.strictEqual(pay('P-0104').status, 'to-check');
});

test('review 5: a payment turned down and put back counts as decided before', () => {
  const p = { no: 'P-0200', bp: 'BP-0002', amount: 2, status: 'to-check', paidOn: day(9), receivedAt: ago(9), declined: { prop: 'Q-0001', back: 'Q-0002' } };
  assert.strictEqual(everDecided(p), true);
  assert.strictEqual(everDecided({ ...p, declined: undefined }), false);
  const pr = { no: 'Q-0014', kind: 'declinePending', target: { payNo: p.no, bp: p.bp }, change: { code: 'test', lineKey: KT } };
  assert.match(H.declinePlan(pr, { p, member: { bp: 'BP-0002', status: 'active', calls: {} }, ties: [{ key: KT, nos: [p.no], amount: 2 }], loose: [], line: { key: KT, d: day(9), in: 2, out: 0 }, lineTie: { payNos: [p.no] }, people }).why, /decided before/);
});

test('review 6: the bank\'s own wording only, interest up to R100, and money given back to members who left', async () => {
  const pr = (code, key, amount) => ({ no: 'Q-0015', kind: 'bookBankLine', target: { lineKey: key }, change: { lineKey: key, reasonCode: code, amount } });
  const inl = (desc, amount = 18.65) => ({ key: KI, d: day(5), desc, in: amount, out: 0, fee: 0 });
  for (const d of ['INTEREST', 'Interest Received', 'CREDIT INTEREST', 'interest earned']) assert.strictEqual(H.bookPlan(pr('interest', KI, 18.65), { line: inl(d), people }).state, 'ok', d);
  for (const d of ['INTEREST ON LOAN FROM UNCLE', 'PAYSHAP INTEREST', 'Interest 0821234567', 'MONTHLY FEE']) assert.match(H.bookPlan(pr('interest', KI, 18.65), { line: inl(d), people }).why, /bank's own interest wording/, d);
  assert.match(H.bookPlan(pr('interest', KI, 150), { line: inl('INTEREST RECEIVED', 150), people }).why, /interest over R100 is checked by a person/);
  assert.strictEqual(H.bookPlan(pr('interest', KI, 100), { line: inl('INTEREST RECEIVED', 100), people }).state, 'ok');
  const fee = (desc) => ({ key: KF, d: day(4), desc, in: 0, out: 7.5, fee: 0 });
  for (const d of ['MONTHLY ACCOUNT ADMIN FEE', 'SMS Notification Fee', 'Cash Deposit Fee', 'Service Charges']) assert.strictEqual(H.bookPlan(pr('bank-charges', KF, 7.5), { line: fee(d), people }).state, 'ok', d);
  for (const d of ['PAYMENT TO 0821234567 FEE', 'Transfer fees: Invented Person', 'GROCERIES']) assert.match(H.bookPlan(pr('bank-charges', KF, 7.5), { line: fee(d), people }).why, /bank's own fee or charge wording/, d);
  assert.match(H.bookPlan(pr('bank-charges', KF, 7.5), { line: fee('MONTHLY ACCOUNT ADMIN FEE'), people, refunds: [], others: [{ no: 'refund-x', status: 'confirmed', dir: 'out', amount: 7.5, day: day(3), refund: 'BP-0009' }] }).why, /refund-x .* may be this money/);
  // On the small store a refund near the fee stops it.
  world();
  docs[`${S}/ledger/refund-x`] = { id: 'refund-x', kind: 'refund', dir: 'out', amount: 7.5, day: day(3), bp: 'BP-0009' };
  assert.match(await err(madeBefore('demo', { kind: 'bookBankLine', lineKey: KF, reasonCode: 'bank-charges', reason: `bank line ${day(4)} R7.50 fee` })), /refund-x .* may be this money/);
});

test('review 7: other money recorded while B confirms is read again inside the save', async () => {
  world();
  const r = await madeBefore('demo', { kind: 'bookBankLine', lineKey: KI, reasonCode: 'interest', reason: `bank line ${day(5)} R18.65 interest` });
  await adminProposalDecide(as('one', { step: 'accept', no: r.no }));
  await adminProposalOpen(as('two', { no: r.no, what: 'line' }));
  // Another admin records the same money by hand between B's facts and the save (as soon as the save reads the counter).
  const run = env.db.runTransaction;
  let made = false;
  env.db.runTransaction = (fn) => run((tx) => fn({ ...tx, get: async (x) => {
    if (!made && x.path === `${S}/private/counters`) {
      made = true;
      docs[`${S}/others/M-0001`] = { no: 'M-0001', dir: 'in', amount: 18.65, day: day(5), reason: 'Interest paid by the bank', status: 'confirmed' };
      docs[`${S}/private/counters`] = { ...docs[`${S}/private/counters`], nextOther: 1 };
    }
    return tx.get(x);
  } }));
  assert.match(await err(adminProposalDecide(as('two', { step: 'confirm', no: r.no }))), /M-0001 .* may be this money/);
  env.db.runTransaction = run;
  assert.ok(made, 'the save read the counter');
  assert.deepStrictEqual([docs[`${S}/others/M-0002`], docs[`${S}/statementLines/${KI}`].how], [undefined, undefined]);
});

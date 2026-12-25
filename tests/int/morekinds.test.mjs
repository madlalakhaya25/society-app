// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.1, "More by-hand fixes as Claude's proposals", end to end through the real server: Claude (the robot key) proposes undoing a R75
// whose money is inside a R300 on the same bank line (undoInsideCopy), taking a payment off its second bank line (untieSecondLine), and
// setting a paid date to its bank line's (setPaidDate). Each kind is off until a super admin switches it on; Claude never accepts or
// confirms; a different full admin opens the evidence and confirms; each is put back. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('morekinds');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, rec: `r-${tag}@test.local` };
const SU = client(), A = client(), B = client(), REC = client(), R = client();
const S = `societies/${SID}`;
const KA = 'L2a1b2c3d4e5f6a7b', KB1 = 'L2b1c3d4e5f6a7b8c', KB2 = 'L2b2c3d4e5f6a7b8c', KD = 'L2d1e2f3a4b5c6d7e';
const applied = (amount) => ({ paid: [], credit: amount, roundup: 0, short: {}, parts: { reg: 0, contrib: 0, ahead: amount, extra: 0 } });
const confirmed = (no, bp, amount, paidOn) => ({ no, bp, amount, status: 'confirmed', method: 'EFT', items: [], paidOn, recordedBy: E.rec, decidedBy: 'Admin B',
  applied: applied(amount), receivedAt: new Date(`${paidOn}T10:00:00Z`), decidedAt: new Date(`${paidOn}T12:00:00Z`) });
const entry = (no, bp, amount, day) => ({ id: `pay-${no}`, dir: 'in', kind: 'payment', amount, day, bp, ref: no });

test.before(async () => {
  await seed({
    [S]: { name: 'More Kinds Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/admins/${E.rec}`]: { email: E.rec, name: 'Admin Rec', role: 'full' },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0001', n: 'Made', s: 'Up' }, { bp: 'BP-0002', n: 'Also', s: 'Invented' }, { bp: 'BP-0003', n: 'Third', s: 'Person' }] },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', regFee: { status: 'paid' }, calls: {}, credit: 375 },
    [`${S}/members/BP-0002`]: { bp: 'BP-0002', name: 'Also', surname: 'Invented', status: 'active', regFee: { status: 'paid' }, calls: {}, credit: 100 },
    [`${S}/members/BP-0003`]: { bp: 'BP-0003', name: 'Third', surname: 'Person', status: 'active', regFee: { status: 'paid' }, calls: {}, credit: 75 },
    // BP-0001: R75 and R300 on one R300 bank line (the R75 is inside the R300).
    [`${S}/payments/P-0501`]: confirmed('P-0501', 'BP-0001', 75, '2026-12-03'),
    [`${S}/payments/P-0502`]: confirmed('P-0502', 'BP-0001', 300, '2026-12-03'),
    [`${S}/ledger/pay-P-0501`]: entry('P-0501', 'BP-0001', 75, '2026-12-03'),
    [`${S}/ledger/pay-P-0502`]: entry('P-0502', 'BP-0001', 300, '2026-12-03'),
    [`${S}/bankLines/${KA}`]: { key: KA, d: '2026-12-03', desc: 'BP0001 PAYMENT RECEIVED', in: 300, out: 0, fee: 0, bal: 1300 },
    [`${S}/statementLines/${KA}`]: { key: KA, d: '2026-12-03', desc: 'BP0001 PAYMENT RECEIVED', amount: 300, payNos: ['P-0502', 'P-0501'], bp: 'BP-0001', how: 'admin' },
    // BP-0002: R100 on its own R100 line and on a R50 line.
    [`${S}/payments/P-0601`]: confirmed('P-0601', 'BP-0002', 100, '2026-12-05'),
    [`${S}/ledger/pay-P-0601`]: entry('P-0601', 'BP-0002', 100, '2026-12-05'),
    [`${S}/bankLines/${KB1}`]: { key: KB1, d: '2026-12-05', desc: 'BP0002 PAYMENT RECEIVED', in: 100, out: 0, fee: 0, bal: 1400 },
    [`${S}/statementLines/${KB1}`]: { key: KB1, d: '2026-12-05', desc: 'BP0002 PAYMENT RECEIVED', amount: 100, payNos: ['P-0601'], bp: 'BP-0002', how: 'admin' },
    [`${S}/bankLines/${KB2}`]: { key: KB2, d: '2026-12-07', desc: 'PAYMENT RECEIVED', in: 50, out: 0, fee: 0, bal: 1450 },
    [`${S}/statementLines/${KB2}`]: { key: KB2, d: '2026-12-07', desc: 'PAYMENT RECEIVED', amount: 50, payNos: ['P-0601'], bp: 'BP-0002', how: 'app' },
    // BP-0003: paid date 12 Nov, its bank line 10 Nov.
    [`${S}/payments/P-0701`]: confirmed('P-0701', 'BP-0003', 75, '2026-11-12'),
    [`${S}/ledger/pay-P-0701`]: entry('P-0701', 'BP-0003', 75, '2026-11-12'),
    [`${S}/bankLines/${KD}`]: { key: KD, d: '2026-11-10', desc: 'BP0003 PAYMENT RECEIVED', in: 75, out: 0, fee: 0, bal: 1000 },
    [`${S}/statementLines/${KD}`]: { key: KD, d: '2026-11-10', desc: 'BP0003 PAYMENT RECEIVED', amount: 75, payNos: ['P-0701'], bp: 'BP-0003', how: 'admin' },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(B, E.b); await signIn(REC, E.rec);
  R.asRobot(LOCAL_TEST_KEY);
  await SU.call('adminProposalSwitch', { sid: SID, on: true });
});

test('undoInsideCopy: off until switched on; the R75 inside the R300 is undone as counted twice, with its ledger entry; put back to check', async () => {
  const ask = () => R.call('adminProposalAdd', { sid: SID, kind: 'undoInsideCopy', payNo: 'P-0501', copyOf: 'P-0502', lineKey: KA, reason: 'bank line 2026-12-03 R300 holds P-0502 only' });
  assert.match(await errOf(ask()), /off/i);
  await SU.call('adminProposalSwitch', { sid: SID, on: true, kind: 'undoInsideCopy' });
  const c = await R.call('adminProposals', { sid: SID, op: 'candidates', what: 'insides' });
  assert.deepStrictEqual(c.list.map((x) => [x.payNo, x.copyOf, x.lineKey]), [['P-0501', 'P-0502', KA]]);
  const r = await ask();
  assert.match(await errOf(R.call('adminProposalDecide', { sid: SID, step: 'accept', no: r.no })), /Claude \(the robot\) cannot do this/);
  await A.call('adminProposalDecide', { sid: SID, step: 'accept', no: r.no });
  await REC.call('adminProposalOpen', { sid: SID, no: r.no, what: 'line' });
  assert.match(await errOf(REC.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /You recorded or added/);
  assert.match(await errOf(B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /Open the bank line/);
  await B.call('adminProposalOpen', { sid: SID, no: r.no, what: 'line' });
  const done = await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no });
  assert.strictEqual(done.results[0].status, 'confirmed');
  const [p, m, u] = await Promise.all([readDoc(`${S}/payments/P-0501`), readDoc(`${S}/members/BP-0001`), readDoc(`${S}/ledger/pay-P-0501-undo`)]);
  assert.deepStrictEqual([p.status, p.memberWhy, m.credit, !!u], ['undone', 'double', 300, true]);
  assert.strictEqual((await readDoc(`${S}/payments/P-0502`)).status, 'confirmed');
  const pb = await A.call('adminProposalPutBack', { sid: SID, no: r.no, reason: 'the R75 was real money' });
  await B.call('adminProposalOpen', { sid: SID, no: pb.no, what: 'line' });
  await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: pb.no });
  const back = await readDoc(`${S}/payments/P-0501`);
  assert.deepStrictEqual([back.status, back.round], ['to-check', 2]);
});

test('untieSecondLine: B opens both lines; the R50 line is freed and marked; put back as it was', async () => {
  await SU.call('adminProposalSwitch', { sid: SID, on: true, kind: 'untieSecondLine' });
  assert.match(await errOf(R.call('adminProposalAdd', { sid: SID, kind: 'untieSecondLine', payNo: 'P-0601', fromKey: KB1, lineKey: KB2, reason: 'two lines' })), /only one of R100/);
  const r = await R.call('adminProposalAdd', { sid: SID, kind: 'untieSecondLine', payNo: 'P-0601', fromKey: KB2, lineKey: KB1, reason: 'bank line 2026-12-07 R50 is not the money of P-0601' });
  await A.call('adminProposalDecide', { sid: SID, step: 'accept', no: r.no });
  await B.call('adminProposalOpen', { sid: SID, no: r.no, what: 'line' });
  assert.match(await errOf(B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /both bank lines/);
  await B.call('adminProposalOpen', { sid: SID, no: r.no, what: 'from' });
  await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no });
  const [x, l, p] = await Promise.all([readDoc(`${S}/statementLines/${KB2}`), readDoc(`${S}/bankLines/${KB2}`), readDoc(`${S}/payments/P-0601`)]);
  assert.deepStrictEqual([x, l.noAuto, l.noAutoWith, p.amount], [null, true, ['P-0601'], 100]);
  const pb = await A.call('adminProposalPutBack', { sid: SID, no: r.no, reason: 'both lines were its money' });
  for (const w of ['from', 'line']) await B.call('adminProposalOpen', { sid: SID, no: pb.no, what: w });
  await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: pb.no });
  const again = await readDoc(`${S}/statementLines/${KB2}`);
  assert.deepStrictEqual(again.payNos, ['P-0601']);
});

test('setPaidDate: the bank line\'s date with an R0 correction entry; put back with another', async () => {
  await SU.call('adminProposalSwitch', { sid: SID, on: true, kind: 'setPaidDate' });
  const r = await R.call('adminProposalAdd', { sid: SID, kind: 'setPaidDate', payNo: 'P-0701', date: '2026-11-10', lineKey: KD, reason: 'bank line 2026-11-10 R75, paid date 2026-11-12' });
  await A.call('adminProposalDecide', { sid: SID, step: 'accept', no: r.no });
  await B.call('adminProposalOpen', { sid: SID, no: r.no, what: 'line' });
  await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no });
  assert.strictEqual((await readDoc(`${S}/payments/P-0701`)).paidOn, '2026-11-10');
  const corr = (await listDocs(`${S}/ledger`)).filter((e) => e.kind === 'correction' && e.ref === 'P-0701');
  assert.deepStrictEqual(corr.map((e) => [e.amount, e.fixes, e.now]), [[0, 'pay-P-0701', '2026-11-10']]);
  assert.strictEqual((await readDoc(`${S}/ledger/pay-P-0701`)).day, '2026-11-12', 'the entry itself is never changed');
  const pb = await A.call('adminProposalPutBack', { sid: SID, no: r.no, reason: 'the paid date was right' });
  await B.call('adminProposalOpen', { sid: SID, no: pb.no, what: 'line' });
  await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: pb.no });
  assert.strictEqual((await readDoc(`${S}/payments/P-0701`)).paidOn, '2026-11-12');
  const log = (await listDocs(`${S}/log`)).map((d) => `${d.action} ${d.details || ''}`);
  assert.ok(log.some((x) => /^Corrected the paid date of a payment/.test(x)));
  assert.ok(!log.some((x) => /Made|Invented|Third Person/.test(x)), 'numbers only');
});

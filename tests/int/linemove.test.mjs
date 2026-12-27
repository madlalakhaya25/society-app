// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.86.0, "Move a payment to its own bank line", end to end through the real server: Claude (the robot key) finds and proposes moving a
// confirmed payment from the bank line it is on (really money an admin added by hand that day) to its own free line. The kind is off
// until a super admin switches it on; Claude never accepts or confirms; the admin who recorded the payment never confirms; a different
// full admin opens both bank lines and confirms. The old line holds nothing of the payment, the new line holds it, no money moves, and the old line
// is tied to the money added by hand in the same save (the review of #335). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { PROOF } from '../unit/evidence.mjs';

const SID = newSid('linemove');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, rec: `r-${tag}@test.local` };
const SU = client(), A = client(), B = client(), REC = client(), R = client();
const S = `societies/${SID}`;
const KX = 'L0a1b2c3d4e5f6a7b', KY = 'L0b2c3d4e5f6a7b8c';
const HAND_AT = new Date('2026-11-29T08:00:00Z'), ENTRY = `crd-BP-0001-${HAND_AT.getTime()}`;
const ask = () => R.call('adminProposalAdd', { sid: SID, kind: 'moveToLine', evidence: PROOF, payNo: 'P-0301', fromKey: KX, lineKey: KY,
  reason: 'P-0301 sits on bank line 2026-11-29 R150, money added by hand; its own line 2026-12-03 R150 is free' });

test.before(async () => {
  await seed({
    [S]: { name: 'Line Move Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/admins/${E.rec}`]: { email: E.rec, name: 'Admin Rec', role: 'full' },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0001', n: 'Made', s: 'Up' }] },
    [`${S}/stats/statements`]: { list: [{ from: '2026-11-01', to: '2026-12-20' }] },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', regFee: { status: 'paid' }, calls: {}, credit: 300,
      creditLog: [{ amount: 150, reason: 'Paid ahead (bank deposit)', by: 'Admin Rec', at: HAND_AT }] },
    [`${S}/payments/P-0301`]: { no: 'P-0301', bp: 'BP-0001', amount: 150, status: 'confirmed', method: 'EFT', source: 'statement', items: ['ADV1'], paidOn: '2026-12-03', recordedBy: E.rec,
      applied: { paid: [], credit: 150, roundup: 0, short: {}, parts: { reg: 0, contrib: 0, ahead: 150, extra: 0 } } },
    [`${S}/ledger/pay-P-0301`]: { id: 'pay-P-0301', dir: 'in', kind: 'payment', amount: 150, cents: true, parts: { reg: 0, contrib: 0, ahead: 150, extra: 0 }, day: '2026-12-03', ref: 'P-0301', bp: 'BP-0001' },
    [`${S}/ledger/${ENTRY}`]: { id: ENTRY, dir: 'in', kind: 'credit', amount: 150, day: '2026-11-29', bp: 'BP-0001', ref: 'BP-0001' },
    [`${S}/bankLines/${KX}`]: { key: KX, d: '2026-11-29', desc: 'BP0001 PAYMENT RECEIVED', in: 150, out: 0, fee: 0, bal: 1150 },
    [`${S}/statementLines/${KX}`]: { key: KX, d: '2026-11-29', desc: 'BP0001 PAYMENT RECEIVED', amount: 150, payNos: ['P-0301'], bp: 'BP-0001', how: 'app' },
    [`${S}/bankLines/${KY}`]: { key: KY, d: '2026-12-03', desc: 'BP0001 PAYMENT RECEIVED', in: 150, out: 0, fee: 0, bal: 1300 },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(B, E.b); await signIn(REC, E.rec);
  R.asRobot(LOCAL_TEST_KEY);
});

test('moveToLine is off until a super admin switches that kind on; Claude finds the candidate', async () => {
  await SU.call('adminProposalSwitch', { sid: SID, on: true });
  assert.match(await errOf(ask()), /off/i);
  await SU.call('adminProposalSwitch', { sid: SID, on: true, kind: 'moveToLine' });
  const c = await R.call('adminProposals', { sid: SID, op: 'candidates', what: 'moves' });
  assert.deepStrictEqual(c.list.map((x) => [x.payNo, x.fromKey, x.lineKey]), [['P-0301', KX, KY]]);
});

test('suggest, approve, done: Claude proposes, A accepts, the recorder never confirms, B opens both lines and confirms; no money moves', async () => {
  const r = await ask();
  assert.match(r.words, /P-0301 BP-0001: R150 moved from bank line L0a1b2c \(2026-11-29\) to bank line L0b2c3d \(2026-12-03\)/);
  for (const step of ['accept', 'confirm']) assert.match(await errOf(R.call('adminProposalDecide', { sid: SID, step, no: r.no })), /Claude \(the robot\) cannot do this/);
  await A.call('adminProposalDecide', { sid: SID, step: 'accept', no: r.no });
  await REC.call('adminProposalOpen', { sid: SID, no: r.no, what: 'from' });
  await REC.call('adminProposalOpen', { sid: SID, no: r.no, what: 'line' });
  assert.match(await errOf(REC.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /You recorded or added/);
  assert.match(await errOf(SU.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /Claude works for you|Open both bank lines/);
  await B.call('adminProposalOpen', { sid: SID, no: r.no, what: 'line' });
  assert.match(await errOf(B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /Open both bank lines on the card first/);
  const old = await B.call('adminProposalOpen', { sid: SID, no: r.no, what: 'from' });
  assert.deepStrictEqual([old.old, old.line.d, old.line.in], [true, '2026-11-29', 150]);
  const done = await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no });
  assert.strictEqual(done.results[0].status, 'confirmed');
  // The review of #335: the old line is the R150 added by hand that day, so the same save ties it there (no tieHandMoney step).
  assert.deepStrictEqual(done.results[0].result.tied, { entry: ENTRY, amount: 150, day: '2026-11-29' });
  const [x, y, p, m, xl] = await Promise.all([readDoc(`${S}/statementLines/${KX}`), readDoc(`${S}/statementLines/${KY}`), readDoc(`${S}/payments/P-0301`), readDoc(`${S}/members/BP-0001`), readDoc(`${S}/bankLines/${KX}`)]);
  assert.strictEqual(x, null, 'the old line holds nothing of the payment');
  assert.deepStrictEqual([xl.handTie.entry, xl.handTie.prop, xl.handTie.move], [ENTRY, r.no, 'P-0301']);
  assert.deepStrictEqual([y.payNos, y.how, y.prop, p.amount, p.status, p.lineMoves[0].from, m.credit], [['P-0301'], 'moved', r.no, 150, 'confirmed', KX, 300]);
  const log = (await listDocs(`${S}/log`)).map((d) => d.action);
  for (const a of ['Claude proposed a fix', "Accepted Claude's proposal", "Opened for Claude's proposal", 'Payment moved to its own bank line', "Confirmed Claude's proposal"]) assert.ok(log.includes(a), a);
  // Done: no candidate any more, and nothing left to tie (the old line is tied to the money added by hand already).
  assert.deepStrictEqual((await R.call('adminProposals', { sid: SID, op: 'candidates', what: 'moves' })).list, []);
  await SU.call('adminProposalSwitch', { sid: SID, on: true, kind: 'tieHandMoney' });
  assert.deepStrictEqual((await R.call('adminProposals', { sid: SID, op: 'candidates', what: 'ties' })).list, []);
});

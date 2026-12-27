// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.84.0, "Claude proposes, two admins approve", end to end through the real server: Claude (the robot key) proposes setting a
// confirmed payment to the amount on its bank line; it can never accept or confirm; the owner it works for may accept but never
// confirm; a different full admin opens the bank line and confirms; the payment, the member's money paid ahead and the ledger are
// right; the member sees only the new amount and a fixed line. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { PROOF } from '../unit/evidence.mjs';

const SID = newSid('proposals');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, rec: `r-${tag}@test.local` };
const SU = client(), A = client(), B = client(), REC = client(), R = client();
const S = `societies/${SID}`;
const KEY = 'L0a1b2c3d4e5f6a7b';
const REASON = 'bank line 3 Dec R75 and slip read R75 agree; P-0101 captured as R150';

test.before(async () => {
  await seed({
    [S]: { name: 'Proposals Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/admins/${E.rec}`]: { email: E.rec, name: 'Admin Rec', role: 'full' },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75 },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', regFee: { status: 'paid' }, credit: 75, creditLog: [], calls: { 'L-0001': 'paid' } },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0001', amount: 150, status: 'confirmed', method: 'EFT', items: ['L-0001', 'ADV1'], paidOn: '2026-12-03', recordedBy: E.rec,
      applied: { paid: ['L-0001'], credit: 75, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 } } },
    [`${S}/ledger/pay-P-0101`]: { id: 'pay-P-0101', dir: 'in', kind: 'payment', amount: 150, cents: true, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 }, day: '2026-12-03', ref: 'P-0101', bp: 'BP-0001' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: '2026-12-03', desc: 'INVENTED LINE', in: 75, out: 0, fee: 0, bal: 1075 },
    [`${S}/statementLines/${KEY}`]: { key: KEY, d: '2026-12-03', amount: 75, payNos: ['P-0101'], how: 'admins' },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(B, E.b); await signIn(REC, E.rec);
  R.asRobot(LOCAL_TEST_KEY);
});

test("Claude's proposals are off until a super admin switches them on; only a super admin can", async () => {
  const ask = () => R.call('adminProposalAdd', { sid: SID, kind: 'setAmount', evidence: PROOF, payNo: 'P-0101', to: 75, read: 75, lineKey: KEY, reason: REASON });
  assert.match(await errOf(ask()), /switched off/);
  assert.match(await errOf(A.call('adminProposalSwitch', { sid: SID, on: true })), /Only a super admin/);
  assert.match(await errOf(R.call('adminProposalSwitch', { sid: SID, on: true })), /Claude \(the robot\) cannot do this/);
  await SU.call('adminProposalSwitch', { sid: SID, on: true });
});

test('Claude proposes; it cannot accept or confirm; the owner accepts but never confirms; the recorder cannot confirm; B confirms', async () => {
  assert.match(await errOf(A.call('adminProposalAdd', { sid: SID, kind: 'setAmount', evidence: PROOF, payNo: 'P-0101', to: 75, read: 75, lineKey: KEY, reason: REASON })), /Only Claude makes proposals/);
  assert.match(await errOf(R.call('adminProposalAdd', { sid: SID, kind: 'liftHold', payNo: 'P-0101' })), /Claude may never propose this/);
  const r = await R.call('adminProposalAdd', { sid: SID, kind: 'setAmount', evidence: PROOF, payNo: 'P-0101', to: 75, read: 75, lineKey: KEY, reason: REASON });
  assert.strictEqual(r.no, 'Q-0001');
  for (const step of ['accept', 'confirm']) assert.match(await errOf(R.call('adminProposalDecide', { sid: SID, step, no: 'Q-0001' })), /Claude \(the robot\) cannot do this/);
  assert.match(await errOf(R.call('adminProposalOpen', { sid: SID, no: 'Q-0001', what: 'line' })), /Claude \(the robot\) cannot do this/);
  // 2.85.2: To do's line counts only what each admin may do (op 'waiting': statuses and reasons, never a number, name or amount).
  const waits = async (who) => (await who.call('adminProposals', { sid: SID, op: 'waiting' })).list;
  assert.deepStrictEqual((await waits(B)).map((x) => [x.statusNow, x.mayAccept]), [['proposed', 'yes']]);
  await SU.call('adminProposalDecide', { sid: SID, step: 'accept', no: 'Q-0001' });
  assert.match(await errOf(SU.call('adminProposalDecide', { sid: SID, step: 'confirm', no: 'Q-0001' })), /You accepted Q-0001/);
  assert.match((await waits(SU))[0].mayConfirm, /You accepted Q-0001/);
  assert.match((await waits(REC))[0].mayConfirm, /You recorded or added what Q-0001 corrects/); // before opening anything: no Open buttons for them
  assert.deepStrictEqual((await waits(B)).map((x) => [x.statusNow, x.mayConfirm]), [['accepted', 'yes']]); // 'yes' once B opens the line
  assert.ok((await waits(B)).every((x) => Object.keys(x).sort().join() === 'mayAccept,mayConfirm,statusNow'));
  await REC.call('adminProposalOpen', { sid: SID, no: 'Q-0001', what: 'line' });
  assert.match(await errOf(REC.call('adminProposalDecide', { sid: SID, step: 'confirm', no: 'Q-0001' })), /You recorded or added what Q-0001 corrects/);
  assert.match(await errOf(B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: 'Q-0001' })), /Open the bank line on the card first/);
  const line = await B.call('adminProposalOpen', { sid: SID, no: 'Q-0001', what: 'line' });
  assert.strictEqual(line.line.in, 75);
  const done = await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: 'Q-0001' });
  assert.strictEqual(done.results[0].status, 'confirmed');

  const p = await readDoc(`${S}/payments/P-0101`), m = await readDoc(`${S}/members/BP-0001`);
  assert.deepStrictEqual([p.amount, p.applied.credit, m.credit], [75, 0, 0]);
  const set = await readDoc(`${S}/ledger/pay-P-0101-set1`);
  assert.deepStrictEqual([set.amount, set.day, set.ref], [-75, '2026-12-03', 'P-0101']);
  assert.strictEqual((await readDoc(`${S}/ledger/pay-P-0101`)).amount, 150, 'the first entry is never changed');
  assert.strictEqual((await readDoc(`${S}/proposals/Q-0001`)).status, 'confirmed');
  const log = (await listDocs(`${S}/log`)).map((d) => d.action);
  for (const a of ["Claude proposed a fix", "Accepted Claude's proposal", "Opened for Claude's proposal", 'Payment set to its real amount', "Confirmed Claude's proposal"]) assert.ok(log.includes(a), a);
});

test('the owner Claude works for is never B without a reason, even when another admin accepted; as a super admin, with one (2.85.2)', async () => {
  await seed({ [`${S}/payments/P-0102`]: { no: 'P-0102', bp: 'BP-0001', amount: 100, status: 'confirmed', method: 'EFT', items: ['ADV1'], paidOn: '2026-12-05',
    applied: { paid: [], credit: 100, roundup: 0, short: {}, parts: { reg: 0, contrib: 0, ahead: 100, extra: 0 } } },
  [`${S}/ledger/pay-P-0102`]: { id: 'pay-P-0102', dir: 'in', kind: 'payment', amount: 100, cents: true, parts: { reg: 0, contrib: 0, ahead: 100, extra: 0 }, day: '2026-12-05', ref: 'P-0102', bp: 'BP-0001' },
  [`${S}/bankLines/Lb1b2c3d4e5f6a7b8`]: { key: 'Lb1b2c3d4e5f6a7b8', d: '2026-12-05', in: 75, out: 0, fee: 0, bal: 1150 },
  [`${S}/statementLines/Lb1b2c3d4e5f6a7b8`]: { key: 'Lb1b2c3d4e5f6a7b8', d: '2026-12-05', amount: 75, payNos: ['P-0102'], how: 'admins' } }, true);
  await seed({ [`${S}/members/BP-0001`]: { credit: 100 } }, true); // the R100 P-0102 added as paid ahead
  const r = await R.call('adminProposalAdd', { sid: SID, kind: 'setAmount', evidence: PROOF, payNo: 'P-0102', to: 75, read: 75, lineKey: 'Lb1b2c3d4e5f6a7b8', reason: 'bank line 5 Dec R75; P-0102 captured as R100' });
  await A.call('adminProposalDecide', { sid: SID, step: 'accept', no: r.no });
  await SU.call('adminProposalOpen', { sid: SID, no: r.no, what: 'line' });
  assert.match(await errOf(SU.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /Claude works for you/);
  assert.strictEqual((await readDoc(`${S}/payments/P-0102`)).amount, 100, 'nothing changed');
  // 2.85.2 (the owner, 25 Dec 2026): a super admin may, with a reason and the tick, held responsible; a full admin who is not super may not.
  assert.match(await errOf(SU.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no, override: { why: 'sick', own: true } })), /at least 10 letters/);
  assert.match(await errOf(B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no, override: { why: 'the third admin is off sick', own: true } })), /Only a super admin/);
  const ok = await SU.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no, override: { why: 'the third admin is off sick', own: true } });
  assert.strictEqual(ok.results[0].status, 'confirmed');
  assert.strictEqual((await readDoc(`${S}/payments/P-0102`)).amount, 75);
  assert.strictEqual((await readDoc(`${S}/proposals/${r.no}`)).confirmed.override.why, 'the third admin is off sick');
});

test('browsers never read proposals or the switch', async () => {
  assert.match(await errOf(A.read({ path: `${S}/proposals/Q-0001` })), /permissions/);
  assert.match(await errOf(SU.read({ path: `${S}/private/proposals` })), /permissions/);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.85.0, "Bank-line tools", end to end through the real server: Claude (the robot key) proposes setting a "Cash to an admin" payment
// to the method its bank line shows. The kind is off until a super admin switches it on (Claude's proposals on is not enough); Claude
// never accepts or confirms; the admin who recorded the payment never confirms; a different full admin opens the bank line and
// confirms; the method changes, the money does not. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { PROOF } from '../unit/evidence.mjs';

const SID = newSid('banktools');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, rec: `r-${tag}@test.local` };
const SU = client(), A = client(), B = client(), REC = client(), R = client();
const S = `societies/${SID}`;
const KEY = 'L0c1d2e3f4a5b6c7d';
const ask = () => R.call('adminProposalAdd', { sid: SID, kind: 'setMethod', evidence: PROOF, payNo: 'P-0201', lineKey: KEY, method: 'Cash deposit', reason: 'bank line 4 Dec shows cash deposit 105' });

test.before(async () => {
  await seed({
    [S]: { name: 'Bank Tools Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/admins/${E.rec}`]: { email: E.rec, name: 'Admin Rec', role: 'full' },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75 },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', regFee: { status: 'paid' }, credit: 25, creditLog: [], calls: { 'L-0001': 'paid' } },
    [`${S}/payments/P-0201`]: { no: 'P-0201', bp: 'BP-0001', amount: 100, status: 'confirmed', method: 'Cash to an admin', source: 'cash', items: ['L-0001', 'ADV1'], paidOn: '2026-12-04', recordedBy: E.rec,
      applied: { paid: ['L-0001'], credit: 25, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 25, extra: 0 } } },
    [`${S}/ledger/pay-P-0201`]: { id: 'pay-P-0201', dir: 'in', kind: 'payment', amount: 100, cents: true, parts: { reg: 0, contrib: 75, ahead: 25, extra: 0 }, day: '2026-12-04', ref: 'P-0201', bp: 'BP-0001' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: '2026-12-04', desc: 'CASH DEPOSIT BP0001', in: 105, out: 0, fee: 0, bal: 1105 },
    [`${S}/statementLines/${KEY}`]: { key: KEY, d: '2026-12-04', amount: 105, payNos: ['P-0201'], how: 'admins' },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(B, E.b); await signIn(REC, E.rec);
  R.asRobot(LOCAL_TEST_KEY);
});

test('a bank-line tool is off until a super admin switches that kind on, even with Claude\'s proposals on', async () => {
  await SU.call('adminProposalSwitch', { sid: SID, on: true });
  assert.match(await errOf(ask()), /off/i);
  assert.match(await errOf(A.call('adminProposalSwitch', { sid: SID, on: true, kind: 'setMethod' })), /Only a super admin/);
  await SU.call('adminProposalSwitch', { sid: SID, on: true, kind: 'setMethod' });
  const list = await R.call('adminProposals', { sid: SID, op: 'candidates', what: 'methods' });
  assert.deepStrictEqual(list.list.map((x) => [x.payNo, x.method]), [['P-0201', 'Cash deposit']]);
});

test('setMethod: Claude proposes, A accepts, the recorder never confirms, B opens the bank line and confirms; the money does not change', async () => {
  const r = await ask();
  assert.match(r.words, /P-0201 BP-0001: Cash to an admin to Cash deposit/);
  for (const step of ['accept', 'confirm']) assert.match(await errOf(R.call('adminProposalDecide', { sid: SID, step, no: r.no })), /Claude \(the robot\) cannot do this/);
  await A.call('adminProposalDecide', { sid: SID, step: 'accept', no: r.no });
  await REC.call('adminProposalOpen', { sid: SID, no: r.no, what: 'line' });
  assert.match(await errOf(REC.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /You recorded or added/);
  assert.match(await errOf(SU.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /Claude works for you|Open the bank line/);
  assert.match(await errOf(B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /Open the bank line on the card first/);
  const line = await B.call('adminProposalOpen', { sid: SID, no: r.no, what: 'line' });
  assert.strictEqual(line.line.in, 105);
  const done = await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no });
  assert.strictEqual(done.results[0].status, 'confirmed');
  const p = await readDoc(`${S}/payments/P-0201`), m = await readDoc(`${S}/members/BP-0001`);
  assert.deepStrictEqual([p.method, p.amount, p.applied.credit, p.methodChecked.was, m.credit], ['Cash deposit', 100, 25, 'Cash to an admin', 25]);
  const log = (await listDocs(`${S}/log`)).map((d) => d.action);
  for (const a of ['Claude proposed a fix', "Accepted Claude's proposal", "Opened for Claude's proposal", 'Payment method set', "Confirmed Claude's proposal"]) assert.ok(log.includes(a), a);
  // Done: it is no candidate any more, and proposing it again is refused.
  assert.deepStrictEqual((await R.call('adminProposals', { sid: SID, op: 'candidates', what: 'methods' })).list, []);
  assert.match(await errOf(ask()), /Not proposed/);
});

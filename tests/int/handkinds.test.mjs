// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.0, "Claude proposes the by-hand fixes", end to end through the real server: Claude (the robot key) proposes turning down a bank test
// of R2 waiting for its check (declinePending) and booking bank interest from its saved statement line (bookBankLine). Each kind is off
// until a super admin switches it on; Claude never accepts or confirms; the admin who recorded the payment never confirms; a different full
// admin opens the bank line and confirms. The member reads the fixed reason; the interest is other money in the ledger, tied to its line,
// and goes back the other way when put back. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('handkinds');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, rec: `r-${tag}@test.local` };
const SU = client(), A = client(), B = client(), REC = client(), R = client();
const S = `societies/${SID}`;
const KT = 'L1a1b2c3d4e5f6a7b', KI = 'L1b2c3d4e5f6a7b8c';

test.before(async () => {
  await seed({
    [S]: { name: 'Hand Kinds Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/admins/${E.rec}`]: { email: E.rec, name: 'Admin Rec', role: 'full' },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0001', n: 'Made', s: 'Up' }] },
    [`${S}/stats/statements`]: { list: [{ from: '2026-11-01', to: '2026-12-20' }] },
    // The statement with its lines saved (Bank vs app): the security review of #340 counts only these.
    [`${S}/bankStatements/2026-11-01_2026-12-20`]: { id: '2026-11-01_2026-12-20', from: '2026-11-01', to: '2026-12-20', count: 2, keys: [KI, KT] },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', regFee: { status: 'paid' }, calls: {}, credit: 0 },
    [`${S}/payments/P-0401`]: { no: 'P-0401', bp: 'BP-0001', amount: 2, status: 'to-check', method: 'EFT', source: 'statement', items: [], paidOn: '2026-12-03', recordedBy: E.rec, receivedAt: new Date('2026-12-03T10:00:00Z') },
    [`${S}/bankLines/${KT}`]: { key: KT, d: '2026-12-03', desc: 'BP0001 PAYMENT RECEIVED', in: 2, out: 0, fee: 0, bal: 1002 },
    [`${S}/statementLines/${KT}`]: { key: KT, d: '2026-12-03', desc: 'BP0001 PAYMENT RECEIVED', amount: 2, payNos: ['P-0401'], bp: 'BP-0001', how: 'admin' },
    [`${S}/bankLines/${KI}`]: { key: KI, d: '2026-12-01', desc: 'INTEREST RECEIVED', in: 18.65, out: 0, fee: 0, bal: 1000 },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(B, E.b); await signIn(REC, E.rec);
  R.asRobot(LOCAL_TEST_KEY);
});

test('a bank test of R2: off until switched on; Claude proposes, A accepts, the recorder never confirms, B opens the line and confirms', async () => {
  const ask = () => R.call('adminProposalAdd', { sid: SID, kind: 'declinePending', payNo: 'P-0401', code: 'test', lineKey: KT, reason: 'bank line 2026-12-03 R2 is a test' });
  await SU.call('adminProposalSwitch', { sid: SID, on: true });
  assert.match(await errOf(ask()), /off/i);
  await SU.call('adminProposalSwitch', { sid: SID, on: true, kind: 'declinePending' });
  const c = await R.call('adminProposals', { sid: SID, op: 'candidates', what: 'declines' });
  assert.deepStrictEqual(c.list.map((x) => [x.payNo, x.code, x.lineKey]), [['P-0401', 'test', KT]]);
  const r = await ask();
  assert.match(r.words, /P-0401 BP-0001: R2 waiting, turned down: a bank test/);
  assert.match(await errOf(R.call('adminProposalDecide', { sid: SID, step: 'accept', no: r.no })), /Claude \(the robot\) cannot do this/);
  await A.call('adminProposalDecide', { sid: SID, step: 'accept', no: r.no });
  await REC.call('adminProposalOpen', { sid: SID, no: r.no, what: 'line' });
  assert.match(await errOf(REC.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /You recorded or added/);
  assert.match(await errOf(B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /Open the bank line/);
  await B.call('adminProposalOpen', { sid: SID, no: r.no, what: 'line' });
  const done = await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no });
  assert.strictEqual(done.results[0].status, 'confirmed');
  const p = await readDoc(`${S}/payments/P-0401`);
  assert.deepStrictEqual([p.status, p.memberWhy, p.declined.prop, p.declined.code], ['rejected', 'test', r.no, 'test']);
  const log = (await listDocs(`${S}/log`)).map((d) => d.action);
  for (const a of ['Claude proposed a fix', "Accepted Claude's proposal", 'Payment rejected', "Confirmed Claude's proposal"]) assert.ok(log.includes(a), a);
});

test('bank interest: booked as other money in, tied to its line, counted in the R2,000 a day; put back the other way', async () => {
  await SU.call('adminProposalSwitch', { sid: SID, on: true, kind: 'bookBankLine' });
  const c = await R.call('adminProposals', { sid: SID, op: 'candidates', what: 'bookings' });
  assert.deepStrictEqual(c.list.map((x) => [x.lineKey, x.reasonCode, x.amount]), [[KI, 'interest', 18.65]]);
  const r = await R.call('adminProposalAdd', { sid: SID, kind: 'bookBankLine', lineKey: KI, reasonCode: 'interest', reason: 'bank line 2026-12-01 R18.65 interest' });
  await A.call('adminProposalDecide', { sid: SID, step: 'accept', no: r.no });
  await B.call('adminProposalOpen', { sid: SID, no: r.no, what: 'line' });
  const done = await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no });
  const no = done.results[0].result.other;
  const [o, e, sl] = await Promise.all([readDoc(`${S}/others/${no}`), readDoc(`${S}/ledger/oth-${no}`), readDoc(`${S}/statementLines/${KI}`)]);
  assert.deepStrictEqual([o.dir, o.amount, o.status, o.line], ['in', 18.65, 'confirmed', KI]);
  assert.deepStrictEqual([e.kind, e.dir, e.amount, e.line], ['other', 'in', 18.65, KI]);
  assert.deepStrictEqual([sl.how, sl.other], ['booked', no]);
  const pb = await A.call('adminProposalPutBack', { sid: SID, no: r.no, reason: 'it was not interest' });
  await B.call('adminProposalOpen', { sid: SID, no: pb.no, what: 'line' });
  await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: pb.no });
  const [o1, line] = await Promise.all([readDoc(`${S}/others/${no}`), readDoc(`${S}/statementLines/${KI}`)]);
  const back = await readDoc(`${S}/others/${o1.reversedBy}`);
  assert.deepStrictEqual([back.dir, back.amount, back.reverses, line], ['out', 18.65, no, null]);
  // The security review of #340: the put-back is dated the day it is made (South African day).
  assert.strictEqual(back.day, new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10));
});

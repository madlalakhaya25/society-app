// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0 (WO-09), undoCounted and pairCorrection end to end through the real server: Claude (the robot key) proposes, one full admin
// accepts, another opens the evidence and confirms. undoCounted takes a confirmed payment that is not in the bank off the member (the
// same undo as "Reverse a payment", never put back); pairCorrection pairs money out with the payment it corrects (records only, put back by
// two admins). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { PROOF } from '../unit/evidence.mjs';

const SID = newSid('counted');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, rec: `r-${tag}@test.local` };
const SU = client(), A = client(), B = client(), REC = client(), R = client();
const S = `societies/${SID}`;
const KX = 'L0a1b2c3d4e5f6a7c';
const paid = (no, bp, amount, day) => ({ [`${S}/payments/${no}`]: { no, bp, amount, status: 'confirmed', method: 'EFT', source: 'proof', items: ['ADV1'], paidOn: day, receivedAt: new Date(`${day}T08:00:00Z`), recordedBy: E.rec,
  applied: { paid: [], credit: amount, roundup: 0, short: {}, parts: { reg: 0, contrib: 0, ahead: amount, extra: 0 } } },
[`${S}/ledger/pay-${no}`]: { id: `pay-${no}`, dir: 'in', kind: 'payment', amount, cents: true, parts: { reg: 0, contrib: 0, ahead: amount, extra: 0 }, day, ref: no, bp } });
const who = (bp, credit) => ({ [`${S}/members/${bp}`]: { bp, name: 'Made', surname: `Up${bp.slice(-1)}`, status: 'active', regFee: { status: 'paid' }, calls: {}, credit, creditLog: [] } });

test.before(async () => {
  await seed({
    [S]: { name: 'Counted Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/admins/${E.rec}`]: { email: E.rec, name: 'Admin Rec', role: 'full' },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-9001', n: 'Made', s: 'Up1' }, { bp: 'BP-9002', n: 'Made', s: 'Up2' }] },
    [`${S}/stats/statements`]: { list: [{ from: '2026-11-01', to: '2026-11-30' }] },
    [`${S}/bankStatements/2026-11-01_2026-11-30`]: { id: '2026-11-01_2026-11-30', from: '2026-11-01', to: '2026-11-30', opening: 1000, closing: 1075, keys: [KX], count: 1 },
    ...who('BP-9001', 75), ...who('BP-9002', 150),
    ...paid('P-9001', 'BP-9001', 75, '2026-11-12'), ...paid('P-9002', 'BP-9002', 150, '2026-11-20'),
    [`${S}/bankLines/${KX}`]: { key: KX, d: '2026-11-20', desc: 'BP9002 PAYMENT RECEIVED', in: 75, out: 0, fee: 0, bal: 1075 },
    [`${S}/statementLines/${KX}`]: { key: KX, d: '2026-11-20', desc: 'BP9002 PAYMENT RECEIVED', amount: 75, payNos: ['P-9002'], bp: 'BP-9002', how: 'app' },
    [`${S}/others/M-9001`]: { no: 'M-9001', dir: 'out', amount: 75, day: '2026-11-22', reason: 'Correction', bankRef: 'none', status: 'confirmed', recordedBy: 'Admin Rec', recordedByEmail: E.rec, decidedBy: 'Admin A', decidedByEmail: E.a },
    [`${S}/ledger/oth-M-9001`]: { id: 'oth-M-9001', dir: 'out', kind: 'other', amount: 75, cents: true, day: '2026-11-22', ref: 'M-9001' },
  });
  const signIn = async (c, email) => { c.asAdmin(await adminToken(email)); await c.call('adminActivate', {}); await c.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(B, E.b); await signIn(REC, E.rec);
  R.asRobot(LOCAL_TEST_KEY);
  await SU.call('adminProposalSwitch', { sid: SID, on: true });
});
const UNDO = { kind: 'undoCounted', evidence: PROOF, payNo: 'P-9001', code: 'bank', reason: 'no bank line of R75 in November' };
const PAIR = { kind: 'pairCorrection', evidence: PROOF, no: 'M-9001', payNos: ['P-9002'], reason: 'bank line R75 captured as R150, corrected with M-9001' };

test('both are off until a super admin switches each on', async () => {
  for (const x of [UNDO, PAIR]) {
    assert.match(await errOf(R.call('adminProposalAdd', { sid: SID, ...x })), /off/i);
    await SU.call('adminProposalSwitch', { sid: SID, on: true, kind: x.kind });
  }
});

test('undoCounted: two admins, the statement opened first, the money off the member, and it cannot be put back', async () => {
  const r = await R.call('adminProposalAdd', { sid: SID, ...UNDO });
  assert.match(r.words, /P-9001 BP-9001: R75 undone, not in the bank .* It cannot be put back/);
  await A.call('adminProposalDecide', { sid: SID, step: 'accept', no: r.no });
  assert.match(await errOf(B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /open/i);
  await REC.call('adminProposalOpen', { sid: SID, no: r.no, what: 'statement' });
  assert.match(await errOf(REC.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /You recorded or added/);
  await B.call('adminProposalOpen', { sid: SID, no: r.no, what: 'statement' });
  assert.strictEqual((await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })).results[0].status, 'confirmed');
  const [p, m, e, u] = await Promise.all(['payments/P-9001', 'members/BP-9001', 'ledger/pay-P-9001', 'ledger/pay-P-9001-undo'].map((x) => readDoc(`${S}/${x}`)));
  assert.deepStrictEqual([p.status, p.reversed.prop, p.memberWhy, m.credit, e.amount, u.amount], ['undone', r.no, 'bank', 0, 75, -75]);
  assert.ok(await errOf(A.call('adminProposalPutBack', { sid: SID, no: r.no, reason: 'changed my mind' })), 'refused');
  assert.ok((await listDocs(`${S}/log`)).some((d) => d.action === 'Payment reversed'));
});

test('pairCorrection: a mark only, then apart again with two admins', async () => {
  const before = (await listDocs(`${S}/ledger`)).length, r = await R.call('adminProposalAdd', { sid: SID, ...PAIR });
  await A.call('adminProposalDecide', { sid: SID, step: 'accept', no: r.no });
  await B.call('adminProposalOpen', { sid: SID, no: r.no, what: 'line' });
  assert.strictEqual((await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })).results[0].status, 'confirmed');
  assert.deepStrictEqual((await readDoc(`${S}/others/M-9001`)).corrects.payNos, ['P-9002']);
  assert.strictEqual((await listDocs(`${S}/ledger`)).length, before, 'no ledger entry');
  const back = await A.call('adminProposalPutBack', { sid: SID, no: r.no, reason: 'the pair is wrong' });
  await B.call('adminProposalOpen', { sid: SID, no: back.no, what: 'line' });
  await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: back.no });
  assert.strictEqual((await readDoc(`${S}/others/M-9001`)).corrects, null);
});

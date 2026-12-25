// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.83.0, Top up a payment: a payment confirmed for less than its bank line. Admin A asks for the top-up, A cannot confirm it, admin B
// confirms it; the member owes less, the rest is money paid ahead, and the member reads where it went. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, freshPdf } from './helpers.mjs';

const SID = newSid('topup');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const A = client(), B = client(), M1 = client();
const S = `societies/${SID}`;
const doc = (p) => readDoc(`${S}/${p}`);
const KEY = 'L00000000000000c3';

test.before(async () => {
  await seed({
    [S]: { name: 'Top Up Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.a] },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Member1', surname: 'Topuptest', cell: '0821260001', status: 'active', joinedAt: new Date('2026-10-01'),
      regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] },
    [`${S}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'New Person', openedAt: new Date('2026-11-30'), due: new Date(Date.now() + 5 * 864e5) },
    [`${S}/private/counters`]: { nextPay: 0 },
  });
  for (const [c, e] of [[A, E.a], [B, E.b]]) { c.asAdmin(await adminToken(e)); await c.call('adminActivate', {}); await c.call('adminAcceptPopia', { sid: SID, agree: true }); }
  M1.asMember((await M1.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821260001', code: '1234' })).token);
});

test('ask, the asker is refused, a different admin confirms: the member owes less, the rest is money paid ahead', async () => {
  // R90 in the bank, confirmed as R75 (before 2.83.0 the R15 was never counted).
  const p = await M1.call('submitPayment', { amount: 75, paidOn: '2026-12-01', method: 'EFT', file: freshPdf() });
  await A.call('adminDecidePayment', { sid: SID, no: p.payNo, decision: 'confirmed' });
  await seed({
    [`${S}/statementLines/${KEY}`]: { key: KEY, d: '2026-12-01', desc: 'BP0001 TEST', amount: 90, payNos: [p.payNo], bp: 'BP-0001', how: 'admin' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: '2026-12-01', desc: 'BP0001 TEST', in: 90, out: 0, fee: 0, bal: 90 },
    [`${S}/calls/L-0002`]: { id: 'L-0002', amount: 75, open: true, person: 'Other Person', openedAt: new Date(), due: new Date(Date.now() + 5 * 864e5) },
  });
  const list = await A.call('adminTopUps', { sid: SID });
  assert.deepStrictEqual(list.rows.map((r) => [r.no, r.diff]), [[p.payNo, 15]]);
  assert.match(await errOf(A.call('adminTopUp', { sid: SID, no: p.payNo, total: 100 })), /shows R90/);
  const r = await A.call('adminTopUp', { sid: SID, no: p.payNo, total: 90 });
  assert.strictEqual(r.diff, 15);
  assert.match(await errOf(B.call('adminTopUp', { sid: SID, no: p.payNo, total: 90 })), /waiting for a check/, 'one open top-up per payment');
  assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' })), /You asked for this top-up/);
  await B.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' });
  const m = await doc('members/BP-0001');
  assert.strictEqual(m.calls['L-0001'], 'paid');
  assert.strictEqual((m.part || {})['L-0002'], 15, 'the R15 pays towards what is owed now; the member owes R60 more');
  assert.deepStrictEqual((await doc(`statementLines/${KEY}`)).payNos, [p.payNo, r.payNo], 'one bank line for both');
  assert.strictEqual((await doc(`payments/${p.payNo}`)).amount, 75, 'the first payment is never rewritten');
  // The review of #326: the first payment is never undone on its own while its top-up counts.
  assert.match(await errOf(A.call('adminUndoPayment', { sid: SID, no: p.payNo, reason: 'test undo', dryRun: true })), /has a top-up/);
  const seen = (await M1.read({ path: `${S}/payments/${r.payNo}` })).data;
  assert.deepStrictEqual(seen.topUp, { of: p.payNo, total: 90, day: '2026-12-01' });
  assert.strictEqual(seen.checks, undefined, 'the admins\' notes stay with the admins');
});

test('a cash deposit: R5 more is the cash deposit fee, kept by the society; no top-up', async () => {
  // R70 for R65 (an amount of its own, so it is never a possible double of the first payment).
  const p = await M1.call('submitPayment', { amount: 65, paidOn: '2026-12-05', method: 'Cash deposit', file: freshPdf() });
  await A.call('adminDecidePayment', { sid: SID, no: p.payNo, decision: 'confirmed' });
  const key = 'L00000000000000d4';
  await seed({ [`${S}/statementLines/${key}`]: { key, d: '2026-12-05', desc: 'CASH DEPOSIT BP0001', amount: 70, payNos: [p.payNo], bp: 'BP-0001', how: 'admin' } });
  // 2.84.1: a tie that is no line of a saved bank statement is never counted: a top-up needs a real bank line.
  assert.match(await errOf(A.call('adminTopUp', { sid: SID, no: p.payNo, total: 70 })), /not a line of a saved bank statement .*A top-up needs a real bank line/);
  await seed({ [`${S}/bankLines/${key}`]: { key, d: '2026-12-05', desc: 'CASH DEPOSIT BP0001', in: 70, out: 0, fee: 0, bal: 1070 } });
  assert.match(await errOf(A.call('adminTopUp', { sid: SID, no: p.payNo, total: 70 })), /cash deposit fee \(R5, kept by the society\)/);
  assert.ok(!(await A.call('adminTopUps', { sid: SID })).rows.some((x) => x.no === p.payNo));
});

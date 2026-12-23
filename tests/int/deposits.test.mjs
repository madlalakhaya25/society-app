// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Unlinked bank deposits: an admin links one to a member, which files a to-check payment for a different admin.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('dep');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const A = client(), B = client();

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Deposit Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'Test', surname: 'Member', status: 'active', cell: '0710000001', regFee: { status: 'unpaid', amount: 65 } },
  });
});

test('a deposit is added, linked to a member as a to-check payment, and cannot be linked twice', async () => {
  for (const [who, email] of [[A, E.a], [B, E.b]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  assert.match(await errOf(A.call('adminDepositAdd', { sid: SID, date: '2026-11-21', desc: 'x', amount: 65 })), /description/);
  const { id } = await A.call('adminDepositAdd', { sid: SID, date: '2026-11-21', desc: 'Payment Received: T Test', amount: 65 });
  let l = await B.call('adminDeposits', { sid: SID });
  assert.strictEqual(l.open.length, 1);
  assert.strictEqual(l.total, 65);
  assert.match(await errOf(A.call('adminDepositAssign', { sid: SID, id, bp: 'BP-9999' })), /Member not found/);
  const { payNo } = await A.call('adminDepositAssign', { sid: SID, id, bp: '0001' });
  assert.match(payNo, /^P-/);
  l = await A.call('adminDeposits', { sid: SID });
  assert.strictEqual(l.open.length, 0);
  assert.strictEqual(l.done, 1);
  assert.match(await errOf(A.call('adminDepositAssign', { sid: SID, id, bp: '0001' })), /already been dealt with/);
});

test('a deposit can be set aside only with a reason', async () => {
  const { id } = await A.call('adminDepositAdd', { sid: SID, date: '2026-11-22', desc: 'Cash Dep Somewhere', amount: 70 });
  assert.match(await errOf(A.call('adminDepositAssign', { sid: SID, id, ignore: true })), /why/);
  await A.call('adminDepositAssign', { sid: SID, id, ignore: true, reason: 'Not a member payment' });
  assert.strictEqual((await A.call('adminDeposits', { sid: SID })).open.length, 0);
});

test('the same date and amount is not added again without a reason, and a rejected payment frees its deposit', async () => {
  const one = { sid: SID, date: '2026-11-23', desc: 'Payment Received: T Test', amount: 65 };
  const { id } = await A.call('adminDepositAdd', one);
  assert.match(await errOf(A.call('adminDepositAdd', one)), /Same date and amount: R65 on 2026-11-23 is already here as a bank deposit not linked/);
  const second = await A.call('adminDepositAdd', { ...one, secondWhy: 'The bank shows it twice that day' });
  await A.call('adminDepositAssign', { sid: SID, id: second.id, ignore: true, reason: 'Made up for this test' });
  // The member already has R65 from 21 November waiting, so it is saved anyway if the app asks.
  const { payNo } = await A.call('adminDepositAssign', { sid: SID, id, bp: '0001', items: ['ADV1'], allowDup: true });
  assert.strictEqual((await A.call('adminDeposits', { sid: SID })).open.length, 0);
  await B.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'rejected', note: 'wrong member' });
  const l = await A.call('adminDeposits', { sid: SID });
  assert.deepStrictEqual(l.open.map((d) => [d.id, d.was, d.amount]), [[id, payNo, 65]]);
  const again = await A.call('adminDepositAssign', { sid: SID, id, bp: '0001', items: ['ADV1'], allowDup: true });
  assert.notStrictEqual(again.payNo, payNo);
  assert.strictEqual((await A.call('adminDeposits', { sid: SID })).open.length, 0);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.82.0, "Withdraw my recording", against the local stack: recorded from the statement and withdrawn by the admin who recorded it;
// another admin is refused; once confirmed it cannot be withdrawn; the member never reads it. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, codeHash, listDocs, errOf } from './helpers.mjs';

const SID = newSid('withdraw');
const A = client(), B = client();
const tag = SID.slice(-6);
const EMAIL = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const member = (bp, name) => ({ bp, name, surname: 'Withdrawtest', cell: '0821111111', status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] });
const WHY = 'Copy of credit added by hand, invented';

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Withdraw Test Society', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [EMAIL.a] },
    [`societies/${SID}/admins/${EMAIL.a}`]: { email: EMAIL.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${EMAIL.b}`]: { email: EMAIL.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', 'First'),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', 'Second'),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`societies/${SID}/private/counters`]: { nextBp: 2 },
  });
});

test('record from the statement, withdraw: the recorder may, another admin may not, and never after a confirm', async () => {
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, EMAIL.a); await signIn(B, EMAIL.b);
  const pay = (no) => readDoc(`societies/${SID}/payments/${no}`);
  const line = '03 Dec PAYMENT RECEIVED BP0001 WITHDRAWTEST 75.00';
  const p1 = await A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0001', amount: 75, date: '2026-12-03', line });

  // Another admin: refused, and nothing changes.
  assert.match(await errOf(B.call('adminWithdrawPayment', { sid: SID, no: p1.payNo, why: WHY })), /Only the admin who recorded/);
  assert.match(await errOf(A.call('adminWithdrawPayment', { sid: SID, no: p1.payNo, why: 'oops' })), /at least 10 letters/);
  assert.strictEqual((await pay(p1.payNo)).status, 'to-check');

  // The one who recorded it: withdrawn, with who and why; the line's deposit record is gone; the log says so.
  const r = await A.call('adminWithdrawPayment', { sid: SID, no: p1.payNo, why: WHY });
  assert.deepStrictEqual(r, { ok: true, freed: 1 });
  const d = await pay(p1.payNo);
  assert.strictEqual(d.status, 'withdrawn');
  assert.deepStrictEqual([d.withdrawn.by, d.withdrawn.byEmail, d.withdrawn.why], ['Admin A', EMAIL.a, WHY]);
  assert.deepStrictEqual((await listDocs(`societies/${SID}/deposits`)).filter((x) => x && x.payNo === p1.payNo), []);
  const logs = (await listDocs(`societies/${SID}/log`)).filter((x) => x.action === 'Payment withdrawn');
  assert.strictEqual(logs.length, 1);
  assert.match(logs[0].details, new RegExp(`^${p1.payNo} BP-0001 R75, recorded by Admin A: ${WHY}`));

  // Another admin cannot confirm it now; the line can be recorded again.
  assert.ok(await errOf(B.call('adminDecidePayment', { sid: SID, no: p1.payNo, decision: 'confirmed' })));
  const p2 = await B.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0001', amount: 75, date: '2026-12-03', line });
  assert.notStrictEqual(p2.payNo, p1.payNo);

  // The member never reads the withdrawn one.
  const m = client();
  m.asMember((await m.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821111111', code: '1234' })).token);
  const mine = await m.read({ parent: `societies/${SID}/payments`, where: [['bp', '==', 'BP-0001']] });
  assert.deepStrictEqual(mine.docs.map((x) => x.id), [p2.payNo]);
  assert.strictEqual((await m.read({ path: `societies/${SID}/payments/${p1.payNo}` })).exists, false);

  // Cash given to an admin, still waiting: never withdrawn (the review of #324); a different admin rejects it.
  const cash = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0002', amount: 90, paidOn: '2026-12-05', method: 'Cash to an admin' });
  assert.strictEqual(await errOf(A.call('adminWithdrawPayment', { sid: SID, no: cash.payNo, why: WHY })), 'Cash and slips must be rejected by a different admin.');
  assert.strictEqual((await pay(cash.payNo)).status, 'to-check');
  await B.call('adminDecidePayment', { sid: SID, no: cash.payNo, decision: 'rejected' });

  // Once confirmed (by a different admin), the one who recorded it cannot withdraw it.
  const p3 = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0002', amount: 75, paidOn: '2026-12-04', method: 'Cash to an admin', allowDup: true });
  await B.call('adminDecidePayment', { sid: SID, no: p3.payNo, decision: 'confirmed' });
  assert.match(await errOf(A.call('adminWithdrawPayment', { sid: SID, no: p3.payNo, why: WHY })), /is confirmed\. Only a payment still waiting/);
  assert.strictEqual((await pay(p3.payNo)).status, 'confirmed');
});

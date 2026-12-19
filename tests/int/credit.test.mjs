// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Credit (for example a member who paid twice) pays the next contribution call by itself.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, PDF } from './helpers.mjs';

const SID = newSid('credit');
const A = client(), C = client(), M = client(), L = client();
const tag = SID.slice(-6);
const EMAIL = { a: `a-${tag}@test.local`, c: `c-${tag}@test.local`, l: `l-${tag}@test.local` };
const member = (bp, name, extra) => ({ bp, name, surname: 'Credittest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [{ id: 'p1', name: 'Gogo Credittest', role: 'next-of-kin', relationship: 'Mother' }], ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Credit Test Society', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [EMAIL.a] },
    [`societies/${SID}/admins/${EMAIL.a}`]: { email: EMAIL.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${EMAIL.c}`]: { email: EMAIL.c, name: 'Admin C', role: 'full' },
    [`societies/${SID}/admins/${EMAIL.l}`]: { email: EMAIL.l, name: 'Limited L', role: 'limited' },
    [`societies/${SID}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', amount: 130, items: ['REG'], status: 'confirmed' },
    [`societies/${SID}/payments/P-0002`]: { no: 'P-0002', bp: 'BP-0002', amount: 100, items: ['REG'], status: 'confirmed' },
    [`societies/${SID}/payments/P-0003`]: { no: 'P-0003', bp: 'BP-0001', amount: 65, items: ['REG'], status: 'to-check' },
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', 'One'),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', 'Two', { credit: 30 }),
    [`societies/${SID}/members/BP-0003`]: member('BP-0003', 'Three'),
    [`societies/${SID}/private/codes/members/BP-0003`]: { hash: await codeHash(SID, 'BP-0003', '1234') },
    [`societies/${SID}/private/counters`]: { nextBp: 3 },
  });
});

let callId = '';
test('credit pays the next contribution call, only when it covers it', async () => {
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); return who.call('adminActivate', {}); };
  await signIn(A, EMAIL.a); await A.call('adminAcceptPopia', { sid: SID, agree: true });
  await signIn(C, EMAIL.c); await C.call('adminAcceptPopia', { sid: SID, agree: true });
  await signIn(L, EMAIL.l); await L.call('adminAcceptPopia', { sid: SID, agree: true });
  const ask = (who, bp, amount, reason, ref) => who.call('adminAddCredit', { sid: SID, bp, amount, reason, ref });
  const decide = (who, no, decision, note) => who.call('adminCreditDecide', { sid: SID, no, decision, note });
  assert.match(await errOf(ask(L, 'BP-0001', 65, 'Paid twice', 'P-0001')), /Only full admins/);
  assert.match(await errOf(ask(A, 'BP-0001', 0, 'Paid twice', 'P-0001')), /amount/);
  assert.match(await errOf(ask(A, 'BP-0001', 65, '', 'P-0001')), /why/i);
  // Money a member paid is never added as credit: it is recorded as a payment, with its proof, and confirmed by a second admin.
  assert.match(await errOf(ask(A, 'BP-0001', 65, 'Advance payment', 'FNB 20 Nov 8841')), /Record a payment/);
  assert.match(await errOf(ask(A, 'BP-0001', 65, 'Paid R130 for the R65 registration', 'P-0001')), /recorded as a payment/);
  // Credit the member has (here put in place by the test). 2.34.0: one full admin takes some off at once, with a reason (a
  // different admin confirmed it before).
  await seed({ [`societies/${SID}/members/BP-0001`]: { credit: 85 } }, true);
  assert.match(await errOf(ask(A, 'BP-0001', -100, 'Correction')), /cannot be taken off/);
  const off = await ask(A, 'BP-0001', -20, 'Counted twice');
  assert.deepStrictEqual([off.done, off.credit, /^K-\d{4}$/.test(off.no)], [true, 65, true]);
  const k = await readDoc(`societies/${SID}/creditChanges/${off.no}`);
  assert.deepStrictEqual([k.status, k.amount, k.decidedBy, k.oneAdmin], ['confirmed', -20, 'Admin A', true]);
  assert.strictEqual((await readDoc(`societies/${SID}/members/BP-0001`)).credit, 65);
  // One asked before 2.34.0 and still waiting: any full admin decides it (turned down here, with why).
  await seed({ [`societies/${SID}/creditChanges/K-0099`]: { no: 'K-0099', bp: 'BP-0001', amount: -10, reason: 'Asked before 2.34.0', status: 'to-check', recordedBy: 'Admin A', recordedByEmail: EMAIL.a, at: new Date() } });
  assert.match(await errOf(decide(A, 'K-0099', 'rejected', '')), /why/);
  await decide(A, 'K-0099', 'rejected', 'It was right');
  assert.match(await errOf(decide(C, 'K-0099', 'confirmed')), /already dealt with/);
  assert.strictEqual((await readDoc(`societies/${SID}/members/BP-0001`)).credit, 65, 'turned down: nothing taken off');

  const { token } = await M.call('memberSignIn', { sid: SID, bp: 'BP-0003', cell: '0821230000', code: '1234' });
  M.asMember(token);
  const { requestNo } = await M.call('submitRequest', { personId: 'p1', dateOfDeath: '2026-11-18', claimant: 'Three Credittest', consent: true, file: { type: 'application/pdf', data: PDF } });
  // The same name is on the other members' family lists here (a ✗), so a second full admin approves too (2.7.0).
  const first = await A.call('adminUpdateRequest', { sid: SID, no: requestNo, status: 'approved', phoned: true, idNumber: '8001015050008', certName: 'Gogo Credittest', certNo: 'C7654321', reason: 'Checked: test family' });
  assert.ok(first.second && first.warns.some((w) => /Same name on BP-000[12]'s family list/.test(w)));
  ({ callId } = await C.call('adminUpdateRequest', { sid: SID, no: requestNo, status: 'approved' }));

  const one = await readDoc(`societies/${SID}/members/BP-0001`);
  assert.strictEqual(one.calls[callId], 'credit', 'the call is paid from credit');
  assert.strictEqual(one.credit, 0);
  const two = await readDoc(`societies/${SID}/members/BP-0002`);
  assert.strictEqual(two.credit, 30, 'credit that does not cover the call is kept');
  assert.ok(!two.calls[callId]);
  assert.ok(!(await readDoc(`societies/${SID}/members/BP-0003`)).calls[callId]);
});

test('money paid ahead while a contribution is open pays it at once, once confirmed', async () => {
  // Credit cannot be taken off to "pay" a contribution the member owes: credit pays it by itself.
  assert.match(await errOf(A.call('adminAddCredit', { sid: SID, bp: 'BP-0002', amount: -30, reason: 'To pay for current support' })), /pays open contributions by itself/);
  // R35 more that BP-0002 paid (for example the rest of an R100 slip) is recorded as a payment, paid ahead.
  const { payNo } = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0002', items: ['ADV1'], amount: 35, paidOn: '2026-11-20', method: 'Cash to an admin' });
  await C.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' });
  const two = await readDoc(`societies/${SID}/members/BP-0002`);
  assert.deepStrictEqual([two.calls[callId], two.credit], ['credit', 0], '30 + 35 covers the R65 contribution');
});

test('before anyone goes on hold, open contributions are paid from credit; a member who is short still goes on hold', async () => {
  // Credit that was never used for the open call (as with credit added before this fix), and a member who owes and has none.
  await seed({ [`societies/${SID}/members/BP-0003`]: { credit: 100 } }, true);
  await seed({ [`societies/${SID}/members/BP-0004`]: member('BP-0004', 'Four', { credit: 10 }) });
  await seed({ [`societies/${SID}/members/BP-0005`]: member('BP-0005', 'Five', { credit: 100, regFee: { status: 'unpaid', due: new Date(Date.now() + 5 * 864e5) } }) });
  await seed({ [`societies/${SID}/calls/${callId}`]: { openedAt: new Date(Date.now() - 6 * 864e5), due: new Date(Date.now() - 36e5) } }, true); // past its 5 days
  const { onHold } = await A.call('adminRunHoldCheck', { sid: SID });
  const three = await readDoc(`societies/${SID}/members/BP-0003`), four = await readDoc(`societies/${SID}/members/BP-0004`);
  assert.deepStrictEqual([three.calls[callId], three.credit, !!three.onHold], ['credit', 35, false], 'paid from credit, not on hold');
  assert.deepStrictEqual([!!four.calls[callId], four.credit, four.onHold && four.onHold.callId], [false, 10, callId], 'R10 does not cover it: on hold');
  const five = await readDoc(`societies/${SID}/members/BP-0005`);
  assert.deepStrictEqual([!!five.calls[callId], five.credit, !!five.onHold], [false, 100, false], 'registration not paid: does not owe it, credit kept, not on hold');
  assert.strictEqual(onHold, 1);
});


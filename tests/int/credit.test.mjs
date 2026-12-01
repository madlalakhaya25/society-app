// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Credit (for example a member who paid twice) pays the next contribution call by itself.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, PDF } from './helpers.mjs';

const SID = newSid('credit');
const A = client(), C = client(), M = client();
const tag = SID.slice(-6);
const EMAIL = { a: `a-${tag}@test.local`, c: `c-${tag}@test.local` };
const member = (bp, name, extra) => ({ bp, name, surname: 'Credittest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [{ id: 'p1', name: 'Gogo Credittest', role: 'next-of-kin', relationship: 'Mother' }], ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Credit Test Society', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [EMAIL.a] },
    [`societies/${SID}/admins/${EMAIL.a}`]: { email: EMAIL.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${EMAIL.c}`]: { email: EMAIL.c, name: 'Admin C', role: 'limited' },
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
  assert.match(await errOf(C.call('adminAddCredit', { sid: SID, bp: 'BP-0001', amount: 65, reason: 'Paid twice' })), /Only full admins/);
  assert.match(await errOf(A.call('adminAddCredit', { sid: SID, bp: 'BP-0001', amount: 0, reason: 'Paid twice' })), /amount/);
  assert.match(await errOf(A.call('adminAddCredit', { sid: SID, bp: 'BP-0001', amount: 65, reason: '' })), /why/i);
  assert.match(await errOf(A.call('adminAddCredit', { sid: SID, bp: 'BP-0001', amount: 65, reason: 'Paid twice' })), /payment number/);
  assert.match(await errOf(A.call('adminAddCredit', { sid: SID, bp: 'BP-0001', amount: 65, reason: 'Paid twice', ref: 'P-9999' })), /not a payment of BP-0001/);
  await A.call('adminAddCredit', { sid: SID, bp: 'BP-0001', amount: 65, reason: 'Paid twice on the bank statement', ref: 'FNB 20 Nov 8841' });
  assert.strictEqual((await readDoc(`societies/${SID}/members/BP-0001`)).credit, 65);
  assert.match(await errOf(A.call('adminAddCredit', { sid: SID, bp: 'BP-0001', amount: -100, reason: 'Correction' })), /cannot be taken off/);
  await A.call('adminAddCredit', { sid: SID, bp: 'BP-0001', amount: -20, reason: 'Counted twice' });
  assert.strictEqual((await readDoc(`societies/${SID}/members/BP-0001`)).credit, 45);
  await A.call('adminAddCredit', { sid: SID, bp: 'BP-0001', amount: 20, reason: 'Put back', ref: 'FNB 20 Nov 8841' });

  const { token } = await M.call('memberSignIn', { sid: SID, bp: 'BP-0003', cell: '0821230000', code: '1234' });
  M.asMember(token);
  const { requestNo } = await M.call('submitRequest', { personId: 'p1', dateOfDeath: '2026-11-18', claimant: 'Three Credittest', consent: true, file: { type: 'application/pdf', data: PDF } });
  ({ callId } = await A.call('adminUpdateRequest', { sid: SID, no: requestNo, status: 'approved', phoned: true, idNumber: '8001015050008', certName: 'Gogo Credittest' }));

  const one = await readDoc(`societies/${SID}/members/BP-0001`);
  assert.strictEqual(one.calls[callId], 'credit', 'the call is paid from credit');
  assert.strictEqual(one.credit, 0);
  const two = await readDoc(`societies/${SID}/members/BP-0002`);
  assert.strictEqual(two.credit, 30, 'credit that does not cover the call is kept');
  assert.ok(!two.calls[callId]);
  assert.ok(!(await readDoc(`societies/${SID}/members/BP-0003`)).calls[callId]);
});

test('credit added while a contribution is open pays it at once', async () => {
  const r = await A.call('adminAddCredit', { sid: SID, bp: 'BP-0002', amount: 35, reason: 'Paid in advance at the bank', ref: 'FNB 30 Nov 1200' });
  assert.deepStrictEqual(r.usedFor, [callId]);
  const two = await readDoc(`societies/${SID}/members/BP-0002`);
  assert.deepStrictEqual([two.calls[callId], two.credit], ['credit', 0], '30 + 35 covers the R65 contribution');
});

test('before anyone goes on hold, open contributions are paid from credit; a member who is short still goes on hold', async () => {
  // Credit that was never used for the open call (as with credit added before this fix), and a member who owes and has none.
  await seed({ [`societies/${SID}/members/BP-0003`]: { credit: 100 } }, true);
  await seed({ [`societies/${SID}/members/BP-0004`]: member('BP-0004', 'Four', { credit: 10 }) });
  await seed({ [`societies/${SID}/members/BP-0005`]: member('BP-0005', 'Five', { credit: 100, regFee: { status: 'unpaid', due: new Date(Date.now() + 5 * 864e5) } }) });
  await seed({ [`societies/${SID}/calls/${callId}`]: { due: new Date(Date.now() - 36e5) } }, true);
  const { onHold } = await A.call('adminRunHoldCheck', { sid: SID });
  const three = await readDoc(`societies/${SID}/members/BP-0003`), four = await readDoc(`societies/${SID}/members/BP-0004`);
  assert.deepStrictEqual([three.calls[callId], three.credit, !!three.onHold], ['credit', 35, false], 'paid from credit, not on hold');
  assert.deepStrictEqual([!!four.calls[callId], four.credit, four.onHold && four.onHold.callId], [false, 10, callId], 'R10 does not cover it: on hold');
  const five = await readDoc(`societies/${SID}/members/BP-0005`);
  assert.deepStrictEqual([!!five.calls[callId], five.credit, !!five.onHold], [false, 100, false], 'registration not paid: does not owe it, credit kept, not on hold');
  assert.strictEqual(onHold, 1);
});


// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Paying contributions in advance: up to 6 are held as credit once an admin confirms.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, freshPdf, bothReal } from './helpers.mjs';

const SID = newSid('adv');
const E = `a-${SID.slice(-6)}@test.local`;
const A = client(), M = client();
const pay = (n, amount) => M.call('submitPayment', { items: ['ADV' + n], amount, paidOn: '2026-11-23', method: 'EFT', file: freshPdf() });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Advance Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E] },
    [`societies/${SID}/admins/${E}`]: { email: E, name: 'Admin A', role: 'full' },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'One', surname: 'Advtest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`societies/${SID}/private/counters`]: { nextPay: 0 },
  });
});

test('advance payments become credit, never more than 6 contributions at once', async () => {
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '1234' })).token);
  A.asAdmin(await adminToken(E)); await A.call('adminActivate', {}); await A.call('adminAcceptPopia', { sid: SID, agree: true });
  assert.match(await errOf(pay(7, 525)), /Please tick|at most/);
  const p1 = await pay(3, 225);
  assert.match(await errOf(pay(4, 300)), /at most 6/);   // 3 waiting + 4 > 6
  await A.call('adminDecidePayment', { sid: SID, no: p1.payNo, decision: 'confirmed' });
  assert.strictEqual((await readDoc(`societies/${SID}/members/BP-0001`)).credit, 225);
  assert.match(await errOf(pay(4, 300)), /at most 6/);   // 3 held + 4 > 6
  const p2 = await pay(3, 225);
  // R225 paid ahead again, the same day: saved and held until an admin says why both are real, with the bank line (2.6.0).
  assert.strictEqual(p2.held, true);
  assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no: p2.payNo, decision: 'confirmed' })), /becomes paid ahead within 3 days/);
  await bothReal(A, SID, p2.payNo, '23/11/2026 BP0001 ONE 225.00');
  await A.call('adminDecidePayment', { sid: SID, no: p2.payNo, decision: 'confirmed' });
  assert.strictEqual((await readDoc(`societies/${SID}/members/BP-0001`)).credit, 450);
  assert.match(await errOf(pay(1, 75)), /at most 6/);
});

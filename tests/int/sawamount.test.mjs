// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.126.0: the admin page sends the amount that stood on its slide (sawAmount). Corrected meanwhile by another admin, the payment is
// neither confirmed nor rejected, alone or with several; a page that sends no amount works as before. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('sawamt'), tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const A = client(), B = client();
const doc = (p) => readDoc(`societies/${SID}/${p}`);
const bp = (n) => `BP-00${String(n).padStart(2, '0')}`, no = (n) => `P-09${String(n).padStart(2, '0')}`;

test.before(async () => {
  const docs = {
    [`societies/${SID}`]: { name: 'Saw Amount Test', regFee: 65, levy: 75, maxMembers: 20, popiaVersion: '2026-11', owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'Made Up One', openedAt: new Date(Date.now() - 864e5), due: new Date(Date.now() + 4 * 864e5) },
    [`societies/${SID}/private/counters`]: { nextPay: 950 },
  };
  for (let n = 1; n <= 5; n++) {
    docs[`societies/${SID}/members/${bp(n)}`] = { bp: bp(n), name: `Member${n}`, surname: 'Sawtest', cell: `08212380${String(n).padStart(2, '0')}`, status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] };
    docs[`societies/${SID}/payments/${no(n)}`] = { no: no(n), bp: bp(n), member: `Member${n} Sawtest`, amount: 75, items: ['L-0001'], plan: { paid: ['L-0001'], credit: 0 }, status: 'to-check', paidOn: new Date().toISOString().slice(0, 10), method: 'EFT', receivedAt: new Date(), recordedBy: 'member' };
  }
  await seed(docs);
  for (const [who, email] of [[A, E.a], [B, E.b]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  // Corrected after Admin A opened the list.
  await seed({ [`societies/${SID}/payments/${no(1)}`]: { amount: 150 }, [`societies/${SID}/payments/${no(2)}`]: { amount: 65 } }, true);
});

test('a changed amount: refused with the new one, and nothing moved', async () => {
  for (const decision of ['confirmed', 'rejected']) {
    assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no: no(1), decision, memberWhy: decision === 'rejected' ? 'bank' : undefined, sawAmount: 75 })), new RegExp(`The amount of ${no(1)} changed to R150\\. Look at it again\\.`));
  }
  assert.strictEqual((await doc(`payments/${no(1)}`)).status, 'to-check');
  assert.deepStrictEqual((await doc(`members/${bp(1)}`)).calls, {});
  assert.ok(!(await doc(`ledger/pay-${no(1)}`)), 'nothing in the money book');
});

test('the amount as it is now, or none (an older page): confirmed', async () => {
  await A.call('adminDecidePayment', { sid: SID, no: no(1), decision: 'confirmed', sawAmount: 150 });
  await B.call('adminDecidePayment', { sid: SID, no: no(3), decision: 'confirmed' });
  assert.deepStrictEqual([(await doc(`payments/${no(1)}`)).status, (await doc(`payments/${no(3)}`)).status], ['confirmed', 'confirmed']);
});

test('several rejected together: the changed one stays, the others are rejected', async () => {
  const r = await A.call('adminRejectPayments', { sid: SID, nos: [no(2), no(4), no(5)], amounts: { [no(2)]: 75, [no(4)]: 75 }, memberWhy: 'bank' });
  assert.deepStrictEqual(r.results.map((x) => x.ok), [false, true, true]);
  assert.match(r.results[0].error, /changed to R65\. Look at it again\./);
  assert.deepStrictEqual([(await doc(`payments/${no(2)}`)).status, (await doc(`payments/${no(4)}`)).status], ['to-check', 'rejected']);
});

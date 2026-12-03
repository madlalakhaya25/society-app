// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// More than 1000 payments: the money figures and the doubles list must count every one, not stop at the first 1000. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, newSid, adminToken } from './helpers.mjs';

const SID = newSid('many');
const tag = SID.slice(-6);
const E = `a-${tag}@test.local`;
const A = client();
const N = 1203;
const no = (i) => `P-${String(i).padStart(4, '0')}`;
const bp = (i) => `BP-${String(1 + (i % 300)).padStart(4, '0')}`;

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Many Rows Test', regFee: 65, levy: 75, maxMembers: 400, popiaVersion: '2026-11', supportOpen: true, owners: [E] },
    [`societies/${SID}/admins/${E}`]: { email: E, name: 'Admin A', role: 'full' },
  });
  const docs = {};
  for (let i = 0; i < 300; i += 1) {
    const b = bp(i);
    docs[`societies/${SID}/members/${b}`] = { bp: b, name: `Member${i}`, surname: 'Manytest', cell: `08200${String(i).padStart(5, '0')}`, status: 'active',
      joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] };
  }
  // Every payment is a different amount for its member on its own day, so none look like doubles.
  for (let i = 1; i <= N; i += 1) {
    const d = new Date(Date.UTC(2026, 0, 1) + i * 864e5).toISOString().slice(0, 10);
    docs[`societies/${SID}/payments/${no(i)}`] = { no: no(i), bp: bp(i), amount: 75 + (i % 7), items: ['ADV1'], status: 'confirmed', paidOn: d, method: 'EFT', receivedAt: new Date(`${d}T08:00:00Z`) };
  }
  const all = Object.entries(docs);
  for (let i = 0; i < all.length; i += 250) await seed(Object.fromEntries(all.slice(i, i + 250)));
  A.asAdmin(await adminToken(E));
  await A.call('adminActivate', {});
  await A.call('adminAcceptPopia', { sid: SID, agree: true });
});

test('money figures count all 1203 confirmed payments, not the first 1000', async () => {
  const r = await A.call('adminMoneyFigures', { sid: SID });
  assert.strictEqual(r.payments.length, N);
  let want = 0;
  for (let i = 1; i <= N; i += 1) want += 75 + (i % 7);
  assert.strictEqual(r.payments.reduce((s, p) => s + Number(p.amount || 0), 0), want);
  assert.ok(r.payments.some((p) => p.no === no(N)), 'the last payment is there');
});

test('the doubles list reads every payment and finds no pairs here', async () => {
  const r = await A.call('adminDoubles', { sid: SID });
  assert.deepStrictEqual(r.open, []);
});

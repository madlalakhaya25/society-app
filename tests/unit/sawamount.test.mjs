// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.126.0: a decision belongs to a payment number and the amount the admin saw. The page sends the amount that stood on its slide
// (sawAmount), and the server refuses a confirm or a reject of a payment that has another amount by then, inside the same save. A page
// that sends none works as before. Real actions on the small in-memory store; every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminRejectPayments, bulkRejectPlan } from '../../supabase/functions/api/lib/adminrejectmany.js';

const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY);
const as = (data) => ({ auth: { uid: 'two', token: { email: 'two@test.local', email_verified: true } }, data: { sid: 'demo', ...data } });
const mem = (bp) => ({ bp, name: 'Made', surname: 'Up', cell: '0710000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog: [], family: [] });
const pay = (no, bp, amount) => ({ no, bp, member: 'Made Up', amount, items: ['L-0001'], status: 'to-check', receivedAt: ago(1), paidOn: ago(1).toISOString().slice(0, 10), recordedBy: 'one@test.local' });
let docs;
test.beforeEach(() => {
  docs = { [S]: { levy: 75, payout: 15000, popiaVersion: '1' }, [`${S}/calls/L-0001`]: { id: 'L-0001', open: true, amount: 75, person: 'Test One', openedAt: ago(2), due: new Date(Date.now() + 3 * DAY) },
    [`${S}/admins/two@test.local`]: { name: 'Admin two', email: 'two@test.local', role: 'full', popia: { version: '1', acceptedAt: ago(30) } } };
  for (const [n, amount] of [[1, 150], [2, 75], [3, 75]]) { docs[`${S}/members/BP-000${n}`] = mem(`BP-000${n}`); docs[`${S}/payments/P-000${n}`] = pay(`P-000${n}`, `BP-000${n}`, amount); }
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {} };
});
const status = (n) => docs[`${S}/payments/P-000${n}`].status;
const WORDS = { message: 'The amount of P-0001 changed to R150. Look at it again.' };

test('another amount than the one the admin saw: not confirmed, not rejected, and nothing at all is written', async () => {
  const was = structuredClone(docs);
  for (const decision of ['confirmed', 'rejected']) {
    await assert.rejects(adminDecidePayment(as({ no: 'P-0001', decision, sawAmount: 75, ...(decision === 'rejected' ? { memberWhy: 'bank' } : {}) })), WORDS, decision);
    assert.deepStrictEqual(docs, was, decision);
  }
  await assert.rejects(adminDecidePayment(as({ no: 'P-0001', decision: 'confirmed', sawAmount: 0 })), WORDS, 'nought is an amount too');
});

test('the amount is read in the save itself: one corrected after the first read of the payment counts', async () => {
  const base = env.db;
  env.db = { ...base, runTransaction: (fn) => { docs[`${S}/payments/P-0002`].amount = 150; return base.runTransaction(fn); } };
  await assert.rejects(adminDecidePayment(as({ no: 'P-0002', decision: 'confirmed', sawAmount: 75 })), /The amount of P-0002 changed to R150\. Look at it again\./);
  assert.strictEqual(status(2), 'to-check');
});

test('the same amount goes through, and so does an older page that sends none', async () => {
  await adminDecidePayment(as({ no: 'P-0001', decision: 'confirmed', sawAmount: 150 }));
  await adminDecidePayment(as({ no: 'P-0002', decision: 'confirmed' }));
  await adminDecidePayment(as({ no: 'P-0003', decision: 'rejected', memberWhy: 'bank', sawAmount: '75.00' }));
  assert.deepStrictEqual([1, 2, 3].map(status), ['confirmed', 'confirmed', 'rejected']);
});

test('Reject Several: the amount beside each tick; the changed one stays and says why, the others are done', async () => {
  const r = await adminRejectPayments(as({ nos: ['P-0001', 'P-0002', 'P-0003'], amounts: { 'P-0001': 75, 'P-0002': 75 }, memberWhy: 'bank' }));
  assert.deepStrictEqual(r.results, [{ key: 'P-0001', ok: false, error: WORDS.message }, { key: 'P-0002', ok: true }, { key: 'P-0003', ok: true }]);
  assert.deepStrictEqual([1, 2, 3].map(status), ['to-check', 'rejected', 'rejected']);
  assert.deepStrictEqual(bulkRejectPlan({ nos: ['P-0001', 'P-0002'], amounts: { 'P-0001': 75 }, memberWhy: 'bank' }).rows, [{ no: 'P-0001', note: '', sawAmount: 75 }, { no: 'P-0002', note: '' }]);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// "Read the proof": amounts, BP references and dates found in proof-of-payment text, and whether they match the payment. Made-up text only.
import test from 'node:test';
import assert from 'node:assert';
import { factsFrom, compare } from '../../web/admin/proofread.js';

test('a banking-app PDF: amount with cents, reference and an ISO date', () => {
  const f = factsFrom('Payment Notification\nDate: 2026-11-25 09:12\nAmount: R150.00\nBeneficiary reference: BP-0101\nSample Bank');
  assert.deepStrictEqual(f, { amounts: [150], refs: ['BP-0101'], dates: ['2026-11-25'], times: ['09:12'], ref: 'BP-0101' });
  assert.deepStrictEqual(compare(f, { amount: 150, bp: 'BP-0101', paidOn: '2026-11-25' }), { amount: 'ok', ref: 'ok', date: 'ok' });
});
test('a photo read badly: spaces, a comma for cents, "bp 101", a written date', () => {
  const f = factsFrom('PROOF OF PAYMENT\n25 Nov 2026\nAMOUNT ZAR 1 050,00\nREF bp 101 lerato');
  assert.deepStrictEqual(f, { amounts: [1050], refs: ['BP-0101'], dates: ['2026-11-25'], times: [], ref: 'bp 101 lerato' });
});
test('day/month/year dates and a reference without the dash', () => {
  assert.deepStrictEqual(factsFrom('Paid 25/11/2026 R75 BP0252').dates, ['2026-11-25']);
  assert.deepStrictEqual(factsFrom('Paid 25/11/2026 R75 BP0252').refs, ['BP-0252']);
});
test('differences are shown, and nothing found says so', () => {
  const f = factsFrom('Amount R140.00 Reference BP-0102 2026-11-24');
  assert.deepStrictEqual(compare(f, { amount: 150, bp: 'BP-0101', paidOn: '2026-11-25' }), { amount: 'differs', ref: 'differs', date: 'differs' });
  assert.deepStrictEqual(compare(factsFrom('a blurred picture'), { amount: 150, bp: 'BP-0101', paidOn: '2026-11-25' }), { amount: 'none', ref: 'none', date: 'none' });
});
test('account and phone numbers are not taken as amounts or references', () => {
  const f = factsFrom('Account 1234567890 Cell 0721234567 Branch 470010');
  assert.deepStrictEqual([f.amounts, f.refs], [[], []]);
});

test('the time and the reference the payer typed are read too', () => {
  const f = factsFrom('Payment Notification\nDate: 2026-12-01 14:32\nAmount: R75.00\nBeneficiary reference: X Zikizela\nSample Bank');
  assert.deepStrictEqual(f.times, ['14:32']);
  assert.strictEqual(f.ref, 'X Zikizela');
  assert.strictEqual(factsFrom('Reference: BP0252\nR75').ref, 'BP0252');
  assert.deepStrictEqual(factsFrom('R75 paid').times, []);
});

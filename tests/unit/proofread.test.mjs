// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// "Read the proof": amounts, BP references and dates found in proof-of-payment text, and whether they match the payment. Made-up text only.
import test from 'node:test';
import assert from 'node:assert';
import { factsFrom, compare } from '../../web/admin/proofread.js';

test('a banking-app PDF: amount with cents, reference and an ISO date', () => {
  const f = factsFrom('Payment Notification\nDate: 2026-11-25 09:12\nAmount: R150.00\nBeneficiary reference: BP-0101\nSample Bank');
  assert.deepStrictEqual(f, { amounts: [150], refs: ['BP-0101'], dates: ['2026-11-25'], times: ['09:12'], ref: 'BP-0101', accounts: [], kind: '', time: '09:12' });
  assert.deepStrictEqual(compare(f, { amount: 150, bp: 'BP-0101', paidOn: '2026-11-25' }), { amount: 'ok', ref: 'ok', date: 'ok' });
});
test('a photo read badly: spaces, a comma for cents, "bp 101", a written date', () => {
  const f = factsFrom('PROOF OF PAYMENT\n25 Nov 2026\nAMOUNT ZAR 1 050,00\nREF bp 101 lerato');
  assert.deepStrictEqual(f, { amounts: [1050], refs: ['BP-0101'], dates: ['2026-11-25'], times: [], ref: 'bp 101 lerato', accounts: [], kind: '', time: '' });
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

// Which member a slip is from ("Record proofs"). Made-up members.
import { membersOn } from '../../web/admin/proofread.js';
const ROSTER = [
  { bp: 'BP-0101', n: 'Lerato', s: 'Mokoena', c: '0821230000', st: 'active' },
  { bp: 'BP-0102', n: 'Thabo', s: 'Mokoena', c: '0821230001', st: 'active' },
  { bp: 'BP-0103', n: 'Nomsa', s: 'Dlamini', c: '0731112222', st: 'active' },
  { bp: 'BP-0104', n: 'Sipho', s: 'Khumalo', c: '0791112222', st: 'left' },
];
const on = (text) => membersOn(text, ROSTER, 'Sample Burial Society');
test('the BP number on the slip is the member', () => {
  assert.deepStrictEqual(on('Paid R75 ref BP0103'), { list: [{ bp: 'BP-0103', why: 'BP number on the slip', sure: true }], sure: true });
});
test('a cellphone number on the slip, also written +27', () => {
  assert.deepStrictEqual(on('From +27 73 111 2222 R150').list.map((x) => x.bp), ['BP-0103']);
  assert.deepStrictEqual(on('From 073 111 2222').list.map((x) => x.bp), ['BP-0103']);
  assert.deepStrictEqual(on('From 27731112222 R150').list.map((x) => x.bp), ['BP-0103']);
  assert.deepStrictEqual(on('Cell 0821230001').list[0], { bp: 'BP-0102', why: 'cellphone number on the slip', sure: true });
});
test('name and surname, or initial and surname, either way round', () => {
  assert.deepStrictEqual(on('Reference: Nomsa Dlamini R75').list, [{ bp: 'BP-0103', why: 'name and surname on the slip', sure: true }]);
  assert.strictEqual(on('Reference: N DLAMINI').list[0].why, 'initial and surname on the slip');
  assert.strictEqual(on('Reference: N. Dlamini').sure, true);
  assert.deepStrictEqual(on('MOKOENA T R150').list.map((x) => [x.bp, x.sure]), [['BP-0102', true], ['BP-0101', false]]);
});
test('only a surname shared by two members: both suggested, neither sure', () => {
  const r = on('Payment from MOKOENA R75');
  assert.deepStrictEqual(r.list.map((x) => x.bp), ['BP-0101', 'BP-0102']); assert.strictEqual(r.sure, false);
});
test('nothing found, members who left and the society\'s own name are not suggested', () => {
  assert.deepStrictEqual(on('You paid R500.00 to SAMPLE BURIAL SOCIETY'), { list: [], sure: false });
  assert.deepStrictEqual(on('Sipho Khumalo R75').list, []);
  assert.strictEqual(on('E Mokoena R75').list.every((x) => !x.sure), true, 'an initial that fits nobody is not sure');
});

test('slipNote: the amount on the slip against the payment', async () => {
  const { slipNote } = await import('../../web/admin/proofread.js');
  assert.strictEqual(slipNote({ amounts: [75] }, { amount: 75 }), '');
  assert.strictEqual(slipNote({ amounts: [] }, { amount: 75 }), '', 'nothing read: no warning');
  assert.strictEqual(slipNote(null, { amount: 75 }), '');
  assert.strictEqual(slipNote({ amounts: [2, 75] }, { amount: 75 }), '', 'any amount on the slip may match');
  assert.strictEqual(slipNote({ amounts: [75] }, { amount: 150 }), 'Slip shows R75, payment is R150.');
  assert.strictEqual(slipNote({ amounts: [150] }, { amount: 75 }), 'Slip shows R150, payment is R75 (part of it?).');
});

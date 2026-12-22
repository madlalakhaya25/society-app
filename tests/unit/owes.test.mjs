// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.32.0: the "Owes now" line on a member's admin page (web/admin/owes.js), from adminOwed's answer. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { owesLine, refundOwes } from '../../web/admin/owes.js';
import { fmtDay } from '../../web/admin/fmt.js';

const NOW = new Date('2026-12-19T10:00:00+02:00');

test('one open contribution: the amount, the contribution and its due day', () => {
  const due = '2026-12-21T15:00:00+02:00';
  assert.deepStrictEqual(owesLine({ owed: [{ no: 'L-0007', amount: 75, due }], waiting: [] }, NOW), { text: `Owes R75 now (L-0007, due ${fmtDay(due, 'en-ZA', NOW)})`, paid: false });
});

test('the joining fee and a contribution: added up, oldest first, and the joining fee by its name', () => {
  const r = owesLine({ owed: [{ no: 'REG', amount: 65 }, { no: 'L-0007', amount: 75, due: { $date: '2026-12-21T13:00:00Z' } }], waiting: [] }, NOW);
  assert.strictEqual(r.text, 'Owes R140 now (joining fee, L-0007)', 'the date is the first item\'s, and the fee has none');
  assert.ok(!/registration/i.test(r.text));
});

test('nothing owed: All paid, and a payment waiting for a check is never hidden', () => {
  assert.deepStrictEqual(owesLine({ owed: [], waiting: [] }), { text: 'All paid', paid: true });
  assert.deepStrictEqual(owesLine({ owed: [{ no: 'L-0007', amount: 0 }], waiting: [{ no: 'P-0101', amount: 75 }] }), { text: 'All paid · R75 waiting for a check', paid: true });
  assert.strictEqual(owesLine({ owed: [{ no: 'L-0008', amount: 5 }], waiting: [{ no: 'P-0102', amount: 70 }] }).text, 'Owes R5 now (L-0008) · R70 waiting for a check');
});

test('no answer from the server: no line', () => {
  assert.strictEqual(owesLine(null), null);
  assert.strictEqual(owesLine({}), null);
});

test('2.55.2: giving back credit: what the member was kept owing from closed contributions, less what was part paid', () => {
  const m = { credit: 150, calls: { 'L-0003': 'credit' }, part: { 'L-0002': 25 }, arrears: { 'L-0001': { amount: 75 }, 'L-0002': { amount: 75 }, 'L-0003': { amount: 75 } } };
  assert.strictEqual(refundOwes(m), 'Kept owing when they closed: R125 (L-0001, L-0002). It is not taken off the credit here.', 'L-0003 is paid');
  assert.strictEqual(refundOwes({ credit: 150 }), '');
  assert.strictEqual(refundOwes({ credit: 150, calls: { 'L-0001': 'paid' }, arrears: { 'L-0001': { amount: 75 } } }), '');
  assert.strictEqual(refundOwes(null), '');
});

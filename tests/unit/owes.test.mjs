// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// What a member owes now on their admin page, from adminOwed's answer (2.32.0; the Contributions row of the name card, memberstate.js,
// since 2.124.0), and what is kept back from a credit (owes.js). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { refundOwes } from '../../web/admin/owes.js';
import { contribRow } from '../../web/admin/memberstate.js';
import { fmtDay } from '../../web/admin/fmt.js';

const NOW = Date.parse('2026-12-19T10:00:00+02:00'), M = { status: 'active' };
const owes = (info, m = M) => contribRow(m, info, NOW);

test('one open contribution: the amount, the contribution and its due day', () => {
  const due = '2026-12-21T15:00:00+02:00', r = owes({ owed: [{ no: 'L-0007', amount: 75, due }], waiting: [] });
  assert.deepStrictEqual([r.value, r.small, r.tone, r.late], ['Owes R75', `L-0007, due ${fmtDay(due, 'en-ZA', new Date(NOW))}`, 'owe', false]);
});

test('the joining fee is not counted twice: it has its own row, and the contribution keeps its own date', () => {
  const r = owes({ owed: [{ no: 'REG', amount: 65 }, { no: 'L-0007', amount: 75, due: { $date: '2026-12-21T13:00:00Z' } }], waiting: [] });
  assert.strictEqual(r.value, 'Owes R75'); assert.match(r.small, /^L-0007, due /); assert.doesNotMatch(r.value + r.small, /registration|REG/i);
  assert.strictEqual(owes({ owed: [{ no: 'L-0006', amount: 75 }, { no: 'L-0007', amount: 75 }], waiting: [] }).small, 'L-0006 and L-0007');
});

test('late: in red, since the first day, also a contribution that closed; not while it has extra time', () => {
  const late = owes({ owed: [{ no: 'L-0007', amount: 75, due: '2026-12-15T12:00:00+02:00' }, { no: 'L-0008', amount: 75, due: '2026-12-22T12:00:00+02:00' }], waiting: [] });
  assert.deepStrictEqual([late.value, late.small, late.tone, late.late], ['Owes R150', 'L-0007 and L-0008, late since 15 Dec', 'bad', true]);
  const kept = { ...M, arrears: { 'L-0005': { amount: 75 } } }, one = { owed: [{ no: 'L-0005', amount: 75 }], waiting: [] };
  assert.strictEqual(owes(one, kept).late, true);
  assert.strictEqual(owes(one, { ...M, arrears: { 'L-0005': { amount: 75, extraUntil: '2026-12-22T12:00:00+02:00' } } }).late, false);
  assert.strictEqual(owes({ owed: [{ no: 'L-0007', amount: 75, due: '2026-12-15T12:00:00+02:00' }], waiting: [] }, { ...M, extra: { 'L-0007': { until: '2026-12-20T12:00:00+02:00' } } }).late, false);
  assert.strictEqual(owes({ owed: [{ no: 'L-0007', amount: 75 }], waiting: [] }, { ...M, onHold: { since: '2026-12-16', callId: 'L-0007' } }).late, true);
});

test('nothing owed: All Paid only when an admin has confirmed the money; a payment waiting for a check is never hidden', () => {
  const none = owes({ owed: [], waiting: [] }); assert.deepStrictEqual([none.value, none.small, none.tone], ['All Paid', '', 'ok']);
  const sent = owes({ owed: [{ no: 'L-0007', amount: 0 }], waiting: [{ no: 'P-0101', amount: 75, items: ['L-0007'] }] });
  assert.deepStrictEqual([sent.value, sent.small, sent.tone], ['Waiting for a Check', 'R75 sent and not confirmed yet.', 'wait']);
  const ahead = owes({ owed: [], credit: 75, waiting: [{ no: 'P-0101', amount: 75, items: ['ADV1'] }] });
  assert.deepStrictEqual([ahead.value, ahead.small], ['All Paid', 'R75 paid ahead. R75 sent, waiting for a check.'], 'money sent only to pay ahead: nothing is owed');
  assert.strictEqual(owes({ owed: [{ no: 'L-0008', amount: 5 }], waiting: [{ no: 'P-0102', amount: 70, items: ['L-0008'] }] }).small, 'L-0008. R70 sent, waiting for a check.');
});

test('no answer yet is quiet, and no answer from the server says so: never paid, never a colour that says well', () => {
  const wait = owes(undefined); assert.deepStrictEqual([wait.value, wait.tone, wait.busy], ['Checking…', 'mut', true]);
  for (const bad of [null, {}, { owed: 'x' }]) { const r = owes(bad); assert.deepStrictEqual([r.value, r.tone, r.failed], ['Could Not Load', 'mut', true]); }
});

test('2.55.2: giving back credit: what the member was kept owing from closed contributions, less what was part paid', () => {
  const m = { credit: 150, calls: { 'L-0003': 'credit' }, part: { 'L-0002': 25 }, arrears: { 'L-0001': { amount: 75 }, 'L-0002': { amount: 75 }, 'L-0003': { amount: 75 } } };
  assert.strictEqual(refundOwes(m), 'Kept owing when they closed: R125 (L-0001, L-0002). It is kept back from the credit.', 'L-0003 is paid');
  assert.strictEqual(refundOwes({ credit: 150 }), '');
  assert.strictEqual(refundOwes({ credit: 150, calls: { 'L-0001': 'paid' }, arrears: { 'L-0001': { amount: 75 } } }), '');
  assert.strictEqual(refundOwes(null), '');
});

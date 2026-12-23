// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.56.0, Bank vs app: which money-in bank line is which payment (tiematch.js). Certain only when the amount, the dates and the BP
// number (or a payer the admins linked) agree and nothing else fits on either side; everything else is likely, for two admins.
// All references, numbers and names are invented.
import test from 'node:test';
import assert from 'node:assert';
import { tieMatch, whoOf } from '../../supabase/functions/api/lib/tiematch.js';
import { bpIn } from '../../supabase/functions/api/lib/reconcile.js';
import { bpIn as siteBpIn } from '../../web/admin/reconcile.js';

let n = 0;
const L = (d, amount, desc) => ({ key: `L${String(++n).padStart(16, '0')}`, d, in: amount, desc });
const P = (no, bp, amount, paidOn, more = {}) => ({ no, bp, amount, paidOn, method: 'EFT', ...more });

test('certain: same amount, 3 days or less, the BP number, and the only pair on both sides', () => {
  const l = L('2026-12-05', 75, 'PAYMENT RECEIVED BP0042 INVENTED'), p = P('P-0001', 'BP-0042', 75, '2026-12-02');
  const r = tieMatch({ lines: [l], pays: [p] });
  assert.deepStrictEqual(r.certain.map((t) => [t.keys, t.payNos, t.strong]), [[[l.key], ['P-0001'], true]]);
  assert.match(r.certain[0].why, /^Same amount, 3 days apart, the BP number in the reference$/);
  // 4 days apart: likely, not certain.
  const far = tieMatch({ lines: [l], pays: [{ ...p, paidOn: '2026-12-01' }] });
  assert.deepStrictEqual([far.certain.length, far.likely.length], [0, 1]);
  // 8 days apart: nothing.
  assert.deepStrictEqual(tieMatch({ lines: [l], pays: [{ ...p, paidOn: '2026-11-27' }] }).likely.length, 0);
});

test('"Bpoo42" (letter o) is BP-0042, on the server and in the money check on the phone', () => {
  assert.deepStrictEqual(whoOf('IMMEDIATE PAYMENT Bpoo42 INVENTED').bps, ['BP-0042']);
  const r = tieMatch({ lines: [L('2026-12-05', 75, 'IMMEDIATE PAYMENT Bpoo42')], pays: [P('P-0002', 'BP-0042', 75, '2026-12-05')] });
  assert.strictEqual(r.certain.length, 1);
  assert.deepStrictEqual([bpIn('Payment Bpoo42'), siteBpIn('Payment Bpoo42'), bpIn('BP 0042'), bpIn('Bp o42')], [42, 42, 42, 42]);
});

test('certain only when unique: two payments, two lines or a payment waiting for a check that could fit make it likely', () => {
  const l = L('2026-12-05', 75, 'PAYMENT RECEIVED BP0042');
  const a = P('P-0003', 'BP-0042', 75, '2026-12-05'), b = P('P-0004', 'BP-0042', 75, '2026-12-06');
  let r = tieMatch({ lines: [l], pays: [a, b] });
  assert.deepStrictEqual([r.certain.length, r.likely.map((t) => t.payNos)], [0, [['P-0003']]], 'two payments could be the line: the closer one, as likely');
  const l2 = L('2026-12-06', 75, 'PAYMENT RECEIVED BP0042');
  r = tieMatch({ lines: [l, l2], pays: [a] });
  assert.deepStrictEqual([r.certain.length, r.likely.length], [0, 1], 'two lines could be the payment');
  r = tieMatch({ lines: [l], pays: [a], waiting: [P('P-0005', 'BP-0042', 75, '2026-12-05')] });
  assert.deepStrictEqual([r.certain.length, r.likely.length + r.waiting.length], [0, 1], 'a payment waiting for a check could be it');
});

test("a payer the admins linked counts; a family member's BP number with the same payer is only likely", () => {
  const payers = [{ id: 'PY-0001', names: ['T INVENTED'], pays: ['BP-0012', 'BP-0013'] }];
  const l = L('2026-12-05', 75, 'PAYMENT RECEIVED T INVENTED');
  // No BP number, and the payer pays for two members: only the one with a payment fits, so it is certain.
  let r = tieMatch({ lines: [l], pays: [P('P-0006', 'BP-0013', 75, '2026-12-05')], payers });
  assert.deepStrictEqual([r.certain.length, r.certain[0] && r.certain[0].why], [1, 'Same amount, 0 days apart, a payer the admins linked to this member']);
  // The reference names BP-0012, the payment is BP-0013's: a family member's number, likely only.
  r = tieMatch({ lines: [L('2026-12-05', 75, 'PAYMENT RECEIVED BP0012 T INVENTED')], pays: [P('P-0007', 'BP-0013', 75, '2026-12-05')], payers });
  assert.deepStrictEqual([r.certain.length, r.likely.length, r.likely[0].why], [0, 1, 'Same amount, 0 days apart, a BP number the same payer also pays for']);
});

test('R5 more on a cash deposit is certain; R5 more on a transfer, or R5 less, is likely', () => {
  const p = P('P-0008', 'BP-0021', 75, '2026-12-05');
  assert.strictEqual(tieMatch({ lines: [L('2026-12-05', 80, 'CASH DEPOSIT BP0021 TOWN')], pays: [p] }).certain.length, 1);
  assert.match(tieMatch({ lines: [L('2026-12-05', 80, 'CASH DEPOSIT BP0021 TOWN')], pays: [p] }).certain[0].why, /R5 for the cash deposit/);
  for (const [amount, desc] of [[80, 'PAYMENT RECEIVED BP0021'], [70, 'CASH DEPOSIT BP0021']]) {
    const r = tieMatch({ lines: [L('2026-12-05', amount, desc)], pays: [p] });
    assert.deepStrictEqual([r.certain.length, r.likely.length], [0, 1], `${amount} ${desc}`);
  }
});

test('likely by name or by the slip; the same amount on the same day only is shown but never ticked by itself', () => {
  const people = [{ bp: 'BP-0031', n: 'Nomsa', s: 'Inventedname' }];
  let r = tieMatch({ lines: [L('2026-12-05', 75, 'PAYMENT RECEIVED N INVENTEDNAME')], pays: [P('P-0009', 'BP-0031', 75, '2026-12-08')], people });
  assert.deepStrictEqual([r.certain.length, r.likely.length, r.likely[0].strong], [0, 1, true]);
  r = tieMatch({ lines: [L('2026-12-05', 75, 'PAYMENT RECEIVED MADEUP REF')], pays: [P('P-0010', 'BP-0032', 75, '2026-12-06', { bankRef: 'Madeup Ref' })] });
  assert.match(r.likely[0].why, /the name or reference on the slip/);
  r = tieMatch({ lines: [L('2026-12-05', 75, 'PAYMENT RECEIVED SOMEONE')], pays: [P('P-0011', 'BP-0033', 75, '2026-12-05')] });
  assert.deepStrictEqual([r.likely.length, r.likely[0].strong, r.likely[0].why], [1, false, 'Same amount, 0 days apart, only the same amount on the same day']);
});

test('±3 days certain, ±7 days likely', () => {
  for (const [paidOn, want] of [['2026-12-02', 'certain'], ['2026-12-08', 'certain'], ['2026-12-09', 'likely'], ['2026-11-28', 'likely'], ['2026-11-27', 'none']]) {
    const r = tieMatch({ lines: [L('2026-12-05', 75, 'BP0044')], pays: [P('P-0012', 'BP-0044', 75, paidOn)] });
    assert.strictEqual(r.certain.length ? 'certain' : r.likely.length ? 'likely' : 'none', want, paidOn);
  }
});

test('one line split across members is suggested; up to 4 lines of one member are grouped into one payment', () => {
  let r = tieMatch({ lines: [L('2026-12-05', 150, 'PAYMENT RECEIVED BP0051 BP0052')], pays: [P('P-0013', 'BP-0051', 75, '2026-12-05'), P('P-0014', 'BP-0052', 75, '2026-12-05')] });
  assert.deepStrictEqual([r.certain.length, r.likely.map((t) => [t.keys.length, t.payNos])], [0, [[1, ['P-0013', 'P-0014']]]]);
  assert.match(r.likely[0].why, /^One bank line for 2 members \(BP-0051, BP-0052\)/);
  const four = [L('2026-12-01', 100, 'BP0061'), L('2026-12-02', 50, 'BP0061'), L('2026-12-03', 25, 'BP0061'), L('2026-12-04', 125, 'BP0061')];
  r = tieMatch({ lines: four, pays: [P('P-0015', 'BP-0061', 300, '2026-12-03')] });
  assert.deepStrictEqual(r.likely.map((t) => [t.keys.length, t.payNos, t.bank, t.app]), [[4, ['P-0015'], 30000, 30000]]);
  // Five would be needed: not grouped.
  const five = [10, 20, 30, 40, 50].map((a, i) => L(`2026-12-0${i + 1}`, a, 'BP0062'));
  assert.strictEqual(tieMatch({ lines: five, pays: [P('P-0016', 'BP-0062', 150, '2026-12-03')] }).likely.length, 0);
});

test('a line and a payment are in one tie at most', () => {
  const lines = [L('2026-12-05', 75, 'BP0071'), L('2026-12-05', 75, 'BP0071'), L('2026-12-06', 75, 'BP0072')];
  const pays = [P('P-0017', 'BP-0071', 75, '2026-12-05'), P('P-0018', 'BP-0072', 75, '2026-12-06')];
  const r = tieMatch({ lines, pays });
  const ks = [...r.certain, ...r.likely].flatMap((t) => t.keys), ns = [...r.certain, ...r.likely].flatMap((t) => t.payNos);
  assert.deepStrictEqual([new Set(ks).size === ks.length, new Set(ns).size === ns.length], [true, true]);
  assert.deepStrictEqual(r.certain.map((t) => t.payNos), [['P-0018']]);
});

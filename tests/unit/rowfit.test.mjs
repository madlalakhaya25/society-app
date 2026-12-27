// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-12a), Bank and app: how sure a line is and who else it could be (lib/rowfit.js), from the matching's own answer (tiematch.js
// rivals). A second member that fits is always named, never one whose payment is surely another line's; and it holds no name or cellphone.
import test from 'node:test';
import assert from 'node:assert';
import { tieMatch } from '../../supabase/functions/api/lib/tiematch.js';
import { agrees, withFits } from '../../supabase/functions/api/lib/rowfit.js';
import { forScreen } from '../../supabase/functions/api/lib/adminbankgap.js';
import { bank, CASH, eft, gapOf, kase, member, pay } from './cases/build.mjs';

const L = (n, d, amount, desc) => ({ key: `L${String(n).padStart(16, '0')}`, d, in: amount, desc });
const P = (no, bp, amount, paidOn, more = {}) => ({ no, bp, amount, paidOn, method: 'EFT', ...more });
const row = (gap, id, i = 0) => gap.groups.find((g) => g.id === id).rows[i];
/** The page's gap of a made-up case, with the fits: as adminBankGap sends it (the rows as forScreen leaves them). */
const shown = (k) => { const { g } = gapOf(k); return [forScreen(g, false, new Map(k.lines.map((l) => [l.key, l]))), g.match]; };
const page = (k) => withFits(...shown(k));

test('what agrees is said in plain words', () => {
  assert.deepStrictEqual([['bp', 'exact'], ['bp', 'near'], ['payer', 'cash'], ['memref', 'exact'], ['amount', 'exact'], ['', 'near']].map(([e, f]) => agrees(e, f)),
    ['The reference and the amount agree.', 'The reference agrees, the amount is up to R5 different.', 'A payer you linked to them and the amount agree.', 'The payer and the slip agree, and the amount.', 'Only the amount agrees.', 'Only the amount is close.']);
});

test('the matching keeps the others that fit: another member with the same amount on the day, the strongest first, and its ties are as before', () => {
  const l = L(1, '2026-01-06', 75, 'PAYMENT RECEIVED BP9001 INVENTED'), pays = [P('P-9001', 'BP-9001', 75, '2026-01-06'), P('P-9003', 'BP-9003', 75, '2026-01-06'), P('P-9004', 'BP-9004', 75, '2026-01-20'), P('P-9005', 'BP-9005', 80, '2026-01-06')];
  const m = tieMatch({ lines: [l], pays });
  assert.deepStrictEqual(m.certain.map((t) => t.payNos), [['P-9001']]);
  assert.deepStrictEqual(m.rivals.get(l.key).map((r) => [r.no, r.ev]), [['P-9001', 'bp'], ['P-9003', 'amount']], 'not one two weeks away, nor another amount');
});

test('a match: who it most likely is, and "Only the amount agrees" for the other', () => {
  const b = bank([['2026-01-06', 'PAYMENT RECEIVED INVENTED ONE', 75]]);
  const g = page(kase({ ...b, members: [member('BP-9001'), member('BP-9003')], payments: [pay(9001, 'BP-9001', 75, '2026-01-06'), pay(9003, 'BP-9003', 75, '2026-01-06')] }));
  for (const t of g.ties.filter((x) => x.tier === 'likely')) { assert.strictEqual(t.fit.sure, 'likely'); assert.strictEqual(t.also.length, 1); assert.strictEqual(t.also[0].text, 'Only the amount agrees.'); assert.notStrictEqual(t.also[0].bp, t.fit.bps[0]); }
});

test('a line to record: sure when the reference names one member and the amount is a usual one; a payment that is surely another line\'s is never offered', () => {
  const b = bank([['2026-01-06', eft('BP-9001'), 75], ['2026-01-06', eft('BP-9003'), 75], ['2026-01-07', CASH, 75]]);
  const g = page(kase({ ...b, members: [member('BP-9001'), member('BP-9003')], payments: [pay(9003, 'BP-9003', 75, '2026-01-06')] }));
  const x = row(g, 'unrecorded');
  assert.deepStrictEqual([x.bp, x.fit], ['BP-9001', { bps: ['BP-9001'], sure: 'sure', text: 'The reference and the amount agree.' }]);
  assert.strictEqual(x.also, undefined, 'P-9003 is tied to its own line for sure');
  assert.strictEqual(row(g, 'unknown').fit, undefined, 'nothing says who paid: no guess');
});

test('an odd amount is only likely, and no name, cellphone or bank words are in what is added', () => {
  const b = bank([['2026-01-06', eft('BP-9001'), 40]]), k = kase({ ...b, members: [member('BP-9001')] }), [g0, match] = shown(k);
  g0.groups.forEach((g) => { if (g.id === 'unrecorded') g.rows = g.rows.map((r) => ({ ...r, hint: 'odd' })); });
  const x = row(withFits(g0, match), 'unrecorded');
  assert.strictEqual(x.fit.sure, 'likely');
  assert.doesNotMatch(JSON.stringify([x.fit, x.also]), /Made|Up0|07\d{8}|PAYMENT/);
});

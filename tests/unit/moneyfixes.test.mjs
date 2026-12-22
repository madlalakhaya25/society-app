// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.48.0: the money fixes. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { lineRest, probableLine } from '../../supabase/functions/api/lib/bankexplain.js';
import { bankedFor } from '../../supabase/functions/api/lib/banked.js';
import { overLines } from '../../supabase/functions/api/lib/linetotals.js';
import { amountStop } from '../../supabase/functions/api/lib/claim.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminDecidePayment, adminRecordFromStatement } from '../../supabase/functions/api/lib/adminpay.js';
import { memDb } from './memdb.mjs';
import { CHECKS } from '../../supabase/functions/api/lib/nightcheck.js';

const pay = (no, bp, amount, paidOn, more = {}) => ({ no, bp, amount, paidOn, status: 'confirmed', items: [], ...more });
const line = (n, amount, d, ...payNos) => ({ key: `L${String(n).repeat(16)}`, amount, d, payNos });
const credit = (amount, day, more = {}) => ({ amount, at: new Date(`${day}T10:00:00Z`), reason: 'Advance payment', by: 'Admin One', ...more });

test('credit an admin added by hand is proved by the bank line it was split from', () => {
  const e = credit(75, '2026-11-30');
  const base = { lines: [line(1, 150, '2026-11-29', 'P-0001')], payments: [pay('P-0001', 'BP-0001', 75, '2026-11-29')] };
  const r = lineRest({ ...base, members: [{ bp: 'BP-0001', creditLog: [e] }] });
  assert.ok(r.hand.has(e));
  assert.strictEqual(r.spare.size, 0);
  // Another amount, too long after, another member's, or from a payment: a guess never counts.
  for (const [bp, x] of [['BP-0001', credit(50, '2026-11-30')], ['BP-0001', credit(75, '2026-12-20')], ['BP-0002', credit(75, '2026-11-30')], ['BP-0001', credit(75, '2026-11-30', { payNo: 'P-0009' })]]) {
    const n = lineRest({ ...base, members: [{ bp, creditLog: [x] }] });
    assert.deepStrictEqual([n.hand.size, [...n.spare.values()]], [0, [75]]);
  }
  // One line proves one credit, not two of the same amount.
  assert.strictEqual(lineRest({ ...base, members: [{ bp: 'BP-0001', creditLog: [credit(75, '2026-11-30'), credit(75, '2026-11-30')] }] }).hand.size, 1);
});

test('that credit counts as banked for the family, and not without its line', () => {
  const m = { bp: 'BP-0001', calls: { 'L-0002': 'credit' }, creditLog: [credit(75, '2026-11-30'), { amount: -75, at: new Date('2026-12-02T10:00:00Z'), reason: 'Used for L-0002', by: 'The app' }] };
  const d = { callId: 'L-0002', amount: 75, members: [m], payments: [pay('P-0001', 'BP-0001', 75, '2026-11-29')], lineNos: new Set(['P-0001']) };
  assert.strictEqual(bankedFor({ ...d, lines: [line(1, 150, '2026-11-29', 'P-0001')] }).banked, 75);
  assert.strictEqual(bankedFor({ ...d, lines: [line(1, 75, '2026-11-29', 'P-0001')] }).banked, 0);
  assert.strictEqual(bankedFor(d).banked, 0);
});

test('a payment not seen in the bank is named with the line that probably holds it', () => {
  const p = pay('P-0005', 'BP-0001', 75, '2026-12-05'), other = pay('P-0004', 'BP-0001', 75, '2026-12-03');
  const find = (lines, o = other) => { const d = { lines, payments: [p, o] }; const r = probableLine(p, { ...d, spare: lineRest(d).spare }); return r && r.how; };
  assert.strictEqual(find([line(1, 150, '2026-12-05', 'P-0004')]), 'spare');
  assert.strictEqual(find([line(1, 75, '2026-12-05', 'P-0004'), line(2, 75, '2026-12-03', 'P-0004')]), 'second');
  assert.strictEqual(find([line(1, 75, '2026-12-05', 'P-0004')]), 'date');
  assert.strictEqual(find([line(1, 75, '2026-12-03', 'P-0004')]), null, 'the other payment has its own date and amount there');
  assert.strictEqual(find([line(1, 75, '2026-12-05', 'P-0004')], pay('P-0004', 'BP-0002', 75, '2026-12-03')), null, 'only lines of the same member');
  const bank = CHECKS.find((c) => c.id === 'bank').run({ payments: [p, other], deposits: [], members: [], statementLines: [line(1, 150, '2026-12-05', 'P-0004')], statements: [{ from: '2026-12-01', to: '2026-12-20' }] }, Date.parse('2026-12-22T10:00:00Z'));
  assert.match(bank.items[0], /^P-0005 R75 paid 2026-12-05: probably on bank line L111111 \(R150, 2026-12-05\): R75 of it is not used by P-0004/);
  assert.match(bank.note, /1 of 1 is probably/);
});

test('one bank line cannot prove more money than it holds', () => {
  const pays = [{ no: 'P-0001', amount: 75 }, { no: 'P-0002', amount: 75 }, { no: 'P-0003', amount: 150 }];
  assert.deepStrictEqual(overLines([line(1, 150, '2026-12-01', 'P-0001', 'P-0002')], [], pays), []);
  const [o] = overLines([line(1, 150, '2026-12-01', 'P-0001', 'P-0003')], [], pays);
  assert.deepStrictEqual([o.line, o.pays], [150, 225]);
  // One payment on two lines works, a line already saved counts, and a person who says where the rest came in is not stopped.
  assert.deepStrictEqual(overLines([line(1, 75, '2026-12-01', 'P-0003'), line(2, 75, '2026-12-02', 'P-0003')], [], pays), []);
  assert.deepStrictEqual(overLines([line(1, 75, '2026-12-01', 'P-0003')], [line(2, 75, '2026-12-02', 'P-0003')], pays), []);
  assert.strictEqual(overLines([line(1, 150, '2026-12-01', 'P-0002')], [line(2, 150, '2026-12-01', 'P-0002', 'P-0003')], pays).length, 0);
  assert.strictEqual(overLines([line(1, 75, '2026-12-01', 'P-0003')], [], pays).length, 1);
  assert.strictEqual(overLines([{ ...line(1, 75, '2026-12-01', 'P-0003'), rest: 'The rest was cash' }], [], pays).length, 0);
});

test('the amount is compared with the bank line first, then with what was read off the slip', () => {
  const p = pay('P-0001', 'BP-0001', 225, '2026-12-08');
  assert.ok(amountStop(p, 150));
  assert.ok(!amountStop(p, 225));
  assert.ok(!amountStop(p));
});

const S = 'societies/demo', B = 'b@test.local';
const as = (data) => ({ auth: { token: { email: B, email_verified: true } }, data: { sid: 'demo', ...data } });
let docs;
test.beforeEach(() => {
  env.secret = async () => 'unit-test-pepper';
  env.files = { upload: async () => {} };
  docs = {
    [S]: { name: 'Demo', levy: 75, popiaVersion: '2' },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, openedAt: new Date('2026-12-01T08:00:00Z') },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/BP-0042`]: { bp: 'BP-0042', name: 'Made', surname: 'Up', status: 'active', credit: 0, calls: {}, regFee: { status: 'paid' } },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0042', amount: 100, items: ['L-0001'], paidOn: '2026-12-03', status: 'to-check', receivedAt: new Date('2026-12-03T08:00:00Z'), robotRead: { amount: 75, confidence: 'high' } },
  };
  env.db = memDb(docs);
});
const decide = (more) => adminDecidePayment(as({ no: 'P-0101', decision: 'confirmed', ...more }));

test('a payment with another amount on its slip is not confirmed without a reason, and the reason is logged', async () => {
  await assert.rejects(decide({}), /slip shows R75 .*this payment is R100.*say why/);
  await assert.rejects(decide({ amountWhy: 'too short' }), /at least 10 letters/);
  assert.strictEqual(docs[`${S}/payments/P-0101`].status, 'to-check');
  await decide({ amountWhy: 'Two slips, R75 and R25' });
  assert.strictEqual(docs[`${S}/payments/P-0101`].status, 'confirmed');
  assert.match(JSON.stringify(Object.entries(docs).filter(([k]) => k.includes('/log/'))), /amount kept: .*Why: Two slips, R75 and R25/);
});

test('a bank line can be recorded again after its payment was rejected, but not when it is the same money as another', async () => {
  const line2 = { bp: 'BP-0042', amount: 75, date: '2026-12-03', line: '03/12/2026 PayShap BP0042 75.00 900.00', allowDup: true };
  docs[`${S}/payments/P-0101`].robotRead = null;
  const r = await adminRecordFromStatement(as(line2));
  await assert.rejects(adminRecordFromStatement(as(line2)), new RegExp(`already recorded as ${r.payNo}`));
  docs[`${S}/payments/${r.payNo}`].status = 'rejected';
  const dep = Object.keys(docs).find((k) => k.startsWith(`${S}/deposits/`));
  docs[dep].sameAs = 'P-0101';
  await assert.rejects(adminRecordFromStatement(as(line2)), /same money as P-0101/);
  delete docs[dep].sameAs;
  const again = await adminRecordFromStatement(as(line2));
  assert.notStrictEqual(again.payNo, r.payNo);
  assert.deepStrictEqual([docs[dep].payNo, docs[dep].before], [again.payNo, [r.payNo]]);
});

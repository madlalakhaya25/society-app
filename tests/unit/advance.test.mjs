// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Contributions paid in advance: who contributed to a call (paid directly or covered from advance) and the advance pot.
// Made-up members and amounts only.
import test from 'node:test';
import assert from 'node:assert';
import { advanceFigures, saToday, owesCall } from '../../supabase/functions/api/lib/advance.js';

const D = (s) => new Date(s);
const member = (n, extra) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Test', status: 'active', credit: 0, calls: {}, creditLog: [], ...extra });
const MEMBERS = [
  member(1, { credit: 75, calls: { 'L-0001': 'credit' }, creditLog: [{ amount: 150, reason: 'Paid 2 contributions in advance (P-0001)', at: D('2026-11-24T08:00Z') }, { amount: -75, reason: 'Used for L-0001', at: D('2026-11-28T16:00Z') }] }),
  member(2, { calls: { 'L-0001': 'paid' } }),
  member(3, { credit: 30, creditLog: [{ amount: 30, reason: 'Paid twice on the bank statement', ref: 'P-0003', at: D('2026-11-25T08:00Z') }] }),
  member(4, { status: 'left', credit: 75, creditLog: [{ amount: 75, reason: 'Paid 1 contribution in advance (P-0009)', at: D('2026-11-25T08:00Z') }] }),
  member(5, { credit: 150, creditLog: [{ amount: 150, reason: 'Paid 2 contributions in advance (P-0010)', at: D('2026-11-30T07:00Z') }] }),
  member(6, { creditLog: [{ amount: 75, reason: 'Added by mistake', at: D('2026-11-26T08:00Z') }, { amount: -75, reason: 'Taken off: added by mistake', at: D('2026-11-26T09:00Z') }] }),
  member(8, { calls: { 'L-0002': 'credit' }, creditLog: [{ amount: 75, reason: 'Paid 1 contribution in advance (P-0012)', at: D('2026-11-29T08:00Z') }] }),
];
const CALLS = [
  { id: 'L-0001', amount: 75, open: true, person: 'Test Person', openedAt: D('2026-11-28T16:00Z') },
  { id: 'L-0002', amount: 75, open: true, person: 'Other Person', openedAt: D('2026-11-30T05:00Z') },
];
const PAYS = [
  { bp: 'BP-0001', k: 'A', amount: 150, paidOn: '2026-11-24', decidedOn: '2026-11-24' },
  { bp: 'BP-0002', k: 'L', amount: 75, paidOn: '2026-11-30', decidedOn: '2026-11-30' },
  { bp: 'BP-0004', k: 'A', amount: 75, paidOn: '2026-11-25', decidedOn: '2026-11-25' },
  { bp: 'BP-0005', k: 'A', amount: 150, paidOn: '2026-11-30', decidedOn: '2026-11-30' },
  { bp: 'BP-0008', k: 'A', amount: 75, paidOn: '2026-11-29', decidedOn: '2026-11-29' },
];
const run = (members = MEMBERS) => advanceFigures({ members, calls: CALLS, payments: PAYS, levy: 75, today: '2026-11-30' });

test('each call: paid directly, covered from advance, and the total who contributed', () => {
  const f = run();
  const c1 = f.calls.find((c) => c.id === 'L-0001');
  assert.deepStrictEqual([c1.paid, c1.fromCredit, c1.covered], [1, 1, 2]);
  assert.deepStrictEqual([f.calls[1].paid, f.calls[1].fromCredit, f.calls[1].covered], [0, 1, 1]);
});

test('the advance pot: received, less what admins took off, less what calls used, is what is held', () => {
  const p = run().pot;
  assert.strictEqual(p.receivedMember, 450, 'paid ahead by members');
  assert.strictEqual(p.receivedAdmin, 105, 'added by admins');
  assert.strictEqual(p.removed, 75, 'taken off by admins; the "Used for" entries are not counted as taken off');
  assert.strictEqual(p.used, 150, 'two contributions used, at R75');
  assert.strictEqual(p.creditAll, 330);
  assert.strictEqual(p.expected, 330);
  assert.strictEqual(p.balanced, true);
});

test('credit of members who left is returned, so it is shown apart from what is available', () => {
  const f = run();
  assert.strictEqual(f.pot.left, 255);
  assert.strictEqual(f.pot.leftReturn, 75);
  assert.strictEqual(f.pot.left + f.pot.leftReturn, f.pot.creditAll);
  assert.deepStrictEqual(f.returning.map((m) => [m.bp, m.credit]), [['BP-0004', 75]]);
  assert.ok(!f.holders.some((h) => h.bp === 'BP-0004'));
});

test('whole contributions waiting and leftover rands (an odd amount cannot cover a call)', () => {
  const f = run();
  assert.strictEqual(f.pot.whole, 3);
  assert.strictEqual(f.pot.rest, 30);
  assert.strictEqual(f.pot.holders, 3);
  assert.deepStrictEqual(f.holders.map((h) => [h.bp, h.credit, h.whole, h.rest]), [['BP-0005', 150, 2, 0], ['BP-0001', 75, 1, 0], ['BP-0003', 30, 0, 30]]);
});

test('today: who paid directly, who was covered from advance, and new advances', () => {
  const t = run().today;
  assert.strictEqual(t.paidDirect, 1);
  assert.strictEqual(t.paidDirectAmount, 75);
  assert.strictEqual(t.fromAdvance, 1, 'L-0002 opened today and was covered from advance (date worked out, nothing logged)');
  assert.strictEqual(t.fromAdvanceAmount, 75);
  assert.strictEqual(t.contributed, 2);
  assert.deepStrictEqual([t.newAdvance, t.newAdvanceAmount], [2, 150]);
});

test('a logged use of credit is dated by when it happened', () => {
  const f = advanceFigures({ members: MEMBERS, calls: CALLS, payments: PAYS, levy: 75, today: '2026-11-28' });
  assert.strictEqual(f.today.fromAdvance, 1, 'member 1: used for L-0001 on 28 Nov (18:00 in South Africa)');
});

test('credit that does not add up is flagged', () => {
  const f = run(MEMBERS.map((m) => (m.bp === 'BP-0001' ? { ...m, credit: 100 } : m)));
  assert.strictEqual(f.pot.balanced, false);
  assert.strictEqual(f.pot.creditAll - f.pot.expected, 25);
});

test('South African date', () => {
  assert.strictEqual(saToday(Date.parse('2026-11-30T22:30:00Z')), '2026-12-01');
  assert.strictEqual(saToday(Date.parse('2026-11-30T10:00:00Z')), '2026-11-30');
});

test('who owes a call: active, registration fee paid, joined before it opened', () => {
  const soc = { regFee: 65 }, call = { id: 'L-0001', openedAt: D('2026-11-28T16:00Z') };
  const base = { status: 'active', regFee: { status: 'paid' }, joinedAt: D('2026-11-01T08:00Z') };
  assert.strictEqual(owesCall(base, call, soc), true);
  assert.strictEqual(owesCall({ ...base, regFee: { status: 'unpaid' } }, call, soc), false, 'registration not paid');
  assert.strictEqual(owesCall({ ...base, regFee: { status: 'unpaid' } }, call, { regFee: 65, regFeeLive: false }), true, 'fee not in use');
  assert.strictEqual(owesCall({ ...base, status: 'left' }, call, soc), false);
  assert.strictEqual(owesCall({ ...base, status: 'waiting' }, call, soc), false);
  assert.strictEqual(owesCall({ ...base, joinedAt: D('2026-11-29T08:00Z') }, call, soc), true, 'joined after it opened: still owes it');
});

test('each call: how many owe it, how many of them contributed, and who still has to pay', () => {
  const soc = { regFee: 65 };
  const mk = (n, fee, how) => ({ bp: `BP-00${n}`, name: 'M', surname: 'T', status: 'active', regFee: { status: fee ? 'paid' : 'unpaid' }, joinedAt: D('2026-11-01T08:00Z'), calls: how ? { 'L-0001': how } : {}, creditLog: [] });
  const members = [mk(11, true, 'paid'), mk(12, true, 'credit'), mk(13, true, null), mk(14, true, null), mk(15, false, null), mk(16, false, 'paid')];
  const f = advanceFigures({ members, calls: [CALLS[0]], payments: [], levy: 75, today: '2026-11-30', society: soc });
  const c = f.calls[0];
  assert.deepStrictEqual([c.liable, c.paidLiable, c.creditLiable, c.notYet, c.others, c.covered], [4, 1, 1, 2, 1, 3]);
});

// 2.41.0: a use of credit that was taken back (the payment it came from undone, or a correction that put the contribution back to
// unpaid) is not credit added by admins. Before, its +R75 was counted as added, while nothing counted the use (the contribution is
// no longer 'credit'), so the pot came out R75 too high for each such member. Three made-up members, one per pattern.
test('a use taken back is not counted as credit added: an undone payment that paid ahead, a use made twice, a put-back correction', () => {
  const t = (s) => D(`2026-12-0${s}T08:00Z`);
  const undone = member(21, { credit: 0, calls: {}, creditLog: [
    { amount: 75, reason: 'Paid 1 contribution in advance (P-0501)', at: t(1) }, { amount: -75, reason: 'Used for L-0002', at: t(2) },
    { amount: -75, reason: 'Undone: P-0501 (same money as P-0500)', at: t(3) }, { amount: 75, reason: 'L-0002 owed again: it was paid from P-0501, now undone', at: t(3) }] });
  const twice = member(22, { credit: 0, calls: { 'L-0002': 'credit' }, creditLog: [
    { amount: 75, reason: 'Paid 1 contribution in advance (P-0502)', at: t(1) }, { amount: 75, reason: 'Paid 1 contribution in advance (P-0503)', at: t(1) },
    { amount: -75, reason: 'Used for L-0002', at: t(2) }, { amount: -75, reason: 'Undone: P-0502', at: t(3) },
    { amount: 75, reason: 'L-0002 owed again: it was paid from P-0502, now undone', at: t(3) }, { amount: -75, reason: 'Used for L-0002', at: t(4) }] });
  const putBack = member(23, { credit: 75, calls: { 'L-0001': 'paid' }, creditLog: [
    { amount: 75, reason: 'Paid 1 contribution in advance (P-0504)', at: t(1) }, { amount: -75, reason: 'Used for L-0001', at: t(2) },
    { amount: 75, reason: 'Correction: L-0001 put back to unpaid; it had been paid from credit that came from P-0504', at: t(3) }] });
  for (const m of [undone, twice, putBack]) {
    assert.strictEqual(m.creditLog.reduce((s, e) => s + e.amount, 0), m.credit, `${m.bp}: the history adds up`);
    const f = advanceFigures({ members: [m], calls: CALLS, payments: [], levy: 75, today: '2026-12-05' }).pot;
    assert.deepStrictEqual([f.receivedAdmin, f.expected, f.creditAll, f.balanced], [0, m.credit, m.credit, true], m.bp);
  }
  const all = advanceFigures({ members: [undone, twice, putBack], calls: CALLS, payments: [], levy: 75, today: '2026-12-05' }).pot;
  assert.deepStrictEqual([all.receivedMember, all.removed, all.used, all.expected, all.balanced], [300, 150, 75, 75, true]);
  // Credit really added by an admin is still counted as added.
  const added = member(24, { credit: 30, creditLog: [{ amount: 30, reason: 'Paid twice on the bank statement', at: t(1) }] });
  assert.strictEqual(advanceFigures({ members: [added], calls: CALLS, payments: [], levy: 75, today: '2026-12-05' }).pot.receivedAdmin, 30);
});

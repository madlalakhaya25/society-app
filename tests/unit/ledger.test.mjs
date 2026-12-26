// Copyright (c) 2026 Khaya Madlala. All rights reserved.
import test from 'node:test';
import assert from 'node:assert';
import * as L from '../../supabase/functions/api/lib/ledger.js';

test('an undone payment: its entry stays and a negative entry takes it back out; the ledger check wants both', () => {
  const p = { no: 'P-0900', bp: 'BP-0900', amount: 75, method: 'EFT', status: 'undone' };
  const orig = { id: 'pay-P-0900', dir: 'in', kind: 'payment', amount: 75, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } };
  const u = L.undoEntry(p, orig, { reason: 'same slip as P-0899', by: 'Admin A', byEmail: 'a@test.local', at: new Date('2026-12-04T08:00:00Z') });
  assert.deepStrictEqual([u.id, u.dir, u.kind, u.amount, u.parts.ahead, u.day, u.ref, u.note], ['pay-P-0900-undo', 'in', 'payment', -75, -75, '2026-12-04', 'P-0900', 'Undone: same slip as P-0899']);
  const t = L.ledgerTotals([orig, u]);
  assert.deepStrictEqual([t.in, t.ahead, t.balance], [0, 0, 0]);
  assert.ok(L.ledgerCheck([orig, u], [p], []).ok);
  assert.deepStrictEqual(L.ledgerCheck([orig], [p], []).missing, ['pay-P-0900-undo']);
  assert.deepStrictEqual(L.ledgerCheck([orig, u], [{ ...p, status: 'confirmed' }], []).extra, ['pay-P-0900-undo']);
});

test('an undone payment re-opened and confirmed again (2.15.0): each round has its own entries, so the first are never met again', () => {
  assert.deepStrictEqual([L.payEntryId('P-0901'), L.undoEntryId('P-0901'), L.payEntryId('P-0901', 1), L.payEntryId('P-0901', 2), L.undoEntryId('P-0901', 2), L.payEntryId('P-0901', 3)],
    ['pay-P-0901', 'pay-P-0901-undo', 'pay-P-0901', 'pay-P-0901-r2', 'pay-P-0901-r2-undo', 'pay-P-0901-r3']);
  assert.deepStrictEqual([L.payRound({}), L.payRound({ round: 2 }), L.payRound({ round: 'x' }), L.payRound(null)], [1, 2, 1, 1]);
  const at = new Date('2026-12-08T08:00:00Z'), who = { by: 'Admin C', byEmail: 'c@test.local', at };
  const first = { id: 'pay-P-0901', dir: 'in', kind: 'payment', amount: 75, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } };
  const back = L.undoEntry({ no: 'P-0901', bp: 'BP-0901', amount: 75 }, first, { reason: 'wrong amount', ...who });
  // Re-opened (round 2), its amount corrected to R150, then confirmed by a different admin.
  const p = { no: 'P-0901', bp: 'BP-0901', amount: 150, items: ['L-0001', 'ADV1'], status: 'confirmed', round: 2, earlier: [{ round: 1, amount: 75 }],
    applied: { paid: ['L-0001'], credit: 75, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 } } };
  const again = L.paymentEntry(p, { levy: 75 }, {}, who);
  assert.deepStrictEqual([back.id, again.id, again.amount, again.parts.ahead], ['pay-P-0901-undo', 'pay-P-0901-r2', 150, 75]);
  const all = [first, back, again];
  assert.ok(L.ledgerCheck(all, [p], []).ok, 'balanced: 75 in, 75 out, 150 in');
  assert.deepStrictEqual([L.ledgerTotals(all).in, L.ledgerTotals(all).contrib, L.ledgerTotals(all).ahead], [150, 75, 75]);
  // While it waits for the second check, only the first round's entries are wanted (nothing counted twice, nothing extra).
  assert.ok(L.ledgerCheck([first, back], [{ ...p, status: 'to-check', applied: null }], []).ok);
  assert.deepStrictEqual(L.ledgerCheck([first, back], [p], []).missing, ['pay-P-0901-r2']);
  assert.deepStrictEqual(L.ledgerCheck([first, again], [p], []).missing, ['pay-P-0901-undo']);
  assert.deepStrictEqual(L.ledgerCheck(all, [{ ...p, earlier: [] }], []).extra, ['pay-P-0901', 'pay-P-0901-undo']);
  // Undone a second time: round 2's entry is taken back out with its own id.
  const back2 = L.undoEntry({ ...p, status: 'confirmed' }, again, { reason: 'not on the statement', ...who });
  assert.deepStrictEqual([back2.id, back2.amount, back2.parts.ahead], ['pay-P-0901-r2-undo', -150, -75]);
  assert.ok(L.ledgerCheck([...all, back2], [{ ...p, status: 'undone' }], []).ok);
  assert.strictEqual(L.ledgerTotals([...all, back2]).balance, 0);
});

// 2.91.4 (the review of #357): adminLedgerCredits and creditEntry are gone, but the crd-… entries they wrote on 1 Dec 2026 stay. Made-up
// entries in the shape creditEntry wrote: they count in the totals, and the ledger check never reports them as extra.
test('old money-added-as-credit entries (crd-…) still count in the totals and are never extra', () => {
  const at = new Date('2026-12-01T08:00:00Z');
  const crd = (bp, ms, amount, kind, reason) => ({ id: L.creditEntryId(bp, ms), dir: 'in', kind: 'credit', amount,
    parts: { reg: 0, contrib: 0, ahead: kind === 'ahead' ? amount : 0, extra: kind === 'ahead' ? 0 : amount },
    day: '2026-11-26', ref: '', bp, note: `Added as credit by Admin Two: ${reason}`, by: 'Owner', byEmail: 'o@test.local', at });
  const a = crd('BP-0904', 1764144000000, 150, 'ahead', 'Advance payments'), b = crd('BP-0906', 1764489600000, 25, 'extra', 'Slip shows R100 instead of R75');
  assert.strictEqual(a.id, 'crd-BP-0904-1764144000000');
  const pay = { id: 'pay-P-0950', dir: 'in', kind: 'payment', amount: 75, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } };
  const t = L.ledgerTotals([pay, a, b]);
  assert.deepStrictEqual([t.in, t.ahead, t.extra, t.contrib, t.otherIn, t.balance, t.count], [250, 150, 25, 75, 0, 250, 3]);
  const check = L.ledgerCheck([pay, a, b], [{ no: 'P-0950', bp: 'BP-0950', amount: 75, status: 'confirmed' }], [], { others: [], members: [], bookings: [] });
  assert.deepStrictEqual([check.ok, check.extra, check.missing, check.wrong], [true, [], [], []]);
});

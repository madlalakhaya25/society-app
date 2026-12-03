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

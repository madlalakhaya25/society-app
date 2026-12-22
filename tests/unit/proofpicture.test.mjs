// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.3: tools/money/proof.py (the proof pictures from the bank statement) says how each contribution stands. One that was paid from
// money paid ahead (member.calls 'credit') read "not paid yet". Made-up numbers only.
import test from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../../tools/money/', import.meta.url));
const state = (...a) => {
  const r = spawnSync('python3', ['-I', '-B', '-c', 'import sys, json; sys.path.insert(0, sys.argv[1]); import proof; print(proof.claim_state(*json.loads(sys.argv[2])))', dir, JSON.stringify(a)], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr || String(r.error));
  return r.stdout.trim();
};

test('the proof picture: paid, paid from money paid ahead, this payment, still owed, not paid yet', () => {
  assert.strictEqual(state('paid', 'L-0001', [], []), 'paid');
  assert.strictEqual(state('credit', 'L-0001', [], []), 'paid from money paid ahead');
  assert.strictEqual(state(null, 'L-0002', ['L-0002'], ['L-0002']), 'this payment');
  assert.strictEqual(state(null, 'L-0003', ['L-0002'], ['L-0002', 'L-0003']), 'still owed');
  assert.strictEqual(state(null, 'L-0004', ['L-0002'], ['L-0002']), 'not paid yet');
});

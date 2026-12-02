// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The progress picture members are shown never goes over the limit; anything over it is for admins only.
import test from 'node:test';
import assert from 'node:assert';
import { progressShown } from '../../web/admin/cards.js';

test('members see at most the limit, and when it is reached', () => {
  assert.deepStrictEqual(progressShown(9000, 15000), { amount: 9000, reached: false });
  assert.deepStrictEqual(progressShown(15000, 15000), { amount: 15000, reached: true });
  assert.deepStrictEqual(progressShown(16275, 15000), { amount: 15000, reached: true });
  assert.deepStrictEqual(progressShown(-5, 15000), { amount: 0, reached: false });
  assert.deepStrictEqual(progressShown(500, 0), { amount: 500, reached: false });
});

test('the thank-you picture shows what the family received, never more than the payout limit', async () => {
  const { thanksAmount } = await import('../../web/admin/cards.js');
  assert.strictEqual(thanksAmount(15000, 15000), 15000);
  assert.strictEqual(thanksAmount(16275, 15000), 15000);
  assert.strictEqual(thanksAmount(12000, 15000), 12000);
  assert.strictEqual(thanksAmount(0, 15000), 15000, 'not paid yet: the payout limit');
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { signAdminToken, verifyAdminToken, adminTokenHours } from '../../supabase/functions/api/lib/signin.js';

const payload = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString());

test('admin PIN tokens last 6 hours, or 7 days (168 hours) on the admin\'s own phone', async () => {
  env.secret = async () => 'test-key-1';
  assert.strictEqual(adminTokenHours(false), 6);
  assert.strictEqual(adminTokenHours(true), 168);
  const now = 1_800_000_000_000, claims = { role: 'admin', sid: 'demo', email: 'a@example.com', pv: 2 };
  const normal = await signAdminToken(claims, now), trusted = await signAdminToken(claims, now, true);
  assert.strictEqual(payload(normal).exp - now, 6 * 36e5);
  assert.strictEqual(payload(trusted).exp - now, 168 * 36e5);
  assert.strictEqual((await verifyAdminToken(trusted, now + 7 * 864e5 - 1000)).pv, 2, 'still good just before 7 days');
  assert.strictEqual(await verifyAdminToken(trusted, now + 7 * 864e5 + 1000), null, 'expired after 7 days');
  assert.strictEqual(await verifyAdminToken(normal, now + 7 * 36e5), null, 'a normal token ends after 6 hours');
});

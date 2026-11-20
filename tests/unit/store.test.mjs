// Copyright (c) 2026 Khaya Madlala. All rights reserved.
import test from 'node:test';
import assert from 'node:assert';
import { encode, decode, Timestamp, FieldValue } from '../../supabase/functions/api/lib/store.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { signMemberToken, verifyMemberToken } from '../../supabase/functions/api/lib/signin.js';

test('dates are stored as { $date } and come back as Timestamps', () => {
  const d = new Date('2026-11-20T10:00:00.000Z');
  const stored = encode({ at: d, list: [{ when: d }], n: 1, skip: undefined, now: FieldValue.serverTimestamp() }, d.getTime());
  assert.deepStrictEqual(stored, { at: { $date: d.toISOString() }, list: [{ when: { $date: d.toISOString() } }], n: 1, now: { $date: d.toISOString() } });
  const back = decode(JSON.parse(JSON.stringify(stored)));
  assert.ok(back.at instanceof Timestamp);
  assert.strictEqual(back.at.toMillis(), d.getTime());
  assert.strictEqual(back.list[0].when.toDate().toISOString(), d.toISOString());
  assert.deepStrictEqual(JSON.parse(JSON.stringify(back.at)), { $date: d.toISOString() });
});

test('member session tokens: genuine ones pass; changed, foreign or expired ones fail', async () => {
  env.secret = async () => 'test-key-1';
  const now = Date.now();
  const t = await signMemberToken({ role: 'member', sid: 'demo', bp: 'BP-0001' }, now);
  assert.deepStrictEqual(Object.entries(await verifyMemberToken(t, now)).filter(([k]) => k !== 'exp'), [['role', 'member'], ['sid', 'demo'], ['bp', 'BP-0001']]);
  const [m, body, sig] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ role: 'member', sid: 'demo', bp: 'BP-0002', exp: now + 1e6 })).toString('base64url');
  assert.strictEqual(await verifyMemberToken(`${m}.${forged}.${sig}`, now), null, 'changing the member breaks the signature');
  assert.strictEqual(await verifyMemberToken(t, now + 13 * 36e5), null, 'expires after 12 hours');
  env.secret = async () => 'another-key';
  assert.strictEqual(await verifyMemberToken(t, now), null, 'a token from another key is refused');
  assert.strictEqual(await verifyMemberToken('nonsense', now), null);
  assert.ok(body.length > 10);
});

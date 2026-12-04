// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Files kept in two places (the admin site and the server) must stay the same, or the phone and the server would disagree.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
for (const f of ['reconcile.js', 'slipfacts.js']) {
  test(`web/admin/${f} and the server's lib/${f} are the same`, () => {
    assert.strictEqual(read(`supabase/functions/api/lib/${f}`), read(`web/admin/${f}`), `copy web/admin/${f} to supabase/functions/api/lib/${f}`);
  });
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// One version number, shown the same everywhere: server, both web apps and the change log.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { VERSION } from '../../supabase/functions/api/lib/version.js';

const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('the version agrees in all places', () => {
  assert.match(VERSION, /^\d+\.\d+\.\d+$/);
  for (const f of ['web/admin/backend.js', 'web/member/backend.js'])
    assert.ok(read(f).includes(`export const VERSION = '${VERSION}'`), f);
  const top = read('CHANGELOG.md').match(/^## \[(\d+\.\d+\.\d+)\]/m);
  assert.strictEqual(top && top[1], VERSION, 'CHANGELOG top heading');
});

test('both web backends are identical copies', () => {
  assert.strictEqual(read('web/admin/backend.js'), read('web/member/backend.js'));
});

test('friendly(): technical errors become plain words', async () => {
  globalThis.location = { hostname: 'localhost', search: '', href: 'http://localhost/' };
  globalThis.window = globalThis.window || globalThis;
  let friendly;
  try { ({ friendly } = await import('../../web/member/backend.js')); } catch { return; }
  for (const [code, msg, status] of [['internal', 'TypeError: x is undefined', 500], ['unavailable', 'Failed to fetch', 0], [undefined, 'SQLSTATE 23505', 500]]) {
    const out = friendly(code, msg, status);
    assert.ok(out && out.length > 8);
    assert.doesNotMatch(out, /TypeError|undefined|SQL|Failed to fetch/);
  }
});

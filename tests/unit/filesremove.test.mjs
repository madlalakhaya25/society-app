// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.76.0: a file that is already gone never stops the nightly deleting; any other refusal still does.
import test from 'node:test';
import assert from 'node:assert';
import { createFiles } from '../../supabase/functions/api/lib/files.js';

const files = (status, body) => createFiles({ url: 'http://x', key: 'k', fetchImpl: async () => new Response(JSON.stringify(body), { status }) });

test('removing a file that is already gone is fine, also when Storage says so with a 400', async () => {
  await files(200, {}).remove('a/b.pdf');
  await files(404, {}).remove('a/b.pdf');
  await files(400, { statusCode: '404', error: 'not_found', message: 'Object not found' }).remove('a/b.pdf');
});
test('any other refusal is still an error', async () => {
  await assert.rejects(files(400, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' }).remove('a/b.pdf'), /400/);
  await assert.rejects(files(500, {}).remove('a/b.pdf'), /500/);
});

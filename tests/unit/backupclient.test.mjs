// 2.66.1: a backup or slip archive call refused only because the server does not know the script's Google client yet
// (BACKUP_CLIENT_IDS) keeps that client id on stats/storage, so the Storage and backups page names it. Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { archiveFor, noteRefusedClient } from '../../supabase/functions/api/lib/migrate.js';
import { storageSummary } from '../../supabase/functions/api/lib/slipstore.js';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../../web/admin/storage.js', import.meta.url), 'utf8');

const SID = 'demo-society', OWNER = 'owner@example.com', CLIENT = '111-abc.apps.googleusercontent.com';
const NOW = Date.parse('2026-12-24T10:00:00Z');
const stats = (docs) => docs[`societies/${SID}/stats/storage`] || {};
function setup(allowed) {
  const docs = { [`societies/${SID}`]: { name: 'Demo', owners: [OWNER] } };
  env.db = { ...memDb(docs), rpc: async () => ({}) };
  env.backupClientIds = allowed;
  return docs;
}

test('an archive call from an unknown client is refused and its client id is kept', async () => {
  const docs = setup([]);
  const r = await archiveFor({ email: OWNER, azp: CLIENT, aud: CLIENT }, { sid: SID, op: 'list' }, NOW);
  assert.strictEqual(r.status, 403);
  assert.strictEqual(stats(docs).refusedClient, CLIENT);
});

test('a call from someone who is not an owner keeps nothing', async () => {
  const docs = setup([]);
  const r = await archiveFor({ email: 'stranger@example.com', azp: CLIENT }, { sid: SID, op: 'list' }, NOW);
  assert.strictEqual(r.status, 403);
  assert.strictEqual(stats(docs).refusedClient, undefined);
});

test('a known client is not noted as refused', async () => {
  const docs = setup([CLIENT]);
  await archiveFor({ email: OWNER, aud: CLIENT }, { sid: SID, op: 'list' }, NOW);
  assert.strictEqual(stats(docs).refusedClient, undefined);
});

test('odd client ids are not kept', async () => {
  const docs = setup([]);
  await noteRefusedClient(SID, { azp: '<script>' }, NOW);
  assert.strictEqual(stats(docs).refusedClient, undefined);
});

test('the page is told the id until a later backup works', () => {
  const s = storageSummary(SID, [], null, { refusedClient: CLIENT, refusedAt: new Date(NOW), backupAt: new Date(NOW - 5 * 864e5) }, 0);
  assert.deepStrictEqual(s.refused, { client: CLIENT, at: NOW });
  assert.match(page, /s\.refused \?[^\n]*BACKUP_CLIENT_IDS[^\n]*s\.refused\.client/, 'the page shows the id only when refused');
  const later = storageSummary(SID, [], null, { refusedClient: CLIENT, refusedAt: new Date(NOW), backupAt: new Date(NOW + 3600e3) }, 0);
  assert.strictEqual(later.refused, null);
});

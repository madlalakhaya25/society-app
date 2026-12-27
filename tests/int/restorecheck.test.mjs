// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0: a backup file loaded into the local Supabase stack (tools/backup/restore-check.mjs --local): the records come out of the real
// database with the backup's own call (doc_export), go back in through the app's own save, and every one is read back the same. The
// ledger and the log are append-only, so the "restored" society has a name of its own. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { execSync } from 'node:child_process';
import { URL_, seed, newSid, readDoc, wipe } from './helpers.mjs';
import { createStore } from '../../supabase/functions/api/lib/store.js';
import { runMoneyCheck } from '../../supabase/functions/api/lib/nightcheck.js';
import { readBackup, loadLocal, report } from '../../tools/backup/restore-check.mjs';

const KEY = process.env.SUPABASE_SERVICE_KEY || JSON.parse(execSync('supabase status -o json', { cwd: new URL('../..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'ignore'] }).toString()).SERVICE_ROLE_KEY;
const FROM = newSid('bk'), TO = newSid('rs');
const S = `societies/${FROM}`, when = new Date('2026-12-01T08:00:00Z');
test.after(async () => { await wipe(FROM); await wipe(TO); });

test('out of the database, into a file, back into a clean place: the same records, and the money check passes on them', async () => {
  const parts = { reg: 0, contrib: 75, ahead: 0, extra: 0 };
  await seed({
    [S]: { name: 'Restore test', regFee: 0, levy: 75, owners: ['owner@test.local'], popiaVersion: '1' },
    [`${S}/members/BP-9001`]: { bp: 'BP-9001', name: 'Made', surname: 'Up', cell: '0820000001', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '1' }, calls: { 'L-0001': 'paid' }, credit: 0, family: [] },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'Invented Person', openedAt: when },
    [`${S}/payments/P-9001`]: { no: 'P-9001', bp: 'BP-9001', amount: 75, items: ['L-0001'], status: 'confirmed', paidOn: '2026-12-01', method: 'EFT', receivedAt: when, applied: { paid: ['L-0001'], credit: 0, roundup: 0, short: {}, parts } },
    [`${S}/ledger/pay-P-9001`]: { id: 'pay-P-9001', dir: 'in', kind: 'payment', amount: 75, cents: true, day: '2026-12-01', ref: 'P-9001', bp: 'BP-9001', parts },
    [`${S}/log/a1`]: { at: when, admin: 'System', action: 'Opened', details: 'made up' },
  });
  const docs = await createStore({ url: URL_, key: KEY }).rpc('doc_export', { sid: FROM });
  const text = JSON.stringify({ sid: FROM, at: '2026-12-02T00:00:00.000Z', count: docs.length, docs }).split(FROM).join(TO);
  const b = readBackup(text);
  assert.strictEqual(b.docs.length, 6);
  const loaded = await loadLocal(b, { url: URL_, key: KEY });
  assert.strictEqual(loaded, 6);
  assert.deepStrictEqual(await readDoc(`societies/${TO}/payments/P-9001`), docs.find((d) => d.path.endsWith('/P-9001') && d.path.includes('/payments/')).data);
  const r = await runMoneyCheck(b.sid, b.at);
  const by = Object.fromEntries(r.checks.map((c) => [c.id, c.status]));
  assert.deepStrictEqual([by.ledger, by.outside], ['ok', 'ok'], 'loaded through the app\'s own save, so nothing counts as changed outside it');
  assert.match(report(b, r, loaded).join('\n'), /6 records written and read back the same/);
  // A second time: refused, nothing changed.
  await assert.rejects(loadLocal(b, { url: URL_, key: KEY }), /already holds this society/);
});

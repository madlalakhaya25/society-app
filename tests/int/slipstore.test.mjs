// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.66.0, slip storage, on the local Supabase stack: the real database (file_stats and file_sizes, 20261224130000) and the real file
// storage. The owner's backup script signs with a Google identity, which the local stack cannot make, so the archive steps are called
// here with a made-up checked identity (archiveFor); Google Drive is a fake. list -> done -> deleteList -> the Drive check -> delete.
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { execSync } from 'node:child_process';
import { URL_, seed, newSid, readDoc, wipe } from './helpers.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { createStore } from '../../supabase/functions/api/lib/store.js';
import { createFiles } from '../../supabase/functions/api/lib/files.js';
import { archiveFor } from '../../supabase/functions/api/lib/migrate.js';
import { fileStats } from '../../supabase/functions/api/lib/adminstorage.js';

const KEY = process.env.SUPABASE_SERVICE_KEY || JSON.parse(execSync('supabase status -o json', { cwd: new URL('../..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'ignore'] }).toString()).SERVICE_ROLE_KEY;
const S = newSid('slips'), OWNER = 'owner@test.local', CLIENT = '222-made-up.apps.googleusercontent.com', DAY = 864e5;
const who = { email: OWNER, aud: CLIENT };
const call = (body) => archiveFor(who, { sid: S, ...body });
const slip = (no) => `societies/${S}/payments/${no}/${no} ${no === 'P-0002' ? 'BP-0002' : 'BP-0001'}.png`;
const CERT = `societies/${S}/requests/C-0001/C-0001 BP-0001.png`;
const png = (n) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(n, 7)]);
const exists = (path) => env.files.signedUrl(path, 60).then(() => true, () => false);

test.before(async () => {
  env.db = createStore({ url: URL_, key: KEY });
  env.files = createFiles({ url: URL_, publicUrl: URL_, key: KEY });
  env.backupClientIds = [CLIENT];
  // Two members and different amounts and days: two payments alike would be an open pair of possible doubles, and those keep their slips.
  const settled = new Date(Date.now() - 200 * DAY), settled2 = new Date(Date.now() - 180 * DAY);
  await seed({
    [`societies/${S}`]: { name: 'Slip test', owners: [OWNER], levy: 75 },
    [`societies/${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', cell: '0820000001' },
    [`societies/${S}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', amount: 75, items: ['L-0001'], status: 'confirmed', decidedAt: settled, receivedAt: settled, paidOn: '2026-06-01', file: slip('P-0001') },
    [`societies/${S}/members/BP-0002`]: { bp: 'BP-0002', name: 'Also', surname: 'Madeup', status: 'active', cell: '0820000002' },
    [`societies/${S}/payments/P-0002`]: { no: 'P-0002', bp: 'BP-0002', amount: 150, items: ['L-0002', 'L-0003'], status: 'confirmed', decidedAt: settled2, receivedAt: settled2, paidOn: '2026-06-20', file: slip('P-0002') },
    [`societies/${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', status: 'paid', file: CERT },
  });
  await env.files.upload(slip('P-0001'), png(1200), 'image/png');
  await env.files.upload(slip('P-0002'), png(800), 'image/png');
  await env.files.upload(CERT, png(3000), 'image/png');
});
test.after(async () => { for (const p of [slip('P-0001'), slip('P-0002'), CERT]) await env.files.remove(p).catch(() => {}); await wipe(S); });

test('the database counts the society\'s files and gives their sizes', async () => {
  const st = await fileStats(S);
  assert.deepStrictEqual([st.count, st.bytes], [3, 1208 + 808 + 3008]);
  assert.ok(st.projectBytes >= st.bytes);
});

test('list -> done -> deleteList -> Drive check -> delete: only the checked payment slip goes; the certificate stays', async () => {
  const list = await call({ op: 'list', v: 2 });
  assert.deepStrictEqual(list.body.items.map((x) => [x.no, x.size]).sort(), [['P-0001', 1208], ['P-0002', 808]]);
  // The script downloads each slip and saves it in Drive (here: the fake Drive keeps the bytes' length).
  const drive = {};
  const done = [];
  for (const it of list.body.items) {
    const r = await fetch(it.url);
    assert.strictEqual(r.status, 200);
    const id = `FakeDrive_${it.no.replace('-', '')}_0123`;
    drive[id] = { size: (await r.arrayBuffer()).byteLength };
    done.push({ no: it.no, driveId: id, size: drive[id].size });
  }
  assert.strictEqual((await call({ op: 'done', v: 2, items: done })).body.archived, 2);
  // An old script's delete (no check): nothing goes.
  const old = await call({ op: 'delete' });
  assert.deepStrictEqual([old.status, old.body.deleted], [200, 0]);
  assert.ok(await exists(slip('P-0001')));
  // The Drive copy of P-0002 was put in the bin: the new script sends only P-0001.
  drive.FakeDrive_P0002_0123.trashed = true;
  const dl = await call({ op: 'deleteList', v: 2 });
  assert.deepStrictEqual(dl.body.items.map((x) => x.no).sort(), ['P-0001', 'P-0002'], JSON.stringify(dl.body));
  const checked = dl.body.items.filter((it) => drive[it.driveId] && !drive[it.driveId].trashed && drive[it.driveId].size === it.size)
    .map((it) => ({ no: it.no, driveId: it.driveId, size: drive[it.driveId].size, checked: true }));
  const r = await call({ op: 'delete', v: 2, items: checked });
  assert.strictEqual(r.body.deleted, 1);
  assert.strictEqual(await exists(slip('P-0001')), false, 'the app\'s copy of P-0001 is deleted');
  assert.strictEqual(await exists(slip('P-0002')), true, 'P-0002 stays: its Drive copy is in the bin');
  assert.strictEqual(await exists(CERT), true, 'the death certificate is never touched');
  const p1 = await readDoc(`societies/${S}/payments/P-0001`);
  assert.deepStrictEqual([p1.file, p1.status, p1.amount, p1.driveUrl], ['', 'confirmed', 75, 'https://drive.google.com/file/d/FakeDrive_P0001_0123/view']);
  assert.ok(p1.archived.deletedAt);
  // Asking again with the certificate dressed as a slip: refused.
  const sneak = await call({ op: 'delete', v: 2, items: [{ no: 'P-0002', driveId: 'FakeDrive_P0002_0123', size: 3008, checked: true }] });
  assert.strictEqual(sneak.body.deleted, 0);
  assert.strictEqual(await exists(CERT), true);
  const st = await readDoc(`societies/${S}/stats/storage`);
  assert.ok(st.archiveAt && st.deletedAt && st.oldScriptAt);
});

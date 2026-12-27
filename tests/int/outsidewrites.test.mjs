// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.103.0: the alarm for a record changed outside the app (migration 20261227160000), on the local Supabase stack. The app's own writes
// (members, admins, the scheduled jobs, a file sent, the server key's doc_commit) never trip it; a change made straight in the database
// does, whatever the request setting holds, and the write itself always goes through. Path, operation, time and role only. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { client, seed, commitRaw, readDoc, listDocs, newSid, adminToken, codeHash, rpcRaw, API, cronKey, freshPdf } from './helpers.mjs';

const SID = newSid('outside'), S = `societies/${SID}`;
const tag = SID.slice(-6), E = { a: `oa-${tag}@test.local`, b: `ob-${tag}@test.local` };
const A = client(), B = client(), M = client();
/** SQL straight in the local database, as its owner, past the app (the database container of `supabase start`). */
const sql = (text) => execFileSync('docker', ['exec', '-i', 'supabase_db_society-app', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At'], { input: text, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
const since = new Date(Date.now() - 60e3).toISOString();
const list = async (sid = SID) => { const r = await rpcRaw('outside_writes_since', { since, sid }); assert.strictEqual(r.status, 200, r.text); return JSON.parse(r.text); };
const job = (fn, key) => fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-key': key }, body: JSON.stringify({ fn }) });

test.before(async () => {
  await seed({
    [S]: { name: 'Outside Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.a] },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' }, [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'Late Person', openedAt: new Date(), due: new Date(Date.now() + 5 * 864e5) },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Madeup', surname: 'Outsidetest', cell: '0821239701', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, credit: 0, family: [] },
    [`${S}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '4826') }, [`${S}/private/counters`]: { nextPay: 0 },
  });
  for (const [c, e] of [[A, E.a], [B, E.b]]) { c.asAdmin(await adminToken(e)); await c.call('adminActivate', {}); await c.call('adminAcceptPopia', { sid: SID, agree: true }); }
});

test('the app\'s own writes are never on the list: sign-in, a payment with a slip, confirming it, the scheduled jobs, the server key', async () => {
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821239701', code: '4826' })).token);
  const p = await M.call('submitPayment', { amount: 75, paidOn: '2026-12-01', method: 'EFT', file: freshPdf() }); // the slip is kept in the file storage
  await A.call('adminDecidePayment', { sid: SID, no: p.payNo, decision: 'confirmed' });
  assert.strictEqual((await readDoc(`${S}/payments/${p.payNo}`)).status, 'confirmed');
  const key = await cronKey();
  for (const fn of ['dailyCheck', 'holdCheck']) assert.strictEqual((await job(fn, key)).status, 200, fn);
  assert.strictEqual((await readDoc(`${S}/stats/moneyCheck`)).by, 'System', 'the nightly job did write');
  await commitRaw([{ op: 'set', path: `${S}/stats/madeup`, data: { n: 1 } }]);
  await commitRaw([{ op: 'delete', path: `${S}/stats/madeup` }]);
  assert.ok((await listDocs(`${S}/log`)).length > 0);
  assert.deepStrictEqual(await list(), { on: true, count: 0, list: [] });
});

test('changed straight in the database: added, changed and deleted are listed, whatever the setting holds, and the write goes through', async () => {
  const at = `${S}/members/BP-0001`, set = (n) => `update public.docs set data = data || '{"n":${n}}'::jsonb where path = '${at}';`;
  sql(set(1));
  const one = await list();
  assert.deepStrictEqual([one.on, one.count, one.list.map((x) => [x.op, x.path, Object.keys(x).sort().join()])], [true, 1, [['UPDATE', at, 'at,op,path']]]);
  // The request setting empty, not JSON, JSON that is no object, and another role: never an error, always listed.
  for (const [i, claims] of ['', 'not json{', '"words"', '{"role":"anon"}'].entries()) sql(`begin; select set_config('request.jwt.claims', '${claims}', true); ${set(i + 2)} commit;`);
  assert.deepStrictEqual([(await readDoc(at)).n, (await list()).count], [5, 5]);
  sql(`delete from public.docs where path = '${at}';`);
  // An address in a path (an admin's record) is not kept.
  sql(`update public.docs set data = data || '{"n":1}'::jsonb where path = '${S}/admins/${E.b}';`);
  const all = await list();
  assert.deepStrictEqual([all.count, all.list.slice(0, 2).map((x) => [x.op, x.path])], [7, [['UPDATE', `${S}/admins/(email)`], ['DELETE', at]]]);
  assert.ok(!(await list(newSid('else'))).list.some((x) => x.path.startsWith(S)), "never another society's");
});

test('the nightly check lists them; the list is closed to everyone but that one function', async () => {
  await commitRaw([{ op: 'delete', path: `${S}/stats/moneyCheck` }]); // it ran a moment ago (at most every 5 minutes)
  const { check } = await A.call('adminMoneyCheck', { sid: SID, run: true }), c = check.checks.find((x) => x.id === 'outside');
  assert.deepStrictEqual([c.status, c.count, c.title], ['fail', 7, 'No record changed outside the app']);
  assert.ok(c.items.some((t) => /^Deleted \d{4}-\d\d-\d\d at \d\d:\d\d: record members\/BP-0001$/.test(t)), JSON.stringify(c.items));
  assert.ok(!/Madeup|@test/.test(JSON.stringify(c)), 'no names, no addresses');
  assert.strictEqual(sql("select has_table_privilege('service_role','public.outside_writes','select')::text || ' ' || has_table_privilege('anon','public.outside_writes','insert')::text || ' ' || has_function_privilege('anon','public.outside_writes_since(timestamptz,text)','execute')::text;"), 'false false false');
});

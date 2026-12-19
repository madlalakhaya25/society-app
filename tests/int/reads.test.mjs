// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Who may read what (the old security rules, now enforced by the api). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, codeHash, newSid, adminToken, errOf } from './helpers.mjs';

const S = newSid('reads'), OTHER = newSid('other');
const tag = S.slice(-6);
const FULL = `full-${tag}@test.local`, LIMITED = `lim-${tag}@test.local`, OUTSIDER = `out-${tag}@test.local`;
const tokens = {};

test.before(async () => {
  for (const sid of [S, OTHER]) {
    await seed({
      [`societies/${sid}`]: { name: sid, popiaVersion: '1', owners: ['owner@test.local'], levy: 75 },
      [`societies/${sid}/members/BP-0001`]: { bp: 'BP-0001', name: 'A', cell: '0821111111', status: 'active' },
      [`societies/${sid}/members/BP-0002`]: { bp: 'BP-0002', name: 'B', cell: '0822222222', status: 'active' },
      [`societies/${sid}/payments/P-0001`]: { bp: 'BP-0001', amount: 65 },
      [`societies/${sid}/payments/P-0002`]: { bp: 'BP-0002', amount: 65 },
      [`societies/${sid}/requests/C-0001`]: { bp: 'BP-0002' },
      [`societies/${sid}/requests/C-0002`]: { bp: 'BP-0001', idLast4: '0086' },
      [`societies/${sid}/private/codes/members/BP-0001`]: { hash: await codeHash(sid, 'BP-0001', '1234') },
      [`societies/${sid}/log/1`]: { action: 'x' },
      [`societies/${sid}/errors/1`]: { msg: 'x' },
      [`societies/${sid}/calls/L-0001`]: { id: 'L-0001', person: 'Test Person', amount: 75, open: false, openedAt: new Date('2026-11-20'), due: new Date('2026-11-22'), bp: 'BP-0002', member: 'B', requestNo: 'C-0001', openedBy: 'Admin', collected: 9000, contributors: 120, paidAmount: 9000, reminded: { 'BP-0001': { by: 'Admin' } } },
    });
  }
  await seed({
    [`societies/${S}/admins/${FULL}`]: { email: FULL, name: 'Full', role: 'full' },
    [`societies/${S}/admins/${LIMITED}`]: { email: LIMITED, name: 'Limited', role: 'limited' },
    [`societies/${OTHER}/admins/${OUTSIDER}`]: { email: OUTSIDER, name: 'Other', role: 'full' },
  });
  for (const e of [FULL, LIMITED, OUTSIDER]) tokens[e] = await adminToken(e);
});

const anon = () => client();
const admin = (email) => { const c = client(); c.asAdmin(tokens[email]); return c; };
async function member(sid, bp) {
  const c = client();
  c.asMember((await c.call('memberSignIn', { sid, bp, cell: '0821111111', code: '1234' })).token);
  return c;
}
const ok = async (c, path) => assert.ok(await c.read({ path }), path);
const no = async (c, path) => assert.match(await errOf(c.read({ path })), /permissions/, path);

test('strangers can read nothing', async () => {
  await no(anon(), `societies/${S}`);
  await no(anon(), `societies/${S}/members/BP-0001`);
});

test('a member reads only their own record and payments, and no request document', async () => {
  const m = await member(S, 'BP-0001');
  await ok(m, `societies/${S}/members/BP-0001`);
  await no(m, `societies/${S}/members/BP-0002`);
  await ok(m, `societies/${S}/payments/P-0001`);
  await no(m, `societies/${S}/payments/P-0002`);
  await no(m, `societies/${S}/requests/C-0001`);
  await no(m, `societies/${S}/requests/C-0002`); // their own too: members read requests only through memberRequests (2.11.0)
  await no(m, `societies/${S}/log/1`);
  assert.match(await errOf(m.read({ parent: `societies/${S}/payments`, where: [['bp', '==', 'BP-0002']] })), /permissions/);
});

test('a member of one society cannot see another society', async () => {
  const m = await member(S, 'BP-0001');
  await no(m, `societies/${OTHER}`);
  await no(m, `societies/${OTHER}/members/BP-0001`);
});

test('full admins see money; limited admins do not', async () => {
  await ok(admin(FULL), `societies/${S}/payments/P-0002`);
  await no(admin(LIMITED), `societies/${S}/payments/P-0002`);
  await ok(admin(LIMITED), `societies/${S}/members/BP-0002`);
  await no(admin(LIMITED), `societies/${S}/errors/1`);
  assert.match(await errOf(admin(LIMITED).read({ parent: `societies/${S}/payments` })), /permissions/);
});

test('an admin of one society cannot see another', async () => {
  await no(admin(OUTSIDER), `societies/${S}/members/BP-0001`);
});

test('secret codes are never readable, even by full admins', async () => {
  await no(admin(FULL), `societies/${S}/private/codes/members/BP-0001`);
  await no(await member(S, 'BP-0001'), `societies/${S}/private/codes/members/BP-0001`);
  assert.match(await errOf(admin(FULL).read({ parent: `societies/${S}/private` })), /permissions|Bad collection/);
});

test('browsers cannot reach the database directly, with or without a sign-in', async () => {
  const { URL_ } = await import('./helpers.mjs');
  const { execSync } = await import('node:child_process');
  let anonKey = process.env.SUPABASE_ANON_KEY;
  if (!anonKey) anonKey = JSON.parse(execSync('supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString()).ANON_KEY;
  for (const auth of [anonKey, tokens[FULL]]) {
    const h = { apikey: anonKey, Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' };
    const t = await fetch(`${URL_}/rest/v1/docs?select=path&limit=1`, { headers: h });
    assert.ok(!t.ok || (await t.json()).length === 0, 'table is closed');
    const r = await fetch(`${URL_}/rest/v1/rpc/doc_get`, { method: 'POST', headers: h, body: JSON.stringify({ paths: [`societies/${S}`] }) });
    assert.ok(!r.ok, 'functions are closed');
    const s = await fetch(`${URL_}/rest/v1/rpc/server_secret`, { method: 'POST', headers: h, body: JSON.stringify({ secret_name: 'code_pepper' }) });
    assert.ok(!s.ok, 'secrets are closed');
  }
});

test('the backup copy is only for a society owner signed in with Google', async () => {
  const { URL_ } = await import('./helpers.mjs');
  const r = await fetch(`${URL_}/functions/v1/api/backup`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer x.y.z' }, body: JSON.stringify({ sid: S }) });
  assert.strictEqual(r.status, 401);
  const r2 = await fetch(`${URL_}/functions/v1/api/backup`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[FULL]}` }, body: JSON.stringify({ sid: S }) });
  assert.strictEqual(r2.status, 401, 'an app sign-in is not a Google identity token');
  const r3 = await fetch(`${URL_}/functions/v1/api/archive`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[FULL]}` }, body: JSON.stringify({ sid: S, op: 'list' }) });
  assert.strictEqual(r3.status, 401, 'slip archive needs the owner signed in with Google');
  // 2.29.0: the import from the old app is switched off (MIGRATE_ON is not set), whoever asks.
  const r4 = await fetch(`${URL_}/functions/v1/api/migrate`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[FULL]}` }, body: JSON.stringify({ sid: S, mode: 'check' }) });
  assert.strictEqual(r4.status, 403);
  assert.match((await r4.json()).error, /switched off/);
});

test('members see only what they must pay for a contribution: not the amount collected, who paid or who was reminded', async () => {
  const m = await member(S, 'BP-0001');
  const r = await m.read({ path: `societies/${S}/calls/L-0001` });
  assert.deepStrictEqual(Object.keys(r.data).sort(), ['amount', 'due', 'id', 'open', 'openedAt', 'person']);
  const list = await m.read({ parent: `societies/${S}/calls` });
  for (const d of list.docs) for (const k of ['collected', 'contributors', 'paidAmount', 'reminded', 'bp', 'member', 'openedBy']) assert.ok(!(k in d.data), k);
  const a = await admin(FULL).read({ path: `societies/${S}/calls/L-0001` });
  assert.strictEqual(a.data.collected, 9000, 'admins still see it');
});

test('members do not receive the admins\' email addresses with the society settings', async () => {
  const r = await (await member(S, 'BP-0001')).read({ path: `societies/${S}` });
  assert.strictEqual(r.data.owners, undefined);
  assert.strictEqual(r.data.levy, 75);
  assert.deepStrictEqual((await admin(FULL).read({ path: `societies/${S}` })).data.owners, ['owner@test.local']);
});

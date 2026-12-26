// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.68.0: a society with more than 5,000 payments. One database read stops at 5,000 rows; before 2.68.0 every slip a member sent then
// failed ("Too many rows"), and so did the doubles list. Now the server reads page by page, and only the fields it uses. The old call
// to doc_query (an older server) still works on the new database. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, freshPdf, listDocs, rpcRaw } from './helpers.mjs';

const SID = newSid('paged');
const tag = SID.slice(-6);
const E = `a-${tag}@test.local`;
const A = client(), M = client();
const N = 6100;
const P = `societies/${SID}/payments`;
const no = (i) => `P-${String(i).padStart(5, '0')}`;
const bp = (i) => `BP-${String(1 + (i % 300)).padStart(4, '0')}`;
const cell = (i) => `08300${String(i).padStart(5, '0')}`;
const PHASH = 'f0f0f0f0f0f0f0f0';

test.before(async () => {
  const docs = {
    [`societies/${SID}`]: { name: 'Paged Reads Test', regFee: 65, levy: 75, maxMembers: 400, popiaVersion: '2026-11', supportOpen: true, owners: [E] },
    [`societies/${SID}/admins/${E}`]: { email: E, name: 'Admin A', role: 'full' },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'Made Up One', openedAt: new Date('2026-12-01'), due: new Date(Date.now() + 5 * 864e5) },
    [`societies/${SID}/private/counters`]: { nextPay: 7000 },
  };
  for (let i = 0; i < 300; i += 1) {
    docs[`societies/${SID}/members/${bp(i)}`] = { bp: bp(i), name: `Member${i}`, surname: 'Pagedtest', cell: cell(i), status: 'active', joinedAt: new Date('2026-10-01'),
      regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] };
  }
  docs[`societies/${SID}/private/codes/members/${bp(1)}`] = { hash: await codeHash(SID, bp(1), '1234') };
  // Every payment is a different amount for its member on its own day, so none look like doubles, except the pair planted past row
  // 5,000 (P-06050 and P-06051: the same member, amount and day). P-06090 has a slip picture fingerprint, also past row 5,000.
  for (let i = 1; i <= N; i += 1) {
    const d = new Date(Date.UTC(2020, 0, 1) + i * 864e5).toISOString().slice(0, 10);
    docs[`${P}/${no(i)}`] = { no: no(i), bp: bp(i), amount: 75 + (i % 7), items: ['ADV1'], status: 'confirmed', paidOn: d, method: 'EFT', receivedAt: new Date(`${d}T08:00:00Z`),
      checks: `Invented check text for payment ${i}, so each row has about its usual size`, applied: { paid: [], credit: 0 } };
  }
  docs[`${P}/${no(6051)}`] = { ...docs[`${P}/${no(6050)}`], no: no(6051) };
  docs[`${P}/${no(6090)}`].phash = PHASH;
  const all = Object.entries(docs);
  for (let i = 0; i < all.length; i += 500) await seed(Object.fromEntries(all.slice(i, i + 500)));
  A.asAdmin(await adminToken(E));
  await A.call('adminActivate', {});
  await A.call('adminAcceptPopia', { sid: SID, agree: true });
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: bp(1), cell: cell(1), code: '1234' })).token);
});

test('an older server: the old doc_query call (seven arguments) gives whole documents, at most 5,000, as before', async () => {
  const rows = await listDocs(P);
  assert.strictEqual(rows.length, 5000);
  assert.ok(rows.every((d) => d.checks && d.applied && d.no), 'whole documents');
});

test('the new arguments: only the fields asked for, and the next page after a path', async () => {
  const base = { parent_path: P, filters: [], order_field: null, order_desc: false, max_rows: 5000, grp: false, count_only: false };
  const one = await rpcRaw('doc_query', { ...base, fields: ['no', 'phash'] });
  assert.strictEqual(one.status, 200);
  const rows = JSON.parse(one.text);
  assert.strictEqual(rows.length, 5000);
  assert.deepStrictEqual(Object.keys(rows[0].data), ['no']);
  const two = JSON.parse((await rpcRaw('doc_query', { ...base, fields: ['no', 'phash'], after_path: rows[4999].path })).text);
  assert.strictEqual(two.length, N - 5000);
  assert.strictEqual(two[0].path, `${P}/${no(5001)}`);
  assert.deepStrictEqual(two.find((r) => r.data.no === no(6090)).data, { no: no(6090), phash: PHASH });
  // A server newer than the database is told "function not found" (PGRST202) for arguments the database does not know: the store
  // reads the old way then (store.js isOldDb). This checks that the database really answers so.
  const odd = await rpcRaw('doc_query', { ...base, not_an_argument: 1 });
  assert.strictEqual(odd.status, 404);
  assert.match(odd.text, /PGRST202/);
});

test('the doubles list reads all 6,100 payments and finds the pair past row 5,000', async () => {
  const r = await A.call('adminDoubles', { sid: SID });
  assert.deepStrictEqual(r.open.map((x) => x.key), [`${no(6050)}+${no(6051)}`]);
  assert.strictEqual(r.open[0].a.paidOn, (await readDoc(`${P}/${no(6050)}`)).paidOn);
});

test('a member sends a slip with 6,100 payments: it is received, and a look-alike slip past row 5,000 is flagged', async () => {
  const { payNo } = await M.call('submitPayment', { amount: 75, paidOn: '2026-12-05', method: 'EFT', file: { ...freshPdf(), phash: 'f0f0f0f0f0f0f0f1' } });
  const p = await readDoc(`${P}/${payNo}`);
  assert.strictEqual(p.status, 'to-check');
  assert.match(p.checks, new RegExp(`Slip picture looks like ${no(6090)} \\(${bp(6090)}, R${75 + (6090 % 7)}\\)`));
});

test('Insights reads every payment', async () => { // 2.91.4: was the usage page (adminUsage, gone); both read payments the same way
  const r = await A.call('adminInsights', { sid: SID });
  assert.strictEqual(r.admins.oldestWaitingHours, 0, 'the slip just sent, past row 5,000, is the one waiting');
});

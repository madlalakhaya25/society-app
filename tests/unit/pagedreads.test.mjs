// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.68.0: big collections are read page by page and with only the fields used (store.js select, doc_query fields and after_path,
// migration 20261224160000). The real store runs against a stand-in for the database (pgfake.mjs), the database before and after the
// migration. Invented data only, about 3 and 10 times the payments of December 2026.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { createStore, encode, ALL_MAX, isOldDb } from '../../supabase/functions/api/lib/store.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import * as checks from '../../supabase/functions/api/lib/checks.js';
import { nearSlips, NEAR_FIELDS } from '../../supabase/functions/api/lib/member.js';
import { openDoubles, DOUBLE_FIELDS } from '../../supabase/functions/api/lib/admindoubles.js';
import { copyRows } from '../../supabase/functions/api/lib/robotread.js';
import { pgFake, withoutSelect } from './pgfake.mjs';

const SID = 'paged';
const P = `societies/${SID}/payments`;
const no = (i) => `P-${String(i).padStart(5, '0')}`;
const bp = (i) => `BP-${String(1 + (i % 400)).padStart(4, '0')}`;
const hex = (i) => (BigInt(i) * 2654435761n % (1n << 64n)).toString(16).padStart(16, '0');
const STATUS = ['confirmed', 'confirmed', 'confirmed', 'to-check', 'rejected', 'undone', 'confirmed', 'confirmed'];

/** n invented payments in the shapes the app saves (with the big fields: checks, slip reads, bank lines), plus members and bank lines. */
function society(n) {
  const docs = {};
  const day = (i) => new Date(Date.UTC(2026, 0, 1) + Math.floor(i / 3) * 864e5);
  for (let i = 1; i <= n; i += 1) {
    const st = STATUS[i % STATUS.length], d = day(i);
    const p = {
      no: no(i), bp: bp(i), member: `Made Up ${i % 400}`, amount: [75, 75, 150, 65, 80][i % 5], items: i % 5 === 3 ? ['REG'] : ['L-0001'], status: st,
      paidOn: d.toISOString().slice(0, 10), method: 'EFT', receivedAt: new Date(d.getTime() + (i % 7) * 36e5), file: `${P}/${no(i)}/${no(i)} ${bp(i)}.jpg`,
      fileHash: `${hex(i)}${hex(i + 1)}${hex(i + 2)}${hex(i + 3)}`, checks: `R${75} paid, R75 due; invented check text for payment ${i} so the row has its usual size`,
      plan: { paid: ['L-0001'], took: [], credit: i % 9 === 0 ? 75 : 0, roundup: 0, short: 0, parts: [] }, from: '0820000000',
      ...(st === 'confirmed' ? { applied: { paid: ['L-0001'], credit: i % 9 === 0 ? 75 : 0 }, decidedAt: new Date(d.getTime() + 864e5), decidedBy: 'Admin A', decidedByEmail: 'a@test.local',
        seenOnStatement: { from: '2026-01-01', to: '2026-12-31', line: `invented bank line ${i}`, by: 'Claude' } } : {}),
      ...(i % 8 === 1 ? { phash: hex(i) } : {}), ...(i % 23 === 0 ? { phash: null } : {}),
      ...(i % 5 === 0 ? { proofRead: { amounts: [75], dates: [d.toISOString().slice(0, 10)], times: ['10:00'], refs: [`ref ${i}`] } } : {}),
      ...(i % 11 === 0 ? { recordedBy: 'a@test.local', recordedByName: 'Admin A', source: 'admin' } : {}),
      ...(i % 13 === 0 ? { doubles: [{ no: no(i - 1), amount: 75, by: 'the member', status: 'confirmed', at: null, file: '' }] } : {}),
    };
    docs[`${P}/${no(i)}`] = p;
  }
  // Pairs to find: the same member and amount within 2 days (a copy), the same file on two members, a slip picture close to another.
  const copy = (i, j, extra = {}) => { docs[`${P}/${no(j)}`] = { ...docs[`${P}/${no(i)}`], no: no(j), file: `${P}/${no(j)}/x.jpg`, fileHash: `copy${j}`, ...extra }; };
  for (const k of [3, 7, 11, 17, 29]) { const i = Math.floor(n * k / 31); copy(i, i + 1, { status: 'to-check', applied: undefined }); }
  docs[`${P}/${no(n - 2)}`] = { ...docs[`${P}/${no(n - 2)}`], fileHash: docs[`${P}/${no(n - 50)}`].fileHash, status: 'to-check' };
  docs[`${P}/${no(n - 9)}`] = { ...docs[`${P}/${no(n - 9)}`], status: 'confirmed', robotUndo: { copyOf: no(n - 10), reason: 'invented', by: 'Claude', at: new Date(), line: { date: '2026-12-01', amount: 75, bal: 100 } } };
  docs[`${P}/${no(n - 10)}`] = { ...docs[`${P}/${no(n - 10)}`], status: 'confirmed' };
  for (let m = 1; m <= 400; m += 1) docs[`societies/${SID}/members/BP-${String(m).padStart(4, '0')}`] = { bp: `BP-${String(m).padStart(4, '0')}`, status: 'active', calls: { 'L-0001': 'paid' }, credit: 0 };
  docs[`societies/${SID}/statementLines/k1`] = { key: 'k1', d: '2026-12-01', amount: 75, payNos: [no(n - 3)] };
  docs[`societies/${SID}/deposits/d1`] = { id: 'd1', status: 'assigned', payNo: no(n - 4), amount: 75, date: '2026-12-01', lineKey: 'k2' };
  docs[`societies/${SID}/doubleChecks/x`] = { key: `${no(5)}+${no(6)}`, decision: 'both-real', at: new Date('2026-12-01'), pair: [no(5), no(6)], bp: bp(5) };
  return Object.fromEntries(Object.entries(docs).map(([k, v]) => [k, JSON.parse(JSON.stringify(encode(v)))]));
}

const storeOn = (docs, o) => { const fake = pgFake(docs, o); return { fake, store: createStore({ url: 'http://db.test', key: 'k', fetchImpl: fake.fetchImpl }) }; };
const MB = (b) => Math.round(b / 1e4) / 100;

test('a read of every row goes past 5,000 page by page: all rows, in path order, each once (6,500 rows)', async () => {
  const docs = society(6500);
  const { fake, store } = storeOn(docs);
  const rows = (await store.collection(P).limit(ledger.LEDGER_MAX).get()).docs;
  assert.strictEqual(rows.length, 6500);
  assert.deepStrictEqual(rows.map((d) => d.ref.path), Object.keys(docs).filter((p) => p.startsWith(`${P}/`)).sort());
  assert.strictEqual(new Set(rows.map((d) => d.id)).size, 6500);
  assert.deepStrictEqual(fake.calls.map((c) => c.body.after_path ?? null), [null, `${P}/${no(5000)}`], 'the second page starts after the last path');
  // With a filter too (status in to-check/confirmed: the index of 2.63.1), and the shape of the first call is the old one.
  fake.reset();
  const live = (await store.collection(P).where('status', 'in', ['to-check', 'confirmed']).limit(ledger.LEDGER_MAX).get()).docs;
  assert.strictEqual(live.length, Object.values(docs).filter((d) => ['to-check', 'confirmed'].includes(d.status) && d.no).length);
  assert.deepStrictEqual(fake.calls[0].keys, ['count_only', 'filters', 'grp', 'max_rows', 'order_desc', 'order_field', 'parent_path']);
});

test('reads below 5,000 are the same single call as before; limits and page() reads are unchanged', async () => {
  const { fake, store } = storeOn(society(3000));
  const a = await store.collection(P).limit(ledger.LEDGER_MAX).get();
  assert.strictEqual(a.size, 3000);
  assert.strictEqual(fake.calls.length, 1);
  assert.deepStrictEqual(fake.calls[0].keys, ['count_only', 'filters', 'grp', 'max_rows', 'order_desc', 'order_field', 'parent_path']);
  assert.strictEqual((await store.collection(P).limit(10).get()).size, 10);
  assert.strictEqual((await store.collection(P).page(4000).get()).size, 3000);
  assert.strictEqual((await store.collection(P).get()).size, 1000, 'no limit: 1,000 as before');
});

test('select returns only the fields asked for, as stored; a field a document does not have stays out, a null stays null', async () => {
  const docs = society(3000);
  for (const old of [false, true]) {
    const { store } = storeOn(docs, { old });
    const full = (await store.collection(P).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
    const part = (await store.collection(P).select('no', 'phash', 'status').limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
    assert.strictEqual(part.length, full.length);
    full.forEach((f, i) => assert.deepStrictEqual(part[i], Object.fromEntries(['no', 'phash', 'status'].filter((k) => k in f).map((k) => [k, f[k]]))));
    assert.ok(part.some((x) => x.phash === null) && part.some((x) => !('phash' in x)) && part.some((x) => typeof x.phash === 'string'));
  }
  assert.throws(() => storeOn({}).store.collection(P).select('plan.credit'), /top-level/);
});

test('either release order works: a server newer than the database reads the old way; an older server sends only the old arguments', async () => {
  const docs = society(6500);
  const { fake, store } = storeOn(docs, { old: true });
  // Fields are picked by the server instead: the same answer.
  const part = (await store.collection(P).where('status', '==', 'to-check').select(NEAR_FIELDS).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  assert.ok(part.length > 0 && part.every((x) => Object.keys(x).every((k) => NEAR_FIELDS.includes(k))));
  assert.strictEqual(fake.calls.length, 2, 'refused once, then read the old way');
  // The database cannot go past 5,000 yet: the read fails loudly, as before, and never gives part of the rows.
  await assert.rejects(store.collection(P).limit(ledger.LEDGER_MAX).get(), /Too many rows in payments to read in one go/);
  // The migration is applied: after a minute the server uses the new arguments again.
  fake.old = false;
  const realNow = Date.now;
  try {
    Date.now = () => realNow() + 61000;
    assert.strictEqual((await store.collection(P).limit(ledger.LEDGER_MAX).get()).size, 6500);
  } finally { Date.now = realNow; }
  // Any other error is never taken for an older database.
  assert.strictEqual(isOldDb({ status: 404, pgrst: 'PGRST202' }), true);
  assert.strictEqual(isOldDb({ status: 500, pg: '57014' }), false);
});

test('the read stops loudly at the most rows (ALL_MAX), never quietly', () => {
  assert.ok(ALL_MAX >= 100000);
  const src = readFileSync(new URL('../../supabase/functions/api/lib/store.js', import.meta.url), 'utf8');
  assert.match(src, /rows\.length >= ALL_MAX\) throw new StoreError/);
});

for (const n of [3000, 10000]) {
  test(`sending a slip: the same "slip picture looks like" matches as reading every payment whole, at ${n} payments`, async () => {
    const docs = society(n);
    const { fake, store } = storeOn(docs);
    env.db = store;
    const live = Object.values(docs).filter((d) => d.no && ['to-check', 'confirmed'].includes(d.status));
    let whole = 0;
    for (const i of [1, 9, n - 7, n - 15]) {
      const ph = hex(i).slice(0, 15) + (hex(i).endsWith('0') ? '1' : '0'); // one bit away from payment i's picture
      fake.reset();
      const got = await nearSlips(SID, ph, 'a new file');
      const want = checks.nearCopies('', ph, 'a new file', JSON.parse(JSON.stringify(live)));
      assert.deepStrictEqual(got.map((x) => x.no), want.map((x) => x.no));
      assert.deepStrictEqual(got.map((x) => [x.bp, x.amount]), want.map((x) => [x.bp, x.amount]), 'the note for the admin is the same');
      if (STATUS[i % STATUS.length] !== 'rejected' && STATUS[i % STATUS.length] !== 'undone' && i % 8 === 1) assert.ok(got.some((x) => x.no === no(i)));
      whole = JSON.stringify(live.map((d) => ({ path: `${P}/${d.no}`, data: d, version: 1 }))).length;
            console.log(`${n} payments, one slip sent: ${live.length} rows, ${MB(whole)} MB before; ${Math.round(fake.bytes / 100) / 10} kB now (${fake.calls.length} read)`);
    }
    assert.ok(fake.bytes * 10 < whole, 'at least 10 times less');
  });

  test(`the doubles list: the same pairs, decided pairs and robot copies as reading every payment whole, at ${n} payments`, async () => {
    const docs = society(n);
    const { fake, store } = storeOn(docs);
    env.db = withoutSelect(store);
    const before = await openDoubles(SID);
    const beforeBytes = fake.bytes;
    fake.reset();
    env.db = store;
    const after = await openDoubles(SID);
    assert.ok(before.open.length >= 5, 'the planted pairs are found');
    assert.deepStrictEqual(after.open, before.open);
    assert.deepStrictEqual(after.done, before.done);
    assert.deepStrictEqual(copyRows(after.pays, after.kept), copyRows(before.pays, before.kept));
    assert.strictEqual(copyRows(after.pays, after.kept).length, 1);
    assert.ok(after.pays.every((p) => Object.keys(p).every((k) => DOUBLE_FIELDS.includes(k))));
    console.log(`${n} payments, adminDoubles: ${MB(beforeBytes)} MB before, ${MB(fake.bytes)} MB now`);
    assert.ok(fake.bytes < beforeBytes * 0.8, "clearly less (the live payments: about 45% of the size, see the changelog)");
  });
}

test('no server read gives up at 5,000 rows by itself any more (store.js pages, or fails when it cannot)', () => {
  const dir = new URL('../../supabase/functions/api/lib/', import.meta.url);
  const hits = readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'ledger.js')
    .filter((f) => /length >= (ledger\.)?LEDGER_MAX/.test(readFileSync(new URL(f, dir), 'utf8')));
  assert.deepStrictEqual(hits, []);
});

test('the migration keeps the old call: the same name, the old seven arguments first, the two new ones with defaults', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20261224160000_doc_query_fields.sql', import.meta.url), 'utf8');
  assert.match(sql, /drop function if exists public\.doc_query\(text, jsonb, text, boolean, int, boolean, boolean\);/);
  assert.match(sql, /count_only boolean default false,\s+fields text\[\] default null, after_path text default null\)/);
  assert.match(sql, /grant execute on function public\.doc_query\(text, jsonb, text, boolean, int, boolean, boolean, text\[\], text\) to service_role;/);
  assert.match(sql, /revoke all on function public\.doc_query\(text, jsonb, text, boolean, int, boolean, boolean, text\[\], text\) from public, anon, authenticated;/);
  const later = readdirSync(new URL('../../supabase/migrations/', import.meta.url)).filter((f) => f > '20261224160000');
  assert.ok(later.every((f) => !/doc_query/.test(readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8')) || f.startsWith('20261224160000')));
});

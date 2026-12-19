// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.31.0, the checks and controls release: the money ledger and the activity log are append-only in the database itself
// (supabase/migrations/20261219200000_append_only.sql). A row can be added, never changed or deleted, even with the server key.
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { seed, readDoc, newSid, commitRaw, docsRest } from './helpers.mjs';

const SID = newSid('append');
const S = `societies/${SID}`;
const LEDGER = `${S}/ledger/pay-P-0001`, LOG = `${S}/log/made-up-line-1`, MEMBER = `${S}/members/BP-0001`;
const ENTRY = { id: 'pay-P-0001', dir: 'in', kind: 'payment', amount: 75, cents: true, day: '2026-12-01', ref: 'P-0001', bp: 'BP-0001', parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } };
const LINE = { action: 'Payment confirmed', details: 'P-0001 BP-0001 R75', admin: 'Admin A', email: 'a@test.local', at: new Date('2026-12-01T10:00:00Z') };
const REFUSED = /append-only: societies\/.+ cannot be changed or deleted/;

test.before(async () => {
  await seed({ [S]: { name: 'Append Test', levy: 75 }, [LEDGER]: ENTRY, [LOG]: LINE, [MEMBER]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', calls: {} } });
});

test('adding is never blocked: a new ledger entry and a new log line, with set and with create', async () => {
  await commitRaw([{ op: 'create', path: `${S}/ledger/pay-P-0002`, data: { ...ENTRY, id: 'pay-P-0002', ref: 'P-0002' } }, { op: 'set', path: `${S}/log/made-up-line-2`, data: LINE }]);
  assert.strictEqual((await readDoc(`${S}/ledger/pay-P-0002`)).ref, 'P-0002');
  assert.strictEqual((await readDoc(`${S}/log/made-up-line-2`)).action, 'Payment confirmed');
});

test('changing a ledger entry or a log line is refused by the database, with every write op, and nothing is saved', async () => {
  for (const path of [LEDGER, LOG]) {
    for (const op of ['set', 'merge', 'update']) {
      await assert.rejects(commitRaw([{ op, path, data: { amount: 750, details: 'changed' } }]), REFUSED, `${op} ${path}`);
    }
  }
  assert.deepStrictEqual([(await readDoc(LEDGER)).amount, (await readDoc(LOG)).details], [75, 'P-0001 BP-0001 R75']);
  // A second "create" of the same id is not a change: it is answered as "already exists", as before.
  assert.deepStrictEqual(await commitRaw([{ op: 'create', path: LEDGER, data: ENTRY }]), { ok: false, exists: LEDGER });
});

test('deleting a ledger entry or a log line is refused, through doc_commit and through the REST interface', async () => {
  for (const path of [LEDGER, LOG]) {
    await assert.rejects(commitRaw([{ op: 'delete', path }]), REFUSED, path);
    const del = await docsRest('DELETE', `path=eq.${encodeURIComponent(path)}`);
    assert.strictEqual(del.ok, false, `REST delete ${path}`);
    assert.match(del.text, /append-only/);
    const patch = await docsRest('PATCH', `path=eq.${encodeURIComponent(path)}`, { data: { amount: 1 } });
    assert.strictEqual(patch.ok, false, `REST update ${path}: ${patch.text}`);
    assert.ok(await readDoc(path), `${path} is still there`);
  }
  assert.strictEqual((await readDoc(LEDGER)).amount, 75);
});

test('all or nothing: a commit that also tries to change a ledger entry saves none of its writes', async () => {
  await assert.rejects(commitRaw([{ op: 'merge', path: MEMBER, data: { calls: { 'L-0001': 'paid' } } }, { op: 'merge', path: LEDGER, data: { amount: 0 } }]), REFUSED);
  assert.deepStrictEqual((await readDoc(MEMBER)).calls, {}, 'the member was not changed either');
});

test('every other document can still be changed and deleted as before', async () => {
  await commitRaw([{ op: 'merge', path: MEMBER, data: { calls: { 'L-0001': 'paid' } } }]);
  assert.deepStrictEqual((await readDoc(MEMBER)).calls, { 'L-0001': 'paid' });
  await seed({ [`${S}/stats/ledger`]: { note: 'a stats document called ledger is not the ledger' } });
  await commitRaw([{ op: 'delete', path: `${S}/stats/ledger` }, { op: 'delete', path: MEMBER }]);
  assert.strictEqual(await readDoc(MEMBER), null);
});

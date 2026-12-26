// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.63.1: the To do screen's database timeouts of 23 Dec 2026. adminTodoExtras answers what adminAlerts, adminDuplicates and
// adminTodoMore answer, from one read of the member list (todoreads.js); adminPayHistory's warning counts read only the payments,
// credit lines and bank lines they need. The answers stay the same; the reads are counted. Names, numbers and amounts are invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminTodoExtras } from '../../supabase/functions/api/lib/todoextras.js';
import { adminAlerts } from '../../supabase/functions/api/lib/alerts.js';
import { adminDuplicates } from '../../supabase/functions/api/lib/messages.js';
import { adminTodoMore } from '../../supabase/functions/api/lib/adminweek.js';
import { adminPayHistory } from '../../supabase/functions/api/lib/adminhistory.js';
import { todoReads } from '../../supabase/functions/api/lib/todoreads.js';
import { readFileSync } from 'node:fs';

const SID = 'demo', S = `societies/${SID}`, DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY);
const A = 'a@test.local', L = 'l@test.local';
const as = (email, data = {}) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const person = (id, name, more = {}) => ({ id, name, relationship: 'Child', role: 'dependent', addedAt: ago(90), ...more });
const mem = (bp, more = {}) => ({ bp, name: 'Made', surname: `Up${'abcdefghij'[Number(bp.slice(-1))]}`, cell: `07100000${bp.slice(-2)}`, status: 'active', joinedAt: ago(200),
  regFee: { status: 'paid' }, popia: { version: '1' }, calls: {}, family: [], credit: 0, ...more });

/**
 * A counting store: every collection read (its collection, filters and rows) is written down, so a test can say how much was read.
 * Reads of single documents (doc().get(), getAll) are counted apart: they are by path and cheap.
 */
function counted(inner) {
  const log = [];
  const wrap = (q, coll, filters) => ({
    where: (f, op, v) => wrap(q.where(f, op, v), coll, [...filters, `${f} ${op} ${JSON.stringify(v)}`]),
    limit: (n) => wrap(q.limit(n), coll, filters), page: (n) => wrap(q.page(n), coll, filters), orderBy: (f) => wrap(q.orderBy(f), coll, filters),
    count: () => q.count(),
    get: async () => { const r = await q.get(); log.push({ coll, filters, rows: r.docs.length }); return r; },
  });
  return {
    log,
    db: { ...inner, collection: (path) => ({ ...inner.collection(path), ...wrap(inner.collection(path), path.split('/').pop(), []) }) },
  };
}

function world() {
  const docs = {
    [S]: { name: 'Made Up Society', levy: 75, payout: 15000, certMonths: 6 },
    [`${S}/admins/${A}`]: { email: A, name: 'Admin A', role: 'full', super: true, popia: { version: '1' } },
    [`${S}/admins/${L}`]: { email: L, name: 'Limited L', role: 'limited', popia: { version: '1' } },
    // The same ID number twice (one has left: never counted), a next of kin listed again as a child, and one person on two lists.
    [`${S}/members/BP-0001`]: mem('BP-0001', { name: 'Thandi', surname: 'Madeup', idHash: 'id-1', family: [person('n1', 'Sipho Testing', { role: 'next-of-kin', relationship: 'Brother' }), person('d1', 'Sipho Testing'), person('d2', 'Zola Shared')] }),
    [`${S}/members/BP-0002`]: mem('BP-0002', { name: 'Bongi', surname: 'Invented', idHash: 'id-1', family: [person('d1', 'Zola Shared')] }),
    [`${S}/members/BP-0003`]: mem('BP-0003', { status: 'waiting', name: 'Nomsa', surname: 'Sample' }),
    [`${S}/members/BP-0004`]: mem('BP-0004', { status: 'left', idHash: 'id-1', family: [person('d1', 'Zola Shared')] }),
    // On hold, with the open contribution late (To do > On hold), and a main member who died (Main member passed away).
    [`${S}/members/BP-0005`]: mem('BP-0005', { onHold: { since: ago(2), callId: 'L-0002' } }),
    [`${S}/members/BP-0006`]: mem('BP-0006', { mainDeceasedAt: ago(1) }),
    [`${S}/calls/L-0001`]: { id: 'L-0001', person: 'Gogo Madeup', amount: 75, open: true, openedAt: ago(3), due: ago(-2) },
    [`${S}/calls/L-0000`]: { id: 'L-0000', person: 'Long Ago', amount: 75, open: false, openedAt: ago(60), due: ago(55) },
    [`${S}/calls/L-0002`]: { id: 'L-0002', person: 'Late Madeup', amount: 75, open: true, openedAt: ago(12), due: ago(7) },
    [`${S}/pledges/BP-0005`]: { bp: 'BP-0005', choice: 'help', at: ago(1) },
    [`${S}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', amount: 75, paidOn: '2026-12-20', status: 'to-check', items: ['L-0001'], receivedAt: ago(1) },
    [`${S}/payments/P-0002`]: { no: 'P-0002', bp: 'BP-0002', amount: 75, paidOn: '2026-12-01', status: 'confirmed', items: ['L-0000'], receivedAt: ago(20) },
    // A family paid through an admin long ago with no proof (alerts.onward), an approved one, and an open one for BP-0002.
    [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0002', status: 'paid', paidVia: { name: 'Admin B' }, paidAt: ago(20), paidAmount: 15000 },
    [`${S}/requests/C-0002`]: { no: 'C-0002', bp: 'BP-0003', status: 'approved' },
    [`${S}/requests/C-0003`]: { no: 'C-0003', bp: 'BP-0002', status: 'pending' },
    [`${S}/requests/C-0004`]: { no: 'C-0004', bp: 'BP-0005', status: 'rejected' },
    [`${S}/extraTime/L-0001_BP-0002`]: { callId: 'L-0001', bp: 'BP-0002', days: 2, reason: 'Made up reason', status: 'asked', askedBy: 'Admin A', askedByEmail: A },
    // One payer for two members (a payer link to check), as payers236.test.mjs makes them.
    [`${S}/payerLinks/pl0000000000000001`]: { key: 'pl0000000000000001', bp: 'BP-0001', status: 'suggested', payer: { bank: '', last4: '', name: 'NOMVULA FAKEPERSON', ref: '' }, payerId: '', from: [{ kind: 'statement', pay: 'P-0001', day: '2026-12-16', amount: 75 }], refSays: [] },
    [`${S}/payerLinks/pl0000000000000002`]: { key: 'pl0000000000000002', bp: 'BP-0002', status: 'suggested', payer: { bank: '', last4: '', name: 'NOMVULA FAKEPERSON', ref: '' }, payerId: '', from: [{ kind: 'statement', pay: 'P-0002', day: '2026-12-16', amount: 75 }], refSays: [] },
    [`${S}/approvals/a1`]: { id: 'a1', bp: 'BP-0001', kind: 'merge', status: 'waiting', personId: 'd1', keepId: 'n1', keyedBy: 'Admin: Admin A' },
  };
  return docs;
}

test.beforeEach(() => { env.secret = async () => 'unit-test-pepper'; env.db = memDb(world()); });

test('adminTodoExtras answers exactly what the three calls answer, for a full admin', async () => {
  const [one, alerts, dups, more] = [await adminTodoExtras(as(A)), await adminAlerts(as(A)), await adminDuplicates(as(A)), await adminTodoMore(as(A))];
  assert.deepStrictEqual(one, { dups, alerts, more });
  // And the made-up world is not empty: each list has its row.
  assert.deepStrictEqual(one.alerts.same.map((x) => [x.a, x.b]), [['BP-0001', 'BP-0002']], 'the member who left is not compared');
  assert.deepStrictEqual(one.alerts.onward.map((x) => x.no), ['C-0001']);
  assert.deepStrictEqual(one.dups.twice.map((x) => [x.bp, x.waiting]), [['BP-0001', 'Admin A']]);
  assert.deepStrictEqual(one.dups.pairs.map((x) => [x.a.bp, x.b.bp]), [['BP-0001', 'BP-0002']], 'Zola on two lists, not the left member\'s');
  assert.deepStrictEqual(one.more.extra.map((x) => x.id), ['L-0001_BP-0002']);
  assert.deepStrictEqual(one.more.kin.map((x) => x.bp), ['BP-0006']);
  assert.deepStrictEqual(one.more.holds.map((x) => x.bp), ['BP-0005']);
  assert.ok(one.more.remind.length >= 1 && !one.more.remind.some((r) => ['BP-0005', 'BP-0006'].includes(r.bp)), 'reminders, never to the held or the late main member');
  assert.ok(one.more.payerLinks.length >= 1);
});

test('a limited admin gets the people listed twice only; Claude and strangers get nothing', async () => {
  const r = await adminTodoExtras(as(L));
  assert.deepStrictEqual(r, { dups: await adminDuplicates(as(L)), alerts: null, more: null });
  await assert.rejects(adminTodoExtras(as('x@test.local')), { code: 'permission-denied' });
  await assert.rejects(adminTodoExtras({ auth: { token: { robot: true } }, data: { sid: SID } }), { code: 'permission-denied' });
});

test('2.89.1: credit that waits to be paid back: its BP number and amount only, for full admins, from the same read', async () => {
  const docs = world(); const m = Object.values(docs).find((d) => d.bp === 'BP-0002');
  m.refund = { amount: 75, account: 'M Up, Bank, 0000', preparedBy: 'Admin A', preparedByEmail: A };
  Object.values(docs).find((d) => d.bp === 'BP-0005').refund = { amount: 75, paidAt: new Date() };
  const c = counted(memDb(docs)); env.db = c.db;
  assert.deepStrictEqual((await adminTodoExtras(as(A))).refunds, [{ bp: 'BP-0002', amount: 75 }]);
  assert.strictEqual(c.log.filter((x) => x.coll === 'members').length, 1);
  assert.ok(!('refunds' in await adminTodoExtras(as(L))), 'never a limited admin');
});

test('the member list is read once, and the payments to check once, instead of four and two times', async () => {
  const before = counted(env.db); env.db = before.db;
  await adminAlerts(as(A)); await adminDuplicates(as(A)); await adminTodoMore(as(A));
  const three = before.log.splice(0);
  await adminTodoExtras(as(A));
  const one = before.log;
  const n = (log, coll, f = () => true) => log.filter((x) => x.coll === coll && f(x)).length;
  const rows = (log) => log.reduce((t, x) => t + x.rows, 0);
  const toCheck = (x) => x.filters.some((f) => /status == "to-check"/.test(f));
  assert.strictEqual(n(one, 'members'), 1, 'one read of the member list');
  assert.strictEqual(n(three, 'members'), 3, 'the three calls, each its own (adminTodoMore shares within itself since 2.63.1)');
  assert.strictEqual(n(one, 'payments', toCheck), 1);
  assert.strictEqual(n(one, 'requests'), 1);
  assert.ok(one.length < three.length && rows(one) < rows(three), `${one.length} reads (${rows(one)} rows) instead of ${three.length} (${rows(three)} rows)`);
});

test('todoReads: one read per request, whoever asks first; the filters keep the same rows in the same order', async () => {
  const c = counted(env.db); env.db = c.db;
  const r = todoReads(SID);
  const [all, live, active] = await Promise.all([r.members(), r.membersIn('active', 'waiting'), r.membersIn('active')]);
  assert.strictEqual(c.log.filter((x) => x.coll === 'members').length, 1);
  const q = async (st) => (await env.db.collection(`${S}/members`).where('status', 'in', st).limit(5000).get()).docs.map((d) => d.data());
  assert.deepStrictEqual(live, await q(['active', 'waiting']));
  assert.deepStrictEqual(active, await q(['active']));
  assert.strictEqual(all.length, 6);
  assert.deepStrictEqual(await r.requestsIn('paid', 'approved'), (await env.db.collection(`${S}/requests`).where('status', 'in', ['paid', 'approved']).get()).docs.map((d) => d.data()));
});

test('a part that fails is left out and named; the others still come back; all failing fails the call', async () => {
  const inner = env.db;
  env.db = { ...inner, doc: (p) => (p.endsWith('stats/samePeople') ? { get: async () => { throw new Error('made-up failure'); } } : inner.doc(p)) };
  const r = await adminTodoExtras(as(A));
  assert.strictEqual(r.alerts, null);
  assert.deepStrictEqual(r.failed, ['alerts']);
  assert.ok(r.dups && r.more);
  env.db = { ...inner, collection: (p) => (p.endsWith('/members') ? { limit: () => ({ get: async () => { throw new Error('members could not be read'); } }) } : inner.collection(p)) };
  await assert.rejects(adminTodoExtras(as(A)), /members could not be read/);
});

/* ---------- adminPayHistory { nos }: the warning counts, without reading every payment ---------- */

function payWorld() {
  const d = world();
  const pay = (no, bp, more) => ({ no, bp, amount: 150, paidOn: '2026-12-10', status: 'confirmed', receivedAt: ago(10), items: ['L-0001'], ...more });
  Object.assign(d, {
    // Checked: the same amount 3 days before (amount), the slip of another member (slip), and a bank line tied to a payment of
    // another member that was paid long ago and is not one of the payments read (line).
    [`${S}/payments/P-0010`]: pay('P-0010', 'BP-0001', { status: 'to-check', fileHash: 'slip-1', file: `${S}/payments/P-0010/slip.jpg` }),
    [`${S}/payments/P-0009`]: pay('P-0009', 'BP-0001', { paidOn: '2026-12-07' }),
    [`${S}/payments/P-0008`]: pay('P-0008', 'BP-0003', { fileHash: 'slip-1', paidOn: '2026-11-01', amount: 75 }),
    [`${S}/payments/P-0007`]: pay('P-0007', 'BP-0002', { paidOn: '2026-10-01', amount: 300 }),
    [`${S}/statementLines/s1`]: { key: 's1', d: '2026-12-10', amount: 450, payNos: ['P-0010', 'P-0007'] },
    // Checked: a credit added by hand of the same amount 2 days after (credit), and a deposit also paying a waiting payment.
    [`${S}/payments/P-0011`]: pay('P-0011', 'BP-0002', { status: 'to-check', paidOn: '2026-12-12', file: 'shared/one.jpg' }),
    [`${S}/payments/P-0006`]: pay('P-0006', 'BP-0005', { status: 'to-check', paidOn: '2026-09-01', file: 'shared/one.jpg', amount: 75 }),
    [`${S}/credits/c1`]: { id: 'c1', bp: 'BP-0002', amount: 150, reason: 'Advance payment', by: 'Admin A', at: new Date('2026-12-14T09:00:00Z') },
    [`${S}/credits/c2`]: { id: 'c2', bp: 'BP-0004', amount: 150, reason: 'Advance payment', by: 'Admin A', at: new Date('2026-12-12T09:00:00Z') },
    [`${S}/deposits/d1`]: { id: 'd1', date: '2026-12-12', amount: 225, status: 'assigned', payNo: 'P-0011', alsoPays: ['P-0002'] },
    // Many more payments of other members: none of them is read.
    ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => { const no = `P-${String(100 + i).padStart(4, '0')}`; return [`${S}/payments/${no}`, pay(no, 'BP-0004', { paidOn: '2026-11-15' })]; })),
  });
  return d;
}

test('adminPayHistory { nos }: the same warning counts, without reading every payment or credit line', async () => {
  env.db = memDb(payWorld());
  const c = counted(env.db); env.db = c.db;
  const r = await adminPayHistory(as(A, { nos: ['P-0010', 'P-0011', 'P-0006', 'P-0001', 'P-9999'] }));
  // P-0010: the same amount 3 days before, another member's payment with its slip, its bank line tied to P-0007 (read by itself).
  // P-0011: credit added by hand, the same file on another member's payment (P-0006), its deposit also paying P-0002. P-0006: that file.
  assert.deepStrictEqual(r.counts, { 'P-0010': 3, 'P-0011': 3, 'P-0006': 1, 'P-0001': 0 });
  const counts = c.log.splice(0, c.log.length);
  // The fold-out of P-0010 (read for that payment only) shows the same three.
  assert.deepStrictEqual((await adminPayHistory(as(A, { no: 'P-0010' }))).warnings.map((w) => w.kind).sort(), ['amount', 'line', 'slip']);
  // Never a whole read of payments or credits: always filtered by member, slip or file.
  const all = counts.filter((x) => ['payments', 'credits'].includes(x.coll) && !x.filters.length);
  assert.deepStrictEqual(all, []);
  const rows = counts.filter((x) => x.coll === 'payments').reduce((t, x) => t + x.rows, 0);
  assert.ok(rows < 20, `${rows} payment rows read, of ${Object.keys(payWorld()).filter((p) => p.includes('/payments/')).length}`);
});

test('the To do pages ask for the lists first and the extras after, in one call, never all at the same moment', () => {
  const src = (f) => readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8');
  const todo = src('todo.js'), shell = src('shell.js'), alerts = src('alerts.js');
  for (const s of [todo, alerts]) assert.ok(!/Promise\.all\(\[[^\]]*loadTodo\([^\]]*loadExtras\(/.test(s), 'loadTodo and loadExtras are not asked together');
  assert.match(shell, /run\('adminTodoExtras', \{\}, false\)/);
  assert.ok(!/Promise\.all\(\[full\(\) \? run\('adminAlerts'/.test(shell), 'not the three calls at once');
});

test('the 60-second To do poll reuses the possible doubles for 5 minutes; only the poll does (the rule itself: todowaves)', () => {
  const src = (f) => readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8');
  const shell = src('shell.js'), todo = src('todo.js');
  assert.match(shell, /doublesFrom\(\{ poll, kept: S\.dbl, coming: S\.dblP, changes \}\)/);
  assert.match(shell, /readLists\(\), loadDoubles\(poll\)/); assert.match(shell, /loadDoubles\(false\), loadRejected\(\)/);
  assert.match(todo, /await loadTodo\(\{ poll: true \}\)/, 'only the poll passes poll');
  assert.strictEqual((todo.match(/poll: true/g) || []).length, 1);
});

test('the migration drops the unused gin index and adds btree indexes that match doc_query\'s filters', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20261224080000_docs_btree_indexes.sql', import.meta.url), 'utf8').replace(/^--.*$/gm, '');
  assert.match(sql, /drop index if exists public\.docs_data_idx;/);
  // doc_query writes "data #> '{field}' = value": the index expression must be the same for Postgres to use it.
  assert.match(sql, /create index if not exists docs_parent_status_idx on public\.docs \(parent, \(data #> '\{status\}'\)\);/);
  assert.match(sql, /create index if not exists docs_parent_bp_idx on public\.docs \(parent, \(data #> '\{bp\}'\)\);/);
  const fn = readFileSync(new URL('../../supabase/migrations/20261120150000_documents.sql', import.meta.url), 'utf8');
  assert.match(fn, /format\(' and data #> %L = %L::jsonb', fpath, v\)/);
});

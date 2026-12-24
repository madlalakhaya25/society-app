// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.64.0: the problems list (errlog.js): every record has a level, the version, the call, how long it took and a request id, and no
// personal details; the admins' page groups them; the night trims them. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import * as E from '../../supabase/functions/api/lib/errlog.js';
import { ApiError, env } from '../../supabase/functions/api/lib/core.js';
import { StoreError, pgCodeOf } from '../../supabase/functions/api/lib/store.js';
import { VERSION } from '../../supabase/functions/api/lib/version.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import { logLine } from '../../supabase/functions/api/lib/nightcheck.js';
import { memDb } from './memdb.mjs';

const DAY = 864e5;
const timeout = () => { const e = new StoreError('Database error (500): {"code":"57014","details":null,"hint":null,"message":"canceling statement due to statement timeout"}'); e.pg = pgCodeOf(e.message); return e; };

test('a normal "no" is a refusal; anything else is a fault, with the database code and the cause kept', () => {
  assert.strictEqual(E.levelOf(new ApiError('failed-precondition', 'You already sent this slip.')), 'refusal');
  assert.strictEqual(E.levelOf(new ApiError('permission-denied', 'Wrong PIN.')), 'refusal');
  assert.strictEqual(E.levelOf(new ApiError('internal', 'Check failed.')), 'fault', 'an internal error we wrote is still a fault');
  assert.strictEqual(E.levelOf(new TypeError('x is undefined')), 'fault');
  assert.strictEqual(E.levelOf(timeout()), 'fault');
  assert.strictEqual(E.pgCode(timeout()), '57014');
  assert.strictEqual(E.causeOf(timeout()), 'timeout');
  assert.strictEqual(E.causeOf(new StoreError('The system is busy. Please try again.')), 'busy');
  assert.strictEqual(E.causeOf(new StoreError('Database error (400): {"code":"P0001","message":"bad operator ~"}')), 'database');
  assert.strictEqual(E.causeOf(new TypeError('x is undefined')), 'code');
});

test('names, cellphone, ID and account numbers and emails are taken out of a message; BP numbers, amounts and our own words stay', () => {
  assert.strictEqual(E.scrub('Thandiwe Mokoena is already on your family list.'), '… … is already on your family list.');
  assert.strictEqual(E.scrub('The name was changed meanwhile (it is now Sipho). Ask again.'), 'The name was changed meanwhile (it is now …). Ask again.');
  assert.strictEqual(E.scrub('BP-0012 owes R1,500 for L-0004. Phone 082 123 4567 or 0821234567.'), 'BP-0012 owes R1,500 for L-0004. Phone … or ….');
  assert.strictEqual(E.scrub('ID 8001015009087 and account 1234567890 for thandi@example.com'), 'ID … and account … for [email]');
  assert.strictEqual(E.scrub('You already sent this slip. Look under My payments: it is waiting for a check or already counted.'), 'You already sent this slip. Look under My payments: it is waiting for a check or already counted.');
  assert.strictEqual(E.scrub("TypeError: Cannot read properties of undefined (reading 'x')", 300, false), "TypeError: Cannot read properties of undefined (reading 'x')", 'the page\'s own errors keep their words');
});

test('a record carries the level, version, call, duration, request id, caller kind and screen, and nothing personal', () => {
  const token = { role: 'member', sid: 's-x', bp: 'BP-0007' };
  const r = E.issueRecord({ fn: 'submitPayment', level: 'refusal', kind: 'refused', e: new ApiError('failed-precondition', 'Lindiwe Dube is already on your family list.'),
    token, data: { sid: 's-x', bp: 'BP-0007', cell: '0821234567', code: '1234', file: { data: 'AAAA' } }, rid: 'abcd2345', ms: 812.4, ctx: E.cleanCtx({ s: 'pay', p: 'pg23abcd', v: '2.62.0' }) });
  assert.deepStrictEqual({ ...r, at: null }, { at: null, fn: 'submitPayment', op: 'submitPayment', kind: 'refused', level: 'refusal', code: 'failed-precondition', ms: 812, rid: 'abcd2345', pid: 'pg23abcd',
    caller: 'member', who: 'member BP-0007', what: 'BP-0007', screen: 'pay', version: VERSION, pageVersion: '2.62.0', message: '… … is already on your family list.' });
  const text = JSON.stringify(r);
  for (const bad of ['0821234567', '1234', 'AAAA', 'Lindiwe', 'Dube']) assert.ok(!text.includes(bad), bad);
  const f = E.issueRecord({ fn: 'adminTodoMore', level: 'fault', kind: 'error', e: timeout(), token: { email: 'a@x.test' }, data: { sid: 's-x' }, who: E.whoText({ email: 'a@x.test', via: 'pin' }, 'Ayanda Test'), rid: 'r2345678', ms: 8100 });
  assert.strictEqual(f.pg, '57014'); assert.strictEqual(f.cause, 'timeout'); assert.strictEqual(f.caller, 'admin'); assert.strictEqual(f.who, 'admin Ayanda (PIN)');
  assert.ok(!JSON.stringify(f).includes('a@x.test'), 'an admin is named by first name, never by email');
  assert.strictEqual(E.issueRecord({ fn: 'memberSignIn', level: 'refusal', e: new ApiError('permission-denied', 'No'), data: { sid: 's-x', bp: '0821234567' } }).what, '(not a BP number)', 'a cellphone typed in the BP box is not kept');
  assert.deepStrictEqual(E.cleanCtx({ s: 'todo<script>', p: 'x', v: '2.64' }), { screen: '', pid: '', pv: '' }, 'only clean values from the page');
  assert.strictEqual(E.callerKind(null), 'none'); assert.strictEqual(E.callerKind({ robot: true }), 'robot');
  assert.match(E.newRid(), /^[a-z2-9]{8}$/);
});

test('old records without a level are read by their kind; each level is kept for its own time', () => {
  assert.strictEqual(E.levelOfRow({ kind: 'refused' }), 'refusal');
  assert.strictEqual(E.levelOfRow({ kind: 'error' }), 'fault');
  assert.strictEqual(E.levelOfRow({ kind: 'browser' }), 'fault');
  const now = Date.UTC(2026, 11, 24, 12);
  const at = (d) => new Date(now - d * DAY);
  assert.ok(E.isStale({ level: 'refusal', at: at(31) }, now)); assert.ok(!E.isStale({ level: 'refusal', at: at(29) }, now));
  assert.ok(E.isStale({ level: 'slow', at: at(31) }, now)); assert.ok(E.isStale({ level: 'network', at: at(31) }, now));
  assert.ok(!E.isStale({ level: 'fault', at: at(179) }, now)); assert.ok(E.isStale({ level: 'fault', at: at(181) }, now));
  assert.ok(E.isStale({ kind: 'error', at: at(181) }, now) && !E.isStale({ kind: 'error', at: at(100) }, now));
});

test('the night trims refusals after 30 days and faults after 180, and the money check line says how many went', async () => {
  const now = Date.UTC(2026, 11, 24, 12), S = 'societies/s-trim';
  const docs = {};
  const add = (id, d, level) => { docs[`${S}/errors/${id}`] = { at: new Date(now - d * DAY), level, fn: 'x' }; };
  add('r1', 40, 'refusal'); add('r2', 10, 'refusal'); add('s1', 31, 'slow'); add('f1', 40, 'fault'); add('f2', 200, 'fault');
  docs[`${S}/errors/old`] = { at: new Date(now - 190 * DAY), kind: 'error' };
  env.db = memDb(docs);
  assert.deepStrictEqual(await E.trimIssues('s-trim', now), { refusals: 2, faults: 2 });
  assert.deepStrictEqual(Object.keys(docs).map((p) => p.split('/').pop()).sort(), ['f1', 'r2']);
  const r = { passed: 3, checks: [{ status: 'pass' }, { status: 'pass' }, { status: 'pass' }] };
  assert.strictEqual(logLine(r, { refusals: 2, faults: 2 }), '3 of 3 checks passed. Problems list: 2 refusals and slow calls older than 30 days and 2 faults older than 180 days removed');
  assert.strictEqual(logLine(r, { refusals: 0, faults: 0 }), '3 of 3 checks passed', 'nothing said when nothing went');
});

test('the page groups faults by call and request, lists page loads with several faults, slow calls and refusals', () => {
  const now = Date.UTC(2026, 11, 24, 12), t = (h) => new Date(now - h * 36e5);
  const rows = [
    { at: t(1), level: 'fault', fn: 'read', rid: 'aaaa2222', pid: 'p1', screen: 'todo', cause: 'timeout', pg: '57014', ms: 8000, caller: 'admin', version: '2.64.0', message: 'Database error' },
    { at: t(1), level: 'fault', fn: 'browser:read', rid: 'aaaa2222', pid: 'p1', screen: 'todo', kind: 'browser', message: 'The page saw 500 reply' },
    { at: t(1), level: 'fault', fn: 'adminAlerts', rid: 'bbbb3333', pid: 'p1', screen: 'todo', cause: 'timeout', pg: '57014' },
    { at: t(30), level: 'fault', fn: 'read', rid: 'cccc4444', pid: 'p2', screen: 'find', cause: 'timeout', pg: '57014' },
    { at: t(200), level: 'fault', fn: 'read', rid: 'old', message: 'too old for the page' },
    { at: t(2), level: 'slow', fn: 'adminTodoMore', ms: 4200, screen: 'todo' }, { at: t(3), level: 'slow', fn: 'adminTodoMore', ms: 6100 },
    { at: t(2), level: 'refusal', fn: 'memberSignIn', message: 'Wrong code.' }, { at: t(40), level: 'refusal', fn: 'memberSignIn', message: 'Wrong code.' },
    { at: t(2), level: 'network', fn: 'browser:submitPayment', code: 'offline', screen: 'pay' },
    { at: t(5), kind: 'error', fn: 'adminLedger', message: 'from before 2.64.0' },
  ];
  const g = E.groupIssues(rows, now);
  assert.deepStrictEqual(g.counts, { fault: { d1: 4, d7: 5 }, refusal: { d1: 1, d7: 2 }, slow: { d1: 2, d7: 2 }, network: { d1: 1, d7: 1 } });
  assert.deepStrictEqual(g.faults.map((x) => [x.op, x.n1, x.n7]), [['read', 1, 2], ['adminAlerts', 1, 1], ['adminLedger', 1, 1]]);
  const read = g.faults[0];
  assert.deepStrictEqual(read.requests[0].from, ['server', 'page'], "the server's record and the page's report of one reply are one request");
  assert.strictEqual(read.requests[0].n, 2); assert.strictEqual(read.requests[0].rid, 'aaaa2222');
  assert.deepStrictEqual(read.pg, ['57014']); assert.deepStrictEqual(read.causes, ['timeout']);
  assert.deepStrictEqual(g.loads.map((l) => [l.pid, l.n, l.ops]), [['p1', 3, ['read', 'adminAlerts']]]);
  assert.deepStrictEqual(g.slow.map((s) => [s.op, s.n7, s.worst, s.median]), [['adminTodoMore', 2, 6100, 5150]]);
  assert.deepStrictEqual(g.refusals.map((x) => [x.op, x.message, x.n1, x.n7]), [['memberSignIn', 'Wrong code.', 1, 2]]);
  assert.deepStrictEqual(g.network.map((x) => [x.op, x.kinds]), [['submitPayment', ['offline']]]);
});

/* The api itself (app.js handle) against a small made-up store: a refusal, a fault and a slow call are each kept. */
const S = 's-errs';
const call = (fn, data, { headers = {}, ctx } = {}) => handle(new Request('http://127.0.0.1/functions/v1/api', { method: 'POST', headers, body: JSON.stringify({ fn, data: { sid: S, ...data }, ...(ctx ? { ctx } : {}) }) }));
const records = (docs) => Object.entries(docs).filter(([p]) => p.startsWith(`societies/${S}/errors/`)).map(([, d]) => d);
function store() {
  const docs = { [`societies/${S}`]: { name: 'Made-up', helpCell: '0820000000' }, [`societies/${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', cell: '0821111111', status: 'active' } };
  const db = memDb(docs);
  // Reading the roster times out, as the live database did (Postgres 57014).
  const doc = db.doc;
  // The society's own record takes 5 ms, so a slow-call limit of 1 ms is passed for certain.
  db.doc = (path) => (path.endsWith('/stats/roster') ? { ...doc(path), get: async () => { throw timeout(); } }
    : path === `societies/${S}` ? { ...doc(path), get: async () => { await new Promise((ok) => setTimeout(ok, 5)); return doc(path).get(); } } : doc(path));
  env.db = db;
  return docs;
}

test('the api keeps a refusal, a fault (with 57014) and a slow call, each with level, version and request id, and sends the id back', async () => {
  const docs = store();
  const was = env.local;
  try {
    // A refusal: reading a member's record without signing in.
    const r1 = await call('read', { path: `societies/${S}/members/BP-0001` }, { ctx: { s: 'home', p: 'pageone1', v: '2.62.0' } });
    const b1 = await r1.json();
    assert.strictEqual(r1.status, 403); assert.match(b1.error.rid, /^[a-z2-9]{8}$/);
    // A fault: the roster read times out (joinInfo, the join page's numbers).
    const r2 = await call('joinInfo', {}, { ctx: { s: 'join', p: 'pagetwo2', v: VERSION } });
    const b2 = await r2.json();
    assert.strictEqual(r2.status, 500); assert.strictEqual(b2.error.message, 'Something went wrong. Please try again.');
    // A slow call: the local test stack may lower the limit for one call.
    env.local = true;
    const r3 = await call('helpInfo', {}, { headers: { 'x-test-slow-ms': '1' } });
    assert.strictEqual(r3.status, 200);
    env.local = false;
    const r4 = await call('helpInfo', {}, { headers: { 'x-test-slow-ms': '1' } });
    assert.strictEqual(r4.status, 200);
    const recs = records(docs);
    const refusal = recs.find((x) => x.level === 'refusal'), fault = recs.find((x) => x.level === 'fault'), slow = recs.filter((x) => x.level === 'slow');
    assert.ok(refusal && fault, 'both kept');
    assert.strictEqual(slow.length, 1, 'the test limit works only on the local test stack');
    assert.strictEqual(refusal.rid, b1.error.rid); assert.strictEqual(fault.rid, b2.error.rid);
    for (const x of [refusal, fault, slow[0]]) {
      assert.strictEqual(x.version, VERSION); assert.match(x.rid, /^[a-z2-9]{8}$/); assert.ok(Number.isFinite(x.ms)); assert.strictEqual(x.caller, 'none');
    }
    assert.strictEqual(fault.pg, '57014'); assert.strictEqual(fault.cause, 'timeout'); assert.strictEqual(fault.screen, 'join'); assert.strictEqual(fault.pid, 'pagetwo2');
    assert.strictEqual(refusal.pageVersion, '2.62.0'); assert.strictEqual(refusal.kind, 'refused'); assert.strictEqual(fault.kind, 'error');
    assert.strictEqual(slow[0].op, 'helpInfo');
    const text = JSON.stringify(recs);
    for (const bad of ['0821111111', '0820000000', 'Made Up']) assert.ok(!text.includes(bad), bad);
  } finally { env.local = was; }
});

test("a page's report keeps its type, phone kind, online and the server's request id; a network one is its own level", async () => {
  const docs = store();
  await call('clientIssue', { action: 'read', type: 'server', status: 500, code: 'internal', rid: 'abcd2345', pid: 'pagetwo2', screen: 'todo', version: VERSION, phone: 'Android 13 Chrome 120', online: true, cell: '0821111111' });
  await call('clientIssue', { action: 'submitPayment', type: 'offline', ms: 20000, screen: 'pay', version: VERSION, online: false, amount: 75, file: 'AAAA' });
  const recs = records(docs);
  const page = recs.find((x) => x.fn === 'browser:read'), net = recs.find((x) => x.fn === 'browser:submitPayment');
  assert.strictEqual(page.level, 'fault'); assert.strictEqual(page.rid, 'abcd2345'); assert.strictEqual(page.pid, 'pagetwo2'); assert.strictEqual(page.kind, 'browser');
  assert.match(page.message, /Phone: Android 13 Chrome 120, online$/);
  assert.strictEqual(net.level, 'network'); assert.strictEqual(net.code, 'offline'); assert.strictEqual(net.ms, 20000);
  const text = JSON.stringify(recs);
  for (const bad of ['0821111111', 'AAAA']) assert.ok(!text.includes(bad), bad);
});

test('each level has its own hourly limit, so refusals cannot crowd out faults', async () => {
  const docs = {};
  env.db = memDb(docs);
  for (let i = 0; i < E.PER_HOUR.refusal + 5; i++) await E.recordIssue(null, 'x', { sid: 's-cap' }, new ApiError('permission-denied', 'No.'));
  await E.recordIssue(null, 'y', { sid: 's-cap' }, new TypeError('broke'));
  const recs = Object.entries(docs).filter(([p]) => p.includes('/errors/')).map(([, d]) => d);
  assert.strictEqual(recs.filter((x) => x.level === 'refusal').length, E.PER_HOUR.refusal);
  assert.strictEqual(recs.filter((x) => x.level === 'fault').length, 1);
});

test("an admin's failed read goes to the society in its path (a read has no sid of its own)", () => {
  assert.strictEqual(E.sidOf({ parent: 'societies/s-abc/members' }, { email: 'a@x.test' }), 's-abc');
  assert.strictEqual(E.sidOf({ path: 'societies/s-abc/members/BP-0001' }, null), 's-abc');
  assert.strictEqual(E.sidOf({ sid: 's-one', parent: 'societies/s-two/members' }, null), 's-one');
  assert.strictEqual(E.sidOf({ path: 'users/x' }, null), '');
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.25.0 (the owner, 19 December 2026): "is checking" now shows whether the admin is ACTIVELY checking. While the payment is open
// on a screen that is showing, the admin site says "still checking" once a minute; each heartbeat keeps the claim 3 more minutes.
// No heartbeat for 3 minutes: free. A claim with no heartbeat (an older admin site) still lasts 10 minutes. Only the holder's
// heartbeat counts, and a heartbeat never takes a payment back. All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import * as r from '../../supabase/functions/api/lib/rules.js';
import * as site from '../../web/admin/claim.js';
import * as lib from '../../supabase/functions/api/lib/claim.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminChecking } from '../../supabase/functions/api/lib/admincalls.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';

const T0 = Date.parse('2026-12-19T08:00:00Z'), MIN = 60e3, SEC = 1e3;
const at = (ms) => ({ $date: new Date(ms).toISOString() });
const N = 'n@test.local', K = 'k@test.local';
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

/* ---------- the rule (claim.js, the same file on the server and the admin site) ---------- */

test('the times: 10 minutes without a heartbeat, 3 minutes after the last one, "active" for 2 minutes', () => {
  assert.deepStrictEqual([r.LEGACY_CLAIM_MIN, r.TOUCH_IDLE_MIN, r.CLAIM_IDLE_MIN, site.CLAIM_ACTIVE_SEC], [10, 10, 3, 120]);
  assert.deepStrictEqual([site.LEGACY_CLAIM_MIN, site.TOUCH_IDLE_MIN], [r.LEGACY_CLAIM_MIN, r.TOUCH_IDLE_MIN]);
  assert.strictEqual(r.CLAIM_MIN, undefined, '2.27.2: split into LEGACY_CLAIM_MIN and TOUCH_IDLE_MIN');
  assert.strictEqual(lib.confirmBlock, r.confirmBlock, 'the two-admin rule for confirming is claim.js too, the same on the admin site');
  assert.strictEqual(lib.claimEnd, r.claimEnd, 'rules.js uses claim.js itself, not a copy of the rule');
});

test('a heartbeat extends the claim: 3 minutes after the last one, past the 10 minutes', () => {
  const c = { by: 'Ntombi', email: N, at: at(T0), seen: at(T0 + 9 * MIN), until: at(T0 + 12 * MIN) };
  assert.strictEqual(r.claimEnd(c), T0 + 12 * MIN);
  assert.strictEqual(r.claimState(c, K, T0 + 11 * MIN), 'other', 'still checking after 11 minutes: the heartbeat kept it');
  assert.strictEqual(r.claimState({ ...c, seen: at(T0 + 20 * MIN) }, K, T0 + 22 * MIN), 'other');
  // claimEnd uses seen when there is one (a stored until that says otherwise does not count).
  assert.strictEqual(r.claimEnd({ ...c, until: at(T0 + 30 * MIN) }), T0 + 12 * MIN);
});

test('no heartbeat for 3 minutes frees it, well before the 10 minutes', () => {
  const c = { by: 'Ntombi', email: N, at: at(T0), seen: at(T0 + MIN), until: at(T0 + 4 * MIN) };
  assert.strictEqual(r.claimState(c, K, T0 + 4 * MIN - 1), 'other');
  assert.strictEqual(r.claimState(c, K, T0 + 4 * MIN), 'lapsed', 'free 3 minutes after the last heartbeat');
  assert.strictEqual(r.claimBlock(K, { checking: c }, T0 + 5 * MIN), '', 'anyone may decide it now');
  assert.strictEqual(r.claimState(c, N, T0 + 5 * MIN), 'mine', 'still the holder\'s own, until someone takes it');
});

test('a claim without seen (an admin site from before 2.25.0) still lasts 10 minutes', () => {
  const c = { by: 'Ntombi', email: N, at: at(T0), until: at(T0 + 10 * MIN) };
  assert.strictEqual(r.claimState(c, K, T0 + 9 * MIN), 'other', 'no heartbeat yet is not "not active"');
  assert.strictEqual(r.claimState(c, K, T0 + 10 * MIN), 'lapsed');
  assert.strictEqual(r.claimState({ by: 'Ntombi', email: N, at: at(T0) }, K, T0 + 9 * MIN), 'other', 'a mark from before 2.6.0: 10 minutes from when it was made');
  assert.strictEqual(r.claimBlock(K, { checking: c }, T0 + 3 * MIN), 'Ntombi is checking this payment (since 3 min). Ask them, or wait 7 min: then you can take it over.', 'the words of before');
});

test('the words the other admins read: active, idle, lapsed (no chip), and an older site', () => {
  const c = { by: 'Ntombi', email: N, at: at(T0) };
  // Active: a heartbeat in the last 2 minutes.
  const active = site.claimLook({ ...c, seen: at(T0 + 5 * MIN) }, K, T0 + 5 * MIN + 20 * SEC);
  assert.deepStrictEqual([active.state, active.line, active.chip], ['active', 'Ntombi is checking now (active 20 s ago)', 'Ntombi is checking now (active 20 s ago)']);
  assert.strictEqual(site.claimLook({ ...c, seen: at(T0 + 5 * MIN) }, K, T0 + 5 * MIN + 2 * SEC).line, 'Ntombi is checking now (active just now)');
  assert.strictEqual(site.claimLook({ ...c, seen: at(T0 + 5 * MIN) }, K, T0 + 6 * MIN + 30 * SEC).line, 'Ntombi is checking now (active 1 min ago)', 'one late heartbeat is fine');
  // Idle: opened 6 minutes ago, last active 2 minutes ago, free in 1 minute.
  const idle = site.claimLook({ ...c, seen: at(T0 + 4 * MIN) }, K, T0 + 6 * MIN);
  assert.deepStrictEqual([idle.state, idle.line, idle.chip], ['idle', 'Ntombi opened this 6 min ago but has not been active for 2 min. Free in 1 min.', 'Ntombi opened this 6 min ago but has not been active for 2 min. Free in 1 min.']);
  assert.strictEqual(site.claimLook({ ...c, seen: at(T0 + 4 * MIN) }, K, T0 + 6 * MIN + 30 * SEC).line, 'Ntombi opened this 7 min ago but has not been active for 2 min. Free in 1 min.', 'the minutes left never read 0');
  // Lapsed: no chip and no line; "Take it" just works.
  for (const look of [site.claimLook({ ...c, seen: at(T0 + 4 * MIN) }, K, T0 + 7 * MIN), site.claimLook(null, K, T0), site.claimLook({ ...c, seen: at(T0) }, N, T0)]) {
    assert.deepStrictEqual([look.line, look.chip], ['', '']);
  }
  assert.strictEqual(site.claimLook({ ...c, seen: at(T0 + 4 * MIN) }, K, T0 + 7 * MIN).state, 'lapsed');
  // An older admin site (no heartbeat): the words of before.
  const old = site.claimLook({ ...c, until: at(T0 + 10 * MIN) }, K, T0 + 3 * MIN);
  assert.deepStrictEqual([old.state, old.line, old.chip], ['opened', 'Ntombi is checking this (opened 3 min ago). You can take it over in 7 min.', 'Ntombi is checking']);
});

test('Confirm and Reject are refused with the same words, active or idle', () => {
  const c = { by: 'Ntombi', email: N, at: at(T0) };
  assert.strictEqual(r.claimBlock(K, { checking: { ...c, seen: at(T0 + 5 * MIN) } }, T0 + 5 * MIN + 20 * SEC), 'Ntombi is checking this payment now (active 20 s ago). Ask them, or pick a different one.');
  assert.strictEqual(r.claimBlock(K, { checking: { ...c, seen: at(T0 + 4 * MIN) } }, T0 + 6 * MIN), 'Ntombi opened this payment 6 min ago but has not been active for 2 min. Wait 1 min: then you can take it over.');
  assert.strictEqual(r.claimBlock(N, { checking: { ...c, seen: at(T0 + 4 * MIN) } }, T0 + 6 * MIN), '', 'never the holder');
});

/* ---------- the server (adminChecking), with a small in-memory store ---------- */

/** A tiny document store, as in dblreject.test.mjs: get/set/update, where ==, transactions (writes at the end). */
function memDb(docs) {
  const stamp = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'symbol' ? new Date() : v]));
  const snap = (path) => ({ id: path.split('/').pop(), exists: path in docs, data: () => (path in docs ? structuredClone(docs[path]) : undefined), ref: { path } });
  const write = (path, d, merge) => { docs[path] = merge && docs[path] ? { ...docs[path], ...stamp(d) } : stamp(d); };
  const update = (path, d) => { if (!(path in docs)) throw new Error(`No document to update: ${path}`); docs[path] = { ...docs[path], ...stamp(d) }; };
  const query = (path, filters = [], n = Infinity) => ({
    where: (f, op, v) => query(path, [...filters, [f, op, v]], n),
    limit: (k) => query(path, filters, k),
    orderBy: () => query(path, filters, n),
    get: async () => ({ docs: Object.keys(docs).filter((p) => p.startsWith(path + '/') && p.split('/').length === path.split('/').length + 1)
      .filter((p) => filters.every(([f, op, v]) => (op === 'in' ? v.includes(docs[p][f]) : docs[p][f] === v))).slice(0, n).map(snap) }),
  });
  let auto = 0;
  return {
    doc: (path) => ({ path, get: async () => snap(path), set: async (d, o) => write(path, d, o && o.merge), update: async (d) => update(path, d) }),
    collection: (path) => ({ ...query(path), add: async (d) => write(`${path}/a${++auto}`, d), doc: () => { const p = `${path}/a${++auto}`; return { path: p, set: async (d) => write(p, d) }; } }),
    getAll: async (...refs) => refs.map((x) => snap(x.path)),
    runTransaction: async (fn) => {
      const writes = [];
      const out = await fn({ get: async (x) => snap(x.path), set: (x, d, o) => writes.push(() => write(x.path, d, o && o.merge)), update: (x, d) => writes.push(() => update(x.path, d)), create: (x, d) => writes.push(() => write(x.path, d)) });
      writes.forEach((w) => w());
      return out;
    },
  };
}

const SID = 'demo', S = `societies/${SID}`;
const A = 'a@test.local', B = 'b@test.local', O = 'o@test.local';
function world() {
  return {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' },
    [`${S}/admins/${A}`]: { email: A, name: 'Admin A', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${O}`]: { email: O, name: 'Owner O', role: 'full', super: true, popia: { version: '2' } },
    [`${S}/calls/L-0007`]: { id: 'L-0007', amount: 75, open: true, openedAt: new Date(Date.now() - 48 * 36e5) },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/BP-0103`]: { bp: 'BP-0103', name: 'Made', surname: 'Up', status: 'active', credit: 0, regFee: { status: 'paid' }, calls: {} },
    [`${S}/payments/P-0601`]: { no: 'P-0601', bp: 'BP-0103', amount: 75, items: ['L-0007'], paidOn: '2026-12-19', status: 'to-check', receivedAt: new Date(Date.now() - 36e5) },
  };
}
let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, no: 'P-0601', ...data } });
const mark = () => docs[`${S}/payments/P-0601`].checking;
const ms = (v) => site.msOf(v);
const logs = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/log/`)).map(([, d]) => d);
/** Move the claim's times back, as if `min` minutes had passed. */
const ageBy = (min) => { const c = mark(); for (const k of ['at', 'seen', 'until']) if (c[k]) c[k] = new Date(ms(c[k]) - min * MIN); };

test.beforeEach(() => {
  env.secret = async () => 'unit-test-pepper';
  docs = world();
  env.db = memDb(docs);
});

test('opening from a 2.25.0 admin site: the claim starts with seen, so it is free 3 minutes after the admin went away', async () => {
  const t = Date.now();
  const o = await adminChecking(as(A, { live: true }));
  assert.strictEqual(o.mine, true);
  assert.ok(ms(mark().seen) >= t && ms(mark().until) - ms(mark().seen) === 3 * MIN, JSON.stringify(mark()));
  // An older admin site (no live): 10 minutes, no seen, as before.
  docs = world(); env.db = memDb(docs);
  await adminChecking(as(A, {}));
  assert.ok(!mark().seen && ms(mark().until) - ms(mark().at) === 10 * MIN);
});

test('the holder\'s heartbeat saves seen (the server\'s time) and moves until to seen + 3 minutes; never logged', async () => {
  await adminChecking(as(A, { live: true }));
  ageBy(2);
  const opened = ms(mark().at), t = Date.now();
  const h = await adminChecking(as(A, { beat: true }));
  assert.strictEqual(h.mine, true);
  assert.ok(ms(mark().seen) >= t, 'seen is now');
  assert.strictEqual(ms(mark().until), ms(mark().seen) + 3 * MIN);
  assert.strictEqual(ms(mark().at), opened, 'when it was opened does not change');
  assert.deepStrictEqual([mark().by, mark().email], ['Admin A', A]);
  assert.deepStrictEqual(logs(), [], 'no log line per heartbeat');
  // Heartbeats from an older claim (no seen yet) also count.
  docs = world(); env.db = memDb(docs);
  await adminChecking(as(A, {}));
  await adminChecking(as(A, { beat: true }));
  assert.ok(mark().seen && ms(mark().until) === ms(mark().seen) + 3 * MIN);
});

test('only the claim holder\'s heartbeat counts: another admin\'s call does not extend someone else\'s claim', async () => {
  await adminChecking(as(A, { live: true }));
  ageBy(2);
  const before = structuredClone(mark());
  const h = await adminChecking(as(B, { beat: true }));
  assert.ok(!h.mine);
  assert.strictEqual(h.by, 'Admin A');
  assert.deepStrictEqual(mark(), before, 'nothing changed');
  // Without a heartbeat it is free 3 minutes after the last one, whatever Admin B sent.
  ageBy(1.5);
  await adminChecking(as(B, { beat: true }));
  assert.ok(ms(mark().until) <= Date.now(), 'Admin A\'s claim has ended');
  assert.strictEqual(mark().email, A, 'Admin B\'s heartbeat did not take it either');
});

test('idle: anyone may take it, logged with "(the other admin was not active)"; the first admin\'s heartbeat does not take it back', async () => {
  await adminChecking(as(A, { live: true }));
  ageBy(1);
  // Admin A is still active: Admin B is told, and cannot decide it.
  const told = await adminChecking(as(B, { live: true }));
  assert.strictEqual(told.by, 'Admin A');
  assert.ok(told.seen, 'the card can say how long ago Admin A was active');
  await assert.rejects(adminDecidePayment(as(B, { decision: 'confirmed' })), /Admin A is checking this payment now \(active 1 min ago\)\. Ask them, or pick a different one\./);
  // Admin A walked away: no heartbeat for 3 minutes. Admin B takes it by opening it.
  ageBy(3);
  const took = await adminChecking(as(B, { live: true }));
  assert.strictEqual(took.mine, true);
  assert.deepStrictEqual([mark().by, mark().email], ['Admin B', B]);
  const line = logs().find((l) => l.action === 'Took over a payment');
  assert.strictEqual(line.details, 'P-0601 BP-0103 from Admin A (the other admin was not active)');
  // Admin A comes back: the heartbeat does not take it back, and says who is checking it now.
  const before = structuredClone(mark());
  const back = await adminChecking(as(A, { beat: true }));
  assert.deepStrictEqual([back.mine, back.lost, back.by, back.text], [undefined, true, 'Admin B', 'Admin B is checking this now.']);
  assert.deepStrictEqual(mark(), before, 'still Admin B\'s, unchanged');
  await assert.rejects(adminDecidePayment(as(A, { decision: 'confirmed' })), /Admin B is checking this payment now/);
  assert.strictEqual(logs().filter((l) => l.action === 'Took over a payment').length, 1, 'one log line, none for the heartbeats');
  // 2.27.2: Admin B walked away too. Admin A's heartbeat is not told "Admin B took this payment over": nobody holds it now.
  ageBy(4);
  const lapsed = structuredClone(mark());
  assert.deepStrictEqual(await adminChecking(as(A, { beat: true })), { free: true });
  assert.deepStrictEqual(mark(), lapsed, 'a heartbeat still never takes it: the admin site opens it again');
});

test('an older claim that ran out is logged as before; the owner\'s take-over with a reason is unchanged', async () => {
  await adminChecking(as(A, {}));
  ageBy(11);
  await adminChecking(as(B, { live: true }));
  assert.strictEqual(logs().find((l) => l.action === 'Took over a payment').details, 'P-0601 BP-0103 from Admin A (their 10 minutes had run out)');
  // Admin B is active; the owner takes it over early, with a reason.
  await assert.rejects(adminChecking(as(A, { takeOver: true, reason: 'in a hurry' })), /Only a super admin can take a payment over/);
  const t = await adminChecking(as(O, { live: true, takeOver: true, reason: 'Admin B is offline' }));
  assert.deepStrictEqual([t.mine, t.tookOver], [true, true]);
  assert.ok(logs().some((l) => l.details === 'P-0601 BP-0103 from Admin B, while they were still checking it: Admin B is offline'));
});

test('a heartbeat when nobody holds it says so; one for a decided payment changes nothing', async () => {
  assert.deepStrictEqual(await adminChecking(as(A, { beat: true })), { free: true });
  assert.strictEqual(mark(), undefined, 'a heartbeat never makes a claim');
  await adminChecking(as(A, { live: true }));
  assert.deepStrictEqual(await adminChecking(as(A, { release: true })), { released: true });
  assert.deepStrictEqual(await adminChecking(as(A, { beat: true })), { free: true });
  docs[`${S}/payments/P-0601`].status = 'confirmed';
  assert.deepStrictEqual(await adminChecking(as(A, { beat: true })), {});
});

/* ---------- the admin site ---------- */

test('the admin site: a heartbeat a minute only while the page shows and the payment is open; the 30-second refresh', () => {
  const items = read('web/admin/todoitems.js'), todo = read('web/admin/todo.js');
  assert.match(items, /const BEAT_MS = 60e3;/);
  assert.match(items, /document\.visibilityState !== 'visible'/);
  assert.match(items, /run\('adminChecking', \{ no, beat: true \}, false\)/);
  assert.match(items, /run\('adminChecking', \{ no: x\.no, live: true, \.\.\.extra \}/);
  assert.match(items, /Date\.now\(\) - usedAt > TOUCH_IDLE_MIN \* 60e3/, 'a laptop left open stops sending heartbeats');
  assert.match(items, /if \(document\.visibilityState !== 'visible'\) return;\n  usedAt = Date\.now\(\);/, '2.27.2: the page shown again counts as the admin being there');
  assert.match(items, /data-chk="\$\{esc\(x\.no\)\}">\$\{esc\(claimNow\(x\)\.line\)\}/, 'the card line');
  assert.match(todo, /class="chip warn" data-chk="\$\{esc\(p\.no\)\}">\$\{esc\(claimNow\(p\)\.chip\)\}/, 'the row chip');
  assert.match(todo, /\}, 30000\);/, 'the To do refresh runs every 30 seconds');
  assert.match(todo, /if \(tick % 2\) \{/, 'the whole of To do is still read once a minute');
  assert.match(todo, /if \(beating\(\) === x\.no\) beatStop\(\);/, 'deciding stops the heartbeat');
  assert.match(read('web/admin/shell.js'), /setTimeout\(claimCheck, 0\)/, 'leaving the list gives the claim back');
  assert.match(read('web/admin/sw.js'), /'claim\.js'/, 'the new page file is saved for offline use');
});

test('2.27.2: a payment this admin cannot confirm (confirmBlock) is not held by showing or touching it; rejecting it is', () => {
  const p = { no: 'P-0601', recordedBy: O, recordedVia: 'robot' };
  assert.match(site.confirmBlock(O, p), /Claude recorded this payment for you/);
  assert.strictEqual(site.confirmBlock(A, p), '', 'another admin can confirm it');
  assert.strictEqual(site.confirmBlock(A, { amountFixedBy: { byEmail: A } }), 'You changed the amount, so a different admin must confirm this payment.');
  const todo = read('web/admin/todo.js'), items = read('web/admin/todoitems.js');
  assert.match(todo, /releaseClaim\(claimPay\.last\); claimPay\.last = x\.no;\n  if \(!confirmBlocked\(x\)\) claimFor\(x\);/, 'a laptop: shown, not claimed');
  assert.match(todo, /if \(!reject && confirmBlocked\(x\)\) return;/, 'a phone: touched, not claimed');
  assert.match(todo, /wide\(\) \|\| \(S\.payOpen \|\| \[\]\)\[0\] !== x\.no\) return;/, '2.126.0: only the payment that is open, never one of the list');
  assert.match(todo, /phoneClaim\(x, d === 'rejected'\);/, 'a phone: Reject claims it');
  assert.match(todo, /if \(wide\(\) && d === 'rejected' && confirmBlocked\(x\) && !mineNow\(x\)\) claimFor\(x\);/, 'a laptop: Reject claims it');
  assert.match(items, /const blocked = confirmBlocked\(x\);\n  if \(blocked\) return `<p class=\"msg infonote\">\$\{esc\(blocked\)\}<\/p>`/, 'the card says why instead of the slide');
});

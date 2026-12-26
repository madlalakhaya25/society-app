// 2.78.0: To do opens in two waves, and one opening never asks the same thing twice (web/admin/todowaves.js). Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { onlyReads, doublesFrom, needsOf, inWaves, DBL_POLL_MS, DBL_OPEN_MS } from '../../web/admin/todowaves.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminRoster } from '../../supabase/functions/api/lib/adminroster.js';
import { rebuild } from '../../supabase/functions/api/lib/roster.js';
import { countDb } from './countdb.mjs';

const src = (f) => readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8');
const NOW = 1e12;

test('possible doubles: the poll keeps 5 minutes, an opening 1 minute and only when nothing was changed', () => {
  const kept = { at: NOW, changes: 4 }, from = (x) => doublesFrom({ kept, changes: 4, now: NOW + 1000, ...x });
  assert.strictEqual(from({}), 'kept', 'a list opened straight after To do');
  assert.strictEqual(from({ now: NOW + DBL_OPEN_MS }), 'ask', 'a minute later');
  assert.strictEqual(from({ changes: 6 }), 'ask', 'this admin saved something: never the old answer');
  assert.strictEqual(from({ changes: 6, poll: true }), 'kept', 'the poll, as before (2.63.1)');
  assert.strictEqual(from({ poll: true, now: NOW + DBL_POLL_MS }), 'ask');
  assert.strictEqual(from({ kept: null }), 'ask');
  assert.strictEqual(from({ kept: null, coming: { changes: 4 } }), 'wait', 'the same question is on its way');
  assert.strictEqual(from({ kept: null, coming: { changes: 2 } }), 'ask', 'it was asked before something was saved');
});

test('only calls that read leave the kept answer alone; every other call counts as a change', () => {
  for (const n of ['adminDoubles', 'adminTodoExtras', 'adminRoster', 'adminPayHistory']) assert.ok(onlyReads(n), n);
  for (const n of ['adminDecidePayment', 'adminRecordPayment', 'adminUndoPayment', 'adminDoubleKeep', 'adminFixAmount', 'adminDecideFix', 'somethingNew']) assert.ok(!onlyReads(n), n);
  assert.match(src('shell.js'), /changed\(\);\n {2}try \{ const r = await call\(name/, 'counted before it is sent');
  assert.match(src('shell.js'), /finally \{ changed\(\);/, 'and again when it is answered');
});

test('a list reads only what it shows', () => {
  assert.deepStrictEqual(needsOf('payments'), { brief: false, money: false });
  assert.deepStrictEqual(needsOf('approvals'), { brief: true, money: false });
  for (const t of ['requests', 'topay']) assert.deepStrictEqual(needsOf(t), { brief: false, money: true });
});

const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };
const soon = () => new Promise((r) => { setTimeout(r, 5); });

test('two waves: shown after the first, the rest added at the end, the extras never beside the doubles', async () => {
  const log = [], a = gate(), b = gate(), c = gate();
  const p = inWaves({ first: [() => { log.push('lists'); return a.p; }], second: [() => { log.push('doubles'); return b.p; }], last: () => { log.push('extras'); return c.p; }, shown: () => log.push('shown'), paint: (w) => log.push(w ? 'paint 1' : 'paint 2') });
  await soon(); assert.deepStrictEqual(log, ['lists'], 'the second wave waits for the first');
  a.open(); await soon(); assert.deepStrictEqual(log, ['lists', 'shown', 'paint 1', 'doubles'], 'shown before the rest is answered');
  b.open(); await soon(); assert.strictEqual(log.at(-1), 'extras');
  c.open(); await p; assert.strictEqual(log.at(-1), 'paint 2'); assert.strictEqual(log.length, 6);
});

test('two waves: a problem never leaves the page waiting, and an older opening never paints', async () => {
  const log = [], bad = () => Promise.reject(new Error('no signal'));
  await inWaves({ first: [bad], second: [bad, () => { throw new Error('x'); }], last: bad, shown: () => log.push('shown'), failed: (e) => log.push(e.message), paint: (w) => log.push(w) });
  assert.deepStrictEqual(log, ['no signal', 'shown', true, false]);
  const ok = async () => {}, painted = [];
  await inWaves({ first: [ok], second: [ok], last: ok, latest: () => false, paint: (w) => painted.push(w) });
  assert.deepStrictEqual(painted, []);
});

test('To do never says "All done" before the rest is in, and a late answer never replaces a newer list', () => {
  const todo = src('todo.js'), shell = src('shell.js');
  assert.ok(todo.indexOf(': S.restWait ?') > 0 && todo.indexOf(': S.restWait ?') < todo.indexOf('class="card alldone"'), 'checked first');
  assert.match(todo, /paint: \(waiting\) => \{ S\.restWait = waiting; if \(!bad\) paintRows\(\); else if \(here\(\)\) readFailed\(\$\('todorows'\), bad, rowsView\); \}/);
  assert.match(todo, /first: \[\(\) => loadFirst\(\)\.catch\(\(e\) => \{ bad = e; throw e; \}\)/, '2.97.0: what waits could not be read: said, never "All done"');
  assert.match(shell, /if \(S\.todo !== was\) return;/); assert.match(shell, /if \(S\.todo !== t\) return;/);
  assert.match(todo, /\(\) => reloadSociety\(60e3\)/, 'signing in has just read the society');
});

test('the open contributions come in one call: the same numbers as reading them and then asking', async () => {
  const S = 'societies/demo', docs = { [S]: { name: 'Test Society', levy: 75, popiaVersion: '1' }, [`${S}/admins/one@test.local`]: { name: 'One', role: 'full', popia: { version: '1' } },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: false, openedAt: new Date('2026-11-01') }, [`${S}/calls/L-0002`]: { id: 'L-0002', amount: 80, open: true, openedAt: new Date('2026-12-01') } };
  for (let n = 1; n <= 5; n++) docs[`${S}/members/BP-000${n}`] = { bp: `BP-000${n}`, name: 'Test', surname: `M${n}`, status: 'active', regFee: { status: 'paid' }, joinedAt: new Date('2026-01-01'), calls: n < 3 ? { 'L-0002': 'paid' } : {} };
  const { db, n, reset } = countDb(docs), was = env.db;
  env.db = db;
  try {
    await rebuild('demo');
    const as = (data) => ({ data: { sid: 'demo', ...data }, auth: { token: { email: 'one@test.local', email_verified: true, uid: 'u1' } } });
    const old = (await adminRoster(as({ op: 'calls', ids: ['L-0002'] }))).calls; reset();
    const now = (await adminRoster(as({ op: 'calls', open: true }))).calls;
    assert.deepStrictEqual(Object.keys(now), ['L-0002'], 'only the open one');
    assert.deepStrictEqual(now['L-0002'], { ...old['L-0002'], amount: 80 });
    assert.strictEqual(now['L-0002'].oweN, 3);
    assert.ok(n.docsRead < 6, `${n.docsRead} documents: the members are not read`);
    assert.ok(!('owe' in now['L-0002']), 'counts only, no names');
  } finally { env.db = was; }
});

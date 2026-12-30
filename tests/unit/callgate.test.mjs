// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.122.1: the admin pages' calls take turns (web/admin/callgate.js): a few reads at a time, a call that may save always at once, never
// joined and never repeated. Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { callGate, plainRead, PLAIN, HEAVY, MOST, HEAVY_MOST, HOLD_MS } from '../../web/admin/callgate.js';
import { onlyReads } from '../../web/admin/todowaves.js';
import { as, bank, eft, kase, member, pay, store, S } from './cases/build.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { countDb } from './countdb.mjs';

const tick = () => new Promise((r) => { setImmediate(r); });
/** A gate with calls answered by hand: ask(fn, data, who) and sent (each: name, answer, fail), in the order they were really sent. */
function desk(o = {}) {
  const sent = [], timers = [];
  let page = 1;
  const gate = callGate({ page: () => page, after: (f, ms) => timers.push({ f, ms }) - 1, stop: (i) => { if (timers[i]) timers[i].off = true; }, ...o });
  const ask = (fn, data = {}, who = 'one', name = fn) => gate(fn, data, () => new Promise((answer, fail) => { sent.push({ name, answer, fail }); }), who);
  return { ask, sent, names: () => sent.map((x) => x.name), open: (n) => { page = n; }, late: () => timers.filter((t) => !t.off).forEach((t) => { t.off = true; t.f(); }), timers };
}

test('a few reads at a time: the rest wait, and each answer lets the next one go', async () => {
  const d = desk(), all = Array.from({ length: MOST + 2 }, (_, i) => d.ask('read', { i }, 'one', `r${i}`));
  assert.strictEqual(d.sent.length, MOST);
  d.sent[0].answer('a'); assert.strictEqual(await all[0], 'a'); assert.strictEqual(d.sent.length, MOST + 1);
  d.sent[1].fail(new Error('no signal')); await assert.rejects(all[1], /no signal/); assert.strictEqual(d.sent.length, MOST + 2, 'a call that failed gives its place back too');
});

test('heavy reads of one page: two at a time, and a light read does not wait behind them', () => {
  const d = desk();
  for (const fn of ['adminPayers', 'adminLedger', 'adminDoubles']) d.ask(fn);
  d.ask('read', { x: 1 });
  assert.deepStrictEqual(d.names(), ['adminPayers', 'adminLedger', 'read']); assert.strictEqual(HEAVY_MOST, 2);
});

test('the page that is open now goes first, then the light reads, then the oldest', async () => {
  const d = desk();
  for (let i = 0; i < MOST; i++) d.ask('read', { i }, 'one', `first ${i}`);
  d.ask('read', { a: 1 }, 'one', 'old page');
  d.open(2);
  d.ask('adminLedger', {}, 'one', 'new, heavy'); d.ask('read', { b: 1 }, 'one', 'new, light 1'); d.ask('read', { b: 2 }, 'one', 'new, light 2');
  for (let i = 0; i < 4; i++) { d.sent[i].answer(1); await tick(); }
  assert.deepStrictEqual(d.names().slice(MOST), ['new, light 1', 'new, light 2', 'new, heavy', 'old page']);
});

test('a call that may save goes at once, however many reads are on their way or waiting; it is never joined', async () => {
  const d = desk();
  for (let i = 0; i < MOST + 5; i++) d.ask('read', { i });
  const before = d.sent.length, a = d.ask('adminUpdateRequest', { no: 'C-9001' }), b = d.ask('adminUpdateRequest', { no: 'C-9001' });
  assert.deepStrictEqual(d.names().slice(before), ['adminUpdateRequest', 'adminUpdateRequest'], 'both sent, at once: two presses are the server\'s to answer, as before');
  d.sent[before].answer('first'); d.sent[before + 1].fail(new Error('Already decided.'));
  assert.strictEqual(await a, 'first'); await assert.rejects(b, /Already decided/);
  assert.strictEqual(d.names().filter((n) => n === 'adminUpdateRequest').length, 2, 'and never sent again');
  for (const [fn, data] of [['adminDecidePayment', {}], ['somethingNew', {}], ['adminMoneyCheck', { run: true }], ['adminCreditHistory', {}], ['toString', {}], ['constructor', {}]]) {
    const n = d.sent.length; d.ask(fn, data).catch(() => {}); assert.strictEqual(d.sent.length, n + 1, fn);
  }
});

test('the same read at the same moment is sent once; other data or another sign-in is another read', async () => {
  const d = desk(), a = d.ask('adminPayers', { bp: 'x' }), b = d.ask('adminPayers', { bp: 'x' });
  d.ask('adminPayers', { bp: 'x' }, 'two');
  assert.strictEqual(d.sent.length, 2);
  d.sent[0].answer('same'); assert.deepStrictEqual(await Promise.all([a, b]), ['same', 'same']);
  d.ask('adminPayers', { bp: 'x' }); assert.strictEqual(d.sent.length, 3, 'answered: the next one is asked again, nothing is kept');
});

test('a read after a save never gets the answer of a read from before it', async () => {
  const d = desk();
  d.ask('read', { x: 1 }, 'one', 'before');
  const save = d.ask('adminDecidePayment').then(() => d.ask('read', { x: 1 }, 'one', 'after'));
  d.ask('read', { x: 1 }, 'one', 'while saving');
  assert.deepStrictEqual(d.names(), ['before', 'adminDecidePayment', 'while saving']);
  d.sent[1].answer('saved'); await tick();
  assert.deepStrictEqual(d.names().slice(3), ['after'], 'not joined to the one sent while it was saving');
  d.sent[3].answer('new'); assert.strictEqual(await save, 'new');
});

test('no answer on a bad connection: the place is given back after ten seconds, and the late answer still counts', async () => {
  const d = desk(), first = d.ask('read', { i: 0 });
  for (let i = 1; i <= MOST; i++) d.ask('read', { i });
  assert.strictEqual(d.sent.length, MOST); assert.ok(d.timers.every((t) => t.ms === HOLD_MS));
  d.late(); assert.strictEqual(d.sent.length, MOST + 1);
  d.sent[0].answer('late'); assert.strictEqual(await first, 'late');
});

test('the calls that may wait or be joined save nothing on the server', async () => {
  const lib = '../../supabase/functions/api/lib/';
  const m = Object.assign({}, ...await Promise.all(['app', 'admin', 'money', 'payout', 'callline', 'nightcheck'].map((f) => import(`${lib}${f}.js`))));
  const b = bank([['2026-11-10', eft('BP-9001'), 75]]);
  const docs = store(kase({ ...b, members: [member('BP-9001')], payments: [pay(9001, 'BP-9001', 75, '2026-11-10')] }));
  docs[`${S}/requests/C-9001`] = { no: 'C-9001', bp: 'BP-9001', callId: 'L-9001', status: 'approved', amount: 15000 };
  const c = countDb(docs); env.db = c.db;
  for (const fn of Object.keys(PLAIN).filter((x) => x !== 'read')) {
    const data = { ...(fn === 'adminPayoutBanked' ? { no: 'C-9001' } : {}), ...(fn === 'adminCreditHistory' ? { dryRun: true } : {}) };
    assert.ok(plainRead(fn, data), fn); assert.strictEqual(typeof m[fn], 'function', fn);
    c.reset(); await m[fn](as('super', data));
    assert.deepStrictEqual([c.n.writes, c.n.tx], [0, 0], `${fn} saves nothing`);
    if (fn !== 'adminCreditHistory') assert.ok(onlyReads(fn) || ['adminLedger', 'adminTopUps', 'adminPayers', 'adminFixMoney'].includes(fn), fn);
  }
  const reads = readFileSync(new URL(`${lib}reads.js`, import.meta.url), 'utf8');
  assert.ok(!/\.(set|update|create|delete|add)\(|runTransaction/.test(reads.replace(/new (Set|Map)\([^)]*\)/g, '')), 'read saves nothing');
  assert.ok(HEAVY.has('adminFlags') && !plainRead('adminFlags'), 'the flags keep a note of a new flag: at once, but the reads give way');
});

test('only the admin site takes turns, set before its first call; each caller gets its own copy of the answer', () => {
  const src = (f) => readFileSync(new URL(`../../web/${f}`, import.meta.url), 'utf8');
  assert.match(src('admin/shell.js'), /^useGate\(callGate\(\{ page: \(\) => S\.navN \|\| 0 \}\)\);/m);
  assert.ok(!/useGate\(/.test(src('member/app.js')));
  assert.match(src('admin/backend.js'), /return revive\(await \(gate \? gate\(fn, data, go, /);
  assert.match(src('admin/sw.js'), /'callgate\.js'/);
});

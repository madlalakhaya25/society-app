// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.122.1: To do, Money, Fix the money, a member's page and the money ledger read less, and say the same as a fresh read. Reads of the
// same collection at the same moment are shared (kept.js), and a plain read stopped at the database's time limit is asked once more
// (store.js). Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import { as, bank, call, CASH, eft, kase, member, pay, store, S } from './cases/build.mjs';
import { countDb } from './countdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import '../../supabase/functions/api/lib/app.js';
import * as admin from '../../supabase/functions/api/lib/admin.js';
import * as money from '../../supabase/functions/api/lib/money.js';
import * as payout from '../../supabase/functions/api/lib/payout.js';
import { bankNow } from '../../supabase/functions/api/lib/adminbankgap.js';
import { forgetKept, keptRead } from '../../supabase/functions/api/lib/kept.js';
import { AGAIN_MOST, AGAIN_WITHIN_MS, createStore } from '../../supabase/functions/api/lib/store.js';

const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };
const tick = () => new Promise((r) => { setImmediate(r); });

/** Six members, their payments and bank lines, one unexplained deposit, two requests; with a count of what is read. */
function world() {
  const bps = [1, 2, 3, 4, 5, 6].map((n) => `BP-900${n}`);
  const b = bank([...bps.map((bp, i) => [`2026-11-1${i}`, eft(bp), 75]), ['2026-11-20', CASH, 225]]);
  const docs = store(kase({ ...b, members: bps.map((bp, i) => member(bp, i < 4 ? { calls: { 'L-9001': { at: new Date('2026-11-12T08:00:00Z'), paid: 75 } } } : { cell: '0720000000' })),
    calls: [call(9001, '2026-11-01')], payments: bps.map((bp, i) => pay(9001 + i, bp, 75, `2026-11-1${i}`, i < 2 ? { fileHash: 'made-up' } : {})) }));
  docs[`${S}/requests/C-9001`] = { no: 'C-9001', bp: bps[0], callId: 'L-9001', status: 'approved', at: new Date('2026-11-05T08:00:00Z'), amount: 15000 };
  docs[`${S}/requests/C-9002`] = { no: 'C-9002', bp: bps[1], status: 'pending', at: new Date('2026-11-06T08:00:00Z'), amount: 15000 };
  const c = countDb(docs); env.db = c.db;
  return { docs, c };
}
const PAGES = {
  adminPayers: () => admin.adminPayers(as('super', {})), adminFlags: () => admin.adminFlags(as('super', {})), adminDoubles: () => admin.adminDoubles(as('super', {})),
  adminPayoutBanked: () => payout.adminPayoutBanked(as('super', { no: 'C-9001' })), adminBankGap: () => admin.adminBankGap(as('super', {})),
  adminBankSides: () => admin.adminBankSides(as('super', { fresh: true })), adminFixMoney: () => admin.adminFixMoney(as('super', {})),
  adminCreditHistory: () => admin.adminCreditHistory(as('super', { dryRun: true })), adminAdvanceFigures: () => money.adminAdvanceFigures(as('super', {})),
  adminLedger: () => money.adminLedger(as('super', {})),
};

test('every page says exactly what a fresh read says, before and after each change', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-25T08:00:00Z') });
  const { docs, c } = world(), noStamp = { ...c.db, rpc: undefined };
  const changes = [
    () => {},
    () => { docs[`${S}/payments/P-9003`] = { ...docs[`${S}/payments/P-9003`], amount: 50 }; },
    () => { docs[`${S}/payments/P-9004`] = { ...docs[`${S}/payments/P-9004`], status: 'undone' }; },
    () => { docs[`${S}/members/BP-9005`] = { ...docs[`${S}/members/BP-9005`], credit: 75, name: 'Changed', calls: { 'L-9001': { at: new Date(), paid: 75 } } }; },
    () => { docs[`${S}/calls/L-9001`] = { ...docs[`${S}/calls/L-9001`], amount: 80 }; },
    () => { delete docs[`${S}/payments/P-9006`]; delete docs[`${S}/ledger/pay-P-9006`]; },
    () => { docs[`${S}/others/M-9001`] = { no: 'M-9001', dir: 'in', amount: 225, paidOn: '2026-11-20', status: 'confirmed', kind: 'other' }; },
  ];
  for (const [i, change] of changes.entries()) {
    change();
    for (const [name, ask] of Object.entries(PAGES)) {
      env.db = noStamp; const fresh = await ask(); // a store that gives no stamp: nothing is kept or shared
      env.db = c.db; const [a, b] = await Promise.all([ask(), ask()]), again = await ask();
      for (const x of [a, b, again]) assert.deepStrictEqual(x, fresh, `${name}, change ${i}`);
    }
  }
});

test('opened again with nothing changed, the pages read a few small records, not the collections; the first time, each once', async () => {
  const { c } = world(), count = async (f) => { c.reset(); await f(); return c.n.docsRead; };
  for (const name of ['adminPayers', 'adminDoubles', 'adminAdvanceFigures', 'adminLedger', 'adminCreditHistory', 'adminPayoutBanked', 'adminFixMoney']) {
    env.db = { ...c.db, rpc: undefined }; const fresh = await count(PAGES[name]);
    env.db = { ...c.db }; const first = await count(PAGES[name]), again = await count(PAGES[name]);
    assert.ok(first <= fresh && again * 2 <= fresh, `${name}: ${fresh} records read fresh, ${first} the first time, ${again} again`);
    if (name === 'adminFixMoney') assert.ok(first < fresh, `its four checks share their reads: ${first} of ${fresh}`);
  }
});

test('one read at the same moment for the same stamp; a caller whose stamp shows a change reads again', async () => {
  let stamp = { n: 1, v: 1 }, reads = 0;
  const going = [];
  env.db = { rpc: async () => ({ ...stamp }) };
  const ask = () => keptRead('societies/demo/payments', 'x', () => { const g = gate(); going.push(g); const v = [`read ${++reads}`]; return g.p.then(() => v); });
  const a = ask(), b = ask(); await tick();
  assert.strictEqual(reads, 1, 'joined');
  stamp = { n: 1, v: 2 }; // something was saved while that read is on its way
  const late = ask(); await tick(); assert.strictEqual(reads, 2, 'never the read that began before the change');
  going[1].open(); assert.deepStrictEqual(await late, ['read 2']);
  going[0].open(); assert.deepStrictEqual(await Promise.all([a, b]), [['read 1'], ['read 1']]);
  assert.deepStrictEqual(await ask(), ['read 2'], 'the older read, answered last, is not what is kept'); assert.strictEqual(reads, 2);
});

test('a read that fails fails for all who waited, and the next one reads again', async () => {
  let n = 0; env.db = { rpc: async () => ({ n: 1, v: 1 }) };
  const ask = () => keptRead('societies/demo/payments', 'x', async () => { if (++n === 1) throw new Error('stopped'); return ['ok']; });
  const r = await Promise.allSettled([ask(), ask()]);
  assert.deepStrictEqual(r.map((x) => x.status), ['rejected', 'rejected']); assert.deepStrictEqual(await ask(), ['ok']); assert.strictEqual(n, 2);
});

test('closing a month and accepting a proposal still read everything themselves', async () => {
  const { c } = world(), soc = { levy: 75, regFee: 65 };
  await bankNow('demo', soc, { show: true }); forgetKept();
  env.db = { ...c.db }; await money.adminLedger(as('super', {})); // the kept reads are filled
  c.reset(); await bankNow('demo', soc);
  assert.ok(c.n.docsRead >= 6 * 3, 'the payments, the members and the lines are read, not taken from the kept reads');
  assert.strictEqual(c.n.stamps, 1, 'its own one stamp, as before');
});

/* ---------- the store: once more, for a plain read only ---------- */
const answer = (status, body) => ({ ok: status === 200, status, text: async () => JSON.stringify(body) });
const STOPPED = () => answer(500, { code: '57014', message: 'canceling statement due to statement timeout' });
function storeOf(replies, o = {}) {
  const asked = [], waits = [];
  const s = createStore({ url: 'http://db.test', key: 'k', fetchImpl: async (url) => { asked.push(url.split('/').pop()); return replies.length ? replies.shift()() : answer(200, []); }, wait: async (ms) => { waits.push(ms); }, ...o });
  return { s, asked, waits };
}

test('a plain read stopped at the time limit is asked once more, after a short random wait', async (t) => {
  t.mock.method(console, 'error', () => {});
  const q = storeOf([STOPPED]); await q.s.collection('societies/demo/payments').get();
  assert.deepStrictEqual(q.asked, ['doc_query', 'doc_query']); assert.ok(q.waits.length === 1 && q.waits[0] >= 150 && q.waits[0] <= 600);
  const g = storeOf([STOPPED, () => answer(200, [{ path: 'societies/demo', data: { a: 1 }, version: 1 }])]);
  assert.deepStrictEqual((await g.s.doc('societies/demo').get()).data(), { a: 1 }); assert.deepStrictEqual(g.asked, ['doc_get', 'doc_get']);
  const st = storeOf([STOPPED, () => answer(200, { n: 1 })]); assert.deepStrictEqual(await st.s.rpc('doc_stamp', {}), { n: 1 });
  const twice = storeOf([STOPPED, STOPPED, STOPPED]); await assert.rejects(twice.s.collection('societies/demo/payments').get(), (e) => e.pg === '57014');
  assert.strictEqual(twice.asked.length, 2, 'once, not more');
});

test('a save is never sent twice, and no other problem is asked again', async () => {
  const w = storeOf([STOPPED]); await assert.rejects(w.s.doc('societies/demo/payments/P-9001').set({ a: 1 }));
  assert.deepStrictEqual(w.asked, ['doc_commit']); assert.strictEqual(w.waits.length, 0);
  const other = storeOf([STOPPED]); await assert.rejects(other.s.rpc('server_secret', {})); assert.deepStrictEqual(other.asked, ['server_secret']);
  const bad = storeOf([() => answer(500, { code: '53300', message: 'too many connections' })]); await assert.rejects(bad.s.collection('societies/demo/payments').get()); assert.strictEqual(bad.asked.length, 1);
});

test('not when there is no time left, and only a few second tries at the same moment', async (t) => {
  t.mock.method(console, 'error', () => {});
  let now = 0; const slow = storeOf([() => { now += AGAIN_WITHIN_MS + 1; return STOPPED(); }], { clock: () => now });
  await assert.rejects(slow.s.collection('societies/demo/payments').get()); assert.strictEqual(slow.asked.length, 1);
  const g = gate(), many = AGAIN_MOST + 3, busy = storeOf(Array.from({ length: many }, () => STOPPED), { wait: () => g.p });
  const all = Array.from({ length: many }, () => busy.s.collection('societies/demo/payments').get().then(() => 'ok', () => 'stopped'));
  await tick(); g.open();
  assert.strictEqual((await Promise.all(all)).filter((x) => x === 'ok').length, AGAIN_MOST);
});

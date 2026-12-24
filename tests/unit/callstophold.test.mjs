// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.76.0: a stopped contribution (callstop.js) and the hold check, which since 2.65.0 reads once, keeps what it read in memory and skips
// a run when nothing changed (adminmembers.js). A stop that is not finished is never skipped, a finished one is, and a member is never
// put on hold for it from what was read before it was stopped. Made-up data only, on an invented clock.
import test from 'node:test';
import assert from 'node:assert';
import { countDb } from './countdb.mjs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { maybeApplyHolds } from '../../supabase/functions/api/lib/adminmembers.js';
import * as roster from '../../supabase/functions/api/lib/roster.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { canon } from '../../supabase/functions/api/lib/same.js';

const S = 'societies/demo', DAY = 864e5, H = 36e5, MIN = 60e3, T = Date.UTC(2026, 5, 1, 10, 0);
const bp = (i) => `BP-${String(i).padStart(4, '0')}`, M = (i) => `${S}/members/${bp(i)}`, NOTE = `${S}/private/holdcheck`, L11 = `${S}/calls/L-0011`;

/** L-0010 is open and due at T + 4 days; L-0011 was due at T - 1 day and was stopped at T, but the server went away before anybody's
 * money moved. 1 to 20 paid it; 21 to 25 did not and are on hold for it; 26's payment does not say what it was for (put right later). */
function world() {
  const docs = { [S]: { name: 'Invented', levy: 75, payout: 15000 } };
  docs[`${S}/calls/L-0010`] = { id: 'L-0010', open: true, amount: 75, openedAt: new Date(T - DAY), due: new Date(T + 4 * DAY) };
  docs[L11] = { id: 'L-0011', open: false, amount: 75, requestNo: 'C-0011', openedAt: new Date(T - 6 * DAY), due: new Date(T - DAY), closedAt: new Date(T), stopped: { at: new Date(T), by: 'Admin One', no: 'C-0011', doneAt: null } };
  docs[`${S}/requests/C-0011`] = { no: 'C-0011', bp: bp(30), status: 'disputed', callId: null, stops: [{ callId: 'L-0011' }] };
  for (let i = 1; i <= 30; i++) {
    const paid = i <= 20 || i >= 26;
    docs[M(i)] = { bp: bp(i), name: 'Made', surname: `Up${i}`, cell: `07100000${String(i).padStart(2, '0')}`, status: 'active', joinedAt: new Date(T - 90 * DAY), regFee: { status: 'paid', paidAt: new Date(T - 90 * DAY) },
      calls: { 'L-0010': 'paid', ...(paid ? { 'L-0011': 'paid' } : {}) }, credit: 0, creditLog: [], family: [], ...(paid ? {} : { onHold: { since: new Date(T - DAY), callId: 'L-0011', fromDue: true } }) };
    if (paid) docs[`${S}/payments/P-${2000 + i}`] = { no: `P-${2000 + i}`, bp: bp(i), amount: 75, items: ['L-0011'], status: 'confirmed', receivedAt: new Date(T - 3 * DAY), decidedAt: new Date(T - 3 * DAY),
      applied: { paid: ['L-0011'], credit: 0, roundup: 0, short: {}, partBefore: {}, parts: { reg: 0, contrib: i === 26 ? 20 : 75, ahead: 0, extra: 0 } } };
  }
  const list = Object.entries(docs).filter(([k]) => k.startsWith(`${S}/members/`)).map(([, m]) => roster.entry(m)).sort((a, b) => (a.bp < b.bp ? -1 : 1));
  docs[`${S}/stats/roster`] = { list, updatedAt: new Date(T - DAY) };
  docs[S].counts = { ...roster.counts(list), at: new Date(T - DAY) };
  return docs;
}
const REAL = Date.now() - 10 * MIN; // times from the real clock (a credit line) differ by a few ms between two copies
const norm = (v) => (v instanceof Date ? (v.getTime() >= REAL ? 'real-now' : v.getTime()) : Array.isArray(v) ? v.map(norm) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, norm(x)])) : v);
const state = (docs) => canon(norm(Object.fromEntries(Object.keys(docs).filter((k) => !/\/(log|credits|errors)\//.test(k) && k !== NOTE).sort().map((k) => [k, docs[k]]))));
const quiet = async (fn) => { const was = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = was; } };

test('an unfinished stop is gone on with at every run and never skipped; a finished one is skipped, with the same result as never skipping', async () => {
  const a = world(), b = world(), ca = countDb(a), cb = memDb(b); // b has no doc_stamp: it always runs in full
  const full = [], skipped = [], realA = ca.db.runTransaction, realB = cb.runTransaction;
  // The first run stops part way too, in both: after three members the store does not answer any more.
  const dying = (real) => { let left = 3; return async (fn) => { if (left-- <= 0) throw new Error('gone'); return real(fn); }; };
  const at = (h) => T + h * H;
  for (let now = at(0.25); now <= at(6); now += 15 * MIN) {
    if (now === at(2)) for (const d of [a, b]) d[`${S}/payments/P-2026`].applied.parts.contrib = 75; // put right by a person
    if (now === at(4)) for (const d of [a, b]) Object.assign(d[M(22)], { onHold: { since: new Date(T - DAY), callId: 'L-0011', fromDue: true } }); // an old change saved late
    ca.db.runTransaction = now === at(0.25) ? dying(realA) : realA;
    cb.runTransaction = now === at(0.25) ? dying(realB) : realB;
    env.db = ca.db;
    const before = rules.toMs((a[NOTE] || {}).full), stampBefore = !!(a[NOTE] || {}).stamp;
    await quiet(() => maybeApplyHolds('demo', now, 0));
    if (now === at(0.25)) {
      assert.deepStrictEqual([a[L11].stopped.doneAt, a[NOTE].stamp], [null, undefined], 'not finished: no note that would let the next run skip');
      assert.strictEqual(Object.keys(a).filter((k) => a[k].credit === 75).length, 3);
      env.db = cb; await quiet(() => maybeApplyHolds('demo', now, 0));
      continue;
    }
    if (rules.toMs(a[NOTE].full) !== before || !a[NOTE].stamp) full.push((now - T) / H); else { skipped.push((now - T) / H); assert.ok(stampBefore); }
    env.db = cb; await maybeApplyHolds('demo', now, 0);
    if (now < at(2)) assert.deepStrictEqual([a[L11].stopped.doneAt, a[L11].stopped.stuck.map((x) => x.bp), a[NOTE].stamp], [null, [bp(26)], undefined], `${(now - T) / H} h`);
    else assert.ok(a[L11].stopped.doneAt);
  }
  for (const h of [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 4]) assert.ok(full.includes(h), `a full run at ${h} h`);
  assert.ok(skipped.length >= 6 && skipped.every((h) => h > 2), `skipped at ${skipped.join(', ')} h`);
  for (const d of [a, b]) {
    for (let i = 1; i <= 30; i++) assert.deepStrictEqual([d[M(i)].credit, d[M(i)].calls, d[M(i)].onHold], [i <= 20 || i >= 26 ? 75 : 0, { 'L-0010': 'paid' }, undefined], bp(i));
    assert.deepStrictEqual([d[L11].stopped.members, d[L11].stopped.total], [25, 1875]);
  }
  assert.strictEqual(state(a), state(b));
});

/** Run the hold check, with something else saved right after it has read everything it keeps in memory. */
async function runWith(docs, now, meanwhile) {
  const base = memDb(docs);
  let hit = false;
  env.db = { ...base, collection: (path) => {
    const c = base.collection(path);
    if (!path.endsWith('/payments') || hit) return c;
    const wrap = (q) => ({ ...q, where: (...x) => wrap(q.where(...x)), limit: (n) => wrap(q.limit(n)), get: async () => { const out = await q.get(); if (!hit) { hit = true; await meanwhile(); } return out; } });
    return wrap(c);
  } };
  await maybeApplyHolds('demo', now, 0);
  env.db = base;
  assert.ok(hit);
}

test('stopped just after the check read who owes it: nobody is put on hold for it, by any of its steps', async () => {
  const docs = world(), now = T + H;
  Object.assign(docs[L11], { open: true, closedAt: null, stopped: null });
  Object.assign(docs[`${S}/calls/L-0010`], { openedAt: new Date(T - 7 * DAY), due: new Date(T - 2 * DAY) });
  for (let i = 21; i <= 25; i++) delete docs[M(i)].onHold;
  const hold = (id) => ({ since: new Date(T - 2 * H), callId: id, fromDue: true });
  // 21: owes L-0011 only. 22: on hold for L-0010, which money paid ahead pays now. 23: on hold for L-0010, joined after it was due.
  Object.assign(docs[M(22)], { calls: {}, credit: 75, creditLog: [{ amount: 75, reason: 'Added by hand', at: new Date(T - DAY) }], onHold: hold('L-0010') });
  docs[`${S}/calls/L-0012`] = { id: 'L-0012', open: true, amount: 75, openedAt: new Date(T - 100 * DAY), due: new Date(T - 95 * DAY) };
  Object.assign(docs[M(23)], { calls: { 'L-0010': 'paid' }, onHold: hold('L-0012') });
  for (let i = 1; i <= 30; i++) if (i !== 23) docs[M(i)].calls['L-0012'] = 'paid';
  const same = structuredClone(docs);
  // Without a stop each of them is on hold for L-0011 after this run: the test would see a hold that should not be there.
  env.db = memDb(same); await maybeApplyHolds('demo', now, 0);
  assert.deepStrictEqual([21, 22, 23].map((i) => (same[M(i)].onHold || {}).callId), ['L-0011', 'L-0011', 'L-0011']);
  await runWith(docs, now, () => { Object.assign(docs[L11], { open: false, stopped: { at: new Date(now), by: 'Admin One', no: 'C-0011', doneAt: new Date(now), members: 0, total: 0 } }); });
  assert.deepStrictEqual([21, 22, 23].map((i) => docs[M(i)].onHold), [undefined, undefined, undefined]);
  assert.deepStrictEqual([docs[M(22)].credit, docs[M(22)].calls['L-0010']], [0, 'credit'], 'and their money still pays the other one');
});

test('closed before it was stopped: a member still kept owing it at that moment is not put on hold', async () => {
  const docs = world(), now = T + 5 * H, kept = { amount: 75, openedAt: new Date(T - 6 * DAY), due: new Date(T - DAY), closedAt: new Date(T), extraUntil: new Date(T + 4 * H) };
  Object.assign(docs[L11], { stopped: null });
  delete docs[M(21)].onHold; docs[M(21)].arrears = { 'L-0011': kept };
  const same = structuredClone(docs);
  env.db = memDb(same); await maybeApplyHolds('demo', now, 0);
  assert.strictEqual(same[M(21)].onHold.callId, 'L-0011', 'without a stop they are');
  await runWith(docs, now, () => { docs[L11].stopped = { at: new Date(now), by: 'Admin One', no: 'C-0011', doneAt: null }; });
  assert.strictEqual(docs[M(21)].onHold, undefined);
  docs[`${S}/payments/P-2026`].applied.parts.contrib = 75;
  await maybeApplyHolds('demo', now + 15 * MIN, 0);
  assert.deepStrictEqual([docs[M(21)].arrears, docs[M(21)].onHold, docs[M(21)].holds], [undefined, undefined, undefined]);
  assert.ok(docs[L11].stopped.doneAt);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.65.0: the hold check skips a run when nothing it reads has changed and nothing has fallen due (adminmembers.js holdSkip). Proven
// here by running two copies of the same invented society side by side, every 15 minutes for more than three days: one that may skip,
// one that always runs in full (as before). After every run both hold exactly the same records. The clock crosses the pay-by time of a
// contribution, the end of extra time an admin gave, the end of extra time on a contribution kept owing, the opening of the next
// contribution in line, and 72 hours after a hold ended; records also change in between. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { countDb } from './countdb.mjs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { maybeApplyHolds, holdSkip, nextHoldTime, HOLD_FULL_EVERY } from '../../supabase/functions/api/lib/adminmembers.js';
import * as roster from '../../supabase/functions/api/lib/roster.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { canon } from '../../supabase/functions/api/lib/same.js';

const S = 'societies/demo', DAY = 864e5, H = 36e5, MIN = 60e3;
const T = Date.UTC(2026, 5, 1, 10, 0); // the pay-by time of L-0011, long before the real clock (see norm)
const bp = (i) => `BP-${String(i).padStart(4, '0')}`, M = (i) => `${S}/members/${bp(i)}`;

/** 40 members. 1-20 paid both open contributions; 21-30 paid only L-0010 (on hold at T); 31 has extra time on L-0011 until T + 2 h;
 * 32 was kept owing the closed L-0009 with extra time until T + 26 h; 33 is on hold for L-0010 (money paid ahead added at T + 5 h).
 * C-0007, an approved death, waits in line: its contribution opens once L-0011's time to pay is over (at T). */
function world() {
  const docs = { [S]: { name: 'Invented', levy: 75, regFee: 65, maxMembers: 400, payout: 15000 } };
  docs[`${S}/calls/L-0009`] = { id: 'L-0009', open: false, amount: 75, person: 'Closed Nine', openedAt: new Date(T - 12 * DAY), due: new Date(T - 7 * DAY), closedAt: new Date(T - 5 * DAY) };
  docs[`${S}/calls/L-0010`] = { id: 'L-0010', open: true, amount: 75, person: 'Open Ten', openedAt: new Date(T - 6 * DAY), due: new Date(T - DAY) };
  docs[`${S}/calls/L-0011`] = { id: 'L-0011', open: true, amount: 75, person: 'Open Eleven', openedAt: new Date(T - 5 * DAY), due: new Date(T) };
  for (let i = 1; i <= 40; i++) {
    const calls = i <= 20 || i >= 34 ? { 'L-0010': 'paid', 'L-0011': 'paid' } : i <= 32 ? { 'L-0010': 'paid' } : {};
    const m = { bp: bp(i), name: 'Made', surname: `Up${i}`, cell: `07100000${String(i).padStart(2, '0')}`, status: 'active', joinedAt: new Date(T - 90 * DAY),
      regFee: { status: 'paid' }, calls, credit: 0, creditLog: [], family: [{ id: 'p1', name: 'Kin', surname: `Up${i}`, role: 'next-of-kin', addedAt: new Date(T - 90 * DAY) }] };
    if (i === 31) m.extra = { 'L-0011': { until: new Date(T + 2 * H), by: 'Admin One', reason: 'Made-up reason' } };
    if (i === 32) Object.assign(m, { calls: { 'L-0010': 'paid', 'L-0011': 'paid' }, arrears: { 'L-0009': { amount: 75, person: 'Closed Nine', openedAt: new Date(T - 12 * DAY), due: new Date(T - 7 * DAY), closedAt: new Date(T - 5 * DAY), extraUntil: new Date(T + 26 * H) } } });
    if (i === 33) m.onHold = { since: new Date(T - DAY), callId: 'L-0010', fromDue: true };
    docs[M(i)] = m;
  }
  docs[`${S}/requests/C-0007`] = { no: 'C-0007', status: 'approved', inLine: { at: new Date(T - 2 * DAY) }, bp: bp(5), member: 'Made Up5', certName: 'Invented Person', dateOfDeath: '2026-05-28', approvedBy: 'Admin One' };
  docs[`${S}/private/line`] = { waiting: ['C-0007'], callId: 'L-0011' };
  docs[`${S}/private/counters`] = { nextCall: 11 };
  const list = Object.entries(docs).filter(([k]) => k.startsWith(`${S}/members/`)).map(([, m]) => roster.entry(m)).sort((a, b) => (a.bp < b.bp ? -1 : 1));
  docs[`${S}/stats/roster`] = { list, updatedAt: new Date(T - DAY) };
  docs[S].counts = { ...roster.counts(list), at: new Date(T - DAY) };
  return docs;
}

// Times taken from the real clock (a credit line, the end of a hold paid from money paid ahead) differ by a few ms between the two
// copies; every time on the invented timeline is long before the real clock, so those are told apart and compared as "now".
const REAL = Date.now() - 10 * MIN;
const norm = (v) => {
  if (v instanceof Date) return v.getTime() >= REAL ? 'real-now' : v.getTime();
  if (Array.isArray(v)) return v.map(norm);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, norm(x)]));
  return v;
};
/** Everything both copies hold, but the check's own note, the log (compared as lines) and credit lines (counted). */
function state(docs) {
  const keep = Object.keys(docs).filter((k) => !/\/(log|credits)\//.test(k) && k !== `${S}/private/holdcheck`).sort();
  const logs = Object.keys(docs).filter((k) => k.includes('/log/')).map((k) => `${docs[k].action} | ${docs[k].details}`).sort();
  return { docs: canon(norm(Object.fromEntries(keep.map((k) => [k, docs[k]])))), logs, credits: Object.keys(docs).filter((k) => k.includes('/credits/')).length };
}

test('skipping never changes what the hold check does: a copy that may skip and one that always runs in full stay the same', async () => {
  const a = world(), b = world(), ca = countDb(a), cb = memDb(b); // b has no doc_stamp: it always runs in full, as before 2.65.0
  const full = [], events = [];
  let skipped = 0, runs = 0;
  const changes = {
    [T + 5 * H]: (d) => { d[M(33)].credit = 75; }, // money paid ahead added for a member on hold: paid from it at the next run
    [T + 30 * H]: (d) => { d[`${S}/payments/P-0900`] = { no: 'P-0900', bp: bp(22), amount: 75, items: ['L-0011'], status: 'to-check', receivedAt: new Date(T + 30 * H), paidOn: '2026-06-02' }; },
  };
  for (let now = T - H; now <= T + 80 * H; now += 15 * MIN) {
    if (changes[now]) { changes[now](a); changes[now](b); }
    env.db = ca.db;
    const before = rules.toMs((a[`${S}/private/holdcheck`] || {}).full);
    const heldA = await maybeApplyHolds('demo', now, 0);
    env.db = cb;
    const heldB = await maybeApplyHolds('demo', now, 0);
    runs++;
    const ran = rules.toMs(a[`${S}/private/holdcheck`].full) !== before;
    if (ran) full.push(now); else skipped++;
    assert.strictEqual(heldA, heldB, `${(now - T) / H} h: the same number put on hold`);
    assert.deepStrictEqual(state(a), state(b), `${(now - T) / H} h: both copies hold the same records`);
    if (heldA) events.push([(now - T) / H, heldA]);
  }
  // On time: at T, the 10 who did not pay L-0011; at T + 2 h, the end of the extra time; at T + 26 h, the contribution kept owing.
  assert.deepStrictEqual(events, [[0, 10], [2, 1], [26, 1]]);
  for (let i = 21; i <= 30; i++) assert.strictEqual(rules.toMs(a[M(i)].onHold.since), T, `${bp(i)} from the pay-by time`);
  assert.strictEqual(rules.toMs(a[M(31)].onHold.since), T + 2 * H);
  assert.strictEqual(rules.toMs(a[M(32)].onHold.since), T + 26 * H);
  // The next contribution in line opened at T. The member given money paid ahead at T + 5 h had L-0010 paid from it at that run;
  // L-0011 is late too, so they stay on hold for it (rules.holdAgain), as without skipping.
  assert.strictEqual(rules.toMs(a[`${S}/calls/L-0012`].openedAt), T);
  assert.strictEqual(a[M(33)].calls['L-0010'], 'credit');
  assert.strictEqual(a[M(33)].onHold.callId, 'L-0011');
  // Full runs at each time that matters, and when records changed; otherwise at least once an hour. Most runs are skipped.
  for (const t of [T, T + 2 * H, T + 5 * H, T + 26 * H, T + 30 * H]) assert.ok(full.includes(t), `a full run at ${(t - T) / H} h`);
  for (let i = 1; i < full.length; i++) assert.ok(full[i] - full[i - 1] <= HOLD_FULL_EVERY, `never more than an hour without a full run (${(full[i - 1] - T) / H} h)`);
  console.log(`# ${runs} runs: ${full.length} in full, ${skipped} skipped`);
  assert.ok(skipped > runs * 0.6, `${skipped} of ${runs} skipped`);
});

test('holdSkip: only with the same stamp, within the hour, before the next due time, and never when the clock went back', () => {
  const stamp = { n: 10, v: 55, at: '2026-12-24T10:00:00.000001+00:00' }, full = new Date(T);
  const last = { at: full, full, stamp, next: new Date(T + 2 * H) };
  assert.strictEqual(holdSkip(last, { ...stamp }, T + 15 * MIN), true);
  assert.strictEqual(holdSkip(last, { ...stamp, v: 56 }, T + 15 * MIN), false, 'something was saved');
  assert.strictEqual(holdSkip(last, { ...stamp, n: 11 }, T + 15 * MIN), false, 'a record was added or removed');
  assert.strictEqual(holdSkip(last, stamp, T + 2 * H), false, 'the next due time has come');
  assert.strictEqual(holdSkip({ ...last, next: null }, stamp, T + HOLD_FULL_EVERY), false, 'an hour since the last full run');
  assert.strictEqual(holdSkip(last, stamp, T - MIN), false, 'the clock is before the last full run');
  assert.strictEqual(holdSkip(last, null, T + MIN), false, 'no stamp (an older database, or a problem): run in full');
  assert.strictEqual(holdSkip({ at: full }, stamp, T + MIN), false, 'the last run did not finish');
  assert.strictEqual(holdSkip(undefined, stamp, T + MIN), false);
});

test('nextHoldTime: the earliest due time, end of extra time or end of extra time on a contribution kept owing still to come', () => {
  const facts = {
    open: [{ id: 'L-1', openedAt: new Date(T - 5 * DAY), due: new Date(T) }, { id: 'L-2', openedAt: new Date(T - DAY), due: new Date(T + 4 * DAY) }],
    members: [{ bp: 'BP-0001', extra: { 'L-1': { until: new Date(T + 3 * H) } } }, { bp: 'BP-0002', arrears: { 'L-0': { extraUntil: new Date(T + 5 * H) } } }],
  };
  assert.strictEqual(nextHoldTime(facts, T - H), T);
  assert.strictEqual(nextHoldTime(facts, T), T + 3 * H);
  assert.strictEqual(nextHoldTime(facts, T + 3 * H), T + 5 * H);
  assert.strictEqual(nextHoldTime(facts, T + 5 * H), T + 4 * DAY);
  assert.strictEqual(nextHoldTime(facts, T + 5 * DAY), 0, 'nothing left to come');
  assert.strictEqual(nextHoldTime({ open: [], members: [] }, T), 0);
});

test('when the stamp cannot be had, every run is in full, as before', async () => {
  const docs = world(), c = countDb(docs);
  c.db.rpc = async () => { throw new Error('function doc_stamp does not exist'); };
  env.db = c.db;
  const quiet = console.error;
  console.error = () => {};
  try {
    await maybeApplyHolds('demo', T + H, 0);
    c.reset();
    await maybeApplyHolds('demo', T + H + 15 * MIN, 0);
  } finally { console.error = quiet; }
  assert.ok(c.n.docsRead > 40, 'the members were read: a full run');
  assert.ok(!docs[`${S}/private/holdcheck`].stamp);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.50.0: one contribution at a time. Approved deaths wait in line; the next contribution opens once the one before it has had its
// 5 days to pay (or is closed), in the order they were approved, and never two at once. Made-up names and data only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { approveOnce } from '../../supabase/functions/api/lib/admincalls.js';
import { openNext, runningUntil, lineDates, lineNow, leaveLine } from '../../supabase/functions/api/lib/callline.js';
import { waitsInLine, toPayCount } from '../../web/admin/adminnav.js';

const S = 'societies/x', DAY = 864e5, T0 = Date.parse('2026-12-07T10:00:00Z');
const society = { levy: 75, payout: 15000 }, admin = { name: 'Admin One', email: 'one@test.local' };
const req = (n) => ({ no: `C-000${n}`, bp: 'BP-0001', member: 'Test Main', person: `Gogo Test${n}`, status: 'pending', dateOfDeath: '2026-12-05' });
const setup = (extra = {}) => {
  const docs = { [S]: { ...society }, ...Object.fromEntries([1, 2, 3, 4].map((n) => [`${S}/requests/C-000${n}`, req(n)])),
    [`${S}/members/BP-0002`]: { bp: 'BP-0002', status: 'active', credit: 75, joinedAt: new Date('2026-11-01'), calls: {} }, ...extra };
  env.db = memDb(docs); return docs;
};
const approve = (docs, n, now) => approveOnce('x', `C-000${n}`, { ...docs[`${S}/requests/C-000${n}`] }, { status: 'approved', certName: `Gogo Test${n}`, approvedBy: 'Admin One' }, society, admin, now);
const opened = (docs) => Object.keys(docs).filter((p) => p.startsWith(`${S}/calls/`)).map((p) => docs[p]);

test('four deaths approved on one day: one contribution opens now, the others one by one, each due 5 days after the one before', async () => {
  const docs = setup();
  assert.deepStrictEqual(await approve(docs, 1, T0), { callId: 'L-0001', isNew: true });
  for (const n of [2, 3, 4]) assert.deepStrictEqual(await approve(docs, n, T0 + n * 1000), { callId: null, isNew: false, waiting: true });
  assert.strictEqual(opened(docs).length, 1);
  assert.ok(docs[`${S}/requests/C-0002`].inLine && !docs[`${S}/requests/C-0002`].callId);
  assert.deepStrictEqual(await lineNow('x', T0 + DAY), { 'C-0002': T0 + 5 * DAY, 'C-0003': T0 + 10 * DAY, 'C-0004': T0 + 15 * DAY }, 'a fourth waits up to 15 days');
  assert.strictEqual(await openNext('x', T0 + 5 * DAY - 1), null, 'members still have time to pay the first');
  for (const [k, n] of [[1, 2], [2, 3], [3, 4]]) {
    const at = T0 + k * 5 * DAY;
    assert.strictEqual(await openNext('x', at), `L-000${n}`);
    assert.strictEqual(await openNext('x', at), null, 'never two at once');
    const c = docs[`${S}/calls/L-000${n}`], r = docs[`${S}/requests/C-000${n}`];
    assert.deepStrictEqual([c.person, c.requestNo, c.amount, c.open, rules.callDue(c)], [`Gogo Test${n}`, `C-000${n}`, 75, true, at + 5 * DAY]);
    assert.deepStrictEqual([r.callId, r.inLine], [`L-000${n}`, null]);
  }
  assert.strictEqual(await openNext('x', T0 + 90 * DAY), null, 'nobody is left in line');
});

test('money paid ahead pays the next one when it opens, and nobody owes one that still waits', async () => {
  const docs = setup({ [`${S}/calls/L-0001`]: { id: 'L-0001', open: true, amount: 75, person: 'A', openedAt: new Date(T0), due: new Date(T0 + 5 * DAY) }, [`${S}/private/counters`]: { nextCall: 1 } });
  docs[`${S}/members/BP-0002`].calls = { 'L-0001': 'paid' };
  assert.ok((await approve(docs, 2, T0 + DAY)).waiting, 'a contribution opened before the line existed counts too');
  assert.deepStrictEqual(docs[`${S}/members/BP-0002`].calls, { 'L-0001': 'paid' });
  assert.strictEqual(await openNext('x', T0 + 5 * DAY), 'L-0002');
  assert.deepStrictEqual([docs[`${S}/members/BP-0002`].calls['L-0002'], docs[`${S}/members/BP-0002`].credit], ['credit', 0]);
});

test('closed early: the next opens without waiting for the 5 days', async () => {
  const docs = setup(); await approve(docs, 1, T0); await approve(docs, 2, T0);
  docs[`${S}/calls/L-0001`].open = false;
  assert.strictEqual(await openNext('x', T0 + DAY), 'L-0002');
});

test('set back to Pending while it waits: it leaves the line; approved again, it joins at the end', async () => {
  const docs = setup(); for (const n of [1, 2, 3]) await approve(docs, n, T0);
  Object.assign(docs[`${S}/requests/C-0002`], { status: 'pending', inLine: null });
  await leaveLine('x', 'C-0002');
  assert.deepStrictEqual(Object.keys(await lineNow('x', T0)), ['C-0003']);
  await approve(docs, 2, T0);
  assert.deepStrictEqual(Object.keys(await lineNow('x', T0)), ['C-0003', 'C-0002']);
  // Still listed but no longer approved (its save stopped halfway): skipped, and the next one opens.
  Object.assign(docs[`${S}/requests/C-0003`], { status: 'rejected' });
  await openNext('x', T0 + 5 * DAY);
  assert.strictEqual(docs[`${S}/calls/L-0002`].requestNo, 'C-0002');
});

test('nothing running: an approval opens at once; one approved before keeps its contribution', async () => {
  const docs = setup({ [`${S}/calls/L-0001`]: { id: 'L-0001', open: true, amount: 75, person: 'A', openedAt: new Date(T0 - 6 * DAY), due: new Date(T0 - DAY) }, [`${S}/private/counters`]: { nextCall: 1 } });
  assert.strictEqual((await approve(docs, 1, T0)).callId, 'L-0002', 'an open contribution past its due time does not hold up the next');
  docs[`${S}/requests/C-0001`].status = 'pending';
  assert.deepStrictEqual(await approve(docs, 1, T0), { callId: 'L-0002', isNew: false });
});

test('the dates, what the family sees and the count of families to pay', async () => {
  const c = { id: 'L-1', open: true, openedAt: new Date(T0), due: new Date(T0 + 5 * DAY) };
  assert.strictEqual(runningUntil([c, { ...c, open: false, due: new Date(T0 + 9 * DAY) }], T0), T0 + 5 * DAY);
  assert.strictEqual(runningUntil([c], T0 + 5 * DAY), 0);
  assert.deepStrictEqual(lineDates(['C-1'], [], T0), { 'C-1': T0 });
  const x = { ...req(1), status: 'approved', inLine: { at: new Date(T0) }, approvedAt: new Date(T0) };
  assert.strictEqual(rules.memberRequestView(x, null, T0 + 5 * DAY).opens, new Date(T0 + 5 * DAY).toISOString());
  assert.ok(!('opens' in rules.memberRequestView({ ...x, status: 'pending' }, null, T0)), 'only once approved');
  assert.ok(waitsInLine(x) && !waitsInLine({ ...x, callId: 'L-1' }));
  assert.strictEqual(toPayCount({ requests: [x, { status: 'approved', callId: 'L-1' }] }), 1);
});

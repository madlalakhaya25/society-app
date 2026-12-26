// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.8, "Approvals: drop a bank-line repair that can't go ahead" (the owner, 26 Dec 2026: three of Claude's move repairs the server
// refuses, "Nothing to ask for: no row is OK now", and no Dismiss in Approvals). A repair row refused (not harmless) gets Dismiss as every
// other group; a row only a super admin can accept keeps none. Dismiss drops it through adminBankRepairDrop with a typed reason (one for
// several, each its own save and log line): open rows only, never the robot, a reason required (3+ letters, never 9+ digits). A row
// dropped already is a harmless "already done". Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as AP from '../../supabase/functions/api/lib/approvals.js';
import { forgetKept } from '../../supabase/functions/api/lib/kept.js';
import { adminApprovals, adminApprovalsDecide } from '../../supabase/functions/api/lib/adminapprovals.js';
import { adminBankRepairDrop } from '../../supabase/functions/api/lib/adminbankrepair.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { DROP_WHY, dropProblem, dropRows, dropAsk } from '../../web/admin/apwarn.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const keyOf = (i) => `L${i.toString(16).padStart(16, '0')}`;
const payNo = (i) => `P-${String(i).padStart(4, '0')}`;
const repId = (i) => `move-${keyOf(i)}-${payNo(100 + i)}`;
const REASON = 'Checked: the bank line is on the right payment';

/**
 * The owner (super admin), two (full) and three (limited). For each i: P-0(100+i) and P-0(200+i), both confirmed R75; bank line i is
 * already tied to P-0(100+i), so Claude's open move repair "from P-0(200+i) to P-0(100+i)" can never go ahead (gone).
 */
function world(n) {
  const docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/owner@test.local`]: adm('owner', { super: true }), [`${S}/admins/two@test.local`]: adm('two'),
    [`${S}/admins/three@test.local`]: adm('three', { role: 'limited' }),
    [`${S}/members/BP-0007`]: { bp: 'BP-0007', name: 'Made', surname: 'Up', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog: [], family: [] },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0007', n: 'Made', s: 'Up' }] },
  };
  for (let i = 1; i <= n; i++) {
    const k = keyOf(i), to = payNo(100 + i), from = payNo(200 + i), d = day(5 + i);
    for (const no of [to, from]) docs[`${S}/payments/${no}`] = { no, bp: 'BP-0007', amount: 75, status: 'confirmed', method: 'EFT', paidOn: d, items: [], recordedBy: 'two@test.local', receivedAt: ago(9), decidedAt: ago(8) };
    docs[`${S}/statementLines/${k}`] = { key: k, d, desc: 'PAYMENT RECEIVED BP0007', amount: 75, payNos: [to], bp: 'BP-0007', how: 'admin' };
    docs[`${S}/bankRepairs/${repId(i)}`] = { id: repId(i), kind: 'move', payNo: to, lineKey: k, fromPayNo: from, toPayNo: to, evidence: 'the reference on the bank line', status: 'open', by: 'Claude for Owner', robot: true, at: ago(2) };
  }
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://files.invalid/x' }; env.waitUntil = null;
  env.timeBudget = undefined;
  forgetKept();
  return docs;
}
const keysOf = (n) => Array.from({ length: n }, (_, i) => `rep:${repId(i + 1)}`);
const logs = (docs, action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
const rowsOf = async (who) => (await adminApprovals(as(who, {}))).rows.filter((r) => r.group === 'rep');

/* ---------------- the rows ---------------- */

test('a refused repair row shows Dismiss to the super admin; another full admin (only a super admin accepts) sees none', async () => {
  world(3);
  const before = await rowsOf('owner');
  assert.deepStrictEqual(before.map((r) => [r.state, r.dismiss]), [['accept', false], ['accept', false], ['accept', false]], 'not tried yet: Accept, no Dismiss');
  const a = await adminApprovalsDecide(as('owner', { step: 'accept', keys: keysOf(3) }));
  assert.strictEqual(a.done, 0);
  assert.ok(a.results.every((x) => !x.ok && /Nothing to ask for: no row is OK now/.test(x.error) && !x.harmless), JSON.stringify(a.results));
  const rows = await rowsOf('owner');
  assert.deepStrictEqual(rows.map((r) => [r.state, r.dismiss, r.calm]), [['refused', true, false], ['refused', true, false], ['refused', true, false]]);
  const two = await rowsOf('two');
  assert.deepStrictEqual(two.map((r) => [r.state, r.dismiss]), [['blocked', false], ['blocked', false], ['blocked', false]], 'a super admin can act: no Dismiss');
  assert.ok(two.every((r) => /^Only a super admin accepts bank line repairs/.test(r.whyNot)));
});

test('rowState (pure): a repair row gets Dismiss as other groups do, except when only a super admin may accept it', () => {
  const row = { key: `rep:${repId(1)}`, group: 'rep', next: 'accept', mayAccept: 'yes' };
  assert.strictEqual(AP.rowState(row, null, 'owner@test.local', { why: 'Nothing to ask for: no row is OK now.' }).dismiss, true);
  assert.strictEqual(AP.rowState(row, null, 'owner@test.local', { why: `${repId(1)} was already dropped.` }).dismiss, false, 'harmless: no Dismiss');
  assert.strictEqual(AP.rowState(row, null, 'owner@test.local').dismiss, false, 'not refused: no Dismiss');
  const blocked = (why) => AP.rowState({ ...row, mayAccept: why }, null, 'two@test.local').dismiss;
  assert.strictEqual(blocked('Only a super admin accepts bank line repairs (all the rows that are right now, as one fix).'), false);
  assert.strictEqual(blocked('The bank line is not saved any more.'), true, 'blocked for another reason: Dismiss');
  assert.strictEqual(blocked('It is about your own membership. A different admin must deal with it.'), false);
});

/* ---------------- Dismiss drops it ---------------- */

test('Dismiss drops each repair with the typed reason: its own save and log line, one Approvals line, gone from the inbox', async () => {
  const docs = world(3);
  await adminApprovalsDecide(as('owner', { step: 'accept', keys: keysOf(3) }));
  const r = await adminApprovalsDecide(as('owner', { step: 'reject', keys: keysOf(3), why: `  ${DROP_WHY}  ` }));
  assert.strictEqual(r.done, 3, JSON.stringify(r.results));
  assert.deepStrictEqual(r.results.map((x) => x.status), ['dropped', 'dropped', 'dropped']);
  for (let i = 1; i <= 3; i++) {
    const x = docs[`${S}/bankRepairs/${repId(i)}`];
    assert.deepStrictEqual([x.status, x.dropReason, x.droppedBy, x.droppedByEmail], ['dropped', DROP_WHY, 'Admin owner', 'owner@test.local']);
  }
  const lines = logs(docs, 'Bank line repair dropped');
  assert.strictEqual(lines.length, 3, 'one log line a row');
  assert.ok(lines.every((l) => String(l.details).endsWith(`: ${DROP_WHY}`)), JSON.stringify(lines));
  assert.ok(logs(docs, 'Approvals').some((l) => /^3 of 3 turned down: move-/.test(l.details)));
  assert.deepStrictEqual(await rowsOf('owner'), [], 'dropped rows leave the inbox');
  // Nothing about the money changed.
  assert.deepStrictEqual(docs[`${S}/statementLines/${keyOf(1)}`].payNos, [payNo(101)]);
  assert.strictEqual(docs[`${S}/payments/${payNo(201)}`].status, 'confirmed');
});

test('any full admin may drop one (as on Fix the money); the chips still turn repairs down too; never a limited admin', async () => {
  const docs = world(2);
  const r = await adminApprovalsDecide(as('two', { step: 'reject', keys: [keysOf(2)[0]], why: REASON }));
  assert.strictEqual(r.done, 1, JSON.stringify(r.results));
  assert.strictEqual(docs[`${S}/bankRepairs/${repId(1)}`].dropReason, REASON);
  const c = await adminApprovalsDecide(as('two', { step: 'reject', keys: [keysOf(2)[1]], chip: 'fixed' }));
  assert.strictEqual(c.done, 1);
  assert.strictEqual(docs[`${S}/bankRepairs/${repId(2)}`].dropReason, 'Already fixed (Approvals)');
  await assert.rejects(adminApprovalsDecide(as('three', { step: 'reject', keys: keysOf(1), why: REASON })), /Only full admins/);
});

/* ---------------- what is refused ---------------- */

test('the robot is refused, in Approvals and on the drop itself', async () => {
  const docs = world(1);
  const before = JSON.stringify(docs[`${S}/bankRepairs/${repId(1)}`]);
  await assert.rejects(adminApprovalsDecide(robot({ step: 'reject', keys: keysOf(1), why: REASON })));
  await assert.rejects(adminBankRepairDrop(robot({ id: repId(1), reason: REASON })));
  assert.strictEqual(JSON.stringify(docs[`${S}/bankRepairs/${repId(1)}`]), before);
});

test('no reason is refused (nor too short, nor 9 or more digits), on both ways; a typed reason is for repair rows only', async () => {
  const docs = world(1);
  for (const why of ['', '   ', 'ok', '082 123 4567 phoned, all fine']) {
    await assert.rejects(adminApprovalsDecide(as('owner', { step: 'reject', keys: keysOf(1), why })), /Say why|9 or more digits/, JSON.stringify(why));
    await assert.rejects(adminBankRepairDrop(as('owner', { id: repId(1), reason: why })), /Say why|9 or more digits/, JSON.stringify(why));
  }
  await assert.rejects(adminApprovalsDecide(as('owner', { step: 'reject', keys: keysOf(1) })), /Choose why/, 'no reason and no chip');
  await assert.rejects(adminApprovalsDecide(as('owner', { step: 'reject', keys: [...keysOf(1), 'flag:F-0001'], why: REASON })), /bank line repairs only/);
  await assert.rejects(adminApprovalsDecide(as('owner', { step: 'accept', keys: keysOf(1), why: REASON })), /bank line repairs only/);
  assert.strictEqual(docs[`${S}/bankRepairs/${repId(1)}`].status, 'open', 'nothing dropped');
});

test('a row dropped already is a harmless "already done"; the drop on Fix the money says the same', async () => {
  const docs = world(2);
  await adminBankRepairDrop(as('two', { id: repId(1), reason: REASON }));
  const r = await adminApprovalsDecide(as('owner', { step: 'reject', keys: keysOf(2), why: DROP_WHY }));
  assert.strictEqual(r.done, 1);
  const x = r.results.find((y) => y.key === keysOf(2)[0]);
  assert.deepStrictEqual([x.ok, x.already, x.harmless, x.error], [false, true, true, `${repId(1)} was already dropped.`]);
  assert.strictEqual(docs[`${S}/bankRepairs/${repId(1)}`].dropReason, REASON, 'the first reason stays');
  await assert.rejects(adminBankRepairDrop(as('two', { id: repId(2), reason: REASON })), /was already dropped/);
  assert.ok(AP.harmless(`${repId(2)} was already dropped.`) && AP.harmless(`${repId(2)} was already done.`));
});

/* ---------------- the page ---------------- */

test('the page (pure helpers): the reason box starts with the owner words; the same reason rule; one question for several', () => {
  assert.strictEqual(DROP_WHY, AP.DROP_WHY);
  assert.strictEqual(DROP_WHY, 'No longer needed: the bank line is already in order');
  assert.strictEqual(dropProblem(DROP_WHY), '');
  assert.match(dropProblem('  '), /Say why/);
  assert.match(dropProblem('ID 8001015009087'), /9 or more digits/);
  for (const why of ['', 'ab', DROP_WHY, 'ID 8001015009087', 'line L0000000000000001']) assert.strictEqual(dropProblem(why) === '', !AP.dropWhyOf(why).error, why);
  const rows = [{ key: 'rep:a', group: 'rep', no: 'move-a', dismiss: true }, { key: 'rep:b', group: 'rep', dismiss: false }, { key: 'flag:F-0001', group: 'flag', dismiss: true }];
  assert.deepStrictEqual(dropRows(rows).map((r) => r.key), ['rep:a']);
  assert.match(dropAsk([rows[0]]).title, /^Drop move-a\?/);
  assert.match(dropAsk([rows[0], rows[0]]).title, /^Drop these 2 bank line repairs\?/);
  const page = src('web/admin/approvals.js');
  assert.ok(/data-apdropall/.test(page) && /value: DROP_WHY/.test(page) && /send\('reject', rows\.map\(\(r\) => r\.key\), b, \{ why: why\.trim\(\) \}/.test(page));
});

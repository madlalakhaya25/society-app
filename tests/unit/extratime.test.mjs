// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0, the owner's decision of 19 Dec 2026: extra time on one contribution. At most 3 extra days, once per contribution per member,
// asked before the due time with a reason, and a different full admin confirms it. No hold for that contribution until the new
// time; after it the normal hold applies. All names, numbers and dates are made up.
import test from 'node:test';
import assert from 'node:assert';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import * as X from '../../supabase/functions/api/lib/extratime.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { adminExtraTime, adminSetExtraTime } from '../../supabase/functions/api/lib/adminextra.js';
import { maybeApplyHolds } from '../../supabase/functions/api/lib/adminmembers.js';
import { adminCloseCall } from '../../supabase/functions/api/lib/admindoubles.js';
import { dueFor } from '../../web/member/streak.js';
import { memDb } from './memdb.mjs';

const H = 36e5, DAY = 24 * H;
const T0 = Date.now();
const CALL = { id: 'L-0901', amount: 75, open: true, openedAt: new Date(T0 - DAY), due: new Date(T0 + 4 * DAY) };
const DUE = rules.callDue(CALL);

test('the owner\'s defaults: on, at most 3 days; a super admin can change them (1 to 7)', () => {
  assert.deepStrictEqual(X.extraSettings({}), { on: true, maxDays: 3 });
  assert.deepStrictEqual(X.extraSettings({ extraTime: { on: false, maxDays: 2 } }), { on: false, maxDays: 2 });
  assert.strictEqual(X.extraUntil(CALL, 2), DUE + 2 * DAY);
});

test('the hold check: no hold during the extra days, the normal hold after them; other members are not changed', () => {
  const given = { bp: 'BP-0901', status: 'active', calls: {}, joinedAt: new Date(T0 - 90 * DAY), extra: { 'L-0901': { until: new Date(DUE + 2 * DAY), days: 2 } } };
  const other = { bp: 'BP-0902', status: 'active', calls: {}, joinedAt: new Date(T0 - 90 * DAY) };
  assert.deepStrictEqual(rules.holdsDue([given, other], [CALL], DUE + H), { 'BP-0902': 'L-0901' }, 'after the due time: only the member without extra time');
  assert.deepStrictEqual(rules.holdsDue([given, other], [CALL], DUE + 2 * DAY + H), { 'BP-0901': 'L-0901', 'BP-0902': 'L-0901' }, 'after the extra days: the normal hold');
  assert.strictEqual(rules.memberDue(given, CALL), DUE + 2 * DAY);
  assert.strictEqual(rules.memberDue(other, CALL), DUE);
  assert.strictEqual(dueFor(given, CALL, rules.whenMs), DUE + 2 * DAY, 'the member page counts to the same time');
});

test('asking: before the due time, 1 to 3 days, a reason, not on hold, once per contribution', () => {
  const m = { bp: 'BP-0901', status: 'active', calls: {}, joinedAt: new Date(T0 - 90 * DAY) };
  const ok = { member: m, call: CALL, days: 3, reason: 'Paid on Friday when she gets paid', now: T0 };
  assert.strictEqual(X.askBlock(ok), '');
  assert.match(X.askBlock({ ...ok, days: 4 }), /Choose 1 to 3 extra days/);
  assert.match(X.askBlock({ ...ok, reason: 'ok' }), /reason/);
  assert.match(X.askBlock({ ...ok, now: DUE + 60e3 }), /only before the due time/);
  assert.match(X.askBlock({ ...ok, member: { ...m, onHold: { since: new Date(), callId: 'L-0900' } } }), /already on hold/);
  assert.match(X.askBlock({ ...ok, before: { status: 'given' } }), /once per contribution/);
  assert.match(X.askBlock({ ...ok, member: { ...m, extra: { 'L-0901': { until: new Date() } } } }), /once per contribution/);
  assert.match(X.askBlock({ ...ok, member: { ...m, calls: { 'L-0901': 'P-0901' } } }), /does not owe/);
  assert.match(X.askBlock({ ...ok, society: { extraTime: { on: false, maxDays: 3 } } }), /switched off/);
});

/* ---------- the server: two different full admins ---------- */

const SID = 'demo', S = `societies/${SID}`;
const OWNER = 'o@test.local', A = 'a@test.local', B = 'b@test.local', L = 'l@test.local';
let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const member = () => docs[`${S}/members/BP-0901`];
const logs = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/log/`)).map(([, d]) => d.action);
const holdCheck = (at) => { delete docs[`${S}/private/holdcheck`]; return maybeApplyHolds(SID, at); };

test.beforeEach(() => {
  env.secret = async () => 'unit-test-pepper';
  docs = {
    [S]: { name: 'Demo', levy: 75, popiaVersion: '2' },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } },
    [`${S}/admins/${A}`]: { email: A, name: 'Admin A', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${L}`]: { email: L, name: 'Admin L', role: 'limited', popia: { version: '2' } },
    [`${S}/calls/L-0901`]: { ...CALL },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/BP-0901`]: { bp: 'BP-0901', name: 'Invented', surname: 'Person', cell: '0820000901', status: 'active', joinedAt: new Date(T0 - 90 * DAY), credit: 0, regFee: { status: 'paid' }, calls: {}, family: [] },
    [`${S}/members/BP-0902`]: { bp: 'BP-0902', name: 'Other', surname: 'Person', cell: '0820000902', status: 'active', joinedAt: new Date(T0 - 90 * DAY), credit: 0, regFee: { status: 'paid' }, calls: {}, family: [] },
  };
  env.db = memDb(docs);
});

test('one full admin asks, the same admin cannot confirm it, a different full admin does; then no hold until the new time', async () => {
  const id = 'L-0901_BP-0901';
  await assert.rejects(adminExtraTime(as(L, { op: 'ask', bp: 'BP-0901', callId: 'L-0901', days: 2, reason: 'Paid on Friday' })), /full admin|Full admins|permission/i);
  await adminExtraTime(as(A, { op: 'ask', bp: 'BP-0901', callId: 'L-0901', days: 2, reason: 'Paid on Friday' }));
  assert.strictEqual(member().extra, undefined, 'nothing changes on the member until a second admin confirms');
  await assert.rejects(adminExtraTime(as(A, { op: 'give', id })), /different full admin/);
  await assert.rejects(adminExtraTime(as(A, { op: 'ask', bp: 'BP-0901', callId: 'L-0901', days: 1, reason: 'Asked again today' })), /already waiting/);
  await assert.rejects(adminExtraTime({ auth: { token: { robot: true, email: ROBOT_EMAIL } }, data: { sid: SID, op: 'give', id } }), /Claude \(the robot\) cannot do this/);
  const r = await adminExtraTime(as(B, { op: 'give', id }));
  assert.strictEqual(new Date(r.until).getTime(), DUE + 2 * DAY);
  assert.deepStrictEqual([member().extra['L-0901'].days, member().extra['L-0901'].askedBy, member().extra['L-0901'].givenBy], [2, 'Admin A', 'Admin B']);
  assert.ok(logs().includes('Extra time asked') && logs().includes('Extra time given'));
  await assert.rejects(adminExtraTime(as(B, { op: 'ask', bp: 'BP-0901', callId: 'L-0901', days: 1, reason: 'Wants more time' })), /once per contribution/);

  await holdCheck(DUE + H);
  assert.strictEqual(member().onHold, undefined, 'during the extra days: no hold');
  assert.strictEqual(docs[`${S}/members/BP-0902`].onHold.callId, 'L-0901', 'the member without extra time: the normal hold');
  await holdCheck(DUE + 2 * DAY + H);
  assert.strictEqual(member().onHold.callId, 'L-0901', 'after the extra days: the normal hold');
});

test('a refused ask may be asked again; super admins set the limits; only super admins', async () => {
  await adminExtraTime(as(A, { op: 'ask', bp: 'BP-0901', callId: 'L-0901', days: 3, reason: 'Waiting for her pension' }));
  await adminExtraTime(as(B, { op: 'refuse', id: 'L-0901_BP-0901', note: 'Ask her to pay part' }));
  assert.ok(logs().includes('Extra time refused'));
  await assert.rejects(adminSetExtraTime(as(A, { on: true, maxDays: 2 })), /Only a super admin/);
  await adminSetExtraTime(as(OWNER, { on: true, maxDays: 2 }));
  await assert.rejects(adminExtraTime(as(A, { op: 'ask', bp: 'BP-0901', callId: 'L-0901', days: 3, reason: 'Waiting for her pension' })), /Choose 1 to 2 extra days/);
  await adminExtraTime(as(A, { op: 'ask', bp: 'BP-0901', callId: 'L-0901', days: 2, reason: 'Waiting for her pension' }));
  await adminSetExtraTime(as(OWNER, { on: false, maxDays: 2 }));
  await assert.rejects(adminExtraTime(as(B, { op: 'give', id: 'L-0901_BP-0901' })), /switched off/);
  await assert.rejects(adminSetExtraTime(as(OWNER, { on: true, maxDays: 8 })), /1 to 7/);
});

test('2.27.2: closing a contribution during a member\'s extra time: no hold and not marked as left; after it, the normal hold', async () => {
  // L-0901 was due yesterday; BP-0901 has extra time until tomorrow (two admins gave it), BP-0902 has none.
  docs[`${S}/calls/L-0901`] = { ...CALL, openedAt: new Date(T0 - 6 * DAY), due: new Date(T0 - DAY) };
  const until = T0 + DAY;
  docs[`${S}/members/BP-0901`].extra = { 'L-0901': { until: new Date(until), days: 2 } };
  const close = (decisions) => adminCloseCall(as(A, { callId: 'L-0901', decisions, reason: 'Did not pay within 7 days (rule 7.2)' }));
  await assert.rejects(close({ 'BP-0901': 'remove', 'BP-0902': 'keep' }), /BP-0901 has extra time to pay L-0901 \(until .+\): keep them owing/);
  assert.strictEqual(member().status, 'active', 'nothing changed');
  assert.notStrictEqual(docs[`${S}/calls/L-0901`].open, false, 'still open');
  const r = await close({ 'BP-0901': 'keep', 'BP-0902': 'keep' });
  assert.deepStrictEqual(r.kept.sort(), ['BP-0901', 'BP-0902']);
  assert.strictEqual(member().onHold, undefined, 'inside the extra time: not on hold');
  assert.strictEqual(rules.whenMs(member().arrears['L-0901'].extraUntil), until, 'kept owing, with the end of the extra time');
  assert.strictEqual(docs[`${S}/members/BP-0902`].onHold.callId, 'L-0901', 'no extra time: on hold as before');
  // The hold check: nothing while the extra time lasts; once it is over and still not paid, the normal hold.
  await holdCheck(until - 60e3);
  assert.strictEqual(member().onHold, undefined);
  await holdCheck(until + 60e3);
  assert.strictEqual(member().onHold.callId, 'L-0901');
  assert.ok(logs().includes('Support on hold'));
});

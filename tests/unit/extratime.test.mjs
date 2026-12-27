// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0, the owner's decision of 19 Dec 2026: extra time on one contribution. At most 3 extra days, once per contribution per member,
// asked before the due time with a reason, and a different full admin confirms it. No hold for that contribution until the new
// time; after it the normal hold applies. 2.34.0 (the owner's trim of 19 Dec 2026): one full admin gives it at once, with the
// reason; an ask from before 2.34.0 any full admin gives, the one who asked included. All names, numbers and dates are made up.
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

/* ---------- the server: one full admin (2.34.0) ---------- */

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

test('2.34.0: one full admin gives it at once, with the reason; the limits stay; then no hold until the new time', async () => {
  const id = 'L-0901_BP-0901';
  const give = (who, extra = {}) => adminExtraTime(as(who, { op: 'ask', bp: 'BP-0901', callId: 'L-0901', days: 2, reason: 'Paid on Friday', ...extra }));
  await assert.rejects(give(L), /full admin|Full admins|permission/i);
  await assert.rejects(adminExtraTime({ auth: { token: { robot: true, email: ROBOT_EMAIL } }, data: { sid: SID, op: 'ask', bp: 'BP-0901', callId: 'L-0901', days: 2, reason: 'Paid on Friday' } }), /Claude \(the robot\) cannot do this/);
  // The limits stay: at most the configured days, a reason, before the due time.
  await assert.rejects(give(A, { days: 4 }), /Choose 1 to 3 extra days/);
  await assert.rejects(give(A, { reason: 'ok' }), /reason/);
  assert.strictEqual(member().extra, undefined, 'nothing changed');
  const r = await give(A);
  assert.deepStrictEqual([r.status, new Date(r.until).getTime()], ['given', DUE + 2 * DAY]);
  const x = member().extra['L-0901'];
  assert.deepStrictEqual([x.days, x.reason, x.askedBy, x.givenBy, x.givenByEmail], [2, 'Paid on Friday', 'Admin A', 'Admin A', A], 'given by the one admin, with the reason');
  const ask = docs[`${S}/extraTime/${id}`];
  assert.deepStrictEqual([ask.status, ask.askedBy, ask.decidedBy, ask.oneAdmin], ['given', 'Admin A', 'Admin A', true]);
  assert.ok(logs().includes('Extra time given') && !logs().includes('Extra time asked'));
  // Once per contribution per member, whoever asks.
  await assert.rejects(give(B, { days: 1, reason: 'Wants more time' }), /once per contribution/);
  await assert.rejects(give(A, { days: 1, reason: 'Wants more time' }), /once per contribution/);
  // Never for the admin's own membership (2.29.0).
  docs[`${S}/admins/${B}`].bp = 'BP-0902';
  await assert.rejects(adminExtraTime(as(B, { op: 'ask', bp: 'BP-0902', callId: 'L-0901', days: 1, reason: 'My own extra days' })), /your own membership/);
  assert.strictEqual(docs[`${S}/members/BP-0902`].extra, undefined);
  delete docs[`${S}/admins/${B}`].bp;

  await holdCheck(DUE + H);
  assert.strictEqual(member().onHold, undefined, 'during the extra days: no hold');
  assert.strictEqual(docs[`${S}/members/BP-0902`].onHold.callId, 'L-0901', 'the member without extra time: the normal hold');
  await holdCheck(DUE + 2 * DAY + H);
  assert.strictEqual(member().onHold.callId, 'L-0901', 'after the extra days: the normal hold');
});

/** An ask from before 2.34.0, still waiting for a second admin (made up). */
const oldAsk = (by = A, name = 'Admin A', days = 2) => {
  docs[`${S}/extraTime/L-0901_BP-0901`] = { callId: 'L-0901', bp: 'BP-0901', days, reason: 'Waiting for her pension', status: 'asked', askedBy: name, askedByEmail: by,
    askedAt: new Date(T0 - H), until: new Date(DUE + days * DAY) };
};

test('2.34.0: an ask from before 2.34.0 does not get stuck: any full admin gives it, the one who asked included; nothing is given by itself', async () => {
  oldAsk();
  await holdCheck(T0);
  assert.strictEqual(member().extra, undefined, 'never given by itself');
  await assert.rejects(adminExtraTime(as(B, { op: 'ask', bp: 'BP-0901', callId: 'L-0901', days: 1, reason: 'Another ask now' })), /already asked and is waiting in Approvals, Confirm with one tap/);
  const r = await adminExtraTime(as(A, { op: 'give', id: 'L-0901_BP-0901' }));
  assert.deepStrictEqual([r.status, new Date(r.until).getTime()], ['given', DUE + 2 * DAY]);
  assert.deepStrictEqual([member().extra['L-0901'].askedBy, member().extra['L-0901'].givenBy], ['Admin A', 'Admin A']);
  await assert.rejects(adminExtraTime(as(B, { op: 'give', id: 'L-0901_BP-0901' })), /no longer waiting/);
});

test('a refused ask may be asked again; super admins set the limits; only super admins', async () => {
  oldAsk(A, 'Admin A', 3);
  await adminExtraTime(as(B, { op: 'refuse', id: 'L-0901_BP-0901', note: 'Ask her to pay part' }));
  assert.ok(logs().includes('Extra time refused'));
  await assert.rejects(adminSetExtraTime(as(A, { on: true, maxDays: 2 })), /Only a super admin/);
  await adminSetExtraTime(as(OWNER, { on: true, maxDays: 2 }));
  await assert.rejects(adminExtraTime(as(A, { op: 'ask', bp: 'BP-0901', callId: 'L-0901', days: 3, reason: 'Waiting for her pension' })), /Choose 1 to 2 extra days/);
  await adminExtraTime(as(A, { op: 'ask', bp: 'BP-0901', callId: 'L-0901', days: 2, reason: 'Waiting for her pension' }));
  assert.deepStrictEqual([member().extra['L-0901'].days, docs[`${S}/extraTime/L-0901_BP-0901`].before.status], [2, 'refused'], 'a refused ask was asked again, and given');
  // Switched off: nothing is given, neither a new one nor one asked before 2.34.0.
  await adminSetExtraTime(as(OWNER, { on: false, maxDays: 2 }));
  docs[`${S}/extraTime/L-0901_BP-0902`] = { callId: 'L-0901', bp: 'BP-0902', days: 1, reason: 'Paid on Friday', status: 'asked', askedBy: 'Admin A', askedByEmail: A, askedAt: new Date(T0 - H) };
  await assert.rejects(adminExtraTime(as(B, { op: 'give', id: 'L-0901_BP-0902' })), /switched off/);
  await assert.rejects(adminSetExtraTime(as(OWNER, { on: true, maxDays: 8 })), /1 to 7/);
});

test('2.27.2: closing a contribution during a member\'s extra time: no hold; after it, the normal hold', async () => {
  // L-0901 was due yesterday; BP-0901 has extra time until tomorrow (two admins gave it), BP-0902 has none.
  docs[`${S}/calls/L-0901`] = { ...CALL, openedAt: new Date(T0 - 6 * DAY), due: new Date(T0 - DAY) };
  const until = T0 + DAY;
  docs[`${S}/members/BP-0901`].extra = { 'L-0901': { until: new Date(until), days: 2 } };
  const close = (decisions) => adminCloseCall(as(A, { callId: 'L-0901', decisions }));
  // 2.55.6: closing never removes anyone, also when an older page asks for it.
  await assert.rejects(close({ 'BP-0901': 'remove', 'BP-0902': 'keep' }), /no longer removes anyone: every member who has not paid is kept owing/);
  await assert.rejects(adminCloseCall(as(A, { callId: 'L-0901', others: 'remove', reason: 'Did not pay within 7 days (rule 7.2)' })), /no longer removes anyone/);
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

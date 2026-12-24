// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: To do > Remind today (day 3 and day 4 after a contribution opened) and the member's Home lines (days left, paid on time in
// a row). All names, numbers and dates are made up.
import test, { mock } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { remindToday, remindDay, REMIND_DAYS } from '../../supabase/functions/api/lib/week.js';
import { whenMs, callDue as serverCallDue, memberDue, PAY_DAYS as SERVER_PAY_DAYS } from '../../supabase/functions/api/lib/rules.js';
import { countdown, daysLeft, onTimeStreak, callDue, dueFor, PAY_DAYS } from '../../web/member/streak.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminMarkReminded } from '../../supabase/functions/api/lib/messages.js';
import { memDb } from './memdb.mjs';

const SA = (s) => new Date(s.replace(' ', 'T') + ':00+02:00');
const DAY = 864e5;
// L-0901 opened Monday 14 Dec 15:00 (day 0); due 5 days later, Saturday 19 Dec 15:00.
const CALL = { id: 'L-0901', person: 'Made Up', amount: 75, open: true, openedAt: SA('2026-12-14 15:00'), due: SA('2026-12-19 15:00') };
const M = (bp, x = {}) => ({ bp, name: 'Invented', surname: bp.slice(-2), cell: '0820000' + bp.slice(-3), status: 'active', joinedAt: SA('2026-10-01 10:00'), calls: {}, regFee: { status: 'paid' }, ...x });

test('day 3 and day 4 after it opened (the day it opened is day 0), in South African days', () => {
  assert.deepStrictEqual(REMIND_DAYS, [3, 4]);
  assert.strictEqual(remindDay(CALL, SA('2026-12-14 23:59').getTime()), 0);
  assert.strictEqual(remindDay(CALL, SA('2026-12-17 00:01').getTime()), 3);
  assert.strictEqual(remindDay(CALL, SA('2026-12-18 23:00').getTime()), 4);
});

test('Remind today: members who still owe it on day 3 and 4; not on hold, not paid, not on extra time, not joined after', () => {
  const members = [
    M('BP-0901'), M('BP-0902', { calls: { 'L-0901': 'P-0902' } }), M('BP-0903', { onHold: { since: SA('2026-12-10 10:00'), callId: 'L-0900' } }),
    M('BP-0904', { extra: { 'L-0901': { until: SA('2026-12-21 15:00'), days: 2 } } }), M('BP-0905', { joinedAt: SA('2026-12-20 10:00') }),
    M('BP-0906', { status: 'left' }), M('BP-0907', { cell: '' }),
  ];
  const call = { ...CALL, reminded: { 'BP-0907': { at: SA('2026-12-17 09:00'), by: 'Admin A' } } };
  const at = (s) => remindToday(members, [call], SA(s).getTime(), {}).map((r) => [r.bp, r.day, r.reminded]);
  assert.deepStrictEqual(at('2026-12-16 12:00'), [], 'day 2: not yet');
  assert.deepStrictEqual(at('2026-12-17 12:00'), [['BP-0901', 3, false], ['BP-0907', 3, true]], 'day 3 (a reminder sent today is ticked)');
  assert.deepStrictEqual(at('2026-12-18 12:00'), [['BP-0901', 4, false], ['BP-0907', 4, false]], 'day 4: ticked yesterday is not today');
  assert.deepStrictEqual(at('2026-12-19 12:00'), [], 'day 5: the hold check, not a reminder');
  const row = remindToday(members, [call], SA('2026-12-17 12:00').getTime(), {})[0];
  assert.deepStrictEqual([row.n, row.c, row.callId, row.owes], ['Invented', '0820000901', 'L-0901', ['L-0901']], 'what the WhatsApp message needs');
  assert.deepStrictEqual(remindToday([M('BP-0911', { regFee: { status: 'unpaid' } })], [call], SA('2026-12-17 12:00').getTime(), { regFee: 65 }), [], 'registration not paid: does not owe it yet');
});

test('Home: the days left to pay, and "You have until" with extra time', () => {
  const now = SA('2026-12-17 08:00').getTime();
  assert.strictEqual(daysLeft(whenMs(CALL.due), now), 2);
  assert.strictEqual(daysLeft(whenMs(CALL.due), SA('2026-12-19 09:00').getTime()), 0, 'due today');
  assert.strictEqual(daysLeft(whenMs(CALL.due), SA('2026-12-19 16:00').getTime()), null, 'past: the card already says "was due"');
  const owed = [{ no: 'REG', amount: 65 }, { no: 'L-0901', person: 'Made Up', amount: 75 }];
  assert.deepStrictEqual(countdown(M('BP-0901'), owed, [CALL], whenMs, now), { kind: 'due', id: 'L-0901', person: 'Made Up', amount: 75, n: 2, due: whenMs(CALL.due) });
  const extra = M('BP-0901', { extra: { 'L-0901': { until: SA('2026-12-21 15:00'), days: 2 } } });
  assert.deepStrictEqual(countdown(extra, owed, [CALL], whenMs, SA('2026-12-20 08:00').getTime()), { kind: 'extra', id: 'L-0901', person: 'Made Up', until: SA('2026-12-21 15:00').getTime() });
});

test('Home: paid on time in a row, newest first; stops at one paid late, on hold for, or not paid; credit counts as on time', () => {
  const c = (n, opened) => ({ id: `L-09${n}`, open: false, openedAt: SA(`${opened} 15:00`), due: new Date(SA(`${opened} 15:00`).getTime() + 5 * DAY) });
  const calls = [c('01', '2026-10-01'), c('02', '2026-10-20'), c('03', '2026-11-10'), c('04', '2026-12-01')];
  // As the server keeps them (2.27.2): member.calls says 'paid' or 'credit', never which payment; the payment says what it paid.
  const pay = (no, at, id) => ({ no, status: 'confirmed', items: [id], applied: { paid: [id] }, receivedAt: SA(at) });
  const me = M('BP-0901', { calls: { 'L-0901': 'paid', 'L-0902': 'paid', 'L-0903': 'credit', 'L-0904': 'paid' } });
  const pays = [pay('P-1', '2026-10-08 10:00', 'L-0901'), pay('P-2', '2026-10-21 10:00', 'L-0902'), pay('P-4', '2026-12-02 10:00', 'L-0904')];
  assert.strictEqual(onTimeStreak(me, calls, pays, whenMs), 3, 'P-1 came after its due time: the streak is the last 3');
  assert.strictEqual(onTimeStreak({ ...me, holds: [{ callId: 'L-0904', since: SA('2026-12-06 16:00'), until: SA('2026-12-06 18:00') }] }, calls, pays, whenMs), 0, 'on hold for the newest');
  assert.strictEqual(onTimeStreak({ ...me, holds: [{ callId: 'L-0904', since: SA('2026-12-06 16:00'), until: SA('2026-12-06 18:00'), void: true }] }, calls, pays, whenMs), 3, 'a hold the app lifted itself does not count');
  assert.strictEqual(onTimeStreak({ ...me, joinedAt: SA('2026-11-01 10:00') }, calls, pays, whenMs), 2, 'only the ones owed since joining');
  const extra = { ...me, extra: { 'L-0904': { until: SA('2026-12-09 15:00') } } };
  assert.strictEqual(onTimeStreak(extra, calls, [...pays.slice(0, 2), pay('P-4', '2026-12-08 10:00', 'L-0904')], whenMs), 3, 'paid inside the extra time: on time');
  const unpaid = { ...me, calls: { 'L-0901': 'paid', 'L-0902': 'paid', 'L-0903': 'credit' } };
  assert.strictEqual(onTimeStreak(unpaid, calls, pays, whenMs), 0, 'the newest not paid');
  // 2.27.2: lateness is really checked now. The newest paid after its due time (and before any hold): not on time.
  assert.strictEqual(onTimeStreak(me, calls, [...pays.slice(0, 2), pay('P-4', '2026-12-06 16:00', 'L-0904')], whenMs), 0, 'L-0904 paid an hour late');
  assert.strictEqual(onTimeStreak(me, calls, [...pays.slice(0, 2), { ...pay('P-4', '2026-12-02 10:00', 'L-0904'), status: 'rejected' }], whenMs), 0, 'only a confirmed payment counts');
  assert.strictEqual(onTimeStreak(me, calls, pays.slice(0, 2), whenMs), 0, 'paid, but no payment to show when: never said to be on time');
  const older = { no: 'P-4', status: 'confirmed', items: ['L-0904'], receivedAt: SA('2026-12-02 10:00') }; // confirmed before applied was kept
  assert.strictEqual(onTimeStreak(me, calls, [...pays.slice(0, 2), older], whenMs), 3, 'an older payment: the items it was sent for');
  // The due time is the server's: a contribution saved with 48 hours (before 2.16.0) still had 5 days.
  const old48 = [{ id: 'L-0905', open: false, openedAt: SA('2026-11-01 15:00'), due: SA('2026-11-03 15:00') }];
  const me5 = M('BP-0901', { calls: { 'L-0905': 'paid' } });
  assert.strictEqual(onTimeStreak(me5, old48, [pay('P-5', '2026-11-05 10:00', 'L-0905')], whenMs), 1, 'paid on day 4: on time');
});

test('2.27.2: the member page works out the due time as the server does (rules.callDue and memberDue)', () => {
  assert.strictEqual(PAY_DAYS, SERVER_PAY_DAYS);
  const calls = [CALL, { id: 'L-0905', openedAt: SA('2026-11-01 15:00'), due: SA('2026-11-03 15:00') }, { id: 'L-0906', openedAt: SA('2026-11-01 15:00'), due: SA('2026-11-09 15:00') }, { id: 'L-0907' }];
  const m = M('BP-0901', { extra: { 'L-0901': { until: SA('2026-12-21 15:00') }, 'L-0905': { until: SA('2026-11-02 15:00') } } });
  for (const c of calls) {
    assert.strictEqual(callDue(c, whenMs), serverCallDue(c), c.id);
    assert.strictEqual(dueFor(m, c, whenMs), memberDue(m, c), c.id);
  }
});

test('the new Home lines are said with t() so they are translated', () => {
  const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
  // 2.33.0: the days left are said after the name of the one item that carries a date ("due Mon, 21 Dec (2 days left)"), no
  // longer in a sentence of their own with the amount again.
  for (const s of ['due {date} ({n} days left)', 'due {date} (1 day left)', 'due today at {time}', 'You have until {when} for the late {name}.', 'Your own beads', 'You helped {n} families. Siyabonga.'])
    assert.ok(app.includes(`t('${s}'`), s);
  assert.ok(!app.includes("t('R{amount} for the late {name} is due"), 'the old countdown sentence, with the amount a second time, is gone');
  // 2.27.2: the extra time is said with its time of day ("Thu, 24 Dec, 15:00"); 2.33.0: only one item has a date, and never a
  // "due" date for the one with extra time.
  // 2.55.14: whenDay writes it with the day and month names in the member's language.
  assert.match(app, /t\('You have until \{when\} for the late \{name\}\.', \{ when: whenDay\(cd\.until\), name: mask\(cd\.person\) \|\| cd\.id \}\)/);
  assert.match(app, /const dated = cd \? cd\.id : s\.owed\[0\]\.no;/);
  // 2.55.14: a row already late says "was due …" too (memberux.js rowDated).
  assert.match(app, /const when = o\.no === dated \? \(extra \? '' : dueWords\(o\.due\)\) : rowDated\(\{ no: o\.no, dueMs: due \}, dated, Date\.now\(\)\) \? dueWords\(o\.due\) : '';/);
});

test('2.27.2: ticking a reminder again keeps the earlier one (before), so This week counts each reminder; 2.77.0: not twice on one day', async () => {
  const S = 'societies/demo', A = 'a@test.local';
  const docs = { [S]: { name: 'Demo', levy: 75, popiaVersion: '2' }, [`${S}/admins/${A}`]: { email: A, name: 'Admin A', role: 'full', popia: { version: '2' } }, [`${S}/calls/L-0901`]: { ...CALL } };
  env.secret = async () => 'unit-test-pepper';
  env.db = memDb(docs);
  const tick = async (when) => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse(when) });
    try { await adminMarkReminded({ auth: { token: { email: A, email_verified: true } }, data: { sid: 'demo', callId: 'L-0901', bp: 'BP-0901' } }); } finally { mock.timers.reset(); }
  };
  await tick('2026-12-20T08:00:00+02:00');
  assert.strictEqual(docs[`${S}/calls/L-0901`].reminded['BP-0901'].before, undefined, 'the first one');
  await tick('2026-12-20T23:50:00+02:00');
  assert.strictEqual(docs[`${S}/calls/L-0901`].reminded['BP-0901'].before, undefined, 'a second tap the same South African day is not another reminder');
  await tick('2026-12-21T00:10:00+02:00'); await tick('2026-12-22T09:00:00+02:00'); await tick('2026-12-22T09:05:00+02:00');
  const r = docs[`${S}/calls/L-0901`].reminded['BP-0901'];
  assert.deepStrictEqual([r.by, r.before.length, r.before.every((x) => x.at && x.by === 'Admin A')], ['Admin A', 2, true], 'three days, three reminders');
  assert.strictEqual(new Date(r.at).toISOString(), new Date('2026-12-22T09:05:00+02:00').toISOString(), 'the time moves to the last tap');
});

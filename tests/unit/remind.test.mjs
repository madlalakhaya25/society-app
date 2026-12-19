// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: To do > Remind today (day 3 and day 4 after a contribution opened) and the member's Home lines (days left, paid on time in
// a row). All names, numbers and dates are made up.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { remindToday, remindDay, REMIND_DAYS } from '../../supabase/functions/api/lib/week.js';
import { whenMs } from '../../supabase/functions/api/lib/rules.js';
import { countdown, daysLeft, onTimeStreak } from '../../web/member/streak.js';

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
  const pay = (no, at) => ({ no, receivedAt: SA(at) });
  const me = M('BP-0901', { calls: { 'L-0901': 'P-1', 'L-0902': 'P-2', 'L-0903': 'credit', 'L-0904': 'P-4' } });
  const pays = [pay('P-1', '2026-10-08 10:00'), pay('P-2', '2026-10-21 10:00'), pay('P-4', '2026-12-02 10:00')];
  assert.strictEqual(onTimeStreak(me, calls, pays, whenMs), 3, 'P-1 came after its due time: the streak is the last 3');
  assert.strictEqual(onTimeStreak({ ...me, holds: [{ callId: 'L-0904', since: SA('2026-12-06 16:00'), until: SA('2026-12-06 18:00') }] }, calls, pays, whenMs), 0, 'on hold for the newest');
  assert.strictEqual(onTimeStreak({ ...me, holds: [{ callId: 'L-0904', since: SA('2026-12-06 16:00'), until: SA('2026-12-06 18:00'), void: true }] }, calls, pays, whenMs), 3, 'a hold the app lifted itself does not count');
  assert.strictEqual(onTimeStreak({ ...me, joinedAt: SA('2026-11-01 10:00') }, calls, pays, whenMs), 2, 'only the ones owed since joining');
  const extra = { ...me, extra: { 'L-0904': { until: SA('2026-12-09 15:00') } } };
  assert.strictEqual(onTimeStreak(extra, calls, [...pays.slice(0, 2), pay('P-4', '2026-12-08 10:00')], whenMs), 3, 'paid inside the extra time: on time');
  const unpaid = { ...me, calls: { 'L-0901': 'P-1', 'L-0902': 'P-2', 'L-0903': 'credit' } };
  assert.strictEqual(onTimeStreak(unpaid, calls, pays, whenMs), 0, 'the newest not paid');
});

test('the new Home lines are said with t() so they are translated', () => {
  const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
  for (const s of ['R{amount} for the late {name} is due in {n} days ({date}).', 'You have until {date} for the late {name}.', '{n} in a row paid on time. Thank you!'])
    assert.ok(app.includes(`t('${s}'`), s);
});

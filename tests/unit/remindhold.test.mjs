// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The way back (the owner, 24 Dec 2026), To do > Remind today: day 3, the last day before the hold (also for a member with extra
// time), and days 1 and 3 of a new hold; at most three reminders for each contribution; gone once paid or being checked; a member
// on hold who chose something, was contacted, or whose family is dealing with a death is not reminded (they are in On hold).
// And the line for admins: "N reminded, N paid". All names, numbers and dates are made up.
import test from 'node:test';
import assert from 'node:assert';
import { remindToday, remindScore, REMIND_MOST, HOLD_REMIND_DAYS } from '../../supabase/functions/api/lib/week.js';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { todoMoreOf } from '../../supabase/functions/api/lib/adminweek.js';
import { todoReads } from '../../supabase/functions/api/lib/todoreads.js';

const SA = (s) => new Date(s.replace(' ', 'T') + ':00+02:00');
const at = (s) => SA(s).getTime();
// L-0901 opened Monday 14 Dec 15:00 (day 0); due 5 days later, Saturday 19 Dec 15:00 (the hold starts then).
const CALL = { id: 'L-0901', person: 'Made Up', amount: 75, open: true, openedAt: SA('2026-12-14 15:00'), due: SA('2026-12-19 15:00') };
const M = (bp, x = {}) => ({ bp, name: 'Invented', surname: bp.slice(-2), cell: '0820000' + bp.slice(-3), status: 'active', joinedAt: SA('2026-10-01 10:00'), calls: {}, regFee: { status: 'paid' }, ...x });
const HELD = { since: SA('2026-12-19 15:00'), callId: 'L-0901', fromDue: true };
const why = (rows) => rows.map((r) => [r.bp, r.why, r.day, r.hold]);
const all = () => true;

test('before the hold: day 3, and the last day (normally day 4; with extra time, the day before it ends)', () => {
  const members = [M('BP-0901'), M('BP-0904', { extra: { 'L-0901': { until: SA('2026-12-21 15:00'), days: 2 } } })];
  const on = (s) => why(remindToday(members, [CALL], at(s), {}, [], { holdOk: all }));
  assert.deepStrictEqual(on('2026-12-17 12:00'), [['BP-0901', 'day3', 3, false]], 'extra time: no day-3 reminder (an admin spoke to them)');
  assert.deepStrictEqual(on('2026-12-18 12:00'), [['BP-0901', 'last', 4, false]]);
  assert.deepStrictEqual(on('2026-12-19 12:00'), [], 'day 5: the hold check, not a reminder');
  assert.deepStrictEqual(on('2026-12-20 09:00'), [['BP-0904', 'last', 6, false]], 'the last day of the extra time');
  assert.deepStrictEqual(on('2026-12-21 09:00'), [], 'the extra time ends today: no reminder on the day itself');
  // A contribution saved with a later due time (2.16.0): days 3 and 4 as before, and its own last day.
  const late = { ...CALL, id: 'L-0902', due: SA('2026-12-22 15:00') };
  assert.deepStrictEqual(why(remindToday([M('BP-0901')], [late], at('2026-12-21 10:00'), {}, [], { holdOk: all })), [['BP-0901', 'last', 7, false]]);
});

test('days 1 and 3 of a new hold (the day it began is day 0), for the contribution the hold is for', () => {
  const members = [M('BP-0903', { onHold: HELD })];
  const on = (s, o = { holdOk: all }) => why(remindToday(members, [CALL], at(s), {}, [], o));
  assert.deepStrictEqual(on('2026-12-19 18:00'), [], 'day 0');
  assert.deepStrictEqual(on('2026-12-20 09:00'), [['BP-0903', 'hold1', 1, true]]);
  assert.deepStrictEqual(on('2026-12-21 09:00'), [], 'day 2');
  assert.deepStrictEqual(on('2026-12-22 09:00'), [['BP-0903', 'hold3', 3, true]]);
  assert.deepStrictEqual(on('2026-12-23 09:00'), [], 'after day 3 they are in To do > On hold');
  assert.deepStrictEqual(on('2026-12-20 09:00', {}), [], 'without the On hold list (who chose, was contacted, or mourns) nobody on hold is reminded');
  assert.deepStrictEqual(on('2026-12-20 09:00', { holdOk: (bp) => bp !== 'BP-0903' }), [], 'chose, contacted or a death in the family: not reminded');
  // The contribution has closed and they are kept owing it (member.arrears): still reminded, with its own record.
  const closed = { ...CALL, open: false };
  const kept = M('BP-0903', { onHold: HELD, arrears: { 'L-0901': { amount: 75, person: 'Made Up', openedAt: CALL.openedAt, due: CALL.due } } });
  const r = remindToday([kept], [], at('2026-12-22 09:00'), {}, [], { holdOk: all, holdCalls: [closed] });
  assert.deepStrictEqual([why(r), r[0].owes, r[0].owesCalls.map((c) => [c.id, c.amount])], [[['BP-0903', 'hold3', 3, true]], ['L-0901'], [['L-0901', 75]]]);
  assert.deepStrictEqual(remindToday([{ ...kept, arrears: {} }], [], at('2026-12-22 09:00'), {}, [], { holdOk: all, holdCalls: [closed] }), [], 'not owed any more: nothing');
});

test('gone once paid or being checked', () => {
  const paid = M('BP-0901', { calls: { 'L-0901': 'paid' } });
  assert.deepStrictEqual(remindToday([paid], [CALL], at('2026-12-18 12:00'), {}, [], { holdOk: all }), []);
  const held = M('BP-0903', { onHold: HELD });
  const sent = [{ no: 'P-0001', bp: 'BP-0903', status: 'to-check', amount: 20, items: [], receivedAt: SA('2026-12-20 08:00') }];
  assert.deepStrictEqual(remindToday([held], [CALL], at('2026-12-20 09:00'), {}, sent, { holdOk: all }), [], 'on hold, and a payment waits for a check (even a part)');
  const pre = [{ ...sent[0], bp: 'BP-0901', amount: 75, items: ['L-0901'] }];
  assert.deepStrictEqual(remindToday([M('BP-0901')], [CALL], at('2026-12-18 12:00'), {}, pre, { holdOk: all }), [], 'before the hold: what it pays is not asked for');
});

test('at most three reminders for each contribution; one sent today still shows as done', () => {
  assert.deepStrictEqual([REMIND_MOST, HOLD_REMIND_DAYS], [3, [1, 3]]);
  const r = (at, before = []) => ({ at: SA(at), by: 'Admin A', before: before.map((x) => ({ at: SA(x), by: 'Admin A' })) });
  const held = M('BP-0903', { onHold: HELD });
  const three = { ...CALL, reminded: { 'BP-0903': r('2026-12-20 09:00', ['2026-12-17 09:00', '2026-12-18 09:00']) } };
  assert.deepStrictEqual(remindToday([held], [three], at('2026-12-22 09:00'), {}, [], { holdOk: all }), [], 'three already: not a fourth');
  const two = { ...CALL, reminded: { 'BP-0903': r('2026-12-20 09:00', ['2026-12-17 09:00']) } };
  assert.deepStrictEqual(why(remindToday([held], [two], at('2026-12-22 09:00'), {}, [], { holdOk: all })), [['BP-0903', 'hold3', 3, true]]);
  const today = { ...CALL, reminded: { 'BP-0903': r('2026-12-22 08:00', ['2026-12-18 09:00', '2026-12-20 09:00']) } };
  const done = remindToday([held], [today], at('2026-12-22 09:00'), {}, [], { holdOk: all });
  assert.deepStrictEqual([why(done), done[0].reminded, done[0].sent], [[['BP-0903', 'hold3', 3, true]], true, 3], 'the third, sent today: shown ticked');
});

test('"N reminded, N paid": members reminded in the last 7 days, and how many of them paid what they were reminded about', () => {
  const now = at('2026-12-22 12:00'), tick = (s) => ({ at: SA(s), by: 'Admin A' });
  const calls = [{ ...CALL, reminded: { 'BP-0901': tick('2026-12-17 09:00'), 'BP-0902': tick('2026-12-18 09:00'), 'BP-0903': tick('2026-12-20 09:00'), 'BP-0909': tick('2026-12-01 09:00') } },
    { id: 'L-0902', open: true, reminded: { 'BP-0901': tick('2026-12-21 09:00') } }];
  const members = [M('BP-0901', { calls: { 'L-0901': 'paid' } }), M('BP-0902', { calls: { 'L-0901': 'credit' } }), M('BP-0903'), M('BP-0909', { calls: { 'L-0901': 'paid' } })];
  assert.deepStrictEqual(remindScore(members, calls, now), { reminded: 3, paid: 1 }, 'BP-0901 still owes L-0902; BP-0909 was reminded too long ago');
  assert.deepStrictEqual(remindScore([], [], now), { reminded: 0, paid: 0 });
});

test('To do: the On hold list decides who on hold is reminded; the closed contribution a hold is for is read', async () => {
  const S = 'societies/demo', now = at('2026-12-22 09:00');
  const closed = { ...CALL, open: false, reminded: { 'BP-0905': { at: SA('2026-12-21 09:00'), by: 'Admin A' } } };
  const held = (bp, x = {}) => M(bp, { onHold: HELD, arrears: { 'L-0901': { amount: 75, person: 'Made Up', openedAt: CALL.openedAt, due: CALL.due } }, ...x });
  const docs = { [S]: { levy: 75 }, [`${S}/calls/L-0901`]: closed,
    [`${S}/members/BP-0903`]: held('BP-0903'), [`${S}/members/BP-0904`]: held('BP-0904'), [`${S}/members/BP-0905`]: held('BP-0905', { calls: {} }),
    [`${S}/members/BP-0906`]: held('BP-0906', { family: [{ name: 'A', surname: 'B', deceasedAt: SA('2026-12-21 10:00') }] }),
    [`${S}/pledges/BP-0904`]: { bp: 'BP-0904', choice: 'help', at: SA('2026-12-21 10:00') } };
  env.db = memDb(docs);
  const more = await todoMoreOf('demo', docs[S], todoReads('demo'), now);
  assert.deepStrictEqual(why(more.remind), [['BP-0903', 'hold3', 3, true], ['BP-0905', 'hold3', 3, true]], 'BP-0904 asked for help; BP-0906 mourns');
  assert.deepStrictEqual(more.remind.map((r) => r.call && r.call.id), ['L-0901', 'L-0901'], 'the message has the contribution');
  assert.deepStrictEqual(more.remindScore, { reminded: 1, paid: 0 });
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: More > This week. The numbers of the last 7 days, each admin's work over 7 and 30 days, and "Copy for WhatsApp" (counts
// only: no contribution amounts or progress, member names, or words the society never uses). All names, numbers and dates are made up.
import test from 'node:test';
import assert from 'node:assert';
import { weekNumbers, weekText, median, NEVER_WORDS } from '../../supabase/functions/api/lib/week.js';

const SA = (s) => new Date(s.replace(' ', 'T') + ':00+02:00');
const NOW = SA('2026-12-19 18:00').getTime(); // the week is 13 to 19 Dec
const pay = (no, x) => ({ no, bp: 'BP-0901', amount: 75, ...x });

function world() {
  return {
    payments: [
      pay('P-0901', { status: 'confirmed', receivedAt: SA('2026-12-14 09:00'), decidedAt: SA('2026-12-14 09:30'), decidedBy: 'Admin A' }),
      pay('P-0902', { status: 'confirmed', receivedAt: SA('2026-12-14 10:00'), decidedAt: SA('2026-12-14 11:30'), decidedBy: 'Admin A', amount: 150 }),
      pay('P-0903', { status: 'rejected', receivedAt: SA('2026-12-18 08:00'), decidedAt: SA('2026-12-18 08:10'), decidedBy: 'Admin B' }),
      pay('P-0904', { status: 'confirmed', receivedAt: SA('2026-12-01 08:00'), decidedAt: SA('2026-12-01 09:00'), decidedBy: 'Admin B' }), // before the week
      pay('P-0905', { status: 'to-check', receivedAt: SA('2026-12-17 18:00') }),
      pay('P-0906', { status: 'to-check', receivedAt: SA('2026-12-19 08:00') }),
    ],
    members: [
      { bp: 'BP-0901', name: 'Invented', status: 'active', regFee: { status: 'paid' }, family: [{ id: 'k1' }], calls: { 'L-0901': 'P-0901' }, onHold: { since: SA('2026-12-17 10:00'), callId: 'L-0900' } },
      { bp: 'BP-0902', name: 'Pretend', status: 'active', regFee: { status: 'paid' }, family: [{ id: 'k2' }], calls: { 'L-0901': 'credit' }, holds: [{ since: SA('2026-12-15 10:00'), until: SA('2026-12-16 10:00') }, { since: SA('2026-12-15 10:00'), until: SA('2026-12-15 11:00'), void: true }] },
      { bp: 'BP-0903', name: 'Made', calls: {} },
    ],
    calls: [
      { id: 'L-0901', amount: 75, open: true, openedAt: SA('2026-12-16 15:00'), due: SA('2026-12-21 15:00'), reminded: { 'BP-0903': { at: SA('2026-12-19 09:00'), by: 'Admin B' } } },
      { id: 'L-0900', amount: 75, open: false, openedAt: SA('2026-12-05 15:00'), due: SA('2026-12-10 15:00') },
    ],
    flags: [{ key: 'linked:BP-0901+BP-0902', firstSeen: SA('2026-12-16 02:00'), status: 'fine', at: SA('2026-12-18 12:00') }, { key: 'late:BP-0901', firstSeen: SA('2026-11-01 02:00') }],
    log: [{ action: 'Took over a payment', admin: 'Admin B', at: SA('2026-12-18 08:05') }, { action: 'Took over a payment', admin: 'Admin B', at: SA('2026-11-25 08:05') }],
  };
}

test('the numbers: money in by day, open deaths against R15,000, holds, waiting, flags, reminders', () => {
  const w = weekNumbers({ ...world(), limit: 15000, now: NOW });
  assert.deepStrictEqual([w.from, w.to, w.days.length], ['2026-12-13', '2026-12-19', 7]);
  assert.deepStrictEqual([w.moneyIn, w.moneyN], [225, 2], 'confirmed this week, by the day an admin confirmed them');
  assert.deepStrictEqual(w.days.find((d) => d.day === '2026-12-14'), { day: '2026-12-14', n: 2, amount: 225 });
  assert.strictEqual(w.fullyActive, 2);
  assert.deepStrictEqual(w.deaths, [{ id: 'L-0901', paidBy: 2, collected: 150, limit: 15000, short: 14850, equalShare: 7425, daysLeft: 2 }], 'a payment or credit counts, as the payout counts it');
  assert.deepStrictEqual([w.onHold, w.newHolds], [1, 2], 'the app\'s own void hold is not counted');
  assert.deepStrictEqual(w.waiting, { n: 2, oldestHours: 48 });
  assert.deepStrictEqual(w.flags, { opened: 1, closed: 1 });
  assert.strictEqual(w.reminders, 1);
});

test('2.27.2: a member reminded on day 3 and again on day 4 counts twice (the earlier reminders are kept in before)', () => {
  const data = world();
  data.calls[0].reminded['BP-0903'] = { at: SA('2026-12-19 09:00'), by: 'Admin B', before: [{ at: SA('2026-12-18 09:00'), by: 'Admin A' }, { at: SA('2026-11-20 09:00'), by: 'Admin A' }] };
  const w = weekNumbers({ ...data, now: NOW });
  assert.strictEqual(w.reminders, 2, 'both this week; the one in November is not');
  const by = Object.fromEntries(w.admins.map((a) => [a.name, a]));
  assert.deepStrictEqual([by['Admin A'].d7.reminders, by['Admin A'].d30.reminders, by['Admin B'].d7.reminders], [1, 2, 1]);
});

test('each admin\'s work over 7 and 30 days: decided, the middle time from sent to decided, take-overs, reminders', () => {
  const w = weekNumbers({ ...world(), now: NOW });
  const by = Object.fromEntries(w.admins.map((a) => [a.name, a]));
  assert.deepStrictEqual(by['Admin A'].d7, { decided: 2, medianMinutes: 60, takeovers: 0, reminders: 0 });
  assert.deepStrictEqual(by['Admin B'].d7, { decided: 1, medianMinutes: 10, takeovers: 1, reminders: 1 });
  assert.deepStrictEqual(by['Admin B'].d30, { decided: 2, medianMinutes: 35, takeovers: 2, reminders: 1 });
  assert.deepStrictEqual([median([]), median([5]), median([1, 9, 3]), median([10, 60])], [null, 5, 3, 35]);
});

test('Copy for WhatsApp: no member names or contribution amounts/progress', () => {
  const data = world();
  const text = weekText(weekNumbers({ ...data, now: NOW }), 'Demo Society');
  assert.match(text, /^Demo Society: this week \(13 Dec to 19 Dec\)/);
  assert.match(text, /2 payments confirmed this week\./);
  assert.match(text, /• L-0901: 2 days left to pay\./);
  assert.doesNotMatch(text, /R\d|collected|members\)/i, 'does not reveal collected amounts, gaps, or contributor counts');
  assert.match(text, /On hold now: 1 \(2 new holds this week\)\./);
  assert.match(text, /Payments waiting to be checked: 2 \(the oldest waits 2 days\)\./);
  for (const m of data.members) assert.ok(!text.includes(m.name), `no member name (${m.name})`);
  assert.doesNotMatch(text, /BP-\d{4}/, 'not even BP numbers in this summary');
  assert.doesNotMatch(text, NEVER_WORDS);
  assert.ok(NEVER_WORDS.test('the payout') && NEVER_WORDS.test('a claim') && NEVER_WORDS.test('insurance policy'));
});

test('boost equal shares use the app definition of fully active and round up to cents', () => {
  const data = world();
  data.members.push(
    { status: 'active', regFee: { status: 'paid' }, family: [{}] },
    { status: 'active', regFee: { status: 'unpaid' }, family: [{}] },
    { status: 'waiting', regFee: { status: 'paid' }, family: [{}] },
  );
  data.calls[0].amount = 74.99;
  const w = weekNumbers({ ...data, limit: 151, now: NOW });
  assert.strictEqual(w.fullyActive, 3);
  assert.strictEqual(w.deaths[0].short, 1.02);
  assert.strictEqual(w.deaths[0].equalShare, 0.34);

  const noActive = weekNumbers({ ...data, members: [{ status: 'active', regFee: { status: 'unpaid' }, family: [{}] }], limit: 151, now: NOW });
  assert.strictEqual(noActive.fullyActive, 0);
  assert.strictEqual(noActive.deaths[0].equalShare, null);
});

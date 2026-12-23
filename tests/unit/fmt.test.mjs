// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// One format for dates and amounts on both sites (fmt.js, 2.14.0). Invented dates and amounts only.
import test from 'node:test';
import assert from 'node:assert';
import { fmtDay, fmtWhen, fmtMonth, rand, toDate } from '../../web/member/fmt.js';

const NOW = new Date('2026-12-08T12:00:00');

test('a day reads "Tue, 8 Dec"; the year only when it is not this year', () => {
  assert.strictEqual(fmtDay('2026-12-08', 'en-ZA', NOW), 'Tue, 8 Dec');
  assert.strictEqual(fmtDay('2025-12-08', 'en-ZA', NOW), 'Mon, 8 Dec 2025');
  assert.strictEqual(fmtDay(new Date('2026-03-01T09:00:00'), 'en-ZA', NOW), 'Sun, 1 Mar');
  assert.strictEqual(fmtDay('', 'en-ZA', NOW), '');
  assert.strictEqual(fmtDay('not a date', 'en-ZA', NOW), '');
});

test('a day never shows as 2026-12-08, and a stored day does not slip to the day before', () => {
  for (const v of ['2026-12-08', { $date: '2026-12-08T10:00:00.000Z' }, { toMillis: () => new Date('2026-12-08T10:00:00').getTime() }]) {
    const s = fmtDay(v, 'en-ZA', NOW);
    assert.doesNotMatch(s, /\d{4}-\d\d-\d\d/);
    assert.match(s, /8 Dec$/);
  }
});

test('with the time: "Tue, 8 Dec, 08:33" (24-hour)', () => {
  assert.strictEqual(fmtWhen(new Date('2026-12-08T08:33:00'), 'en-ZA', NOW), 'Tue, 8 Dec, 08:33');
  assert.strictEqual(fmtWhen(new Date('2026-12-08T17:05:00'), 'en-ZA', NOW), 'Tue, 8 Dec, 17:05');
  assert.strictEqual(fmtWhen(null, 'en-ZA', NOW), '');
});

test('a month on its own: "Dec 2026"', () => {
  assert.strictEqual(fmtMonth('2026-12-01'), 'Dec 2026');
});

test('a member language still gives a day and month, never a raw date', () => {
  for (const loc of ['zu-ZA', 'xh-ZA', 'st-ZA', 'tn-ZA', 'not-a-locale!']) {
    const s = fmtDay('2026-12-08', loc, NOW);
    assert.match(s, /^\S+, 8 \S+$/, `${loc}: ${s}`);
  }
});

test('amounts: "R1,500" (2.55.14: thousands with a comma, as the society writes R15,000), cents only when there are cents', () => {
  assert.strictEqual(rand(75), 'R75');
  assert.strictEqual(rand(1500), 'R1,500');
  assert.strictEqual(rand(15000), 'R15,000');
  assert.strictEqual(rand(1234567.5), 'R1,234,567.50');
  assert.strictEqual(rand(150.5), 'R150.50');
  assert.strictEqual(rand(150.004), 'R150');
  assert.strictEqual(rand(-75), '−R75');
  assert.strictEqual(rand(0), 'R0');
  assert.strictEqual(rand(undefined), 'R0');
  assert.strictEqual(rand('300'), 'R300');
});

test('toDate reads what the app stores', () => {
  assert.strictEqual(toDate(null), null);
  assert.strictEqual(toDate('2026-12-08').getDate(), 8);
  assert.strictEqual(toDate({ toDate: () => new Date('2026-12-08T10:00:00') }).getHours(), 10);
});

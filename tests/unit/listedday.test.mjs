// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.20.3: a death on any calendar day before the day a person was put on the family list is a stop (never approved, by any
// admin). Days are South African dates (Africa/Johannesburg, UTC+2, no daylight saving), not hours: until 2.20.2 a day of slack
// let a death on the day before through, with only a warning two admins could approve past.
//   - rules.listedOn: the South African date of addedAt, in every form it is stored or read in.
//   - rules.requestReview: the stop at the boundaries, the message's date, and main members unchanged.
//   - checks.addedShortlyBefore: the 90-day warning agrees with the stop (none before, one on the same day).
//   - twice.js applyMerge (2.19.0): a merged entry keeps the earlier date, so the earlier day counts.
// 2.21.1 (the owner, 13 December): a death on the same day the person was listed is a stop too; support starts the day after.
// Made-up names and data only.
import test from 'node:test';
import assert from 'node:assert';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { addedShortlyBefore } from '../../supabase/functions/api/lib/checks.js';
import { applyMerge } from '../../supabase/functions/api/lib/twice.js';
import { encode, decode } from '../../supabase/functions/api/lib/store.js';

const SA = (dayTime) => new Date(`${dayTime}:00+02:00`); // a South African clock time, e.g. SA('2026-12-12T00:30')
const TODAY = '2026-12-12', YESTERDAY = '2026-12-11', TOMORROW = '2026-12-13';
const NOW = Date.parse('2026-12-14T09:00:00+02:00');
const member = { status: 'active', cell: '0821234567' };
const review = (addedAt, dod, extra = {}) => rules.requestReview({ member, person: { role: 'dependent', addedAt, ...extra }, dod, claimantCell: '0821234567', society: {}, now: NOW });
const stopped = (x) => x.stop.some((w) => /on or before the day this person was listed/.test(w));

test('listedOn: the South African date of addedAt, in every stored form', () => {
  const late = '2026-12-11T22:30:00.000Z'; // 22:30 UTC on the 11th is 00:30 on the 12th in South Africa
  const ms = Date.parse(late);
  for (const v of [late, new Date(late), ms, { $date: late }, { toMillis: () => ms }, decode(encode(new Date(late)))]) {
    assert.strictEqual(rules.listedOn(v), TODAY, JSON.stringify(v));
  }
  assert.strictEqual(rules.listedOn('2026-12-12T21:59:59Z'), TODAY, '23:59:59 in South Africa');
  assert.strictEqual(rules.listedOn('2026-12-12T22:00:00Z'), TOMORROW, 'midnight in South Africa');
  for (const v of [null, undefined, '', 0, 'not a date']) assert.strictEqual(rules.listedOn(v), '', String(v));
});

test('a death the day before the person was listed is a stop, at any hour of the day they were added', () => {
  for (const at of ['00:30', '10:00', '23:30']) {
    const x = review(SA(`${TODAY}T${at}`), YESTERDAY);
    assert.deepStrictEqual(x.stop, [`Date of death is on or before the day this person was listed (${TODAY})`], `added today at ${at}`);
    assert.ok(x.warn.includes(x.stop[0]), 'a stop is also shown as a warning');
    assert.strictEqual(addedShortlyBefore(SA(`${TODAY}T${at}`), YESTERDAY), '', 'the stop, not the 90-day warning');
  }
  assert.ok(stopped(review(SA(`${TODAY}T10:00`), '2026-11-01')), 'weeks before: a stop as before');
});

test('2.21.1: a death on the same day the person was listed is a stop too; the day after is allowed, with the 90-day warning', () => {
  for (const at of ['00:30', '23:30']) {
    const added = SA(`${TODAY}T${at}`);
    const same = review(added, TODAY);
    assert.deepStrictEqual(same.stop, [`Date of death is on or before the day this person was listed (${TODAY})`], `same day, added at ${at}`);
    assert.ok(same.warn.includes(same.stop[0]), 'a stop is also shown as a warning');
    assert.strictEqual(addedShortlyBefore(added, TODAY), 'Added to the family list on the day of the death', `the warning text itself is unchanged (${at})`);
    const next = review(added, TOMORROW);
    assert.deepStrictEqual(next.stop, [], `the day after, added at ${at}`);
    assert.ok(next.ok.includes(`On the family list since ${TODAY}`));
    assert.strictEqual(addedShortlyBefore(added, TOMORROW), 'Added to the family list 1 day before the death');
  }
});

test('late in the evening UTC is already the next day in South Africa', () => {
  const added = '2026-12-11T22:30:00Z'; // 00:30 on the 12th in South Africa; in UTC it would still be the 11th
  const x = review(added, YESTERDAY);
  assert.ok(stopped(x), 'a death on the 11th is before the South African day the person was listed');
  assert.match(x.stop[0], /\(2026-12-12\)$/, 'the message shows the South African date, not the UTC date');
  assert.ok(stopped(review(added, TODAY)), 'the 12th itself: the same day, a stop (2.21.1)');
  assert.deepStrictEqual(review(added, TOMORROW).stop, []);
  assert.deepStrictEqual(review({ $date: added }, YESTERDAY).stop, x.stop, 'the stored form gives the same answer');
  assert.deepStrictEqual(review(Date.parse(added), YESTERDAY).stop, x.stop, 'and milliseconds');
});

test('the 90-day warning counts calendar days and is never shorter than before', () => {
  assert.strictEqual(addedShortlyBefore(SA('2026-09-13T20:00'), TODAY), 'Added to the family list 90 days before the death');
  assert.strictEqual(addedShortlyBefore(SA('2026-09-12T08:00'), TODAY), '', '91 days: no warning');
  assert.strictEqual(addedShortlyBefore(null, TODAY), '', 'no date added: nothing to say');
});

test('main members and entries without a date are unchanged', () => {
  const main = rules.requestReview({ member, person: { role: 'Main member', addedAt: SA(`${TODAY}T10:00`) }, dod: YESTERDAY, claimantCell: '', society: {}, now: NOW });
  assert.deepStrictEqual(main.stop, []);
  assert.ok(main.ok.includes('The main member themself'));
  assert.deepStrictEqual(review(null, YESTERDAY).stop, [], 'no date added (as before): no stop for it');
});

test('a merged entry (2.19.0) keeps the earlier date added, so the earlier day counts', () => {
  const nok = { id: 'k1', name: 'Zanele Testdate', role: 'next-of-kin', relationship: 'Child', cell: '0821110000', addedAt: SA(`${TODAY}T00:30`) };
  const dep = { id: 'd2', name: 'Zanele Testdate', role: 'dependent', relationship: 'Child', addedAt: SA(`${YESTERDAY}T23:30`) };
  assert.ok(stopped(review(nok.addedAt, TODAY, { role: nok.role })), 'the next of kin entry alone would stop a death today');
  const m = { bp: 'BP-0902', name: 'Main', surname: 'Testdate', status: 'active', family: [nok, dep] };
  const r = applyMerge(m, 'k1', 'd2', { by: 'Admin A and Admin B' });
  const k = m.family.find((p) => p.id === 'k1');
  assert.strictEqual(r.earlier, true);
  assert.strictEqual(rules.listedOn(k.addedAt), YESTERDAY);
  assert.deepStrictEqual(review(k.addedAt, TODAY, { role: k.role }).stop, [], 'died the day after the earlier date: allowed');
  assert.ok(stopped(review(k.addedAt, YESTERDAY, { role: k.role })), 'on the earlier day itself: a stop (2.21.1)');
  assert.ok(stopped(review(k.addedAt, '2026-12-10', { role: k.role })), 'a day before the earlier date: still a stop');
});

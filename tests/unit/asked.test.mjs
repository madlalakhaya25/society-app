// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.21.1 (the owner, 13 December 2026): the waiting period counts from when the member asked for a person, not only from when an
// admin approved them.
//   - waiting.countedDay: the day asked counts only when a super admin verified it and it is earlier than the day added; never later.
//   - A verified day before the start date means no wait; an unverified one is recorded and shown, and ignored.
//   - rules.requestReview: "Counted from: …" for the admins, the unverified day, and a ✗ when it was verified after the death.
//   - The limit of 2 still counts the day added; entries without the new fields work exactly as before.
//   - adminfamily.askedOf: what an admin keys in (the day, how, and a proof note when the day is before today).
// Made-up names and data only.
import test from 'node:test';
import assert from 'node:assert';
import * as waiting from '../../supabase/functions/api/lib/waiting.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { askedOf } from '../../supabase/functions/api/lib/adminfamily.js';

const SA = (dayTime) => Date.parse(`${dayTime}:00+02:00`);
const START = '2026-11-30';
const member = { status: 'active', cell: '0821234567' };
const review = (person, dod, now = SA('2026-12-20T09:00'), society = { waitFrom: START }) =>
  rules.requestReview({ member, person: { role: 'dependent', ...person }, dod, claimantCell: '0821234567', society, now });
const VERIFIED = { by: 'Sipho Super', email: 'super@test.local', at: SA('2026-12-08T10:00') };
const added = SA('2026-12-05T10:00'); // after the start date: waits to 4 January without a day asked

test('countedDay: the day asked counts only when verified and earlier; never later than the day added', () => {
  assert.strictEqual(waiting.countedDay({ addedAt: added }), '2026-12-05', 'no day asked: the day added');
  assert.strictEqual(waiting.countedDay({ addedAt: added, askedOn: '2026-11-25', askedHow: 'WhatsApp' }), '2026-12-05', 'not verified: ignored');
  assert.strictEqual(waiting.countedDay({ addedAt: added, askedOn: '2026-11-25', askedVerified: VERIFIED }), '2026-11-25', 'verified and earlier');
  assert.strictEqual(waiting.countedDay({ addedAt: added, askedOn: '2026-12-09', askedVerified: VERIFIED }), '2026-12-05', 'never later than the day added');
  assert.strictEqual(waiting.countedDay({ addedAt: added, askedOn: '25 Nov', askedVerified: VERIFIED }), '2026-12-05', 'not a date');
  assert.strictEqual(waiting.countedDay({}), '');
});

test('a verified day asked before the start date lifts the wait; after it, the 30 days count from the day asked', () => {
  const before = { addedAt: added, askedOn: '2026-11-25', askedHow: 'WhatsApp', askedVerified: VERIFIED };
  assert.strictEqual(waiting.supportedFrom(before, START), '2026-11-25');
  const w = waiting.waitFor(before, START, SA('2026-12-10T09:00'));
  assert.deepStrictEqual([w.listed, w.counted, w.asked, w.waits, w.waiting], ['2026-12-05', '2026-11-25', true, false, false]);
  assert.strictEqual(waiting.waitStop(before, '2026-12-10', START), '');
  const r = review(before, '2026-12-10');
  assert.deepStrictEqual(r.stop, []);
  assert.ok(r.ok.includes(`Asked for on 2026-11-25, before the waiting period started (${START}), verified by super admin: no waiting period`), r.ok.join(' | '));
  assert.ok(r.ok.includes('Counted from: asked on 2026-11-25 (verified by super admin)'));
  // Asked after the start date: 30 days from the day asked (earlier than from the day added).
  const after = { ...before, askedOn: '2026-12-02' };
  assert.strictEqual(waiting.supportedFrom(after, START), '2027-01-01');
  const stop = review(after, '2026-12-20');
  assert.ok(stop.stop.includes('Waiting period: asked on 2026-12-02 (verified by super admin), added on 2026-12-05, supported from 2027-01-01 (30 days). The date of death is before that'), stop.stop.join(' | '));
  assert.deepStrictEqual(review(after, '2027-01-01', SA('2027-01-03T09:00')).stop, []);
});

test('an unverified day asked is recorded and shown, and the wait counts from the day added', () => {
  const p = { addedAt: added, askedOn: '2026-11-25', askedHow: 'phone call', askedProof: { note: 'Phoned Admin A on 25 Nov' } };
  assert.strictEqual(waiting.supportedFrom(p, START), '2027-01-04');
  const r = review(p, '2026-12-10');
  assert.ok(r.stop.includes('Waiting period: added on 2026-12-05, supported from 2027-01-04 (30 days). The date of death is before that'));
  assert.ok(r.ok.includes('Counted from: approved on 2026-12-05'));
  assert.ok(r.ok.includes('The member asked on 2026-11-25 (phone call); not verified by a super admin, so not counted'));
});

test('verified only after the death: a ✗ that needs a second full admin, not silent', () => {
  const p = { addedAt: added, askedOn: '2026-11-25', askedHow: 'WhatsApp', askedVerified: { ...VERIFIED, at: SA('2026-12-15T10:00') } };
  const r = review(p, '2026-12-10');
  assert.deepStrictEqual(r.stop, []);
  assert.ok(r.warn.includes('The day asked was verified after the death (on 2026-12-15, by Sipho Super)'), r.warn.join(' | '));
  assert.ok(!review({ ...p, askedVerified: VERIFIED }, '2026-12-10').warn.some((w) => /verified after the death/.test(w)), 'verified before the death: no ✗');
});

test('old entries are unchanged, and the limit of 2 still counts the day added', () => {
  const old = { addedAt: added };
  assert.strictEqual(waiting.supportedFrom(old, START), '2027-01-04');
  assert.strictEqual(waiting.waitStop(old, '2026-12-10', START), '2027-01-04');
  assert.strictEqual(waiting.supportedFrom({ addedAt: SA('2026-11-20T10:00') }, START), '2026-11-20', 'added before the start date: as before');
  const r = review(old, '2026-12-10');
  assert.ok(r.ok.includes('On the family list since 2026-12-05'));
  assert.ok(!r.ok.some((w) => /The member asked/.test(w)));
  // The limit: a person added after the start date counts, even when the verified day asked is before it.
  assert.strictEqual(waiting.countsAsNew({ addedAt: added, askedOn: '2026-11-25', askedVerified: VERIFIED }, START), true);
  assert.strictEqual(waiting.countsAsNew({ addedAt: SA('2026-11-20T10:00') }, START), false);
});

test('a same-day death stays a stop on the day added, whatever day was asked (2.21.1)', () => {
  const p = { addedAt: added, askedOn: '2026-11-25', askedVerified: VERIFIED };
  assert.deepStrictEqual(review(p, '2026-12-05').stop, ['Date of death is on or before the day this person was listed (2026-12-05)']);
  assert.deepStrictEqual(review(p, '2026-12-06').stop, [], 'the day after: allowed (no wait: asked before the start date)');
});

test('askedOf: the day, how, and a proof note when the day is before today', () => {
  const now = SA('2026-12-13T10:00'), m = { joinedAt: SA('2026-09-01T10:00') };
  assert.deepStrictEqual(askedOf({}, m, now), {}, 'no day: as before');
  assert.deepStrictEqual(askedOf({ askedOn: '2026-12-13', askedHow: 'in person' }, m, now), { askedOn: '2026-12-13', askedHow: 'in person' }, 'today: no proof needed');
  assert.deepStrictEqual(askedOf({ askedOn: '2026-12-01', askedHow: 'WhatsApp', askedProof: { note: '  WhatsApp to Admin A  at 09:14 ' } }, m, now),
    { askedOn: '2026-12-01', askedHow: 'WhatsApp', askedProof: { note: 'WhatsApp to Admin A at 09:14' } });
  assert.throws(() => askedOf({ askedOn: '2026-12-01', askedHow: 'WhatsApp', askedProof: { note: 'short' } }, m, now), /write the proof \(at least 10 letters\)/);
  assert.throws(() => askedOf({ askedOn: '2026-12-14', askedHow: 'WhatsApp' }, m, now), /cannot be after today/);
  assert.throws(() => askedOf({ askedOn: '2026-08-31', askedHow: 'WhatsApp', askedProof: { note: 'A long enough note' } }, m, now), /cannot be before they joined \(2026-09-01\)/);
  assert.throws(() => askedOf({ askedOn: '2026-12-13', askedHow: 'SMS' }, m, now), /Choose how the member asked/);
  assert.deepStrictEqual(waiting.ASKED_HOW, ['WhatsApp', 'phone call', 'in person', 'other']);
});

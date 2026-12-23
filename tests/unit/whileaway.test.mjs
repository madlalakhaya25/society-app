// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Leaving and coming back (the owner, 23 December 2026): a death while the member had left is never supported, also after they come
// back, and when a member comes back the whole family waits 30 days again. Members who came back before this release keep their dates.
// All names, numbers and dates are made up.
import test from 'node:test';
import assert from 'node:assert';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import * as waiting from '../../supabase/functions/api/lib/waiting.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { reviewSociety } from '../../supabase/functions/api/lib/admincalls.js';
import { adminMember } from '../../supabase/functions/api/lib/adminmembers.js';
import { fileDeathRequest } from '../../supabase/functions/api/lib/member.js';
import { applyMerge } from '../../supabase/functions/api/lib/twice.js';
import { memDb } from './memdb.mjs';

const START = '2026-11-30', S = 'societies/demo';
const SA = (s) => new Date(`${s}T10:00:00+02:00`);
const society = { waitFrom: START };
const NOW = Date.parse('2027-03-10T08:00:00Z');
const review = (member, person, dod, soc = society) => rules.requestReview({ member: { status: 'active', cell: '0820000001', ...member }, person, dod, claimantCell: '0820000001', society: soc, now: NOW });
const AWAY = /Date of death is while the member had left/;

const away = { name: 'Nomsa', surname: 'Mokoena', joinedAt: SA('2026-01-10'), rejoinedAt: SA('2027-01-20'), pastLeaving: [{ leftAt: SA('2026-12-01'), backAt: SA('2027-01-20') }] };
const child = { id: 'a', name: 'Thandi Mokoena', role: 'dependent', relationship: 'Child', addedAt: SA('2026-01-10') };

test('a death while the member had left is a stop, for the family and for the main member', () => {
  for (const dod of ['2026-12-02', '2026-12-18', '2027-01-20']) {
    assert.ok(review(away, child, dod).stop.some((t) => AWAY.test(t)), `the child, died ${dod}`);
    const main = review(away, rules.mainAsPerson(away), dod);
    assert.ok(main.stop.some((t) => AWAY.test(t)), `the main member, died ${dod}`);
    assert.ok(!main.ok.some((t) => /Waiting period passed/.test(t)), 'no tick that the wait had passed');
    assert.ok(!main.warn.some((t) => /less than 3 months before the death/.test(t)), 'the death was before they came back, so not "before the death"');
  }
  // Before they left: supported, as it was then.
  assert.deepStrictEqual(review(away, child, '2026-11-20').stop, []);
  assert.deepStrictEqual(review(away, rules.mainAsPerson(away), '2026-11-20').stop, []);
  // The day they left: a warning (two full admins look), not a stop.
  const same = review(away, child, '2026-12-01');
  assert.deepStrictEqual(same.stop, []);
  assert.ok(same.warn.some((t) => /the day the member left/.test(t)));
  // Still away: a death after they left.
  assert.ok(review({ ...away, status: 'left', rejoinedAt: null, pastLeaving: [], leftAt: SA('2026-12-01') }, child, '2026-12-05').stop.some((t) => AWAY.test(t)));
});

test('an old record with no leaving date warns the admins instead of blocking', () => {
  for (const m of [{ ...away, pastLeaving: [{ leftAt: null, backAt: SA('2027-01-20') }] }, { ...away, pastLeaving: undefined }]) {
    const r = review(m, child, '2026-12-18');
    assert.deepStrictEqual(r.stop, []);
    assert.ok(r.warn.some((t) => /the day they left was not kept/.test(t)), r.warn.join('; '));
  }
  assert.ok(!review({ ...away, pastLeaving: undefined }, child, '2027-03-01').warn.some((t) => /was not kept/.test(t)), 'after they came back: nothing to check');
});

test('a request approved before is not blocked by the new stop: the admins see it as a warning', () => {
  const r = review(away, child, '2026-12-18', reviewSociety(society, { status: 'disputed', approvedAt: SA('2026-12-20') }));
  assert.deepStrictEqual(r.stop, []);
  assert.ok(r.warn.some((t) => AWAY.test(t)));
});

test('a main member: a death on or before the day they joined is a stop', () => {
  const m = { name: 'Thabo', surname: 'Mokoena', joinedAt: SA('2026-12-10') };
  for (const soc of [society, {}]) {
    for (const dod of ['2026-12-05', '2026-12-10']) assert.ok(review(m, rules.mainAsPerson(m), dod, soc).stop.some((t) => /on or before the day the main member joined \(2026-12-10\)/.test(t)), dod);
  }
  assert.ok(!review(m, rules.mainAsPerson(m), '2026-12-05').ok.some((t) => /Waiting period passed/.test(t)));
  // Moved from the old app with no joining date: the day kept is the day of the move, so the admins check instead.
  const old = { ...m, migratedAt: SA('2026-12-10') }, r = review(old, rules.mainAsPerson(old), '2026-12-05');
  assert.deepStrictEqual(r.stop, []);
  assert.ok(r.warn.some((t) => /moved from the old app/.test(t)));
});

test('the whole family waits 30 days from the day the member came back', () => {
  const p = { ...child, backAt: SA('2027-01-20') };
  assert.strictEqual(waiting.supportedFrom(p, START), '2027-02-19');
  assert.strictEqual(waiting.supportedFrom(p, ''), '2026-01-10', 'no start date: nothing waits');
  assert.strictEqual(waiting.waitStop(p, '2027-02-18', START), '2027-02-19');
  assert.strictEqual(waiting.waitStop(p, '2027-02-19', START), '');
  assert.strictEqual(waiting.waitStop(p, '2026-11-20', START), '', 'a death before they left keeps the dates of then');
  const r = review(away, p, '2027-02-10');
  assert.ok(r.stop.includes('Waiting period: the member came back on 2027-01-20, so the whole family waits again: supported from 2027-02-19 (30 days). The date of death is before that'), r.stop.join('; '));
  assert.deepStrictEqual(review(away, p, '2027-02-19').stop, []);
  // Someone added since then waits from their own day only; one added before it, inside their own 30 days, waits from the later day.
  assert.strictEqual(waiting.supportedFrom({ ...child, addedAt: SA('2027-02-01') }, START), '2027-03-03');
  assert.strictEqual(waiting.supportedFrom({ ...p, askedOn: '2025-12-01', askedVerified: true }, START), '2027-02-19', 'an earlier day asked does not shorten it');
  // Came back before this release: no backAt on the family, so their dates stay.
  assert.strictEqual(waiting.supportedFrom(child, START), '2026-01-10');
});

test('left twice: the first 30 days after coming back still count for a death in them', () => {
  const p = { ...child, backAt: SA('2027-03-01'), backWas: [SA('2027-01-01')] };
  assert.strictEqual(waiting.waitStop(p, '2027-01-05', START), '2027-01-31');
  assert.strictEqual(waiting.waitStop(p, '2027-02-05', START), '');
  assert.strictEqual(waiting.waitStop(p, '2027-03-05', START), '2027-03-31');
  const m = { joinedAt: SA('2026-12-10'), rejoinedAt: SA('2027-02-20'), pastLeaving: [{ leftAt: SA('2026-12-20'), backAt: SA('2027-02-20') }] };
  assert.strictEqual(waiting.waitStop(waiting.mainEntry(m, '2026-12-15'), '2026-12-15', START), '2027-01-09', 'the main member, before they left');
});

test('what the family rules already did keeps working after a return', () => {
  const m = { family: [{ ...child, backAt: SA('2027-01-20') }], removed: [], joinedAt: SA('2026-01-10') };
  assert.strictEqual(waiting.newThisYear(m, START, NOW), 0, 'coming back never uses a place of the 2');
  assert.strictEqual(waiting.firstListOf(m), false);
  const baby = { name: 'Lwazi Mokoena', relationship: 'Child', born: '2027-01-25', bornSeen: true, addedAt: SA('2027-02-01') };
  assert.strictEqual(waiting.supportedFrom(baby, START), '2027-02-01', 'a baby added after the return: no wait, as always');
  // Merged with an older entry: the wait after the return stays with the date that is kept.
  const t = { family: [{ id: 'k', name: 'Zodwa Dube', role: 'next-of-kin', addedAt: SA('2027-01-25') }, { id: 'x', name: 'Zodwa Dube', role: 'dependent', addedAt: SA('2026-01-10'), backAt: SA('2027-01-20') }] };
  applyMerge(t, 'k', 'x', { by: 'A and B' });
  assert.strictEqual(waiting.supportedFrom(t.family[0], START), '2027-02-19');
});

/* ---------------- on the server, from "Bring back" to the report ---------------- */

const ago = (n) => new Date(Date.now() - n * 864e5), day = (n) => new Date(Date.now() - n * 864e5 + 2 * 36e5).toISOString().slice(0, 10);
const FILE = { type: 'application/pdf', data: Buffer.from('%PDF-1.4 made up').toString('base64') };
function setup(member) {
  const docs = { [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2', waitFrom: START, maxMembers: 400 },
    [`${S}/admins/f@t.x`]: { email: 'f@t.x', name: 'Admin F', role: 'full', popia: { version: '2' } }, [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Nomsa', surname: 'Mokoena', cell: '0820000001', status: 'left', joinedAt: ago(300), leftAt: ago(20), leftReason: 'Asked to leave', popia: { version: '2' }, regFee: { status: 'paid' }, calls: {},
      family: [{ ...child, addedAt: ago(300) }, { id: 'b', name: 'Sipho Mokoena', role: 'dependent', relationship: 'Sibling', addedAt: ago(300), deceasedAt: day(100) }], ...member } };
  env.db = memDb(docs); env.secret = async () => 'pep'; env.files = { upload: async () => {} };
  return docs;
}
const back = () => adminMember({ auth: { token: { email: 'f@t.x', email_verified: true } }, data: { sid: 'demo', bp: 'BP-0001', op: 'back', data: { reason: 'Changed their mind' } } });
const report = (personId, dateOfDeath) => fileDeathRequest('demo', 'BP-0001', { personId, dateOfDeath, claimant: 'Zodwa Dube', claimantCell: '0820000001', consent: true, file: FILE }, 'Admin: Admin F');
const says = async (p) => { try { await p; return ''; } catch (e) { return e.message; } };

test('Bring back marks everyone living on the list, and the reports are refused with the reason', async () => {
  const docs = setup();
  await back();
  const m = docs[`${S}/members/BP-0001`];
  assert.strictEqual(waiting.dayOf(m.family[0].backAt), day(0));
  assert.strictEqual(m.family[1].backAt, undefined, 'a person who passed away is not touched');
  assert.strictEqual(m.pastLeaving[0].familyWaits, true);
  assert.strictEqual(waiting.supportedFrom(m.family[0], START), waiting.addDays(day(0), 30));
  for (const who of ['a', 'main']) assert.match(await says(report(who, day(5))), /passed away while this membership had ended/);
  assert.match(await says(report('a', day(0))), /passed away while this membership had ended/, 'the day they came back');
  assert.strictEqual(await says(report('a', day(40))), '', 'a death before they left can still be reported');
});

test('a second return keeps the first one', async () => {
  const docs = setup({ family: [{ ...child, addedAt: ago(300), backAt: ago(60) }], pastLeaving: [{ leftAt: ago(90), backAt: ago(60), familyWaits: true }] });
  await back();
  const p = docs[`${S}/members/BP-0001`].family[0];
  assert.deepStrictEqual([waiting.dayOf(p.backAt), (p.backWas || []).map(waiting.dayOf)], [day(0), [day(60)]]);
});

test('after a return the 30 days are said for what they are', async () => {
  const docs = setup({ status: 'active', leftAt: undefined, rejoinedAt: ago(10), pastLeaving: [{ leftAt: ago(20), backAt: ago(10), familyWaits: true }], family: [{ ...child, addedAt: ago(300), backAt: ago(10) }] });
  for (const who of ['a', 'main']) assert.match(await says(report(who, day(3))), /After a member comes back, the whole family waits 30 days/, who);
  assert.ok(docs);
});

test('the member reads the dates they left and came back, never the reasons or the admin', async () => {
  const { read } = await import('../../supabase/functions/api/lib/reads.js');
  setup({ status: 'active', leftAt: undefined, leftReason: 'Private words', rejoinedAt: ago(10), pastLeaving: [{ leftAt: ago(20), backAt: ago(10), reason: 'Private words', backReason: 'More private words', backBy: 'Admin F', familyWaits: true }] });
  const r = await read({ role: 'member', sid: 'demo', bp: 'BP-0001' }, { path: `${S}/members/BP-0001` });
  assert.doesNotMatch(JSON.stringify(r.data), /rivate words|Admin F/);
  assert.ok(waiting.awayOn(r.data, day(15)).sure, 'the page can still tell a death while they had left');
});

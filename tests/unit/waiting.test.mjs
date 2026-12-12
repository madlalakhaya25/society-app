// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The waiting period for people added to family lists (2.21.0, the owner's decisions of 12 December 2026).
//   - waiting.js: 30 days from the South African day a person was added, only for people added on or after the society's start
//     date (waitFrom, set by a super admin; it may be in the past, like 30 November 2026). Nothing waits while it is not set.
//   - A parent or step-parent who adds their own baby within 60 days of birth (birth certificate seen): no wait. A grandparent's
//     addition waits; moving the baby to the parent's list keeps the earlier date, so the move removes the wait.
//   - The limit of 2 new people in 12 months: babies with no wait, moved people, merges, spelling fixes and a first family list do
//     not count; removed people do. A 3rd needs a full admin with a written reason, and a full admin to approve it.
//   - A name change that keeps none of the first names is a different person (a new date), not a spelling fix.
//   - rules.requestReview: a death in the wait is a stop. A request approved before is never blocked (never reopen or undo).
//   - The owner's answers of 13 December: a new main member waits 30 days from joining (or coming back); the same person on a
//     second member's list waits 30 days from that listing's own date, with no newborn exemption; a move gives the place back.
// Made-up names and data only.
import test from 'node:test';
import assert from 'node:assert';
import * as waiting from '../../supabase/functions/api/lib/waiting.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { idBorn } from '../../supabase/functions/api/lib/checks.js';
import { limitMarks, limitAtApproval } from '../../supabase/functions/api/lib/adminfamily.js';
import { approvedBefore, reviewSociety } from '../../supabase/functions/api/lib/admincalls.js';

const SA = (dayTime) => Date.parse(`${dayTime}:00+02:00`); // a South African clock time, e.g. SA('2026-12-12T00:30')
const START = '2026-11-30'; // the owner's start date, already in the past on 12 December 2026
const member = { status: 'active', cell: '0821234567' };
const review = (person, dod, society, now) => rules.requestReview({ member, person: { role: 'dependent', ...person }, dod, claimantCell: '0821234567', society, now });
const waitStopped = (x) => x.stop.some((w) => /^Waiting period: /.test(w));

test('the wait: 30 South African days, boundaries on both sides', () => {
  const start = '2026-12-01';
  const p = { addedAt: '2026-11-30T22:30:00Z' }; // 00:30 on 1 December in South Africa
  assert.strictEqual(waiting.dayOf(p.addedAt), '2026-12-01');
  assert.strictEqual(waiting.supportedFrom(p, start), '2026-12-31');
  assert.strictEqual(waiting.waitStop(p, '2026-12-01', start), '2026-12-31', 'a death on the day added is in the wait');
  assert.strictEqual(waiting.waitStop(p, '2026-12-30', start), '2026-12-31', 'day 29: still in the wait');
  assert.strictEqual(waiting.waitStop(p, '2026-12-31', start), '', 'day 30: supported');
  assert.strictEqual(waiting.waitStop(p, '2026-11-30', start), '', 'before the day added is the other stop, not this one');
  assert.strictEqual(waiting.waitFor(p, start, SA('2026-12-30T23:59')).waiting, true);
  assert.strictEqual(waiting.waitFor(p, start, SA('2026-12-31T00:00')).waiting, false);
  // 23:59 on 30 November in South Africa is before the start date (the UTC date would say the same day, the SA date decides).
  const before = { addedAt: '2026-11-30T21:59:00Z' };
  assert.strictEqual(waiting.supportedFrom(before, start), '2026-11-30');
  assert.strictEqual(waiting.waitFor(before, start).waits, false);
});

test('requestReview: a death in the wait is a stop that names the date; on day 30 it passes', () => {
  const society = { waitFrom: '2026-12-01' }, now = SA('2027-01-05T09:00');
  const person = { addedAt: '2026-11-30T22:30:00Z' };
  const inWait = review(person, '2026-12-30', society, now);
  assert.ok(waitStopped(inWait), inWait.stop.join('; '));
  assert.ok(inWait.stop.some((w) => /added on 2026-12-01, supported from 2026-12-31 \(30 days\)/.test(w)));
  const after = review(person, '2026-12-31', society, now);
  assert.deepStrictEqual(after.stop, []);
  assert.ok(after.ok.includes('Waiting period passed: supported from 2026-12-31'));
  // A main member with no joining date on or after the start date does not wait (the main member's own rule is tested below).
  assert.deepStrictEqual(review({ id: 'main', role: 'Main member', addedAt: person.addedAt }, '2026-12-05', society, now).stop, []);
});

test('start date not set, or people added before it: nothing changes', () => {
  const p = { addedAt: SA('2026-12-05T10:00') };
  for (const society of [{}, { waitFrom: '' }, { waitFrom: null }, { waitFrom: '2026-02-30' }]) {
    assert.strictEqual(waiting.waitOn(society), '');
    assert.strictEqual(waiting.supportedFrom(p, waiting.waitOn(society)), '2026-12-05');
    assert.strictEqual(waiting.waitStop(p, '2026-12-06', waiting.waitOn(society)), '');
    const r = review(p, '2026-12-06', society, SA('2026-12-12T09:00'));
    assert.deepStrictEqual(r.stop, []);
    assert.ok(!r.ok.some((w) => /[Ww]aiting period/.test(w)), 'no waiting-period line while it is off');
    assert.strictEqual(waiting.newThisYear({ family: [p, p, p] }, waiting.waitOn(society)), 0, 'nothing is counted');
  }
  const old = { addedAt: SA('2026-11-29T23:59') };
  assert.strictEqual(waiting.supportedFrom(old, START), '2026-11-29');
  const r = review(old, '2026-12-01', { waitFrom: START }, SA('2026-12-12T09:00'));
  assert.deepStrictEqual(r.stop, []);
  assert.ok(r.ok.includes(`Listed before the waiting period started (${START}): no waiting period`));
});

test('a start date in the past (30 November 2026): people added since then wait from their own date', () => {
  const now = SA('2026-12-12T09:00');
  assert.strictEqual(waiting.waitOn({ waitFrom: START }), START);
  const onDay = { addedAt: SA('2026-11-30T08:00') }, later = { addedAt: SA('2026-12-05T10:00') };
  assert.strictEqual(waiting.supportedFrom(onDay, START), '2026-12-30', 'added on the start date: waits');
  assert.strictEqual(waiting.supportedFrom(later, START), '2027-01-04', '30 days from their own day, not from the start date');
  assert.strictEqual(waiting.waitFor(later, START, now).waiting, true);
  assert.strictEqual(waiting.waitStop(later, '2026-12-10', START), '2027-01-04');
  assert.ok(waitStopped(review(later, '2026-12-10', { waitFrom: START }, now)));
  // A new member's whole first list added after the start date waits too, but is not counted in the limit.
  const m = { family: [{ addedAt: SA('2026-12-03T10:00') }, { addedAt: SA('2026-12-04T10:00') }, { addedAt: SA('2026-12-06T10:00') }] };
  assert.strictEqual(waiting.firstListEnd(m), '2026-12-10');
  for (const p of m.family) assert.ok(waiting.waitFor(p, START, now).waits);
  assert.strictEqual(waiting.newThisYear(m, START, now), 0);
});

test('newborns: a parent or step-parent at 60 days does not wait, at 61 days waits', () => {
  const born = '2026-12-01';
  const baby = (relationship, day, extra = {}) => ({ relationship, born, bornSeen: true, addedAt: SA(`${day}T10:00`), ...extra });
  for (const rel of ['Child', 'Son', 'Daughter', 'Stepchild', 'Step-son', 'Step daughter']) {
    assert.ok(waiting.parentRel(rel), rel);
    const at60 = baby(rel, '2027-01-30'), at61 = baby(rel, '2027-01-31');
    assert.strictEqual(waiting.daysBetween(born, '2027-01-30'), 60);
    assert.strictEqual(waiting.newbornNoWait(at60), true, `${rel} at 60 days`);
    assert.strictEqual(waiting.supportedFrom(at60, START), '2027-01-30');
    assert.strictEqual(waiting.newbornNoWait(at61), false, `${rel} at 61 days`);
    assert.strictEqual(waiting.supportedFrom(at61, START), '2027-03-02');
  }
  for (const rel of ['Grandchild', 'Granddaughter', 'Niece', 'Nephew', 'Other', '']) {
    assert.strictEqual(waiting.parentRel(rel), false, rel);
    assert.strictEqual(waiting.supportedFrom(baby(rel, '2026-12-02'), START), '2027-01-01', `${rel || 'no relationship'} waits`);
  }
  assert.strictEqual(waiting.newbornNoWait(baby('Son', '2026-12-02', { bornSeen: false })), false, 'no birth certificate seen: waits');
  assert.strictEqual(waiting.newbornNoWait(baby('Son', '2026-11-30')), false, 'born after the day added: not a real date of birth');
  const r = review(baby('Daughter', '2027-01-30'), '2027-02-01', { waitFrom: START }, SA('2027-02-03T09:00'));
  assert.deepStrictEqual(r.stop, []);
  assert.ok(r.ok.some((w) => /^No waiting period: a parent added their baby within 60 days of birth \(born 2026-12-01\)/.test(w)));
});

test("a grandparent's addition waits; moving the baby to the parent's list removes the wait, and a move never delays support", () => {
  const born = '2027-01-05';
  const atGran = { id: 'g1', name: 'Lerato Nkosi', relationship: 'Grandchild', born, bornSeen: true, addedAt: SA('2027-01-10T10:00') };
  assert.strictEqual(waiting.supportedFrom(atGran, START), '2027-02-09');
  assert.strictEqual(waiting.waitStop(atGran, '2027-01-25', START), '2027-02-09', "on the grandparent's list: in the wait");
  const movedFrom = { bp: 'BP0101', id: 'g1', addedAt: atGran.addedAt, relationship: 'Grandchild', born, bornSeen: true };
  const atParent = { id: 'p1', name: 'Lerato Nkosi', relationship: 'Daughter', born, bornSeen: true, addedAt: SA('2027-01-20T10:00'), movedFrom };
  assert.strictEqual(waiting.supportedFrom(atParent, START), '2027-01-20', 'the parent within 60 days: no wait');
  assert.strictEqual(waiting.waitStop(atParent, '2027-01-25', START), '');
  assert.deepStrictEqual(review(atParent, '2027-01-25', { waitFrom: START }, SA('2027-01-27T09:00')).stop, []);
  // Moved after 60 days: the parent's entry would wait, but the earlier date from the first list is kept.
  const late = { ...atParent, born: '2026-10-01', addedAt: SA('2027-01-20T10:00'), movedFrom: { ...movedFrom, born: '2026-10-01' } };
  assert.strictEqual(waiting.supportedFrom(late, START), '2027-02-09');
  // Listed before the start date on the first list: still no wait after the move.
  const early = { ...late, movedFrom: { ...movedFrom, addedAt: SA('2026-11-01T10:00') } };
  assert.strictEqual(waiting.supportedFrom(early, START), '2026-11-01');
  assert.ok(review(early, '2027-01-25', { waitFrom: START }, SA('2027-01-27T09:00')).ok.includes('Moved from another family list: supported from 2026-11-01'));
  assert.strictEqual(waiting.countsAsNew(atParent, START), false, 'a moved person is not a new person');
});

test('the limit of 2: who counts and who does not', () => {
  const now = SA('2027-03-01T10:00');
  const m = {
    bp: 'BP0200',
    family: [
      { id: 'a', name: 'Ayanda Zulu', addedAt: SA('2026-12-02T10:00') }, // the first family list (to 9 December): not counted
      { id: 'b', name: 'Bongi Zulu', addedAt: SA('2026-12-05T10:00') },
      { id: 'c', name: 'Sipho Zulu', relationship: 'Nephew', addedAt: SA('2027-01-10T10:00') }, // counted
      { id: 'd', name: 'Musa Zulu', relationship: 'Son', born: '2027-02-01', bornSeen: true, addedAt: SA('2027-02-10T10:00') }, // a baby with no wait
    ],
    removed: [
      { id: 'e', name: 'Zanele Khumalo', relationship: 'Cousin', addedAt: SA('2027-01-20T10:00'), reason: 'Moved away' }, // counted: removing gives no place back
      { id: 'f', name: 'Ayanda Zulu', addedAt: SA('2027-02-01T10:00'), reason: 'Merged a person listed twice into a' }, // a merge
    ],
  };
  assert.strictEqual(waiting.newThisYear(m, START, now), 2);
  // A spelling fix keeps the entry and its date: still 2.
  assert.ok(waiting.samePerson('Sipho Zulu', 'Siphu Zulu'));
  const fixed = { ...m, family: m.family.map((p) => (p.id === 'c' ? { ...p, name: 'Siphu Zulu' } : p)) };
  assert.strictEqual(waiting.newThisYear(fixed, START, now), 2);
  // Additions waiting for approval count; a parent's newborn and a fix do not.
  const pending = [
    { kind: 'add', person: { relationship: 'Aunt' }, status: 'waiting' },
    { kind: 'add', person: { relationship: 'Daughter', born: '2027-02-20', bornSeen: true }, status: 'waiting' },
    { kind: 'fix', person: { name: 'Bongiwe Zulu' }, status: 'waiting' },
  ];
  assert.strictEqual(waiting.newThisYear(m, START, now, pending), 3);
  assert.strictEqual(waiting.newThisYear(m, START, now, [{ kind: 'replace', person: { relationship: 'Cousin' } }]), 3, 'a replacement is a new person');
  // Rolling 12 months: an addition drops out 365 days later.
  assert.strictEqual(waiting.newThisYear(m, START, SA('2028-01-09T10:00')), 2);
  assert.strictEqual(waiting.newThisYear(m, START, SA('2028-01-11T10:00')), 1);
});

test('the limit of 2: the 3rd needs a full admin with a reason, and a full admin to approve it', () => {
  const t = waiting.today(), ago = (n) => SA(`${waiting.addDays(t, -n)}T10:00`);
  const society = { waitFrom: waiting.addDays(t, -120) };
  const m = { bp: 'BP0300', name: 'Nomsa', surname: 'Dube', family: [
    { name: 'Thabo Dube', addedAt: ago(100) }, // the first family list
    { name: 'Lindiwe Dube', relationship: 'Sister', addedAt: ago(60) },
    { name: 'Kagiso Dube', relationship: 'Brother', addedAt: ago(30) },
  ] };
  assert.strictEqual(waiting.newThisYear(m, society.waitFrom), 2);
  const aunt = [{ relationship: 'Aunt' }];
  assert.throws(() => limitMarks(society, m, [], aunt, false, { member: true }), /You have already added 2 new people in the last 12 months\. To add more, please speak to an admin\./);
  assert.throws(() => limitMarks(society, m, [], aunt, false, { name: 'Admin Helper', role: 'helper' }), /new person number 3 .*Only a full admin can send it/);
  assert.throws(() => limitMarks(society, m, [], aunt, false, { name: 'Admin One', role: 'full', reason: ' ok ' }), /Write why they are needed/);
  const why = 'Her mother passed away and she lives with the member now';
  assert.deepStrictEqual(limitMarks(society, m, [], aunt, false, { name: 'Admin One', role: 'full', reason: why }), [{ n: 3, reason: why, by: 'Admin One' }]);
  // Not counted, so no mark and no refusal: a parent's newborn, a first family list, no start date.
  const baby = [{ relationship: 'Daughter', born: waiting.addDays(t, -10), bornSeen: true }];
  assert.deepStrictEqual(limitMarks(society, m, [], baby, false, { member: true }), [null]);
  assert.deepStrictEqual(limitMarks(society, m, [], aunt, true, { member: true }), [null]);
  assert.deepStrictEqual(limitMarks({}, m, [], aunt, false, { member: true }), [null]);
  // At approval: without the mark it is not approved; with it, only a full admin approves (the keyer can never approve their own).
  const a = { kind: 'add', person: { name: 'Zodwa Dube', relationship: 'Aunt' } };
  assert.throws(() => limitAtApproval(society, m, a, { role: 'full' }), /would now be new person number 3/);
  assert.throws(() => limitAtApproval(society, m, { ...a, overLimit: { n: 3, reason: why, by: 'Admin One' } }, { role: 'helper' }), /only a full admin can approve it/);
  assert.doesNotThrow(() => limitAtApproval(society, m, { ...a, overLimit: { n: 3, reason: why, by: 'Admin One' } }, { role: 'full' }));
  assert.doesNotThrow(() => limitAtApproval(society, m, { ...a, person: { ...a.person, ...baby[0] } }, { role: 'helper' }), 'a newborn is not counted');
});

test('a rename that swaps the person is not a spelling fix', () => {
  // Different people: no first name kept.
  assert.strictEqual(waiting.samePerson('Thandi Mokoena', 'Sipho Mokoena'), false);
  assert.strictEqual(waiting.samePerson('Thandi Mokoena', 'Sipho Dlamini'), false);
  assert.strictEqual(waiting.samePerson('Thandi Mokoena', 'Lerato Mokoena'), false);
  // Spelling fixes of the same person.
  assert.strictEqual(waiting.samePerson('Thandi Mokoena', 'Thandiwe Mokoena'), true, 'a short form');
  assert.strictEqual(waiting.samePerson('Thandi Mokoena', 'Thandi Dlamini'), true, 'a married surname');
  assert.strictEqual(waiting.samePerson('Thandi Mokoena', 'MOKOENA Thandi'), true, 'the same words in another order');
  assert.strictEqual(waiting.samePerson('Thandi Mokoena', 'Nomsa Thandi Mokoena'), true, 'a second name added');
  assert.strictEqual(waiting.samePerson('Sipho Zulu', 'Siphu Zulu'), true, 'one typing slip');
});

test('an open request inside the wait is blocked like a new one; one approved before never is', () => {
  const society = { waitFrom: START }, now = SA('2026-12-12T09:00');
  const person = { addedAt: SA('2026-12-05T10:00') }, dod = '2026-12-10';
  const open = { no: 'R-0101', status: 'pending', dateOfDeath: dod };
  assert.strictEqual(approvedBefore(open), false);
  assert.ok(waitStopped(review(person, dod, reviewSociety(society, open), now)), 'a request never approved: hard stop');
  assert.strictEqual(waiting.waitStop(person, open.dateOfDeath, society.waitFrom), '2027-01-04', 'the date the admins are shown');
  for (const done of [{ ...open, status: 'disputed', approvedAt: SA('2026-12-11T10:00') }, { ...open, status: 'approved', callId: 'C-0007' }]) {
    assert.strictEqual(approvedBefore(done), true);
    assert.strictEqual(reviewSociety(society, done).waitFrom, null);
    assert.deepStrictEqual(review(person, dod, reviewSociety(society, done), now).stop, [], 'never reopened or blocked');
  }
  assert.strictEqual(society.waitFrom, START, 'the society itself is not changed');
});

test('idBorn: the date of birth in an ID number, for the newborn check', () => {
  assert.strictEqual(idBorn('2612015800083', '2026-12-12'), '2026-12-01');
  assert.strictEqual(idBorn('261201 5800 083', '2026-12-12'), '2026-12-01', 'spaces are ignored');
  assert.strictEqual(idBorn('2612305800083', '2026-12-12'), '1926-12-30', 'later this year: the century before');
  assert.strictEqual(idBorn('0501015800085', '2026-12-12'), '2005-01-01');
  assert.strictEqual(idBorn('2613015800083', '2026-12-12'), '', 'no 13th month');
  assert.strictEqual(idBorn('26120158000', '2026-12-12'), '', 'too short');
});

test('the same person on a second member\'s list: matched as 2.19.0 matches, and that listing waits from its own date', () => {
  const others = [
    { bp: 'BP0100', name: 'Sipho', surname: 'Ndlovu', status: 'active', joinedAt: SA('2026-09-01T10:00'), family: [
      { id: 'x1', name: 'Lerato Mokoena', addedAt: SA('2026-10-01T10:00') },
      { id: 'x2', name: 'Ayanda Mokoena', born: '2026-11-20', addedAt: SA('2026-11-25T10:00') },
      { id: 'x3', name: 'Nomsa Dube', addedAt: SA('2026-10-01T10:00'), deceasedAt: '2026-11-01' },
    ] },
    { bp: 'BP0300', name: 'Gone', surname: 'Member', status: 'left', family: [{ id: 'y1', name: 'Zola Khumalo', addedAt: SA('2026-09-01T10:00') }] },
    { bp: 'BP0400', name: 'Late', surname: 'Lister', status: 'active', family: [{ id: 'z1', name: 'Kagiso Sithole', addedAt: SA('2026-12-20T10:00') }] },
  ];
  const at = (name, extra = {}) => ({ id: 'n1', name, addedAt: SA('2026-12-05T10:00'), ...extra });
  assert.strictEqual(waiting.alsoListedSince(at('MOKOENA Lerato'), 'BP0200', others), '2026-10-01', 'same name and surname, any order');
  assert.strictEqual(waiting.alsoListedSince(at('Sipho Ndlovu'), 'BP0200', others), '2026-09-01', 'the other member themself');
  assert.strictEqual(waiting.alsoListedSince(at('Ayanda Mokoena', { born: '2026-11-20' }), 'BP0200', others), '2026-11-25', 'the same date of birth');
  assert.strictEqual(waiting.alsoListedSince(at('Ayanda Mokoena', { born: '2026-11-21' }), 'BP0200', others), '', 'a different date of birth: another person');
  assert.strictEqual(waiting.alsoListedSince(at('Nomsa Dube'), 'BP0200', others), '', 'a person who passed away');
  assert.strictEqual(waiting.alsoListedSince(at('Zola Khumalo'), 'BP0200', others), '', 'a member who left');
  assert.strictEqual(waiting.alsoListedSince(at('Kagiso Sithole'), 'BP0200', others), '', 'listed elsewhere later: this one is the earlier');
  assert.strictEqual(waiting.alsoListedSince(at('Lerato Mokoena'), 'BP0100', others), '', 'the same member\'s list is 2.19.0, not this');
  assert.strictEqual(waiting.alsoListedSince(at('Lerato Mokoena'), 'BP0200', others, ['BP0100:x1~BP0200:n1']), '', 'marked "not the same person"');
  assert.strictEqual(waiting.alsoListedSince(at('Lerato Mokoena'), 'BP0200', others, [], 'BP0100:x1'), '', 'the entry being moved away');
  // The second listing waits 30 days from its own date, although the first is from before the start date; the first is unchanged.
  const second = at('Lerato Mokoena', { alsoOn: { since: '2026-10-01' } });
  assert.strictEqual(waiting.supportedFrom(second, START), '2027-01-04');
  assert.strictEqual(waiting.supportedFrom(others[0].family[0], START), '2026-10-01');
  assert.strictEqual(waiting.waitFor(second, START).also, true);
  const now = SA('2026-12-20T09:00');
  const r = review(second, '2026-12-15', { waitFrom: START }, now);
  assert.ok(r.stop.some((w) => w === "Waiting period: added on 2026-12-05, supported from 2027-01-04 (30 days). The date of death is before that. Also on another member's list (since 2026-10-01): this listing waits 30 days from its own date"), r.stop.join('; '));
  assert.ok(review(second, '2027-01-04', { waitFrom: START }, SA('2027-01-06T09:00')).ok.some((w) => /^Waiting period passed: supported from 2027-01-04\. Also on another member's list/.test(w)));
  assert.deepStrictEqual(review(others[0].family[0], '2026-12-15', { waitFrom: START }, now).stop, [], 'support through the earlier list is unchanged');
  // No newborn exemption for a second listing: the move is the way to a parent's list.
  const baby = { relationship: 'Son', born: '2026-12-01', bornSeen: true, addedAt: SA('2026-12-05T10:00') };
  assert.strictEqual(waiting.newbornNoWait(baby), true);
  assert.strictEqual(waiting.newbornNoWait({ ...baby, alsoOn: { since: '2026-12-02' } }), false);
  assert.strictEqual(waiting.supportedFrom({ ...baby, alsoOn: { since: '2026-12-02' } }, START), '2027-01-04');
  // A second listing from before the start date is never affected.
  assert.strictEqual(waiting.supportedFrom(at('Lerato Mokoena', { addedAt: SA('2026-11-01T10:00'), alsoOn: { since: '2026-10-01' } }), START), '2026-11-01');
});

test("a baby moved to a parent's list gives the first member's place back", () => {
  const now = SA('2027-03-01T10:00');
  const gran = { bp: 'BP0500', family: [
    { id: 'f', name: 'First Person', addedAt: SA('2026-10-01T10:00') },
    { id: 'c', name: 'Sipho Zulu', relationship: 'Nephew', addedAt: SA('2027-01-10T10:00') },
  ], removed: [
    { id: 'g1', name: 'Lwazi Zulu', relationship: 'Grandchild', addedAt: SA('2027-01-20T10:00'), moved: true, reason: "Moved to a parent's family list" },
    { id: 'g2', name: 'Lindo Zulu', relationship: 'Grandchild', addedAt: SA('2027-02-01T10:00'), reason: "Moved to BP-0002's family list (a parent)" },
    { id: 'e', name: 'Zanele Zulu', relationship: 'Cousin', addedAt: SA('2027-02-05T10:00'), reason: 'Moved away' },
  ] };
  assert.strictEqual(waiting.countsAsNew(gran.removed[0], START), false, 'moved: the place is given back');
  assert.strictEqual(waiting.countsAsNew(gran.removed[1], START), false, 'the reason of a move');
  assert.strictEqual(waiting.countsAsNew(gran.removed[2], START), true, 'any other removal still counts');
  assert.strictEqual(waiting.newThisYear(gran, START, now), 2, 'the nephew and the cousin; not the moved babies');
});

test('a new main member waits 30 days from joining or coming back; members who joined before the start date do not', () => {
  const society = { waitFrom: START }, now = SA('2027-01-10T09:00');
  const main = (m) => rules.requestReview({ member: { status: 'active', cell: '0821234567', name: 'Thabo', surname: 'Mokoena', ...m }, person: rules.mainAsPerson({ name: 'Thabo', surname: 'Mokoena', ...m }), dod: m.dod, claimantCell: '0821234567', society: m.society || society, now });
  const joined = SA('2026-12-03T10:00');
  assert.deepStrictEqual(waiting.mainEntry({ name: 'Thabo', surname: 'Mokoena', joinedAt: joined }), { id: 'main', name: 'Thabo Mokoena', role: 'Main member', relationship: '', addedAt: joined });
  assert.strictEqual(waiting.supportedFrom(waiting.mainEntry({ joinedAt: joined }), START), '2027-01-02');
  const inWait = main({ joinedAt: joined, dod: '2026-12-20' });
  assert.ok(inWait.stop.includes('Waiting period: the main member joined on 2026-12-03, supported from 2027-01-02 (30 days). The date of death is before that'), inWait.stop.join('; '));
  assert.deepStrictEqual(main({ joinedAt: joined, dod: '2027-01-02' }).stop, [], 'day 30: supported');
  const before = main({ joinedAt: SA('2026-11-01T10:00'), dod: '2026-12-20' });
  assert.deepStrictEqual(before.stop, []);
  assert.ok(before.ok.includes(`Main member joined before the waiting period started (${START}): no waiting period`));
  assert.deepStrictEqual(main({ joinedAt: joined, dod: '2026-12-20', society: {} }).stop, [], 'no start date: nothing changes');
  assert.deepStrictEqual(main({ dod: '2026-12-20' }).stop, [], 'no joining date: nothing changes');
  // Came back after leaving on or after the start date: 30 days from coming back. Came back before it: no wait.
  const back = { joinedAt: SA('2025-05-01T10:00'), rejoinedAt: SA('2026-12-05T10:00') };
  assert.strictEqual(waiting.mainEntry(back).rejoined, true);
  assert.ok(main({ ...back, dod: '2026-12-20' }).stop.includes('Waiting period: the main member came back on 2026-12-05, supported from 2027-01-04 (30 days). The date of death is before that'));
  assert.deepStrictEqual(main({ joinedAt: SA('2025-05-01T10:00'), rejoinedAt: SA('2026-11-15T10:00'), dod: '2026-12-20' }).stop, []);
  // An open request for a new main member is blocked like a new one; one approved before never is.
  assert.deepStrictEqual(main({ joinedAt: joined, dod: '2026-12-20', society: reviewSociety(society, { approvedAt: SA('2026-12-21T10:00') }) }).stop, []);
});

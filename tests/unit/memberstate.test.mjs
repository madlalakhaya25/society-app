// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.124.0: how a member stands, in a word, on Find and on the member page (web/admin/memberstate.js): every state, and never better
// than the record. Contributions are in owes.test.mjs. Every name, number and date is invented.
import test from 'node:test';
import assert from 'node:assert';
import { wordOf, groupOf, PARTS, people, dueLine, initials, supportRow, feeRow, memberRow, gapBack, supported, shortDate, cellWords } from '../../web/admin/memberstate.js';
import { partOf } from '../../supabase/functions/api/lib/adminroster.js';
import { holdState } from '../../web/member/holdtext.js';

const NOW = Date.parse('2026-12-31T10:00:00+02:00'), DAY = 864e5, day = (n) => new Date(NOW + n * DAY).toISOString();
const E = { bp: 'BP-0901', n: 'Invented', s: 'Person', st: 'active', fee: 'paid', fam: 6, hold: false, fd: 0 };
const word = (o, not) => (wordOf({ ...E, ...o }, NOW, not) || {}).word || '';

test('in a list: a word only when something is wrong, the most important one', () => {
  assert.strictEqual(word({}), '');
  assert.strictEqual(word({ hold: true }), 'On Hold');
  assert.strictEqual(word({ fee: 'unpaid', fd: NOW + DAY }), 'Fee Not Paid');
  assert.strictEqual(word({ fee: 'unpaid', fd: NOW - DAY }), 'Paused');
  assert.strictEqual(word({ fee: 'unpaid', fd: NOW - DAY, hold: true }), 'Paused', 'as the counts: a paused member is not under On Hold');
  assert.strictEqual(word({ st: 'waiting', fee: 'unpaid', fam: 0 }), 'Waiting List');
  assert.strictEqual(word({ st: 'left', hold: true, fam: 0 }), 'Left');
  assert.strictEqual(word({ dm: 1, hold: true }), 'Main Member Passed Away');
  assert.strictEqual(word({ fam: 0 }), 'No Family List');
  assert.deepStrictEqual([0, 1, 6].map(people), ['0 people', '1 person', '6 people']);
});

test('a chosen list does not say its own word on every row, but anything else that is wrong is still said', () => {
  assert.strictEqual(word({ fee: 'unpaid', fd: NOW + DAY }, 'fee'), '');
  assert.strictEqual(word({ fee: 'unpaid', fd: NOW - DAY }, 'fee'), 'Paused');
  assert.strictEqual(word({ fee: 'unpaid', fd: NOW + DAY, fam: 0 }, 'fee'), 'No Family List');
  assert.strictEqual(word({ fee: 'unpaid', fd: NOW - DAY }, 'paused'), '', 'paused says the fee already');
  assert.strictEqual(word({ hold: true, fam: 0 }, 'hold'), 'No Family List');
  assert.strictEqual(word({ hold: true }, 'nofam'), 'On Hold');
});

test('the part of a search is the same here and on the server, for every mix', () => {
  let n = 0;
  for (const st of ['active', 'waiting', 'left']) for (const fee of ['paid', 'unpaid']) for (const fd of [0, NOW - DAY, NOW + DAY]) for (const fam of [0, 3]) for (const hold of [false, true]) for (const dm of [undefined, 1]) {
    const e = { ...E, st, fee, fd, fam, hold, dm };
    assert.strictEqual(PARTS[partOf(e)][0], groupOf(e, NOW), JSON.stringify(e)); n += 1;
  }
  assert.strictEqual(n, 144);
  assert.deepStrictEqual(PARTS.map((p) => p[1]), ['Needs Something', 'All in Order', 'Left']);
});

test('short words: the due day, the initials and the cellphone', () => {
  assert.strictEqual(dueLine({ fd: Date.parse('2027-01-04T23:59:00+02:00') }, NOW), 'Due 4 Jan');
  assert.strictEqual(dueLine({ fd: Date.parse('2026-12-28T23:59:00+02:00') }, NOW), 'Was due 28 Dec');
  assert.strictEqual(dueLine({}, NOW), '');
  assert.strictEqual(shortDate(Date.parse('2025-03-02T12:00:00+02:00'), NOW), '2 Mar 2025', 'long ago says the year');
  assert.deepStrictEqual([initials('zanele', 'made'), initials('Émile', ''), initials('', null)], ['ZM', 'É', '']);
  assert.deepStrictEqual([cellWords('0720000000'), cellWords('+27 72'), cellWords(null)], ['072 000 0000', '+27 72', '']);
});

const SOC = { regFee: 65, regFeeLive: true, waitFrom: '2026-10-01' };
const M = { bp: 'BP-0901', status: 'active', joinedAt: day(-90), regFee: { status: 'paid' }, family: [{ id: 'a', name: 'One', addedAt: day(-90) }, { id: 'b', name: 'Two', addedAt: day(-90) }] };
const sup = (o, x = {}) => supportRow({ ...M, ...o }, SOC, { now: NOW, ...x });

test('Family Support says On only when nothing on the record stops it', () => {
  const on = sup({}); assert.deepStrictEqual([on.value, on.tone, on.small], ['On', 'ok', 'The main member and 2 people.']);
  const states = {
    Stopped: { status: 'left' }, 'On Hold': { onHold: { since: day(-2), callId: 'L-0907' } }, Paused: { regFee: { status: 'unpaid', due: day(-1) } },
    'Main Member Only': { family: [] }, 'For the Family': { mainDeceasedAt: '2026-12-20' }, 'No One Left': { mainDeceasedAt: '2026-12-20', family: [] },
    'Not Back Yet': { holds: [{ since: day(-5), until: day(-1), callId: 'L-0907' }] }, 'On for 3 of 4': { family: [...M.family, { id: 'c', name: 'New', addedAt: day(-3) }] },
  };
  for (const [value, o] of Object.entries(states)) { const r = sup(o); assert.strictEqual(r.value, value); assert.notStrictEqual(r.tone, 'ok', value); assert.ok(r.small, value + ' says why'); }
  for (const o of [{ status: 'waiting' }, { regFee: { status: 'unpaid', due: day(2) } }, { joinedAt: day(-3), family: [{ id: 'a', name: 'One', addedAt: day(-3) }] }]) assert.strictEqual(sup(o).value, 'Not On Yet');
  assert.strictEqual(sup({}, { owedLate: true }).value, 'At Risk', 'late, and the hold check has not run yet');
  assert.match(sup({ regFee: { status: 'unpaid', due: day(-1) } }, { pays: [{ status: 'to-check', items: ['REG'] }] }).small, /they sent is checked/);
  assert.match(sup({ onHold: { callId: 'L-0907' } }).value, /^On Hold$/, 'a hold without its date is a hold');
});

test('support: whoever has a request, or a date the page does not know, is not counted as sure', () => {
  const s = supported({ ...M, family: [...M.family, { id: 'c', name: 'New', addedAt: day(-3) }, { id: 'd', name: 'Asked', addedAt: day(-90), requestNo: 'C-0901' }] }, SOC, NOW);
  assert.deepStrictEqual([s.on, s.wait, s.sure], [4, 1, false]);
  assert.strictEqual(sup({ family: [{ id: 'c', name: 'New', addedAt: day(-3) }, { id: 'd', name: 'Asked', addedAt: day(-90), requestNo: 'C-0901' }] }).value, 'Not for Everyone');
});

test('the 72 hours after a hold end on the same day here as on the member\'s own page; a hold the app took back does not count', () => {
  const ms = (v) => (v ? Date.parse(v) : 0);
  for (const ago of [0.1, 0.9, 1.5, 2, 2.9, 3, 3.4, 3.9, 4.2, 6]) {
    const m = { ...M, holds: [{ since: day(-9), until: day(-ago), callId: 'L-0907' }, { since: day(-1), until: day(-0.05), void: true }] }, own = holdState(m, [], ms, NOW);
    assert.strictEqual(gapBack(m, NOW), own && own.kind === 'gap' ? own.from : '', `${ago} days`);
  }
  assert.strictEqual(gapBack({ ...M, onHold: { since: day(-1) }, holds: [{ since: day(-9), until: day(-2) }] }, NOW), '', 'on hold again: that is said');
});

test('Joining Fee is Paid only when it is confirmed; sent is not paid, and late says the membership is paused', () => {
  const fee = (o, pays = [], m = {}) => feeRow({ ...M, ...m, regFee: o }, SOC, { now: NOW, pays }), sent = [{ status: 'to-check', items: ['REG'] }];
  assert.deepStrictEqual([fee({ status: 'paid' }).value, fee({ status: 'paid' }).tone], ['Paid', 'ok']);
  for (const r of [fee({ status: 'unpaid', due: day(4) }, sent), fee({ status: 'unpaid', due: day(-1) }, sent)]) { assert.strictEqual(r.value, 'Waiting for a Check'); assert.notStrictEqual(r.tone, 'ok'); }
  assert.deepStrictEqual([fee({ status: 'unpaid', due: day(4) }).value, fee({ status: 'unpaid', due: day(4) }).small], ['Not Paid', 'Due 4 Jan.']);
  assert.match(fee({ status: 'unpaid', due: day(-3) }).small, /^Was due 28 Dec\. The membership is paused/);
  assert.strictEqual(fee(undefined).value, 'Not Paid', 'nothing on record is not paid');
  assert.strictEqual(fee({ status: 'unpaid', due: day(-3) }, [{ status: 'rejected', items: ['REG'] }]).value, 'Not Paid');
});

test('Membership is a row only for someone who is not on the main list', () => {
  assert.strictEqual(memberRow(M, NOW), null);
  assert.deepStrictEqual([memberRow({ ...M, status: 'left', leftAt: day(-19), leftReason: 'Moved away' }, NOW)].map((r) => [r.value, r.small, r.tone])[0], ['Left', 'On 12 Dec: Moved away', 'bad']);
  assert.strictEqual(memberRow({ ...M, status: 'waiting' }, NOW).value, 'Waiting List');
});

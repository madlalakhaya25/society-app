// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.124.0: how a member stands, in a word, on Find and on the member page (web/admin/memberstate.js): every state, and never better
// than the record. Contributions are in owes.test.mjs. Every name, number and date is invented.
import test from 'node:test';
import assert from 'node:assert';
import { wordOf, groupOf, PARTS, people, dueLine, initials, supportRow, contribRow, feeRow, memberRow, gapBack, supported, shortDate, cellWords } from '../../web/admin/memberstate.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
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
const PAID = { owed: [], waiting: [], credit: 0, regFee: 65, holdNext: '' }; // the server's answer: nothing owed
const sup = (o, x = {}) => supportRow({ ...M, ...o }, SOC, { now: NOW, sees: true, info: PAID, ...x });

test('Family Support says On only when nothing on the record stops it', () => {
  const on = sup({}); assert.deepStrictEqual([on.value, on.tone, on.small], ['On', 'ok', 'The main member and 2 people.']);
  const states = {
    Stopped: { status: 'left' }, 'On Hold': { onHold: { since: day(-2), callId: 'L-0907' } }, Paused: { regFee: { status: 'unpaid', due: day(-1) } },
    'Main Member Only': { family: [] }, 'For the Family': { mainDeceasedAt: '2026-12-20' }, 'No One Left': { mainDeceasedAt: '2026-12-20', family: [] },
    'Not Back Yet': { holds: [{ since: day(-5), until: day(-1), callId: 'L-0907' }] }, 'On for 3 of 4': { family: [...M.family, { id: 'c', name: 'New', addedAt: day(-3) }] },
  };
  for (const [value, o] of Object.entries(states)) { const r = sup(o); assert.strictEqual(r.value, value); assert.notStrictEqual(r.tone, 'ok', value); assert.ok(r.small, value + ' says why'); }
  for (const o of [{ status: 'waiting' }, { regFee: { status: 'unpaid', due: day(2) } }, { joinedAt: day(-3), family: [{ id: 'a', name: 'One', addedAt: day(-3) }] }]) assert.strictEqual(sup(o).value, 'Not On Yet');
  assert.strictEqual(sup({}, { info: { ...PAID, owed: [{ no: 'L-0907', amount: 75, due: day(-1) }] } }).value, 'At Risk', 'late, and the hold check has not run yet');
  const paused = { regFee: { status: 'unpaid', due: day(-1) } }, pays = [{ status: 'to-check', items: ['REG'] }];
  assert.match(sup(paused, { pays }).small, /they sent is checked/);
  assert.match(sup(paused, { pays, info: { ...PAID, owed: [{ no: 'REG', amount: 20, part: 45, sent: 45 }] } }).small, /^Until the joining fee is paid and/, 'only part was sent');
  assert.match(sup({ onHold: { callId: 'L-0907' } }).value, /^On Hold$/, 'a hold without its date is a hold');
});

test('2.124.0: while what they owe is not known, support never says it is on; what is on the record is said at once', () => {
  const claims = { On: {}, 'Main Member Only': { family: [] }, 'For the Family': { mainDeceasedAt: '2026-12-20' }, 'On for 3 of 4': { family: [...M.family, { id: 'c', name: 'New', addedAt: day(-3) }] } };
  for (const [value, o] of Object.entries(claims)) {
    assert.strictEqual(sup(o).value, value);
    for (const [x, word] of [[{ info: undefined }, 'Checking…'], [{ info: null }, 'Not Known'], [{ sees: false }, 'No Hold'], [{ sees: false, info: undefined }, 'No Hold']]) {
      const r = sup(o, x); assert.deepStrictEqual([r.value, r.tone], [word, 'mut'], `${value}: ${word}`); assert.doesNotMatch(r.value + r.small, /\bon\b(?! the list| the family)/i, r.small);
    }
  }
  assert.strictEqual(supportRow(M, SOC, { now: NOW }).value, 'No Hold', 'never On when the caller did not say what it knows');
  assert.match(sup({}, { sees: false }).small, /Only a full admin sees whether a contribution is late/);
  assert.match(sup(claims['On for 3 of 4'], { info: undefined }).small, /^The waiting period of one person ends /, 'the wait is known');
  assert.match(sup(claims['For the Family'], { info: null }).small, /^The main member passed away\. What they owe could not load\.$/);
  const facts = { Stopped: { status: 'left' }, 'On Hold': { onHold: { since: day(-2), callId: 'L-0907' } }, Paused: { regFee: { status: 'unpaid', due: day(-1) } }, 'Not Back Yet': { holds: [{ since: day(-5), until: day(-1), callId: 'L-0907' }] },
    'Not On Yet': { joinedAt: day(-3), family: [{ id: 'a', name: 'One', addedAt: day(-3) }] } };
  for (const [value, o] of Object.entries(facts)) for (const x of [{ info: undefined }, { info: null }, { sees: false }]) assert.strictEqual(sup(o, x).value, value);
});

test('2.124.0: money sent after the due time and not checked: the server says the next hold check still puts them on hold, and the card agrees', () => {
  const now = NOW, call = { id: 'L-0907', open: true, amount: 75, openedAt: day(-6), due: day(-1) }, m = { ...M, calls: {} }, soc = { ...SOC, levy: 75 };
  const sent = (at, o = {}) => ({ no: 'P-0907', bp: M.bp, status: 'to-check', amount: 75, items: ['L-0907'], receivedAt: new Date(at), plan: { paid: ['L-0907'], took: { 'L-0907': 75 }, credit: 0 }, ...o });
  const answer = (mm, pend) => ({ owed: rules.owedItems(soc, mm, [call], pend), waiting: pend.map((p) => ({ no: p.no, amount: p.amount, items: p.items })), credit: 0, regFee: 65, holdNext: rules.holdNext(mm, [call], now, { society: soc, waiting: pend }) });
  const card = (mm, pend) => { const info = answer(mm, pend); return [contribRow(mm, info, now), supportRow(mm, soc, { now, sees: true, info })]; };
  // Sent in time: they stay supported. Sent after it, or as credit that is not confirmed: the next check puts them on hold.
  const [c1, s1] = card(m, [sent(NOW - 2 * DAY)]); assert.deepStrictEqual([c1.value, c1.late, s1.value], ['Waiting for a Check', false, 'On']);
  for (const o of [{}, { items: ['ADV1'], plan: { paid: [], took: {}, credit: 75 } }]) {
    const p = sent(NOW - DAY / 2, o), [c, s] = card(m, [p]);
    assert.deepStrictEqual([c.value, c.late, s.value, s.tone], ['Waiting for a Check', true, 'At Risk', 'owe']);
    assert.strictEqual(c.small, 'R75 sent and not confirmed yet. L-0907 was not paid in time.');
    assert.deepStrictEqual(rules.holdsDue([m], [call], now, soc, [p]), { [M.bp]: 'L-0907' }, 'as the hold check itself');
  }
  // Extra time counts, a hold there is already is said as it is, and a contribution kept owing after it closed follows its own rule.
  assert.strictEqual(card({ ...m, extra: { 'L-0907': { until: day(1) } } }, [sent(NOW - DAY / 2)])[1].value, 'On');
  const held = { ...m, onHold: { since: day(-1), callId: 'L-0907' } }; assert.strictEqual(answer(held, [sent(NOW)]).holdNext, ''); assert.strictEqual(card(held, [sent(NOW)])[1].value, 'On Hold');
  const kept = { ...m, calls: { 'L-0907': 'paid' }, arrears: { 'L-0901': { amount: 75, extraUntil: day(-1) } } }, late = (at) => sent(at, { items: ['L-0901'], plan: { paid: ['L-0901'], took: { 'L-0901': 75 }, credit: 0 } });
  assert.deepStrictEqual([answer(kept, [late(NOW - DAY / 2)]).holdNext, answer(kept, [late(NOW - 2 * DAY)]).holdNext], ['L-0901', '']);
  assert.deepStrictEqual([rules.holdNext(null, [call], now), rules.holdNext({ ...m, regFee: { status: 'unpaid' } }, [call], now, { society: soc })], ['', ''], 'no fee paid: no contribution owed yet');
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

test('2.124.0: a joining fee paid in part says what is still to pay', () => {
  const at = (o, due = 4, pays = []) => feeRow({ ...M, regFee: { status: 'unpaid', due: day(due) } }, SOC, { now: NOW, pays, info: { ...PAID, owed: o ? [{ no: 'REG', full: 65, part: 0, ...o }] : [] } }), sent = [{ status: 'to-check', items: ['REG'] }];
  const part = at({ amount: 20, part: 45, sent: 45 }, 4, sent);
  assert.deepStrictEqual([part.value, part.small, part.tone], ['Owes R20', 'R45 sent, waiting for a check. Due 4 Jan.', 'owe']);
  assert.strictEqual(at({ amount: 20, part: 45 }).small, 'R45 already paid. Due 4 Jan.', 'confirmed, and not all of it');
  assert.strictEqual(at({ amount: 10, part: 55, sent: 30 }).small, 'R25 already paid. R30 sent, waiting for a check. Due 4 Jan.');
  const over = at({ amount: 20, part: 45, sent: 45 }, -3, sent); assert.strictEqual(over.tone, 'bad'); assert.match(over.small, /Was due 28 Dec\. The membership is paused until it is all paid and confirmed\.$/);
  assert.strictEqual(at({ amount: 65 }).value, 'Not Paid');
  assert.deepStrictEqual([at({ amount: 65 }, 4, sent).value, at({ amount: 65 }, 4, sent).small], ['Owes R65', 'A payment waits for a check. Due 4 Jan.'], 'a payment that pays nothing of it');
  for (const p of [sent, []]) assert.strictEqual(at(null, 4, p).value, 'Waiting for a Check', 'all of it is sent');
  assert.doesNotMatch(feeRow({ ...M, regFee: { status: 'unpaid', due: day(4) } }, SOC, { now: NOW, pays: sent }).small, /sent it/, 'until the server has answered nobody knows that it is all of it');
});

test('Membership is a row only for someone who is not on the main list', () => {
  assert.strictEqual(memberRow(M, NOW), null);
  assert.deepStrictEqual([memberRow({ ...M, status: 'left', leftAt: day(-19), leftReason: 'Moved away' }, NOW)].map((r) => [r.value, r.small, r.tone])[0], ['Left', 'On 12 Dec: Moved away', 'bad']);
  assert.strictEqual(memberRow({ ...M, status: 'waiting' }, NOW).value, 'Waiting List');
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The member list stays on the server: searches, lists, counts and who owes a contribution are worked out there. Made-up members only.
import test from 'node:test';
import assert from 'node:assert';
import { find, quick, lists, brief, summary, calls } from '../../supabase/functions/api/lib/adminroster.js';

const NOW = Date.parse('2026-12-04T10:00:00Z');
const e = (bp, n, s, more = {}) => ({ bp, g: 'A', n, s, c: '0820000' + bp.slice(-3), st: 'active', fee: 'paid', fam: 2, nok: true, hold: false, pc: [], cr: 0, fa: true, j: Date.parse('2026-01-01'), fd: 0, ...more });
const LIST = [
  e('BP-0001', 'Thandi', 'Testone', { pc: ['L-0001'] }),
  e('BP-0002', 'Sipho', 'Madeup', { fee: 'unpaid', fd: Date.parse('2026-11-01'), fa: false }), // paused: fee overdue
  e('BP-0003', 'Lerato', 'Example', { fam: 0, g: 'B' }),
  e('BP-0004', 'Ayanda', 'Sample', { hold: true }),
  e('BP-0005', 'Zola', 'Waiting', { st: 'waiting' }),
  e('BP-0006', 'Old', 'Gone', { st: 'left' }),
  e('BP-0007', 'Late', 'Joiner', { j: Date.parse('2026-12-01') }),
];

test('find: words within a filter, at most 60, and no private fields', () => {
  assert.deepStrictEqual(find(LIST, { q: 'm' }, NOW), { total: 0, list: [] }, 'one letter and no filter finds nothing');
  const r = find(LIST, { q: 'madeup' }, NOW);
  assert.deepStrictEqual(r.list.map((x) => x.bp), ['BP-0002']);
  assert.ok(!('pc' in r.list[0]) && !('cr' in r.list[0]) && !('j' in r.list[0]), 'paid contributions, credit and join date stay on the server');
  assert.deepStrictEqual(find(LIST, { q: '0820000003' }, NOW).list.map((x) => x.bp), ['BP-0003'], 'cellphone digits');
  assert.deepStrictEqual(find(LIST, { filter: 'paused' }, NOW).list.map((x) => x.bp), ['BP-0002']);
  assert.deepStrictEqual(find(LIST, { filter: 'hold' }, NOW).list.map((x) => x.bp), ['BP-0004']);
  assert.deepStrictEqual(find(LIST, { filter: 'gB' }, NOW).list.map((x) => x.bp), ['BP-0003']);
  assert.strictEqual(find(LIST, { all: true }, NOW).total, LIST.length, 'Excel download of everyone');
  assert.throws(() => find(LIST, { filter: 'nope' }, NOW), /Unknown filter/);
  const many = Array.from({ length: 70 }, (_, i) => e(`BP-${String(i + 100).padStart(4, '0')}`, 'Same', 'Name'));
  const m = find(many, { q: 'same' }, NOW);
  assert.strictEqual(m.total, 70); assert.strictEqual(m.list.length, 60);
  assert.strictEqual(find(many, { q: 'same', all: true }, NOW).list.length, 70);
});

// 2.127.0: a person is looked up by first name and surname; the names in between, the order and an initial do not matter.
test('find: first name and surname find someone with a middle name, either way round or with an initial', () => {
  const list = [...LIST, e('BP-0008', 'Thandi Precious', 'Mokoena'), e('BP-0009', 'Thabo', 'Mokoena', { st: 'left' }), e('BP-0010', 'Thandi', 'Mokoenyane', { fam: 0 })];
  const bps = (q, more) => find(list, { q, ...more }, NOW).list.map((x) => x.bp);
  for (const q of ['Thandi Precious Mokoena', 'Mokoena Thandi', 'mokoena, thandi', 'Precious Mokoena']) assert.deepStrictEqual(bps(q), ['BP-0008'], q);
  assert.deepStrictEqual(bps('Thandi Mokoen'), ['BP-0010', 'BP-0008'], 'the start of a name is enough; who needs something still comes first');
  assert.deepStrictEqual(bps('T Mokoena'), ['BP-0008', 'BP-0009'], 'an initial fits both, and who left still comes last');
  assert.deepStrictEqual(find(list, { q: 'T Mokoena' }, NOW).parts, [0, 1, 1]);
  assert.deepStrictEqual(bps('Thandi Mokoena', { filter: 'nofam' }), [], 'the filter still holds');
  assert.deepStrictEqual(bps('X Mokoena'), [], 'every word must fit');
  assert.deepStrictEqual(bps('T M'), [], 'two initials are too little');
  assert.deepStrictEqual(bps('precious mok'), ['BP-0008'], 'as it always was: letters as they stand');
  assert.deepStrictEqual(bps('0820000008'), ['BP-0008']); assert.deepStrictEqual(bps('bp-0008'), ['BP-0008']);
  for (const q of ['Thandi Mokoena', 'Mokoena Thandi']) assert.deepStrictEqual(quick(list, { q }).list.map((x) => x.bp), ['BP-0008'], `quick: ${q}`);
});

test('quick search: active members only, by number, name either way round, at most 8', () => {
  assert.deepStrictEqual(quick(LIST, { q: '3' }).list, [], 'one character is not enough');
  assert.deepStrictEqual(quick(LIST, { q: '04' }).list.map((x) => x.bp), ['BP-0004']);
  assert.deepStrictEqual(quick(LIST, { q: 'example lerato' }).list.map((x) => x.bp), ['BP-0003']);
  assert.deepStrictEqual(quick(LIST, { q: 'waiting' }).list, [], 'waiting list is not offered');
});

test('lists, brief and Home numbers', () => {
  assert.deepStrictEqual(lists(LIST, { kind: 'reg' }, NOW).list.map((x) => x.bp), ['BP-0002']);
  assert.deepStrictEqual(lists(LIST, { kind: 'nofam' }, NOW).list.map((x) => x.bp), ['BP-0003']);
  assert.strictEqual(lists(LIST, { kind: 'reg' }, NOW).active, 5);
  assert.deepStrictEqual(brief(LIST, { bps: ['BP-0005', 'BP-0099'] }).list.map((x) => x.bp), ['BP-0005']);
  assert.deepStrictEqual(summary(LIST, { maxMembers: 10 }, NOW), { max: 10, all: 5, paused: 1, active: 4, waiting: 1, fully: 4, fee: 4, nofam: 1, hold: 1 });
});

test('calls: who owes, who paid, money collected, and who was kept owing', () => {
  const soc = { regFee: 65 };
  const open = { id: 'L-0002', open: true, openedAt: new Date('2026-11-20'), due: new Date('2026-11-30') };
  const older = { id: 'L-0001', open: true, openedAt: new Date('2026-10-01'), due: new Date('2026-10-15') };
  const closed = { id: 'L-0000', open: false, openedAt: new Date('2026-09-01'), due: new Date('2026-09-15'), keptOwing: ['BP-0003', 'BP-0001', 'BP-0006'] };
  const r = calls(LIST, [open, older, closed], soc, { owing: true }).calls;
  // Liable: active, fee paid, joined before due: 0001, 0003, 0004 (0002 has not paid the fee; 0007 joined after it was due).
  assert.deepStrictEqual([r['L-0002'].liable, r['L-0002'].done, r['L-0002'].oweN], [3, 0, 3]);
  assert.deepStrictEqual([r['L-0001'].liable, r['L-0001'].done, r['L-0001'].collected], [3, 1, 1]);
  assert.deepStrictEqual(r['L-0002'].owe.find((x) => x.bp === 'BP-0003').owes, ['L-0001', 'L-0002'], 'oldest first');
  assert.deepStrictEqual(r['L-0002'].owe.find((x) => x.bp === 'BP-0001').owes, ['L-0002'], 'L-0001 is paid');
  assert.deepStrictEqual(r['L-0000'].kept.map((x) => x.bp), ['BP-0003', 'BP-0001'], 'left members are not followed up');
  assert.strictEqual(calls(LIST, [open], soc, {}).calls['L-0002'].owe, undefined, 'counts only unless the names are asked for');
});

test('quick search finds a bank reference with an initial and the surname, either way round', () => {
  assert.deepStrictEqual(quick(LIST, { q: 'L Example' }).list.map((x) => x.bp), ['BP-0003']);
  assert.deepStrictEqual(quick(LIST, { q: 'Sample A.' }).list.map((x) => x.bp), ['BP-0004']);
  assert.deepStrictEqual(quick(LIST, { q: 'X Example' }).list, [], 'the initial must fit too');
  assert.deepStrictEqual(quick(LIST, { q: 'Z W' }).list, [], 'two initials are too little, and waiting members are left out');
});

test('2.124.0: a search has those who need something first, then all in order, then left, before it is cut at 60', () => {
  const one = (i, o) => ({ bp: 'BP-' + String(1000 + i), n: 'Same', s: 'Name', c: '', st: 'active', fee: 'paid', fam: 2, fd: 0, hold: false, pc: [], g: 'A', ...o });
  const many = [...Array(70)].map((_, i) => one(i, {})).concat([one(80, { st: 'left' }), one(81, { hold: true }), one(82, { fee: 'unpaid' }), one(83, { fam: 0 }), one(84, { st: 'waiting', fee: 'unpaid', fam: 0 }), one(85, { dm: 1 })]);
  const r = find(many, { q: 'same' }, NOW);
  assert.strictEqual(r.total, 76); assert.strictEqual(r.list.length, 60);
  assert.deepStrictEqual(r.list.slice(0, 6).map((e) => e.bp), ['BP-1081', 'BP-1082', 'BP-1083', 'BP-1084', 'BP-1085', 'BP-1000'], 'nobody who needs something is cut off');
  assert.deepStrictEqual(r.parts, [5, 70, 1], 'how many there are, also of those not sent');
  const all = find(many, { q: 'same', all: true }, NOW);
  assert.strictEqual(all.list.length, 76); assert.deepStrictEqual(all.list.map((e) => e.bp), many.map((e) => e.bp), 'Excel stays by BP number');
  assert.deepStrictEqual(Object.keys(r.list[0]).sort(), Object.keys(all.list[0]).sort(), 'nothing more about a member is sent');
});

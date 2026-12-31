// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.125.0, Report a Death > Your Requests: the order of the lines, their signs, and which one asks something of the member. Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { requestRows } from '../../web/member/reqlist.js';

const NOW = Date.parse('2026-12-31T08:00Z'), msOf = (v) => (v ? Date.parse(v) : 0), ago = (n) => new Date(NOW - n * 864e5).toISOString();
const rows = (list) => requestRows(list, NOW, msOf), one = (r) => rows([{ no: 'C-9001', person: 'A', received: ago(5), ...r }])[0];

test('nothing to show for no requests; every request has one line, each with a sign', () => {
  assert.deepStrictEqual(rows([]), []); assert.deepStrictEqual(rows(null), []);
  const list = [{ status: 'pending' }, { status: 'pending', why: 'name-hold' }, { status: 'approved' }, { status: 'approved', due: ago(-3) }, { status: 'approved', opens: ago(-3) }, { status: 'approved', sent: 50 }, { status: 'paid', paid: ago(1) }, { status: 'disputed' }, { status: 'disputed', again: true },
    { status: 'rejected' }, { status: 'rejected', why: 'name' }, { status: 'rejected', why: 'hold', hold: { since: ago(20), until: '' } }].map((r, i) => ({ no: `C-90${10 + i}`, person: `P${i}`, received: ago(3), ...r }));
  const out = rows(list); assert.strictEqual(out.length, list.length);
  for (const r of list) assert.strictEqual(out.filter((x) => x.r === r).length, 1);
  for (const x of out) { assert.ok(['clock', 'users', 'check', 'warn', 'minus'].includes(x.icon), x.state); assert.ok(['info', 'ok', 'gold', 'mut'].includes(x.tone), x.state); }
  assert.ok(out.filter((x) => x.tone === 'ok').every((x) => x.r.status === 'paid'), 'the tick only when the family was paid');
  assert.ok(out.filter((x) => x.act).every((x) => x.icon === 'warn' && x.tone === 'gold') && out.filter((x) => !x.act).every((x) => x.icon !== 'warn' && x.tone !== 'gold'), 'the gold triangle is only for one that asks something');
});

test('the one that needs the member stands first; the others keep the order of the server', () => {
  const list = [{ no: 'C-1', status: 'paid', person: 'A' }, { no: 'C-2', status: 'approved', person: 'B' }, { no: 'C-3', status: 'pending', why: 'name-hold', person: 'C' }, { no: 'C-4', status: 'rejected', person: 'D' }];
  assert.deepStrictEqual(rows(list).map((x) => [x.r.no, x.act]), [['C-3', true], ['C-1', false], ['C-2', false], ['C-4', false]]);
  assert.deepStrictEqual(list.map((r) => r.no), ['C-1', 'C-2', 'C-3', 'C-4'], 'the list itself is not changed');
});

test('names that differed ask something for 30 days, until that person is reported again', () => {
  const r = { no: 'C-9002', status: 'rejected', why: 'name', person: 'Zodwa' };
  assert.strictEqual(one(r).act, true); assert.strictEqual(one({ ...r, received: ago(31) }).act, false); assert.strictEqual(one({ ...r, received: '' }).act, false);
  const again = (status) => rows([{ no: 'C-9003', status, person: 'Zodwa', received: ago(1) }, { ...r, received: ago(5) }]).find((x) => x.r.no === 'C-9002');
  assert.strictEqual(again('pending').act, false); assert.strictEqual(again('approved').act, false); assert.strictEqual(again('rejected').act, true);
  assert.strictEqual(rows([{ no: 'C-9003', status: 'pending', person: 'Thabo', received: ago(1) }, { ...r, received: ago(5) }])[0].r.no, 'C-9002', 'somebody else was reported: it still asks');
  for (const x of [{ status: 'rejected' }, { status: 'rejected', why: 'hold', hold: { since: ago(20), until: '' } }, { status: 'disputed' }]) assert.strictEqual(one(x).act, false, JSON.stringify(x));
});

test('two requests for the same name each say their number', () => {
  const out = rows([{ no: 'C-1', status: 'rejected', person: 'A' }, { no: 'C-2', status: 'pending', person: 'A' }, { no: 'C-3', status: 'paid', person: 'B' }, { no: 'C-4', status: 'rejected', person: '' }]);
  assert.deepStrictEqual(out.map((x) => [x.r.no, x.twin]), [['C-1', true], ['C-2', true], ['C-3', false], ['C-4', false]]);
});

test('the page: names and words are escaped, and the words "See what to do." come with the sign', () => {
  const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8'), s = app.slice(app.indexOf('function requestRow(')), row = s.slice(0, s.indexOf('\n}\n'));
  for (const x of ['esc(lateHead(r))', 'esc(say())', 'data-rq="${esc(r.no)}"', "act ? `. ${esc(t('See what to do.'))}` : ''"]) assert.ok(row.includes(x), x);
  assert.match(app, /\$\('rep-h'\)\.textContent = lateHead\(r\);/);
  // The member's own requests come from the one call Home uses; opening one asks the server for nothing more.
  const open = app.slice(app.indexOf('function repReq('), app.indexOf('/** The WhatsApp button of an open request')); assert.doesNotMatch(open, /call\(|myRequests\(/);
});

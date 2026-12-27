// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-12a), Bank and app: "Do next" (web/admin/banknext.js), one list of everything to fix, the largest effect on the two sides
// first, and the words of an opened row. All of it is invented.
import test from 'node:test';
import assert from 'node:assert';
import { balanced, effectAsk, effectFoot, effectHtml, headHtml, nextCard, nextList, nextRowHtml, spanWords } from '../../web/admin/banknext.js';

const line = (n, bp, amount, d, more = {}) => ({ keys: [`L${String(n).padStart(16, '0')}`], refs: [], d, desc: 'INVENTED', bank: amount, app: 0, amount, bp, line: { in: amount / 100, bal: 1 }, ...more });
const paid = (no, bp, amount, d, more = {}) => ({ keys: [], refs: [no], d, desc: '', bank: 0, app: amount, amount, bp, ...more });
const group = (id, rows, fix = true) => ({ id, title: id, fix, count: rows.length, rows });
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('the largest effect first, then the amount, then the oldest; what is explained is not in it', () => {
  const l = nextList([group('unrecorded', [line(1, 'BP-9001', 7500, '2026-01-06', { fit: { bps: ['BP-9001'], sure: 'sure', text: 'The reference and the amount agree.' } })]), group('unknown', [line(2, '', 30000, '2026-01-12'), line(3, '', 7500, '2026-01-02')]),
    group('outBank', [line(4, '', -15000, '2026-01-09')]), group('app', [line(5, 'BP-9005', 90000, '2026-01-01')], false)], []);
  assert.deepStrictEqual(l.map((x) => [x.title, x.word, x.code]), [['Find who paid R300', 'ask who paid', 'unknown:0'], ['Write down R150 money out', 'not in the app yet', 'outBank:0'], ['Find who paid R75', 'ask who paid', 'unknown:1'], ['Record R75', 'sure', 'unrecorded:0']]);
  assert.strictEqual(text(nextRowHtml(l[3], '')), 'Record R75 BP-9001 · 6 Jan · sure');
  assert.strictEqual(text(nextRowHtml(l[0], '')), 'Find who paid R300 12 Jan · ask who paid', 'no member is guessed');
});

test('a match is one row: with the two sides counted as one it moves nothing and comes last; one the groups still count apart moves both', () => {
  const a = line(1, 'BP-9001', 7500, '2026-01-06', { refs: ['P-9001'], app: 7500 }), t = { tier: 'likely', strong: true, keys: a.keys, payNos: ['P-9001'], bps: ['BP-9001'], bank: 7500 };
  const c = line(2, '', 22500, '2026-01-16'), p = paid('P-9002', 'BP-9002', 22500, '2026-01-11'), s = { tier: 'likely', strong: true, keys: c.keys, payNos: ['P-9002'], bank: 22500, claude: 'invented' };
  const l = nextList([group('likely', [a]), group('unknown', [c]), group('notSeen', [p, paid('P-9003', 'BP-9003', 10000, '2026-01-03')])], [{ t, i: 0 }, { t: s, i: 1 }]);
  assert.deepStrictEqual(l.map((x) => [x.title, x.bps, x.effect]), [['Match R225', ['BP-9002'], 45000], ['Look for R100 in the bank', ['BP-9003'], 10000], ['Match R75', ['BP-9001'], 0]], 'the line and the payment of a match are not two more rows');
});

test('the opened row: the line, who it most likely is, who else, and no box when nothing can be asked', () => {
  const x = line(1, 'BP-9001', 7500, '2026-01-06', { fit: { bps: ['BP-9001'], sure: 'sure', text: 'The reference and the amount agree.' }, also: [{ bp: 'BP-9003', no: 'P-9003', text: 'Only the amount agrees.' }] });
  const [it] = nextList([group('unrecorded', [x])], []), html = nextCard(it, { eff: true, btns: '<p>buttons</p>' });
  assert.strictEqual(text(html), 'R75 on 6 Jan Bank line 6 Jan · R75 in INVENTED Most likely BP-9001 The reference and the amount agree. Also possible BP-9003 Only the amount agrees. buttons');
  assert.ok(html.includes('data-nxeff')); assert.ok(!nextCard(it, {}).includes('data-nxeff'));
  assert.doesNotMatch(html, /beadsvg/, 'never beads on a money row');
});

test('"If you do this" is asked only for a row whose button does one thing', () => {
  const ask = (gid, x, me) => effectAsk({ gid, x }, me), x = line(1, 'BP-9001', 7500, '2026-01-06');
  assert.deepStrictEqual(ask('unrecorded', x), { kind: 'record', key: x.keys[0], bp: 'BP-9001' });
  assert.deepStrictEqual(ask('waiting', { ...x, refs: ['P-9001'] }), { kind: 'confirm', key: x.keys[0], nos: ['P-9001'] });
  assert.deepStrictEqual(effectAsk({ gid: 'likely', x, t: { keys: x.keys, payNos: ['P-9001'] } }), { kind: 'tie', keys: x.keys, nos: ['P-9001'] });
  assert.strictEqual(effectAsk({ gid: 'likely', x, t: { keys: x.keys, payNos: ['P-9001'], waiting: 'Asked' } }), null);
  const far = { ...x, refs: ['P-9001'], bankDay: '2026-01-06', paidOn: '2026-01-20' };
  assert.deepStrictEqual([ask('dateFar', far), ask('dateFar', far, { super: true })], [null, { kind: 'date', key: x.keys[0], nos: ['P-9001'] }]);
  for (const g of ['unknown', 'notSeen', 'undone', 'differs', 'outBank', 'outApp', 'joinFees', 'notSaved']) assert.strictEqual(ask(g, { ...x, refs: ['P-9001'] }, { super: true }), null, g);
});

test('what it says it does: the member, the two sides, and when it counts; nothing without an answer', () => {
  const sides = { before: { bankMore: 30000, appMore: 45000 }, after: { bankMore: 22500, appMore: 45000 } };
  assert.strictEqual(text(effectHtml({ member: { bp: 'BP-9001', before: { owes: 75, credit: 0 }, after: { owes: 0, credit: 0 } }, sides }, effectFoot({ gid: 'unrecorded' }))),
    'If you do this BP-9001 owes R0 (was R75) The bank has more: R225 (was R300) It counts once a different admin confirms it.');
  assert.strictEqual(text(effectHtml({ member: null, same: ['BP-9001'], sides: { before: sides.before, after: sides.before } })), 'If you do this Nothing changes for BP-9001 The two sides stay the same');
  assert.match(text(effectHtml({ member: { bp: 'BP-9001', before: { owes: 0, credit: 0 }, after: { owes: 0, credit: 75 } }, sides })), /BP-9001 owes R0 , as now BP-9001 has R75 paid ahead \(was R0\)/);
  assert.deepStrictEqual([effectHtml(null), effectHtml({}), effectFoot({ gid: 'waiting' })], ['', '', '']);
});

test('the head: both sides, the statement, and one calm or amber line', () => {
  assert.deepStrictEqual([[5000, 5000], [5001, 0], [0, 5001]].map(([bankMore, appMore]) => balanced({ bankMore, appMore })), [true, false, false], 'R50 a side, as the nightly check');
  assert.match(text(headHtml({ bankMore: 30000, appMore: 45000 }, '')), /^The bank has more R300 The app has more R450 Not balanced yet\. To close this month, R300 and R450 must each be R50 or less\.$/); // 2.107.0
  assert.match(headHtml({ bankMore: 0, appMore: 4999 }, '', 2), /msg ok[^>]*>Balanced\. Each side is R50 or less\. 2 still to tidy up\./);
  assert.deepStrictEqual([spanWords('2026-01-01', '2026-01-31'), spanWords('2025-12-20', '2026-01-19')], ['1 Jan to 31 Jan 2026', '20 Dec 2025 to 19 Jan 2026']);
});

test('the line "still to tidy up" and the heading Do next count the same rows', async () => {
  const { readFileSync } = await import('node:fs'), src = readFileSync(new URL('../../web/admin/bankgap.js', import.meta.url), 'utf8');
  assert.match(src, /headHtml\(sides, st, nextOf\(r\)\.length\)/); assert.match(src, /list = nextOf\(r\)/); assert.match(src, /`Do next \(\$\{r\.next\.length\}\)`/);
});

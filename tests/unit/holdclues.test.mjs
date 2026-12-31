// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-14): "Check first" on a member on hold (lib/holdclues.js, web/admin/holdclue.js, the words in flags.js): a bank line that names
// them and is not recorded, or a payment of theirs undone in the last 30 days that made them owe again. Everything here is invented.
import test from 'node:test';
import assert from 'node:assert';
import { yr } from './year.mjs';
import { readFileSync } from 'node:fs';
import { as, at, bank, call, CASH, eft, kase, member, pay, S, store } from './cases/build.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminHoldClues, cluesOf, UNDONE_DAYS } from '../../supabase/functions/api/lib/holdclues.js';
import { ROBOT_ACTIONS } from '../../supabase/functions/api/lib/robot.js';
import { clueHtml, clueSlot, remindLine } from '../../web/admin/flags.js';

const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const DAY = 864e5, HOLD = { onHold: { since: at('2026-11-20'), callId: 'L-9001' } };
const ago = (d) => new Date(Date.now() - d * DAY);
const world = () => {
  const { statement, lines } = bank([['2026-11-10', eft('BP-9001'), 75], ['2026-11-11', eft('BP-9002'), 75], ['2026-11-12', eft('BP-9003'), 75], ['2026-11-13', CASH, 75]]);
  return kase({ statement, lines, calls: [call(9001, '2026-11-09')], members: [member('BP-9001', HOLD), member('BP-9002'), member('BP-9003', { ...HOLD, calls: { 'L-9001': true } }), member('BP-9004', HOLD), member('BP-9005', HOLD), member('BP-9006', HOLD)],
    payments: [pay(9003, 'BP-9003', 75, '2026-11-12'),
      pay(9004, 'BP-9004', 75, '2026-10-01', { status: 'undone', undoneAt: ago(5), undoOwes: ['L-9001'] }), pay(9005, 'BP-9005', 75, '2026-10-01', { status: 'undone', undoneAt: ago(UNDONE_DAYS + 1), undoOwes: ['L-9001'] }),
      pay(9006, 'BP-9006', 75, '2026-10-01', { status: 'undone', undoneAt: ago(2), undoOwes: [] }), pay(9007, 'BP-9006', 75, '2026-10-01', { status: 'to-check' })] });
};

test('the bank line that names a member on hold, and an undone payment they owe again; nobody else', async () => {
  const docs = store(world()), { list } = await adminHoldClues(as('one'));
  assert.deepStrictEqual(list.map((c) => c.bp).sort(), ['BP-9001', 'BP-9004'], 'not a member who is not on hold, a recorded line, an old undo, or one that made them owe nothing');
  const of = Object.fromEntries(list.map((c) => [c.bp, c]));
  assert.deepStrictEqual(of['BP-9001'], { bp: 'BP-9001', lines: [{ d: '2026-11-10', amount: 7500 }], undone: [] });
  assert.deepStrictEqual([of['BP-9004'].lines, of['BP-9004'].undone.map((p) => [p.no, p.amount])], [[], [['P-9004', 75]]]);
  assert.doesNotMatch(JSON.stringify(list), /INVENTED|Made|test\.local/, 'numbers only: no name and no words of the bank');
  // The money was recorded and confirmed: the sign is gone. Nothing was written by the reads.
  const before = JSON.stringify(docs[`${S}/members/BP-9001`]);
  docs[`${S}/members/BP-9004`] = { ...docs[`${S}/members/BP-9004`], calls: { 'L-9001': true } };
  assert.deepStrictEqual((await adminHoldClues(as('one'))).list.map((c) => c.bp), ['BP-9001']); assert.strictEqual(JSON.stringify(docs[`${S}/members/BP-9001`]), before);
});

test('a contribution that was stopped is not owed; the joining fee is, until it is paid; a main member who died is left alone', () => {
  const p = (bp, more) => pay(9010, bp, 65, '2026-10-01', { status: 'undone', undoneAt: ago(1), undoOwes: ['REG'], ...more });
  const of = (m, x) => [...cluesOf({ members: [m], payments: [x] }, []).keys()];
  assert.deepStrictEqual(of(member('BP-9001', { ...HOLD, regFee: { status: 'due' } }), p('BP-9001')), ['BP-9001']); assert.deepStrictEqual(of(member('BP-9001', HOLD), p('BP-9001')), []);
  assert.deepStrictEqual(of(member('BP-9001', { ...HOLD, callStops: [{ callId: 'L-9001' }] }), p('BP-9001', { undoOwes: ['L-9001'] })), []);
  assert.deepStrictEqual(of(member('BP-9001', { ...HOLD, regFee: { status: 'due' }, mainDeceasedAt: at('2026-11-01') }), p('BP-9001')), []);
  const g = { groups: [{ id: 'unrecorded', rows: [{ bp: 'BP-9001', keys: ['La'], d: '2026-11-02', amount: 7500 }, { bp: 'BP-9001', keys: ['Lb'], d: '2026-11-09', amount: 7500 }] }] };
  assert.deepStrictEqual(cluesOf({ members: [member('BP-9001', HOLD)], payments: [] }, [g, g, {}]).get('BP-9001').lines.map((l) => l.d), ['2026-11-09', '2026-11-02'], 'two overlapping statements: each line once, newest first');
});

test('full admins only, never Claude, and never about an admin\'s own membership', async () => {
  const docs = store(world()); docs[`${S}/admins/two@test.local`].bp = 'BP-9001'; docs[`${S}/admins/look@test.local`] = { name: 'Look', email: 'look@test.local', role: 'limited', popia: { version: '1' } };
  assert.deepStrictEqual((await adminHoldClues(as('two'))).list.map((c) => c.bp), ['BP-9004']); assert.strictEqual((await adminHoldClues(as('one'))).list.length, 2, 'what is kept is not changed by it');
  await assert.rejects(adminHoldClues(as('look')), { code: 'permission-denied' }); await assert.rejects(adminHoldClues(as('BP-9001')));
  assert.ok(!ROBOT_ACTIONS.has('adminHoldClues')); assert.ok(env.db);
});

test('the words, and where they are shown: a member on hold and Talk to them today, never the member site', () => {
  const both = clueHtml({ lines: [{ d: '2026-11-10', amount: 7500 }], undone: [{ no: 'P-9004', amount: 75, day: '2026-11-22' }] });
  assert.match(both, new RegExp(`<b>Check first: a bank line of R75 may be theirs\\.</b> It came in on Tue, 10 Nov${yr(2026)} and is not recorded\\.`)); assert.match(both, new RegExp(`<b>Check first: R75 of theirs was undone on Sun, 22 Nov${yr(2026)}</b> \\(P-9004\\), so they owe it again\\.`));
  assert.match(both, /data-go="bankgap" data-tab="unrecorded">Open Bank and app</); assert.doesNotMatch(clueHtml({ undone: [{ no: 'P-9004', amount: 75, day: '2026-11-22' }] }), /bankgap/);
  assert.deepStrictEqual([clueHtml(null), clueHtml({ lines: [], undone: [] })], ['', '']); assert.strictEqual(clueSlot('BP-9001'), '<span class="clnote" data-clue="BP-9001"></span>');
  const r = { callId: 'L-9001', bp: 'BP-9001', n: 'A', s: 'B', owes: [], kind: 'hold1', hold: true };
  assert.match(remindLine(r, ''), /data-clue="BP-9001"/); assert.doesNotMatch(remindLine({ ...r, hold: false }, ''), /data-clue/);
  assert.match(src('web/admin/members.js'), /\$\{full\(\) && m\.onHold \? clueSlot\(bp\) : ''\}/); assert.match(src('web/admin/members.js'), /if \(m\.onHold\) paintClues\(/);
  assert.match(src('web/admin/holdtalk.js'), /paintClues\(box\)/); assert.match(src('web/admin/holdclue.js'), /if \(!full\(\)/);
  for (const f of ['app.js', 'holdline.js', 'holdtext.js', 'money.js']) assert.doesNotMatch(src(`web/member/${f}`), /adminHoldClues|Check first/);
});

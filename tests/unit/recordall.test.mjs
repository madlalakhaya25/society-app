// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.72.2, fixes from a hands-on test of the live money screens (2.71.0) and the BP reference card (2.70.0):
// 1. The money check's "Record all" recorded lines an admin had just marked "Dealt with…" (money safety). The page now leaves out a
//    noted line, a line sent on with "Yes, this is it" and a line already refused (web/admin/ticks.js recallLeft, its count and amount
//    follow), and sends each line's key, so the server (adminRecordFromStatement) refuses a line with a note or already tied, by itself.
// 2. Bank vs app: ticked lines that show different members' BP numbers are not "one payment" (web/admin/bankfix.js tickedPlan).
// 3. The BP reference card is under the tiles, so nothing moves under a finger when it comes late.
// 4. The reminders bar ends when another screen opens; a Tick all bar with nothing left to tick is hidden.
// Checked with the server's own code and the small in-memory store (memdb.mjs). Every name, number and amount is invented.
import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { adminRecordFromStatement } from '../../supabase/functions/api/lib/adminpay.js';
import { adminSettleLines } from '../../supabase/functions/api/lib/money.js';
import * as T from '../../web/admin/ticks.js';
import * as F from '../../web/admin/bankfix.js';

const file = (f) => readFileSync(new URL(`../../web/${f}`, import.meta.url), 'utf8');

/* ---------------- the page's rules (pure) ---------------- */

test('Record all leaves out a line marked "Dealt with…", one sent on, one recorded and one refused; its words follow', () => {
  const xs = [
    { bp: 'BP-0001', amount: 75 }, { bp: 'BP-0002', amount: 150, noted: 'Kept by the fund' }, { bp: 'BP-0003', amount: 75, done: 'P-0009' },
    { bp: 'BP-0004', amount: 80.25 }, { bp: 'BP-0005', amount: 75, done: 'paired' }, { bp: 'BP-0006', amount: 75, skip: true }, { bp: '', amount: 40 },
  ];
  assert.deepStrictEqual(T.recallLeft(xs).map((x) => x.bp), ['BP-0001', 'BP-0004']);
  assert.strictEqual(T.recallLabel(T.recallLeft(xs), (v) => `R${v.toFixed(2)}`), 'Record all 2 (R155.25)');
  assert.strictEqual(T.recallLabel([{ bp: 'BP-0001', amount: 75 }]), '', 'one line left: its own Record (the button goes)');
  assert.strictEqual(T.recallLabel([]), '');
  // Tick all, then "Dealt with 3 ticked…" (the hands-on test): nothing is left for Record all.
  const three = [{ bp: 'BP-0001', amount: 100 }, { bp: 'BP-0002', amount: 100 }, { bp: 'BP-0003', amount: 100 }];
  three.forEach((x) => { x.noted = 'Paid in cash to an admin'; });
  assert.deepStrictEqual(T.recallLeft(three), []);
});

test('the money check sends each line with its key and fee (only when the line has no money out)', () => {
  const x = { key: 'L0123456789abcdef', bp: 'BP-0001', amount: 75, date: '2026-12-03', line: 'PAYMENT RECEIVED BP0001 INVENTED' };
  assert.deepStrictEqual(T.mcRecordSend(x, { in: 75, bal: 1075, out: 0, fee: 2.5 }), { bp: 'BP-0001', amount: 75, date: '2026-12-03', line: x.line, amounts: [75, 1075], key: x.key, fee: 2.5 });
  assert.strictEqual('key' in T.mcRecordSend(x, { in: 75, bal: 1075, out: 10, fee: 0 }), false, 'money out on the line: the server\'s key would not match');
  assert.deepStrictEqual(T.mcRecordSend(x, undefined), { bp: 'BP-0001', amount: 75, date: '2026-12-03', line: x.line, amounts: [75] });
  const mc = file('admin/moneycheck.js');
  assert.match(mc, /const lineFor = \(x, parsed\) => mcRecordSend\(x, parsed\.lines\.find\(\(y\) => lineKey\(y\) === x\.key\)\);/);
  assert.match(mc, /const todo = recallLeft\(g\.A\);/, 'Record all records only what is left');
  assert.match(mc, /ok\+\+; x\.noted = note; settle\(/, 'Dealt with N ticked… marks each saved line');
  assert.match(mc, /\.then\(\(\) => \{ x\.noted = note; settle\(/, 'the single Dealt with… too');
  assert.match(mc, /const draws = \[paintRecall\]/, 'the button is counted again after every line done');
});

const row = (bp, n = 1) => ({ bp, keys: [`L${String(n).padStart(16, '0')}`], d: '2026-12-06', amount: 7500, desc: `PAYMENT RECEIVED ${bp} INVENTED`, line: { in: 75, bal: 900, fee: 0 } });

test('Bank vs app: lines for different members are never "one payment"; one member or no BP number: as before', () => {
  const diff = F.tickedPlan([row('BP-0110', 1), row('BP-0109', 2), row('BP-0106', 3)]);
  assert.deepStrictEqual(diff.main, { label: 'Record 3 ticked as one payment', off: true, why: 'Lines for different members', alt: true });
  assert.deepStrictEqual(diff.each, { label: 'Record each for its member (3)', show: true, main: true });
  const same = F.tickedPlan([row('BP-0110', 1), row('BP-0110', 2)]);
  assert.deepStrictEqual(same, { main: { label: 'Record 2 ticked as one payment', off: false }, each: { label: 'Record each for its member (2)', show: true } }, 'one member paid in parts');
  const none = F.tickedPlan([row('', 1), row('', 2)]);
  assert.deepStrictEqual(none.main, { label: 'Record 2 ticked as one payment', off: false });
  assert.strictEqual(none.each.show, false);
  const oneAndUnknown = F.tickedPlan([row('BP-0110', 1), row('', 2)]);
  assert.deepStrictEqual(oneAndUnknown.main, { label: 'Record 2 ticked as one payment', off: false }, 'one BP and a line with none: as before');
  const mixed = F.tickedPlan([row('BP-0110', 1), row('BP-0109', 2), row('', 3)]);
  assert.strictEqual(mixed.main.off, true, 'two members and an unknown line: not one payment');
  assert.strictEqual(mixed.each.show, false, 'and not each (a line has no member): tick fewer');
  assert.deepStrictEqual(F.tickedBps([row('BP-0110'), row('BP-0110'), row(''), row('BP-0109')]), ['BP-0110', 'BP-0109']);
  assert.match(F.tickButton('unrecorded', 3), /data-bgticked="unrecorded">Record the ticked lines<\/button>\s*<p class="muted hide" data-bgwhy="unrecorded"><\/p><button class="btn alt hide" type="button" data-bgeach="unrecorded">/);
  const gap = file('admin/bankgap.js');
  assert.match(gap, /b\.classList\.toggle\('alt', !p\.each\.main\)/, '"each" is filled when it is the main button');
  assert.match(gap, /if \(p\.each\.main\) m\.before\(b\); else w\.after\(b\);/, 'and comes first');
});

test('a Tick all bar with nothing left to tick is hidden', () => {
  const cls = new Set();
  const tbn = { textContent: '' }, link = { textContent: '', onclick: null };
  const bar = { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) }, querySelector: (s) => (s === '.tbn' ? tbn : link) };
  let boxes = [{ checked: false, disabled: false, addEventListener: () => {} }, { checked: false, disabled: false, addEventListener: () => {} }];
  const root = { querySelectorAll: () => boxes, querySelector: () => bar };
  const draw = T.wireTicks(root, 'x', 'input');
  assert.strictEqual(cls.has('hide'), false);
  boxes = []; draw(); // every line done: its tick is gone with the row's words
  assert.strictEqual(cls.has('hide'), true);
});

test('the BP reference card is under the tiles, outside the account card; the reminders bar ends on another screen', () => {
  const html = file('member/index.html'), app = file('member/app.js');
  const tiles = html.indexOf('<div class="tiles">'), ref = html.indexOf('id="homeref"'), notice = html.indexOf('id="notice"');
  assert.ok(tiles > 0 && ref > tiles && notice < tiles, 'the card comes after the notice and the tiles');
  assert.strictEqual(/'[^']*<div id="homeref"><\/div>[^']*'/.test(app), false, 'not drawn inside the account card any more');
  assert.match(app, /if \(!ME \|\| !ACCT \|\| member\.viewing\) \{ box\.innerHTML = ''; return; \}/);
  assert.match(app, /\$\('homeref'\)\.innerHTML = '';/, 'cleared when signed out');
  const adm = file('admin/app.js');
  assert.match(adm, /function navTo\(name, tabIn\) \{\s*endQueue\(\);/);
  assert.match(file('admin/members.js'), /export function endQueue\(\) \{ const q = \$\('rq'\); if \(q\) q\.remove\(\); \}/);
});

/* ---------------- the server refuses by itself ---------------- */

const SID = 'demo', S = `societies/${SID}`, t = (s) => new Date(s);
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const adm = (n) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' } });
const member = (bp) => ({ bp, name: 'Made', surname: `Up${bp.slice(-1)}`, status: 'active', joinedAt: t('2026-10-01'), credit: 0, creditLog: [], calls: {}, regFee: { status: 'paid' } });
let bal = 100000;
const mk = (d, inn, bp) => { bal += Math.round(inn * 100); const l = { d, in: inn, out: 0, fee: 0, bal: bal / 100, desc: `PAYMENT RECEIVED ${bp.replace('-', '')} INVENTED` }; return { ...l, key: lineKey(l) }; };
const LINES = [mk('2026-12-03', 100, 'BP-0001'), mk('2026-12-04', 100, 'BP-0002'), mk('2026-12-05', 100, 'BP-0003'), mk('2026-12-06', 75, 'BP-0004')];
const BPS = ['BP-0001', 'BP-0002', 'BP-0003', 'BP-0004'];
// The money check's line (reconcile.js group A) for each statement line.
const mcLine = (l, bp) => ({ key: l.key, bp, member: 'Made Up', amount: l.in, date: l.d, line: l.desc });
let docs;
const pick = (pre) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${pre}/`) && p.split('/').length === 4).map(([, d]) => d);
test.beforeEach(() => {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/three@test.local`]: adm('three'),
    [`${S}/stats/roster`]: { list: [] },
  };
  for (const bp of BPS) docs[`${S}/members/${bp}`] = member(bp);
  env.db = memDb(docs);
});

test('the hands-on test: Tick all, "Dealt with 3 ticked…", then Record all records nothing (page and server)', async () => {
  const xs = LINES.slice(0, 3).map((l, i) => mcLine(l, BPS[i]));
  for (const x of xs) { await adminSettleLines(as('two', { lines: [T.dealtLine(x, 'Paid in cash to an admin, invented')] })); x.noted = 'Paid in cash to an admin, invented'; }
  assert.deepStrictEqual(T.recallLeft(xs), [], 'the page sends nothing');
  // An older page (or a quick second tap) still sends them: the server refuses each one by itself, naming the note.
  for (const [i, x] of xs.entries()) await assert.rejects(adminRecordFromStatement(as('three', T.mcRecordSend(x, LINES[i]))), /already has a note \(dealt with: "Paid in cash to an admin, invented"\)/);
  assert.strictEqual(pick('payments').length, 0, 'no payment recorded');
  assert.strictEqual(pick('deposits').length, 0);
});

test('Record all with some lines noted or tied: those are refused and named, the rest are recorded', async () => {
  const xs = LINES.map((l, i) => mcLine(l, BPS[i]));
  await adminSettleLines(as('two', { lines: [T.dealtLine(xs[1], 'Kept by the fund, invented')] }));
  // Line 3 is already tied to a confirmed payment (by the app or two admins).
  docs[`${S}/payments/P-0001`] = { no: 'P-0001', bp: 'BP-0003', amount: 100, status: 'confirmed', paidOn: '2026-12-05', method: 'EFT' };
  docs[`${S}/statementLines/${xs[2].key}`] = { key: xs[2].key, d: xs[2].date, amount: 100, payNos: ['P-0001'], bp: 'BP-0003', note: 'Tied by the app' };
  const done = [], refused = [];
  for (const [i, x] of xs.entries()) { // as the page's loop, if every line were sent
    try { done.push((await adminRecordFromStatement(as('three', T.mcRecordSend(x, LINES[i])))).payNo); } catch (e) { refused.push([x.bp, e.message]); }
  }
  assert.strictEqual(done.length, 2);
  assert.deepStrictEqual(refused.map((r) => r[0]), ['BP-0002', 'BP-0003']);
  assert.match(refused[0][1], /already has a note/);
  assert.match(refused[1][1], /already tied to P-0001/);
  const pays = pick('payments').filter((p) => p.no !== 'P-0001');
  assert.deepStrictEqual(pays.map((p) => [p.bp, p.amount, p.status]).sort(), [['BP-0001', 100, 'to-check'], ['BP-0004', 75, 'to-check']]);
  // Put back on the list (a person, on purpose): then the line can be recorded.
  await adminSettleLines(as('two', { undo: xs[1].key }));
  const r = await adminRecordFromStatement(as('three', T.mcRecordSend(xs[1], LINES[1])));
  assert.match(r.payNo, /^P-\d{4,6}$/);
});

test('a key that is not this line\'s is refused (the line cannot be swapped)', async () => {
  const x = mcLine(LINES[0], 'BP-0001');
  await assert.rejects(adminRecordFromStatement(as('three', { ...T.mcRecordSend(x, LINES[0]), key: LINES[1].key })), /does not match its key/);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.71.0, bulk ticking on the money fix screens (the owner: "bulk select available in money fixes?"): Tick all / Untick all and the
// count on the button (web/admin/ticks.js), "Record each for its member" on Bank vs app (web/admin/bankfix.js, bankacts.js) and one
// "Dealt with…" note on several money check lines (web/admin/moneycheck.js). No new server call: each ticked item is sent with the same
// call as when it is done on its own, so it goes through the same approvals. Checked here with the server's own code and the small
// in-memory store (memdb.mjs): each line recorded for its member is its own payment that a different admin must confirm, and each
// "Dealt with…" line is saved and logged on its own. Every name, number and amount is invented.
import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { adminDecidePayment, adminRecordFromStatement } from '../../supabase/functions/api/lib/adminpay.js';
import { adminSettleLines } from '../../supabase/functions/api/lib/money.js';
import * as T from '../../web/admin/ticks.js';
import * as F from '../../web/admin/bankfix.js';

const page = (f) => readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8');

/* ---------------- the words and the plan (pure) ---------------- */

test('Tick all: the bar says how many are ticked; the buttons carry the count', () => {
  assert.strictEqual(T.tickWords(0, 5), 'None ticked');
  assert.strictEqual(T.tickWords(3, 5), '3 of 5 ticked');
  assert.strictEqual(T.tickAllWord(3, 5), 'Tick all');
  assert.strictEqual(T.tickAllWord(5, 5), 'Untick all');
  assert.strictEqual(T.tickBarHtml('likely', 1), '', 'one line is ticked by hand: no bar');
  assert.match(T.tickBarHtml('likely', 4, 2), /data-tickbar="likely".*2 of 4 ticked.*data-tickall="likely">Tick all</s);
  assert.deepStrictEqual([T.tieLabel(0), T.tieLabel(12)], ['Tie the ticked ones', 'Tie 12 ticked']);
  assert.deepStrictEqual([T.undoLabel(0), T.undoLabel(3)], ['Undo the ticked ones', 'Undo 3 ticked']);
  assert.deepStrictEqual([T.dealtLabel(0), T.dealtLabel(4)], ['Dealt with the ticked…', 'Dealt with 4 ticked…']);
  assert.deepStrictEqual(['A', 'B', 'C', 'D', 'E', 'W', 'S'].map((k) => T.mcTickable(k, 2)), [true, true, true, true, true, false, false], 'never "waiting for a check" or "dealt with before"');
  assert.strictEqual(T.mcTickable('A', 1), false);
});

test('Tick all ticks every box that can be ticked (never a disabled one), Untick all unticks; the count follows', () => {
  const listeners = [];
  const box = (checked, disabled = false) => ({ checked, disabled, addEventListener: (e, fn) => listeners.push(fn) });
  const boxes = [box(true), box(false), box(false, true), box(false)];
  const tbn = { textContent: '' }, link = { textContent: '', onclick: null };
  const bar = { querySelector: (s) => (s === '.tbn' ? tbn : link) };
  const root = { querySelectorAll: () => boxes, querySelector: () => bar };
  const seen = [];
  T.wireTicks(root, 'x', 'input', (n) => seen.push(n));
  assert.deepStrictEqual([tbn.textContent, link.textContent, seen.at(-1)], ['1 of 3 ticked', 'Tick all', 1]);
  link.onclick();
  assert.deepStrictEqual(boxes.map((b) => b.checked), [true, true, false, true], 'the disabled box stays unticked');
  assert.deepStrictEqual([tbn.textContent, link.textContent, seen.at(-1)], ['3 of 3 ticked', 'Untick all', 3]);
  link.onclick();
  assert.deepStrictEqual([boxes.filter((b) => b.checked).length, tbn.textContent, seen.at(-1)], [0, 'None ticked', 0]);
  boxes[1].checked = true; listeners.forEach((fn) => fn());
  assert.strictEqual(seen.at(-1), 1, 'a tick by hand counts too');
});

const row = (bp, more = {}) => ({ bp, keys: [`L${bp.slice(-1)}000000000000000`], d: '2026-12-06', amount: 7500, desc: `PAYMENT RECEIVED ${bp} INVENTED`, line: { in: 75, bal: 900, fee: 0 }, ...more });

test('Bank vs app: the record buttons say what one tap does; "each for its member" only when every ticked line shows a member', () => {
  assert.deepStrictEqual(F.tickedPlan([]).main, { label: 'Record the ticked lines', off: true, hide: true });
  assert.deepStrictEqual(F.tickedPlan([row('BP-0001')]).main, { label: 'Record 1 ticked line', off: false });
  assert.strictEqual(F.tickedPlan([row('BP-0001')]).each.show, false, 'one line: its own Record');
  // 2.72.2: one member's lines can be one payment; different members' lines are recorded each for its member (recordall.test.mjs).
  const four = [1, 2, 3, 4].map((n) => row('BP-0001', { keys: [`L${n}000000000000000`] }));
  assert.deepStrictEqual(F.tickedPlan(four), { main: { label: 'Record 4 ticked as one payment', off: false }, each: { label: 'Record each for its member (4)', show: true } });
  const five = [...four, row('BP-0001', { keys: ['L5000000000000000'] })];
  assert.deepStrictEqual(F.tickedPlan(five).main, { label: 'One payment: 4 lines at most', off: true });
  assert.strictEqual(F.tickedPlan(five).each.show, true);
  const fourMembers = ['BP-0001', 'BP-0002', 'BP-0003', 'BP-0004'].map((bp) => row(bp));
  assert.deepStrictEqual(F.tickedPlan(fourMembers).each, { label: 'Record each for its member (4)', show: true, main: true });
  assert.strictEqual(F.eachHasMember([row('BP-0001'), row('', { bp: '' })]), false, 'a line with no member: recorded one by one');
  assert.strictEqual(F.eachHasMember([row('BP-0001'), row('BP-0002', { keys: ['La', 'Lb'] })]), false, 'a bundle of lines is not one line');
  assert.strictEqual(F.eachHasMember([row('BP-0001'), row('BP-0002', { line: { in: 0, bal: 900 } })]), false, 'only money in');
  assert.match(F.tickButton('unknown', 3), /data-tickbar="unknown".*class="btn hide" type="button" disabled data-bgticked="unknown">Record the ticked lines.*data-bgeach="unknown"/s);
  assert.strictEqual(F.tickButton('unknown', 1).includes('data-tickbar'), false);
  // What it sends for each line is what the row's own Record sends (bankgap.js), with the member and no items.
  const x = row('BP-0002', { line: { in: 75, bal: 900, fee: 5 } });
  assert.deepStrictEqual(F.eachSend(x), { bp: 'BP-0002', amount: 75, date: '2026-12-06', line: x.desc, amounts: [75, 900], key: x.keys[0], fee: 5 });
  assert.match(page('bankgap.js'), /const send = \{ amount: x\.line\.in, date: x\.d, line: x\.desc, amounts: \[x\.line\.in, x\.line\.bal\], key: x\.keys\[0\], fee: x\.line\.fee \};/);
  assert.strictEqual(F.eachWords(['P-0001', 'P-0002'], []), '2 recorded (P-0001, P-0002), each for a different admin to confirm.');
  assert.strictEqual(F.eachWords(['P-0001'], [{ bp: 'BP-0002', why: 'This bank line is already tied to P-0009.' }]), '1 recorded (P-0001), each for a different admin to confirm. 1 not recorded (BP-0002): This bank line is already tied to P-0009.');
});

test('the pages send each ticked item with its own call, one by one (no new server call, no fewer approvals)', () => {
  const acts = page('bankacts.js'), mc = page('moneycheck.js'), cp = page('copies.js');
  assert.match(acts, /for \(const x of list\) \{\s*try \{ const r = await run\('adminRecordFromStatement', eachSend\(x\), false\)/, 'each line its own payment');
  assert.match(acts, /on\('data-bgeach', \(\) => recordEach\(rowOf, again\)\)/);
  assert.match(mc, /try \{ await run\('adminSettleLines', \{ lines: \[dealtLine\(x, note\)\] \}, false\)/, 'each line saved and logged on its own');
  assert.match(mc, /run\('adminSettleLines', \{ lines: \[dealtLine\(x, note\)\] \}, 'Saving…'\)/, 'the single "Dealt with…" sends the same');
  assert.match(cp, /adminUndoRobotCopies', \{ nos, dryRun: true \}/, 'copies: the dry run first, as before');
  assert.match(page('bankgap.js'), /adminTieAsk', \{ ties: ticked\.map/, 'likely ties: one ask, a different full admin approves');
  assert.match(page('sw.js'), /'ticks\.js'/);
  assert.deepStrictEqual(T.dealtLine({ key: 'L1', date: '2026-12-01', line: 'INVENTED', amount: 75, bp: 'BP-0001' }, 'Kept by the fund'), { key: 'L1', d: '2026-12-01', desc: 'INVENTED', amount: 75, bp: 'BP-0001', note: 'Kept by the fund' });
  assert.strictEqual(T.dealtWords(3, []), 'Note saved on 3 lines.');
  assert.strictEqual(T.dealtWords(1, ['Unknown line.']), 'Note saved on 1 line. 1 not saved: Unknown line.');
});

/* ---------------- with the server's own code ---------------- */

const SID = 'demo', S = `societies/${SID}`, t = (s) => new Date(s);
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const adm = (n) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' } });
const member = (bp) => ({ bp, name: 'Made', surname: `Up${bp.slice(-1)}`, status: 'active', joinedAt: t('2026-10-01'), credit: 0, creditLog: [], calls: {}, regFee: { status: 'paid' } });
let bal = 100000;
const mk = (d, inn, desc) => { bal += Math.round(inn * 100); const l = { d, in: inn, out: 0, fee: 0, bal: bal / 100, desc }; return { ...l, key: lineKey(l) }; };
const L1 = mk('2026-12-03', 75, 'PAYMENT RECEIVED BP0001 INVENTED'), L2 = mk('2026-12-04', 150, 'PAYMENT RECEIVED BP0002 INVENTED');
let docs;
const pick = (pre) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${pre}/`) && p.split('/').length === 4).map(([, d]) => d);
test.beforeEach(() => {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/three@test.local`]: adm('three'),
    [`${S}/stats/roster`]: { list: [] },
    ...Object.fromEntries([L1, L2].map((l) => [`${S}/bankLines/${l.key}`, { ...l, st: '2026-12-01_2026-12-20' }])),
  };
  for (const bp of ['BP-0001', 'BP-0002']) docs[`${S}/members/${bp}`] = member(bp);
  env.db = memDb(docs);
});
// A screen row (lib/adminbankgap.js forScreen) for a bank line that shows its member.
const screenRow = (l, bp) => ({ bp, keys: [l.key], d: l.d, amount: Math.round(l.in * 100), desc: l.desc, line: { in: l.in, bal: l.bal, fee: l.fee } });

test('"Record each for its member": each line is its own payment, waiting for a different admin; a line already recorded is refused', async () => {
  const list = [screenRow(L1, 'BP-0001'), screenRow(L2, 'BP-0002')];
  assert.ok(F.eachHasMember(list));
  const nos = [];
  for (const x of list) nos.push((await adminRecordFromStatement(as('two', F.eachSend(x)))).payNo);
  const pays = pick('payments');
  assert.deepStrictEqual(pays.map((p) => [p.no, p.bp, p.amount, p.status]).sort(), [[nos[0], 'BP-0001', 75, 'to-check'], [nos[1], 'BP-0002', 150, 'to-check']]);
  // The same admin cannot confirm what they recorded; a different admin can.
  await assert.rejects(adminDecidePayment(as('two', { no: nos[0], decision: 'confirmed' })), /different admin|recorded/i);
  await adminDecidePayment(as('three', { no: nos[0], decision: 'confirmed' }));
  // Pressed again: each line is refused on its own (the page skips it and says why), nothing is recorded twice.
  for (const x of list) await assert.rejects(adminRecordFromStatement(as('two', F.eachSend(x))), /already/);
  assert.strictEqual(pick('payments').length, 2);
});

test('"Dealt with…" on several ticked lines: each line saved with the note, and each logged on its own', async () => {
  const rows = [{ key: L1.key, date: L1.d, line: L1.desc, amount: 75, bp: 'BP-0001' }, { key: L2.key, date: L2.d, line: L2.desc, amount: 150, bp: '' }];
  for (const x of rows) await adminSettleLines(as('two', { lines: [T.dealtLine(x, 'Kept by the fund, invented')] }));
  const saved = pick('statementLines');
  assert.deepStrictEqual(saved.map((l) => [l.key, l.note, l.by]).sort(), [[L1.key, 'Kept by the fund, invented', 'Admin two'], [L2.key, 'Kept by the fund, invented', 'Admin two']].sort());
  const logs = pick('log').filter((l) => /lines dealt with/.test(JSON.stringify(l)));
  assert.strictEqual(logs.length, 2, 'one log line per line, as one by one');
  assert.ok(logs.every((l) => /Kept by the fund, invented/.test(JSON.stringify(l))), 'each log line names its note');
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.40.0: the bulk bank-line repair (bankrepair.js, adminbankrepair.js, web/admin/bankrepair.js) and the robot's read-only queue of
// the slips of confirmed payments not seen in the bank (adminrobot.js adminRobotBankQueue). Claude suggests rows; a super admin
// checks them again (a dry run) and asks; a different full admin approves; the robot can never apply. With the small in-memory
// store (memdb.mjs). All names, numbers, dates and amounts are invented.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import { adminFixDecide, TWO_ADMIN_FIXES, fixKinds } from '../../supabase/functions/api/lib/fixes.js';
import { adminBankRepair, adminBankRepairDrop, adminBankRepairSuggest } from '../../supabase/functions/api/lib/adminbankrepair.js';
import { notSeenInBank } from '../../supabase/functions/api/lib/nightcheck.js';
import * as br from '../../supabase/functions/api/lib/bankrepair.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { bankRepairText } from '../../web/admin/bankrepair.js';
import { TWO_ADMIN_FIXES as SITE_FIXES } from '../../web/admin/adminnav.js';
import { memDb } from './memdb.mjs';

const SID = 'demo', S = `societies/${SID}`;
const OWNER = 'o@test.local', B = 'b@test.local', C = 'c@test.local';
const KEY = 'unit-test-robot-key-not-a-secret-0123456789';
const DAY = 864e5, NOW = Date.now();
const day = (n) => rules.saDay(NOW - n * DAY); // n days ago, as a South African date
const K = (h) => `L${String(h).padStart(16, '0')}`; // a made-up bank line key
const LA = K('a1'), LB = K('b2'), LC = K('c3'), LD = K('d4');

const conf = (no, bp, applied, more = {}) => ({ no, bp, amount: 75, items: applied.paid.length ? applied.paid : ['ADV1'], paidOn: day(10), method: 'EFT', status: 'confirmed', decidedBy: 'Admin C',
  receivedAt: new Date(NOW - 10 * DAY), file: `${S}/payments/${no}/${no}.jpg`, applied: { credit: 0, short: {}, roundup: 0, ...applied }, ...more });
const paysL1 = { paid: ['L-0001'], parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } };
const ahead = { paid: [], credit: 75, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } };
const line = (key, payNos, bp, amount = 75) => ({ key, d: day(10), desc: 'MADE UP PAYER 75', amount, payNos, bp, note: '', by: 'Admin B' });

function world() {
  return {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, bp: 'BP-0010', popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${C}`]: { email: C, name: 'Admin C', role: 'full', popia: { version: '2' } },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/stats/statements`]: { list: [{ from: day(30), to: day(1), opening: 1000, closing: 2000 }] },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, openedAt: new Date(NOW - 12 * DAY), due: new Date(NOW - 7 * DAY), person: 'Pretend Person' },
    [`${S}/calls/L-0002`]: { id: 'L-0002', amount: 75, open: false, openedAt: new Date(NOW - 40 * DAY), due: new Date(NOW - 35 * DAY), person: 'Earlier Pretend' },
    // BP-0001: P-0101 paid L-0001 but its bank line is tied to P-0105 (which has a line of its own too); P-0102 is the same money as
    // P-0101 (R75 credit nobody used); P-0103's line is tied to P-0106 (which has no other line).
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', regFee: { status: 'paid' }, credit: 75, calls: { 'L-0001': 'paid' },
      creditLog: [{ amount: 75, reason: 'Paid R75 in advance (P-0102)', ref: 'P-0102', at: new Date(NOW - 10 * DAY) }] },
    // BP-0002: P-0201 is the same money as credit an admin added by hand, but that credit already paid L-0002 (closed): by hand.
    [`${S}/members/BP-0002`]: { bp: 'BP-0002', name: 'Also', surname: 'Invented', status: 'active', regFee: { status: 'paid' }, credit: 0, calls: { 'L-0002': 'credit' },
      creditLog: [{ amount: 75, reason: 'Paid before the app', by: 'Admin B', at: new Date(`${day(40)}T08:00:00Z`) }, { amount: -75, reason: 'Used for L-0002', by: 'The app', at: new Date(NOW - 39 * DAY) },
        { amount: 75, reason: 'Paid R75 in advance (P-0201)', ref: 'P-0201', at: new Date(NOW - 10 * DAY) }, { amount: -75, reason: 'Given back', by: 'Admin B', at: new Date(NOW - 9 * DAY) }] },
    [`${S}/payments/P-0101`]: conf('P-0101', 'BP-0001', paysL1),
    [`${S}/payments/P-0102`]: conf('P-0102', 'BP-0001', ahead),
    [`${S}/payments/P-0103`]: conf('P-0103', 'BP-0001', paysL1, { applied: { paid: [], credit: 0, short: {}, parts: { reg: 0, contrib: 0, ahead: 0, extra: 75 } } }),
    [`${S}/payments/P-0105`]: conf('P-0105', 'BP-0001', paysL1),
    [`${S}/payments/P-0106`]: conf('P-0106', 'BP-0001', paysL1),
    [`${S}/payments/P-0107`]: conf('P-0107', 'BP-0001', paysL1),
    [`${S}/payments/P-0104`]: conf('P-0104', 'BP-0001', paysL1),
    [`${S}/payments/P-0201`]: conf('P-0201', 'BP-0002', ahead),
    [`${S}/statementLines/${LA}`]: line(LA, ['P-0105'], 'BP-0001'),
    [`${S}/statementLines/${LB}`]: line(LB, ['P-0105'], 'BP-0001'),
    [`${S}/statementLines/${LC}`]: line(LC, ['P-0106'], 'BP-0001'),
    [`${S}/statementLines/${LD}`]: line(LD, ['P-0107'], 'BP-0001'),
  };
}

let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const pick = (pre) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${pre}/`) && p.split('/').length === 4).map(([, d]) => d);
const logs = () => pick('log');
async function asRobot(fn, data) {
  const r = await handle(new Request('http://localhost/functions/v1/api', { method: 'POST', headers: { 'content-type': 'application/json', 'x-robot-key': KEY }, body: JSON.stringify({ fn, data: { sid: SID, ...data } }) }));
  return { status: r.status, body: await r.json() };
}

test.beforeEach(async () => {
  env.robotKeyHash = await robot.keyHash(KEY);
  env.secret = async () => 'unit-test-pepper';
  env.files = { upload: async () => {}, signedUrl: async (p) => `https://files.test.local/${encodeURIComponent(p)}?token=short` };
  docs = world();
  env.db = memDb(docs);
});

const ROWS = [
  { kind: 'move', payNo: 'P-0101', lineKey: LA, fromPayNo: 'P-0105', toPayNo: 'P-0101', evidence: `same line ${day(10)} R75 balance after R1234.50, ref BP-0001` },
  { kind: 'move', payNo: 'P-0103', lineKey: LC, fromPayNo: 'P-0106', toPayNo: 'P-0103', evidence: 'line R75, P-0106 has the wrong slip date' },
  { kind: 'move', payNo: 'P-0104', lineKey: LD, fromPayNo: 'P-0107', toPayNo: 'P-0104', evidence: 'line R75 tied to P-0107 by mistake' },
  { kind: 'undo', payNo: 'P-0102', sameAs: 'P-0101', evidence: 'same slip as P-0101, one bank line R75' },
  { kind: 'undo', payNo: 'P-0201', sameAs: `hand credit ${day(40)} R75`, evidence: 'credit added by hand, same money' },
];

/* ---------------- the pure rules ---------------- */

test('a row is cleaned: ids, the move goes to payNo, sameAs is a payment or hand credit, and evidence never holds a name', () => {
  const m = br.cleanRow(ROWS[0]).row;
  assert.deepStrictEqual([m.id, m.kind, m.toPayNo], [`move-${LA}-P-0101`, 'move', 'P-0101']);
  assert.strictEqual(br.cleanRow(ROWS[4]).row.id, 'undo-P-0201');
  assert.match(br.cleanRow({ ...ROWS[0], toPayNo: 'P-0999' }).error, /toPayNo must be P-0101/);
  assert.match(br.cleanRow({ ...ROWS[0], lineKey: 'abc' }).error, /lineKey/);
  assert.match(br.cleanRow({ ...ROWS[3], sameAs: 'the other one' }).error, /sameAs/);
  assert.match(br.cleanRow({ ...ROWS[3], sameAs: 'P-0102' }).error, /itself/);
  assert.match(br.cleanRow({ kind: 'merge', payNo: 'P-0101' }).error, /kind/);
  const named = br.cleanRow({ ...ROWS[3], evidence: 'same slip, paid by Thandeka Mokoena' });
  assert.match(named.error, /never a name/);
  assert.ok(!/Thandeka|Mokoena/.test(named.error), 'the refusal never repeats the words');
  assert.deepStrictEqual(br.handOf(`hand credit ${day(40)} R75`), { day: day(40), amount: 75 });
  assert.strictEqual(br.rowKey(m), `move-${LA}-P-0101|move|${LA}|P-0105|P-0101|`);
});

test('re-check, move OK: the line is tied to fromPayNo, toPayNo is confirmed with no line of its own; fromPayNo keeps another line or is "now not seen"', () => {
  const pays = new Map(pick('payments').map((p) => [p.no, p])), lines = pick('statementLines');
  const a = br.moveCheck(br.cleanRow(ROWS[0]).row, { lines, pays });
  assert.deepStrictEqual([a.state, a.after, a.bp, a.notSeen], ['ok', ['P-0101'], 'BP-0001', false], 'P-0105 keeps line LB');
  const c = br.moveCheck(br.cleanRow(ROWS[1]).row, { lines, pays });
  assert.deepStrictEqual([c.state, c.notSeen], ['ok', true], 'P-0106 has no other line: now not seen in the bank');
  // Shared: the line stays on P-0106 too, and its amount must cover both.
  const shared = br.cleanRow({ ...ROWS[1], shared: true }).row;
  assert.strictEqual(br.moveCheck(shared, { lines, pays }).state, 'hand');
  assert.match(br.moveCheck(shared, { lines, pays }).why, /R75, less than the P-0106 R75 and P-0103 R75/);
  const wide = lines.map((l) => (l.key === LC ? { ...l, amount: 150 } : l));
  assert.deepStrictEqual(Object.values((({ state, after, notSeen }) => ({ state, after, notSeen }))(br.moveCheck(shared, { lines: wide, pays }))), ['ok', ['P-0106', 'P-0103'], false]);
});

test('re-check, move gone: the line moved, is not saved, or toPayNo changed or has a line of its own', () => {
  const pays = new Map(pick('payments').map((p) => [p.no, p])), lines = pick('statementLines'), r = br.cleanRow(ROWS[0]).row;
  const g = (ls, ps = pays) => br.moveCheck(r, { lines: ls, pays: ps });
  assert.match(g(lines.filter((l) => l.key !== LA)).why, /is not saved any more/);
  assert.match(g(lines.map((l) => (l.key === LA ? { ...l, payNos: ['P-0107'] } : l))).why, /not tied to P-0105 any more \(now P-0107\)/);
  assert.match(g([...lines, line(K('e5'), ['P-0101'], 'BP-0001')]).why, /P-0101 has a bank line of its own now/);
  assert.match(g(lines, new Map([...pays, ['P-0101', { ...pays.get('P-0101'), status: 'undone' }]])).why, /P-0101 is undone now/);
  for (const why of [g(lines.filter((l) => l.key !== LA))]) assert.strictEqual(why.state, 'gone');
});

test('re-check, undo: OK with the undo plan; refused by the plan is "by hand" with its words; the evidence must hold', () => {
  const pays = new Map(pick('payments').map((p) => [p.no, p])), calls = pick('calls');
  const r = br.cleanRow(ROWS[3]).row;
  const okDry = rules.undoPlan(docs[`${S}/members/BP-0001`], pays.get('P-0102'), calls, 75, []);
  assert.deepStrictEqual(Object.values((({ state, took, owes }) => ({ state, took, owes }))(br.undoCheck(r, { pays, dry: { took: okDry.took, owes: okDry.unpay } }))), ['ok', 75, []]);
  const h = br.cleanRow(ROWS[4]).row, history = docs[`${S}/members/BP-0002`].creditLog;
  const refused = rules.undoPlan(docs[`${S}/members/BP-0002`], pays.get('P-0201'), calls, 75, []);
  assert.match(refused.error, /does not have R75 credit left to take off\. Undo it by hand\./);
  const x = br.undoCheck(h, { pays, history, dry: refused });
  assert.deepStrictEqual([x.state, x.why], ['hand', refused.error]);
  // The hand credit must be in the history on that day, of that amount, added by a person (not from a payment, not by the app).
  assert.match(br.undoFirst({ ...h, sameAs: `hand credit ${day(41)} R75` }, { pays, history }).why, /no credit of R75 added by hand on/);
  assert.match(br.undoFirst({ ...h, sameAs: `hand credit ${day(40)} R150` }, { pays, history }).why, /R150 and P-0201 is R75/);
  // The other payment: another member's, another amount, or not confirmed any more.
  assert.match(br.undoFirst({ ...r, sameAs: 'P-0201' }, { pays }).why, /another member's payment/);
  assert.strictEqual(br.undoFirst({ ...r, sameAs: 'P-0101' }, { pays: new Map([...pays, ['P-0101', { ...pays.get('P-0101'), status: 'undone' }]]) }).state, 'gone');
  assert.strictEqual(br.undoFirst(r, { pays: new Map([...pays, ['P-0102', { ...pays.get('P-0102'), status: 'undone' }]]) }).state, 'gone');
});

test('rows that cannot both be right: the later one is left by hand without being checked; the asker\'s own membership too', async () => {
  const rows = [br.cleanRow(ROWS[3]).row, br.cleanRow({ kind: 'undo', payNo: 'P-0101', sameAs: 'P-0102', evidence: 'same slip' }).row, br.cleanRow(ROWS[0]).row];
  const seen = [];
  const plan = await br.planRows(rows, (r) => { seen.push(r.id); return { state: 'ok', bp: 'BP-0001' }; });
  // The move changes P-0101's line, so undoing P-0101 too cannot be right.
  assert.deepStrictEqual(plan.ok.map((r) => r.id), [`move-${LA}-P-0101`, 'undo-P-0102']);
  assert.deepStrictEqual(plan.hand.map((r) => [r.id, r.why]), [['undo-P-0101', `P-0101 is also changed by move-${LA}-P-0101: one of the two is wrong, check by hand`]]);
  assert.ok(!seen.includes('undo-P-0101'), 'not checked');
  // Two payments each said to be the copy of the other: only the first.
  const two = await br.planRows(rows.slice(0, 2), () => ({ state: 'ok' }));
  assert.deepStrictEqual([two.ok.map((r) => r.id), two.hand.map((r) => r.id)], [['undo-P-0101'], ['undo-P-0102']]);
  assert.match(two.hand[0].why, /P-0101 is undone by undo-P-0101/);
  const own = await br.planRows([br.cleanRow(ROWS[3]).row], () => ({ state: 'ok' }), { own: 'BP-0001', bpsOf: () => ['BP-0001'] });
  assert.match(own.hand[0].why, /your own membership/);
});

test('the bank list is the nightly check\'s own rule, and the page words', () => {
  const d = { payments: pick('payments'), deposits: [], statementLines: pick('statementLines'), statements: docs[`${S}/stats/statements`].list };
  assert.deepStrictEqual(notSeenInBank(d, NOW).payments.map((p) => p.no), ['P-0101', 'P-0102', 'P-0103', 'P-0104', 'P-0201']);
  assert.deepStrictEqual(notSeenInBank({ ...d, statements: [] }, NOW), { payments: [], none: true });
  const t = bankRepairText({ okRows: [{ id: 'undo-P-0102', kind: 'undo', words: 'undo P-0102: the same money as P-0101', bp: 'BP-0001', took: 75, owes: ['L-0001'], evidence: 'same slip' }],
    hand: [{ id: 'undo-P-0201', kind: 'undo', words: 'undo P-0201', why: 'BP-0002 does not have R75 credit left' }], gone: [] });
  assert.match(t.head, /^1 row is OK: 0 bank lines to move, 1 payment to undo\.$/);
  assert.match(t.ok[0], /^undo-P-0102 · undo P-0102: the same money as P-0101 \(BP-0001\) · credit down R75 · owed again: L-0001 · Evidence: same slip$/);
  assert.match(t.hand[0], /does not have R75 credit left/);
});

/* ---------------- end to end, with the in-memory store ---------------- */

test('the robot suggests (never twice, never a name); it cannot check, drop, ask or approve', async () => {
  const r = await asRobot('adminBankRepairSuggest', { rows: [...ROWS, { ...ROWS[3], payNo: 'P-0104', evidence: 'paid by Thandeka' }] });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(r.body.result.saved.length, 5);
  assert.deepStrictEqual(r.body.result.refused.map((x) => x.i), [5]);
  assert.ok(!JSON.stringify(docs).includes('Thandeka'), 'nothing with a name is kept anywhere');
  const row = docs[`${S}/bankRepairs/undo-P-0102`];
  assert.deepStrictEqual([row.status, row.robot, row.by, row.sameAs], ['open', true, 'Claude for Owner', 'P-0101']);
  const again = await asRobot('adminBankRepairSuggest', { rows: [{ ...ROWS[3], evidence: 'same slip as P-0101 and the same date' }] });
  assert.deepStrictEqual(again.body.result.skipped, [{ id: 'undo-P-0102', status: 'open' }]);
  assert.strictEqual(docs[`${S}/bankRepairs/undo-P-0102`].evidence, ROWS[3].evidence, 'never overwritten');
  for (const fn of ['adminBankRepair', 'adminBankRepairDrop', 'adminFixDecide', 'adminMoveBankLine', 'adminUndoPayment']) {
    const x = await asRobot(fn, { dryRun: true, id: 'undo-P-0102', reason: 'robot tries', no: 'F-0001', decision: 'confirmed' });
    assert.strictEqual(x.status, 403, fn);
  }
  // Light checks when saving: the line must be saved and tied to fromPayNo, the payments confirmed.
  const bad = await adminBankRepairSuggest(as(B, { rows: [{ ...ROWS[0], lineKey: K('ff') }, { ...ROWS[3], payNo: 'P-0999' }] }));
  assert.deepStrictEqual(bad.refused.map((x) => /not saved in the money check|was not found/.test(x.why)), [true, true]);
});

async function suggested() {
  await adminBankRepairSuggest(as(B, { rows: ROWS }));
}

test('the dry run: only super admins; each row checked again now (OK, by hand, gone); nothing saved', async () => {
  await suggested();
  docs[`${S}/statementLines/${LD}`].payNos = []; // meanwhile the P-0107 line was taken off: gone
  await assert.rejects(adminBankRepair(as(B, { dryRun: true })), /Only a super admin/);
  const before = JSON.stringify(docs);
  const r = await adminBankRepair(as(OWNER, { dryRun: true }));
  assert.deepStrictEqual(r.okRows.map((x) => x.id), [`move-${LA}-P-0101`, `move-${LC}-P-0103`, 'undo-P-0102']);
  assert.deepStrictEqual([r.okRows[1].notSeen, r.okRows[2].took], [true, 75]);
  assert.deepStrictEqual(r.hand.map((x) => [x.id, x.why]), [['undo-P-0201', 'BP-0002 does not have R75 credit left to take off. Undo it by hand.']]);
  assert.deepStrictEqual(r.gone.map((x) => x.id), [`move-${LD}-P-0104`]);
  assert.match(r.summary, /^3 rows · 2 bank lines moved \(P-0105 to P-0101, P-0106 to P-0103\) · 1 payment undone \(P-0102 as P-0101\) · 1 by hand$/);
  assert.ok(!/Made|Invented|MADE UP PAYER/.test(JSON.stringify(r)), 'numbers only, never a name or a bank line\'s words');
  assert.strictEqual(JSON.stringify(docs), before, 'nothing saved');
  // A person drops a row; the robot cannot.
  await adminBankRepairDrop(as(B, { id: `move-${LD}-P-0104`, reason: 'Line taken off, look again' }));
  assert.strictEqual(docs[`${S}/bankRepairs/move-${LD}-P-0104`].status, 'dropped');
  const r2 = await adminBankRepair(as(OWNER, { dryRun: true }));
  assert.match(r2.gone[0].why, /^dropped by Admin B: Line taken off/);
});

test('ask, self-approve refused, records changed refused, then approved by a different full admin: each row made, logged and marked done', async () => {
  await suggested();
  await assert.rejects(adminBankRepair(as(OWNER, { reason: '' })), /Say why/);
  const asked = await adminBankRepair(as(OWNER, { reason: 'Nightly bank check of 20 Dec' }));
  assert.ok(asked.waiting && /^F-\d{4}$/.test(asked.no));
  const fix = docs[`${S}/fixes/${asked.no}`];
  assert.deepStrictEqual([fix.kind, fix.label, fix.bps], ['bankRepair', br.LABEL, ['BP-0001']]);
  assert.deepStrictEqual(docs[`${S}/statementLines/${LA}`].payNos, ['P-0105'], 'nothing changes until it is approved');
  await assert.rejects(adminFixDecide(as(OWNER, { no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  await assert.rejects(adminBankRepair(as(OWNER, { reason: 'Again' })), /already waiting/);

  // The records change after it was asked: approving changes nothing and says so.
  docs[`${S}/statementLines/${LC}`].payNos = ['P-0107'];
  await assert.rejects(adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' })), /^Error: The records changed since this was asked: move-.*-P-0103 is no longer OK\. Nothing was changed\. Choose Not accepted/);
  assert.deepStrictEqual([docs[`${S}/statementLines/${LA}`].payNos, docs[`${S}/payments/P-0102`].status, docs[`${S}/fixes/${asked.no}`].status], [['P-0105'], 'confirmed', 'to-check']);
  docs[`${S}/statementLines/${LC}`].payNos = ['P-0106'];
  // A row suggested after it was asked does not count.
  const LE = K('e5');
  docs[`${S}/payments/P-0108`] = conf('P-0108', 'BP-0001', paysL1);
  docs[`${S}/payments/P-0109`] = conf('P-0109', 'BP-0001', paysL1);
  docs[`${S}/statementLines/${LE}`] = line(LE, ['P-0108'], 'BP-0001');
  await adminBankRepairSuggest(as(B, { rows: [{ kind: 'move', payNo: 'P-0109', lineKey: LE, fromPayNo: 'P-0108', toPayNo: 'P-0109', evidence: 'line R75 tied to P-0108, later' }] }));

  const r = (await adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' }))).result;
  assert.deepStrictEqual(r.moved.map((m) => [m.from, m.to, m.notSeen]), [['P-0105', 'P-0101', false], ['P-0106', 'P-0103', true], ['P-0107', 'P-0104', true]]);
  assert.strictEqual(docs[`${S}/bankRepairs/move-${LE}-P-0109`].status, 'open', 'the later row is left for the next check');
  assert.deepStrictEqual([r.undone.map((u) => u.no), r.skipped], [['P-0102'], []]);
  const la = docs[`${S}/statementLines/${LA}`];
  assert.deepStrictEqual([la.payNos, la.bp, la.moved[0].from, la.moved[0].to, la.moved[0].repair, la.moved[0].by], [['P-0101'], 'BP-0001', 'P-0105', 'P-0101', `move-${LA}-P-0101`, 'Owner Person, approved by Admin C']);
  assert.deepStrictEqual(docs[`${S}/statementLines/${LB}`].payNos, ['P-0105'], 'only that one line moves');
  const p = docs[`${S}/payments/P-0102`];
  assert.deepStrictEqual([p.status, p.undonePair, p.undoneBy, docs[`${S}/members/BP-0001`].credit], ['undone', 'P-0101', 'Owner Person, approved by Admin C', 0]);
  assert.match(p.undoneReason, /^Same money as P-0101 \(bank line repair undo-P-0102\)$/);
  assert.strictEqual(docs[`${S}/ledger/pay-P-0102-undo`].amount, -75, 'the ledger gets the undo entry, as Undo on one payment');
  assert.deepStrictEqual(['undo-P-0102', `move-${LA}-P-0101`, `move-${LC}-P-0103`].map((id) => [docs[`${S}/bankRepairs/${id}`].status, docs[`${S}/bankRepairs/${id}`].approvedBy]),
    [['done', 'Admin C'], ['done', 'Admin C'], ['done', 'Admin C']]);
  assert.strictEqual(docs[`${S}/bankRepairs/undo-P-0201`].status, 'open', 'the by-hand row stays');
  const l = logs();
  assert.strictEqual(l.filter((x) => x.action === 'Moved a bank statement line to another payment').length, 3);
  assert.strictEqual(l.filter((x) => x.action === 'Payment undone' && /bank line repair undo-P-0102/.test(x.details)).length, 1);
  assert.match(l.find((x) => x.action === 'Repair: bank lines moved and undone').details, /3 bank lines moved \(P-0105 to P-0101, P-0106 to P-0103, P-0107 to P-0104\); 1 payment undone \(P-0102\); now not seen in the bank: P-0106, P-0107/);
  // The nightly list: P-0101, P-0103 and P-0104 are seen now, P-0102 is undone; P-0106 and P-0107 are not seen (as the log said).
  const d = { payments: pick('payments'), deposits: [], statementLines: pick('statementLines'), statements: docs[`${S}/stats/statements`].list };
  assert.deepStrictEqual(notSeenInBank(d, NOW).payments.map((x) => x.no), ['P-0106', 'P-0107', 'P-0109', 'P-0201']);
});

test('robot slips of the bank list: only those confirmed payments; a read saves only robotRead; any other confirmed payment is refused', async () => {
  const q = await asRobot('adminRobotBankQueue', {});
  assert.strictEqual(q.status, 200, JSON.stringify(q.body));
  assert.deepStrictEqual(q.body.result.payments.map((p) => p.no), ['P-0101', 'P-0102', 'P-0103', 'P-0104', 'P-0201']);
  assert.match(q.body.result.payments[0].proofs[0].url, /^https:\/\/files\.test\.local\/.*P-0101/);
  assert.ok(!/Made|Invented|Owner Person/.test(JSON.stringify(q.body.result)), 'no names');
  const before = structuredClone(docs[`${S}/payments/P-0101`]);
  const s = await asRobot('adminRobotSuggest', { kind: 'payment', no: 'P-0101', fields: { amount: 75, date: day(10), reference: 'BP0001' }, confidence: 'high' });
  assert.strictEqual(s.status, 200, JSON.stringify(s.body));
  const { robotRead, ...rest } = docs[`${S}/payments/P-0101`];
  assert.deepStrictEqual(rest, before, 'nothing else on the confirmed payment changes');
  assert.deepStrictEqual([robotRead.amount, robotRead.robot], [75, true]);
  // P-0105 is confirmed but has bank lines: not on the list, so its slip is neither served nor read.
  const no = await asRobot('adminRobotSuggest', { kind: 'payment', no: 'P-0105', fields: { amount: 75 } });
  assert.match(no.body.error.message, /not on the "Confirmed payments seen in the bank" list/);
  assert.strictEqual(docs[`${S}/payments/P-0105`].robotRead, undefined);
  assert.strictEqual((await asRobot('adminFileLink', { path: docs[`${S}/payments/P-0105`].file })).status, 403, 'no general file access');
  assert.ok(!q.body.result.payments.some((p) => p.no === 'P-0105'));
});

test('the repair is a second-admin fix on both sites, and the robot may only suggest and read the bank list', () => {
  assert.ok(TWO_ADMIN_FIXES.includes('bankRepair') && SITE_FIXES.includes('bankRepair') && fixKinds().includes('bankRepair'));
  assert.ok(robot.robotMay('adminBankRepairSuggest') && robot.robotMay('adminRobotBankQueue'));
  for (const fn of ['adminBankRepair', 'adminBankRepairDrop', 'adminFixDecide', 'adminFileLink']) assert.ok(!robot.robotMay(fn), fn);
});

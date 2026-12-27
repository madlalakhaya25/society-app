// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.107.0 (WO-13), "Close a month", through the app's own calls and the small in-memory store, whose saves meet the same guard as the real
// one (memdb.mjs): when a month may be closed, who may, what a closed month refuses and what it never stands in the way of, re-opening,
// a longer statement over a closed one, and the nightly check that says it moved. All of it is invented.
import test from 'node:test';
import assert from 'node:assert';
import { as, at, bank, call, CASH, eft, entry, FROM, kase, member, pay, S, SID, ST, store, tie, TO } from './cases/build.mjs';
import '../../supabase/functions/api/lib/app.js'; // every kind and fix is registered
import * as admin from '../../supabase/functions/api/lib/admin.js';
import * as cash from '../../supabase/functions/api/lib/money.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { CLOSED, CONFIRM_DO, closedGuard, movedSides, namedIn } from '../../supabase/functions/api/lib/closemonth.js';
import { askFix, adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { moneyChecks } from '../../supabase/functions/api/lib/nightcheck.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { autoTie } from '../../supabase/functions/api/lib/adminbankgap.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';

const api = { ...admin, ...cash, adminFixDecide };
const go = (fn, who, data = {}) => api[fn](as(who, data));
const robot = (fn, data = {}) => api[fn]({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true, uid: 'robot' } }, data: { sid: SID, ...data } });
const errOf = (p) => p.then(() => 'no error', (e) => e.message);
const shut = async (p, words = CLOSED) => assert.strictEqual(await errOf(p), words);
const clock = (t, now = '2026-12-12T08:00:00Z') => t.mock.timers.enable({ apis: ['Date'], now: Date.parse(now) });
const BP = ['BP-9001', 'BP-9002', 'BP-9003'];

/**
 * November: two payments on their lines, and R30 on the bank that waits for a check (P-9004, recorded from its line). December: a longer
 * statement from the same first day, with one line of its own (R75 of BP-9003) and its payment that waits (P-9005).
 */
function world(more = {}) {
  const b = bank([['2026-11-10', eft(BP[0]), 75], ['2026-11-12', eft(BP[1]), 75], ['2026-11-14', CASH, 30], ...(more.rows || [])]), [a, c, d] = b.lines;
  const ps = [pay(9001, BP[0], 75, '2026-11-10'), pay(9002, BP[1], 75, '2026-11-12'), pay(9004, BP[2], 30, '2026-11-14', { status: 'to-check', recordedBy: 'one@test.local' }), pay(9005, BP[2], 75, '2026-12-03', { status: 'to-check', recordedBy: 'one@test.local' }), ...(more.payments || [])];
  const paid = (no) => ({ paid: ['L-9001'], credit: 0, reg: false, took: { 'L-9001': 75 }, no });
  ps[0].applied = paid(); ps[1].applied = paid();
  const docs = store(kase({ ...b, members: BP.map((x, i) => member(x, i < 2 ? { calls: { 'L-9001': 'paid' } } : {})), calls: [call(9001, '2026-11-08', { paidCount: 2, collected: 150 })], payments: ps,
    ties: [tie(a, ['P-9001']), tie(c, ['P-9002']), tie(d, ['P-9004']), ...(more.ties || (() => []))(b.lines)] }), more.society);
  return { docs, lines: b.lines, close: b.statement.closing };
}
/** The longer statement, saved as an admin uploads it: every line of November again, and one of December. */
const december = (w) => { const l = { d: '2026-12-03', desc: eft(BP[2]), in: 75, out: 0, fee: 0, bal: w.close + 75 }; return { key: lineKey(l), id: `${FROM}_2026-12-10`, statement: { from: FROM, to: '2026-12-10', opening: 1000, closing: w.close + 75, issues: [], lines: [...w.lines.map(({ key, ...x }) => x), l] } }; };
/** Asked by the super admin, approved by a different full admin. */
async function closed(id = ST) { const r = await go('adminCloseMonth', 'super', { id }); await go('adminFixDecide', 'two', { no: r.no, decision: 'confirmed' }); return r; }
const page = async (who = 'super', id = ST) => (await go('adminBankGap', who, { id })).gap;

test('it can be closed only when its last day is over in South Africa', async (t) => {
  clock(t, `${TO}T21:30:00Z`); // 23:30 on its last day
  world();
  assert.strictEqual(await errOf(go('adminCloseMonth', 'super', { id: ST })), 'It cannot be closed yet: its last day is not over, so more money can still come in. Close it from tomorrow.');
  assert.match((await page()).close.why, /its last day is not over/, 'the page says so too');
  t.mock.timers.setTime(Date.parse(`${TO}T22:30:00Z`)); // 00:30 the next day
  assert.ok((await go('adminCloseMonth', 'super', { id: ST })).no);
});

test('it may be closed only when both sides are R50 or less, its lines were kept, it adds up, and nothing about it waits', async (t) => {
  clock(t);
  const ask = () => errOf(go('adminCloseMonth', 'super', { id: ST }));
  let w = world({ rows: [['2026-11-20', 'PAYMENT RECEIVED SOMEONE INVENTED', 20.01]] });
  assert.strictEqual(await ask(), 'It cannot be closed yet: R50.01 and R0.00 must each be R50 or less.');
  assert.strictEqual((await page()).close.why, await ask(), 'the page says the same');
  w = world({ payments: [pay(9007, BP[2], 75, '2026-11-20')] });
  assert.strictEqual(await ask(), 'It cannot be closed yet: R30.00 and R75.00 must each be R50 or less.', 'R30 and R75, never R45');
  w = world(); w.docs[`${S}/bankStatements/${ST}`].keys = []; assert.match(await ask(), /the lines of this statement were not kept/);
  w = world(); delete w.docs[`${S}/bankLines/${w.lines[1].key}`]; assert.match(await ask(), /the lines of this statement were not kept/);
  w = world(); w.docs[`${S}/stats/statements`].list[0].closing += 10; assert.match(await ask(), /do not add up to its closing balance/);
  w = world(); assert.strictEqual(await errOf(go('adminCloseMonth', 'super', { id: '2026-01-01_2026-01-31' })), 'That statement is not saved.');
  assert.match(await errOf(go('adminCloseMonth', 'super', { id: 'x' })), /Unknown statement/);
  // A line change that waits, and a proposal; one about another month's payment is not counted.
  const one = { email: 'one@test.local', name: 'Admin one', role: 'full' };
  await askFix(SID, one, { kind: 'undoPayment', data: { no: 'P-9005' }, key: 'P-9005', summary: 'x', reason: 'invented' });
  assert.strictEqual((await page()).close.why, '', 'P-9005 is in December');
  await askFix(SID, one, { kind: 'undoPayment', data: { no: 'P-9001' }, key: 'P-9001', summary: 'x', reason: 'invented' });
  assert.match(await ask(), /^It cannot be closed yet: 1 change to this month still waits for approval\. Approve it or turn it down first/);
  w.docs[`${S}/proposals/Q-0001`] = { no: 'Q-0001', kind: 'setMethod', status: 'proposed', payNo: 'P-9002', slots: ['P-9002'], createdAt: new Date() };
  assert.match(await ask(), /: 2 changes to this month still wait for approval\. Approve them or turn them down first/);
});

test('a super admin asks and a different full admin approves: never one person, also with "Super admin confirms alone" on; never Claude', async (t) => {
  clock(t);
  const { docs } = world({ society: { superAlone: { on: true, by: 'x', at: at('2026-11-01') } } });
  docs[`${S}/admins/super@test.local`].notMember = true;
  assert.match(await errOf(go('adminCloseMonth', 'one', { id: ST })), /super admin/i);
  assert.match(await errOf(robot('adminCloseMonth', { id: ST })), /super admin|robot/i);
  assert.deepStrictEqual((({ state, why, may, wait }) => ({ state, why, may, wait }))((await page()).close), { state: 'open', why: '', may: true, wait: null });
  assert.strictEqual((await page('one')).close.may, false);
  const r = await go('adminCloseMonth', 'super', { id: ST }), f = docs[`${S}/fixes/${r.no}`];
  assert.deepStrictEqual([r.waiting, f.kind, f.summary, f.status], [true, 'closeMonth', 'Close 1 Nov to 30 Nov 2026: the bank has R30.00 more, the app has R0.00 more', 'to-check']);
  assert.ok(!docs[`${S}/bankStatements/${ST}`].closed, 'asking closes nothing');
  assert.match(await errOf(go('adminCloseMonth', 'super', { id: ST })), /already waiting/);
  await assert.rejects(go('adminFixDecide', 'super', { no: r.no, decision: 'confirmed' }), /You asked for this yourself/);
  assert.match(await errOf(robot('adminFixDecide', { no: r.no, decision: 'confirmed' })), /Claude|robot/);
  const who = async (x) => { const { wait } = (await page(x)).close; return [wait.no, wait.kind, wait.mine, wait.may]; };
  assert.deepStrictEqual([await who('super'), await who('two')], [[r.no, 'closeMonth', true, false], [r.no, 'closeMonth', false, true]]);
  await go('adminFixDecide', 'two', { no: r.no, decision: 'confirmed' });
  const st = docs[`${S}/bankStatements/${ST}`];
  assert.deepStrictEqual(st.closed, { by: 'Admin two', byEmail: 'two@test.local', askedBy: 'Admin super', askedByEmail: 'super@test.local', fix: r.no, at: new Date(), sides: { bankMore: 3000, appMore: 0 } });
  assert.deepStrictEqual(st.closes, [{ what: 'closed', ...st.closed }]);
  const logs = Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && /^Month /.test(d.action)).map(([, d]) => [d.action, d.details]);
  assert.deepStrictEqual(logs, [['Month closed', '2026-11-01 to 2026-11-30: the bank has R30.00 more, the app has R0.00 more. 3 bank lines are locked']]);
  const c = (await page()).close;
  assert.deepStrictEqual([c.state, c.may, c.moved, c.alone, c.closed.by, c.closed.askedBy], ['closed', true, false, false, 'Admin two', 'Admin super']);
  assert.doesNotMatch(JSON.stringify(c), /@test\.local/, 'never an email');
  assert.deepStrictEqual((await robot('adminBankGap', { id: ST })).gap.close, { state: 'closed' });
  assert.strictEqual(await errOf(go('adminCloseMonth', 'super', { id: ST })), 'This month is closed already.');
});

test('the two sides are worked out again inside the approval, and once more after it: what was saved meanwhile stops the close', async (t) => {
  clock(t);
  let { docs } = world(), r = await go('adminCloseMonth', 'super', { id: ST });
  const p = pay(9008, BP[2], 75, '2026-11-20'); docs[`${S}/payments/P-9008`] = p; docs[`${S}/ledger/pay-P-9008`] = entry(p);
  assert.match(await errOf(go('adminFixDecide', 'two', { no: r.no, decision: 'confirmed' })), /R30\.00 and R75\.00 must each be R50 or less/);
  assert.ok(!docs[`${S}/bankStatements/${ST}`].closed);
  ({ docs } = world()); r = await go('adminCloseMonth', 'super', { id: ST });
  // Saved between the sums and the lock: the close is taken off again.
  const real = env.db; let done = false;
  env.db = { ...real, runTransaction: async (fn) => { const x = await real.runTransaction(fn); if (!done && docs[`${S}/stats/closedMonths`]) { done = true; docs[`${S}/payments/P-9008`] = p; docs[`${S}/ledger/pay-P-9008`] = entry(p); } return x; } };
  assert.match(await errOf(go('adminFixDecide', 'two', { no: r.no, decision: 'confirmed' })), /saved while it was being closed, so it was not closed/);
  assert.deepStrictEqual([docs[`${S}/bankStatements/${ST}`].closed, docs[`${S}/bankStatements/${ST}`].closes, docs[`${S}/stats/closedMonths`].list, Object.keys(docs).filter((k) => k.includes('/monthLocks/'))], [null, [], [], []]);
});

test('a closed month refuses every change to its lines, its payments and either side, with the exact words, and nothing is saved', async (t) => {
  clock(t);
  const { docs, lines: [a, c, d, n, f, g] } = world({ rows: [['2026-11-16', 'INTEREST INVENTED', 5], ['2026-11-17', 'PAYMENT RECEIVED NOBODY INVENTED', 5], ['2026-11-18', 'PAYMENT RECEIVED NOBODY INVENTED', 5]], ties: (l) => [{ key: l[3].key, d: l[3].d, desc: l[3].desc, amount: 5, payNos: [], note: 'Interest, invented', by: 'Admin one' }] });
  const w = { lines: [a, c, d, n, f, g], close: docs[`${S}/bankStatements/${ST}`].closing };
  docs[`${S}/others/M-0001`] = { no: 'M-0001', dir: 'in', amount: 10, day: '2026-11-15', kind: 'other', status: 'to-check', recordedBy: 'one@test.local', by: 'Admin one', details: 'invented' };
  docs[`${S}/payments/P-9012`] = pay(9012, BP[2], 5, '2026-11-17', { status: 'to-check', file: 'x/slip.jpg', source: 'member' });
  docs[`${S}/deposits/dep1`] = { id: 'dep1', ref: 'INVENTED', date: d.d, amount: 30, status: 'open' }; // typed by hand long ago: known by its day and amount
  await closed();
  const was = structuredClone(docs), one = { email: 'one@test.local', name: 'Admin one', role: 'full' };
  await shut(go('adminSaveBankLines', 'one', { statement: { from: FROM, to: TO, opening: 1000, closing: w.close, issues: [], lines: w.lines.map(({ key, ...x }) => x) } }));
  await shut(go('adminTiePutBack', 'one', { key: a.key }));
  await shut(go('adminTieAsk', 'one', { ties: [{ keys: [d.key], payNos: ['P-9005'] }], reason: 'invented' }));
  await shut(go('adminSettleLines', 'one', { lines: [{ key: f.key, d: f.d, desc: f.desc, amount: 5, note: 'invented note' }] }));
  await shut(go('adminBankPark', 'one', { key: f.key, note: 'invented note' }));
  await shut(go('adminRecordFromStatement', 'one', { bp: BP[2], amount: 5, date: f.d, line: f.desc, amounts: [5, f.bal], key: f.key, fee: 0, allowDup: true }));
  await shut(go('adminBankGroup', 'one', { keys: [f.key, g.key], bp: BP[2], allowDup: true }));
  await shut(go('adminLineIsPayment', 'one', { key: f.key, no: 'P-9012' }));
  await shut(go('adminDepositAssign', 'one', { id: 'dep1', ignore: true, reason: 'invented reason' }));
  await shut(go('adminSettleLines', 'one', { undo: n.key }));
  await shut(go('adminUndoPayment', 'one', { no: 'P-9001', reason: 'invented' }));
  await shut(go('adminMoveBankLine', 'super', { from: 'P-9001', to: 'P-9005', reason: 'invented' }));
  await shut(go('adminFixPaidDate', 'super', { no: 'P-9001', paidOn: '2026-11-11', reason: 'invented' }));
  await shut(go('adminOtherAdd', 'one', { dir: 'in', amount: 10, day: '2026-11-20', reason: 'invented money', bankRef: 'INVENTED REF' }));
  await shut(go('adminOtherDecide', 'two', { no: 'M-0001', decision: 'confirmed' }));
  await shut(go('adminDecidePayment', 'two', { no: 'P-9004', decision: 'rejected', note: 'Not received' }));
  await shut(go('adminDecidePayment', 'two', { no: 'P-9004', decision: 'confirmed' }), `${CLOSED} ${CONFIRM_DO}`);
  // P-9012 only looks like a line of the month (nothing ties it): it is not confirmed, but it may be turned down (below).
  await shut(go('adminDecidePayment', 'two', { no: 'P-9012', decision: 'confirmed', lineKey: f.key }), `${CLOSED} ${CONFIRM_DO}`);
  // Asked before the close, or made in another way: the approval meets the same guard.
  for (const [kind, data] of [['undoPayment', { no: 'P-9001' }], ['tieLines', { ties: [{ keys: [d.key], payNos: ['P-9005'] }] }], ['moveLine', { from: 'P-9001', to: 'P-9005' }]]) {
    docs[`${S}/fixes/F-0900`] = { no: 'F-0900', kind, data, key: 'x', summary: 'x', reason: 'invented', status: 'to-check', askedBy: 'Admin one', askedByEmail: 'one@test.local', at: new Date() };
    await shut(go('adminFixDecide', 'two', { no: 'F-0900', decision: 'confirmed' }));
    delete docs[`${S}/fixes/F-0900`];
  }
  await shut(askFix(SID, one, { kind: 'undoPayment', data: { no: 'P-9002' }, key: 'P-9002', summary: 'x', reason: 'invented' }));
  assert.strictEqual((await autoTie(SID)).tied, 0);
  const money = (o) => Object.fromEntries(Object.entries(o).filter(([p]) => /\/(payments|ledger|statementLines|bankLines|deposits|others|bankStatements|members)\//.test(p)));
  assert.deepStrictEqual(money(docs), money(was), 'nothing was saved');
  await go('adminDecidePayment', 'two', { no: 'P-9012', decision: 'rejected', note: 'Not received' });
  assert.deepStrictEqual([docs[`${S}/payments/P-9012`].status, (await page()).close.moved], ['rejected', false]);
});

test('a longer statement over a closed one is saved and works; only the closed lines are locked, on both pages', async (t) => {
  clock(t);
  const w = world(), { docs, lines: [a, , d] } = w, dec = december(w);
  await closed();
  const r = await go('adminSaveBankLines', 'one', { statement: dec.statement });
  assert.deepStrictEqual([r.id, r.lines], [dec.id, 4]);
  const g = await page('super', dec.id), rows = g.groups.flatMap((x) => x.rows), row = (k) => rows.find((x) => x.keys.includes(k));
  assert.deepStrictEqual([row(d.key).shut, row(dec.key).shut, g.close.state], ['1 Nov to 30 Nov 2026', undefined, 'open']);
  await shut(go('adminTiePutBack', 'one', { key: a.key }));
  // Its own line: the waiting payment is confirmed with it, the member's money counts, and it can be noted, tied and put back.
  await go('adminDecidePayment', 'two', { no: 'P-9005', decision: 'confirmed', lineKey: dec.key });
  assert.deepStrictEqual([docs[`${S}/payments/P-9005`].status, docs[`${S}/members/${BP[2]}`].calls['L-9001'], docs[`${S}/statementLines/${dec.key}`].payNos], ['confirmed', 'paid', ['P-9005']]);
  await go('adminTiePutBack', 'one', { key: dec.key });
  assert.ok(!docs[`${S}/statementLines/${dec.key}`]);
  assert.strictEqual((await page()).close.moved, false, 'November did not move');
  // It closes too, on its own.
  assert.match((await page('super', dec.id)).close.why, /must each be R50 or less|^$/);
});

test('never in the way of a family or of support: a payout, credit used, a new payment, a slip, rejecting one that is not on a closed line', async (t) => {
  clock(t);
  const { docs } = world();
  await closed();
  await env.db.doc(`${S}/ledger/pay-C-0001-1`).create({ id: 'pay-C-0001-1', dir: 'out', kind: 'payout', amount: 1000, day: '2026-11-20', ref: 'C-0001' });
  await env.db.doc(`${S}/ledger/ref-BP-9001`).create({ id: 'ref-BP-9001', dir: 'out', kind: 'refund', amount: 10, day: '2026-11-20', ref: 'BP-9001' });
  await env.db.doc(`${S}/members/${BP[2]}`).update({ calls: { 'L-9001': 'credit' }, onHold: null });
  await env.db.doc(`${S}/payments/P-9009`).create(pay(9009, BP[2], 75, '2026-11-20', { status: 'to-check' }));
  await env.db.doc(`${S}/payments/P-9001`).update({ file: 'x/slip.jpg', checked: true });
  await go('adminDecidePayment', 'two', { no: 'P-9005', decision: 'rejected', note: 'Not received' });
  assert.strictEqual(docs[`${S}/payments/P-9005`].status, 'rejected');
  // Dated in the closed month, on no closed line: it is the member's support, so it is confirmed. The night then says that the month moved.
  await go('adminDecidePayment', 'two', { no: 'P-9009', decision: 'confirmed', noLineWhy: 'Paid into the old account, invented' });
  assert.strictEqual(docs[`${S}/payments/P-9009`].status, 'confirmed');
  assert.strictEqual((await page()).close.moved, true);
  const all = (c) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${c}/`)).map(([p, x]) => ({ id: p.split('/').pop(), ...x }));
  const night = moneyChecks({ society: docs[S], ledger: all('ledger').filter((e) => e.kind === 'payment'), bankStatements: all('bankStatements'), bankLines: all('bankLines'), statementLines: all('statementLines'), deposits: [], payments: all('payments'), members: all('members') }).checks.find((c) => c.id === 'closed');
  assert.deepStrictEqual([night.status, night.items, night.note.slice(0, 15)], ['fail', ['The month 1 Nov to 30 Nov was closed at R30.00 and R0.00; now it is R30.00 and R75.00.'], '1 closed month.']);
});

test('re-opening: a super admin with a reason, a different full admin, never Claude; then everything works again, and it stays in the history', async (t) => {
  clock(t);
  const { docs, lines: [a] } = world({ society: { superAlone: { on: true, by: 'x', at: at('2026-11-01') } } });
  docs[`${S}/admins/super@test.local`].notMember = true;
  assert.strictEqual(await errOf(go('adminReopenMonth', 'super', { id: ST, reason: 'invented' })), 'This month is not closed.');
  await closed();
  assert.match(await errOf(go('adminReopenMonth', 'one', { id: ST, reason: 'invented' })), /super admin/i);
  assert.match(await errOf(robot('adminReopenMonth', { id: ST, reason: 'invented' })), /super admin|robot/i);
  assert.match(await errOf(go('adminReopenMonth', 'super', { id: ST, reason: '' })), /why|reason/i);
  const r = await go('adminReopenMonth', 'super', { id: ST, reason: 'A slip came in late' });
  await assert.rejects(go('adminFixDecide', 'super', { no: r.no, decision: 'confirmed' }), /You asked for this yourself/);
  await shut(go('adminTiePutBack', 'one', { key: a.key }));
  assert.deepStrictEqual((({ kind, reason }) => [kind, reason])((await page('two')).close.wait), ['reopenMonth', 'A slip came in late']);
  await go('adminFixDecide', 'two', { no: r.no, decision: 'confirmed' });
  const st = docs[`${S}/bankStatements/${ST}`];
  assert.deepStrictEqual([st.closed, st.closes.map((x) => [x.what, x.by, x.askedBy, x.why])], [null, [['closed', 'Admin two', 'Admin super', undefined], ['opened', 'Admin two', 'Admin super', 'A slip came in late']]]);
  assert.deepStrictEqual([docs[`${S}/stats/closedMonths`].list, Object.keys(docs).filter((k) => k.includes('/monthLocks/'))], [[], []]);
  await go('adminTiePutBack', 'one', { key: a.key });
  assert.ok(!docs[`${S}/statementLines/${a.key}`]);
  // Saved again: the history stays with it.
  const l = Object.entries(docs).filter(([p]) => p.startsWith(`${S}/bankLines/`)).map(([, x]) => x).sort((x, y) => (x.d < y.d ? -1 : 1)).map(({ d, desc, in: i, out, fee, bal }) => ({ d, desc, in: i, out, fee, bal }));
  await go('adminSaveBankLines', 'one', { statement: { from: FROM, to: TO, opening: 1000, closing: st.closing, issues: [], lines: l } });
  assert.strictEqual(docs[`${S}/bankStatements/${ST}`].closes.length, 2);
});

test('two closed in a row while "Super admin confirms alone" is on: a super admin sees the suggestion, and the app never switches it', async (t) => {
  clock(t);
  const w = world({ society: { superAlone: { on: true, by: 'x', at: at('2026-11-01') } } }), { docs } = w, dec = december(w);
  docs[`${S}/admins/super@test.local`].notMember = true;
  await closed(); assert.strictEqual((await page()).close.alone, false, 'one statement');
  await go('adminSaveBankLines', 'one', { statement: dec.statement });
  assert.strictEqual((await page()).close.alone, false, 'the newest is open');
  await go('adminDecidePayment', 'two', { no: 'P-9005', decision: 'confirmed', lineKey: dec.key });
  await closed(dec.id);
  assert.deepStrictEqual([(await page()).close.alone, (await page('two')).close.alone, docs[S].superAlone.on], [true, false, true]);
  docs[S].superAlone.on = false;
  assert.strictEqual((await page()).close.alone, false);
});

test('the guard by itself: what it looks at, what it lets go, and it refuses when it cannot read what a closed month holds', async () => {
  const lock = { id: ST, from: FROM, to: TO, keys: ['L00000000000000a1'], deps: ['dep1'], sums: ['2026-11-10|7500'], nos: ['P-9001', 'M-0002'], waits: ['P-9007'], dated: ['P-9006'] };
  const ix = { list: [{ id: ST, from: FROM, to: TO, lock: 'k1' }] };
  const at1 = (coll, id) => `${S}/${coll}/${id}`;
  let n = 0;
  const tries = async (saved, w, l = lock) => { const key = `t${++n}`, docs = { [at1('stats', 'closedMonths')]: { list: [{ ...ix.list[0], lock: key }] }, ...(l ? { [at1('monthLocks', key)]: l } : {}), ...saved }, ws = [].concat(w); if (!closedGuard.touches(ws)) return 'free'; return closedGuard.check(ws, async (ps) => ps.map((p) => docs[p] ?? null)).then(() => 'ok', (e) => (e.message.startsWith(CLOSED) ? 'shut' : e.message)); };
  const upd = (coll, id, data) => ({ op: 'update', path: at1(coll, id), data }), P1 = { [at1('payments', 'P-9001')]: { status: 'confirmed', amount: 75, paidOn: '2026-11-10' }, [at1('payments', 'P-9006')]: { status: 'confirmed' } };
  const say = async (list) => { for (const [want, what, saved, w] of list) assert.strictEqual(await tries(saved, w), want, what); };
  await say([
    ['free', 'a new payment', {}, { op: 'create', path: at1('payments', 'P-9100'), data: { status: 'to-check', paidOn: '2026-11-10' } }],
    ['free', 'a member', {}, upd('members', 'BP-9001', { credit: 5 })],
    ['free', 'a slip on a payment', P1, upd('payments', 'P-9001', { file: 'x' })],
    ['free', 'a family payout', {}, { op: 'create', path: at1('ledger', 'x'), data: { kind: 'payout', day: '2026-11-20', dir: 'out' } }],
    ['ok', 'the same amount again', P1, upd('payments', 'P-9001', { amount: 75 })],
    ['shut', 'the amount', P1, upd('payments', 'P-9001', { amount: 80 })],
    ['ok', 'a payment that waits and only looks like its line: turned down', { [at1('payments', 'P-9007')]: { status: 'to-check' } }, upd('payments', 'P-9007', { status: 'rejected' })],
    ['shut', 'the same one confirmed', { [at1('payments', 'P-9007')]: { status: 'to-check' } }, upd('payments', 'P-9007', { status: 'confirmed' })],
    ['ok', 'a payment of another month', {}, upd('payments', 'P-9200', { status: 'undone' })],
    ['shut', 'the undo entry of its payment, dated today', {}, { op: 'create', path: at1('ledger', 'pay-P-9001-undo'), data: { kind: 'payment', ref: 'P-9001', day: '2026-12-12', amount: -75 } }],
    ['shut', 'a paid date moved into it', {}, { op: 'create', path: at1('ledger', 'c'), data: { kind: 'correction', ref: 'P-9200', day: '2026-11-20' } }],
    ['ok', 'a payment confirmed later, dated in it', {}, { op: 'create', path: at1('ledger', 'pay-P-9300'), data: { kind: 'payment', ref: 'P-9300', day: '2026-11-20' } }],
    ['ok', 'money booked from a line of another statement', {}, { op: 'create', path: at1('ledger', 'oth-M-9'), data: { kind: 'fees', ref: 'M-0009', day: '2026-12-02', lines: ['L00000000000000b2'] } }],
    ['shut', 'money booked from its line', {}, { op: 'create', path: at1('ledger', 'oth-M-9'), data: { kind: 'fees', ref: 'M-0009', day: '2026-11-12', lines: ['L00000000000000a1'] } }],
    ['shut', 'a tie on its line', {}, { op: 'set', path: at1('statementLines', 'L00000000000000a1'), data: { payNos: ['P-9200'] } }],
    ['shut', 'its payment tied to another line', {}, { op: 'set', path: at1('statementLines', 'L00000000000000b2'), data: { payNos: ['P-9001'] } }],
    ['shut', 'a payment dated in it loses its line elsewhere', { ...P1, [at1('statementLines', 'L00000000000000b2')]: { payNos: ['P-9006'] } }, { op: 'delete', path: at1('statementLines', 'L00000000000000b2') }],
    ['ok', 'unless it is undone in the same save', { ...P1, [at1('statementLines', 'L00000000000000b2')]: { payNos: ['P-9006'] } }, [{ op: 'delete', path: at1('statementLines', 'L00000000000000b2') }, upd('payments', 'P-9006', { status: 'undone' })]],
    ['ok', 'a suggestion taken off its line', { [at1('bankLines', 'L00000000000000a1')]: { in: 75, suggest: { payNos: [] } } }, upd('bankLines', 'L00000000000000a1', { suggest: null })],
    ['shut', 'its line parked', { [at1('bankLines', 'L00000000000000a1')]: { in: 75 } }, upd('bankLines', 'L00000000000000a1', { park: { note: 'x' } })],
    ['ok', 'its line saved again as it is', { [at1('bankLines', 'L00000000000000a1')]: { in: 75, d: '2026-11-10' } }, { op: 'set', path: at1('bankLines', 'L00000000000000a1'), data: { d: '2026-11-10', in: 75 } }],
    ['shut', 'a deposit of its line, typed by hand', {}, { op: 'create', path: at1('deposits', 'd9'), data: { date: '2026-11-10', amount: 75, status: 'assigned', payNo: 'P-9200' } }],
    ['ok', 'a deposit of another day', {}, { op: 'create', path: at1('deposits', 'd9'), data: { date: '2026-12-02', amount: 75, status: 'assigned', payNo: 'P-9200' } }],
    ['shut', 'its statement', {}, upd('bankStatements', ST, { closing: 5 })],
    ['ok', 'another statement', {}, upd('bankStatements', '2026-11-01_2026-12-10', { closing: 5 })],
    ['shut', 'its balances', { [at1('stats', 'statements')]: { list: [{ from: FROM, to: TO, closing: 1 }] } }, { op: 'set', path: at1('stats', 'statements'), data: { list: [{ from: FROM, to: TO, closing: 2 }] } }],
    ['ok', 'the balances of a newer one', { [at1('stats', 'statements')]: { list: [{ from: FROM, to: TO, closing: 1 }] } }, { op: 'set', path: at1('stats', 'statements'), data: { list: [{ closing: 1, to: TO, from: FROM }, { from: FROM, to: '2026-12-10', closing: 2 }] } }],
    ['shut', 'other money dated in it, waiting to be confirmed', {}, { op: 'create', path: at1('others', 'M-0009'), data: { day: '2026-11-20', status: 'to-check' } }],
    ['shut', 'its other money undone', { [at1('others', 'M-0002')]: { status: 'confirmed' } }, upd('others', 'M-0002', { status: 'undone' })],
  ]);
  assert.match(await tries({}, upd('payments', 'P-9001', { amount: 80 }), null), /could not be read, so nothing was changed/);
  assert.deepStrictEqual([movedSides({ bankMore: 100, appMore: 0 }, { bankMore: 101, appMore: 0 }), movedSides({ bankMore: 100, appMore: 0 }, { bankMore: 100, appMore: 2 })], [false, true], '2 cents or more');
  assert.deepStrictEqual(namedIn({ no: 'P-9001', reason: 'like P-9002', rows: ['x|undo|P-9003|P-9004'], ties: [{ keys: ['L00000000000000a1'] }] }), ['P-9001', 'P-9003', 'L00000000000000a1']);
});

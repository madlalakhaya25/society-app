// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.100.0: the app adds each cash deposit fee (R5, kept by the society) to the ledger by itself (cashfees.js, admincashfee.js). Which fee
// is kept on which line; one entry for each deposit and never two; a change is one more entry, nothing is edited; off until a super
// admin switches it on; and Bank and fixes still adds up to the gap to the cent. With the small in-memory store. All data is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import { cashFeePlan, feeCounts } from '../../supabase/functions/api/lib/cashfees.js';
import { cashFeeSync, cashFeesOn } from '../../supabase/functions/api/lib/admincashfee.js';
import { adminCashFees, adminSetCashFees } from '../../supabase/functions/api/lib/adminsuper.js';
import { adminTiePutBack } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminLedger } from '../../supabase/functions/api/lib/money.js';
import { runMoneyCheck } from '../../supabase/functions/api/lib/nightcheck.js';
import { bankGap } from '../../supabase/functions/api/lib/bankgap.js';
import { MOVE_CASH_EXTRA } from '../../supabase/functions/api/lib/linemove.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import { byMonth, cashFeesIn, otherMoney, logKind } from '../../web/admin/adminnav.js';
import { centsOf } from '../../web/admin/bankcsv.js';

const CASH = 'CASH DEPOSIT INVENTEDTOWN', EFT = 'PAYMENT RECEIVED INVENTED';
let bal = 100000;
/** A saved bank line, a tie on it, a confirmed payment. */
const line = (d, amount, desc = CASH, more = {}) => { bal += Math.round(amount * 100); const l = { d, desc, in: amount, out: 0, fee: 0, bal: bal / 100 }; return { ...l, key: lineKey(l), ...more }; };
const tie = (l, payNos, more = {}) => ({ key: l.key, d: l.d, amount: l.in, payNos, how: 'admins', ...more });
const pay = (no, amount, more = {}) => ({ no, bp: 'BP-0001', amount, paidOn: '2026-12-05', status: 'confirmed', method: 'Cash deposit', ...more });
const plan = (w) => cashFeePlan(w);
const fees = (w) => plan(w).fees.map((f) => f.amount);
/** The entries after the plan was saved. */
const after = (w, entries = w.entries || []) => entries.concat(plan({ ...w, entries }).add);
const inLedger = (entries) => ledger.cents(entries.filter((e) => e.kind === 'cashFee').reduce((t, e) => t + e.amount, 0));
const one = (amount, payments, desc = CASH, more = {}) => { const l = line('2026-12-05', amount, desc); return { bankLines: [l], statementLines: [tie(l, payments.map((p) => p.no), more)], payments }; };

/* ---------------- which fee ---------------- */

test('R80 for R75 and R70 for R65: the R5, with the line, its day and an id made from the line', () => {
  const w = one(80, [pay('P-0001', 75)]), { add } = plan(w), key = w.bankLines[0].key;
  assert.deepStrictEqual(add, [{ id: `fee-${key}`, dir: 'in', kind: 'cashFee', amount: 5, cents: true, day: '2026-12-05', ref: '', line: key, n: 1, note: 'Cash deposit fee kept by the society, bank line of 5 Dec 2026' }]);
  assert.deepStrictEqual(fees(one(70, [pay('P-0001', 65)])), [5]);
  assert.deepStrictEqual(fees(one(80, [pay('P-0001', 75)], 'ATM DEPOSIT INVENTEDTOWN')), [5]);
  assert.deepStrictEqual(fees(one(77.5, [pay('P-0001', 75)])), [2.5], 'never more than what is left');
  assert.doesNotMatch(JSON.stringify(add), /BP-\d|INVENTED/, 'no BP number and no words of the bank line');
});

test('one deposit in two lines, and one line for two payments: one fee', () => {
  const a = line('2026-12-05', 50), b = line('2026-12-06', 30), P = [pay('P-0001', 75)];
  const w = { bankLines: [a, b], statementLines: [tie(b, ['P-0001']), tie(a, ['P-0001'])], payments: P };
  assert.deepStrictEqual(plan(w).fees, [{ key: a.key, day: '2026-12-05', amount: 5 }]);
  assert.deepStrictEqual(fees(one(155, [pay('P-0001', 75), pay('P-0002', 75, { bp: 'BP-0002' })])), [5]);
  // The deposit gains an earlier line later: the entry stays on the line that has it.
  const second = { bankLines: [a, b], statementLines: [tie(b, ['P-0001'])], payments: [pay('P-0001', 25)] };
  const e = after(second);
  assert.deepStrictEqual(plan({ ...w, entries: e }).add, []);
});

test('no fee: an EFT with R5 more, a line R5 short, nothing left, a line with an EFT line in the same deposit', () => {
  assert.deepStrictEqual(fees(one(80, [pay('P-0001', 75)], EFT)), []);
  assert.deepStrictEqual(fees(one(80, [pay('P-0001', 75)], 'PAYSHAP INVENTED')), [], 'the payment says cash, the line does not');
  assert.deepStrictEqual(fees(one(70, [pay('P-0001', 75)])), []);
  assert.deepStrictEqual(fees(one(75, [pay('P-0001', 75)])), []);
  const a = line('2026-12-05', 80), b = line('2026-12-06', 75, EFT);
  assert.deepStrictEqual(fees({ bankLines: [a, b], statementLines: [tie(a, ['P-0001']), tie(b, ['P-0001'])], payments: [pay('P-0001', 150)] }), []);
});

test('only with a confirmed payment; one that waits holds its money; a note, a free line and a line tied to money by hand have none', () => {
  for (const status of ['to-check', 'undone', 'rejected', 'withdrawn']) assert.deepStrictEqual(fees(one(80, [pay('P-0001', 75, { status })])), [], status);
  assert.deepStrictEqual(fees(one(150, [pay('P-0001', 75), pay('P-0002', 75, { status: 'to-check' })])), [], 'R75 more waits for a check');
  assert.deepStrictEqual(fees(one(155, [pay('P-0001', 75), pay('P-0002', 75, { status: 'to-check' })])), [5]);
  const l = line('2026-12-05', 80), h = line('2026-12-06', 80, CASH, { handTie: { entry: 'crd-BP-0001-1' } });
  assert.deepStrictEqual(fees({ bankLines: [l, h], statementLines: [{ key: l.key, payNos: [], note: 'invented' }], payments: [pay('P-0001', 75)] }), []);
});

test('a deposit recorded from the statement (deposits) counts as a tie, and the same line under both is counted once', () => {
  const l = line('2026-12-05', 80), P = [pay('P-0001', 75)], dep = { id: 'd1', lineKey: l.key, status: 'assigned', payNo: 'P-0001', amount: 80 };
  assert.deepStrictEqual(fees({ bankLines: [l], deposits: [dep], payments: P }), [5]);
  assert.deepStrictEqual(fees({ bankLines: [l], deposits: [dep], statementLines: [tie(l, ['P-0001'])], payments: P }), [5]);
  assert.deepStrictEqual(fees({ bankLines: [l], deposits: [{ ...dep, status: 'open' }], payments: P }), []);
});

test('credit added by hand fills the rest: no fee; R5 more than both: the fee; credit tied to its own line is not on this one', () => {
  const hand = (amount) => [{ bp: 'BP-0001', creditLog: [{ at: new Date('2026-12-06T08:00:00Z'), amount, reason: 'Paid with the last deposit', by: 'Admin one' }] }];
  assert.deepStrictEqual(fees({ ...one(150, [pay('P-0001', 75)]), members: hand(75) }), []);
  assert.deepStrictEqual(fees({ ...one(155, [pay('P-0001', 75)]), members: hand(75) }), [5]);
  assert.deepStrictEqual(fees({ ...one(80, [pay('P-0001', 75)]), members: hand(5) }), [], 'the R5 itself was given back by hand');
  const w = one(80, [pay('P-0001', 75)]), own = line('2026-12-06', 5, CASH, { handTie: { entry: ledger.creditEntryId('BP-0001', Date.parse('2026-12-06T08:00:00Z')) } });
  assert.deepStrictEqual(fees({ ...w, bankLines: [...w.bankLines, own], members: hand(5) }), [5]);
});

test('R10 more: the whole R10 only when two admins moved the payment to the line (keptFee), else R5', () => {
  assert.strictEqual(ledger.CASH_FEE_MAX, MOVE_CASH_EXTRA);
  assert.deepStrictEqual(fees(one(160, [pay('P-0001', 150)], CASH, { keptFee: 10 })), [10]);
  assert.deepStrictEqual(fees(one(160, [pay('P-0001', 150)])), [5]);
});

test('R90 for R75: R5, the rest waits for its top-up; topped up by R10: still R5; topped up by all R15: none', () => {
  const P = pay('P-0001', 75), top = (amount, more) => pay('P-0002', amount, { topUpOf: 'P-0001', ...more });
  const l = line('2026-12-05', 90), w = (payNos, payments) => ({ bankLines: [l], statementLines: [tie(l, payNos)], payments });
  assert.deepStrictEqual(fees(w(['P-0001'], [P])), [5]);
  assert.deepStrictEqual(fees(w(['P-0001', 'P-0002'], [P, top(10)])), [5]);
  assert.deepStrictEqual(fees(w(['P-0001'], [P, top(10)])), [5], 'a top-up with no line of its own (from a slip)');
  assert.deepStrictEqual(fees(w(['P-0001', 'P-0002'], [P, top(15)])), []);
  assert.deepStrictEqual(fees(w(['P-0001'], [P, top(15)])), []);
});

test('the R5 taken as a top-up: no fee; undone later: the fee is added', () => {
  const l = line('2026-12-05', 80), P = pay('P-0001', 75), w = (status) => ({ bankLines: [l], statementLines: [tie(l, ['P-0001', 'P-0002'])], payments: [P, pay('P-0002', 5, { topUpOf: 'P-0001', status })] });
  assert.deepStrictEqual(plan(w('confirmed')).add, []);
  assert.deepStrictEqual(plan(w('undone')).add.map((e) => e.amount), [5]);
});

test('put back or undone: one more entry takes it back; tied again: another; run again: nothing', () => {
  const w = one(80, [pay('P-0001', 75)]), key = w.bankLines[0].key;
  let e = after(w);
  assert.deepStrictEqual(plan({ ...w, entries: e }).add, [], 'nothing changed: nothing to add');
  const undone = { ...w, payments: [pay('P-0001', 75, { status: 'undone' })] }, back = { ...w, statementLines: [] };
  const [b] = plan({ ...back, entries: e }).add;
  assert.deepStrictEqual([b.id, b.amount, b.day, b.undo, b.note], [`fee-${key}-2`, -5, '2026-12-05', true, 'Cash deposit fee taken back, bank line of 5 Dec 2026']);
  e = after(undone, e);
  assert.strictEqual(inLedger(e), 0);
  assert.deepStrictEqual(plan({ ...undone, entries: e }).add, []);
  e = after(w, e);
  assert.deepStrictEqual([e.map((x) => x.id), inLedger(e)], [[`fee-${key}`, `fee-${key}-2`, `fee-${key}-3`], 5]);
  // The amount changes (a payment put right by R2): only the difference.
  assert.deepStrictEqual(plan({ ...w, payments: [pay('P-0001', 77)], entries: e }).add.map((x) => [x.id, x.amount]), [[`fee-${key}-4`, -2]]);
  const chk = ledger.ledgerCheck(e, [], [], { others: [], members: [], bookings: [] });
  assert.deepStrictEqual([chk.missing, chk.wrong, chk.extra], [[], [], []]);
});

test('a fee an admin recorded by hand as other money in is not added again; undone, it is', () => {
  const w = one(80, [pay('P-0001', 75)]), oth = (more = {}) => ({ id: 'oth-M-0001', dir: 'in', kind: 'other', amount: 5, day: '2026-12-07', ref: 'M-0001', ...more });
  assert.deepStrictEqual(plan({ ...w, entries: [oth()] }).add, []);
  assert.deepStrictEqual(plan({ ...w, entries: after(w).concat([oth()]) }).add.map((e) => e.amount), [-5], 'recorded by hand after the app added it');
  for (const no of [oth({ day: '2026-12-09' }), oth({ amount: 6 }), oth({ dir: 'out' }), oth({ line: 'L00000000000000aa' })]) assert.strictEqual(plan({ ...w, entries: [no] }).add.length, 1, JSON.stringify(no));
  assert.strictEqual(plan({ ...w, entries: [oth(), { ...oth({ id: 'oth-M-0001-undo', amount: -5, undo: true, reverses: 'oth-M-0001' }) }] }).add.length, 1);
  // One entry by hand covers one line, not two.
  const x = one(80, [pay('P-0002', 75, { bp: 'BP-0002' })]);
  assert.strictEqual(plan({ bankLines: [...w.bankLines, ...x.bankLines], statementLines: [...w.statementLines, ...x.statementLines], payments: [...w.payments, ...x.payments], entries: [oth()] }).add.length, 1);
});

/* ---------------- the ledger and the screens that add it up ---------------- */

test('the totals: money in on its own line, never members\' money; the ledger check knows a wrong one', () => {
  const w = one(80, [pay('P-0001', 75)]), e = after(w), t = ledger.ledgerTotals(e);
  assert.deepStrictEqual([t.in, t.cashFees, t.otherIn, t.reg, t.contrib, t.ahead, t.extra, t.balance], [5, 5, 0, 0, 0, 0, 0, 5]);
  const check = (x) => ledger.ledgerCheck([x], [], []).wrong;
  assert.deepStrictEqual(check(e[0]), []);
  for (const bad of [{ dir: 'out' }, { line: '' }, { amount: 11 }, { amount: -5 }, { id: 'fee-x' }]) assert.strictEqual(check({ ...e[0], ...bad }).length, 1, JSON.stringify(bad));
  // The ledger's pages: folded in Other money (never a row each), in By month as money in, never counted as a payment.
  const rows = [...e, { ...e[0], id: 'fee-L00000000000000b2', day: '2026-11-30' }, { ...e[0], id: 'fee-L00000000000000b3' }, { ...e[0], id: 'fee-L00000000000000b3-2', amount: -5 }];
  assert.deepStrictEqual(cashFeesIn(rows), { n: 2, amount: 10, months: [{ month: '2026-12', n: 1, amount: 5 }, { month: '2026-11', n: 1, amount: 5 }] });
  assert.deepStrictEqual(otherMoney(rows), []);
  assert.deepStrictEqual(byMonth(rows).map((m) => [m.month, m.in, m.n]), [['2026-12', 5, 0], ['2026-11', 5, 0]]);
  assert.strictEqual(logKind({ admin: 'The app', action: 'Cash deposit fees in the ledger' }), 'bank');
});

const ST = { id: 's', from: '2026-12-01', to: '2026-12-20', opening: 1000 };
const ent = (p) => ({ id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day: p.paidOn, ref: p.no, bp: p.bp });
const gapOf = (w, entries) => bankGap({ statement: { ...ST, closing: 1000 + w.bankLines.reduce((t, l) => t + l.in, 0) }, lines: w.bankLines, entries, payments: w.payments, ties: w.statementLines });
const groupOf = (g, key) => (g.groups.find((x) => x.rows.some((r) => (r.keys || []).includes(key))) || {}).id;

test('Bank and fixes: once added the line is explained and in no group; a small top-up still owed is not hidden; put back, the line is free again', () => {
  const w = one(80, [pay('P-0001', 75)]), key = w.bankLines[0].key, pays = w.payments.map(ent);
  assert.deepStrictEqual([gapOf(w, pays).apart, groupOf(gapOf(w, pays), key)], [500, 'spare']);
  const g = gapOf(w, pays.concat(after(w)));
  assert.deepStrictEqual([g.apart, g.sum, g.groups.length], [0, 0, 0]);
  const r = one(85, [pay('P-0001', 75)]), k = r.bankLines[0].key;
  assert.strictEqual(groupOf(gapOf(r, r.payments.map(ent)), k), 'differs');
  const g2 = gapOf(r, r.payments.map(ent).concat(after(r)));
  assert.deepStrictEqual([g2.apart, groupOf(g2, k)], [500, 'differs'], 'R5 of a top-up is still owed');
  // Its tie put back: before the fee is taken back and after, the line can be tied again and the sum is exact.
  const back = { ...w, statementLines: [] }, was = groupOf(gapOf(back, pays), key), e = after(w);
  for (const entries of [e, after(back, e)]) {
    const x = gapOf(back, pays.concat(entries));
    assert.deepStrictEqual([x.sum, groupOf(x, key)], [x.apart, was]);
  }
  // A fee whose line is not saved with the statement: timing, never "In the app, not seen in the bank".
  const lone = bankGap({ statement: { ...ST, closing: 1000 }, lines: [], entries: after(w), payments: [], ties: [] });
  assert.deepStrictEqual([lone.sum, lone.groups.map((x) => x.id)], [lone.apart, ['timing']]);
});

test('100 invented statements: after the fees are added the groups still add up to the gap, and no fee is something to fix', () => {
  let x = 7; const r = () => { x = (x * 48271) % 2147483647; return x / 2147483647; }, pick = (a) => a[Math.floor(r() * a.length)];
  for (let n = 0; n < 100; n++) {
    const w = { bankLines: [], statementLines: [], payments: [] };
    for (let i = 0; i < 12; i++) {
      const l = line(`2026-12-${String(1 + Math.floor(r() * 20)).padStart(2, '0')}`, pick([70, 75, 80, 85, 90, 155]), pick([CASH, CASH, EFT])), p = pay(`P-${1000 + i}`, pick([65, 75, 75]), { paidOn: l.d, status: pick(['confirmed', 'confirmed', 'to-check', 'undone']), bp: `BP-00${10 + i}` });
      w.bankLines.push(l); w.payments.push(p);
      if (r() < 0.8) w.statementLines.push(tie(l, r() < 0.2 && i ? [p.no, `P-${1000 + i - 1}`] : [p.no]));
    }
    const pays = w.payments.filter((p) => p.status === 'confirmed').map(ent), was = gapOf(w, pays), e = after(w), g = gapOf(w, pays.concat(e));
    assert.strictEqual(g.sum, g.apart, `statement ${n}`);
    assert.strictEqual(g.apart, was.apart - Math.round(inLedger(e) * 100), `statement ${n}: closer by exactly the fees`);
    for (const f of g.groups) for (const row of f.rows) assert.ok(row.keys.length || !row.ids.every((id) => /^fee-/.test(id)), `statement ${n}: a fee is never a row of its own`);
    assert.deepStrictEqual(plan({ ...w, entries: e }).add, []);
  }
});

/* ---------------- the server: the switch, the runs ---------------- */

const S = 'societies/demo';
let docs, W;
const as = (who, data = {}) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const of = (c) => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/${c}/`)).map(([, v]) => v);
const feesNow = () => of('ledger').filter((e) => e.kind === 'cashFee');
const logs = () => of('log').filter((l) => l.action === 'Cash deposit fees in the ledger');
/** Two cash deposits of R80 for R75, one EFT of R80 for R75. */
function society(on) {
  const L = [line('2026-12-05', 80), line('2026-12-06', 80), line('2026-12-07', 80, EFT)], P = [1, 2, 3].map((i) => pay(`P-000${i}`, 75, { bp: `BP-000${i}`, paidOn: L[i - 1].d }));
  W = { L, P };
  const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...more });
  docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, popiaVersion: '1', ...(on ? { cashFees: { on: true, by: 'Admin boss' } } : {}) },
    [`${S}/admins/boss@test.local`]: adm('boss', { super: true }), [`${S}/admins/one@test.local`]: adm('one'),
    ...Object.fromEntries(L.flatMap((l, i) => [[`${S}/bankLines/${l.key}`, l], [`${S}/statementLines/${l.key}`, tie(l, [P[i].no])], [`${S}/payments/${P[i].no}`, P[i]], [`${S}/ledger/pay-${P[i].no}`, ent(P[i])]])),
  };
  env.db = memDb(docs); env.waitUntil = null; env.secret = () => 'x';
}

test('off until a super admin switches it on, with a reason; the preview; on: added at once, logged once', async () => {
  society(false);
  assert.strictEqual(await cashFeeSync('demo'), null);
  assert.deepStrictEqual([feesNow(), logs()], [[], []], 'off: nothing is added');
  await assert.rejects(adminCashFees(as('one')), /Only a super admin/);
  await assert.rejects(adminSetCashFees(as('one', { on: true, reason: 'Sorted out' })), /Only a super admin/);
  assert.deepStrictEqual(await adminCashFees(as('boss')), { on: false, add: { added: 2, addedR: 10, back: 0, backR: 0 }, booked: { count: 0, amount: 0 } });
  await assert.rejects(adminSetCashFees(as('boss', { on: true })), /Say why/);
  await assert.rejects(adminSetCashFees(as('boss', { on: 'yes', reason: 'Sorted out' })), /Say whether/);
  await assert.rejects(adminSetCashFees(as('boss', { on: false })), /already off/);
  assert.ok(!cashFeesOn(docs[S]));
  const r = await adminSetCashFees(as('boss', { on: true, reason: 'The deposits are sorted out' }));
  assert.deepStrictEqual(r, { ok: true, on: true, done: { added: 2, addedR: 10, back: 0, backR: 0 } });
  assert.deepStrictEqual(feesNow().map((e) => [e.line, e.amount, e.by]), W.L.slice(0, 2).map((l) => [l.key, 5, 'The app']));
  assert.deepStrictEqual(logs().map((l) => l.details), ['2 fees added (R10). The R5 a member adds on a cash deposit, kept by the society']);
  assert.ok(of('log').some((l) => l.action === 'Add cash deposit fees to the ledger' && /^On: .*Why: The deposits are sorted out/.test(l.details)));
  assert.deepStrictEqual((await adminCashFees(as('boss'))).booked, { count: 2, amount: 10 });
  // Again: nothing, and no log line.
  assert.deepStrictEqual(await cashFeeSync('demo'), { added: 0, addedR: 0, back: 0, backR: 0 });
  assert.deepStrictEqual([feesNow().length, logs().length], [2, 1]);
  // Off again: what was added stays, and nothing is added or taken back.
  await adminSetCashFees(as('boss', { on: false }));
  delete docs[`${S}/statementLines/${W.L[0].key}`];
  assert.strictEqual(await cashFeeSync('demo'), null);
  assert.strictEqual(feesNow().length, 2);
});

test('two runs at once add each fee once', async () => {
  society(true);
  const r = await Promise.all([cashFeeSync('demo'), cashFeeSync('demo'), cashFeeSync('demo')]);
  assert.deepStrictEqual([feesNow().length, inLedger(feesNow())], [2, 10]);
  assert.strictEqual(r.reduce((t, x) => t + x.added, 0), 2, 'counted once over the runs');
  // Both read before either saved: the one that is late finds the entry there, reads again and adds only what is missing.
  society(true);
  const db = env.db, first = db.runTransaction; let raced = false;
  env.db = { ...db, runTransaction: async (fn) => { if (!raced) { raced = true; return first(async (tx) => { const out = await fn(tx); docs[`${S}/ledger/fee-${W.L[0].key}`] = { ...plan({ bankLines: W.L, statementLines: of('statementLines'), payments: W.P }).add[0], by: 'The app' }; return out; }); } return first(fn); } };
  assert.strictEqual((await cashFeeSync('demo')).added, 1);
  assert.deepStrictEqual([feesNow().length, inLedger(feesNow())], [2, 10]);
});

test('switched off while a run is busy: nothing is added; a run that fails never throws and is kept as a fault', async () => {
  society(true);
  const data = { society: structuredClone(docs[S]), bankLines: W.L, statementLines: of('statementLines'), deposits: [], payments: W.P, members: [], ledger: of('ledger'), depositIds: new Map() };
  docs[S].cashFees = { on: false };
  assert.deepStrictEqual(await cashFeeSync('demo', { data }), { added: 0, addedR: 0, back: 0, backR: 0 });
  assert.deepStrictEqual(feesNow(), []);
  docs[S].cashFees = { on: true };
  assert.strictEqual(await cashFeeSync('demo', { data: { ...data, payments: undefined } }), null, 'never worked out from part of the records');
  const db = env.db; env.db = { ...db, runTransaction: async () => { throw new Error('Database error (500): invented'); } };
  assert.strictEqual(await cashFeeSync('demo'), null);
  env.db = db;
  assert.ok(Object.entries(docs).some(([, v]) => v && /cashFees/.test(String(v.op || v.fn || ''))), 'kept for Errors and slow calls');
});

test('Put back takes the fee back; the money check adds it before it checks; the ledger page shows it with no Undo', async () => {
  society(true);
  await cashFeeSync('demo');
  await adminTiePutBack(as('one', { key: W.L[0].key }));
  assert.deepStrictEqual(feesNow().filter((e) => e.line === W.L[0].key).map((e) => e.amount), [5, -5]);
  assert.strictEqual(logs().at(-1).details.slice(0, 18), '1 taken back (R5).');
  society(true);
  docs[`${S}/stats/statements`] = { list: [{ from: ST.from, to: ST.to, opening: 1000, closing: 1240 }] };
  docs[`${S}/bankStatements/${ST.from}_${ST.to}`] = { id: `${ST.from}_${ST.to}`, from: ST.from, to: ST.to, keys: W.L.map((l) => l.key) };
  const r = await runMoneyCheck('demo');
  assert.strictEqual(feesNow().length, 2);
  assert.strictEqual(r.checks.find((c) => c.id === 'ledger').status, 'ok');
  assert.match(r.checks.find((c) => c.id === 'statement').note, /R5\.00 apart, all explained/, 'the EFT with R5 more is all that is left');
  const L = await adminLedger(as('one'));
  assert.deepStrictEqual([L.totals.cashFees, L.totals.in, L.check.ok], [10, 235, true]);
  assert.ok(L.entries.filter((e) => e.kind === 'cashFee').every((e) => !e.canUndo && !e.bp));
});

test('Claude can neither see nor switch it; only the switch writes it; members never read it', async () => {
  society(false);
  const KEY = 'unit-test-robot-key-not-a-secret-0123456789';
  env.robotKeyHash = await robot.keyHash(KEY); env.secret = async () => 'unit-test-pepper';
  for (const f of ['adminCashFees', 'adminSetCashFees']) {
    const res = await handle(new Request('http://x/api', { method: 'POST', headers: { 'x-robot-key': KEY, 'content-type': 'application/json' }, body: JSON.stringify({ fn: f, data: { sid: 'demo', on: true, reason: 'robot try' } }) }));
    assert.strictEqual(res.status, 403, f);
    assert.match((await res.json()).error.message, /Claude/, 'refused as Claude, not for a wrong key');
  }
  assert.ok(!docs[S].cashFees);
  const dir = new URL('../../supabase/functions/api/lib/', import.meta.url);
  const writes = readdirSync(dir).filter((f) => f.endsWith('.js') && /cashFees: \{/.test(readFileSync(new URL(f, dir), 'utf8')));
  assert.deepStrictEqual(writes, ['adminsuper.js']);
  docs[S].cashFees = { on: true, by: 'Admin boss' };
  assert.match(readFileSync(new URL('reads.js', dir), 'utf8'), /const \{ [^}]*\bcashFees\b[^}]*\} = data; return rest/);
});

test('Record other money reads an amount as people type it; nonsense is still refused', () => {
  for (const [typed, cents] of [['R75.00', 7500], ['75,00', 7500], ['75', 7500], ['R 1 500', 150000], ['1,500.50', 150050], ['12.5', 1250]]) assert.strictEqual(centsOf(typed), cents, typed);
  for (const bad of ['', 'abc', '7.5.0', '12.345', '-75', 'R', '75 rand', '0']) assert.ok(!(centsOf(bad) > 0), bad);
  assert.match(readFileSync(new URL('../../web/admin/more.js', import.meta.url), 'utf8'), /centsOf\(\$\('lg-amt'\)\.value\)/);
  assert.deepStrictEqual(feeCounts([{ amount: 5 }, { amount: 10 }, { amount: -5 }]), { added: 2, addedR: 15, back: 1, backR: 5 });
});

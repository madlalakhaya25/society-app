// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.30.0, the money safety release: no credit the member did not pay (R70 for one contribution ahead is R70 of credit, not R75);
// a contribution counts as paid only when money (or credit) covers all of it; amounts kept to the cent; every credit line kept
// (credits/{id}), not only the last 20; money reads that never stop short silently; holds that start at the member's own due time,
// never for a member whose payment reached the app before it. All names, numbers and dates are made up.
import test from 'node:test';
import assert from 'node:assert';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import * as L from '../../supabase/functions/api/lib/ledger.js';
import * as credits from '../../supabase/functions/api/lib/credits.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { memDb } from './memdb.mjs';
import * as webMoney from '../../web/member/money.js';

const SA = (s) => new Date(s.replace(' ', 'T') + ':00+02:00');
const levy = 75;

/* ---------- no created credit, paid only when covered ---------- */

test('R70 for one contribution ahead is R70 of credit (it was R75 before 2.30.0)', () => {
  const a = rules.allocate({ amount: 70, items: ['ADV1'], levy });
  assert.strictEqual(a.credit, 70);
  assert.strictEqual(a.roundup, 0);
  assert.strictEqual(a.parts.ahead, 70);
  const b = rules.allocate({ amount: 145, items: ['ADV2'], levy });
  assert.strictEqual(b.credit, 145);
});

test('a contribution is paid only when the money covers all of it; R70 leaves R5 owed', () => {
  const short = rules.allocate({ amount: 70, items: ['L-0007'], levy, callAmounts: { 'L-0007': 75 } });
  assert.deepStrictEqual(short.paid, []);
  assert.strictEqual(short.part['L-0007'], 70);
  assert.strictEqual(short.short['L-0007'], 5);
  assert.strictEqual(short.credit, 0);
  const rest = rules.allocate({ amount: 5, items: ['L-0007'], levy, callAmounts: { 'L-0007': 75 }, part: short.part });
  assert.deepStrictEqual(rest.paid, ['L-0007']);
  const cent = rules.allocate({ amount: 74.99, items: ['L-0007'], levy, callAmounts: { 'L-0007': 75 } });
  assert.deepStrictEqual(cent.paid, [], 'one cent short is still short');
  assert.strictEqual(cent.short['L-0007'], 0.01);
});

test('a little over (up to R5) is still a round-up kept by the fund, more becomes credit; the two site copies agree', () => {
  const up = rules.allocate({ amount: 80, items: ['L-0007'], levy, callAmounts: { 'L-0007': 75 } });
  assert.deepStrictEqual([up.paid, up.roundup, up.credit], [['L-0007'], 5, 0]);
  const more = rules.allocate({ amount: 90, items: ['L-0007'], levy, callAmounts: { 'L-0007': 75 } });
  assert.deepStrictEqual([more.paid, more.credit], [['L-0007'], 15]);
  for (const x of [70, 74.99, 75, 80, 90.5, 145]) {
    const args = { amount: x, items: ['L-0007', 'ADV1'], levy, callAmounts: { 'L-0007': 75 } };
    assert.deepStrictEqual(webMoney.allocate(args), rules.allocate(args), `R${x}`);
  }
});

test('amountNote says short is short, by any amount', () => {
  assert.strictEqual(rules.amountNote(75, 75), '');
  assert.match(rules.amountNote(70, 75), /R5 short, so what it does not cover stays owed/);
  assert.match(rules.amountNote(78, 75), /round-up kept by the fund/);
  assert.match(rules.amountNote(90, 75), /extra R15 becomes credit/);
  assert.match(rules.amountNote(75.5, 75), /extra R0\.50 is a round-up/); // 2.57.2: amounts as on every page (rand)
  assert.strictEqual(rules.amountNote(1500, 1425), 'R1,500 paid, R1,425 due: the extra R75 becomes credit');
});

test('credit less than a contribution counts towards the oldest one owed (only once the joining fee is paid)', () => {
  const owed = [{ no: 'L-0007', amount: 75, full: 75 }, { no: 'L-0008', amount: 75, full: 75 }];
  const m = { bp: 'BP-0901', credit: 70, regFee: { status: 'paid' } };
  const out = rules.creditTowards({ regFee: 100, levy }, m, owed);
  assert.deepStrictEqual(out[0], { no: 'L-0007', amount: 5, full: 75, credit: 70 });
  assert.deepStrictEqual(out[1], owed[1]);
  assert.deepStrictEqual(rules.creditTowards({ regFee: 100, levy }, { ...m, regFee: {} }, owed), owed, 'fee not paid: credit waits');
  assert.deepStrictEqual(rules.creditTowards({ levy }, { ...m, credit: 150 }, owed), owed, 'credit that pays it in full is used by the app itself');
  // The plan of a payment of the rest: the credit is planned as already paid towards it.
  const plan = rules.planFor(5, ['L-0007'], out, { levy });
  assert.ok(plan.paid.includes('L-0007'));
});

/* ---------- cents ---------- */

test('ledger entries keep cents; old whole-rand entries still match their payment', () => {
  const who = { by: 'Admin A', byEmail: 'a@example.com', at: SA('2026-12-19 10:00') };
  const p = { no: 'P-0900', bp: 'BP-0901', amount: 75.5, status: 'confirmed', paidOn: '2026-12-18', applied: { paid: ['L-0007'], credit: 0, roundup: 0.5, short: {} } };
  const e = L.paymentEntry(p, { levy }, { 'L-0007': 75 }, who);
  assert.strictEqual(e.amount, 75.5);
  assert.strictEqual(e.cents, true);
  assert.ok(L.ledgerCheck([{ ...e, id: L.payEntryId('P-0900') }], [p], []).ok);
  // Before 2.30.0 the same payment's entry said R76: it stays as it is and still matches.
  const old = { ...e, id: L.payEntryId('P-0900'), amount: 76 };
  delete old.cents;
  assert.ok(L.ledgerCheck([old], [p], []).ok, 'old whole-rand entry');
  assert.deepStrictEqual(L.ledgerCheck([{ ...e, id: L.payEntryId('P-0900'), amount: 75.4 }], [p], []).wrong, ['pay-P-0900']);
  const t = L.ledgerTotals([{ ...e, id: 'pay-P-0900' }, { id: 'oth-M-0001', dir: 'out', kind: 'other', amount: 7.25 }]);
  assert.strictEqual(t.balance, 68.25);
});

/* ---------- every credit line kept ---------- */

test('creditNote keeps the last 20 lines on the member, and every line it adds for saving', () => {
  const m = { bp: 'BP-0901', credit: 0 };
  for (let i = 1; i <= 25; i++) { m.credit += 1; rules.creditNote(m, { amount: 1, reason: `Paid R1 in advance (P-${1000 + i})`, at: new Date(Date.UTC(2026, 0, i)) }); }
  assert.strictEqual(m.creditLog.length, 20);
  assert.strictEqual(rules.creditMoves(m).length, 25);
  assert.strictEqual(rules.creditMoves(m)[24].balance, 25);
  assert.ok(!Object.keys(m).some((k) => k === 'moves'), 'not saved on the member');
  assert.strictEqual(JSON.parse(JSON.stringify(m)).creditLog.length, 20);
});

test('saveCreditMoves: the first change copies the 20 old lines, then each new line is its own document', async () => {
  const docs = {};
  env.db = memDb(docs);
  const old = Array.from({ length: 20 }, (_, i) => ({ amount: 75, reason: `Paid 1 contribution in advance (P-${2000 + i})`, at: new Date(Date.UTC(2026, 5, i + 1)) }));
  const m = { bp: 'BP-0902', credit: 1500, creditLog: old.slice() };
  m.credit -= 75;
  rules.creditNote(m, { amount: -75, reason: 'Used for L-0009', by: 'The app', at: SA('2026-12-19 10:00') });
  await env.db.runTransaction(async (tx) => { credits.saveCreditMoves(tx, 'S1', m); });
  const kept = Object.values(docs).filter((d) => d.bp === 'BP-0902');
  assert.strictEqual(kept.length, 21, '20 copied and the new one');
  assert.strictEqual(kept.filter((d) => d.copied).length, 20);
  const used = kept.find((d) => d.reason === 'Used for L-0009');
  assert.deepStrictEqual([used.amount, used.balance, used.callId], [-75, 1425, 'L-0009']);
  assert.strictEqual(m.creditKept, true);
  // A later change adds only its own line.
  const again = JSON.parse(JSON.stringify(m));
  again.credit -= 75;
  rules.creditNote(again, { amount: -75, reason: 'Used for L-0010', by: 'The app', at: SA('2026-12-20 10:00') });
  await env.db.runTransaction(async (tx) => { credits.saveCreditMoves(tx, 'S1', again); });
  assert.strictEqual(Object.values(docs).filter((d) => d.bp === 'BP-0902').length, 22);
  // The full history: documents and member lines, each once, oldest first.
  const all = credits.mergeHistory(again.creditLog, Object.values(docs).filter((d) => d.bp === 'BP-0902'));
  assert.strictEqual(all.length, 22);
  assert.strictEqual(all[21].reason, 'Used for L-0010');
});

test('repairPlan: copies lines not kept yet and rebuilds lost ones only for a member whose 20 lines were full', () => {
  const log = Array.from({ length: 20 }, (_, i) => ({ amount: -75, reason: `Used for L-${String(100 + i).padStart(4, '0')}`, at: new Date(Date.UTC(2026, 6, i + 1)) }));
  const pays = [{ no: 'P-0050', bp: 'BP-0903', status: 'confirmed', items: ['ADV2'], applied: { credit: 150 }, decidedAt: new Date(Date.UTC(2026, 0, 5)), decidedBy: 'Admin B' }];
  const calls = [{ id: 'L-0040', amount: 75, openedAt: new Date(Date.UTC(2026, 1, 1)) }];
  const changes = [{ no: 'K-0001', bp: 'BP-0903', status: 'confirmed', amount: 20, reason: 'Counted twice, put back', decidedAt: new Date(Date.UTC(2026, 2, 1)) }];
  const m = { bp: 'BP-0903', credit: 0, creditLog: log, calls: { 'L-0040': 'credit' } };
  const r = credits.repairPlan(m, { pays, calls, changes, levy });
  assert.strictEqual(r.copy.length, 20);
  assert.deepStrictEqual(r.rebuild.map((e) => [e.amount, e.reason]), [[150, 'Paid 2 contributions in advance (P-0050)'], [-75, 'Used for L-0040'], [20, 'Counted twice, put back']]);
  assert.strictEqual(r.rebuild[1].approx, true);
  const few = credits.repairPlan({ ...m, creditLog: log.slice(0, 5) }, { pays, calls, changes, levy });
  assert.deepStrictEqual([few.copy.length, few.rebuild.length], [5, 0], 'fewer than 20 lines: nothing was lost');
  const docs = log.map((e) => credits.lineDoc('BP-0903', e, 'x'));
  assert.strictEqual(credits.repairPlan(m, { docs, pays, calls, changes, levy }).copy.length, 0, 'run again: nothing copied twice');
});

/* ---------- money reads never stop short silently ---------- */

test('readAll: one read when it is not full; past it, page by page; fails loudly when a row cannot be read in order', async () => {
  const docs = {};
  for (let i = 1; i <= 2345; i++) docs[`societies/S1/ledger/e${String(i).padStart(5, '0')}`] = { id: `e${String(i).padStart(5, '0')}`, amount: 1 };
  env.db = memDb(docs);
  const col = () => env.db.collection('societies/S1/ledger');
  assert.strictEqual((await L.allData(col(), 'id', 'ledger entries')).length, 2345, 'one read');
  const paged = await L.allData(col(), 'id', 'ledger entries', { first: 500 });
  assert.strictEqual(paged.length, 2345, 'page by page');
  assert.strictEqual(new Set(paged.map((e) => e.id)).size, 2345, 'each once');
  assert.strictEqual(L.ledgerTotals(paged.map((e) => ({ ...e, dir: 'in', kind: 'other' }))).in, 2345);
  docs['societies/S1/ledger/zz'] = { amount: 1 }; // no id: the paged read cannot reach it
  await assert.rejects(L.allData(col(), 'id', 'ledger entries', { first: 500 }), /Only 2345 of 2346 ledger entries could be read\. Nothing was shown, so no total is wrong/);
  assert.strictEqual((await L.allData(col(), 'id', 'ledger entries')).length, 2346, 'under the limit, a row without the key is still read');
});

/* ---------- holds from the member's own due time ---------- */

const call = { id: 'L-0007', open: true, openedAt: SA('2026-12-01 09:00'), due: SA('2026-12-06 09:00') };
const member = (more = {}) => ({ bp: 'BP-0904', status: 'active', regFee: { status: 'paid' }, calls: {}, ...more });

test('a hold starts at the due time (or the end of extra time), never before it and never at the check time', () => {
  const now = SA('2026-12-07 15:30').getTime();
  assert.deepStrictEqual(rules.holdStart(member(), call, now), { since: SA('2026-12-06 09:00'), callId: 'L-0007', fromDue: true });
  const extra = member({ extra: { 'L-0007': { until: SA('2026-12-07 12:00') } } });
  assert.strictEqual(rules.holdStart(extra, call, now).since.getTime(), SA('2026-12-07 12:00').getTime());
  const early = rules.holdStart(member(), call, SA('2026-12-05 10:00').getTime());
  assert.strictEqual(early.since.getTime(), SA('2026-12-05 10:00').getTime(), 'never ahead of now');
  const due = rules.holdsDue([member(), extra], [call], now, { regFee: 100 });
  assert.deepStrictEqual(due, { 'BP-0904': 'L-0007' });
  assert.deepStrictEqual(rules.holdsDue([extra], [call], SA('2026-12-07 11:00').getTime(), {}), {}, 'inside extra time');
});

test('a member whose payment reached the app before the due time is not put on hold while it waits for a check', () => {
  const now = SA('2026-12-08 10:00').getTime();
  const sent = { bp: 'BP-0904', status: 'to-check', receivedAt: SA('2026-12-05 18:00'), plan: { paid: ['L-0007'] } };
  assert.deepStrictEqual(rules.holdsDue([member()], [call], now, {}, [sent]), {});
  const late = { ...sent, receivedAt: SA('2026-12-06 10:00') };
  assert.deepStrictEqual(rules.holdsDue([member()], [call], now, {}, [late]), { 'BP-0904': 'L-0007' }, 'sent after the due time');
  const part = { ...sent, plan: { paid: [] } };
  assert.deepStrictEqual(rules.holdsDue([member()], [call], now, {}, [part]), { 'BP-0904': 'L-0007' }, 'does not pay all of it');
  const oldStyle = { bp: 'BP-0904', status: 'to-check', receivedAt: SA('2026-12-05 18:00'), items: ['L-0007'] };
  assert.deepStrictEqual(rules.holdsDue([member()], [call], now, {}, [oldStyle]), {});
});

test('a due-time hold ended by a payment sent before it is void; one paid later stops a death from the due day plus 72 hours', () => {
  const m = member({ onHold: rules.holdStart(member(), call, SA('2026-12-07 15:30').getTime()) });
  const rec = rules.endHold(m, 'payment', SA('2026-12-05 20:00'), 'P-0901');
  assert.strictEqual(rec.endedBy, 'paid-in-time');
  assert.strictEqual(rec.void, true);
  assert.deepStrictEqual(rules.holdStops(m, '2026-12-06', SA('2026-12-20 10:00').getTime()), []);
  const n = member({ onHold: rules.holdStart(member(), call, SA('2026-12-07 15:30').getTime()) });
  assert.deepStrictEqual(rules.holdStops(n, '2026-12-06', SA('2026-12-20 10:00').getTime()).length, 1, 'on hold from the due day');
  assert.deepStrictEqual(rules.holdStops(n, '2026-12-05', SA('2026-12-20 10:00').getTime()), [], 'not before it');
  rules.endHold(n, 'payment', SA('2026-12-08 09:00'), 'P-0902');
  assert.deepStrictEqual(rules.holdWindow(n.holds[0]), { from: '2026-12-06', to: '2026-12-11' });
  assert.strictEqual(rules.holdStops(n, '2026-12-11', SA('2026-12-20 10:00').getTime()).length, 1, 'inside the 72 hours');
  assert.deepStrictEqual(rules.holdStops(n, '2026-12-12', SA('2026-12-20 10:00').getTime()), []);
});

test('the short allowance is one switch, off (strict) for now, the same on the server and on both sites', async () => {
  const admin = await import('../../web/admin/money.js');
  assert.strictEqual(rules.SHORT_OK, 0, 'strict: R70 for a R75 contribution leaves R5 owed (the owner decides whether to bring back R5)');
  assert.strictEqual(webMoney.SHORT_OK, rules.SHORT_OK);
  assert.strictEqual(admin.SHORT_OK, rules.SHORT_OK);
});

test('a payment number that already has a payment is skipped, never written over (a counter behind the records)', async () => {
  const { nextNo } = await import('../../supabase/functions/api/lib/adminauth.js');
  const docs = { 'societies/S1/payments/P-0001': { no: 'P-0001' }, 'societies/S1/payments/P-0002': { no: 'P-0002' }, 'societies/S1/private/counters': { nextBp: 3 } };
  env.db = memDb(docs);
  const used = (no) => env.db.doc(`societies/S1/payments/${no}`);
  assert.strictEqual(await nextNo('S1', 'nextPay', 'P-', used), 'P-0003');
  assert.strictEqual(docs['societies/S1/private/counters'].nextPay, 3);
  assert.strictEqual(await nextNo('S1', 'nextPay', 'P-', used), 'P-0004');
});

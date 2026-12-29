// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.6: a payment waiting for a check is judged by what it really pays (its plan), not by what it names: a short one leaves the
// rest owed, money paid ahead counts towards the oldest contribution still owed, and support "is back from" a day only when nothing
// late is left. The same rule on the server (rules.stillOwed) and on the member's page (money.js). Made-up members only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { lateItems } from '../../supabase/functions/api/lib/pledge.js';
import * as page from '../../web/member/money.js';
import { holdState, backFrom } from '../../web/member/holdtext.js';
import { fmtDay, fmtWhen } from '../../web/member/fmt.js';
import { daysLeft } from '../../web/member/streak.js';
import { earlyKept, helpMoves, lessMoved } from '../../web/member/memberux.js';

const SA = (s) => new Date(s.replace(' ', 'T') + ':00+02:00');
const SOC = { regFee: 65, levy: 75 };
const L1 = { id: 'L-0001', open: true, person: 'A', amount: 75, openedAt: SA('2026-12-01 09:00'), due: SA('2026-12-06 09:00') };
const L2 = { id: 'L-0002', open: true, person: 'B', amount: 75, openedAt: SA('2026-12-03 09:00'), due: SA('2026-12-08 09:00') };
const mem = (more = {}) => ({ bp: 'BP-0904', status: 'active', regFee: { status: 'paid' }, calls: {}, ...more });
/** A payment as saveSlip saves it: what it pays is planned from what is owed when it is sent. */
const pay = (no, amount, member, calls, waiting = [], at = '2026-12-05 10:00') => {
  const owed = rules.owedItems(SOC, member, calls, waiting), items = rules.defaultItems(owed, amount, SOC.levy);
  return { no, bp: member.bp, status: 'to-check', amount, items, plan: rules.planFor(amount, items, owed, SOC), receivedAt: SA(at) };
};
const owes = (member, calls, waiting) => rules.owedItems(SOC, member, calls, waiting).map((o) => [o.no, o.amount]);

test('R75 sent for R150: the other contribution is still owed, and a second R75 pays it', () => {
  const m = mem(), p1 = pay('P-0001', 75, m, [L1, L2]);
  assert.deepStrictEqual(owes(m, [L1, L2], [p1]), [['L-0002', 75]]);
  const p2 = pay('P-0002', 75, m, [L1, L2], [p1]);
  assert.deepStrictEqual([p2.items, p2.plan.paid, p2.plan.credit], [['L-0002'], ['L-0002'], 0], 'not filed as paid ahead');
  assert.deepStrictEqual(owes(m, [L1, L2], [p1, p2]), []);
});

test('part of one contribution sent: only the rest is owed, and the rest finishes it', () => {
  const m = mem(), p1 = pay('P-0001', 50, m, [L1]);
  const [o] = rules.owedItems(SOC, m, [L1], [p1]);
  assert.deepStrictEqual([o.amount, o.part, o.sent], [25, 50, 50]);
  const p2 = pay('P-0002', 25, m, [L1], [p1]);
  assert.deepStrictEqual(p2.plan.paid, ['L-0001']);
  assert.deepStrictEqual(owes(m, [L1], [p1, p2]), []);
  assert.deepStrictEqual(owes(m, [L1], [p2]), [['L-0001', 50]], 'the first one not accepted: its R50 is owed again');
  // Part paid before (confirmed) and part sent now are told apart.
  const [q] = rules.owedItems(SOC, mem({ part: { 'L-0001': 20 } }), [L1], [pay('P-0003', 30, mem({ part: { 'L-0001': 20 } }), [L1])]);
  assert.deepStrictEqual([q.amount, q.part, q.sent], [25, 50, 30]);
});

test('the joining fee: a part of it sent leaves the rest owed; all of it sent, nothing', () => {
  const m = mem({ regFee: { status: 'unpaid' } });
  assert.deepStrictEqual(owes(m, [], [pay('P-0001', 40, m, [])]), [['REG', 25]]);
  assert.deepStrictEqual(owes(m, [], [pay('P-0001', 65, m, [])]), []);
});

test('money paid ahead that waits for a check counts towards a contribution opened after it', () => {
  const m = mem(), p = pay('P-0001', 75, m, []);
  assert.deepStrictEqual([p.items, p.plan.credit], [['ADV1'], 75]);
  assert.deepStrictEqual(owes(m, [L1], [p]), []);
  assert.deepStrictEqual(owes(m, [L1, L2], [p]), [['L-0002', 75]], 'the oldest first');
  assert.deepStrictEqual(owes(mem({ credit: 40 }), [L1, L2], [p]), [['L-0002', 35]], 'with her own money paid ahead');
  const fee = mem({ regFee: { status: 'unpaid' } });
  assert.deepStrictEqual(owes(fee, [L1], [p]), [['REG', 65], ['L-0001', 75]], 'joining fee not paid: it pays no contribution yet');
});

test('money paid ahead that a waiting payment already uses is not counted a second time', () => {
  const m = mem({ credit: 40 }), p = pay('P-0001', 35, m, [L1, L2]);
  assert.deepStrictEqual(p.plan.paid, ['L-0001']);
  assert.deepStrictEqual(owes(m, [L1, L2], [p]), [['L-0002', 75]]);
});

test('payments with no plan (older ones): everything they name, as before', () => {
  assert.deepStrictEqual(owes(mem(), [L1, L2], [{ items: ['L-0001'] }]), [['L-0002', 75]]);
});

test('hold check: money paid ahead before the due time is in time; a short payment is not', () => {
  const now = SA('2026-12-07 10:00').getTime(), m = mem();
  const ahead = pay('P-0001', 75, m, [], [], '2026-12-01 08:00');
  assert.deepStrictEqual(rules.holdsDue([m], [L1], now, SOC, [ahead]), {});
  assert.deepStrictEqual(rules.holdsDue([m], [L1, L2], SA('2026-12-09 10:00').getTime(), SOC, [ahead]), { 'BP-0904': 'L-0002' }, 'it pays only one');
  const p1 = pay('P-0002', 40, m, [L1]);
  assert.deepStrictEqual(rules.holdsDue([m], [L1], now, SOC, [p1]), { 'BP-0904': 'L-0001' });
  const p2 = pay('P-0003', 35, m, [L1], [p1]);
  assert.deepStrictEqual(rules.holdsDue([m], [L1], now, SOC, [p1, p2]), {}, 'two payments that pay it together');
  assert.deepStrictEqual(rules.holdsDue([m], [L1], now, SOC, [p1, { ...p2, receivedAt: SA('2026-12-06 12:00') }]), { 'BP-0904': 'L-0001' }, 'the second one came late');
  assert.deepStrictEqual(rules.holdsDue([m], [L1], now, SOC, [{ ...ahead, bp: 'BP-0905' }]), { 'BP-0904': 'L-0001' }, 'another member');
});

test('what is still late (To do, the choice card, a buddy) takes part of a waiting payment off too', () => {
  const m = mem(), now = SA('2026-12-09 10:00').getTime();
  assert.deepStrictEqual(lateItems(SOC, m, [L1, L2], [pay('P-0001', 100, m, [L1, L2])], now).map((o) => [o.no, o.amount]), [['L-0002', 50]]);
});

test('the page and the server work it out with the same code', () => {
  assert.strictEqual(page.stillOwed.toString(), rules.stillOwed.toString());
  const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
  assert.match(app, /return stillOwed\(out, waiting, ME\.credit, feeOpen\);/);
  assert.doesNotMatch(app, /pendingItems/);
});

test('on hold: "back from" only when the waiting payments leave nothing late, from the last one needed', () => {
  const ms = (v) => (v instanceof Date ? v.getTime() : Date.parse(v) || 0);
  const since = SA('2026-12-06 09:00'), m = mem({ onHold: { since, callId: 'L-0001' } }), now = SA('2026-12-12 10:00').getTime();
  const late = (list) => lateItems(SOC, m, [L1, L2], list, now).length > 0;
  const p1 = pay('P-0001', 75, m, [L1, L2], [], '2026-12-09 10:00'), p2 = pay('P-0002', 75, m, [L1, L2], [p1], '2026-12-11 10:00');
  const extra = pay('P-0003', 75, m, [L1, L2], [p1, p2], '2026-12-12 09:00');
  assert.deepStrictEqual(holdState(m, [p1], ms, now, late), { kind: 'unpaid' }, 'the second contribution is late too');
  assert.deepStrictEqual(holdState(m, [p2, p1], ms, now, late), { kind: 'sent', from: backFrom(ms(p2.receivedAt)) });
  assert.deepStrictEqual(holdState(m, [extra, p2, p1], ms, now, late), { kind: 'sent', from: backFrom(ms(extra.receivedAt)) }, 'counted from the money ahead too: an admin may confirm it first, and then the server\'s hold ends at its arrival (wayback.test.mjs proves it in each order)');
  assert.deepStrictEqual(holdState(m, [{ ...p1, plan: { paid: [], took: { 'L-0001': 40 }, credit: 0 } }], ms, now), { kind: 'unpaid' }, 'part of it');
});

/* ---------- the member's own words (app.js), run with made-up data ---------- */
const APP = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
const said = (key, v = {}) => key.replace(/\{(\w+)\}/g, (_, k) => v[k]);
/** One function of app.js, with the names it uses given here. */
const run = (name, given) => new Function(...Object.keys(given), `${APP.match(new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n\\}`))[0]}; return ${name};`)(...Object.values(given));

test('Your payments: what has been paid since is not "still to pay" for ever, and credit "was kept"', () => {
  const p = { status: 'confirmed', applied: { short: { 'L-0001': 70, 'L-0002': 75, REG: 20 }, credit: 75 } };
  const txt = (ME) => run('appliedTxt', { ME, t: said, num: String, earlyKept, helpMoves, lessMoved, movedTxt: String })(p);
  assert.strictEqual(txt({ calls: {}, regFee: {} }), ' · R70 still to pay · R75 still to pay · R20 still to pay · R75 was kept as credit');
  assert.strictEqual(txt({ calls: { 'L-0001': 'credit' }, regFee: { status: 'paid' } }), ' · R75 still to pay · R75 was kept as credit');
});

test('when a contribution is due is said with its time, today too', () => {
  const words = (due, now) => run('dueWords', { t: said, msOf: (v) => v.getTime(), Date: class extends Date { static now() { return now; } }, shortDay: (v) => fmtDay(v, 'en-ZA', new Date(now)),
    fmtWhen: (v, l) => fmtWhen(v, l, new Date(now)), locale: () => 'en-ZA', whenDay: (v) => fmtWhen(v, 'en-ZA', new Date(now)), daysLeft: (d) => daysLeft(d, now) })(due);
  const due = new Date(2026, 11, 21, 9, 8), at = (d, h) => new Date(2026, 11, d, h).getTime();
  assert.strictEqual(words(due, at(21, 7)), 'due today at 09:08');
  assert.strictEqual(words(due.getTime(), at(20, 7)), 'due Mon, 21 Dec, 09:08 (1 day left)');
  assert.strictEqual(words(due, at(19, 7)), 'due Mon, 21 Dec, 09:08 (2 days left)');
  assert.strictEqual(words(due, at(22, 7)), 'was due Mon, 21 Dec');
});

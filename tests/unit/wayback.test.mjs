// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The way back (the owner, 24 Dec 2026): Home tells a family on hold the day support returns. That day must be the server's: here the
// payments are confirmed with the server's own code (adminDecidePayment, rules.holdWindow), in every order and at random, and the day
// the page said is compared. Never too early, and no day while something is unpaid or unclear. Made-up members only.
import test, { mock } from 'node:test';
import assert from 'node:assert';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { lateItems } from '../../supabase/functions/api/lib/pledge.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { wayBack, firstPay } from '../../web/member/wayback.js';
import { backFrom, holdState } from '../../web/member/holdtext.js';
import { quickSteps } from '../../web/member/money.js';
import { memDb } from './memdb.mjs';

const SA = (s) => new Date(s.replace(' ', 'T') + ':00+02:00');
const at = (s) => SA(s).getTime(), DAY = 864e5;
const msOf = (v) => (v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Date.parse(v) || 0);
const saDay = (t) => new Date(t + 2 * 36e5).toISOString().slice(0, 10);
const SOC = { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' };
const L = (n, opened, more = {}) => ({ id: `L-000${n}`, open: true, person: `Made Up ${n}`, amount: 75, openedAt: SA(opened), due: new Date(at(opened) + 5 * DAY), ...more });
// L-0001 was due Tue 15 Dec 09:00 and L-0002 Sat 19 Dec 09:00; on hold since the 15th. Today is Thu 24 Dec 2026.
const L1 = L(1, '2026-12-10 09:00'), L2 = L(2, '2026-12-14 09:00');
const NOW = at('2026-12-24 10:00');
const mem = (more = {}) => ({ bp: 'BP-0901', name: 'Invented', surname: 'Person', cell: '0820000901', status: 'active', joinedAt: SA('2026-08-01 10:00'), regFee: { status: 'paid' }, calls: {}, credit: 0, family: [],
  onHold: { since: L1.due, callId: 'L-0001' }, ...more });
let auto = 0;
/** A payment as saveSlip saves it: planned from what is owed when it is sent. */
function pay(m, calls, amount, when, waiting = []) {
  const owed = rules.owedItems(SOC, m, calls, waiting), items = rules.defaultItems(owed, amount, SOC.levy), t = typeof when === 'string' ? at(when) : when; // a time with no zone is South African
  return { no: `P-${String(1000 + ++auto)}`, bp: m.bp, status: 'to-check', amount, items, plan: rules.planFor(amount, items, owed, SOC), paidOn: saDay(t), receivedAt: new Date(t) };
}
/** wayBack as app.js calls it, with the server's own rules for what is owed and what is late. */
function way(m, calls, payments = [], now = NOW) {
  const byId = Object.fromEntries(calls.map((c) => [c.id, c]));
  const dueOf = (o) => (o.closed ? msOf(((m.arrears || {})[o.no] || {}).extraUntil) || msOf(o.due) : byId[o.no] ? rules.memberDue(m, byId[o.no]) : msOf(o.due));
  return wayBack({ me: m, payments, calls, msOf, now, dueOf, feeOpen: (m.regFee || {}).status !== 'paid',
    owedOf: (list) => rules.owedItems(SOC, m, calls, list.filter((p) => p.status === 'to-check')),
    isLate: (o) => lateItems(SOC, m, calls, [], now).some((x) => x.no === o.no) || [m.onHold.callId, ...(m.onHold.also || [])].includes(o.no) });
}

const S = 'societies/demo';
/** The server: this member and these payments, and an admin who confirms one of them at a time given. */
function server(m, calls, payments) {
  const docs = { [S]: SOC, [`${S}/admins/a@test.local`]: { email: 'a@test.local', name: 'Admin A', role: 'full', popia: { version: '2' } }, [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/${m.bp}`]: structuredClone(m), ...Object.fromEntries(calls.map((c) => [`${S}/calls/${c.id}`, structuredClone(c)])),
    ...Object.fromEntries(payments.map((p) => [`${S}/payments/${p.no}`, structuredClone(p)])) };
  env.db = memDb(docs);
  return {
    me: () => docs[`${S}/members/${m.bp}`],
    payments: () => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/payments/`)).map(([, d]) => d),
    confirm: async (no, when) => {
      mock.timers.enable({ apis: ['Date'], now: when });
      try { await adminDecidePayment({ auth: { token: { email: 'a@test.local', email_verified: true } }, data: { sid: 'demo', no, decision: 'confirmed' } }); } finally { mock.timers.reset(); }
    },
  };
}
/** The first day a death is supported again on the server's record: the day after the window of the hold that ended last. */
const backDay = (m) => { const h = m.holds.filter((x) => !x.void).sort((a, b) => msOf(b.until) - msOf(a.until))[0]; return saDay(Date.parse(rules.holdWindow(h).to + 'T12:00:00Z') + DAY); };

/* ---------- one step at a time ---------- */

test('nothing paid: everything late, in the order money pays it, and the day if it is all paid today', () => {
  const w = way(mem(), [L1, L2]);
  assert.deepStrictEqual([w.kind, w.need, w.total, w.from, w.checking], ['pay', 150, 150, '2026-12-28', false], 'Thursday 24 December: from Monday 28 December');
  assert.deepStrictEqual(w.rows.map((r) => [r.no, r.state, r.amount]), [['L-0001', 'open', 75], ['L-0002', 'open', 75]]);
  assert.strictEqual(way(mem(), [L1, L2], [], at('2026-12-24 23:59')).from, '2026-12-28', 'any time today');
  assert.strictEqual(way(mem(), [L1, L2], [], at('2026-12-25 00:01')).from, '2026-12-29', 'tomorrow it is a day later');
});

test('one of two paid: never a day for that alone; what is left is asked for, with the day if it comes today', async () => {
  const m = mem(), p = pay(m, [L1, L2], 75, '2026-12-22 08:00');
  const w = way(m, [L1, L2], [p]);
  assert.deepStrictEqual([w.kind, w.need, w.checking, w.from], ['pay', 75, true, '2026-12-28']);
  assert.deepStrictEqual(w.rows.map((r) => [r.no, r.state]), [['L-0001', 'sent'], ['L-0002', 'open']]);
  const s = server(m, [L1, L2], [p]);
  await s.confirm(p.no, at('2026-12-23 08:00'));
  assert.ok(s.me().onHold, 'the server keeps the hold');
  const w2 = way(s.me(), [L1, L2], s.payments());
  assert.deepStrictEqual([w2.kind, w2.need, w2.rows.map((r) => [r.no, r.state])], ['pay', 75, [['L-0001', 'paid'], ['L-0002', 'open']]]);
});

test('part of a contribution: the rest is still to pay', () => {
  const w = way(mem({ part: { 'L-0001': 40 } }), [L1]);
  assert.deepStrictEqual([w.kind, w.need, w.rows[0].part], ['pay', 35, 40]);
  const m = mem(), w2 = way(m, [L1], [pay(m, [L1], 50, '2026-12-23 08:00')]);
  assert.deepStrictEqual([w2.kind, w2.need, w2.rows[0].sent], ['pay', 25, 50]);
});

test('everything late sent: the day counts from the last payment that reached us, whatever order the admins confirm them in', async () => {
  const m = mem(), a = pay(m, [L1, L2], 100, '2026-12-20 08:00'), b = pay(m, [L1, L2], 50, '2026-12-22 08:00', [a]);
  const w = way(m, [L1, L2], [b, a]);
  assert.deepStrictEqual([w.kind, w.from, w.need, w.soon], ['sent', '2026-12-26', 0, null]);
  for (const order of [[a, b], [b, a]]) {
    const s = server(m, [L1, L2], [a, b]);
    for (const p of order) await s.confirm(p.no, NOW);
    assert.ok(!s.me().onHold);
    assert.strictEqual(backDay(s.me()), w.from, 'the same day on the server');
    const g = way(s.me(), [L1, L2], s.payments());
    assert.deepStrictEqual([g.kind, g.from, g.rows.map((r) => r.state)], ['gap', w.from, ['paid', 'paid']]);
  }
});

test('a later payment confirmed first still moves the day (the page said a day too early before)', async () => {
  const m = mem(), a = pay(m, [L1, L2], 75, '2026-12-19 10:00'), b = pay(m, [L1, L2], 75, '2026-12-22 08:00', [a]);
  const s = server(m, [L1, L2], [a, b]);
  await s.confirm(b.no, NOW);
  const w = way(s.me(), [L1, L2], s.payments());
  assert.deepStrictEqual([w.kind, w.from], ['sent', '2026-12-26']);
  await s.confirm(a.no, NOW);
  assert.strictEqual(backDay(s.me()), w.from);
});

test('money paid ahead sent after what was late: the server\'s day depends on which one an admin confirms first, so the page says the later day', async () => {
  // waitingpays.test.mjs had "money ahead sent later changes nothing": true only when the admins confirm in the order it was sent.
  const m = mem(), all = [L1, L2], a = pay(m, all, 100, '2026-12-19 10:00'), b = pay(m, all, 50, '2026-12-21 10:00', [a]), extra = pay(m, all, 80, '2026-12-23 09:00', [a, b]);
  const said = way(m, all, [a, b, extra]), days = {};
  assert.deepStrictEqual([extra.items, said.kind, said.from], [['ADV1'], 'sent', '2026-12-27']);
  for (const [name, order] of Object.entries({ asSent: [a, b, extra], aheadFirst: [extra, a, b], aheadSecond: [a, extra, b] })) {
    const s = server(m, all, [a, b, extra]);
    for (const p of order) await s.confirm(p.no, NOW);
    days[name] = backDay(s.me());
  }
  assert.deepStrictEqual(days, { asSent: '2026-12-25', aheadFirst: '2026-12-27', aheadSecond: '2026-12-27' }, 'the old rule said 25 December in every order: two days too early in two of them');
});

test('money paid ahead: a part of it lowers what is asked for; enough for a contribution, or a payment ahead sent, gives no wrong day', () => {
  assert.deepStrictEqual([way(mem({ credit: 40 }), [L1]).kind, way(mem({ credit: 40 }), [L1]).need], ['pay', 35]);
  const w = way(mem({ credit: 75 }), [L1]);
  assert.deepStrictEqual([w.kind, w.credit, w.from], ['unclear', true, ''], 'the hold check uses it; nothing is asked for');
  assert.deepStrictEqual([way(mem({ credit: 75 }), [L1, L2]).kind, way(mem({ credit: 75 }), [L1, L2]).credit], ['unclear', false]);
  const m = mem(), ahead = { ...pay(m, [], 75, '2026-12-21 08:00') };
  assert.deepStrictEqual([way(m, [L1], [ahead]).kind, way(m, [L1], [ahead]).from], ['sent', '2026-12-25']);
});

test('a contribution kept owing after it closed counts as late; with extra time still running it does not', () => {
  const kept = { 'L-0001': { person: 'Made Up 1', amount: 75, openedAt: L1.openedAt, due: L1.due, closedAt: SA('2026-12-18 09:00') } }, closed = { ...L1, open: false };
  const w = way(mem({ arrears: kept, onHold: { since: L2.due, callId: 'L-0002' } }), [closed, L2]);
  assert.deepStrictEqual([w.kind, w.need, w.rows.map((r) => r.no)], ['pay', 150, ['L-0001', 'L-0002']]);
});

test('extra time, and a contribution not late yet: asked for only when it falls due before support would be back', () => {
  const late = way(mem({ extra: { 'L-0002': { until: SA('2027-01-05 09:00') } } }), [L1, L2]);
  assert.deepStrictEqual([late.need, late.total], [75, 150], 'due after support is back: not needed for that day');
  const soon = way(mem({ extra: { 'L-0002': { until: SA('2026-12-27 18:00') } } }), [L1, L2]);
  assert.deepStrictEqual([soon.need, soon.total], [150, 150], 'due before Monday the 28th: it would put support on hold again');
  const m = mem({ extra: { 'L-0002': { until: SA('2026-12-26 18:00') } } }), w = way(m, [L1, L2], [pay(m, [L1, L2], 75, '2026-12-24 08:00')]);
  assert.deepStrictEqual([w.kind, w.from, w.soon], ['sent', '2026-12-28', { amount: 75, due: at('2026-12-26 18:00') }]);
});

test('no day at all when it is not certain', () => {
  const m = mem(), p = pay(m, [L1], 75, '2026-12-23 08:00'), none = (w) => assert.deepStrictEqual([w.kind, w.from, w.need], ['unclear', '', 0]);
  none(way(mem({ regFee: { status: 'unpaid' } }), [L1]));
  none(way(m, [L1], [{ ...p, held: true }]));
  none(way(m, [L1], [{ ...p, plan: undefined }]));
  none(way(mem({ calls: { 'L-0001': 'paid' } }), [L1]));
  assert.strictEqual(way(mem({ status: 'left' }), [L1]), null);
  assert.strictEqual(way(mem({ onHold: undefined }), [L1]), null, 'never on hold: nothing to show');
});

test('the 72 hours after a hold: ticks and the day, a new contribution due before it is said, then nothing', () => {
  const held = { onHold: undefined, calls: { 'L-0001': 'paid' }, holds: [{ callId: 'L-0001', since: L1.due, until: SA('2026-12-23 08:00'), endedBy: 'payment' }] };
  assert.deepStrictEqual([way(mem(held), [L1]).kind, way(mem(held), [L1]).from, way(mem(held), [L1]).soon], ['gap', '2026-12-27', null]);
  const w = way(mem(held), [L1, L(3, '2026-12-20 09:00')]);
  assert.deepStrictEqual(w.soon, { amount: 75, due: at('2026-12-25 09:00') });
  assert.strictEqual(way(mem(held), [L1], [], at('2026-12-27 00:01')), null);
});

test('one contribution first: only when more than one is owed, and not while the joining fee is owed; nothing ahead while late', () => {
  const owed = [{ no: 'L-0001', amount: 75 }, { no: 'L-0002', amount: 75 }];
  assert.deepStrictEqual([firstPay(owed), firstPay(owed.slice(1)), firstPay([{ no: 'REG', amount: 65 }, ...owed]), firstPay([])], [75, 0, 0, 0]);
  assert.deepStrictEqual(quickSteps({ owed, levy: 75, room: 450, first: 75, late: true }), [{ n: 0, one: true, amount: 75 }, { n: 0, amount: 150 }]);
  assert.deepStrictEqual(quickSteps({ owed, levy: 75, room: 450, late: true }), [{ n: 0, amount: 150 }]);
  assert.strictEqual(quickSteps({ owed, levy: 75, room: 450 }).length, 4, 'not late: as before');
});

test('Pay\'s short line and Home say the same day', () => {
  const m = mem(), a = pay(m, [L1, L2], 150, '2026-12-22 08:00');
  assert.deepStrictEqual(holdState(m, [a], msOf, NOW, () => false), { kind: 'sent', from: backFrom(at('2026-12-22 08:00')) });
});

/* ---------- at random, against the server ---------- */

test('300 made-up members: what the page asks for, paid today and confirmed in any order, gives exactly the day it said (or never a later one)', async () => {
  let seed = 20261224; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  let asked = 0, sent = 0, skipped = 0;
  for (let i = 0; i < 300; i++) {
    const calls = Array.from({ length: 1 + rnd(4) }, (_, k) => L(k + 1, `2026-12-${String(8 + k * 3 + rnd(3)).padStart(2, '0')} 0${7 + rnd(3)}:00`));
    const first = calls[0], m = mem({ onHold: { since: rules.callDue(first) ? new Date(rules.callDue(first)) : first.due, callId: first.id }, credit: [0, 0, 0, 30][rnd(4)], ...(rnd(3) ? {} : { part: { [first.id]: 25 } }) });
    if (calls[1] && !rnd(4)) m.extra = { [calls[1].id]: { until: new Date(rules.callDue(calls[1]) + (1 + rnd(9)) * DAY) } };
    const list = [];
    for (let k = rnd(3); k > 0; k--) list.push(pay(m, calls, 25 * (1 + rnd(6)), at('2026-12-18 08:00') + rnd(5 * 24) * 36e5 + k * 6e4, list.slice()));
    let w = way(m, calls, list);
    if (w.kind === 'unclear') { skipped++; continue; }
    if (w.kind === 'pay') { list.push(pay(m, calls, w.need, NOW + rnd(13 * 60) * 6e4, list.slice())); asked++; } else sent++;
    const s = server(m, calls, list), order = list.slice().sort(() => rnd(3) - 1);
    try { for (const [k, p] of order.entries()) await s.confirm(p.no, at('2026-12-25 00:30') + k * 36e5); } catch (e) {
      assert.match(e.message, /same money|Doubles/i, e.message); skipped++; continue; // an admin decides on the Doubles page first
    }
    const me = s.me(), tag = JSON.stringify({ i, w: { ...w, rows: undefined }, pays: list.map((p) => [p.no, p.amount, p.items, saDay(msOf(p.receivedAt))]) });
    assert.ok(!me.onHold || w.soon, `${tag}: still on hold`);
    if (me.onHold) continue;
    assert.ok(backDay(me) <= w.from, `${tag}: the page said ${w.from}, the server ${backDay(me)}`);
    if (w.kind === 'pay') {
      assert.strictEqual(backDay(me), w.from, `${tag}: exactly`);
      assert.deepStrictEqual(rules.holdsDue([me], calls, at(w.from + ' 00:00'), SOC, []), {}, `${tag}: not on hold again before that day`);
    }
  }
  assert.ok(asked > 100 && sent > 15, `asked ${asked}, sent ${sent}, skipped ${skipped}`);
});

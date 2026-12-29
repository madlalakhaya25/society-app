// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.117.0: a payment is undone by mistake while its member is on hold for another contribution, so the two holds become one from the earlier
// start (rules.holdBack). When that payment is brought back there are two again, each with its own dates (rules.holdSplit): made by the
// confirm itself (adminpay.js) and by the hold check, for a member it happened to before 2.117.0 (adminmembers.js). Only when it is
// certain. The app's own actions on the small in-memory store. Every name, number and amount is invented (cases/build.mjs).
import test from 'node:test';
import assert from 'node:assert';
import { as, call, fromStore, kase, member, pay, S, store } from './cases/build.mjs';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import '../../supabase/functions/api/lib/app.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminUndoPayment } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminReversePayment } from '../../supabase/functions/api/lib/adminreverse.js';
import { adminReopenPayment } from '../../supabase/functions/api/lib/adminsuper.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { maybeApplyHolds } from '../../supabase/functions/api/lib/adminmembers.js';

const BP = 'BP-9001', SA = (d, time = '08:00') => new Date(`2026-11-${String(d).padStart(2, '0')}T${time}:00+02:00`), iso = (v) => new Date(rules.whenMs(v)).toISOString();
/** L-9001 was due on 1 Nov, L-9003 on 12 Nov. P-9001 reached the app on 4 Nov (10:00) and an admin confirmed it a day later. */
const CALLS = () => [call(9001, '2026-10-27', { due: SA(1) }), call(9003, '2026-11-07', { due: SA(12) })];
const M = (docs) => docs[`${S}/members/${BP}`], logs = (docs, a) => Object.entries(docs).filter(([k, d]) => k.startsWith(`${S}/log/`) && d.action === a).map(([, d]) => d.details);
const LINE = 'BP-9001: on hold for L-9003 from 12 Nov, not 1 Nov; L-9001 was paid 4 Nov (P-9001)', RIGHT = 'Support hold date put right';
const PAST = { callId: 'L-9001', since: SA(1), until: SA(4, '10:00'), endedBy: 'payment', ref: 'P-9001' };

/** The member on hold for L-9001, paid with P-9001, and on hold for L-9003 since: as the app itself makes it. */
async function onHoldTwice(t, { who = {}, society = {}, payments = [] } = {}) {
  const to = (d, time = '09:00') => t.mock.timers.setTime(SA(d, time).getTime()), check = () => maybeApplyHolds('demo', Date.now(), 0);
  t.mock.timers.enable({ apis: ['Date'], now: SA(1, '07:00').getTime() });
  const [first, next] = CALLS(), docs = store(kase({ members: [member(BP, who)], calls: [first], payments: [pay(9001, BP, 75, '2026-11-04', { status: 'to-check', doubles: [] }), ...payments] }), society);
  const p = docs[`${S}/payments/P-9001`]; delete docs[`${S}/payments/P-9001`];
  to(3); await check();
  assert.deepStrictEqual([M(docs).onHold.callId, iso(M(docs).onHold.since)], ['L-9001', iso(SA(1))]);
  to(5); docs[`${S}/payments/P-9001`] = p; await adminDecidePayment(as('one', { no: 'P-9001', decision: 'confirmed', handOk: true }));
  to(7); docs[`${S}/calls/L-9003`] = next;
  to(13); await check();
  assert.deepStrictEqual([M(docs).onHold.callId, iso(M(docs).onHold.since), M(docs).holds], ['L-9003', iso(SA(12)), [PAST]]);
  return { docs, to, check };
}
const decide = (who, no, more = {}) => adminFixDecide(as(who, { no, decision: 'confirmed', ...more }));
/** P-9001 undone on 20 Nov by mistake: reversed (its contribution is closed), or with the usual undo (still open). */
async function undone(docs, to, how) {
  if (how === 'reverse') { docs[`${S}/calls/L-9001`].open = false; docs[`${S}/calls/L-9001`].closedAt = SA(14); }
  to(20);
  const f = await (how === 'reverse' ? adminReversePayment(as('super', { no: 'P-9001', reason: 'The wrong payment was picked', memberWhy: 'other' })) : adminUndoPayment(as('super', { no: 'P-9001', reason: 'The wrong payment was picked', memberWhy: 'other' })));
  await decide('two', f.no);
  const h = M(docs).onHold;
  assert.deepStrictEqual([h.callId, h.also, iso(h.since), iso(h.own), h.again.map((a) => [a.ref, iso(a.was)]), M(docs).holds], ['L-9003', ['L-9001'], iso(SA(1)), iso(SA(12)), [['P-9001', iso(SA(4, '10:00'))]], undefined], 'one hold for both, from the earlier start');
}
async function broughtBack(docs, to) {
  to(21); await adminReopenPayment(as('super', { no: 'P-9001', reason: 'The money is on the bank statement' }));
  to(22); await adminDecidePayment(as('one', { no: 'P-9001', decision: 'confirmed', handOk: true }));
}
/** Two holds again: 1 to 4 Nov, ended by P-9001, and L-9003 from 12 Nov. */
function twoHolds(docs, says) {
  const m = M(docs), [past, ...more] = m.holds, { again, ...rec } = past;
  assert.deepStrictEqual([rec, again.map((a) => a.ref), more], [PAST, ['P-9001'], []], says);
  assert.deepStrictEqual(m.onHold, { callId: 'L-9003', since: SA(12), fromDue: true }, says);
  const stop = (dod) => rules.holdStops(m, dod).length > 0;
  assert.deepStrictEqual(['2026-10-31', '2026-11-03', '2026-11-07', '2026-11-08', '2026-11-11', '2026-11-12', '2026-11-19'].map(stop), [false, true, true, false, false, true, true], 'stopped on hold and for 72 hours after it, not in between');
  assert.deepStrictEqual(logs(docs, RIGHT), [LINE], 'one line in the log');
}

for (const how of ['reverse', 'undo']) {
  test(`the whole way round (${how}): two holds, undone by mistake, one hold, brought back and confirmed by another admin, two holds again`, async (t) => {
    const { docs, to, check } = await onHoldTwice(t);
    await undone(docs, to, how);
    docs[`${S}/requests/C-9001`] = { no: 'C-9001', bp: BP, status: 'pending', dateOfDeath: '2026-11-09', holdClash: { lines: rules.holdStops(M(docs), '2026-11-09'), at: SA(20), by: 'approval' } };
    docs[`${S}/requests/C-9002`] = { no: 'C-9002', bp: BP, status: 'pending', dateOfDeath: '2026-11-06' };
    assert.strictEqual(docs[`${S}/requests/C-9001`].holdClash.lines.length, 1);
    await check(); assert.deepStrictEqual(M(docs).onHold.also, ['L-9001'], 'the hold check leaves it while the payment does not count');
    await broughtBack(docs, to);
    twoHolds(docs, 'at the confirm');
    assert.strictEqual(docs[`${S}/requests/C-9001`].holdClash, null, 'a death between the two was not on hold');
    assert.strictEqual(docs[`${S}/requests/C-9002`].holdClash.lines.length, 1, 'less than 72 hours after the first one still is');
    assert.strictEqual(logs(docs, 'Hold clash cleared after a hold date was put right').length, 1);
    const was = structuredClone(M(docs)); to(23); await check(); assert.deepStrictEqual(M(docs), was, 'nothing the second time'); twoHolds(docs);
    // And once more: it can be undone and brought back again, with the same end.
    to(24); const f = await (how === 'reverse' ? adminReversePayment : adminUndoPayment)(as('super', { no: 'P-9001', reason: 'Picked by mistake again', memberWhy: 'other' })); await decide('two', f.no);
    assert.deepStrictEqual([M(docs).onHold.also, iso(M(docs).onHold.since), iso(M(docs).onHold.own)], [['L-9001'], iso(SA(1)), iso(SA(12))]);
    to(25); await adminReopenPayment(as('super', { no: 'P-9001', reason: 'The money is on the bank statement' }));
    to(26); await adminDecidePayment(as('one', { no: 'P-9001', decision: 'confirmed', handOk: true }));
    assert.deepStrictEqual([M(docs).onHold, M(docs).holds.length, iso(M(docs).holds[0].until), M(docs).holds[0].again.length], [{ callId: 'L-9003', since: SA(12), fromDue: true }, 1, iso(SA(4, '10:00')), 2]);
  });
}

/** As 2.116.0 left a member whose payment was brought back: one hold from 1 Nov, with no start of its own kept, and P-9001 confirmed again. */
async function leftWrong(t, change = () => {}, opts = {}) {
  const x = await onHoldTwice(t, opts), { docs, to } = x, p = structuredClone(docs[`${S}/payments/P-9001`]);
  docs[`${S}/calls/L-9001`].open = false; docs[`${S}/calls/L-9001`].closedAt = SA(14);
  to(23);
  Object.assign(M(docs), { onHold: { callId: 'L-9003', since: SA(1), fromDue: true, also: ['L-9001'], again: [{ ref: 'P-9001', at: SA(20), was: SA(4, '10:00') }] } }); delete M(docs).holds;
  change({ m: M(docs), p: docs[`${S}/payments/P-9001`], docs });
  assert.ok(p.applied);
  return x;
}

test('the hold check puts a member right who was left with the wrong date, once', async (t) => {
  const { docs, to, check } = await leftWrong(t);
  await check(); twoHolds(docs, 'the hold check');
  const was = structuredClone(M(docs)); to(24); await check(); assert.deepStrictEqual(M(docs), was); twoHolds(docs);
});

test('a hold from before 2.117.0 with extra time: its own start is the end of the extra time', async (t) => {
  const { docs, check } = await leftWrong(t, ({ m }) => { m.extra = { 'L-9003': { until: SA(15) } }; });
  await check();
  assert.deepStrictEqual([iso(M(docs).onHold.since), iso(M(docs).holds[0].until)], [iso(SA(15)), iso(SA(4, '10:00'))]);
});

test('the other past holds stay, in order of when they began', async (t) => {
  const old = (d, no) => ({ callId: no, since: new Date(`2026-${d}T08:00:00Z`), until: new Date(`2026-${d}T20:00:00Z`), endedBy: 'payment', ref: '' }), a = old('10-02', 'L-8001'), b = { ...old('11-06', 'L-8002'), void: true };
  const { docs, check } = await leftWrong(t, ({ m }) => { m.holds = [a, b]; });
  await check();
  assert.deepStrictEqual(M(docs).holds.map((h) => h.callId), ['L-8001', 'L-9001', 'L-8002']);
});

test('when it is not certain the hold stays one, as it is', async (t) => {
  const again = (more) => [{ ref: 'P-9001', at: SA(20), was: SA(4, '10:00'), ...more }], paid = (n, id, d, x = {}) => pay(n, BP, 75, `2026-11-${d}`, { items: [id], applied: { paid: [id], short: {}, credit: 0, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } }, ...x });
  const cases = {
    'the older contribution is not paid': ({ m }) => { delete m.calls['L-9001']; },
    'the older contribution was paid from money paid ahead': ({ m }) => { m.calls['L-9001'] = 'credit'; },
    'another contribution of the older hold is not paid': ({ m }) => { m.onHold.also = ['L-9001', 'L-8001']; },
    'the payment waits for a check': ({ p }) => { p.status = 'to-check'; },
    'the payment is undone': ({ p }) => { p.status = 'undone'; },
    'the payment is of another member': ({ p }) => { p.bp = 'BP-9002'; },
    'one of two payments that were undone does not count': ({ m, docs }) => { m.onHold.again.push({ ref: 'P-9002', at: SA(21), was: SA(4, '10:00') }); docs[`${S}/payments/P-9002`] = paid(9002, 'L-9001', '04', { status: 'undone' }); },
    'two holds that ended at different times': ({ m, docs }) => { m.onHold.again.push({ ref: 'P-9002', at: SA(21), was: SA(9) }); docs[`${S}/payments/P-9002`] = paid(9002, 'L-9001', '04'); },
    'the list of undone payments is full': ({ m }) => { m.onHold.again = [1, 2, 3, 4, 5].flatMap(() => again()); },
    'nothing says it was undone': ({ m }) => { delete m.onHold.again; },
    'another closed contribution is still owed': ({ m }) => { m.arrears = { 'L-8001': { amount: 75, due: SA(2), closedAt: SA(3) } }; },
    'another open contribution was late before the current hold': ({ docs }) => { docs[`${S}/calls/L-9002`] = call(9002, '2026-11-03', { due: SA(8) }); },
    'when the payment reached the app is not known': ({ p }) => { delete p.receivedAt; },
    'the payment reached the app after the current hold began': ({ m, p }) => { p.receivedAt = SA(13); m.onHold.again = again({ was: SA(13) }); },
    'the payment reached the app when the current hold began': ({ m, p }) => { p.receivedAt = SA(12); m.onHold.again = again({ was: SA(12) }); },
    'the older hold ended at a time no payment reached the app': ({ m }) => { m.onHold.again = again({ was: SA(5) }); },
    'the older contribution was paid another way after that hold ended': ({ docs }) => { docs[`${S}/payments/P-9002`] = paid(9002, 'L-9001', '10'); },
    'no payment shows it paid the older contribution': ({ p }) => { p.applied.paid = []; p.applied.credit = 75; },
    'when the current contribution was due is not known': ({ docs }) => { delete docs[`${S}/calls/L-9003`].due; delete docs[`${S}/calls/L-9003`].openedAt; },
    'the member came back after the current contribution was due': ({ m }) => { m.rejoinedAt = SA(14); delete m.onHold.fromDue; },
    'the current contribution is owed again after an undo': ({ m, docs }) => { docs[`${S}/calls/L-9003`].open = false; m.arrears = { 'L-9003': { amount: 75, due: SA(12), undone: 'P-9005' } }; delete m.onHold.fromDue; },
    'the joining fee was paid after the current contribution was due': ({ m, docs }) => { docs[S].regFeeLive = true; m.regFee = { status: 'paid', paidAt: SA(14) }; },
    'the joining fee is not paid': ({ m, docs }) => { docs[S].regFeeLive = true; m.regFee = { status: 'unpaid', due: SA(28) }; },
  };
  for (const [says, change] of Object.entries(cases)) {
    const { docs, check } = await leftWrong(t, change), was = structuredClone(M(docs)), k = fromStore(docs, {});
    assert.strictEqual(rules.holdSplit(M(docs), { payments: k.payments, calls: k.calls, society: docs[S] }), null, says);
    await check();
    assert.deepStrictEqual([M(docs).onHold, M(docs).holds, logs(docs, RIGHT)], [was.onHold, was.holds, []], says);
    t.mock.timers.reset();
  }
});

test('the current contribution paid too: the hold ends as before, for both, and is not split', async (t) => {
  const { docs, check } = await leftWrong(t, ({ docs: d }) => { d[`${S}/payments/P-9002`] = pay(9002, BP, 75, '2026-11-22', { status: 'to-check', items: ['L-9003'], doubles: [] }); d[`${S}/payments/P-9001`].status = 'undone'; });
  await check();
  docs[`${S}/payments/P-9001`].status = 'confirmed';
  await adminDecidePayment(as('one', { no: 'P-9002', decision: 'confirmed', handOk: true }));
  assert.deepStrictEqual([M(docs).onHold, M(docs).holds.length, M(docs).holds[0].also, logs(docs, RIGHT)], [undefined, 1, ['L-9001'], []]);
});

test('a payment that reached the app after the next hold was due: it was one hold, and stays one', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: SA(20, '09:00').getTime() });
  const m = member(BP, { holds: [{ callId: 'L-9001', since: SA(1), until: SA(14), endedBy: 'payment', ref: 'P-9001' }], onHold: { callId: 'L-9003', since: SA(12), fromDue: true } });
  rules.holdBack(m, ['L-9001'], 'P-9001', SA(20)); m.calls = { 'L-9001': 'paid' };
  const p = pay(9001, BP, 75, '2026-11-14', { receivedAt: SA(14), applied: { paid: ['L-9001'], short: {}, credit: 0 } });
  assert.strictEqual(rules.holdSplit(m, { payments: [p], calls: CALLS(), society: {} }), null);
  assert.strictEqual(iso(m.onHold.since), iso(SA(1)));
});

test('the pure rule: nothing given is changed, and what is kept when the hold is merged twice is the first own start', () => {
  const m = member(BP, { onHold: { callId: 'L-9003', since: SA(12), fromDue: true }, holds: [{ callId: 'L-8001', since: SA(1), until: SA(2), endedBy: 'payment', ref: 'P-8001' }, { ...PAST, since: SA(3) }] });
  rules.holdBack(m, ['L-9001'], 'P-9001', SA(20)); rules.holdBack(m, ['L-8001'], 'P-8001', SA(20));
  assert.deepStrictEqual([iso(m.onHold.since), iso(m.onHold.own), m.onHold.also], [iso(SA(1)), iso(SA(12)), ['L-9001', 'L-8001']]);
  // A hold put together before 2.117.0 never gets a start of its own that is really the older one's.
  const old = member(BP, { onHold: { callId: 'L-9003', since: SA(3), also: ['L-9001'], again: [{ ref: 'P-9001', at: SA(20), was: SA(4) }] }, holds: [{ callId: 'L-8001', since: SA(1), until: SA(2), endedBy: 'payment', ref: 'P-8001' }] });
  rules.holdBack(old, ['L-8001'], 'P-8001', SA(20)); assert.strictEqual(old.onHold.own, undefined);
  const one = member(BP, { onHold: { callId: 'L-9003', since: SA(12) }, holds: [PAST] }); rules.holdBack(one, ['L-9001'], 'P-9001', SA(20)); one.calls = { 'L-9001': 'paid' };
  const was = structuredClone(one), p = pay(9001, BP, 75, '2026-11-04', { applied: { paid: ['L-9001'] } }), r = rules.holdSplit(one, { payments: [p], calls: CALLS() });
  assert.deepStrictEqual(one, was);
  assert.deepStrictEqual(r.onHold, { callId: 'L-9003', since: SA(12) }, 'with no mark it did not have');
});

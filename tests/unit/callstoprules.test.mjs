// 2.76.0: the plain rules for stopping a wrongly approved death request (callstoprules.js): what each member paid, to the cent, what the
// payment looks like after, and the holds. Invented members and money only.
import { test } from 'node:test';
import assert from 'node:assert';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import * as stop from '../../supabase/functions/api/lib/callstoprules.js';

const DAY = 864e5, T0 = Date.parse('2027-01-04T08:00:00Z'), d = (n) => new Date(T0 + n * DAY);
const call = (n, open, more = {}) => ({ id: `L-000${n}`, amount: 75, open: true, openedAt: d(open), due: d(open + 5), ...more });
const L1 = call(1, 0), L2 = call(2, 5), SOC = { levy: 75, regFee: 0 };
const member = (more = {}) => ({ bp: 'BP001', status: 'active', joinedAt: d(-200), credit: 0, creditLog: [], calls: {}, ...more });
/** A payment confirmed as the app confirms it (rules.allocate). */
const pay = (no, amount, items, day, { part = {}, paid = [], bp = 'BP001' } = {}) => {
  const a = rules.allocate({ amount, items, levy: 75, callAmounts: { 'L-0001': 75, 'L-0002': 75 }, part, paid });
  const partBefore = Object.fromEntries(a.paid.filter((x) => part[x] > 0).map((x) => [x, part[x]]));
  return { no, bp, amount, items, status: 'confirmed', receivedAt: d(day), decidedAt: d(day + 0.2), applied: { paid: a.paid, credit: a.credit, roundup: a.roundup, short: a.short, parts: a.parts, partBefore } };
};
const partsSum = (p) => Object.values(p.applied.parts).reduce((t, x) => t + x, 0);
const save = (pays, r) => pays.map((p) => { const x = r.pays.find((y) => y.no === p.no); return x ? { ...p, ...x } : p; });

test('each way of paying comes back to the cent, and the payment still adds up to what was paid', () => {
  const p1 = pay('P-0001', 75, ['L-0001'], 1);
  const half = pay('P-0002', 30.5, ['L-0001'], 1), rest = pay('P-0003', 44.5, ['L-0001'], 2, { part: { 'L-0001': 30.5 } });
  const two = pay('P-0004', 160, ['L-0001', 'L-0002'], 6);
  const used = { amount: -75, reason: 'Used for L-0001', at: d(0) }, usedRest = { amount: -44.5, reason: 'Used for L-0001', at: d(2) };
  const cases = [
    ['one payment', member({ calls: { 'L-0001': 'paid' } }), [p1], 75],
    ['two part payments', member({ calls: { 'L-0001': 'paid' } }), [half, rest], 75],
    ['only a part', member({ part: { 'L-0001': 30.5 } }), [half], 30.5],
    ['one payment for two', member({ calls: { 'L-0001': 'paid', 'L-0002': 'paid' }, credit: 10, creditLog: [{ amount: 10, reason: 'Paid R10 in advance (more than due on P-0004)', ref: 'P-0004', at: d(6) }] }), [two], 75],
    ['money paid ahead', member({ calls: { 'L-0001': 'credit' }, creditLog: [{ amount: 75, reason: 'Added by hand', at: d(-9) }, used] }), [], 75],
    ['a part, then money paid ahead', member({ calls: { 'L-0001': 'credit' }, partBeforeCredit: { 'L-0001': 30.5 }, creditLog: [{ amount: 44.5, reason: 'Added by hand', at: d(-9) }, usedRest] }), [half], 75],
    ['nothing', member(), [], 0],
  ];
  for (const [name, m, pays, want] of cases) {
    const plan = stop.stopPlan(L1, [m], pays, { 'L-0001': 75, 'L-0002': 75 });
    assert.deepStrictEqual([plan.total, plan.members, plan.unsure], [want, want ? 1 : 0, []], name);
    const before = m.credit, r = stop.stopMember(m, L1, pays, { calls: [L1, L2], now: +d(3) });
    assert.strictEqual(r.amount, want, name);
    assert.strictEqual(m.credit, before + want, name);
    assert.ok(Math.abs(m.creditLog.reduce((t, e) => t + e.amount, 0) - m.credit) < 0.001, `${name}: the credit history adds up`);
    for (const k of ['calls', 'part', 'partBeforeCredit', 'arrears', 'extra']) assert.ok(!(m[k] || {})['L-0001'], `${name}: ${k}`);
    const after = save(pays, r);
    for (const p of after) {
      assert.ok(Math.abs(partsSum(p) - p.amount) < 0.001, `${name}: ${p.no} still adds up to its amount`);
      assert.ok(!p.applied.paid.includes('L-0001'), name);
      assert.strictEqual(p.applied.credit, p.applied.parts.ahead, name);
    }
    // Again, as after the server stopped half way: nothing is given twice.
    const credit = m.credit, again = stop.stopMember(m, L1, after, { calls: [L1, L2], now: +d(4) });
    assert.deepStrictEqual([again.amount, again.pays, again.changed, m.credit], [0, [], false, credit], `${name}: once only`);
  }
  assert.strictEqual(two.applied.paid.length, 2, 'the payment given in is not changed itself');
});

test('the member keeps what the payment did for the other contribution', () => {
  const two = pay('P-0004', 150, ['L-0001', 'L-0002'], 6), m = member({ calls: { 'L-0001': 'paid', 'L-0002': 'paid' } });
  const [p] = save([two], stop.stopMember(m, L1, [two], { calls: [L1, L2], now: +d(7) }));
  assert.deepStrictEqual([m.calls, p.applied.paid, p.applied.parts.contrib, p.applied.parts.ahead], [{ 'L-0002': 'paid' }, ['L-0002'], 75, 75]);
  assert.deepStrictEqual([p.stoppedCalls['L-0001'].amount, p.stoppedCalls['L-0001'].was], [75, 'paid']);
  assert.deepStrictEqual(m.callStops.map((x) => [x.callId, x.amount]), [['L-0001', 75]]);
});

test('undoing the payment afterwards takes back exactly what it gave', () => {
  const p1 = pay('P-0001', 75, ['L-0001'], 1), m = member({ calls: { 'L-0001': 'paid' } });
  const [p] = save([p1], stop.stopMember(m, L1, [p1], { calls: [L1], now: +d(3) }));
  const u = rules.undoPlan(m, p, [{ ...L1, open: false, stopped: { at: d(3) } }], 75, []);
  assert.deepStrictEqual([u.error, u.credit, u.unpay], [undefined, 0, []]);
});

test('money that cannot be worked out for certain stops everything, with whose it is', () => {
  const old = { no: 'P-0009', bp: 'BP001', amount: 75, items: ['L-0001'], status: 'confirmed', decidedAt: d(1) }, p1 = pay('P-0001', 75, ['L-0001'], 1);
  const why = (m, pays) => stop.stopPlan(L1, [m], pays, { 'L-0001': 75 }).unsure.map((x) => `${x.bp}: ${x.why}`).join();
  assert.match(why(member({ calls: { 'L-0001': 'paid' } }), [old]), /^BP001: P-0009 was confirmed before the app kept/);
  assert.match(why(member({ calls: { 'L-0001': 'paid' } }), []), /R75 is on the record for L-0001, but the confirmed payments show R0/);
  assert.match(why(member(), [p1]), /the confirmed payments show R75 for L-0001, but the record does not/);
  assert.match(why(member({ calls: { 'L-0001': 'credit' } }), []), /credit history says R0 was used for L-0001, the record says R75/);
  assert.match(why(member({ calls: { 'L-0001': 'paid' } }), [{ ...p1, applied: { ...p1.applied, parts: { ...p1.applied.parts, contrib: 20 } } }]), /R20 of it was for contributions/);
  assert.match(why(member({ status: 'left', calls: { 'L-0001': 'paid' }, refund: { amount: 10 } }), [p1]), /refund of their credit is filled in but not paid/);
  const m = member({ calls: { 'L-0001': 'paid' } }), was = structuredClone(m);
  assert.ok(stop.stopMember(m, L1, [], { calls: [L1] }).error);
  assert.deepStrictEqual(m, was, 'nothing changes on a member that cannot be worked out');
});

test('an older payment that finished another contribution after a part payment (partBefore not kept): worked out from the earlier payment, only when exact', () => {
  const L3 = call(3, 10), all = [L1, L2, L3], amounts = { 'L-0001': 75, 'L-0002': 75, 'L-0003': 75 };
  const old = (no, amount, day, paid, short, contrib = amount) => ({ no, bp: 'BP001', amount, items: paid.concat(Object.keys(short)), status: 'confirmed', receivedAt: d(day), decidedAt: d(day),
    applied: { paid, credit: 0, roundup: 0, short, parts: { reg: 0, contrib, ahead: 0, extra: 0 } } });
  // R40 of L-0002 first (R35 short), then R110: the rest of L-0002 and all of L-0003.
  const first = old('P-0011', 40, 6, [], { 'L-0002': 35 }), rest = old('P-0012', 110, 11, ['L-0002', 'L-0003'], {});
  const paid = () => member({ calls: { 'L-0002': 'paid', 'L-0003': 'paid' } }), plan = (c, pays, m = paid()) => { const x = stop.stopPlan(c, [m], pays, amounts); return x.unsure.length ? x.unsure[0].why : x.total; };
  assert.deepStrictEqual([plan(L3, [first, rest]), plan(L2, [first, rest])], [75, 75]);
  for (const c of [L3, L2]) {
    const m = paid(), r = stop.stopMember(m, c, [first, rest], { calls: all, now: +d(12) }), after = save([first, rest], r);
    assert.deepStrictEqual([r.amount, m.credit], [75, 75], c.id);
    for (const p of after) assert.ok(Math.abs(partsSum(p) - p.amount) < 0.001, `${c.id}: ${p.no} still adds up`);
    const again = stop.stopMember(m, c, after, { calls: all, now: +d(13) });
    assert.deepStrictEqual([again.amount, again.changed, m.credit], [0, false, 75], `${c.id}: once only`);
  }
  // Undone afterwards: only what this payment itself put in is taken back, and the earlier part counts again.
  const m = paid(), after = save([first, rest], stop.stopMember(m, L3, [first, rest], { calls: all, now: +d(12) }));
  const u = rules.undoPlan(m, after[1], [L1, L2, { ...L3, open: false, stopped: { at: d(12) } }], 75, after);
  assert.deepStrictEqual([u.error, u.credit, u.unpay, u.part], [undefined, 0, ['L-0002'], { 'L-0002': 40 }]);
  // Two part payments before it: the latest one says how far it was. One that also part-paid another: its share there counts too.
  const more = old('P-0013', 10, 7, [], { 'L-0002': 25 });
  assert.strictEqual(plan(L3, [first, more, old('P-0012', 100, 11, ['L-0002', 'L-0003'], {})]), 75);
  const half = member({ calls: { 'L-0002': 'paid' }, part: { 'L-0003': 20 } });
  assert.strictEqual(plan(L3, [first, old('P-0012', 55, 11, ['L-0002'], { 'L-0003': 55 })], half), 20);
  // Never guessed: it does not add up to the cent, the part was undone, came later, or has no date.
  const no = /P-0012: R\d+ of it was for contributions, and that does not match/;
  assert.match(plan(L3, [first, { ...rest, applied: { ...rest.applied, parts: { ...rest.applied.parts, contrib: 108 } } }]), no);
  assert.match(plan(L3, [first, { ...rest, applied: { ...rest.applied, parts: { ...rest.applied.parts, contrib: 112 } } }]), no);
  assert.match(plan(L3, [first, old('P-0012', 60, 11, ['L-0002'], { 'L-0003': 55 })], half), no);
  assert.match(plan(L3, [{ ...first, status: 'undone' }, rest]), no);
  assert.match(plan(L3, [{ ...first, decidedAt: d(12) }, rest]), no);
  assert.match(plan(L3, [{ ...first, decidedAt: null }, rest]), no);
  // Kept on the payment: what is kept counts, not a guess beside it.
  assert.match(plan(L3, [first, { ...rest, applied: { ...rest.applied, partBefore: {} } }]), no);
});

test('R70 that counted as R75 before 2.30.0 comes back as R70', () => {
  const p = { ...pay('P-0001', 70, ['L-0001'], 1), applied: { paid: ['L-0001'], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: 70, ahead: 0, extra: 0 }, partBefore: {} } };
  const m = member({ calls: { 'L-0001': 'paid' } });
  assert.deepStrictEqual([stop.stopMember(m, L1, [p], { calls: [L1] }).amount, m.credit], [70, 70]);
});

/* ---------- holds ---------- */
const holdsOf = (m) => (m.holds || []).map((h) => [h.callId, ...(h.also || []), h.void ? 'void' : '', (h.since - T0) / DAY, (h.until - T0) / DAY]);
const dayOf = (n) => rules.saDay(+d(n));

test('a hold only for it ends at once, is kept void, and never stops a death', () => {
  const m = member({ onHold: { since: d(5), callId: 'L-0001', fromDue: true }, arrears: { 'L-0001': { amount: 75 } } });
  stop.stopMember(m, L1, [], { calls: [L1], now: +d(7) });
  assert.deepStrictEqual([m.onHold, m.arrears, holdsOf(m), m.holds[0].endedBy], [undefined, undefined, [['L-0001', 'void', 5, 7]], 'stopped']);
  assert.deepStrictEqual(rules.holdStops(m, dayOf(6)), []);
  // A hold that had ended already, because they paid it late.
  const p1 = pay('P-0001', 75, ['L-0001'], 8), paid = member({ calls: { 'L-0001': 'paid' }, holds: [{ callId: 'L-0001', since: d(5), until: d(8), endedBy: 'payment', ref: 'P-0001' }] });
  assert.strictEqual(rules.holdStops(paid, dayOf(6)).length, 1);
  stop.stopMember(paid, L1, [p1], { calls: [L1], now: +d(9) });
  assert.deepStrictEqual([holdsOf(paid), rules.holdStops(paid, dayOf(6))], [[['L-0001', 'void', 5, 8]], []]);
});

test('a hold for several contributions stays for the others, from the day they were late themselves', () => {
  const m = member({ onHold: { since: d(5), callId: 'L-0001', also: ['L-0002'] } });
  stop.stopMember(m, L1, [], { calls: [L1, L2], now: +d(12) });
  assert.deepStrictEqual([m.onHold.callId, m.onHold.also, (m.onHold.since - T0) / DAY], ['L-0002', undefined, 10]);
  assert.strictEqual(rules.holdStops(m, dayOf(11)).length, 1, 'a death while the other one is late is still stopped');
  assert.deepStrictEqual(rules.holdStops(m, dayOf(7)), [], 'a death when only the stopped one was late is not');
  const past = member({ calls: { 'L-0001': 'paid', 'L-0002': 'paid' }, holds: [{ callId: 'L-0001', also: ['L-0002'], since: d(5), until: d(13), endedBy: 'payment', ref: 'P-0004' }] });
  stop.stopMember(past, L1, [pay('P-0004', 150, ['L-0001', 'L-0002'], 13)], { calls: [L1, L2], now: +d(14) });
  assert.deepStrictEqual(holdsOf(past), [['L-0001', 'void', 5, 13], ['L-0002', '', 10, 13]]);
});

test('another contribution paid late while on hold for it gets its own hold, so nothing real is lost', () => {
  const p1 = pay('P-0001', 75, ['L-0001'], 14), p2 = pay('P-0002', 75, ['L-0002'], 12);
  const m = member({ calls: { 'L-0001': 'paid', 'L-0002': 'paid' }, holds: [{ callId: 'L-0001', since: d(5), until: d(14), endedBy: 'payment', ref: 'P-0001' }] });
  stop.stopMember(m, L1, [p1, p2], { calls: [L1, L2], now: +d(15) });
  assert.deepStrictEqual(holdsOf(m), [['L-0001', 'void', 5, 14], ['L-0002', '', 10, 12]]);
  // Paid in time meanwhile: no hold for it.
  const ok = member({ calls: { 'L-0002': 'paid' }, onHold: { since: d(5), callId: 'L-0001' } });
  stop.stopMember(ok, L1, [pay('P-0002', 75, ['L-0002'], 8)], { calls: [L1, L2], now: +d(15) });
  assert.deepStrictEqual([ok.onHold, holdsOf(ok)], [undefined, [['L-0001', 'void', 5, 15]]]);
});

test('a hold for another contribution that lasted longer only because of it ends when that one was paid', () => {
  const p2 = pay('P-0002', 75, ['L-0002'], 12), p1 = pay('P-0001', 75, ['L-0001'], 16);
  const now = member({ calls: { 'L-0002': 'paid' }, arrears: { 'L-0001': { amount: 75 } }, onHold: { since: d(10), callId: 'L-0002' } });
  stop.stopMember(now, L1, [p2], { calls: [L1, L2], now: +d(15) });
  assert.deepStrictEqual([now.onHold, holdsOf(now)], [undefined, [['L-0002', '', 10, 12]]]);
  const past = member({ calls: { 'L-0001': 'paid', 'L-0002': 'paid' }, holds: [{ callId: 'L-0002', since: d(10), until: d(16), endedBy: 'payment', ref: 'P-0001' }] });
  stop.stopMember(past, L1, [p1, p2], { calls: [L1, L2], now: +d(17) });
  assert.deepStrictEqual(holdsOf(past), [['L-0002', '', 10, 12]]);
  // A hold that has nothing to do with it stays exactly as it was: that money reached the app after L-0002 was due, so it could not
  // have paid it on time (paid on day 1 it would have: the next test).
  const other = { callId: 'L-0002', since: d(10), until: d(12), endedBy: 'payment', ref: 'P-0002' };
  const m = member({ calls: { 'L-0001': 'paid', 'L-0002': 'paid' }, holds: [other] });
  stop.stopMember(m, L1, [pay('P-0001', 75, ['L-0001'], 11), p2], { calls: [L1, L2], now: +d(17) });
  assert.deepStrictEqual(m.holds, [other]);
});

test('paid it on time, then late for the next one: that hold counts as if it never happened, confirmed in time or not', () => {
  // L-0001 due day 5, paid on day 1; L-0002 due day 10, paid late on day 14. Without L-0001 the day-1 money would have paid L-0002 on time.
  const p2 = pay('P-0002', 75, ['L-0002'], 14), late = { callId: 'L-0002', since: d(10), until: d(14), endedBy: 'payment', ref: 'P-0002' };
  for (const [name, p1] of [['confirmed the same day', pay('P-0001', 75, ['L-0001'], 1)], ['confirmed after the hold began', { ...pay('P-0001', 75, ['L-0001'], 1), decidedAt: d(12) }],
    ['paid late itself, but before the next one was due', pay('P-0001', 75, ['L-0001'], 9)]]) {
    const own = rules.whenMs(p1.receivedAt) > +d(5) ? [{ callId: 'L-0001', since: d(5), until: p1.receivedAt, endedBy: 'payment', ref: 'P-0001' }] : [];
    const m = member({ calls: { 'L-0001': 'paid', 'L-0002': 'paid' }, holds: [...own, late] });
    assert.ok(rules.holdStops(m, dayOf(12)).length > 0, `${name}: before the stop a death on day 12 is stopped`);
    stop.stopMember(m, L1, [p1, p2], { calls: [L1, L2], now: +d(15), society: SOC });
    assert.deepStrictEqual(holdsOf(m).filter((h) => h[0] === 'L-0002'), [['L-0002', 'void', 10, 14]], name);
    assert.deepStrictEqual([rules.holdStops(m, dayOf(12)), rules.holdStops(m, dayOf(16))], [[], []], name);
    assert.deepStrictEqual([m.holds.find((h) => h.callId === 'L-0002').stopped, m.holds.find((h) => h.callId === 'L-0002').freedBy], [true, 'L-0001'], `${name}: a restore never puts it back`);
  }
});

test('the hold stays when that money came after the next one was due, was not enough for everything late, or a late payment before it would be lost', () => {
  const L3 = call(3, 5), all = [L1, L2, L3];
  // Reached the app on day 11, after L-0002 was due on day 10: L-0002 was late anyway.
  const after = member({ calls: { 'L-0001': 'paid', 'L-0002': 'paid' }, holds: [{ callId: 'L-0001', since: d(5), until: d(11), endedBy: 'payment', ref: 'P-0001' }, { callId: 'L-0002', since: d(10), until: d(14), endedBy: 'payment', ref: 'P-0002' }] });
  stop.stopMember(after, L1, [pay('P-0001', 75, ['L-0001'], 11), pay('P-0002', 75, ['L-0002'], 14)], { calls: [L1, L2], now: +d(15), society: SOC });
  assert.ok(after.holds.some((h) => h.callId === 'L-0002' && !h.void && (h.until - T0) / DAY === 14));
  assert.ok(rules.holdStops(after, dayOf(12)).length > 0, 'a death on day 12 is still stopped');
  // R75 that came back covers one of the two that were late together, not both.
  const two = { ...pay('P-0002', 150, ['L-0002', 'L-0003'], 14), applied: { paid: ['L-0002', 'L-0003'], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: 150, ahead: 0, extra: 0 }, partBefore: {} } };
  const both = member({ calls: { 'L-0001': 'paid', 'L-0002': 'paid', 'L-0003': 'paid' }, holds: [{ callId: 'L-0002', also: ['L-0003'], since: d(10), until: d(14), endedBy: 'payment', ref: 'P-0002' }] });
  stop.stopMember(both, L1, [pay('P-0001', 75, ['L-0001'], 1), two], { calls: all, now: +d(15), society: SOC });
  assert.deepStrictEqual(holdsOf(both), [['L-0002', 'L-0003', '', 10, 14]]);
  // R150 due on day 8 for L-0000, paid on day 9 with no hold kept for it (old records): voiding the L-0002 hold would lose those 72 hours.
  const L0 = { ...call(0, 3), amount: 150 }, p0 = { ...pay('P-0000', 150, ['L-0000'], 9), applied: { paid: ['L-0000'], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: 150, ahead: 0, extra: 0 }, partBefore: {} } };
  const kept = () => member({ calls: { 'L-0000': 'paid', 'L-0001': 'paid', 'L-0002': 'paid' }, holds: [{ callId: 'L-0002', since: d(10), until: d(14), endedBy: 'payment', ref: 'P-0002' }] });
  const gap = kept();
  stop.stopMember(gap, L1, [p0, pay('P-0001', 75, ['L-0001'], 1), pay('P-0002', 75, ['L-0002'], 14)], { calls: [L0, L1, L2], now: +d(15), society: SOC });
  assert.deepStrictEqual(holdsOf(gap), [['L-0002', '', 10, 14]]);
  // With that late payment's own hold kept, it is shown there, and the L-0002 hold counts as if it never happened.
  const shown = kept();
  shown.holds.unshift({ callId: 'L-0000', since: d(8), until: d(9), endedBy: 'payment', ref: 'P-0000' });
  stop.stopMember(shown, L1, [p0, pay('P-0001', 75, ['L-0001'], 1), pay('P-0002', 75, ['L-0002'], 14)], { calls: [L0, L1, L2], now: +d(15), society: SOC });
  assert.deepStrictEqual(holdsOf(shown), [['L-0000', '', 8, 9], ['L-0002', 'void', 10, 14]]);
  // A hold this contribution did not make (an old record: its money had reached the app before it began): left to the hold rules.
  const L0b = call(0, 3), early = member({ calls: { 'L-0000': 'paid', 'L-0001': 'paid' }, holds: [{ callId: 'L-0000', since: d(8), until: d(9), endedBy: 'payment', ref: 'P-0000' }] });
  stop.stopMember(early, L1, [{ ...pay('P-0000', 75, ['L-0000'], 7), applied: { paid: ['L-0000'], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 }, partBefore: {} } }, pay('P-0001', 75, ['L-0001'], 1)], { calls: [L0b, L1], now: +d(15), society: SOC });
  assert.deepStrictEqual(holdsOf(early), [['L-0000', '', 8, 9]]);
  // A member who never owed the stopped one (joined after it was due): nothing to give back, nothing changes.
  const joined = member({ joinedAt: d(7), calls: { 'L-0002': 'paid' }, holds: [{ callId: 'L-0002', since: d(10), until: d(14), endedBy: 'payment', ref: 'P-0002' }] }), was = structuredClone(joined);
  stop.stopMember(joined, L1, [pay('P-0002', 75, ['L-0002'], 14)], { calls: [L1, L2], now: +d(15), society: SOC });
  assert.deepStrictEqual(joined, was);
});

/* ---------- when it can be stopped, and who owes it after ---------- */
test('only while no money went to the family and none is on its way', () => {
  const r = { no: 'C-0005', status: 'approved', callId: 'L-0001', bp: 'BP009' }, says = (x, c = L1, m = {}) => stop.stopBlock({ ...r, ...x }, c, m);
  assert.strictEqual(says({}), '');
  assert.match(says({ parts: [{ amount: 1000 }] }), /Part of the money was already paid/);
  assert.match(says({ heldBack: { amount: 500 } }), /already paid/);
  assert.match(says({ status: 'paid' }), /has been paid/);
  assert.match(says({ payout: { amount: 1000, approvals: [] } }), /is filled in\. .*cancel that payment first/);
  assert.match(says({ payout: { amount: 1000, approvals: [{ name: 'A' }] } }), /filled in and approved/);
  assert.match(says({ callId: null, inLine: {} }), /One full admin can set the request back/);
  assert.match(says({ status: 'pending' }), /Only an approved request/);
  assert.match(says({}, { ...L1, stopped: { at: d(1) } }), /already stopped/);
  assert.match(says({}, L1, { pastMain: [{ mainRequestNo: 'C-0005' }] }), /next of kin took over .* Put that back first/);
  assert.strictEqual(says({}, L1, { pastMain: [{ mainRequestNo: 'C-0001' }] }), '', 'an earlier death is another matter');
});

test('a stopped contribution is owed by nobody: not brought back, not for a wrong "Mark as left", not in the recount of parts', () => {
  const c = { ...L1, open: false, closedAt: d(7), stopped: { at: d(7) } }, away = member({ status: 'left', leftAt: d(3) });
  assert.deepStrictEqual(rules.missedWhileAway(away, [c], SOC), []);
  assert.strictEqual(rules.missedWhileAway(away, [{ ...c, stopped: undefined }], SOC).length, 1);
  assert.strictEqual(rules.owedWhenLeft(away, [c], SOC), 0);
  assert.strictEqual(rules.owedWhenLeft(away, [{ ...c, stopped: undefined }], SOC), 75);
  assert.deepStrictEqual(rules.partsFromPayments(member(), [pay('P-0002', 30, ['L-0001'], 1)], [c], 75).changes, []);
  assert.deepStrictEqual(rules.owedItems(SOC, member(), [], []), []);
});

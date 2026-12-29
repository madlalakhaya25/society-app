// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.112.0, money seen in the bank after an undo (banked.creditUse): a contribution first paid by a copy is paid by the member's other
// money once the copy is undone, and the same money is never counted twice. Invented payments only.
import test from 'node:test';
import assert from 'node:assert';
import { bankedFor, creditUse } from '../../supabase/functions/api/lib/banked.js';

const T0 = Date.parse('2026-12-01T08:00:00Z');
/** Credit lines, one a minute in this order: [amount, reason, ref?, minute?]. */
const lines = (...list) => list.map(([amount, reason, ref, at], i) => ({ amount, reason, ...(ref ? { ref } : {}), at: new Date(T0 + (at ?? i) * 60e3) }));
const paid = (no, amount) => [amount, `Paid R${amount} in advance (${no})`, no];
const use = (call, amount = 75) => [-amount, `Used for ${call}`];
const undo = (no, amount, why = 'counted twice') => [-amount, `Undone: ${no} (${why})`, no];
const again = (call, no, amount = 75) => [amount, `${call} owed again: it was paid from ${no}, now undone`, no];
const A = 'P-0101', B = 'P-0102', C = 'P-0103';
const only = (...nos) => (no) => nos.includes(no);
const banked = (h, seen) => Object.fromEntries(Object.entries(creditUse(h, seen)).map(([k, u]) => [k, u.banked]));

test('a copy that paid two contributions is undone: the real, seen money pays them, whether it came before or after the undo', () => {
  const uses = [paid(A, 150), use('L-0001'), use('L-0002')];
  const before = lines(...uses, paid(B, 150), undo(A, 150)), after = lines(...uses, undo(A, 150), paid(B, 150));
  for (const h of [before, after]) {
    assert.deepStrictEqual(creditUse(h, only(B)), { 'L-0001': { used: 75, banked: 75 }, 'L-0002': { used: 75, banked: 75 } });
    assert.deepStrictEqual(banked(h, only()), { 'L-0001': 0, 'L-0002': 0 }, 'the other money was not seen either');
  }
  // The real payment is used up by that: the next contribution is not seen.
  assert.deepStrictEqual(banked([...before, ...lines([-75, 'Used for L-0003', '', 9])], only(B)), { 'L-0001': 75, 'L-0002': 75, 'L-0003': 0 });
  // Only part of it is there: the first one used is paid first, and later money pays the rest.
  const part = [...uses, paid(B, 100), undo(A, 150)];
  assert.deepStrictEqual(banked(lines(...part), only(B, C)), { 'L-0001': 75, 'L-0002': 25 });
  assert.deepStrictEqual(banked(lines(...part, paid(C, 50)), only(B, C)), { 'L-0001': 75, 'L-0002': 75 });
  assert.deepStrictEqual(banked(lines(...part, paid(C, 50)), only(B)), { 'L-0001': 75, 'L-0002': 25 });
});

test('a seen payment undone with nothing in its place: the contribution is not seen any more', () => {
  const h = [paid(A, 75), use('L-0001'), undo(A, 75)];
  assert.deepStrictEqual(creditUse(lines(...h), only(A)), { 'L-0001': { used: 75, banked: 0 } });
  // Restored later (the same number again): seen again, and only once.
  const back = [...h, [75, `Paid R75 in advance (restored ${A})`, A]];
  assert.deepStrictEqual(banked(lines(...back), only(A)), { 'L-0001': 75 });
  assert.deepStrictEqual(banked(lines(...back, use('L-0002')), only(A)), { 'L-0001': 75, 'L-0002': 0 });
  // Undone a second time.
  assert.deepStrictEqual(banked(lines(...back, undo(A, 75)), only(A)), { 'L-0001': 0 });
});

test('part spent and part left: what is left goes first, then only what was used of that payment', () => {
  const h = lines(paid(A, 150), use('L-0001'), paid(B, 100), undo(A, 150));
  assert.deepStrictEqual(banked(h, only(B)), { 'L-0001': 75 });
  assert.deepStrictEqual(banked([...h, ...lines([-75, 'Used for L-0002', '', 9])], only(B)), { 'L-0001': 75, 'L-0002': 25 }, 'R25 of the real money is left');
  // A contribution that another payment's money had paid is left alone.
  assert.deepStrictEqual(banked(lines(paid(B, 75), use('L-0001'), paid(A, 75), use('L-0002'), undo(A, 75), paid(C, 75)), only(B)), { 'L-0001': 75, 'L-0002': 0 });
});

test('two copies undone in a row', () => {
  const h = [paid(A, 75), use('L-0001'), paid(B, 75), use('L-0002'), paid(C, 150), undo(A, 75), undo(B, 75)];
  assert.deepStrictEqual(banked(lines(...h), only(C)), { 'L-0001': 75, 'L-0002': 75 });
  // The first copy's place is taken by the second copy, and then that one is undone too.
  assert.deepStrictEqual(banked(lines(paid(A, 75), use('L-0001'), paid(B, 75), undo(A, 75), undo(B, 75), paid(C, 75)), only(C)), { 'L-0001': 75 });
});

test('contributions the undo itself put back to owed are not taken a second time, in whatever order the lines are read', () => {
  // The member had R75 of real money only: the undo gave L-0002 back, and the real money pays L-0001.
  const h = lines(paid(A, 150), use('L-0001'), use('L-0002'), paid(B, 75), again('L-0002', A), undo(A, 150));
  h[5].at = h[4].at; // as the app writes them: the same moment
  for (const x of [h, [...h].reverse()]) assert.deepStrictEqual(creditUse(x, only(B)), { 'L-0001': { used: 75, banked: 75 }, 'L-0002': { used: 75, banked: 0 } });
  // The words of the undo of a closed contribution.
  const closed = lines(paid(A, 75), use('L-0001'), undo(A, 75), [75, `L-0001 owed again: it was paid from credit, now ${A} undone`, A], paid(B, 75), use('L-0002'));
  closed[3].at = closed[2].at;
  assert.deepStrictEqual(banked(closed, only(B)), { 'L-0001': 0, 'L-0002': 75 });
});

test('a stop after the undo gives back the money that paid it then; a stop before it leaves nothing to take', () => {
  const stop = (call) => [75, `${call} was stopped: paid ahead again`];
  const h = [paid(A, 75), use('L-0001'), paid(B, 75), undo(A, 75), stop('L-0001'), use('L-0002')];
  assert.deepStrictEqual(creditUse(lines(...h), only(B)), { 'L-0001': { used: 0, banked: 0 }, 'L-0002': { used: 75, banked: 75 } });
  // Still owed when it is stopped: later money is not taken for it.
  assert.deepStrictEqual(creditUse(lines(paid(A, 75), use('L-0001'), undo(A, 75), stop('L-0001'), paid(B, 75), use('L-0002')), only(B)), { 'L-0001': { used: 0, banked: 0 }, 'L-0002': { used: 75, banked: 75 } });
  assert.deepStrictEqual(creditUse(lines(paid(A, 75), use('L-0001'), stop('L-0001'), use('L-0002'), paid(B, 75), undo(A, 75)), only(B)), { 'L-0001': { used: 0, banked: 0 }, 'L-0002': { used: 75, banked: 75 } });
});

test('gifts to help finish: a gift from a copy is paid by the real money; a gift taken back, and money given back, stay as they were', () => {
  const gift = (amount, ref) => [amount, 'Help to finish L-0001 (C-0001)', ref];
  assert.deepStrictEqual(creditUse(lines(paid(A, 30), gift(-30), paid(B, 30), undo(A, 30)), only(B)), { 'help:L-0001': { used: 30, banked: 30 } });
  // The undo took the gift back first (the same line, the other way): the contribution of the same payment is what is owed again.
  assert.deepStrictEqual(banked(lines(paid(A, 105), gift(-30, A), use('L-0002'), paid(B, 75), gift(30, A), undo(A, 105)), only(B)), { 'help:L-0001': 0, 'L-0002': 75 });
  const back = [30, 'Given back: help to finish L-0001 (C-0001)'];
  assert.deepStrictEqual(banked(lines(paid(A, 30), gift(-30), back, use('L-0002', 30)), only()), { 'help:L-0001': 0, 'L-0002': 30 });
});

test('a refund, early help and a payment set to its real amount name a payment but are not undos: as before', () => {
  for (const why of [`Given back after leaving (${A})`, `Kept for Help to finish (${A})`, `Corrected: ${A} (set to R75, the bank line)`, `Not Undone: ${A}`]) {
    const h = lines(paid(A, 75), use('L-0001'), paid(B, 150), [-75, why, A], use('L-0002'));
    assert.deepStrictEqual(banked(h, only(B)), { 'L-0001': 0, 'L-0002': 75 }, why);
  }
});

test('credit used before the money was written down, and then undone', () => {
  const h = lines([-75, 'Used for L-0001', '', 0], [150, `Paid 2 contributions in advance (${A})`, A, 5], [150, `Paid 2 contributions in advance (${B})`, B, 6], [-150, `Undone: ${A} (counted twice)`, A, 7], [-75, 'Used for L-0002', '', 8]);
  assert.deepStrictEqual(creditUse(h, only(B)), { 'L-0001': { used: 75, banked: 75 }, 'L-0002': { used: 75, banked: 75 } });
});

/* ---------- any history ---------- */

/** A small seeded generator (mulberry32), so a failure can be run again. */
const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const c2 = (x) => Math.round(x * 100) / 100;

test('4,000 invented histories: never more banked than the seen money less the seen money undone, and what was used does not change', () => {
  for (let seed = 1; seed <= 4000; seed++) {
    const rnd = dice(seed), pick = (list) => list[Math.floor(rnd() * list.length)], money = () => pick([20, 30, 35.5, 75, 100, 150, 225]);
    const list = [], live = [], gone = [], real = new Set(), used = {}, held = {};
    let inBank = 0, n = 200;
    const give = (key, v) => { used[key] = c2((used[key] || 0) + v); };
    const count = (no, v) => { if (real.has(no)) inBank += v; };
    for (let i = 0, end = 3 + Math.floor(rnd() * 14); i < end; i++) {
      const k = rnd(), call = `L-000${1 + Math.floor(rnd() * 4)}`;
      if (k < 0.35) { const no = `P-0${n++}`, amount = money(); if (rnd() < 0.5) real.add(no); live.push({ no, amount }); list.push(paid(no, amount)); count(no, amount); }
      else if (k < 0.65) { const amount = pick([45, 75]); list.push(use(call, amount)); give(call, amount); held[call] = amount; }
      else if (k < 0.72) { list.push([-30, `Help to finish ${call} (C-0001)`]); give(`help:${call}`, 30); }
      else if (k < 0.88 && live.length) {
        const p = live.splice(Math.floor(rnd() * live.length), 1)[0];
        // Sometimes the undo puts a contribution back to owed first; that money comes in under the payment's number, as the app writes it.
        if (rnd() < 0.3 && held[call]) { list.push(again(call, p.no, held[call])); count(p.no, held[call]); delete held[call]; }
        list.push(undo(p.no, p.amount)); gone.push(p); count(p.no, -p.amount);
      } else if (k < 0.93 && gone.length) { const p = gone.pop(); live.push(p); list.push([p.amount, `Paid R${p.amount} in advance (restored ${p.no})`, p.no]); count(p.no, p.amount); }
      else if (k < 0.97 && held[call]) { list.push([held[call], `${call} was stopped: paid ahead again`]); give(call, -held[call]); delete held[call]; }
      else list.push([-20, pick(['Given back after leaving (R-0001)', 'Kept for Help to finish (P-0200)', 'Taken off by an admin'])]);
    }
    const out = creditUse(lines(...list), (no) => real.has(no)), sum = Object.values(out).reduce((t, u) => t + u.banked, 0), say = `seed ${seed}: ${list.map((x) => `${x[0]} ${x[1]}`).join('; ')}`;
    assert.ok(sum <= Math.max(0, inBank) + 0.005, `${sum} banked of ${inBank} seen, ${say}`);
    for (const [key, u] of Object.entries(out)) assert.ok(u.banked >= -0.005 && u.banked <= u.used + 0.005, `${key} ${JSON.stringify(u)}, ${say}`);
    assert.deepStrictEqual(Object.fromEntries(Object.entries(out).map(([key, u]) => [key, u.used])), used, say);
  }
});

/* ---------- 2.121.0: the same money through corrections made by hand ---------- */

const D = 'P-0104', E = 'P-0105', F = 'P-0106', G = 'P-0107';
const add = (amount, reason, ref, minute) => [amount, reason, ref, minute];
/** What bankedFor counts for one contribution of R75 of one member. pays: confirmed payments; seen: the ones with a bank line. */
const forCall = (callId, creditLog, pays, seen, more = {}) => bankedFor({ callId, amount: 75, members: [{ bp: 'BP-0001', calls: { [callId]: 'credit' }, creditLog, ...more }],
  payments: pays.map((p) => ({ bp: 'BP-0001', status: 'confirmed', ...p })), lineNos: new Set(seen) }).banked;

test('early help kept, used and given in one moment: the gift takes that money, in whatever order the lines are read', () => {
  const kept = (no, amount, min) => add(-amount, `Kept for Help to finish (${no})`, no, min), used = (no, amount, min) => add(amount, `Early help used (${no})`, no, min), gift = (amount, no, min) => add(-amount, 'Help to finish L-0007 (C-0006)', no, min);
  const h = lines(add(20, 'Advance payment', '', 0), add(40, `Paid R40 in advance (${A})`, A, 1), kept(A, 40, 1), used(A, 5, 3), gift(5, A, 3), add(-20, 'Used for L-0001', '', 4));
  for (const x of [h, [...h].reverse()]) assert.deepStrictEqual(creditUse(x, only(A)), { 'help:L-0007': { used: 5, banked: 5 }, 'L-0001': { used: 20, banked: 0 } });
  for (const x of [h, [...h].reverse()]) assert.strictEqual(banked(x, only())['help:L-0007'], 0, 'the payment was not seen');
  // From two payments: the gift names only the first one.
  const two = lines(add(20, 'Advance payment', '', 0), paid(A, 3), kept(A, 3), paid(B, 2), kept(B, 2), used(A, 3, 9), used(B, 2, 9), gift(5, A, 9));
  for (const x of [two, [...two].reverse()]) assert.strictEqual(banked(x, only(A, B))['help:L-0007'], 5);
  // What is not used goes back to money paid ahead, once and as proven as it was.
  assert.deepStrictEqual(banked(lines(paid(A, 40), kept(A, 40), used(A, 5, 3), gift(5, A, 3), add(35, `Early help back to money paid ahead (${A})`, A, 4), use('L-0001', 40)), only(A)), { 'help:L-0007': 5, 'L-0001': 35 });
  // The payment's money paid a contribution before; what was kept was other money, which was not seen: never the same money twice.
  assert.deepStrictEqual(banked(lines(paid(A, 75), use('L-0001'), add(75, 'Advance payment'), kept(A, 5), used(A, 5, 6), gift(5, A, 6)), only(A)), { 'L-0001': 75, 'help:L-0007': 0 });
});

test('a use an admin put back to unpaid: the same money comes back, and what the payment was too much comes off it', () => {
  const back = (call, no, min) => add(75, `Correction: ${call} put back to unpaid; it had been paid from credit that came from ${no}`, '', min), shows = (no, min) => add(-45, `Correction: ${no} proof shows R30, not the R75 recorded`, '', min);
  const h = lines(add(75, `Paid 1 contribution in advance (${B})`, B), use('L-0001'), back('L-0001', B, 3), shows(B, 3), add(-75, 'Used for L-0002', '', 5));
  for (const x of [h, [...h].reverse()]) {
    assert.deepStrictEqual(creditUse(x, only(B)), { 'L-0001': { used: 0, banked: 0 }, 'L-0002': { used: 75, banked: 30 } });
    assert.deepStrictEqual(banked(x, only()), { 'L-0001': 0, 'L-0002': 0 });
  }
  // Other money that was there is left alone, and is not proven by it.
  const other = lines(paid(C, 75), use('L-0003'), add(75, `Paid 1 contribution in advance (${B})`, B), use('L-0001'), add(75, 'Advance payment'), back('L-0001', B, 7), shows(B, 7), use('L-0002'));
  for (const x of [other, [...other].reverse()]) {
    assert.deepStrictEqual(banked(x, only(B)), { 'L-0003': 0, 'L-0001': 0, 'L-0002': 0 }, 'the older money, not seen, is used first');
    assert.deepStrictEqual(banked([...x, ...lines(add(-75, 'Used for L-0004', '', 9))], only(B, C)), { 'L-0003': 75, 'L-0001': 0, 'L-0002': 0, 'L-0004': 30 }, 'R30 of the payment is left');
  }
  // Still in use when its amount was corrected: that part is not proven any more.
  assert.deepStrictEqual(banked(lines(paid(B, 75), use('L-0001'), shows(B, 3)), only(B)), { 'L-0001': 30 });
  // Put back with no use to give back: money nobody can place, as before.
  assert.deepStrictEqual(banked(lines(back('L-0001', B), use('L-0002')), only(B)), { 'L-0002': 0 });
});

test('credit an admin took off by hand and gave back: that same money, once, only for the words, the amount and the day', () => {
  const day = 24 * 60, off = add(-75, 'To pay for current support', '', 1), back = (words = 'Correction: the R75 taken off on 1 Dec (by hand) was a mistake; it was meant to pay L-0001', amount = 75, min = day) => add(amount, words, '', min);
  const u = (list, seen = only()) => { const h = lines(...list), tied = new Map([[h[0], 150]]); return Object.fromEntries(Object.entries(creditUse(h, seen, undefined, tied)).map(([k, x]) => [k, x.banked])); };
  const start = [add(150, 'Advance payments', '', 0), off, add(-75, 'Used for L-0001', '', 2)];
  assert.deepStrictEqual(u([...start, back(), add(-75, 'Used for L-0002', '', day + 1)]), { 'L-0001': 75, 'L-0002': 75 });
  for (const [why, x] of Object.entries({ 'another day': back('Correction: the R75 taken off on 30 Nov was a mistake'), 'another amount in the words': back('Correction: the R70 taken off on 1 Dec was a mistake'), 'another amount': back(undefined, 70), 'other words': back('Correction: R75 given back') })) {
    assert.deepStrictEqual(u([...start, x, add(-75, 'Used for L-0002', '', day + 1)]), { 'L-0001': 75, 'L-0002': 0 }, why);
  }
  assert.deepStrictEqual(u([...start, back(), back(undefined, 75, day + 1), add(-75, 'Used for L-0002', '', day + 2), add(-75, 'Used for L-0003', '', day + 3)]), { 'L-0001': 75, 'L-0002': 75, 'L-0003': 0 }, 'given back once');
  for (const no of ['Used for L-0004', 'Given back after leaving (R-0001)', `Undone: ${A} (counted twice)`, 'Correction: the R75 added on 1 Dec is not on the statement']) {
    assert.strictEqual(u([start[0], add(-75, no, '', 1), start[2], back(), add(-75, 'Used for L-0002', '', day + 1)])['L-0002'], 0, `${no} is not credit taken off by hand`);
  }
  // Then a copy that paid a contribution is undone, and the newest use is owed again: the real money pays all three.
  const h = [...start, back(), add(75, `Paid 1 contribution in advance (${C})`, C, day + 1), add(-75, 'Used for L-0002', '', day + 2), add(-75, 'Used for L-0003', '', day + 3), add(75, `Paid 1 contribution in advance (${D})`, D, day + 4),
    add(-75, 'Used for L-0004', '', day + 5), add(-75, `Undone: ${C} (counted twice)`, C, day + 6), add(75, `L-0004 owed again: it was paid from ${C}, now undone`, C, day + 6)];
  assert.deepStrictEqual(u(h, only(D)), { 'L-0001': 75, 'L-0002': 75, 'L-0003': 75, 'L-0004': 0 });
});

test('a part paid first, and a use that came back: the part still counts', () => {
  const pays = [{ no: E, amount: 90, items: ['L-0002', 'L-0003'], applied: { paid: ['L-0002'] } }, { no: G, amount: 60, items: ['ADV1'], applied: { paid: [] } }];
  const h = lines(paid(F, 75), use('L-0003'), add(75, `L-0003 owed again: it was paid from ${F}, now undone`, F, 3), add(-75, `Undone: ${F} (counted twice)`, F, 3), paid(G, 60), add(-60, 'Used for L-0003', '', 6));
  for (const x of [h, [...h].reverse()]) {
    assert.strictEqual(forCall('L-0003', x, pays, [E, G]), 75);
    assert.strictEqual(forCall('L-0003', x, pays, [G]), 60, 'the part was not seen');
    assert.strictEqual(forCall('L-0003', x, pays, [E]), 15, 'the credit was not seen');
  }
});

test('credit added by hand that is not on the statement: that money goes, also where it is in use, and never the proven money', () => {
  const at = (x) => new Date(`2026-${x}+02:00`), l = (when, amount, reason, ref) => ({ amount, reason, ...(ref ? { ref } : {}), at: at(when) });
  const gone = (when = '12-01T09:22:21') => l(when, -80, 'Correction: the R80 added as credit on 28 Nov is not on the bank statement');
  const h = [l('11-28T14:05:00', 80, 'Advance payments'), l('11-29T09:03:12', 75, `Paid 1 contribution in advance (${B})`, B), l('11-29T09:03:13', -75, 'Used for L-0001'), gone(),
    l('12-01T09:23:48', 75, `Correction: L-0001 put back to unpaid; it had been paid from credit that came from ${B}`), l('12-01T09:23:48', -45, `Correction: ${B} proof shows R30, not the R75 recorded`),
    l('12-16T10:00:00', 75, `Paid 1 contribution in advance (${C})`, C), l('12-24T10:00:00', -20, 'Help to finish L-0004 (C-0004)'), l('12-24T11:00:00', -15, 'Help to finish L-0003 (C-0003)'), l('12-29T10:00:00', -65, 'Used for L-0001'),
    l('12-29T12:00:00', 20, 'Help to finish L-0004 (C-0004), moved to L-0003 (C-0003)'), l('12-29T12:00:00', -20, 'Help to finish L-0003 (C-0003), moved from L-0004 (C-0004)')];
  const left = l('12-30T10:00:00', -75, 'Used for L-0005'), want = { 'L-0001': { used: 65, banked: 65 }, 'help:L-0004': { used: 0, banked: 0 }, 'help:L-0003': { used: 35, banked: 35 } };
  for (const x of [h, [...h].reverse()]) {
    assert.deepStrictEqual(creditUse(x, only(B, C)), want);
    assert.strictEqual(banked([...x, left], only(B, C))['L-0005'], 5, 'R5 is left: R105 in all, R30 and R75');
  }
  // A bank line that proves the entry does not save it: the correction still takes that entry's money.
  assert.deepStrictEqual(creditUse(h, only(B, C), undefined, new Map([[h[0], 80]])), want);
  assert.deepStrictEqual(creditUse(h, only(B, C), new Set([h[0]])), want);
  // Another day or another amount, or a second time: as any money taken off, the oldest first.
  const start = [h[0], h[1], h[2]], b1 = (list) => banked(list, only(B))['L-0001'];
  assert.strictEqual(b1([...start, gone()]), 75, 'the contribution is paid by the payment now');
  assert.strictEqual(b1([...start, { ...gone(), reason: 'Correction: the R80 added as credit on 27 Nov is not on the bank statement' }]), 0);
  assert.strictEqual(b1([...start, { ...gone(), amount: -70 }]), 0);
  assert.strictEqual(banked([...start, gone(), l('12-02T10:00:00', 75, `Paid 1 contribution in advance (${C})`, C), gone('12-03T10:00:00'), left], only(B, C))['L-0005'], 0, 'once');
});

test('4,000 invented histories with corrections made by hand: never more banked than the seen money, in whatever order one moment is read', () => {
  for (let seed = 1; seed <= 4000; seed++) {
    const rnd = dice(seed * 7919), pick = (list) => list[Math.floor(rnd() * list.length)], list = [], live = [], real = new Set(), held = {}, keptOf = {}, off = [], hands = [], ties = new Map();
    let proven = 0, n = 300;
    for (let i = 0, end = 4 + Math.floor(rnd() * 16); i < end; i++) {
      const k = rnd(), call = `L-000${1 + Math.floor(rnd() * 4)}`, now = (amount, reason, ref) => list.push({ amount, reason, ...(ref ? { ref } : {}), at: new Date(T0 + i * 6 * 36e5) }), p = live.length ? pick(live) : null;
      if (k < 0.25) { const no = `P-0${n++}`, amount = pick([30, 40, 75, 150]); if (rnd() < 0.5) { real.add(no); proven += amount; } live.push({ no, amount }); now(amount, `Paid R${amount} in advance (${no})`, no); if (rnd() < 0.3) { now(-5, `Kept for Help to finish (${no})`, no); keptOf[no] = 5; } }
      else if (k < 0.32) { const amount = pick([75, 80, 150]), tied = rnd() < 0.5; now(amount, 'Advance payments'); hands.push({ amount, tied, at: list[list.length - 1].at }); if (tied) { ties.set(list[list.length - 1], amount); proven += amount; } }
      else if (k < 0.38 && hands.length) { // not on the statement: of two on one day, the one no bank line proves
        const day = (x) => new Date(+x.at + 2 * 36e5).getUTCDate(), a = pick(hands), same = hands.filter((x) => x.amount === a.amount && day(x) === day(a)), x = same.find((y) => !y.tied) || same[0];
        hands.splice(hands.indexOf(x), 1); now(-x.amount, `Correction: the R${x.amount} added as credit on ${day(x)} Dec is not on the bank statement`); if (x.tied) proven -= x.amount;
      }
      else if (k < 0.52) { const amount = pick([60, 75]); now(-amount, `Used for ${call}`); held[call] = amount; }
      else if (k < 0.6) { const no = pick(Object.keys(keptOf)); if (no) { now(5, `Early help used (${no})`, no); if (rnd() < 0.8) now(-5, `Help to finish ${call} (C-0001)`, no); else list[list.length - 1].reason = `Early help back to money paid ahead (${no})`; delete keptOf[no]; } }
      else if (k < 0.68) { const amount = pick([30, 75]); now(-amount, 'To pay for current support'); off.push({ amount, at: list[list.length - 1].at }); }
      else if (k < 0.76 && off.length) { const x = pick(off), d = new Date(+x.at + 2 * 36e5); now(x.amount, `Correction: the R${x.amount} taken off on ${d.getUTCDate()} Dec was a mistake`); }
      else if (k < 0.84 && held[call]) { now(held[call], `Correction: ${call} put back to unpaid; it had been paid from credit that came from ${p ? p.no : 'P-0001'}`); delete held[call]; if (p && p.amount > 45 && rnd() < 0.5) { now(-45, `Correction: ${p.no} proof shows R${p.amount - 45}, not the R${p.amount} recorded`); p.amount -= 45; if (real.has(p.no)) proven -= 45; } }
      else if (k < 0.92 && p) { live.splice(live.indexOf(p), 1); if (held[call]) { now(held[call], `${call} owed again: it was paid from ${p.no}, now undone`, p.no); delete held[call]; } now(-p.amount, `Undone: ${p.no} (counted twice)`, p.no); if (real.has(p.no)) { proven -= p.amount; real.delete(p.no); } }
      else if (held[call]) { now(held[call], `${call} was stopped: paid ahead again`); delete held[call]; }
    }
    const of = (h) => creditUse(h, (no) => real.has(no), undefined, ties), out = of(list), sum = Object.values(out).reduce((t, u) => t + u.banked, 0), say = `seed ${seed}: ${list.map((x) => `${+x.at - T0}: ${x.amount} ${x.reason}`).join('; ')}`;
    assert.ok(sum <= proven + 0.005, `${sum} banked of ${proven} seen, ${say}`);
    for (const [key, u] of Object.entries(out)) assert.ok(u.banked >= -0.005 && u.banked <= u.used + 0.005, `${key} ${JSON.stringify(u)}, ${say}`);
    assert.deepStrictEqual(of([...list].reverse()), Object.keys(out).length ? out : {}, say);
  }
});

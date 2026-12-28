// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.112.0, money seen in the bank after an undo (banked.creditUse): a contribution first paid by a copy is paid by the member's other
// money once the copy is undone, and the same money is never counted twice. Invented payments only.
import test from 'node:test';
import assert from 'node:assert';
import { creditUse } from '../../supabase/functions/api/lib/banked.js';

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

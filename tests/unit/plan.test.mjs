// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The record form's copy of the money rules (web/admin/plan.js) must give the same answers as the server's (rules.js).
import test from 'node:test';
import assert from 'node:assert';
import * as server from '../../supabase/functions/api/lib/rules.js';
import * as web from '../../web/admin/plan.js';
import * as adminMoney from '../../web/admin/money.js';
import * as memberMoney from '../../web/member/money.js';
import { readFileSync } from 'node:fs';

test('the browser copy of allocate gives the same results as the server', () => {
  const cases = [
    { regFee: 65, levy: 75, callAmounts: { 'L-0001': 75, 'L-0002': 75 } },
    { regFee: 150, levy: 75, callAmounts: { 'L-0001': 75 }, part: { 'L-0001': 30 } },
    { regFee: 65, levy: 65, callAmounts: {}, part: { REG: 20 } },
  ];
  const itemSets = [['REG'], ['L-0001'], ['REG', 'L-0001'], ['REG', 'L-0001', 'L-0002'], ['L-0001', 'L-0002', 'ADV1'], ['ADV1'], ['ADV3'], ['ADV6'], []];
  let n = 0;
  for (const c of cases) for (const items of itemSets) for (let amount = 0; amount <= 700; amount += 1) {
    assert.deepStrictEqual(web.allocate({ ...c, amount, items }), server.allocate({ ...c, amount, items }), `${amount} ${items}`);
    n++;
  }
  for (const amount of [0, 10, 37.5, 74, 75, 112, 113, 200, 450, 1000]) for (const owed of [[], [{ no: 'REG', amount: 65, full: 65, part: 0 }, { no: 'L-0001', amount: 45, full: 75, part: 30 }]]) {
    assert.deepStrictEqual(web.defaultItems(owed, amount, 75), server.defaultItems(owed, amount, 75));
    const items = server.defaultItems(owed, amount, 75);
    assert.deepStrictEqual(web.planFor(amount, items, owed, { regFee: 65, levy: 75 }), server.planFor(amount, items, owed, { regFee: 65, levy: 75 }));
  }
  assert.ok(n > 15000);
  assert.strictEqual(adminMoney.keepsRound.toString(), server.keepsRound.toString());
  assert.strictEqual(memberMoney.keepsRound.toString(), server.keepsRound.toString());
  assert.strictEqual(memberMoney.allocate.toString(), server.allocate.toString());
  assert.strictEqual(web.ROUND, server.ROUND); assert.strictEqual(web.MAX_ADVANCE, server.MAX_ADVANCE);
  // Same source text, so a change on one side only fails here.
  assert.strictEqual(web.allocate.toString(), server.allocate.toString());
});

test('plan lines say in plain words where the money goes', () => {
  const owed = [{ no: 'L-0001', amount: 75, full: 75, part: 0 }];
  let p = web.planFor(100, ['L-0001'], owed, { levy: 75 });
  assert.deepStrictEqual(web.planLines(p, 75).map((l) => [l.kind, l.text.replace(/\s+/g, ' ')]), [['ok', 'R75 Contribution L-0001'], ['ahead', 'R25 kept for later contributions (credit)']]);
  p = web.planFor(150, ['L-0001'], owed, { levy: 75 });
  assert.match(web.planLines(p, 75)[1].text, /kept for the next contribution$/);
  p = web.planFor(30, ['L-0001'], owed, { levy: 75 });
  assert.deepStrictEqual(web.planLines(p, 75).map((l) => l.kind), ['part']);
  assert.match(web.planLines(p, 75)[0].text, /R45 still to pay/);
  p = web.planFor(78, ['L-0001'], owed, { levy: 75 });
  assert.deepStrictEqual(web.planLines(p, 75).map((l) => l.kind), ['ok', 'fund']);
  p = web.planFor(225, ['ADV3'], [], { levy: 75 });
  assert.match(web.planLines(p, 75)[0].text, /the next 3 contributions/);
});

test('a contribution closed with the member kept owing is named as closed', () => {
  const owed = [{ no: 'L-0001', amount: 75, full: 75, part: 0, closed: true }, { no: 'L-0002', amount: 75, full: 75, part: 0 }];
  const p = web.planFor(150, ['L-0001', 'L-0002'], owed, { levy: 75 });
  assert.deepStrictEqual(p.closed, ['L-0001']);
  assert.deepStrictEqual(web.planLines(p, 75).map((l) => l.text.replace(/\s+/g, ' ')), ['R75 Contribution L-0001 (closed, was owing)', 'R75 Contribution L-0002']);
  assert.strictEqual(web.planFor(75, ['L-0002'], owed, { levy: 75 }).closed, undefined);
  const old = web.planFor(75, ['L-0001'], [{ no: 'L-0001', amount: 75, full: 75, part: 0 }], { levy: 75 });
  assert.match(web.planLines(old, 75, ['L-0001'])[0].text, /\(closed, was owing\)$/);
});

test('quick amounts: what is owed, then more ahead up to the credit limit', () => {
  const owed = [{ no: 'REG', amount: 65 }, { no: 'L-0001', amount: 75 }];
  assert.deepStrictEqual(web.quickAmounts({ owed, levy: 75, room: 150 }).map((q) => [q.label.replace(/\s+/g, ' '), q.amount]), [["What's owed R140", 140], ['+1 ahead R215', 215], ['+2 ahead R290', 290]]);
  assert.deepStrictEqual(web.quickAmounts({ owed: [], levy: 75, room: 450 }).map((q) => q.amount), [75, 150, 225, 300, 375, 450]);
  assert.deepStrictEqual(web.quickAmounts({ owed: [], levy: 75, room: 0 }), []);
  assert.strictEqual(web.quickAmounts({ owed, levy: 75, room: 450 }).length, 4, 'what is owed, then +1 to +3 ahead');
});

test('the member and admin sites have the same money.js', () => {
  const a = readFileSync(new URL('../../web/admin/money.js', import.meta.url), 'utf8'), m = readFileSync(new URL('../../web/member/money.js', import.meta.url), 'utf8');
  assert.strictEqual(m, a);
  assert.strictEqual(memberMoney.allocate.toString(), server.allocate.toString());
  assert.strictEqual(memberMoney.planFor.toString(), server.planFor.toString());
  assert.strictEqual(memberMoney.defaultItems.toString(), server.defaultItems.toString());
});

test('R5 or less over (2.103.0): the cash deposit fee on cash, the member\'s own money on a bank transfer', () => {
  const k = server.keepsRound;
  assert.deepStrictEqual([{ method: 'EFT' }, { method: 'Bank deposit', from: 'Bank statement: Payment Received: A Test' }, { method: 'Cash deposit', topUpOf: 'P-0001' }].map(k), [false, false, false]);
  assert.deepStrictEqual([{ method: 'Cash deposit' }, { method: 'Cash to an admin' }, { method: 'Other' }, { method: 'Bank deposit', from: 'Bank statement: 0042 Atm Town' }, { method: 'EFT', from: 'Bank statement: Cash Deposit 0042' }, { method: 'EFT', pot: 5 }, null].map(k), [true, true, true, true, true, true, true]);
  const base = { amount: 80, regFee: 65, levy: 75, callAmounts: { 'L-0001': 75 }, items: ['L-0001'] };
  let a = server.allocate({ ...base, keepRound: false });
  assert.deepStrictEqual([a.paid, a.credit, a.roundup, a.parts], [['L-0001'], 5, 0, { reg: 0, contrib: 75, ahead: 5, extra: 0 }]);
  a = server.allocate(base);
  assert.deepStrictEqual([a.credit, a.roundup, a.parts.extra], [0, 5, 5], 'cash: as before');
  a = server.allocate({ ...base, amount: 80, items: ['ADV1'], keepRound: false });
  assert.deepStrictEqual([a.credit, a.roundup], [80, 0]);
  for (let amount = 0; amount <= 400; amount += 0.5) for (const items of [['L-0001'], ['REG', 'L-0001'], ['ADV2'], []]) {
    a = server.allocate({ ...base, amount, items, keepRound: false });
    assert.strictEqual(a.roundup, 0); assert.strictEqual(a.parts.reg + a.parts.contrib + a.parts.ahead, amount, `R${amount}: every rand is the member's`);
  }
  assert.match(server.amountNote(80, 75, { keepRound: false }), /came by bank transfer, so it is the member's own money paid ahead$/);
  assert.match(server.amountNote(80, 75), /round-up kept by the fund$/);
});

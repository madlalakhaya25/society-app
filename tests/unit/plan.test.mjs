// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The record form's copy of the money rules (web/admin/plan.js) must give the same answers as the server's (rules.js).
import test from 'node:test';
import assert from 'node:assert';
import * as server from '../../supabase/functions/api/lib/rules.js';
import * as web from '../../web/admin/plan.js';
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

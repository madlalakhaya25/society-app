// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Money check: the app's figures for comparing with the bank statement, and marking payments as seen on it.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('money');
const E = `a-${SID.slice(-6)}@test.local`;
const A = client();
const member = (n, extra) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Moneytest', cell: `082123000${n}`, status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [], ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Money Test', regFee: 65, levy: 75, coverFrom: '2026-11-23', maxMembers: 10, popiaVersion: '2026-11', owners: [E] },
    [`societies/${SID}/admins/${E}`]: { email: E, name: 'Admin A', role: 'full' },
    [`societies/${SID}/members/BP-0001`]: member(1, {
      credit: 150, calls: { 'L-0001': 'credit' },
      creditLog: [
        { amount: 150, reason: 'Paid 2 contributions in advance (P-0001)', by: 'Admin A', at: new Date('2026-11-24') },
        { amount: 75, reason: 'Paid twice on the bank statement', ref: 'P-0001', by: 'Admin A', at: new Date('2026-11-25') },
        { amount: -75, reason: 'Used for L-0001', by: 'Admin A', at: new Date('2026-11-28') },
      ],
    }),
    [`societies/${SID}/members/BP-0002`]: member(2, { calls: { 'L-0001': 'paid' } }),
    [`societies/${SID}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', amount: 150, paidOn: '2026-11-24', method: 'EFT', status: 'confirmed', items: ['ADV2'] },
    [`societies/${SID}/payments/P-0002`]: { no: 'P-0002', bp: 'BP-0002', amount: 75, paidOn: '2026-11-28', method: 'Cash to an admin', status: 'confirmed', items: ['L-0001'] },
    [`societies/${SID}/payments/P-0003`]: { no: 'P-0003', bp: 'BP-0002', amount: 65, paidOn: '2026-11-03', method: 'EFT', status: 'to-check', items: ['REG'] },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'Test Person', openedAt: new Date('2026-11-27') },
  });
});

test('the app figures: confirmed payments, credit and what a contribution call has collected', async () => {
  A.asAdmin(await adminToken(E)); await A.call('adminActivate', {}); await A.call('adminAcceptPopia', { sid: SID, agree: true });
  const f = await A.call('adminMoneyFigures', { sid: SID });
  assert.deepStrictEqual([f.regFee, f.levy, f.coverFrom], [65, 75, '2026-11-23']);
  assert.deepStrictEqual(f.payments.map((p) => [p.no, p.k, p.amount, p.seen]), [['P-0001', 'A', 150, false], ['P-0002', 'L', 75, false]], 'only confirmed payments');
  assert.strictEqual(f.creditNow, 150);
  assert.strictEqual(f.creditMembers, 1);
  assert.deepStrictEqual(f.creditEntries.map((e) => [e.amount, e.auto]), [[150, true], [75, false], [-75, false]]);
  assert.deepStrictEqual(f.calls.map((c) => [c.id, c.paid, c.fromCredit]), [['L-0001', 1, 1]]);
  assert.strictEqual(f.advance.balanced, true, 'advance received - used = what members hold');
});

test('the advance pot and who contributed to each call', async () => {
  const a = await A.call('adminAdvanceFigures', { sid: SID });
  assert.deepStrictEqual([a.pot.receivedMember, a.pot.receivedAdmin, a.pot.removed, a.pot.used, a.pot.left, a.pot.leftReturn, a.pot.balanced], [150, 75, 0, 75, 150, 0, true]);
  assert.deepStrictEqual(a.calls.map((c) => [c.id, c.paid, c.fromCredit, c.covered]), [['L-0001', 1, 1, 2]]);
  assert.deepStrictEqual(a.holders.map((h) => [h.bp, h.credit, h.whole, h.rest]), [['BP-0001', 150, 2, 0]]);
  assert.match(a.today.date, /^\d{4}-\d{2}-\d{2}$/);
});

// 2.92.4: "Save this check" was removed (the owner's decision of 26 Dec 2026): a person cannot mark payments as seen any more (a tie
// two admins make is the bank proof). Marks saved before still count, and nothing about the money changes.
test('a person cannot mark payments as seen any more; marks saved before still count, and nothing about the money changes', async () => {
  for (const nos of [['bad'], ['P-0001', 'P-0002', 'P-0003', 'P-0099']]) {
    assert.match(await errOf(A.call('adminMarkSeen', { sid: SID, nos, from: '2026-11-03', to: '2026-11-30' })), /taken away with "Save this check"/);
  }
  assert.strictEqual((await readDoc(`societies/${SID}/payments/P-0001`)).seenOnStatement, undefined, 'nothing marked');
  // Marks a person saved before 2.92.4 (made up here).
  const mark = { at: new Date('2026-12-01'), from: '2026-11-03', to: '2026-11-30', by: 'Admin A' };
  await seed({ [`societies/${SID}/payments/P-0001`]: { seenOnStatement: mark }, [`societies/${SID}/payments/P-0002`]: { seenOnStatement: mark }, [`societies/${SID}/payments/P-0003`]: { seenOnStatement: mark } }, true);
  const p1 = await readDoc(`societies/${SID}/payments/P-0001`);
  assert.strictEqual(p1.seenOnStatement.from, '2026-11-03');
  assert.strictEqual(p1.amount, 150);
  assert.strictEqual(p1.status, 'confirmed');
  const p3 = await readDoc(`societies/${SID}/payments/P-0003`);
  assert.strictEqual(p3.seenOnStatement.to, '2026-11-30', 'a waiting payment is marked too: To do shows it is in the bank');
  assert.ok(p3.seenOnStatement.by);
  assert.strictEqual(p3.status, 'to-check', 'but it is not confirmed by this');
  assert.strictEqual((await readDoc(`societies/${SID}/members/BP-0001`)).credit, 150);
  const f = await A.call('adminMoneyFigures', { sid: SID });
  assert.deepStrictEqual(f.payments.map((p) => p.seen), [true, true]);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Members send only the amount they paid: it is for everything owed (registration, then the oldest contribution), or with
// nothing owed it is paid ahead; the credit limit is checked before saving and the plan is stored.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, errOf, PDF } from './helpers.mjs';

const SID = newSid('mamt');
const M = client(), N = client();
const file = { type: 'application/pdf', data: PDF };
const member = (bp, extra) => ({ bp, name: 'Amount', surname: 'Membertest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Member Amount Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11' },
    [`societies/${SID}/calls/L-0002`]: { id: 'L-0002', open: true, person: 'Later Test', amount: 75, openedAt: new Date('2026-11-10') },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', open: true, person: 'Older Test', amount: 75, openedAt: new Date('2026-11-01') },
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', { regFee: { status: 'unpaid' } }),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', { calls: { 'L-0001': 'paid', 'L-0002': 'paid' }, credit: 375 }),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`societies/${SID}/private/codes/members/BP-0002`]: { hash: await codeHash(SID, 'BP-0002', '1234') },
    [`societies/${SID}/private/counters`]: { nextPay: 0 },
  });
});

test('a member sends only the amount', async () => {
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '1234' })).token);
  N.asMember((await N.call('memberSignIn', { sid: SID, bp: 'BP-0002', cell: '0821230000', code: '1234' })).token);
  const send = (who, amount, extra) => who.call('submitPayment', { amount, paidOn: '2026-11-23', method: 'EFT', file, ...extra });

  // R140: registration, then the older L-0001; L-0002 stays owed.
  const p1 = await send(M, 140);
  assert.deepStrictEqual(p1.items, ['REG', 'L-0001', 'L-0002']);
  const d1 = await readDoc(`societies/${SID}/payments/${p1.payNo}`);
  assert.deepStrictEqual(d1.plan.paid, ['REG', 'L-0001']); assert.deepStrictEqual(d1.plan.short, { 'L-0002': 75 }); assert.ok(!d1.recordedBy);

  // Nothing owed and R375 credit: R75 more fits (6 × R75). R50 more after that is over the limit, but already paid:
  // it is kept as credit, with a note for the admin who checks it.
  const p2 = await send(N, 75);
  assert.deepStrictEqual(p2.items, ['ADV1']);
  const d2 = await readDoc(`societies/${SID}/payments/${p2.payNo}`);
  assert.strictEqual(d2.plan.credit, 75); assert.doesNotMatch(d2.checks, /usual limit/);
  const p3 = await send(N, 50, { paidOn: '2026-11-24' });
  const d3 = await readDoc(`societies/${SID}/payments/${p3.payNo}`);
  assert.strictEqual(d3.plan.credit, 50);
  assert.match(d3.checks, /R50 more than the usual limit of 6 contributions ahead \(R450\): kept as credit anyway/);
});

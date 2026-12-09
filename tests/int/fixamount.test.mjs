// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// An admin sets a waiting payment's amount to what the slip shows (the member typed R75, the slip says R150). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, freshPdf } from './helpers.mjs';

const SID = newSid('fixa');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const A = client(), B = client(), M1 = client();
const doc = (p) => readDoc(`societies/${SID}/${p}`);

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Fix Amount Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'Member1', surname: 'Fixtest', cell: '0821250001', status: 'active', joinedAt: new Date('2026-10-01'),
      regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'New Person', openedAt: new Date('2026-11-30'), due: new Date(Date.now() + 5 * 864e5) },
    [`societies/${SID}/private/counters`]: { nextPay: 0 },
  });
  for (const [c, e] of [[A, E.a], [B, E.b]]) { c.asAdmin(await adminToken(e)); await c.call('adminActivate', {}); await c.call('adminAcceptPopia', { sid: SID, agree: true }); }
  M1.asMember((await M1.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821250001', code: '1234' })).token);
});

test('the amount is set to the slip, the plan is worked out again, and a different admin confirms it', async () => {
  const p = await M1.call('submitPayment', { amount: 75, paidOn: '2026-12-01', method: 'EFT', file: freshPdf() });
  assert.match(await errOf(A.call('adminFixAmount', { sid: SID, no: p.payNo, amount: 75 })), /already R75/);
  assert.match(await errOf(A.call('adminFixAmount', { sid: SID, no: p.payNo, amount: 0 })), /check the amount/);
  const r = await A.call('adminFixAmount', { sid: SID, no: p.payNo, amount: 150 });
  assert.strictEqual(r.amount, 150);
  const d = await doc(`payments/${p.payNo}`);
  assert.strictEqual(d.amount, 150);
  assert.strictEqual(d.plan.credit, 75);
  assert.match(d.checks, /Amount changed from R75 to R150 by Admin A/);
  assert.match(d.checks, /R150 paid, R75 due: the extra R75 becomes credit/);
  assert.strictEqual(d.fixes.at(-1).what, 'amount');
  // The admin who changed it cannot confirm it; a different admin can.
  assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no: p.payNo, decision: 'confirmed' })), /You changed the amount/);
  await B.call('adminDecidePayment', { sid: SID, no: p.payNo, decision: 'confirmed' });
  const m = await doc('members/BP-0001');
  assert.strictEqual(m.calls['L-0001'], 'paid');
  assert.strictEqual(Number(m.credit), 75);
  assert.strictEqual((await doc(`ledger/pay-${p.payNo}`)).amount, 150);
  // Once decided, the amount can no longer be changed.
  assert.match(await errOf(A.call('adminFixAmount', { sid: SID, no: p.payNo, amount: 225 })), /waiting for a check/);
});

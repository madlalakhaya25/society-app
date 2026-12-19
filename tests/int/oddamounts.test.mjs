// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Payments that are not the exact amount: extra becomes credit, up to R5 over is a round-up kept by the fund, short stays unpaid
// until topped up (2.30.0: by any amount; before, R5 short counted as paid).
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken } from './helpers.mjs';

const SID = newSid('odd');
const A = client(), B = client();
const tag = SID.slice(-6);
const EMAIL = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const member = (bp, name, extra) => ({ bp, name, surname: 'Oddtest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Odd Test Society', regFee: 150, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [EMAIL.a] },
    [`societies/${SID}/admins/${EMAIL.a}`]: { email: EMAIL.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${EMAIL.b}`]: { email: EMAIL.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', open: true, person: 'Gogo Test', amount: 75, openedAt: new Date('2026-11-01') },
    [`societies/${SID}/calls/L-0002`]: { id: 'L-0002', open: true, person: 'Mkhulu Test', amount: 75, openedAt: new Date('2026-11-10') },
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', 'Extra'),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', 'Short', { onHold: { callId: 'L-0001' } }),
    [`societies/${SID}/members/BP-0003`]: member('BP-0003', 'Round'),
    [`societies/${SID}/members/BP-0004`]: member('BP-0004', 'Close'),
    [`societies/${SID}/private/counters`]: { nextBp: 4 },
  });
});

test('odd amounts are applied when a second admin confirms', async () => {
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, EMAIL.a); await signIn(B, EMAIL.b);
  const rec = (bp, items, amount) => A.call('adminRecordCash', { sid: SID, bp, items, amount, paidOn: '2026-11-20', method: 'Cash to an admin' });
  const ok = (no) => B.call('adminDecidePayment', { sid: SID, no, decision: 'confirmed' });
  const mem = async (bp) => await readDoc(`societies/${SID}/members/${bp}`);
  const pay = async (no) => await readDoc(`societies/${SID}/payments/${no}`);
  const entry = async (no) => await readDoc(`societies/${SID}/ledger/pay-${no}`);

  // R165 for L-0001: paid, the extra R90 becomes credit, which pays the open L-0002 by itself (R15 left).
  const p1 = await rec('BP-0001', ['L-0001'], 165);
  assert.strictEqual((await pay(p1.payNo)).due, 75);
  assert.match((await pay(p1.payNo)).checks, /extra R90 becomes credit/);
  const r1 = await ok(p1.payNo);
  let m = await mem('BP-0001');
  assert.strictEqual(m.calls['L-0001'], 'paid'); assert.strictEqual(m.calls['L-0002'], 'credit'); assert.strictEqual(m.credit, 15);
  assert.ok(m.creditLog.some((c) => c.amount === 90 && c.ref === p1.payNo && /^Paid R90 in advance/.test(c.reason)));
  assert.deepStrictEqual((await entry(p1.payNo)).parts, { reg: 0, contrib: 75, ahead: 90, extra: 0 });
  assert.match(decodeURIComponent(r1.thanks.wa), /R90 is kept as credit/);

  // R30 for L-0001: stays unpaid (and on hold), R45 still to pay. Then R45 tops it up and the hold ends.
  const p2 = await rec('BP-0002', ['L-0001'], 30);
  const r2 = await ok(p2.payNo);
  m = await mem('BP-0002');
  assert.ok(!m.calls['L-0001']); assert.deepStrictEqual(m.part, { 'L-0001': 30 }); assert.ok(m.onHold, 'still on hold until topped up');
  assert.deepStrictEqual((await pay(p2.payNo)).applied.short, { 'L-0001': 45 });
  assert.match(decodeURIComponent(r2.thanks.wa), /R45 for L-0001 is still to pay/);
  const p3 = await rec('BP-0002', ['L-0001'], 45);
  assert.strictEqual((await pay(p3.payNo)).due, 45, 'only the rest is due');
  assert.ok(!(await pay(p3.payNo)).checks, 'the exact rest has nothing to check');
  await ok(p3.payNo);
  m = await mem('BP-0002');
  assert.strictEqual(m.calls['L-0001'], 'paid'); assert.ok(!m.part); assert.ok(!m.onHold);

  // R80: paid, R5 round-up kept by the fund (no credit). R70 (2.30.0): R5 short, so it stays owed until the R5 is paid.
  const p4 = await rec('BP-0003', ['L-0001'], 80); await ok(p4.payNo);
  m = await mem('BP-0003');
  assert.strictEqual(m.calls['L-0001'], 'paid'); assert.ok(!(m.credit > 0));
  assert.deepStrictEqual((await entry(p4.payNo)).parts, { reg: 0, contrib: 75, ahead: 0, extra: 5 });
  const p5 = await rec('BP-0004', ['L-0001'], 70); await ok(p5.payNo);
  m = await mem('BP-0004');
  assert.ok(!m.calls['L-0001']); assert.deepStrictEqual(m.part, { 'L-0001': 70 });
  assert.deepStrictEqual((await pay(p5.payNo)).applied.short, { 'L-0001': 5 });
  assert.match((await pay(p5.payNo)).checks, /R5 short, so what it does not cover stays owed/);
  assert.deepStrictEqual((await entry(p5.payNo)).parts, { reg: 0, contrib: 70, ahead: 0, extra: 0 });
  const p6 = await rec('BP-0004', ['L-0001'], 5); await ok(p6.payNo);
  m = await mem('BP-0004');
  assert.strictEqual(m.calls['L-0001'], 'paid'); assert.ok(!m.part);
});

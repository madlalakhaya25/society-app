// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Recording a payment amount first: adminOwed says what is owed, no items means everything owed (registration, then the
// oldest contribution), nothing owed means paid ahead, the credit limit is checked before saving, and the plan is stored.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken } from './helpers.mjs';

const SID = newSid('recamt');
const A = client(), B = client();
const tag = SID.slice(-6);
const EMAIL = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const member = (bp, name, extra) => ({ bp, name, surname: 'Amounttest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], ...extra });
const PDF = Buffer.from('%PDF-1.4 recamt').toString('base64');

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Amount Test Society', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [EMAIL.a] },
    [`societies/${SID}/admins/${EMAIL.a}`]: { email: EMAIL.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${EMAIL.b}`]: { email: EMAIL.b, name: 'Admin B', role: 'full' },
    // L-0002 is listed first but opened later: the older L-0001 is paid first.
    [`societies/${SID}/calls/L-0002`]: { id: 'L-0002', open: true, person: 'Mkhulu Test', amount: 75, openedAt: new Date('2026-11-10') },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', open: true, person: 'Gogo Test', amount: 75, openedAt: new Date('2026-11-01') },
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', 'Newcomer', { regFee: { status: 'unpaid' } }),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', 'Ahead', { calls: { 'L-0001': 'paid', 'L-0002': 'paid' } }),
    [`societies/${SID}/members/BP-0003`]: member('BP-0003', 'Full', { calls: { 'L-0001': 'paid', 'L-0002': 'paid' }, credit: 400 }),
    [`societies/${SID}/members/BP-0004`]: member('BP-0004', 'Short'),
    [`societies/${SID}/private/counters`]: { nextBp: 4 },
  });
});

test('amount first: owed list, everything owed by default, paid ahead, credit limit, plan stored', async () => {
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, EMAIL.a); await signIn(B, EMAIL.b);
  const pay = async (no) => await readDoc(`societies/${SID}/payments/${no}`);
  const mem = async (bp) => await readDoc(`societies/${SID}/members/${bp}`);
  const rec = (bp, amount, extra) => A.call('adminRecordCash', { sid: SID, bp, amount, paidOn: '2026-11-20', method: 'Cash to an admin', ...extra });
  const errOf = (p) => p.then(() => 'no error', (e) => e.message);

  // What is owed: registration, then the oldest contribution first.
  const o = await A.call('adminOwed', { sid: SID, bp: 'BP-0001' });
  assert.deepStrictEqual(o.owed.map((x) => x.no), ['REG', 'L-0001', 'L-0002']);
  assert.strictEqual(o.levy, 75); assert.strictEqual(o.regFee, 65); assert.strictEqual(o.room, 450);

  // R140 with nothing chosen: registration and L-0001 paid, L-0002 still owed (R75 short).
  const p1 = await rec('BP-0001', 140);
  assert.deepStrictEqual(p1.items, ['REG', 'L-0001', 'L-0002']);
  const d1 = await pay(p1.payNo);
  assert.deepStrictEqual(d1.plan.paid, ['REG', 'L-0001']); assert.deepStrictEqual(d1.plan.short, { 'L-0002': 75 });
  assert.strictEqual(d1.recordedByName, 'Admin A'); assert.strictEqual(d1.source, 'cash');
  // What the waiting payment pays is left out of what is owed now; L-0002, which it does not reach, is still owed (2.55.6).
  assert.deepStrictEqual((await A.call('adminOwed', { sid: SID, bp: 'BP-0001' })).owed.map((x) => [x.no, x.amount]), [['L-0002', 75]]);
  await B.call('adminDecidePayment', { sid: SID, no: p1.payNo, decision: 'confirmed' });
  let m = await mem('BP-0001');
  assert.strictEqual(m.regFee.status, 'paid'); assert.strictEqual(m.calls['L-0001'], 'paid'); assert.ok(!m.calls['L-0002']);

  // Nothing owed: R150 is two contributions ahead, kept as credit.
  const p2 = await rec('BP-0002', 150, { method: 'EFT', file: { type: 'application/pdf', data: PDF } });
  assert.deepStrictEqual(p2.items, ['ADV2']);
  const d2 = await pay(p2.payNo);
  assert.strictEqual(d2.plan.credit, 150); assert.strictEqual(d2.source, 'proof');
  await B.call('adminDecidePayment', { sid: SID, no: p2.payNo, decision: 'confirmed' });
  assert.strictEqual((await mem('BP-0002')).credit, 150);

  // R400 credit already: R75 more goes over 6 × R75. The money is already paid, so it is kept as credit, with a note.
  assert.strictEqual((await A.call('adminOwed', { sid: SID, bp: 'BP-0003' })).room, 50);
  const p3 = await rec('BP-0003', 75);
  const d3 = await pay(p3.payNo);
  assert.strictEqual(d3.plan.credit, 75);
  assert.match(d3.checks, /R25 more than the usual limit of 6 contributions ahead \(R450\): kept as credit anyway/);
  assert.strictEqual((await A.call('adminOwed', { sid: SID, bp: 'BP-0003' })).room, 0, 'credit waiting for a check counts');
  await B.call('adminDecidePayment', { sid: SID, no: p3.payNo, decision: 'confirmed' });
  assert.strictEqual((await mem('BP-0003')).credit, 475);

  // Changing what it is for still works: only L-0002, the extra becomes credit.
  const p4 = await rec('BP-0004', 100, { items: ['L-0002'] });
  assert.deepStrictEqual(p4.items, ['L-0002']); assert.strictEqual((await pay(p4.payNo)).plan.credit, 25);

  // From the bank statement: everything owed, stored as from the statement.
  const p5 = await A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0004', amount: 75, date: '2026-11-21', line: '21 Nov BP0004 AMOUNTTEST 75.00' });
  const d5 = await pay(p5.payNo);
  assert.deepStrictEqual(d5.items, ['L-0001']); assert.strictEqual(d5.source, 'statement'); assert.deepStrictEqual(d5.plan.paid, ['L-0001']);
});

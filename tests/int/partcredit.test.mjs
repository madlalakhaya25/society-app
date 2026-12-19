// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.22.4: credit finishes a part-paid contribution; undoing a payment that finished one keeps the earlier part; Repair tools >
// Part payments (adminRecountParts) puts back a part payment an earlier undo lost. All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf, approved } from './helpers.mjs';

const SID = newSid('partcr');
const A = client(), B = client();
const tag = SID.slice(-6);
const EMAIL = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const member = (bp, name, extra) => ({ bp, name, surname: 'Parttest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Part Test Society', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [EMAIL.a] },
    [`societies/${SID}/admins/${EMAIL.a}`]: { email: EMAIL.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${EMAIL.b}`]: { email: EMAIL.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', open: true, person: 'Gogo Test', amount: 75, openedAt: new Date('2026-11-01') },
    [`societies/${SID}/calls/L-0002`]: { id: 'L-0002', open: true, person: 'Mkhulu Test', amount: 75, openedAt: new Date('2026-11-10') },
    // R15 towards L-0001 and R65 credit: R60 is still to pay, so the credit finishes it.
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', 'Credit', { calls: { 'L-0002': 'paid' }, part: { 'L-0001': 15 }, credit: 65, onHold: { callId: 'L-0001', since: new Date('2026-11-20') } }),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', 'Undo'),
    // As an undo before 2.22.4 left it: P-0901 kept R55 towards L-0002, but her record lost it.
    [`societies/${SID}/members/BP-0003`]: member('BP-0003', 'Repair', { calls: { 'L-0001': 'paid' } }),
    [`societies/${SID}/payments/P-0901`]: { no: 'P-0901', bp: 'BP-0003', status: 'confirmed', amount: 130, items: ['L-0001', 'L-0002'], paidOn: '2026-11-20',
      decidedAt: new Date('2026-11-21'), applied: { paid: ['L-0001'], credit: 0, roundup: 0, short: { 'L-0002': 20 }, parts: { reg: 0, contrib: 130, ahead: 0, extra: 0 } } },
    [`societies/${SID}/private/counters`]: { nextBp: 3 },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, EMAIL.a); await signIn(B, EMAIL.b);
});

const mem = (bp) => readDoc(`societies/${SID}/members/${bp}`);

test('the hold check pays a part-paid contribution from credit: only the rest, the part cleared, the hold lifted', async () => {
  await A.call('adminRunHoldCheck', { sid: SID });
  const m = await mem('BP-0001');
  assert.deepStrictEqual([m.calls['L-0001'], m.credit, m.part, m.partBeforeCredit, m.onHold], ['credit', 5, undefined, { 'L-0001': 15 }, undefined]);
  assert.ok(m.creditLog.some((c) => c.amount === -60 && c.reason === 'Used for L-0001'));
});

test('undoing a payment that finished a part-paid contribution keeps the earlier part', async () => {
  const rec = (items, amount) => A.call('adminRecordCash', { sid: SID, bp: 'BP-0002', items, amount, paidOn: '2026-11-20', method: 'Cash to an admin' });
  const p1 = await rec(['L-0001', 'L-0002'], 100);
  await B.call('adminDecidePayment', { sid: SID, no: p1.payNo, decision: 'confirmed' });
  assert.deepStrictEqual((await mem('BP-0002')).part, { 'L-0002': 25 });
  const p2 = await rec(['L-0002'], 150);
  await B.call('adminDecidePayment', { sid: SID, no: p2.payNo, decision: 'confirmed' });
  let m = await mem('BP-0002');
  assert.deepStrictEqual([m.calls['L-0002'], m.credit, m.part], ['paid', 100, undefined]);
  assert.deepStrictEqual((await readDoc(`societies/${SID}/payments/${p2.payNo}`)).applied.partBefore, { 'L-0002': 25 });
  const dry = await A.call('adminUndoPayment', { sid: SID, no: p2.payNo, dryRun: true });
  assert.deepStrictEqual([dry.owes, dry.kept], [['L-0002'], { 'L-0002': 25 }]);
  await approved(A, B, 'adminUndoPayment', { sid: SID, no: p2.payNo, reason: 'Recorded twice by mistake' }); // 2.31.0: a second admin approves
  m = await mem('BP-0002');
  assert.deepStrictEqual([m.calls['L-0002'], m.credit, m.part], [undefined, 0, { 'L-0002': 25 }]);
});

test('Repair tools > Part payments: check, then save what was shown; only the part changes', async () => {
  const before = await mem('BP-0003');
  const dry = await A.call('adminRecountParts', { sid: SID, bp: 'BP-0003', dryRun: true });
  assert.deepStrictEqual([dry.changes, dry.unsure, dry.seen], [[{ id: 'L-0002', was: 0, now: 55, from: 'P-0901' }], [], 'L-0002:0>55']);
  assert.match(await errOf(A.call('adminRecountParts', { sid: SID, bp: 'BP-0003', seen: '' })), /Something changed since you checked/);
  await A.call('adminRecountParts', { sid: SID, bp: 'BP-0003', seen: dry.seen });
  const m = await mem('BP-0003');
  assert.deepStrictEqual([m.part, m.calls, m.credit || 0], [{ 'L-0002': 55 }, before.calls, before.credit || 0]);
});

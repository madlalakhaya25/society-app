// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Closing a contribution that members still owe: each is kept owing (it stays on their account, with their hold, until
// paid) or removed (rule 7.2). Credit pays it first; a member with a payment waiting cannot be removed. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('close');
const A = client(), B = client(), L = client();
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, l: `l-${tag}@test.local` };
const member = (bp, extra) => ({ bp, name: 'Close', surname: 'Test' + bp.slice(-1), cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Close Test', regFee: 65, levy: 75, maxMembers: 20, popiaVersion: '2026-11' },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Helper', role: 'limited' },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', open: true, person: 'Gogo Close', amount: 75, openedAt: new Date('2026-11-28'), due: new Date('2026-12-01T18:00:00Z') },
    [`societies/${SID}/calls/L-0002`]: { id: 'L-0002', open: true, person: 'Mkhulu Close', amount: 75, openedAt: new Date('2026-12-02'), due: new Date('2030-01-01') },
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', { calls: { 'L-0001': 'paid' } }),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', { onHold: { since: new Date('2026-12-01T19:00:00Z'), callId: 'L-0001' } }),
    [`societies/${SID}/members/BP-0003`]: member('BP-0003'),
    [`societies/${SID}/members/BP-0004`]: member('BP-0004', { credit: 75, onHold: { since: new Date('2026-12-01T19:00:00Z'), callId: 'L-0001' } }),
    [`societies/${SID}/members/BP-0005`]: member('BP-0005', { regFee: { status: 'unpaid' } }),
    [`societies/${SID}/members/BP-0006`]: member('BP-0006'),
    // Joined after L-0001 was due: does not owe it (decided 2 Dec), even with credit.
    [`societies/${SID}/members/BP-0007`]: member('BP-0007', { joinedAt: new Date('2026-12-02T10:00:00Z'), credit: 75 }),
    // Joined after L-0001 was due but was put on hold for it before this rule: the hold check lifts it.
    [`societies/${SID}/members/BP-0008`]: member('BP-0008', { joinedAt: new Date('2026-12-02T10:00:00Z'), calls: { 'L-0002': 'paid' }, onHold: { since: new Date('2026-12-02T11:00:00Z'), callId: 'L-0001' } }),
    [`societies/${SID}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0006', member: 'Close Test6', amount: 75, due: 75, items: ['L-0001'], paidOn: '2026-12-02', method: 'EFT', status: 'to-check', recordedBy: E.a },
    [`societies/${SID}/private/counters`]: { nextPay: 1 },
  });
});

test('closing asks for a choice for everyone who owes; kept owing stays owed with the hold until paid; removed members leave', async () => {
  for (const [who, e] of [[A, E.a], [B, E.b], [L, E.l]]) { who.asAdmin(await adminToken(e)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  const close = (who, extra) => who.call('adminCloseCall', { sid: SID, callId: 'L-0001', ...extra });
  assert.match(await errOf(close(L, { others: 'keep' })), /Only full admins/);
  // BP-0004's credit pays it first, so only BP-0002, BP-0003 and BP-0006 still owe it (BP-0005 has not paid registration).
  const msg = await errOf(close(A, {}));
  assert.match(msg, /Choose "keep owing" or "remove"/);
  assert.match(msg, /BP-0002/); assert.match(msg, /BP-0003/); assert.match(msg, /BP-0006/);
  assert.doesNotMatch(msg, /BP-0004|BP-0005|BP-0001|BP-0007|BP-0008/);
  assert.ok(!(await readDoc(`societies/${SID}/members/BP-0008`)).onHold, 'hold lifted: joined after L-0001 was due');
  // Their credit paid L-0002 (due after they joined), not L-0001; nothing is owed.
  const seven = await readDoc(`societies/${SID}/members/BP-0007`);
  assert.deepStrictEqual([seven.calls['L-0001'], seven.calls['L-0002'], seven.credit, !!seven.onHold], [undefined, 'credit', 0, false]);
  assert.deepStrictEqual((await A.call('adminOwed', { sid: SID, bp: 'BP-0007' })).owed, []);
  assert.deepStrictEqual([(await readDoc(`societies/${SID}/members/BP-0004`)).calls['L-0001'], !!(await readDoc(`societies/${SID}/members/BP-0004`)).onHold], ['credit', false], 'credit paid it, hold lifted');
  assert.match(await errOf(close(A, { decisions: { 'BP-0006': 'remove' }, others: 'keep', reason: 'Did not pay within 7 days (rule 7.2)' })), /BP-0006 has a payment for L-0001 waiting for a check/);
  assert.match(await errOf(close(A, { decisions: { 'BP-0003': 'remove' }, others: 'keep', reason: '' })), /Say why/);
  // 2.31.0: removing members at closing needs a second full admin: asked now, nothing closes until a different full admin approves.
  const asked = await close(A, { decisions: { 'BP-0003': 'remove' }, others: 'keep', reason: 'Did not pay within 7 days (rule 7.2)' });
  assert.strictEqual(asked.waiting, true);
  assert.deepStrictEqual([(await readDoc(`societies/${SID}/calls/L-0001`)).open, (await readDoc(`societies/${SID}/members/BP-0003`)).status], [true, 'active'], 'nothing changed yet');
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  assert.match(await errOf(L.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /Only full admins/);
  const r = (await B.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })).result;
  assert.deepStrictEqual([r.kept.sort(), r.removed], [['BP-0002', 'BP-0006'], ['BP-0003']]);
  const call = await readDoc(`societies/${SID}/calls/L-0001`);
  assert.deepStrictEqual([call.open, call.keptOwing.sort(), call.removedAtClose], [false, ['BP-0002', 'BP-0006'], ['BP-0003']]);
  assert.match(await errOf(close(A, { others: 'keep' })), /already closed/);
  const three = await readDoc(`societies/${SID}/members/BP-0003`);
  assert.deepStrictEqual([three.status, three.leftReason], ['left', 'Did not pay within 7 days (rule 7.2) (L-0001 not paid)']);
  // Kept owing: still owed (first, before L-0002), still on hold; the record form pays it first.
  const two = await readDoc(`societies/${SID}/members/BP-0002`);
  assert.strictEqual(two.arrears['L-0001'].amount, 75); assert.strictEqual(two.onHold.callId, 'L-0001');
  const owed = await A.call('adminOwed', { sid: SID, bp: 'BP-0002' });
  assert.deepStrictEqual(owed.owed.map((o) => o.no), ['L-0001', 'L-0002']);
  const p = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0002', amount: 75, paidOn: '2026-12-02', method: 'Cash to an admin' });
  assert.deepStrictEqual(p.items, ['L-0001', 'L-0002']); assert.deepStrictEqual(p.plan.paid, ['L-0001']);
  await B.call('adminDecidePayment', { sid: SID, no: p.payNo, decision: 'confirmed' });
  const after = await readDoc(`societies/${SID}/members/BP-0002`);
  assert.deepStrictEqual([after.calls['L-0001'], !!after.arrears, !!after.onHold], ['paid', false, false], 'paid: no longer owed, hold lifted');
  // The payment that was waiting at closing still pays it when confirmed.
  await B.call('adminDecidePayment', { sid: SID, no: 'P-0001', decision: 'confirmed' });
  const six = await readDoc(`societies/${SID}/members/BP-0006`);
  assert.deepStrictEqual([six.calls['L-0001'], !!six.arrears], ['paid', false]);
});

test('closing a contribution everyone has paid needs no choices', async () => {
  await seed({ [`societies/${SID}/members/BP-0002`]: { calls: { 'L-0001': 'paid', 'L-0002': 'paid' } } }, true);
  await seed({ [`societies/${SID}/members/BP-0004`]: { calls: { 'L-0001': 'credit', 'L-0002': 'paid' } } }, true);
  await seed({ [`societies/${SID}/members/BP-0006`]: { calls: { 'L-0001': 'paid', 'L-0002': 'paid' } } }, true);
  await seed({ [`societies/${SID}/members/BP-0001`]: { calls: { 'L-0001': 'paid', 'L-0002': 'paid' } } }, true);
  const r = await A.call('adminCloseCall', { sid: SID, callId: 'L-0002' });
  assert.deepStrictEqual([r.kept, r.removed], [[], []]);
  assert.strictEqual((await readDoc(`societies/${SID}/calls/L-0002`)).open, false);
});

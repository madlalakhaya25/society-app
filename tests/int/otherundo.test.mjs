// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.91.1 against the real store: undoing confirmed other money (asked by one full admin, approved by another, a new ledger entry, the record
// kept as undone) and rejecting several payments at once (each as the single Reject). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('otherundo');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local` };
const A = client(), B = client(), C = client();
const member = (n) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Undotest', cell: `082123400${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] });
const pay = (no, bp) => ({ no, bp, amount: 75, items: ['L-0001'], status: 'to-check', paidOn: '2026-12-12', method: 'EFT', receivedAt: new Date('2026-12-12T08:00:00Z') });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Undo Test', regFee: 65, levy: 75, payout: 15000, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: member(1),
    [`societies/${SID}/members/BP-0002`]: member(2),
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'New Person', openedAt: new Date('2026-12-10') },
    [`societies/${SID}/payments/P-0001`]: pay('P-0001', 'BP-0001'),
    [`societies/${SID}/payments/P-0002`]: pay('P-0002', 'BP-0002'),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(B, E.b); await signIn(C, E.c);
});

test('other money: one admin asks to undo it, a different full admin approves; it stays, undone, and a new entry takes it out', async () => {
  const { no } = await A.call('adminOtherAdd', { sid: SID, dir: 'out', amount: 7.5, day: '2026-12-08', reason: 'Bank charges', bankRef: 'FEE 1' });
  await B.call('adminOtherDecide', { sid: SID, no, decision: 'confirmed' });
  assert.match(await errOf(C.call('adminOtherUndo', { sid: SID, no, reason: 'Recorded twice' })), /full admins/);
  assert.match(await errOf(A.call('adminOtherUndo', { sid: SID, no, reason: 'no' })), /at least 3 letters/);
  const ask = await A.call('adminOtherUndo', { sid: SID, no, reason: 'Recorded twice' });
  assert.ok(ask.waiting);
  assert.strictEqual((await readDoc(`societies/${SID}/others/${no}`)).status, 'confirmed', 'nothing changes when it is asked');
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no: ask.no, decision: 'confirmed' })), /asked for this yourself/);
  await B.call('adminFixDecide', { sid: SID, no: ask.no, decision: 'confirmed' });
  const o = await readDoc(`societies/${SID}/others/${no}`);
  assert.deepStrictEqual([o.status, o.undoneReason, o.undoneFix], ['undone', 'Recorded twice', ask.no]);
  const u = await readDoc(`societies/${SID}/ledger/oth-${no}-undo`);
  assert.deepStrictEqual([u.dir, u.kind, u.amount, u.day, u.reverses], ['out', 'other', -7.5, '2026-12-08', `oth-${no}`]);
  assert.ok(await readDoc(`societies/${SID}/ledger/oth-${no}`), 'the first entry stays');
  const L = await B.call('adminLedger', { sid: SID });
  assert.ok(L.check.ok, JSON.stringify(L.check));
  assert.match(await errOf(B.call('adminOtherUndo', { sid: SID, no, reason: 'Again please' })), /already undone/);
});

test('reject several: each payment as its own Reject; one that is not there says so on its row', async () => {
  assert.match(await errOf(C.call('adminRejectPayments', { sid: SID, nos: ['P-0001'], memberWhy: 'double' })), /full admins/);
  const r = await A.call('adminRejectPayments', { sid: SID, nos: ['P-0001', 'P-0009', 'P-0002'], memberWhy: 'double' });
  assert.deepStrictEqual(r.results.map((x) => [x.key, x.ok]), [['P-0001', true], ['P-0009', false], ['P-0002', true]]);
  assert.match(r.results[1].error, /Payment not found/);
  for (const n of ['P-0001', 'P-0002']) {
    const p = await readDoc(`societies/${SID}/payments/${n}`);
    assert.deepStrictEqual([p.status, p.memberWhy], ['rejected', 'double']);
  }
});

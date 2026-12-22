// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.37.0: restore a payment undone by mistake as the same money as another one. One made-up R150 slip became two R75 payments; the
// second is undone as a copy of the first (with the real undo and its second admin), then a super admin asks to restore it and a
// different full admin approves. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf, approved } from './helpers.mjs';

const SID = newSid('restore');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local` };
const SU = client(), A = client(), B = client(), C = client();
const H = 36e5, now = Date.now();
const GOT = new Date(now - 72 * H); // when the second payment reached the app
const DUE = new Date(now - 2 * H); // L-0002's due time: after the money was there
const member = { bp: 'BP-0001', name: 'Member1', surname: 'Restoretest', cell: '0821236001', status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] };
const pay = (no, extra) => ({ no, bp: 'BP-0001', amount: 75, items: ['ADV1'], status: 'to-check', paidOn: '2026-12-01', method: 'EFT', fileHash: 'one-r150-slip', ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Restore Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.s] },
    [`societies/${SID}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: { ...member, credit: 75, creditLog: [{ amount: 75, reason: 'Paid ahead: P-0002', by: 'Admin A', at: new Date(GOT) }] },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'First Person', openedAt: new Date(now - 96 * H), due: new Date(now + 24 * H) },
    // P-0002 was confirmed before 2.6.0 (as in undo.test.mjs), with its ledger entry and the R75 credit it gave.
    [`societies/${SID}/payments/P-0001`]: pay('P-0001', { receivedAt: new Date(GOT.getTime() - 60e3) }),
    [`societies/${SID}/payments/P-0002`]: pay('P-0002', { recordedBy: E.b, recordedByName: 'Admin B', receivedAt: GOT, status: 'confirmed', decidedBy: 'Admin A',
      decidedAt: new Date(GOT), applied: { paid: [], credit: 75, short: {}, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } } }),
    [`societies/${SID}/ledger/pay-P-0002`]: { id: 'pay-P-0002', dir: 'in', kind: 'payment', amount: 75, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 }, day: '2026-12-01',
      ref: 'P-0002', bp: 'BP-0001', method: 'EFT', note: '', by: 'Admin A', byEmail: E.a, at: new Date(GOT) },
    // The bank line: one R150 deposit, recorded as P-0001.
    [`societies/${SID}/deposits/dep-1`]: { id: 'dep-1', date: '2026-12-01', desc: 'MADE UP BANK LINE', amount: 150, status: 'assigned', bp: 'BP-0001', payNo: 'P-0001' },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(B, E.b); await signIn(C, E.c);
  // 2.48.0: the bank line shows R150 and the payment is R75, so the admin must say why (or correct the amount).
  const wrong = await errOf(A.call('adminDecidePayment', { sid: SID, no: 'P-0001', decision: 'confirmed' }));
  assert.match(wrong, /The bank line shows R150, but this payment is R75/);
  await A.call('adminDecidePayment', { sid: SID, no: 'P-0001', decision: 'confirmed', amountWhy: 'One R150 slip, two payments of R75' });
  // The mistake: P-0002 undone as the same money as P-0001 (asked by A, approved by B).
  await approved(A, B, 'adminUndoPayment', { sid: SID, no: 'P-0002', reason: 'Same slip as P-0001', pair: 'P-0001' });
  // Later: L-0001 closed (paid from P-0001's credit), L-0002 opened, and the member went on hold at its due time.
  await seed({
    [`societies/${SID}/calls/L-0001`]: { open: false },
    [`societies/${SID}/calls/L-0002`]: { id: 'L-0002', amount: 75, open: true, person: 'Second Person', openedAt: new Date(now - 7 * 24 * H + 3 * H), due: DUE },
    [`societies/${SID}/members/BP-0001`]: { onHold: { since: DUE, callId: 'L-0002', fromDue: true } },
  }, true);
});

const doc = (p) => readDoc(`societies/${SID}/${p}`);
const msOf = (v) => new Date(v && v.$date ? v.$date : v).getTime(); // a stored time reads as { $date }

test('the mistake as it is: undone as a copy, re-open refused', async () => {
  const p = await doc('payments/P-0002');
  assert.deepStrictEqual([p.status, p.undonePair], ['undone', 'P-0001']);
  assert.match(await errOf(SU.call('adminReopenPayment', { sid: SID, no: 'P-0002', reason: 'Both are real' })), /undone as a double of P-0001/);
});

test('only a super admin asks; the dry run shows what it does and changes nothing', async () => {
  assert.match(await errOf(A.call('adminRestorePayment', { sid: SID, no: 'P-0002', dryRun: true })), /Only a super admin/);
  assert.match(await errOf(C.call('adminRestorePayment', { sid: SID, no: 'P-0002', dryRun: true })), /super admin|full admins|Only full/);
  const { dry } = await SU.call('adminRestorePayment', { sid: SID, no: 'P-0002', dryRun: true });
  assert.deepStrictEqual([dry.pair, dry.amount, dry.paid, dry.credit, dry.proof.how, dry.proof.total], ['P-0001', 75, ['L-0002'], 0, 'bank', 150]);
  assert.deepStrictEqual(dry.holds.map((h) => [h.callId, h.current, h.how]), [['L-0002', true, 'void']]);
  assert.strictEqual((await doc('payments/P-0002')).status, 'undone');
  assert.match(await errOf(SU.call('adminRestorePayment', { sid: SID, no: 'P-0001', dryRun: true })), /Only an undone payment/);
});

test('asked by the super admin, approved by a different full admin: confirmed again, time kept, hold void, ledger, bank line', async () => {
  assert.match(await errOf(SU.call('adminRestorePayment', { sid: SID, no: 'P-0002', reason: '' })), /Say why/);
  const asked = await SU.call('adminRestorePayment', { sid: SID, no: 'P-0002', reason: 'One R150 slip on the bank statement, both are real' });
  assert.ok(asked.waiting);
  assert.strictEqual((await doc('payments/P-0002')).status, 'undone', 'nothing changes until it is approved');
  assert.match(await errOf(SU.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  assert.match(await errOf(C.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /full admins|Only full/);
  const r = (await A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })).result;
  assert.deepStrictEqual([r.restored, r.paid, r.proof], [true, ['L-0002'], 'bank']);
  const p = await doc('payments/P-0002');
  assert.deepStrictEqual([p.status, p.round, p.paidOn, msOf(p.receivedAt), p.undonePair, p.restored.pair, p.restored.approvedBy],
    ['confirmed', 2, '2026-12-01', GOT.getTime(), null, 'P-0001', 'Admin A']);
  const m = await doc('members/BP-0001');
  assert.strictEqual(m.calls['L-0002'], 'paid');
  assert.ok(!m.onHold, 'off hold');
  const h = m.holds[m.holds.length - 1];
  assert.deepStrictEqual([h.callId, h.endedBy, h.void, h.ref], ['L-0002', 'paid-in-time', true, 'P-0002']);
  // The ledger: the first entry and the undo as they were, and a new one for the restore.
  const [e1, eu, e2] = await Promise.all(['pay-P-0002', 'pay-P-0002-undo', 'pay-P-0002-r2'].map((id) => doc(`ledger/${id}`)));
  assert.deepStrictEqual([e1.amount, eu.amount, e2.amount, e2.ref], [75, -75, 75, 'P-0002']);
  assert.match(e2.note, /Restored: undone by mistake as a copy of P-0001/);
  assert.deepStrictEqual((await doc('deposits/dep-1')).alsoPays, ['P-0002']);
  assert.strictEqual((await doc('doubleChecks/P-0001+P-0002')).decision, 'both-real');
});

test('never restored twice', async () => {
  assert.match(await errOf(SU.call('adminRestorePayment', { sid: SID, no: 'P-0002', reason: 'Again', dryRun: true })), /Only an undone payment|already restored/);
});

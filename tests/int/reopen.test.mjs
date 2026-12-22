// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Re-open an undone payment (2.15.0): confirm, undo, re-open (or "Undo and check it again"), correct the amount and confirm again.
// The money counts once per confirm, the ledger stays balanced, and the two-admin rule holds. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, approved } from './helpers.mjs';

const SID = newSid('reopen');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local`, l: `l-${tag}@test.local` };
const A = client(), B = client(), C = client(), L = client(), M = client();
const doc = (p) => readDoc(`societies/${SID}/${p}`);
const member = (n, extra) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Reopentest', cell: `082123900${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], ...extra });
const ahead = { paid: [], credit: 75, short: {}, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } };
const confirmed = (no, extra) => ({ no, bp: 'BP-0002', amount: 75, items: ['ADV1'], status: 'confirmed', paidOn: '2026-12-01', method: 'EFT', receivedAt: new Date(Date.now() - 36e5),
  decidedBy: 'Admin B', decidedByEmail: E.b, decidedAt: new Date(), applied: ahead, ...extra });
const entry = (no) => ({ id: `pay-${no}`, dir: 'in', kind: 'payment', amount: 75, parts: ahead.parts, day: '2026-12-01', ref: no, bp: 'BP-0002', method: 'EFT', note: '', by: 'Admin B', byEmail: E.b, at: new Date() });
const stuck = (no, byEmail, by) => ({ no, bp: 'BP-0003', amount: 75, items: ['L-0001'], status: 'to-check', paidOn: `2026-12-0${no.at(-1)}`, method: 'EFT', receivedAt: new Date(Date.now() - 36e5),
  reopened: { by: 'Admin A', byEmail: E.a, at: new Date(Date.now() - 30 * 60e3), reason: 'Check the amount again' }, amountFixedBy: { by, byEmail, at: new Date(Date.now() - 20 * 60e3), was: 150 } });
/** The ledger check (all payments), and P-0001's entries: their ids and what they add up to. */
const ledgerNow = async () => {
  const r = await A.call('adminLedger', { sid: SID }), mine = r.entries.filter((e) => e.id.startsWith('pay-P-0001'));
  return { ok: r.check.ok, in: mine.reduce((t, e) => t + e.amount, 0), ids: mine.map((e) => e.id).sort() };
};
const logged = async (action) => (await A.read({ parent: `societies/${SID}/log`, where: [['action', '==', action]] })).docs.map((d) => d.data);

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Reopen Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full', super: true },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: member(1),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    // BP-0002: two payments ahead of R75 confirmed before 2.6.0; P-0004 is the same money as P-0003 (undone as a double below).
    [`societies/${SID}/members/BP-0002`]: member(2, { credit: 150 }),
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'Made Up Person', openedAt: new Date('2026-11-30'), due: new Date(Date.now() + 5 * 864e5) },
    // BP-0001 paid R75 for L-0001; the slip shows R150 (L-0001 and one ahead), which is found only after it was confirmed.
    [`societies/${SID}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', amount: 75, items: ['L-0001'], status: 'to-check', paidOn: '2026-12-01', method: 'EFT', receivedAt: new Date(Date.now() - 36e5) },
    [`societies/${SID}/payments/P-0003`]: confirmed('P-0003', { fileHash: 'same-slip' }),
    [`societies/${SID}/payments/P-0004`]: confirmed('P-0004', { fileHash: 'same-slip' }),
    // 2.46.0: re-opened by Admin A (super admin), amount set by Admin B: neither can confirm it the normal way. P-0006: A did both.
    [`societies/${SID}/members/BP-0003`]: member(3),
    [`societies/${SID}/payments/P-0005`]: stuck('P-0005', E.b, 'Admin B'),
    [`societies/${SID}/payments/P-0006`]: stuck('P-0006', E.a, 'Admin A'),
    [`societies/${SID}/ledger/pay-P-0003`]: entry('P-0003'),
    [`societies/${SID}/ledger/pay-P-0004`]: entry('P-0004'),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(B, E.b); await signIn(C, E.c); await signIn(L, E.l);
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821239001', code: '1234' })).token);
});

test('confirm, undo, re-open, correct the amount, confirm again: the money counts once per confirm and the ledger stays balanced', async () => {
  await B.call('adminDecidePayment', { sid: SID, no: 'P-0001', decision: 'confirmed' });
  assert.strictEqual((await doc('members/BP-0001')).calls['L-0001'], 'paid');
  // 2.31.0: Admin A asks, Admin B approves (a second full admin); the undo is Admin A's, "approved by Admin B".
  const u = await approved(A, B, 'adminUndoPayment', { sid: SID, no: 'P-0001', reason: 'Wrong amount: the slip shows R150' });
  assert.deepStrictEqual([u.where, u.owes], ['undone', ['L-0001']]);
  assert.strictEqual((await doc('payments/P-0001')).status, 'undone');

  // Full admins only: not a limited admin, not a member (Claude, the robot, is refused in robot.test.mjs). A reason is needed.
  assert.match(await errOf(L.call('adminReopenPayment', { sid: SID, no: 'P-0001', reason: 'try' })), /full admins|Only full/);
  assert.ok(await errOf(M.call('adminReopenPayment', { sid: SID, no: 'P-0001', reason: 'try' })));
  assert.match(await errOf(A.call('adminReopenPayment', { sid: SID, no: 'P-0001', reason: '' })), /Say why/);
  assert.strictEqual((await doc('payments/P-0001')).status, 'undone', 'nothing changed');

  const r = await A.call('adminReopenPayment', { sid: SID, no: 'P-0001', reason: 'Check the amount again' });
  assert.strictEqual(r.where, 'to-check');
  let p = await doc('payments/P-0001');
  assert.deepStrictEqual([p.status, p.round, p.decidedBy, p.decidedAt, p.undoneBy, p.undoneReason, p.reopened.by, p.reopened.was],
    ['to-check', 2, null, null, 'Admin A, approved by Admin B', 'Wrong amount: the slip shows R150', 'Admin A', 'undone']);
  assert.deepStrictEqual([p.earlier.length, p.earlier[0].round, p.earlier[0].amount, p.earlier[0].confirmedBy, p.earlier[0].undoneBy], [1, 1, 75, 'Admin B', 'Admin A, approved by Admin B']);
  assert.deepStrictEqual([p.fixes.at(-1).what, p.fixes.at(-1).was, p.fixes.at(-1).now, p.fixes.at(-1).reason, p.fixes.at(-1).by], ['re-opened', 'undone', 'to-check', 'Check the amount again', 'Admin A']);
  assert.match(p.checks, /Re-opened by Admin A after Admin A, approved by Admin B undid it/);
  assert.strictEqual((await logged('Re-opened an undone payment')).length, 1);
  // Its money is not counted again yet: the undo took it out (L-0001 owed again, no credit), and no new ledger entry.
  let m = await doc('members/BP-0001');
  assert.deepStrictEqual([m.calls['L-0001'], Number(m.credit || 0)], [undefined, 0]);
  let l = await ledgerNow();
  assert.deepStrictEqual([l.ok, l.in, l.ids], [true, 0, ['pay-P-0001', 'pay-P-0001-undo']]);
  assert.match(await errOf(A.call('adminReopenPayment', { sid: SID, no: 'P-0001', reason: 'again' })), /Only a rejected or undone payment can be re-opened\. P-0001 is to check/);

  // The amount is corrected to the slip by another admin; neither of them can confirm it, a third admin can.
  await B.call('adminFixAmount', { sid: SID, no: 'P-0001', amount: 150 });
  assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no: 'P-0001', decision: 'confirmed' })), /You re-opened this payment/);
  assert.match(await errOf(B.call('adminDecidePayment', { sid: SID, no: 'P-0001', decision: 'confirmed' })), /You changed the amount/);
  await C.call('adminDecidePayment', { sid: SID, no: 'P-0001', decision: 'confirmed' });
  p = await doc('payments/P-0001');
  assert.deepStrictEqual([p.status, p.amount, p.round, p.decidedBy], ['confirmed', 150, 2, 'Admin C']);
  m = await doc('members/BP-0001');
  assert.deepStrictEqual([m.calls['L-0001'], Number(m.credit)], ['paid', 75]);
  const again = await doc('ledger/pay-P-0001-r2');
  assert.deepStrictEqual([again.amount, again.parts.contrib, again.parts.reg + again.parts.contrib + again.parts.ahead + again.parts.extra, again.ref, again.by], [150, 75, 150, 'P-0001', 'Admin C']);
  assert.deepStrictEqual([(await doc('ledger/pay-P-0001')).amount, (await doc('ledger/pay-P-0001-undo')).amount], [75, -75], 'the first entries stay');
  l = await ledgerNow();
  assert.deepStrictEqual([l.ok, l.in, l.ids], [true, 150, ['pay-P-0001', 'pay-P-0001-r2', 'pay-P-0001-undo']]);
  assert.match(await errOf(A.call('adminReopenPayment', { sid: SID, no: 'P-0001', reason: 'again' })), /is confirmed\. Use "Undo"/);
});

test('"Undo and check it again": undone and back in Payments in one step; the next confirm gets the next round', async () => {
  const dry = await C.call('adminUndoPayment', { sid: SID, no: 'P-0001', dryRun: true });
  assert.deepStrictEqual([dry.amount, dry.took, dry.credit, dry.owes], [150, 75, 0, ['L-0001']]);
  const u = await approved(C, B, 'adminUndoPayment', { sid: SID, no: 'P-0001', reason: 'Paid by the wrong member', again: true });
  assert.deepStrictEqual([u.where, u.owes], ['to-check', ['L-0001']]);
  const p = await doc('payments/P-0001');
  assert.deepStrictEqual([p.status, p.round, p.undoneBy, p.reopened.by, p.earlier.map((e) => [e.round, e.amount])], ['to-check', 3, 'Admin C, approved by Admin B', 'Admin C, approved by Admin B', [[1, 75], [2, 150]]]);
  assert.match(p.checks, /Undone and sent back to check by Admin C, approved by Admin B: Paid by the wrong member/);
  assert.strictEqual((await doc('ledger/pay-P-0001-r2-undo')).amount, -150);
  const m = await doc('members/BP-0001');
  assert.deepStrictEqual([m.calls['L-0001'], Number(m.credit)], [undefined, 0]);
  let l = await ledgerNow();
  assert.deepStrictEqual([l.ok, l.in], [true, 0]);
  assert.strictEqual((await logged('Payment undone and sent back to check')).length, 1);
  assert.match(await errOf(C.call('adminDecidePayment', { sid: SID, no: 'P-0001', decision: 'confirmed' })), /You re-opened this payment/);
  await A.call('adminDecidePayment', { sid: SID, no: 'P-0001', decision: 'confirmed' });
  assert.strictEqual((await doc('ledger/pay-P-0001-r3')).amount, 150);
  l = await ledgerNow();
  assert.deepStrictEqual([l.ok, l.in, l.ids], [true, 150, ['pay-P-0001', 'pay-P-0001-r2', 'pay-P-0001-r2-undo', 'pay-P-0001-r3', 'pay-P-0001-undo']]);
});

test('a payment undone as a double of another is never re-opened: record a new payment instead', async () => {
  assert.match(await errOf(A.call('adminUndoPayment', { sid: SID, no: 'P-0004', reason: 'Same slip as P-0003', pair: 'P-0003', again: true })), /This was undone as a double of P-0003; record a new payment instead/);
  assert.strictEqual((await doc('payments/P-0004')).status, 'confirmed', 'nothing changed');
  // Her credit may already have paid the open L-0001 by itself, so compare with what it is just before the undo.
  const before = Number((await doc('members/BP-0002')).credit || 0);
  await approved(A, B, 'adminUndoPayment', { sid: SID, no: 'P-0004', reason: 'Same slip as P-0003', pair: 'P-0003' });
  assert.match(await errOf(B.call('adminReopenPayment', { sid: SID, no: 'P-0004', reason: 'try' })), /This was undone as a double of P-0003; record a new payment instead\./);
  const p = await doc('payments/P-0004');
  assert.deepStrictEqual([p.status, p.undonePair, p.round], ['undone', 'P-0003', undefined]);
  assert.strictEqual(Number((await doc('members/BP-0002')).credit || 0), before - 75, 'the undo takes back only its own R75');
});

test('2.46.0: both admins at work handled it: only the super admin can confirm it, with a reason, and it is logged', async () => {
  const go = (who, no, extra = {}) => who.call('adminDecidePayment', { sid: SID, no, decision: 'confirmed', ...extra });
  const superWhy = 'Compared the slip with the bank line';
  assert.match(await errOf(go(A, 'P-0005')), /You re-opened this payment/, 'not without a reason');
  assert.match(await errOf(go(A, 'P-0005', { superWhy: 'ok' })), /at least 10 letters/);
  assert.match(await errOf(go(B, 'P-0005', { superWhy })), /Only a super admin/);
  assert.match(await errOf(go(A, 'P-0006', { superWhy })), /You re-opened this payment/, 'the super admin did both: a different admin is still needed');
  assert.strictEqual((await doc('payments/P-0005')).status, 'to-check', 'nothing changed');
  await go(A, 'P-0005', { superWhy });
  const p = await doc('payments/P-0005');
  assert.deepStrictEqual([p.status, p.decidedBy], ['confirmed', 'Admin A']);
  assert.strictEqual((await doc('members/BP-0003')).calls['L-0001'], 'paid');
  assert.strictEqual((await doc('ledger/pay-P-0005')).amount, 75);
  const l = await logged('Payment confirmed by the super admin (both admins had handled it)');
  assert.strictEqual(l.length, 1);
  assert.match(JSON.stringify(l[0]), /also handled by Admin B\): Compared the slip/);
});

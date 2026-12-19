// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Possible doubles: the list, "both are real", and undoing a payment that was the same money recorded twice. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf, approved } from './helpers.mjs';

const SID = newSid('undo');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local` };
const A = client(), B = client(), C = client();
const member = (n) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Undotest', cell: `082123500${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] });
const pay = (no, bp, extra) => ({ no, bp, amount: 75, items: ['ADV1'], status: 'to-check', paidOn: '2026-12-01', method: 'EFT', receivedAt: new Date(Date.now() - 36e5), ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Undo Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: { ...member(1), credit: 75, creditLog: [{ amount: 75, reason: 'Paid ahead: P-0002', by: 'Admin A', at: new Date() }] },
    [`societies/${SID}/members/BP-0002`]: member(2),
    [`societies/${SID}/members/BP-0003`]: member(3),
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'New Person', openedAt: new Date('2026-11-30'), due: new Date(Date.now() + 5 * 864e5) },
    // BP-0001: the same slip from the member and from Admin B (the same file), both confirmed before 2.6.0 (since then the second
    // one waits on the Doubles page and cannot be confirmed): P-0002 is saved as it was confirmed then, with its ledger entry and
    // the R75 credit it gave.
    [`societies/${SID}/payments/P-0001`]: pay('P-0001', 'BP-0001', { fileHash: 'same-slip' }),
    [`societies/${SID}/payments/P-0002`]: pay('P-0002', 'BP-0001', { fileHash: 'same-slip', recordedBy: E.b, recordedByName: 'Admin B', receivedAt: new Date(),
      status: 'confirmed', decidedBy: 'Admin A', decidedAt: new Date(), applied: { paid: [], credit: 75, short: {}, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } } }),
    [`societies/${SID}/ledger/pay-P-0002`]: { id: 'pay-P-0002', dir: 'in', kind: 'payment', amount: 75, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 }, day: '2026-12-01',
      ref: 'P-0002', bp: 'BP-0001', method: 'EFT', note: '', by: 'Admin A', byEmail: E.a, at: new Date() },
    // BP-0002: one payment ahead, whose credit then paid L-0001.
    [`societies/${SID}/payments/P-0003`]: pay('P-0003', 'BP-0002'),
    // BP-0003: two real payments the same day.
    [`societies/${SID}/payments/P-0005`]: pay('P-0005', 'BP-0003'),
    [`societies/${SID}/payments/P-0006`]: pay('P-0006', 'BP-0003'),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(B, E.b); await signIn(C, E.c);
  for (const no of ['P-0001', 'P-0003']) await A.call('adminDecidePayment', { sid: SID, no, decision: 'confirmed' });
});

const doc = (p) => readDoc(`societies/${SID}/${p}`);

test('the list: pairs of the same member and amount; full admins only', async () => {
  assert.match(await errOf(C.call('adminDoubles', { sid: SID })), /full admins|Only full/);
  const r = await A.call('adminDoubles', { sid: SID });
  const keys = r.open.map((x) => x.key).sort();
  assert.deepStrictEqual(keys, ['P-0001+P-0002', 'P-0005+P-0006']);
  const x = r.open.find((o) => o.key === 'P-0001+P-0002');
  assert.deepStrictEqual([x.bp, x.sameFile, x.a.no, x.b.no, x.b.by, x.a.status], ['BP-0001', true, 'P-0001', 'P-0002', 'Admin B', 'confirmed']);
  // The first payment's credit paid L-0001; the second is still credit.
  const m = await doc('members/BP-0001');
  assert.deepStrictEqual([m.calls['L-0001'], m.credit], ['credit', 75]);
});

test('undo: says what changes first, needs a reason, then takes the credit off and the money back out of the ledger', async () => {
  const dry = await A.call('adminUndoPayment', { sid: SID, no: 'P-0002', dryRun: true });
  assert.deepStrictEqual([dry.took, dry.credit, dry.owes], [75, 0, []]);
  assert.strictEqual((await doc('payments/P-0002')).status, 'confirmed', 'the dry run changed nothing');
  assert.match(await errOf(A.call('adminUndoPayment', { sid: SID, no: 'P-0002', reason: '' })), /Say why/);
  assert.match(await errOf(C.call('adminUndoPayment', { sid: SID, no: 'P-0002', reason: 'same slip' })), /full admins|Only full/);
  // 2.31.0: Admin A asks; nothing changes until a different full admin (Admin B) approves it. A cannot approve it.
  const asked = await A.call('adminUndoPayment', { sid: SID, no: 'P-0002', reason: 'Same slip as P-0001', pair: 'P-0001' });
  assert.deepStrictEqual([asked.waiting, asked.dry.took], [true, 75]);
  assert.strictEqual((await doc('payments/P-0002')).status, 'confirmed', 'asked, not undone');
  assert.match(await errOf(A.call('adminUndoPayment', { sid: SID, no: 'P-0002', reason: 'Same slip as P-0001', pair: 'P-0001' })), /already waiting for a second admin/);
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  assert.match(await errOf(C.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /full admins|Only full/);
  const r = (await B.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })).result;
  assert.deepStrictEqual(r.owes, []);
  const p = await doc('payments/P-0002'), m = await doc('members/BP-0001');
  assert.deepStrictEqual([p.status, p.undoneBy, p.undoneByEmail, p.undoneReason, p.undonePair], ['undone', 'Admin A, approved by Admin B', E.a, 'Same slip as P-0001', 'P-0001']);
  assert.deepStrictEqual([m.credit, m.calls['L-0001']], [0, 'credit']);
  assert.match(m.creditLog[m.creditLog.length - 1].reason, /Undone: P-0002 \(Same slip as P-0001\)/);
  const back = await doc('ledger/pay-P-0002-undo');
  assert.deepStrictEqual([back.amount, back.parts.ahead, back.ref, back.by], [-75, -75, 'P-0002', 'Admin A, approved by Admin B']);
  assert.strictEqual((await doc('ledger/pay-P-0002')).amount, 75, 'the payment\'s own entry stays');
  assert.match(await errOf(B.call('adminUndoPayment', { sid: SID, no: 'P-0002', reason: 'again' })), /already undid/);
  const list = await A.call('adminDoubles', { sid: SID });
  assert.ok(!list.open.some((x) => x.key === 'P-0001+P-0002'));
  const d = list.done.find((x) => x.key === 'P-0001+P-0002');
  assert.deepStrictEqual([d.decision, d.undone, d.by], ['undone', 'P-0002', 'Admin A, approved by Admin B']);
});

test('undo when the credit already paid a contribution: that contribution is owed again', async () => {
  assert.strictEqual((await doc('members/BP-0002')).calls['L-0001'], 'credit');
  const r = await approved(A, B, 'adminUndoPayment', { sid: SID, no: 'P-0003', reason: 'Not on the bank statement' });
  assert.deepStrictEqual(r.owes, ['L-0001']);
  const m = await doc('members/BP-0002');
  assert.deepStrictEqual([m.calls['L-0001'], m.credit], [undefined, 0]);
  assert.ok(m.creditLog.some((e) => /L-0001 owed again/.test(e.reason)));
  assert.match(await errOf(A.call('adminUndoPayment', { sid: SID, no: 'P-0005', reason: 'not confirmed yet' })), /Only a confirmed/);
});

test('both are real: the pair leaves the list, with who said so', async () => {
  // Both paid ahead the same day: the second needs why and its bank statement line (2.6.0).
  assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no: 'P-0006', decision: 'confirmed' })), /P-0006 may be the same money as P-0005/);
  assert.match(await errOf(B.call('adminDoubleKeep', { sid: SID, a: 'P-0005', b: 'P-0006', note: 'two R75 on the statement' })), /Copy the bank statement line/);
  await B.call('adminDoubleKeep', { sid: SID, a: 'P-0005', b: 'P-0006', note: 'two R75 on the statement', line: '01/12/2026 BP0003 MEMBER3 75.00' });
  const list = await A.call('adminDoubles', { sid: SID });
  assert.ok(!list.open.some((x) => x.key === 'P-0005+P-0006'));
  const d = list.done.find((x) => x.key === 'P-0005+P-0006');
  assert.deepStrictEqual([d.decision, d.by, d.reason, d.line], ['both-real', 'Admin B', 'two R75 on the statement', '01/12/2026 BP0003 MEMBER3 75.00']);
  await A.call('adminDecidePayment', { sid: SID, no: 'P-0006', decision: 'confirmed' });
  assert.match(await errOf(A.call('adminDoubleKeep', { sid: SID, a: 'P-0005', b: 'P-0001' })), /not for the same member/);
});

test('proof added later to a pair in Done: on the pair, and on the undone payment; full admins only', async () => {
  const pdf = (t) => ({ type: 'application/pdf', data: Buffer.from(`%PDF-1.4 ${t}`).toString('base64') });
  assert.match(await errOf(C.call('adminDoubleProof', { sid: SID, key: 'P-0001+P-0002', file: pdf('x') })), /full admins|Only full/);
  assert.match(await errOf(A.call('adminDoubleProof', { sid: SID, key: 'P-0001+P-0009', file: pdf('x') })), /Pair not found/);
  const r = await A.call('adminDoubleProof', { sid: SID, key: 'P-0001+P-0002', file: pdf('statement lines') });
  assert.match(r.proof, /payments\/P-0002\/P-0002 undo proof-\d+\.pdf$/);
  assert.strictEqual((await doc('payments/P-0002')).undoProof, r.proof);
  const d = (await A.call('adminDoubles', { sid: SID })).done.find((x) => x.key === 'P-0001+P-0002');
  assert.strictEqual(d.proof, r.proof);
  // A "both are real" pair can carry proof too; it is kept with the payments, which only full admins open.
  const k = await B.call('adminDoubleProof', { sid: SID, key: 'P-0005+P-0006', file: pdf('two lines') });
  assert.match(k.proof, /payments\/P-0005\/P-0005 pair proof-/);
});

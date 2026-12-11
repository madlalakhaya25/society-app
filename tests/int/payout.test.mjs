// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Paying a family: every approver the owner chose approves the payout before money is sent. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('payout');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local`, d: `d-${tag}@test.local` };
const A = client(), B = client(), C = client(), D = client();
const member = (n, extra) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Payouttest', cell: `082123500${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: { 'L-0001': 'paid' }, family: [], ...extra });
const PAY = { sid: SID, no: 'C-0001' };

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Payout Test', regFee: 65, levy: 75, payout: 200, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'full' },
    [`societies/${SID}/admins/${E.d}`]: { email: E.d, name: 'Admin D', role: 'limited' },
    // Three members paid L-0001: R225 collected, but the limit here is R200.
    [`societies/${SID}/members/BP-0001`]: member(1), [`societies/${SID}/members/BP-0002`]: member(2), [`societies/${SID}/members/BP-0003`]: member(3),
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'Late Person', requestNo: 'C-0001', openedAt: new Date('2026-11-27') },
    [`societies/${SID}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', person: 'Late Person', status: 'approved', callId: 'L-0001', approvedBy: 'Admin A', approvedByEmail: E.a },
    [`societies/${SID}/requests/C-0002`]: { no: 'C-0002', bp: 'BP-0002', person: 'Other Person', status: 'pending' },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(B, E.b); await signIn(C, E.c); await signIn(D, E.d);
});

test('only the owner chooses the approvers: 2 to 5 full admins', async () => {
  assert.match(await errOf(B.call('adminSetPayoutApprovers', { sid: SID, emails: [E.a, E.b, E.c] })), /owner/);
  assert.match(await errOf(A.call('adminSetPayoutApprovers', { sid: SID, emails: [E.a] })), /2 to 5/);
  assert.match(await errOf(A.call('adminSetPayoutApprovers', { sid: SID, emails: [E.a, E.d] })), /not a full admin/);
  const r = await A.call('adminSetPayoutApprovers', { sid: SID, emails: [E.a, E.b, E.c.toUpperCase()] });
  assert.deepStrictEqual(r.approvers.map((a) => a.name), ['Admin A', 'Admin B', 'Admin C']);
  assert.strictEqual((await readDoc(`societies/${SID}`)).payoutApprovers.length, 3);
});

test('filling in a payout: approved requests only, what was collected up to the limit, name and account needed', async () => {
  assert.match(await errOf(D.call('adminPayoutPrepare', { ...PAY, amount: 200, paidTo: 'Member One', account: 'Bank 12345678' })), /full admins/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { sid: SID, no: 'C-0002', amount: 200, paidTo: 'Member One', account: 'Bank 12345678' })), /approved request/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...PAY, amount: 201, paidTo: 'Member One', account: 'Bank 12345678' })), /at most R200: R200 was collected \(up to the limit\)/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...PAY, amount: 99.5, paidTo: 'Member One', account: 'Bank 12345678' })), /whole rands/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...PAY, amount: 200, paidTo: '', account: 'Bank 12345678' })), /name of the person/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...PAY, amount: 200, paidTo: 'Member One', account: '' })), /account number/);
  const { version } = await A.call('adminPayoutPrepare', { ...PAY, amount: 180, paidTo: 'Member One', account: 'Bank 12345678' });
  assert.strictEqual(version, 1);
  const p = (await readDoc(`societies/${SID}/requests/C-0001`)).payout;
  assert.deepStrictEqual([p.amount, p.paidTo, p.collected, p.contributors, p.approvals.length], [180, 'Member One', 225, 3, 0]);
});

test('every approver must approve; changing the payout starts again; nobody records it as paid before that', async () => {
  assert.match(await errOf(D.call('adminPayoutApprove', { ...PAY, version: 1 })), /full admins/);
  await A.call('adminPayoutApprove', { ...PAY, version: 1 });
  assert.match(await errOf(A.call('adminPayoutApprove', { ...PAY, version: 1 })), /already approved/);
  await B.call('adminPayoutApprove', { ...PAY, version: 1 });
  assert.match(await errOf(B.call('adminPayoutPaid', { ...PAY, bankRef: 'PAY 1' })), /Not every approver/);
  // Someone changes the amount: the two approvals are gone, and an approval of the old version is refused.
  const { version } = await B.call('adminPayoutPrepare', { ...PAY, amount: 200, paidTo: 'Member One', account: 'Bank 12345678' });
  assert.strictEqual(version, 2);
  assert.match(await errOf(C.call('adminPayoutApprove', { ...PAY, version: 1 })), /was changed/);
  for (const who of [A, B]) await who.call('adminPayoutApprove', { ...PAY, version: 2 });
  const last = await C.call('adminPayoutApprove', { ...PAY, version: 2 });
  assert.strictEqual(last.agreed, true);
  assert.ok((await readDoc(`societies/${SID}/requests/C-0001`)).payout.agreedAt);
});

test('recording the payment: bank reference needed; paid, in the ledger, and not changeable afterwards', async () => {
  assert.match(await errOf(A.call('adminPayoutPaid', { ...PAY, bankRef: '' })), /bank payment reference/);
  // Admin B filled in this version: a different admin records it paid.
  assert.match(await errOf(B.call('adminPayoutPaid', { ...PAY, bankRef: 'CAPITEC PAY 77' })), /Admin B filled in this payout, so a different full admin/);
  await A.call('adminPayoutPaid', { ...PAY, bankRef: 'CAPITEC PAY 77' });
  const r = await readDoc(`societies/${SID}/requests/C-0001`);
  assert.deepStrictEqual([r.status, r.paidAmount, r.paidTo, r.bankRef, r.paidBy], ['paid', 200, 'Member One', 'CAPITEC PAY 77', 'Admin A']);
  // 2.20.0: paying everything at once is the final part (part 1), with its own ledger line.
  const e = await readDoc(`societies/${SID}/ledger/out-C-0001-p1`);
  assert.deepStrictEqual([e.dir, e.amount, e.callId], ['out', 200, 'L-0001']);
  assert.strictEqual((await readDoc(`societies/${SID}/calls/L-0001`)).paidAmount, 200);
  assert.match(await errOf(B.call('adminPayoutPaid', { ...PAY, bankRef: 'AGAIN' })), /no payout to record/);
  assert.match(await errOf(B.call('adminPayoutPrepare', { ...PAY, amount: 10, paidTo: 'Member One', account: 'Bank 12345678' })), /approved request/);
  assert.match(await errOf(A.call('adminUpdateRequest', { ...PAY, status: 'approved' })), /can no longer be changed/);
  const L = await A.call('adminLedger', { sid: SID });
  assert.deepStrictEqual([L.totals.payouts, L.check.ok], [200, true]);
});

test('an approver who is taken off the list no longer counts, and the payout waits for the new list', async () => {
  await seed({
    [`societies/${SID}/calls/L-0002`]: { id: 'L-0002', amount: 75, open: true, person: 'Second Person', requestNo: 'C-0003', openedAt: new Date('2026-11-28') },
    [`societies/${SID}/members/BP-0003`]: { calls: { 'L-0001': 'paid', 'L-0002': 'paid' } },
    [`societies/${SID}/requests/C-0003`]: { no: 'C-0003', bp: 'BP-0003', person: 'Second Person', status: 'approved', callId: 'L-0002', approvedBy: 'Admin A', approvedByEmail: E.a },
  }, true);
  const P3 = { sid: SID, no: 'C-0003' };
  const { version } = await A.call('adminPayoutPrepare', { ...P3, amount: 75, paidTo: 'Member Three', account: 'Bank 87654321' });
  await A.call('adminPayoutApprove', { ...P3, version });
  await B.call('adminPayoutApprove', { ...P3, version });
  // A change to the approvers waits 48 hours (shown at the top of To do), and payouts are paused meanwhile.
  const w = await A.call('adminSetPayoutApprovers', { sid: SID, emails: [E.a, E.c] });
  assert.strictEqual(w.waiting, true);
  assert.match(await errOf(C.call('adminPayoutApprove', { ...P3, version })), /Payouts are paused/);
  const { pendingChange } = await readDoc(`societies/${SID}`);
  assert.match(await errOf(A.call('adminConfirmChange', { sid: SID, id: pendingChange.id })), /different owner/);
  await seed({ [`societies/${SID}`]: { pendingChange: { ...pendingChange, applyAtMs: Date.now() - 1000 } } }, true); // 48 hours later
  assert.match(await errOf(B.call('adminPayoutApprove', { ...P3, version })), /not one of the admins/);
  assert.deepStrictEqual((await readDoc(`societies/${SID}`)).payoutApprovers.map((a) => a.name), ['Admin A', 'Admin C']);
  assert.match(await errOf(B.call('adminPayoutPaid', { ...P3, bankRef: 'PAY 3' })), /Not every approver/);
  await C.call('adminPayoutApprove', { ...P3, version });
  await B.call('adminPayoutPaid', { ...P3, bankRef: 'PAY 3' });
  assert.strictEqual((await readDoc(`societies/${SID}/requests/C-0003`)).status, 'paid');
});

test('paying through an admin: the society pays the admin the amount plus bank fees, then the proof is added', async () => {
  await seed({
    [`societies/${SID}/calls/L-0003`]: { id: 'L-0003', amount: 75, open: true, person: 'Third Person', requestNo: 'C-0004', openedAt: new Date('2026-11-29') },
    [`societies/${SID}/members/BP-0002`]: { calls: { 'L-0001': 'paid', 'L-0003': 'paid' } },
    [`societies/${SID}/requests/C-0004`]: { no: 'C-0004', bp: 'BP-0002', person: 'Third Person', status: 'approved', callId: 'L-0003', approvedBy: 'Admin A', approvedByEmail: E.a },
  }, true);
  const P4 = { sid: SID, no: 'C-0004' };
  const base = { ...P4, amount: 75, paidTo: 'Member Two', account: 'Bank 11223344' };
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...base, via: E.d, fee: 50 })), /full admin to pay the family through/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...base, via: E.c, fee: 900 })), /R0 to R500/);
  const { version } = await A.call('adminPayoutPrepare', { ...base, via: E.c, fee: 50 });
  assert.deepStrictEqual((await readDoc(`societies/${SID}/requests/C-0004`)).payout.via, { name: 'Admin C', email: E.c });
  assert.match(await errOf(A.call('adminPayoutProof', { ...P4, file: { type: 'application/pdf', data: Buffer.from('%PDF-1.4 x').toString('base64') } })), /Record that the family has been paid first/);
  for (const who of [A, C]) await who.call('adminPayoutApprove', { ...P4, version });
  await B.call('adminPayoutPaid', { ...P4, bankRef: 'PAY TO ADMIN C' });
  const r = await readDoc(`societies/${SID}/requests/C-0004`);
  assert.deepStrictEqual([r.status, r.paidAmount, r.payoutFee, r.paidVia.name], ['paid', 75, 50, 'Admin C']);
  assert.strictEqual((await readDoc(`societies/${SID}/ledger/out-C-0004-p1`)).amount, 75);
  const fee = await readDoc(`societies/${SID}/ledger/out-C-0004-p1-fee`);
  assert.deepStrictEqual([fee.dir, fee.amount, fee.kind], ['out', 50, 'payout']);
  assert.match(fee.note, /Bank fees for Admin C/);
  // The proof that the family was paid: full admins only, a photo or PDF, kept on the request and the contribution.
  const file = { type: 'application/pdf', data: Buffer.from('%PDF-1.4 proof').toString('base64') };
  assert.match(await errOf(D.call('adminPayoutProof', { ...P4, file })), /full admins/);
  await C.call('adminPayoutProof', { ...P4, file });
  const after = await readDoc(`societies/${SID}/requests/C-0004`);
  assert.match(after.payoutProof.file, /requests\/C-0004\/payout-proof-/);
  assert.strictEqual(after.payoutProof.by, 'Admin C');
  assert.strictEqual((await readDoc(`societies/${SID}/calls/L-0003`)).payoutProof.file, after.payoutProof.file);
  const L = await A.call('adminLedger', { sid: SID });
  assert.strictEqual(L.check.ok, true, 'the fee entry is expected by the ledger check');
});

test('a changed bank account stays marked for the approvers, and is in the admin log', async () => {
  await seed({
    [`societies/${SID}/calls/L-0004`]: { id: 'L-0004', amount: 75, open: true, person: 'Fourth Person', requestNo: 'C-0005', openedAt: new Date('2026-11-30') },
    [`societies/${SID}/members/BP-0001`]: { calls: { 'L-0001': 'paid', 'L-0004': 'paid' } },
    [`societies/${SID}/requests/C-0005`]: { no: 'C-0005', bp: 'BP-0001', person: 'Fourth Person', status: 'approved', callId: 'L-0004', approvedBy: 'Admin A', approvedByEmail: E.a },
  }, true);
  const P5 = { sid: SID, no: 'C-0005' };
  await A.call('adminPayoutPrepare', { ...P5, amount: 75, paidTo: 'Member One', account: 'Bank 11112222' });
  assert.strictEqual((await readDoc(`societies/${SID}/requests/C-0005`)).payout.accountWas, undefined, 'first version: nothing changed');
  await C.call('adminPayoutPrepare', { ...P5, amount: 75, paidTo: 'Member One', account: 'Bank 99998888' });
  let p = (await readDoc(`societies/${SID}/requests/C-0005`)).payout;
  assert.deepStrictEqual([p.account, p.accountWas, p.accountChangedBy], ['Bank 99998888', 'Bank 11112222', 'Admin C']);
  // Changing only the amount keeps the mark; changing the account back removes it.
  await A.call('adminPayoutPrepare', { ...P5, amount: 70, paidTo: 'Member One', account: 'Bank 99998888' });
  p = (await readDoc(`societies/${SID}/requests/C-0005`)).payout;
  assert.deepStrictEqual([p.accountWas, p.accountChangedBy], ['Bank 11112222', 'Admin C']);
  await A.call('adminPayoutPrepare', { ...P5, amount: 70, paidTo: 'Member One', account: 'Bank 11112222' });
  assert.strictEqual((await readDoc(`societies/${SID}/requests/C-0005`)).payout.accountWas, undefined);
});

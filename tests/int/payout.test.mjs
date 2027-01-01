// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Paying a family: 2 of the approvers the owner chose approve the payout before money is sent (2.42.0; before, every approver).
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf, bankIt } from './helpers.mjs';

const SID = newSid('payout');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local`, d: `d-${tag}@test.local` };
const A = client(), B = client(), C = client(), D = client();
const member = (n, extra) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Payouttest', cell: `082123500${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: { 'L-0001': 'paid' }, family: [], ...extra });
const PAY = { sid: SID, no: 'C-0001' };

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Payout Test', regFee: 65, levy: 75, payout: 2000, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'full' },
    [`societies/${SID}/admins/${E.d}`]: { email: E.d, name: 'Admin D', role: 'limited' },
    // Three members paid L-0001: R2,250 collected, but the limit here is R2,000 (2.119.0: nothing is held back at the end).
    [`societies/${SID}/members/BP-0001`]: member(1), [`societies/${SID}/members/BP-0002`]: member(2), [`societies/${SID}/members/BP-0003`]: member(3),
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 750, open: true, person: 'Late Person', requestNo: 'C-0001', openedAt: new Date('2026-11-27') },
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
  assert.match(await errOf(D.call('adminPayoutPrepare', { ...PAY, amount: 1500, paidTo: 'Member One', account: 'Bank 12345678' })), /full admins/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { sid: SID, no: 'C-0002', amount: 1500, paidTo: 'Member One', account: 'Bank 12345678' })), /approved request/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...PAY, amount: 2001, paidTo: 'Member One', account: 'Bank 12345678' })), /at most R2,000: R2,000 was collected \(up to the limit\), and R0 was already paid to the family\.$/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...PAY, amount: 99.5, paidTo: 'Member One', account: 'Bank 12345678' })), /whole rands/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...PAY, amount: 1500, paidTo: '', account: 'Bank 12345678' })), /name of the person/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...PAY, amount: 1500, paidTo: 'Member One', account: '' })), /account number/);
  const { version } = await A.call('adminPayoutPrepare', { ...PAY, amount: 1400, paidTo: 'Member One', account: 'Bank 12345678' });
  assert.strictEqual(version, 1);
  const p = (await readDoc(`societies/${SID}/requests/C-0001`)).payout;
  assert.deepStrictEqual([p.amount, p.paidTo, p.collected, p.contributors, p.approvals.length, p.keep], [1400, 'Member One', 2250, 3, 0, 0]);
});

test('2 of the 3 approvers are enough (2.42.0); changing the payout starts again; nobody records it as paid before that', async () => {
  assert.match(await errOf(D.call('adminPayoutApprove', { ...PAY, version: 1 })), /full admins/);
  // 2.55.1: an approver whose admin record is the family's own membership never approves its payment.
  await seed({ [`societies/${SID}/admins/${E.c}`]: { bp: 'BP-0001' } }, true);
  assert.match(await errOf(C.call('adminPayoutApprove', { ...PAY, version: 1 })), /BP-0001 is your own membership, so you cannot confirm or approve a payment to its family/);
  assert.deepStrictEqual((await readDoc(`societies/${SID}/requests/C-0001`)).payout.approvals, [], 'not counted');
  await seed({ [`societies/${SID}/admins/${E.c}`]: { bp: '' } }, true);
  // Admin A filled in version 1 and may approve it too (one of the 2).
  const first = await A.call('adminPayoutApprove', { ...PAY, version: 1 });
  assert.strictEqual(first.agreed, false, '1 of 3 is not enough');
  assert.match(await errOf(A.call('adminPayoutApprove', { ...PAY, version: 1 })), /already approved/);
  assert.match(await errOf(B.call('adminPayoutPaid', { ...PAY, bankRef: 'PAY 1' })), /Not enough approvers have approved this payout yet: 2 of the 3 approvers must approve it/);
  const second = await C.call('adminPayoutApprove', { ...PAY, version: 1 });
  assert.strictEqual(second.agreed, true, '2 of 3 is enough');
  const p1 = (await readDoc(`societies/${SID}/requests/C-0001`)).payout;
  assert.ok(p1.agreedAt);
  assert.deepStrictEqual(p1.approvals.map((x) => [x.name, x.version]), [['Admin A', 1], ['Admin C', 1]], 'each approval keeps its version');
  // Someone changes the amount: the two approvals are gone, and an approval of the old version is refused.
  const { version } = await B.call('adminPayoutPrepare', { ...PAY, amount: 1500, paidTo: 'Member One', account: 'Bank 12345678' });
  assert.strictEqual(version, 2);
  assert.deepStrictEqual((await readDoc(`societies/${SID}/requests/C-0001`)).payout.approvals, []);
  assert.match(await errOf(C.call('adminPayoutApprove', { ...PAY, version: 1 })), /was changed/);
  assert.strictEqual((await A.call('adminPayoutApprove', { ...PAY, version: 2 })).agreed, false);
  assert.match(await errOf(A.call('adminPayoutPaid', { ...PAY, bankRef: 'PAY 1' })), /Not enough approvers/);
  // Admin B filled in version 2 and approves it: 2 of 3, so Admin C is not needed.
  const last = await B.call('adminPayoutApprove', { ...PAY, version: 2 });
  assert.strictEqual(last.agreed, true);
  assert.ok((await readDoc(`societies/${SID}/requests/C-0001`)).payout.agreedAt);
});

test('recording the payment: bank reference needed; paid, in the ledger, and not changeable afterwards', async () => {
  assert.match(await errOf(A.call('adminPayoutPaid', { ...PAY, bankRef: '' })), /bank payment reference/);
  // 2.31.0: the final part is capped at money seen in the bank; here every member's payment has a bank line (payoutcap.test.mjs).
  await bankIt(SID, 'L-0001', { bps: ['BP-0001', 'BP-0002', 'BP-0003'], amount: 750 });
  // Admin B filled in this version: a different admin records it paid.
  assert.match(await errOf(B.call('adminPayoutPaid', { ...PAY, bankRef: 'CAPITEC PAY 77' })), /Admin B filled in this payout, so a different full admin/);
  await A.call('adminPayoutPaid', { ...PAY, bankRef: 'CAPITEC PAY 77' });
  const r = await readDoc(`societies/${SID}/requests/C-0001`);
  // 2.119.0: R500 is still to pay (it was filled in for less), so the request stays approved; what was paid is on the part.
  const p1 = r.parts[0];
  assert.deepStrictEqual([r.status, r.paidSoFar, p1.amount, p1.paidTo, p1.bankRef, p1.paidBy, p1.final, r.heldBack], ['approved', 1500, 1500, 'Member One', 'CAPITEC PAY 77', 'Admin A', false, undefined]);
  // 2.20.0: each part has its own ledger line.
  const e = await readDoc(`societies/${SID}/ledger/out-C-0001-p1`);
  assert.deepStrictEqual([e.dir, e.amount, e.callId], ['out', 1500, 'L-0001']);
  const c1 = await readDoc(`societies/${SID}/calls/L-0001`);
  assert.deepStrictEqual([c1.paidSoFar, c1.paidAmount], [1500, undefined], 'the thank-you waits for the last payment');
  assert.match(await errOf(B.call('adminPayoutPaid', { ...PAY, bankRef: 'AGAIN' })), /no payout to record/);
  assert.match(await errOf(B.call('adminPayoutPrepare', { ...PAY, amount: 10, paidTo: 'Member One', account: 'Bank 12345678' })), /proof must be uploaded/);
  assert.match(await errOf(A.call('adminUpdateRequest', { ...PAY, status: 'disputed' })), /stays approved/);
  const L = await A.call('adminLedger', { sid: SID });
  assert.deepStrictEqual([L.totals.payouts, L.check.ok], [1500, true]);
});

test('an approver who is taken off the list no longer counts, and the payout waits for the new list', async () => {
  await seed({
    [`societies/${SID}/calls/L-0002`]: { id: 'L-0002', amount: 750, open: true, person: 'Second Person', requestNo: 'C-0003', openedAt: new Date('2026-11-28') },
    [`societies/${SID}/members/BP-0003`]: { calls: { 'L-0001': 'paid', 'L-0002': 'paid' } },
    [`societies/${SID}/requests/C-0003`]: { no: 'C-0003', bp: 'BP-0003', person: 'Second Person', status: 'approved', callId: 'L-0002', approvedBy: 'Admin A', approvedByEmail: E.a },
  }, true);
  const P3 = { sid: SID, no: 'C-0003' };
  const { version } = await A.call('adminPayoutPrepare', { ...P3, amount: 750, paidTo: 'Member Three', account: 'Bank 87654321' }); // everything collected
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
  // Admin B's approval no longer counts: only Admin A of the new list has approved, and a list of 2 needs both.
  assert.match(await errOf(B.call('adminPayoutPaid', { ...P3, bankRef: 'PAY 3' })), /Not enough approvers have approved this payout yet: both approvers must approve it/);
  await C.call('adminPayoutApprove', { ...P3, version });
  await bankIt(SID, 'L-0002', { bps: ['BP-0003'], amount: 750 });
  await B.call('adminPayoutPaid', { ...P3, bankRef: 'PAY 3' });
  const r3 = await readDoc(`societies/${SID}/requests/C-0003`);
  assert.deepStrictEqual([r3.status, r3.paidAmount, r3.parts[0].final, r3.heldBack], ['paid', 750, true, undefined]);
});

test('paying through an admin: the society pays the admin the amount plus bank fees, then the proof is added', async () => {
  await seed({
    [`societies/${SID}/calls/L-0003`]: { id: 'L-0003', amount: 750, open: true, person: 'Third Person', requestNo: 'C-0004', openedAt: new Date('2026-11-29') },
    [`societies/${SID}/members/BP-0002`]: { calls: { 'L-0001': 'paid', 'L-0003': 'paid' } },
    [`societies/${SID}/requests/C-0004`]: { no: 'C-0004', bp: 'BP-0002', person: 'Third Person', status: 'approved', callId: 'L-0003', approvedBy: 'Admin A', approvedByEmail: E.a },
  }, true);
  const P4 = { sid: SID, no: 'C-0004' };
  const base = { ...P4, amount: 250, paidTo: 'Member Two', account: 'Bank 11223344' };
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...base, via: E.d, fee: 50 })), /full admin to pay the family through/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...base, via: E.c, fee: 900 })), /R0 to R500/);
  const { version } = await A.call('adminPayoutPrepare', { ...base, via: E.c, fee: 50 });
  assert.deepStrictEqual((await readDoc(`societies/${SID}/requests/C-0004`)).payout.via, { name: 'Admin C', email: E.c });
  assert.match(await errOf(A.call('adminPayoutProof', { ...P4, file: { type: 'application/pdf', data: Buffer.from('%PDF-1.4 x').toString('base64') } })), /Record that the family has been paid first/);
  for (const who of [A, C]) await who.call('adminPayoutApprove', { ...P4, version });
  await bankIt(SID, 'L-0003', { bps: ['BP-0002'], amount: 750 });
  await B.call('adminPayoutPaid', { ...P4, bankRef: 'PAY TO ADMIN C' });
  const r = await readDoc(`societies/${SID}/requests/C-0004`);
  assert.deepStrictEqual([r.status, r.paidSoFar, r.parts[0].fee, r.parts[0].via.name], ['approved', 250, 50, 'Admin C']);
  assert.strictEqual((await readDoc(`societies/${SID}/ledger/out-C-0004-p1`)).amount, 250);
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
    [`societies/${SID}/calls/L-0004`]: { id: 'L-0004', amount: 750, open: true, person: 'Fourth Person', requestNo: 'C-0005', openedAt: new Date('2026-11-30') },
    [`societies/${SID}/members/BP-0001`]: { calls: { 'L-0001': 'paid', 'L-0004': 'paid' } },
    [`societies/${SID}/requests/C-0005`]: { no: 'C-0005', bp: 'BP-0001', person: 'Fourth Person', status: 'approved', callId: 'L-0004', approvedBy: 'Admin A', approvedByEmail: E.a },
  }, true);
  const P5 = { sid: SID, no: 'C-0005' };
  await A.call('adminPayoutPrepare', { ...P5, amount: 250, paidTo: 'Member One', account: 'Bank 11112222' });
  assert.strictEqual((await readDoc(`societies/${SID}/requests/C-0005`)).payout.accountWas, undefined, 'first version: nothing changed');
  await C.call('adminPayoutPrepare', { ...P5, amount: 250, paidTo: 'Member One', account: 'Bank 99998888' });
  let p = (await readDoc(`societies/${SID}/requests/C-0005`)).payout;
  assert.deepStrictEqual([p.account, p.accountWas, p.accountChangedBy], ['Bank 99998888', 'Bank 11112222', 'Admin C']);
  // Changing only the amount keeps the mark; changing the account back removes it.
  await A.call('adminPayoutPrepare', { ...P5, amount: 240, paidTo: 'Member One', account: 'Bank 99998888' });
  p = (await readDoc(`societies/${SID}/requests/C-0005`)).payout;
  assert.deepStrictEqual([p.accountWas, p.accountChangedBy], ['Bank 11112222', 'Admin C']);
  await A.call('adminPayoutPrepare', { ...P5, amount: 240, paidTo: 'Member One', account: 'Bank 11112222' });
  assert.strictEqual((await readDoc(`societies/${SID}/requests/C-0005`)).payout.accountWas, undefined);
});

test('2.126.0: another admin filled in the payment meanwhile: it is not saved over, and a page that sends no version works as before', async () => {
  await seed({
    [`societies/${SID}/calls/L-0009`]: { id: 'L-0009', amount: 750, open: true, person: 'Ninth Person', requestNo: 'C-0009', openedAt: new Date('2026-11-30') },
    [`societies/${SID}/members/BP-0001`]: { calls: { 'L-0009': 'paid' } },
    [`societies/${SID}/requests/C-0009`]: { no: 'C-0009', bp: 'BP-0001', person: 'Ninth Person', status: 'approved', callId: 'L-0009', approvedBy: 'Admin A', approvedByEmail: E.a },
  }, true);
  const fill = (who, amount, more) => who.call('adminPayoutPrepare', { sid: SID, no: 'C-0009', amount, paidTo: 'Member One', account: 'Bank 11112222', ...more }), now = async () => (await readDoc(`societies/${SID}/requests/C-0009`)).payout;
  // Both admins opened the request with nothing filled in; A saves first.
  await fill(A, 250, { sawVersion: 0, sawLast: 0 });
  assert.match(await errOf(fill(C, 240, { account: 'Bank 99998888', sawVersion: 0, sawLast: 0 })), /^Not saved: another admin changed this payment meanwhile\./);
  assert.deepStrictEqual([(await now()).version, (await now()).amount, (await now()).account], [1, 250, 'Bank 11112222']);
  // The version on the screen: saved as the next one. Taken back meanwhile: nothing is filled in, but it is not what C saw first.
  await fill(C, 240, { sawVersion: 1, sawLast: 1 }); assert.deepStrictEqual([(await now()).version, (await now()).amount], [2, 240]);
  await C.call('adminPayoutWithdraw', { sid: SID, no: 'C-0009', version: 2 });
  assert.match(await errOf(fill(A, 250, { sawVersion: 0, sawLast: 0 })), /another admin changed this payment/); assert.ok(!(await now()));
  await fill(A, 250); assert.strictEqual((await now()).version, 3);
});

test('2.126.0: two admins save at the same moment, both with nothing filled in on the screen: one is saved, the other is refused', async () => {
  await seed({ [`societies/${SID}/requests/C-0009`]: { payout: null, payoutVersion: 0, payoutBack: null } }, true);
  const fill = (who, amount) => who.call('adminPayoutPrepare', { sid: SID, no: 'C-0009', amount, paidTo: 'Member One', account: 'Bank 11112222', sawVersion: 0, sawLast: 0 }).then(() => amount, (e) => String(e.message || e));
  const r = await Promise.all([fill(A, 250), fill(C, 240)]), ok = r.filter((x) => typeof x === 'number'); assert.strictEqual(ok.length, 1, r.join(' / '));
  const p = (await readDoc(`societies/${SID}/requests/C-0009`)).payout; assert.deepStrictEqual([p.version, p.amount], [1, ok[0]]);
});

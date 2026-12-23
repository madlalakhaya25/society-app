// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Paying a family in parts (2.20.0, the owner's eight rules of 11 December): every part is filled in, approved by 2 approvers (2.42.0),
// paid by a different full admin and proven; an early part only on the family's ask, at least R2,000, nothing kept back (2.20.1); one part
// waiting at a time and the next only after the proof; a bank reference or proof never used twice; a changed account locked until
// the claimant is phoned; at most 3 payments; stopping payments needs two full admins; the thank-you only after the final part.
// 2.20.1: R500 held back from the final part (the release of the held amount: tests/int/heldback.test.mjs).
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, freshPdf, bankIt } from './helpers.mjs';

const SID = newSid('parts');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local`, d: `d-${tag}@test.local` };
const A = client(), B = client(), C = client(), D = client(), M = client();
const CELL = '0821239001';
const member = (n, paid) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Partstest', cell: `08212390${String(n).padStart(2, '0')}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: paid ? { 'L-0001': 'paid' } : {}, family: [] });
const PAY = { sid: SID, no: 'C-0001' };
const ask = () => ({ file: freshPdf(), how: 'whatsapp', fromCell: true });
const req = () => readDoc(`societies/${SID}/requests/C-0001`);
const callDoc = () => readDoc(`societies/${SID}/calls/L-0001`);
const proofA = freshPdf(), proofB = freshPdf();

test.before(async () => {
  const docs = {
    [`societies/${SID}`]: { name: 'Parts Test', regFee: 65, levy: 1000, payout: 15000, maxMembers: 20, popiaVersion: '2026-11', supportOpen: true, owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'full' },
    [`societies/${SID}/admins/${E.d}`]: { email: E.d, name: 'Admin D', role: 'limited' },
    // A made-up contribution of R1,000 a member (so a few members reach a part), opened 2 days ago: collection has not ended.
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 1000, open: true, person: 'Late Person', requestNo: 'C-0001', openedAt: new Date(Date.now() - 2 * 864e5), due: new Date(Date.now() + 3 * 864e5) },
    [`societies/${SID}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', person: 'Late Person', claimant: 'Member1 Partstest', claimantCell: CELL, loginCell: '0821239001',
      status: 'approved', callId: 'L-0001', approvedBy: 'Admin A', approvedByEmail: E.a },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '4821') },
  };
  for (let n = 1; n <= 9; n++) docs[`societies/${SID}/members/BP-000${n}`] = member(n, n <= 5); // 5 paid: R5,000 collected
  await seed(docs);
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(B, E.b); await signIn(C, E.c); await signIn(D, E.d);
  await A.call('adminSetPayoutApprovers', { sid: SID, emails: [E.a, E.b] });
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821239001', code: '4821' })).token);
});

const base = (amount, account = 'Sample Bank 62000005678') => ({ ...PAY, amount, paidTo: 'Member1 Partstest', account });

test('an early part: only on the family\'s ask, at least R2,000, and nothing kept back', async () => {
  assert.match(await errOf(A.call('adminPayoutPrepare', base(3000))), /screenshot of the family's ask/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...base(3000), ask: { ...ask(), fromCell: false } })), /cellphone on file/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...base(1999), ask: ask() })), /at least R2,000/);
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...base(5001), ask: ask() })), /at most R5,000: R5,000 was collected \(up to the limit\), and R0 was already paid/);
  const r = await A.call('adminPayoutPrepare', { ...base(3000), ask: ask() });
  assert.deepStrictEqual([r.version, r.part, r.final, r.locked], [1, 1, false, false]);
  const p = (await req()).payout;
  assert.deepStrictEqual([p.part, p.final, p.keep, p.amount, p.ask.how, p.noLetter], [1, false, 0, 3000, 'whatsapp', true]);
  assert.match(p.ask.file, /requests\/C-0001\/part1-ask-/);
  // The family's ask is a private file: full admins only.
  assert.match(await errOf(D.call('adminFileLink', { sid: SID, path: p.ask.file })), /Only full admins/);
  assert.match((await B.call('adminFileLink', { sid: SID, path: p.ask.file })).url, /^https?:\/\//);
});

test('part 1 is approved and paid like one payment; the request stays approved and nothing unlocks the thank-you', async () => {
  for (const who of [A, B]) await who.call('adminPayoutApprove', { ...PAY, version: 1, part: 1 });
  assert.match(await errOf(A.call('adminPayoutPaid', { ...PAY, bankRef: 'REF P1' })), /Admin A filled in this payout, so a different full admin/);
  const paid = await C.call('adminPayoutPaid', { ...PAY, bankRef: 'REF P1' });
  assert.deepStrictEqual([paid.part, paid.final, paid.paidSoFar], [1, false, 3000]);
  const r = await req();
  assert.deepStrictEqual([r.status, r.paidSoFar, r.paidAmount, r.payout, r.parts.length, r.parts[0].bankRef, r.parts[0].paidBy], ['approved', 3000, undefined, null, 1, 'REF P1', 'Admin C']);
  const e = await readDoc(`societies/${SID}/ledger/out-C-0001-p1`);
  assert.deepStrictEqual([e.amount, e.part, e.final], [3000, 1, false]);
  const c = await callDoc();
  assert.deepStrictEqual([c.paidSoFar, c.partsPaid, c.paidAmount], [3000, 1, undefined], 'paidAmount (the thank-you) waits for the final part');
  assert.strictEqual((await A.call('adminLedger', { sid: SID })).check.ok, true);
  // The family sees what was sent, when, and the last 4 digits; never what is still to come.
  const mine = (await M.call('memberRequests', {})).requests.find((x) => x.no === 'C-0001');
  assert.deepStrictEqual([mine.status, mine.sent, mine.last4, mine.amount], ['approved', 3000, '5678', 0]);
  assert.ok(!JSON.stringify(mine).includes('62000005678'));
});

test('after part 1 the request cannot be disputed or rejected, and the next part waits for the proof', async () => {
  for (const status of ['disputed', 'rejected']) assert.match(await errOf(A.call('adminUpdateRequest', { ...PAY, status })), /stays approved until the final part/);
  await seed({ [`societies/${SID}/members/BP-0006`]: { calls: { 'L-0001': 'paid' } }, [`societies/${SID}/members/BP-0007`]: { calls: { 'L-0001': 'paid' } },
    [`societies/${SID}/members/BP-0008`]: { calls: { 'L-0001': 'paid' } } }, true); // R8,000 collected now
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...base(2000), ask: ask() })), /Part 1's proof must be uploaded/);
  assert.match(await errOf(D.call('adminPayoutProof', { ...PAY, file: proofA, part: 1 })), /full admins/);
  await B.call('adminPayoutProof', { ...PAY, file: proofA, part: 1 });
  const r = await req();
  assert.match(r.parts[0].proof.file, /payout-proof-p1-/);
});

test('a different account for part 2 is a red flag, and approval is locked until the claimant confirms it on the phone', async () => {
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...base(5001), ask: ask() })), /at most R5,000/); // 8000 − 3000, nothing kept back
  const r = await A.call('adminPayoutPrepare', { ...base(4000, 'Other Bank 1100009999'), ask: ask() });
  assert.deepStrictEqual([r.version, r.part, r.locked], [2, 2, true]);
  assert.strictEqual(r.flags[0], 'Different bank account from part 1 (••••5678)');
  assert.match(await errOf(B.call('adminPayoutApprove', { ...PAY, version: 2, part: 2 })), /Locked: the bank account is not the account on file/);
  assert.match(await errOf(B.call('adminPayoutApprove', { ...PAY, version: 1, part: 1 })), /was changed/, 'an approval of part 1 never approves part 2');
  assert.match(await errOf(A.call('adminPayoutCall', { ...PAY, version: 2, answer: 'confirmed', note: 'Other Bank 9999' })), /different full admin phones the claimant/);
  assert.strictEqual((await C.call('adminPayoutCall', { ...PAY, version: 2, answer: 'no-answer' })).unlocked, false);
  assert.match(await errOf(B.call('adminPayoutApprove', { ...PAY, version: 2, part: 2 })), /Locked/);
  assert.match(await errOf(C.call('adminPayoutCall', { ...PAY, version: 2, answer: 'confirmed', note: '' })), /Write what the claimant said/);
  assert.strictEqual((await C.call('adminPayoutCall', { ...PAY, version: 2, answer: 'confirmed', note: 'Other Bank, ending 9999' })).unlocked, true);
  for (const who of [A, B]) await who.call('adminPayoutApprove', { ...PAY, version: 2, part: 2 });
});

test('a bank reference or a proof file is never used for two parts', async () => {
  assert.match(await errOf(C.call('adminPayoutPaid', { ...PAY, bankRef: 'ref-p1' })), /already used for part 1/);
  await C.call('adminPayoutPaid', { ...PAY, bankRef: 'REF P2' });
  const r = await req();
  assert.deepStrictEqual([r.status, r.paidSoFar, r.parts.length, r.parts[1].callCheck.answer], ['approved', 7000, 2, 'confirmed']);
  assert.match(await errOf(B.call('adminPayoutProof', { ...PAY, file: proofA, part: 2 })), /already on part 1/);
  await B.call('adminPayoutProof', { ...PAY, file: proofB, part: 2 });
  assert.strictEqual((await A.call('adminLedger', { sid: SID })).check.ok, true);
});

test('at most 3 payments: after two parts, only the final part once collection ends', async () => {
  assert.match(await errOf(A.call('adminPayoutPrepare', { ...base(2000), ask: ask() })), /Two parts were already paid/);
});

test('stopping further payments needs two full admins, and so does restarting them', async () => {
  assert.match(await errOf(A.call('adminPartsStop', { ...PAY, op: 'stop', reason: '' })), /Say why/);
  assert.strictEqual((await A.call('adminPartsStop', { ...PAY, op: 'stop', reason: 'Family dispute about who receives it' })).asked, true);
  assert.match(await errOf(A.call('adminPartsStop', { ...PAY, op: 'stop' })), /different full admin/);
  assert.match(await errOf(D.call('adminPartsStop', { ...PAY, op: 'stop' })), /full admins/);
  assert.strictEqual((await B.call('adminPartsStop', { ...PAY, op: 'stop' })).stopped, true);
  await seed({ [`societies/${SID}/calls/L-0001`]: { open: false } }, true); // collection ends: the final part is due
  assert.match(await errOf(A.call('adminPayoutPrepare', base(1000))), /stopped/);
  await B.call('adminPartsStop', { ...PAY, op: 'restart', reason: 'Family agreed, checked on the phone' });
  assert.strictEqual((await C.call('adminPartsStop', { ...PAY, op: 'restart' })).stopped, false);
});

test('the final part: no ask, R500 held back; the request stays approved until the release, and the thank-you unlocks now', async () => {
  assert.match(await errOf(A.call('adminPayoutPrepare', base(501))), /final part can be at most R500: R8,000 was collected .* R7,000 was already paid .* R500 is held back for 7 days/);
  const r = await A.call('adminPayoutPrepare', base(500));
  assert.deepStrictEqual([r.part, r.final, r.locked], [3, true, false]);
  assert.strictEqual((await req()).payout.keep, 500);
  for (const who of [A, B]) await who.call('adminPayoutApprove', { ...PAY, version: r.version, part: 3 });
  // 2.31.0: the final part is capped at money seen in the bank: every member's payment has a bank line here (payoutcap.test.mjs).
  await bankIt(SID, 'L-0001', { bps: ['BP-0001', 'BP-0002', 'BP-0003', 'BP-0004', 'BP-0005', 'BP-0006', 'BP-0007', 'BP-0008'], amount: 1000 });
  const paid = await C.call('adminPayoutPaid', { ...PAY, bankRef: 'REF FINAL' });
  assert.deepStrictEqual([paid.part, paid.final, paid.held, paid.paidSoFar], [3, true, 500, 7500]);
  const x = await req();
  assert.deepStrictEqual([x.status, x.paidAmount, x.paidSoFar, x.parts.map((p) => p.amount), x.heldBack.amount, x.heldBack.finalPart], ['approved', undefined, 7500, [3000, 4000, 500], 500, 3]);
  const c = await callDoc();
  assert.deepStrictEqual([c.paidAmount, c.paidSoFar, c.partsPaid, c.collected, c.heldBack.amount], [7500, 7500, 3, 8000, 500], 'the thank-you does not wait for the release');
  assert.strictEqual((await readDoc(`societies/${SID}/ledger/out-C-0001-p3`)).final, true);
  assert.strictEqual(await readDoc(`societies/${SID}/ledger/out-C-0001`), null, 'no one-line entry for a request paid in parts');
  const L = await A.call('adminLedger', { sid: SID });
  assert.deepStrictEqual([L.totals.payouts, L.check.ok], [7500, true]);
  // The family is not told members are still contributing, and nothing about the held amount.
  const mine = (await M.call('memberRequests', {})).requests.find((y) => y.no === 'C-0001');
  assert.deepStrictEqual([mine.status, mine.sent, mine.ended], ['approved', 7500, true]);
  assert.match(await errOf(A.call('adminPayoutPrepare', base(10))), /Part 3's proof must be uploaded/);
});

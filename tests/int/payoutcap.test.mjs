// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.31.0, the checks and controls release: a family's final part (and the release of the held amount) is capped at the money a bank
// statement shows arrived (banked.js). Earlier parts are never stopped. Cash handed to an admin counts only once its bank deposit is
// linked to the payment. To pay more anyway, a different full admin approves it with a reason (fixes.js, kind overBanked).
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf, freshPdf } from './helpers.mjs';

const SID = newSid('cap');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local` };
const A = client(), B = client(), C = client();
const DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY);
const S = `societies/${SID}`;
const member = (n) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Captest', cell: `08212395${String(n).padStart(2, '0')}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: { 'L-0001': 'paid' }, family: [] });
const parts = { reg: 0, contrib: 1000, ahead: 0, extra: 0 };
const payment = (n, extra = {}) => ({ no: `P-000${n}`, bp: `BP-000${n}`, amount: 1000, items: ['L-0001'], status: 'confirmed', paidOn: '2026-12-01', method: 'EFT',
  receivedAt: new Date('2026-12-01T08:00:00Z'), decidedBy: 'Admin B', applied: { paid: ['L-0001'], credit: 0, roundup: 0, short: {}, parts }, ...extra });
const entry = (n) => ({ id: `pay-P-000${n}`, dir: 'in', kind: 'payment', amount: 1000, cents: true, day: '2026-12-01', ref: `P-000${n}`, bp: `BP-000${n}`, parts });
const line = (key, payNos) => ({ key, d: '2026-12-01', desc: 'MADE UP BANK LINE', amount: 1000 * payNos.length, payNos, bp: '', note: '', by: 'Admin B' });
const PAY = { sid: SID, no: 'C-0001' };
const base = (amount, extra = {}) => ({ ...PAY, amount, paidTo: 'Member1 Captest', account: 'Sample Bank 62000003344', ...extra });
const req = () => readDoc(`${S}/requests/C-0001`);
async function fillAndApprove(amount, extra) {
  const r = await A.call('adminPayoutPrepare', base(amount, extra));
  for (const who of [A, B]) await who.call('adminPayoutApprove', { ...PAY, version: r.version, part: r.part });
  return r;
}

test.before(async () => {
  // Four members paid L-0001 (R1,000 each: R4,000 collected). P-0001 and P-0002 have a bank line; P-0003 has none yet; P-0004 is
  // cash handed to an admin, not yet paid into the bank.
  const docs = {
    [S]: { name: 'Cap Test', regFee: 65, levy: 1000, payout: 15000, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.a] },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'full' },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 1000, open: true, person: 'Late Person', requestNo: 'C-0001', openedAt: ago(2), due: new Date(Date.now() + 3 * DAY) },
    [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', person: 'Late Person', claimant: 'Member1 Captest', claimantCell: '0821239501', loginCell: '0821239501',
      status: 'approved', callId: 'L-0001', approvedBy: 'Admin A', approvedByEmail: E.a },
    [`${S}/payments/P-0004`]: payment(4, { method: 'Cash to an admin' }),
    [`${S}/statementLines/L00000000000000c1`]: line('L00000000000000c1', ['P-0001', 'P-0002']),
  };
  for (const n of [1, 2, 3, 4]) {
    docs[`${S}/members/BP-000${n}`] = member(n);
    if (n < 4) docs[`${S}/payments/P-000${n}`] = payment(n);
    docs[`${S}/ledger/pay-P-000${n}`] = entry(n);
  }
  await seed(docs);
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(B, E.b); await signIn(C, E.c);
  await A.call('adminSetPayoutApprovers', { sid: SID, emails: [E.a, E.b] });
});

test('an early part is never stopped by the bank: R2,500 while only R2,000 has been seen', async () => {
  const r = await fillAndApprove(2500, { ask: { file: freshPdf(), how: 'whatsapp', fromCell: true } });
  assert.deepStrictEqual([r.part, r.final], [1, false]);
  const seen = await C.call('adminPayoutBanked', PAY);
  assert.deepStrictEqual([seen.collected, seen.banked, seen.notSeen, seen.cash, seen.unseen, seen.capped, seen.over], [4000, 2000, 2000, 1000, ['P-0003', 'P-0004'], false, false]);
  const paid = await C.call('adminPayoutPaid', { ...PAY, bankRef: 'CAP EARLY 1' });
  assert.deepStrictEqual([paid.part, paid.paidSoFar], [1, 2500]);
  assert.strictEqual((await req()).parts[0].banked, undefined, 'an early part is not checked against the bank');
  await B.call('adminPayoutProof', { ...PAY, file: freshPdf(), part: 1 });
});

test('the final part is refused while the family would get more than the money seen in the bank, with what to do', async () => {
  await seed({ [`${S}/calls/L-0001`]: { open: false, closedAt: ago(1) } }, true);
  await fillAndApprove(1000); // of the R1,500 left (R4,000 − R2,500 paid)
  const seen = await C.call('adminPayoutBanked', PAY);
  assert.deepStrictEqual([seen.capped, seen.waiting, seen.paidSoFar, seen.over, seen.most, seen.bypass], [true, 1000, 2500, true, 0, null]);
  assert.strictEqual(await errOf(C.call('adminPayoutPaid', { ...PAY, bankRef: 'CAP FINAL' })),
    'This would pay the family R3,500 in all, but only R2,000 of the R4,000 collected has been seen in the bank (R2,000 still to be seen, of which R1,000 is cash handed to an admin). '
    + 'Upload a newer bank statement in the bank statement check and link its lines, then try again. To pay it anyway, ask a second admin (Pay more than banked).');
  assert.strictEqual((await req()).parts.length, 1, 'nothing was paid');
  // 2.72.3: Claude's "seen in the bank" mark on P-0003 does not count until a full admin confirms it.
  await seed({ [`${S}/payments/P-0003`]: { seenOnStatement: { at: new Date(), from: '2026-12-01', to: '2026-12-05', by: 'Claude for Admin A', robot: true } } }, true);
  assert.deepStrictEqual([(await C.call('adminPayoutBanked', PAY)).banked, (await C.call('adminPayoutBanked', PAY)).unseen], [2000, ['P-0003', 'P-0004']]);
  assert.deepStrictEqual((await C.call('adminSeenPending', { sid: SID })).list.map((x) => x.no), ['P-0003']);
  // 2.93.3: with its bank line tied it counts by the line, so its mark is not listed; the tie taken off, it is listed again.
  await seed({ [`${S}/statementLines/L00000000000000c2`]: line('L00000000000000c2', ['P-0003']) });
  assert.deepStrictEqual((await C.call('adminWaitingMoney', { sid: SID })).seen.map((x) => x.no), []);
  await seed({ [`${S}/statementLines/L00000000000000c2`]: line('L00000000000000c2', []) });
  assert.deepStrictEqual((await C.call('adminWaitingMoney', { sid: SID })).seen.map((x) => x.no), ['P-0003']);
  // 2.92.6 (the owner, 26 Dec 2026: Claude's seen marks need a second admin): one full admin accepts, a different one confirms.
  assert.match(await errOf(B.call('adminSeenDecide', { sid: SID, no: 'P-0003', seen: true })), /accepts Claude's mark first, then a different full admin confirms it/);
  const acc = await B.call('adminSeenDecide', { sid: SID, no: 'P-0003', seen: true, step: 'accept' });
  assert.deepStrictEqual([acc.ok, acc.step, acc.counts], [true, 'accepted', false]);
  assert.strictEqual((await C.call('adminPayoutBanked', PAY)).banked, 2000, 'accepted only: it does not count yet');
  assert.match(await errOf(B.call('adminSeenDecide', { sid: SID, no: 'P-0003', seen: true, step: 'confirm' })), /You accepted Claude's mark on P-0003/);
  // 2.93.3: several in one call, a result for each; one refused does not stop the other.
  assert.match((await B.call('adminSeenDecide', { sid: SID, nos: ['P-0003'], seen: true, step: 'confirm' })).results[0].error, /You accepted Claude's mark on P-0003/);
  const ok = await C.call('adminSeenDecide', { sid: SID, nos: ['P-0004', 'P-0003'], seen: true, step: 'confirm' });
  assert.deepStrictEqual(ok.results.map((x) => [x.no, x.ok, x.step]), [['P-0004', false, undefined], ['P-0003', true, 'confirmed']]);
  const mk = (await readDoc(`${S}/payments/P-0003`)).seenOnStatement;
  assert.deepStrictEqual([mk.accepted.by, mk.ok.by], ['Admin B', 'Admin C']);
  assert.strictEqual((await C.call('adminPayoutBanked', PAY)).banked, 3000, 'confirmed by a person: it counts');
  assert.deepStrictEqual((await C.call('adminSeenPending', { sid: SID })).list, []);
  // P-0003's bank line is linked too: R3,000 seen, still less than R3,500.
  await seed({ [`${S}/statementLines/L00000000000000c2`]: line('L00000000000000c2', ['P-0003']) });
  assert.match(await errOf(C.call('adminPayoutPaid', { ...PAY, bankRef: 'CAP FINAL' })), /only R3,000 of the R4,000 collected has been seen in the bank \(R1,000 still to be seen, of which R1,000 is cash handed to an admin\)\. Up to R500 can be paid now\./);
});

test('paying more than banked needs a second full admin and a reason; the approval holds only for this version', async () => {
  assert.match(await errOf(A.call('adminPayoutBankedAsk', { ...PAY, reason: '' })), /Say why/);
  const asked = await A.call('adminPayoutBankedAsk', { ...PAY, reason: 'The cash is in the safe; banked on Monday' });
  assert.strictEqual(asked.waiting, true);
  assert.match(await errOf(C.call('adminPayoutPaid', { ...PAY, bankRef: 'CAP FINAL' })), /To pay it anyway, ask a second admin/, 'not until it is approved');
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  await B.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' });
  const ok = (await req()).payout.bankedOk;
  assert.deepStrictEqual([ok.banked, ok.collected, ok.askedBy, ok.approvedBy, ok.reason], [3000, 4000, 'Admin A', 'Admin B', 'The cash is in the safe; banked on Monday']);
  assert.ok((await C.call('adminPayoutBanked', PAY)).bypass);
  const paid = await C.call('adminPayoutPaid', { ...PAY, bankRef: 'CAP FINAL' });
  assert.deepStrictEqual([paid.part, paid.final, paid.rest, paid.paidSoFar], [2, false, 500, 3500], '2.119.0: R500 is still to pay, so the request stays open');
  const p2 = (await req()).parts[1];
  assert.deepStrictEqual(p2.banked, { banked: 3000, collected: 4000, over: true, approvedBy: 'Admin B', askedBy: 'Admin A', reason: 'The cash is in the safe; banked on Monday' });
  await B.call('adminPayoutProof', { ...PAY, file: freshPdf(), part: 2 });
});

test('cash handed to an admin counts as banked only once its bank deposit is linked to the payment', async () => {
  await fillAndApprove(500); // the rest: R4,000 in all; the bypass was for the version before it only
  assert.match(await errOf(C.call('adminPayoutPaid', { ...PAY, bankRef: 'CAP LAST' })), /R4,000 in all, but only R3,000 .* of which R1,000 is cash handed to an admin/);
  // Marked "seen" on a statement is not enough for cash: the admin paid it in later.
  await seed({ [`${S}/payments/P-0004`]: { seenOnStatement: { by: 'Admin B', at: new Date() } } }, true);
  assert.strictEqual((await C.call('adminPayoutBanked', PAY)).banked, 3000);
  // The admin's deposit, linked to P-0004.
  await seed({ [`${S}/deposits/D-made-up-1`]: { id: 'D-made-up-1', date: '2026-12-05', amount: 1000, status: 'assigned', payNo: 'P-0004' } });
  const seen = await C.call('adminPayoutBanked', PAY);
  assert.deepStrictEqual([seen.banked, seen.notSeen, seen.cash, seen.unseen, seen.over], [4000, 0, 0, [], false]);
  const paid = await C.call('adminPayoutPaid', { ...PAY, bankRef: 'CAP LAST' });
  assert.deepStrictEqual([paid.final, paid.release, paid.paidSoFar], [true, false, 4000]);
  assert.deepStrictEqual((await req()).parts[2].banked, { banked: 4000, collected: 4000 });
  assert.strictEqual((await req()).status, 'paid');
});

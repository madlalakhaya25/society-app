// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The family's bank confirmation letter (2.20.0): optional when a death is reported, added or replaced by the member on their own
// request until the family is paid, opened by full admins only, read by the robot (account holder, bank, last 4 digits) or typed
// by a full admin, and the account on file for every payment: a holder who is not the claimant or the member, or another account,
// is a red flag, and another account locks approval until the claimant is phoned. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, freshPdf, bankIt } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('bankletter');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, b: `b-${tag}@test.local`, l: `l-${tag}@test.local` };
const S = client(), B = client(), L = client(), R = client(), M = client(), N = client();
const CELL = '0821238001', CELL2 = '0821238002';
const DOD = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
const person = (id, name) => ({ id, name, role: 'dependant', relationship: 'Sister', addedAt: new Date('2026-01-10') });
const mem = (bp, cell, family, extra = {}) => ({ bp, name: 'Thandi', surname: 'Lettertest', cell, status: 'active', joinedAt: new Date('2026-01-01'), regFee: { status: 'paid' },
  popia: { version: '2026-11' }, calls: { 'L-0002': 'paid' }, family, ...extra });
const doc = (p) => readDoc(`societies/${SID}/${p}`);
const mine = async (no) => (await M.call('memberRequests', {})).requests.find((q) => q.no === no);
let rid = 0;
const nextRid = () => `bl-${tag}-${++rid}`;

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Bank Letter Test', regFee: 65, levy: 500, payout: 15000, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.s] },
    [`societies/${SID}/admins/${E.s}`]: { email: E.s, name: 'Sipho Super', role: 'full', super: true },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: mem('BP-0001', CELL, [person('f1', 'Florence Lettertest'), person('f2', 'Nomsa Lettertest')]),
    [`societies/${SID}/members/BP-0002`]: mem('BP-0002', CELL2, [person('g1', 'Other Lettertest')], { name: 'Other' }),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '4821') },
    [`societies/${SID}/private/codes/members/BP-0002`]: { hash: await codeHash(SID, 'BP-0002', '4821') },
    // An approved request whose contribution has closed (R2,000 collected): the final payment can be filled in (2.20.1: R1,500,
    // with R500 held back).
    [`societies/${SID}/calls/L-0002`]: { id: 'L-0002', amount: 1000, open: false, person: 'Earlier Person', requestNo: 'C-0900', openedAt: new Date(Date.now() - 10 * 864e5) },
    [`societies/${SID}/requests/C-0900`]: { no: 'C-0900', bp: 'BP-0001', member: 'Thandi Lettertest', person: 'Earlier Person', claimant: 'Thandi Lettertest', claimantCell: CELL, loginCell: CELL,
      status: 'approved', callId: 'L-0002', approvedBy: 'Admin B', approvedByEmail: E.b, receivedAt: new Date(Date.now() - 10 * 864e5) },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(S, E.s); await signIn(B, E.b); await signIn(L, E.l);
  R.asRobot(LOCAL_TEST_KEY);
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: CELL, code: '4821' })).token);
  N.asMember((await N.call('memberSignIn', { sid: SID, bp: 'BP-0002', cell: CELL2, code: '4821' })).token);
});

const report = (personId, extra = {}) => M.call('submitRequest', { personId, dateOfDeath: DOD, claimant: 'Thandi Lettertest', claimantCell: CELL, consent: true, file: freshPdf(), ...extra });

let withLetter, without;
test('a death is reported with or without the bank letter: it is optional', async () => {
  without = (await report('f1')).requestNo;
  assert.strictEqual((await doc(`requests/${without}`)).bankLetter, undefined);
  withLetter = (await report('f2', { bankLetter: freshPdf() })).requestNo;
  const b = (await doc(`requests/${withLetter}`)).bankLetter;
  assert.match(b.file, new RegExp(`requests/${withLetter}/bank-letter-`));
  assert.deepStrictEqual([b.by, typeof b.hash], ['Member', 'string']);
  const v = await mine(withLetter);
  assert.ok(v.letter, 'the member sees that the letter was added');
  assert.strictEqual(v.canLetter, true);
  assert.ok(!JSON.stringify(v).includes('bank-letter-'), 'never the file');
  assert.strictEqual((await mine(without)).letter, '');
});

test('the member adds or replaces it on their own request only; the same letter twice is refused', async () => {
  const f = freshPdf();
  assert.deepStrictEqual(await M.call('memberBankLetter', { rid: nextRid(), no: without, file: f }), { ok: true, no: without, replaced: false });
  assert.match(await errOf(M.call('memberBankLetter', { rid: nextRid(), no: without, file: f })), /same bank letter as before/);
  assert.strictEqual((await M.call('memberBankLetter', { rid: nextRid(), no: without, file: freshPdf() })).replaced, true);
  const x = await doc(`requests/${without}`);
  assert.strictEqual(x.bankLetterBefore.length, 1, 'the letter it replaced is kept for the admins');
  assert.match(await errOf(N.call('memberBankLetter', { rid: nextRid(), no: without, file: freshPdf() })), /could not find that request/);
  assert.match(await errOf(M.call('memberBankLetter', { rid: nextRid(), no: 'C-9999', file: freshPdf() })), /could not find that request/);
});

test('only full admins open the letter', async () => {
  const { file } = (await doc(`requests/${withLetter}`)).bankLetter;
  assert.match(await errOf(L.call('adminFileLink', { sid: SID, path: file })), /Only full admins/);
  assert.match((await B.call('adminFileLink', { sid: SID, path: file })).url, /^https?:\/\//);
});

test('the robot reads the holder, the bank and the last 4 digits; an admin can type them, and that wins', async () => {
  const r = await R.call('adminRobotSuggest', { sid: SID, kind: 'bankletter', no: withLetter, fields: { holder: 'MS T LETTERTEST', bank: 'Sample Bank', last4: '7731', account: '62000007731' }, confidence: 'high' });
  assert.deepStrictEqual(r.dropped, ['account']);
  const b = (await doc(`requests/${withLetter}`)).bankLetter;
  assert.deepStrictEqual([b.robotRead.holder, b.robotRead.last4, JSON.stringify(b).includes('62000007731')], ['MS T LETTERTEST', '7731', false]);
  assert.match(await errOf(L.call('adminBankLetterFacts', { sid: SID, no: withLetter, holder: 'X', bank: 'Y', last4: '1234' })), /full admins/);
  assert.match(await errOf(B.call('adminBankLetterFacts', { sid: SID, no: withLetter, holder: 'Thandi Lettertest', bank: 'Sample Bank', last4: '62000007731' })), /last 4 digits/);
  await B.call('adminBankLetterFacts', { sid: SID, no: withLetter, holder: 'Thandi Lettertest', bank: 'Sample Bank', last4: '7731' });
  assert.match(await errOf(R.call('adminRobotSuggest', { sid: SID, kind: 'bankletter', no: withLetter, fields: { last4: '0000' } })), /admin already typed/);
  assert.match(await errOf(B.call('adminBankLetterFacts', { sid: SID, no: 'C-0900', holder: 'Thandi Lettertest', bank: 'Sample Bank', last4: '7731' })), /no bank confirmation letter/);
});

test('no letter: the payment notes it, and the admins phone the family instead (never blocked)', async () => {
  await S.call('adminSetPayoutApprovers', { sid: SID, emails: [E.s, E.b] });
  const r = await B.call('adminPayoutPrepare', { sid: SID, no: 'C-0900', amount: 1000, paidTo: 'Thandi Lettertest', account: 'Sample Bank 62000001111' });
  assert.deepStrictEqual([r.final, r.locked], [true, false]);
  assert.strictEqual((await doc('requests/C-0900')).payout.noLetter, true);
});

test('the letter\'s account is the account on file: another account and a holder who is not the family are red flags, and approval locks', async () => {
  // The family sends a letter for C-0900 after the payment was filled in: that payment must be filled in again.
  await M.call('memberBankLetter', { rid: nextRid(), no: 'C-0900', file: freshPdf() });
  const v1 = (await doc('requests/C-0900')).payout.version;
  assert.match(await errOf(S.call('adminPayoutApprove', { sid: SID, no: 'C-0900', version: v1 })), /bank confirmation letter changed/);
  await B.call('adminBankLetterFacts', { sid: SID, no: 'C-0900', holder: 'Peter Nkosi', bank: 'Sample Bank', last4: '4417' });
  const r = await B.call('adminPayoutPrepare', { sid: SID, no: 'C-0900', amount: 1000, paidTo: 'Thandi Lettertest', account: 'Sample Bank 62000001111' });
  assert.strictEqual(r.locked, true);
  assert.deepStrictEqual(r.flags.slice(0, 2), ['Account holder on the bank letter (Peter Nkosi) is not the claimant or the member',
    'The account is not the one on the bank confirmation letter (••••4417)']);
  assert.match(await errOf(S.call('adminPayoutApprove', { sid: SID, no: 'C-0900', version: r.version })), /Locked/);
  // The letter's own account: no account flag, not locked (the holder flag stays for the approvers to check).
  const ok = await B.call('adminPayoutPrepare', { sid: SID, no: 'C-0900', amount: 1000, paidTo: 'Thandi Lettertest', account: 'Sample Bank 62000004417' });
  assert.strictEqual(ok.locked, false);
  assert.ok(!ok.flags.some((f) => /not the one on the bank confirmation letter/.test(f)));
  for (const who of [S, B]) await who.call('adminPayoutApprove', { sid: SID, no: 'C-0900', version: ok.version });
  // 2.31.0: the final part is capped at money seen in the bank: both members' payments have a bank line (payoutcap.test.mjs).
  await bankIt(SID, 'L-0002', { bps: ['BP-0001', 'BP-0002'], amount: 1000 });
  await S.call('adminPayoutPaid', { sid: SID, no: 'C-0900', bankRef: 'LETTER TEST PAY' });
  // 2.20.1: R500 is held back, so the request stays approved until it is released (7 days with no payment undone).
  assert.deepStrictEqual([(await doc('requests/C-0900')).status, (await doc('requests/C-0900')).heldBack.amount], ['approved', 500]);
  await B.call('adminPayoutProof', { sid: SID, no: 'C-0900', file: freshPdf(), part: 1 });
  await seed({ [`societies/${SID}/requests/C-0900`]: { heldBack: { from: new Date(Date.now() - 8 * 864e5) } } }, true);
  const rel = await B.call('adminPayoutPrepare', { sid: SID, no: 'C-0900', amount: 500, paidTo: 'Thandi Lettertest', account: 'Sample Bank 62000004417' });
  for (const who of [S, B]) await who.call('adminPayoutApprove', { sid: SID, no: 'C-0900', version: rel.version });
  await S.call('adminPayoutPaid', { sid: SID, no: 'C-0900', bankRef: 'LETTER TEST RELEASE' });
  assert.strictEqual((await doc('requests/C-0900')).status, 'paid');
  // Paid: the letter can no longer be changed by the member.
  assert.match(await errOf(M.call('memberBankLetter', { rid: nextRid(), no: 'C-0900', file: freshPdf() })), /request is closed/);
  assert.strictEqual((await mine('C-0900')).canLetter, false);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The same money entered twice: a member sending the same file again, a statement line recorded next to a slip, "Save
// anyway" left visible, and the same slip (as read on the phone) on two members' payments. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, freshPdf } from './helpers.mjs';

const SID = newSid('dupg');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local` };
const A = client(), M1 = client(), M2 = client();
const member = (n) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Duptest', cell: `082124000${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] });
const doc = (p) => readDoc(`societies/${SID}/${p}`);

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Dup Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/members/BP-0001`]: member(1), [`societies/${SID}/members/BP-0002`]: member(2), [`societies/${SID}/members/BP-0003`]: member(3),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`societies/${SID}/private/codes/members/BP-0002`]: { hash: await codeHash(SID, 'BP-0002', '1234') },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'New Person', openedAt: new Date('2026-11-30'), due: new Date(Date.now() + 48 * 36e5) },
    [`societies/${SID}/private/counters`]: { nextPay: 0 },
  });
  A.asAdmin(await adminToken(E.a)); await A.call('adminActivate', {}); await A.call('adminAcceptPopia', { sid: SID, agree: true });
  M1.asMember((await M1.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821240001', code: '1234' })).token);
  M2.asMember((await M2.call('memberSignIn', { sid: SID, bp: 'BP-0002', cell: '0821240002', code: '1234' })).token);
});

test('a member sending the same file again is refused; the same file from another member is flagged', async () => {
  const file = freshPdf();
  const p1 = await M1.call('submitPayment', { amount: 75, paidOn: '2026-12-01', method: 'EFT', file });
  assert.match(await errOf(M1.call('submitPayment', { amount: 75, paidOn: '2026-12-02', method: 'EFT', file })), /You already sent this slip/);
  const p2 = await M2.call('submitPayment', { amount: 75, paidOn: '2026-12-01', method: 'EFT', file });
  const d2 = await doc(`payments/${p2.payNo}`);
  assert.match(d2.checks, new RegExp(`Same proof file as ${p1.payNo} \\(BP-0001, R75\\)`));
  assert.ok(d2.doubles.some((d) => d.no === p1.payNo));
  // Once the first is rejected, sending the file again is allowed.
  await A.call('adminDecidePayment', { sid: SID, no: p1.payNo, decision: 'rejected' });
  await A.call('adminDecidePayment', { sid: SID, no: p2.payNo, decision: 'rejected' });
  const p3 = await M1.call('submitPayment', { amount: 75, paidOn: '2026-12-01', method: 'EFT', file });
  assert.ok(p3.payNo);
});

test('recording from the statement asks first when the member already sent a slip for that money; saved anyway, it says so', async () => {
  const line = '02/12/2026 BP0001 MEMBER1 DUPTEST 75.00 1 075.00';
  assert.match(await errOf(A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0001', amount: 75, date: '2026-12-02', line, amounts: [75, 1075] })),
    /Possible duplicate: BP-0001 already has P-\d+ for R75 \(from the member/);
  const r = await A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0001', amount: 75, date: '2026-12-02', line, amounts: [75, 1075], allowDup: true });
  const p = await doc(`payments/${r.payNo}`);
  assert.match(p.checks, /^Saved anyway by Admin A after the warning: BP-0001 already has P-\d+ for R75/);
  const logs = await A.read({ parent: `societies/${SID}/log`, where: [['action', '==', 'Saved a possible duplicate']] });
  assert.ok(logs.docs.some((x) => String(x.data.details).startsWith(`${r.payNo} BP-0001 R75`)), 'in the admin log');
  // The same line from another download, its description cut at another place: the date and amounts still find it.
  assert.match(await errOf(A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0001', amount: 75, date: '2026-12-02', line: '02/12/2026 BP0001 MEMBER1 75.00 1 075.00', amounts: [75, 1075], allowDup: true })),
    new RegExp(`already recorded \\(${r.payNo}\\)`));
  // A line recorded before the key existed (by its text) is still found.
  const old = '01/12/2026 BP0003 MEMBER3 DUPTEST 65.00';
  await A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0003', amount: 65, date: '2026-12-01', line: old });
  assert.match(await errOf(A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0003', amount: 65, date: '2026-12-01', line: old, amounts: [65, 1140] })), /already recorded/);
});

test('the same slip read on two members\' payments (same amount, date and minute) is flagged on the second', async () => {
  const a = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0002', amount: 75, paidOn: '2026-12-03', method: 'EFT', file: freshPdf() });
  const b = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0003', amount: 75, paidOn: '2026-12-03', method: 'EFT', file: freshPdf() });
  const facts = { amounts: [75], dates: ['2026-12-03'], times: ['10:06'], ref: 'BP0002' };
  assert.deepStrictEqual((await A.call('adminSaveProofFacts', { sid: SID, no: a.payNo, facts })).same, []);
  const r = await A.call('adminSaveProofFacts', { sid: SID, no: b.payNo, facts });
  assert.deepStrictEqual(r.same.map((x) => [x.no, x.bp]), [[a.payNo, 'BP-0002']]);
  const p = await doc(`payments/${b.payNo}`);
  assert.match(p.checks, new RegExp(`Same slip as ${a.payNo} \\(BP-0002, R75, waiting for a check\\)`));
  assert.ok(p.doubles.some((d) => d.no === a.payNo && d.slip));
  // Saving the facts again does not add the note twice; another minute is not the same slip.
  await A.call('adminSaveProofFacts', { sid: SID, no: b.payNo, facts });
  assert.strictEqual((await doc(`payments/${b.payNo}`)).checks.split('Same slip as').length, 2);
  assert.deepStrictEqual((await A.call('adminSaveProofFacts', { sid: SID, no: b.payNo, facts: { ...facts, times: ['10:07'] } })).same, []);
});

test('the money check records a line found by the member\'s name; the confirming admin is told no BP number was on it', async () => {
  // Amounts no earlier test used, so the possible-duplicate check stays out of it.
  const r = await A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0002', amount: 300, date: '2026-12-03', line: 'Payment Received: M Duptest', amounts: [300, 1450] });
  const p = await doc(`payments/${r.payNo}`);
  assert.strictEqual(p.status, 'to-check');
  assert.match(p.checks, /from the bank statement \(the member's name, no BP number in the reference\)/);
  const b = await A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0003', amount: 225, date: '2026-12-03', line: 'Payment Received: Bp-0003 M Duptest', amounts: [225, 1675] });
  assert.match((await doc(`payments/${b.payNo}`)).checks, /\(BP number in the reference\)/);
});

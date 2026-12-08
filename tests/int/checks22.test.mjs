// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.2 checks on the server: giving back credit after leaving (two admins), saved bank statements that must carry on,
// To do warnings (same ID number; since 2.11.2 no "not found in the bank"), and a member saving their ID number. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('checks22');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const A = client(), B = client(), M = client();
const ID = '8001015009087'; // invented, passes the ID check digit
const member = (bp, name, extra) => ({ bp, name, surname: 'Checktest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Checks Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', 'Thandi'),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', 'Sipho'),
    [`societies/${SID}/members/BP-0003`]: member('BP-0003', 'Lerato', { status: 'left', credit: 150 }),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`societies/${SID}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', amount: 75, items: ['REG'], status: 'confirmed', paidOn: '2026-11-03', method: 'EFT', decidedBy: 'Admin A' },
    [`societies/${SID}/payments/P-0002`]: { no: 'P-0002', bp: 'BP-0002', amount: 75, items: ['REG'], status: 'confirmed', paidOn: '2026-11-04', method: 'EFT', decidedBy: 'Admin B', seenOnStatement: { from: '2026-11-01', to: '2026-11-30' } },
    [`societies/${SID}/payments/P-0003`]: { no: 'P-0003', bp: 'BP-0002', amount: 75, items: ['REG'], status: 'confirmed', paidOn: '2026-11-05', method: 'Cash to an admin', decidedBy: 'Admin B' },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(B, E.b);
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '1234' })).token);
});

test('credit is given back after leaving by two different admins, and goes in the ledger', async () => {
  assert.match(await errOf(A.call('adminRefundPrepare', { sid: SID, bp: 'BP-0001', account: 'T Checktest, Capitec, 1234567890' })), /member who left/);
  await A.call('adminRefundPrepare', { sid: SID, bp: 'BP-0003', account: 'L Checktest, Capitec, 1234567890' });
  assert.match(await errOf(A.call('adminRefundPaid', { sid: SID, bp: 'BP-0003', bankRef: 'REF123' })), /different full admin/);
  await B.call('adminRefundPaid', { sid: SID, bp: 'BP-0003', bankRef: 'REF123' });
  const m = await readDoc(`societies/${SID}/members/BP-0003`);
  assert.strictEqual(m.credit, 0);
  assert.strictEqual(m.refund.bankRef, 'REF123');
  assert.strictEqual(m.creditLog.at(-1).amount, -150);
  assert.match(await errOf(B.call('adminRefundPaid', { sid: SID, bp: 'BP-0003', bankRef: 'REF123' })), /no refund waiting/);
});

test('a statement that does not carry on is flagged; confirmed payments are not listed as not found in the bank (2.11.2)', async () => {
  const r1 = await A.call('adminSaveStatement', { sid: SID, from: '2026-10-01', to: '2026-10-31', opening: 1000, closing: 1500 });
  assert.deepStrictEqual(r1.warnings, []);
  const r2 = await A.call('adminSaveStatement', { sid: SID, from: '2026-11-01', to: '2026-11-30', opening: 1400, closing: 1700 });
  assert.match(r2.warnings.join(' '), /does not match the closing balance/);
  const r3 = await A.call('adminSaveStatement', { sid: SID, from: '2027-01-01', to: '2027-01-31', opening: 1700, closing: 1700 });
  assert.match(r3.warnings.join(' '), /No statement saved for 2026-12-01 to 2026-12-31/);
  const al = await A.call('adminAlerts', { sid: SID });
  // P-0001 is confirmed and missing on the saved statement: it is taken as received, so To do no longer lists it.
  assert.strictEqual(al.notSeen, undefined, 'no "Not found in the bank" list');
  assert.strictEqual(al.notSeenBy, undefined);
  assert.ok(Array.isArray(al.same) && Array.isArray(al.onward) && al.certs, 'the other checks are still sent');
});

test('a member saves their ID number; the same ID on another member shows on Home until marked not the same', async () => {
  assert.match(await errOf(M.call('memberSetId', { sid: SID, idNumber: '1234567890123' })), /not a valid 13-digit ID/);
  const r = await M.call('memberSetId', { sid: SID, idNumber: ID });
  assert.strictEqual(r.last4, '9087');
  const m = await readDoc(`societies/${SID}/members/BP-0001`);
  assert.ok(m.idHash && !JSON.stringify(m).includes(ID), 'only a scrambled copy is kept');
  const same = await A.call('adminMember', { sid: SID, bp: 'BP-0002', op: 'idnumber', data: { idNumber: ID } });
  assert.deepStrictEqual(same.same, ['BP-0001']);
  let al = await A.call('adminAlerts', { sid: SID });
  assert.deepStrictEqual(al.same.map((x) => [x.a, x.b, x.why]), [['BP-0001', 'BP-0002', 'same ID number']]);
  await A.call('adminNotSamePerson', { sid: SID, a: 'BP-0002', b: 'BP-0001' });
  al = await A.call('adminAlerts', { sid: SID });
  assert.deepStrictEqual(al.same, []);
});

test('only the owner sets how long death certificates are kept', async () => {
  assert.match(await errOf(B.call('adminSetCertMonths', { sid: SID, months: 12 })), /owner/);
  assert.match(await errOf(A.call('adminSetCertMonths', { sid: SID, months: 3 })), /6 to 60/);
  await A.call('adminSetCertMonths', { sid: SID, months: 12 });
  assert.strictEqual((await readDoc(`societies/${SID}`)).certMonths, 12);
});

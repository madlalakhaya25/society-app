// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Super admin: view as a member (read only), fix records with a reason, re-open a rejected payment. The two-admin rule stays.
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf, freshPdf, bothReal } from './helpers.mjs';

const SID = newSid('super');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, c: `c-${tag}@test.local` };
const S = client(), A = client(), C = client(), V = client();
const member = (n) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Supertest', cell: `082123700${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] });
const VIEW_ONLY = /Viewing as a member is read only/;

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Super Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s], memberUrl: 'https://member.example.test' },
    [`societies/${SID}/admins/${E.s}`]: { email: E.s, name: 'Sipho Super', role: 'full', super: true },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'limited', super: true }, // a limited admin is never super
    [`societies/${SID}/members/BP-0001`]: member(1),
    [`societies/${SID}/members/BP-0002`]: member(2),
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'Made Up Person', openedAt: new Date('2026-11-30'), due: new Date(Date.now() + 5 * 864e5) },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(S, E.s); await signIn(A, E.a); await signIn(C, E.c);
});

const doc = (p) => readDoc(`societies/${SID}/${p}`);
const logged = async (action) => (await A.read({ parent: `societies/${SID}/log`, where: [['action', '==', action]] })).docs.map((d) => d.data);

test('only the super admin is super: adminActivate says so, and other admins are refused', async () => {
  assert.strictEqual((await S.call('adminActivate', {})).societies.find((x) => x.sid === SID).super, true);
  assert.strictEqual((await A.call('adminActivate', {})).societies.find((x) => x.sid === SID).super, false);
  for (const who of [A, C]) assert.match(await errOf(who.call('adminViewAs', { sid: SID, bp: 'BP-0001' })), /super admin|full admins/);
  assert.match(await errOf(A.call('adminFixPaidDate', { sid: SID, no: 'P-0001', paidOn: '2026-12-01', reason: 'try' })), /Only a super admin/);
});

test('view as member: the member page as they see it, read only, logged, and it stops when the admin is no longer super', async () => {
  const r = await S.call('adminViewAs', { sid: SID, bp: 'BP-0001' });
  assert.deepStrictEqual([r.bp, r.minutes, r.url], ['BP-0001', 30, 'https://member.example.test']);
  assert.ok((await logged('Viewed as a member (read only)')).some((l) => l.details === 'BP-0001' && l.admin === 'Sipho Super'));
  V.asMember(r.token);
  assert.strictEqual((await V.read({ path: `societies/${SID}/members/BP-0001` })).data.name, 'Member1');
  assert.ok(Array.isArray((await V.read({ parent: `societies/${SID}/payments`, where: [['bp', '==', 'BP-0001']] })).docs));
  assert.match(await errOf(V.read({ path: `societies/${SID}/members/BP-0002` })), /insufficient permissions/, 'only that member, as they would see it');
  for (const [fn, data] of [['submitPayment', { amount: 75, paidOn: '2026-12-02' }], ['acceptPopia', { agree: true }], ['memberSaveFamily', { family: [] }],
    ['memberChangeCode', { current: '1234', code: '5927' }], ['memberSetId', { idNumber: '' }], ['submitRequest', {}], ['adminDecidePayment', { no: 'P-0001', decision: 'confirmed' }]]) {
    assert.match(await errOf(V.call(fn, { sid: SID, ...data })), VIEW_ONLY, fn);
  }
  await seed({ [`societies/${SID}/admins/${E.s}`]: { super: false } }, true);
  assert.match(await errOf(V.read({ path: `societies/${SID}/members/BP-0001` })), /insufficient permissions/);
  await seed({ [`societies/${SID}/admins/${E.s}`]: { super: true } }, true);
});

test('fix the paid date: needs a reason (2.34.0: made at once by the super admin); the payment changes, the ledger gets a correction entry (never an edit)', async () => {
  const r = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0001', amount: 75, paidOn: '2026-12-01' });
  await S.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' });
  assert.match(await errOf(S.call('adminFixPaidDate', { sid: SID, no: r.payNo, paidOn: '2026-11-30', reason: '' })), /Say why/);
  assert.match(await errOf(S.call('adminFixPaidDate', { sid: SID, no: r.payNo, paidOn: '2026-12-01', reason: 'Same day' })), /already has the paid date 2026-12-01/);
  // 2.34.0: made at once by the super admin, with the reason (2.31.0 had it wait for a second full admin).
  const done = await S.call('adminFixPaidDate', { sid: SID, no: r.payNo, paidOn: '2026-11-30', reason: 'Bank statement shows 30 Nov' });
  assert.deepStrictEqual([done.ok, done.was, done.paidOn], [true, '2026-12-01', '2026-11-30']);
  const p = await doc(`payments/${r.payNo}`), l = await doc(`ledger/pay-${r.payNo}`);
  assert.deepStrictEqual([p.paidOn, p.status, p.fixes[0].was, p.fixes[0].reason], ['2026-11-30', 'confirmed', '2026-12-01', 'Bank statement shows 30 Nov']);
  assert.deepStrictEqual([l.day, l.dayWas, l.amount], ['2026-12-01', undefined, 75], 'the entry itself is never changed');
  const fix = (await listDocs(`societies/${SID}/ledger`)).filter((e) => e.kind === 'correction');
  assert.deepStrictEqual(fix.map((e) => [e.fixes, e.amount, e.was, e.now, e.by]), [[`pay-${r.payNo}`, 0, '2026-12-01', '2026-11-30', 'Sipho Super']]);
  const L = await A.call('adminLedger', { sid: SID });
  assert.deepStrictEqual(L.entries.filter((e) => e.id === `pay-${r.payNo}`).map((e) => [e.day, e.dayWas]), [['2026-11-30', '2026-12-01']], 'shown on the corrected day');
  assert.strictEqual(L.check.ok, true, JSON.stringify(L.check));
  assert.ok((await logged('Corrected the paid date of a payment')).some((x) => x.details.includes(`${r.payNo} BP-0001: 2026-12-01 to 2026-11-30`)));
});

test('add or replace a proof on a payment in any state; the old proof is kept', async () => {
  const r = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0002', amount: 75, paidOn: '2026-12-02', method: 'EFT', file: freshPdf() });
  await S.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' });
  const before = (await doc(`payments/${r.payNo}`)).file;
  assert.match(await errOf(A.call('adminPaymentProof', { sid: SID, no: r.payNo, file: freshPdf() })), /only be added while the payment is waiting/, 'full admins still cannot');
  // 2.34.0: linked at once by the super admin, with the reason.
  const added = await S.call('adminFixProof', { sid: SID, no: r.payNo, file: freshPdf(), reason: 'The right slip from the member' });
  assert.ok(added.ok && added.file);
  const p = await doc(`payments/${r.payNo}`);
  assert.notStrictEqual(p.file, before);
  assert.deepStrictEqual([p.oldProofs[0].file, p.oldProofs[0].reason, p.status], [before, 'The right slip from the member', 'confirmed']);
});

test('move a bank statement line to the right payment', async () => {
  const one = await A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0001', amount: 75, date: '2026-12-03', line: '03/12/2026 BP0001 MEMBER1 SUPERTEST 75.00', amounts: [75, 2075], allowDup: true });
  const two = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0002', amount: 75, paidOn: '2026-12-03', allowDup: true });
  await seed({ [`societies/${SID}/statementLines/L0123456789abcdef`]: { key: 'L0123456789abcdef', d: '2026-12-03', amount: 75, payNos: [one.payNo], bp: 'BP-0001' } });
  assert.match(await errOf(S.call('adminMoveBankLine', { sid: SID, from: one.payNo, to: two.payNo })), /Say why/);
  // Still a second admin (2.34.0): the super admin who asked can never approve it.
  const asked = await S.call('adminMoveBankLine', { sid: SID, from: one.payNo, to: two.payNo, reason: 'BP-0002 paid with her mother\'s reference' });
  assert.ok(asked.waiting);
  assert.match(await errOf(S.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  assert.deepStrictEqual((await doc('statementLines/L0123456789abcdef')).payNos, [one.payNo], 'nothing moved yet');
  const r = (await A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })).result;
  assert.strictEqual(r.moved, 2);
  const saved = await doc('statementLines/L0123456789abcdef'); // statement lines are never readable from a browser
  assert.deepStrictEqual([saved.payNos, saved.bp, saved.moved[0].from, saved.moved[0].by], [[two.payNo], 'BP-0002', one.payNo, 'Sipho Super, approved by Admin A']);
  assert.match(await errOf(S.call('adminMoveBankLine', { sid: SID, from: one.payNo, to: two.payNo, reason: 'again' })), /No bank statement line is linked/);
  for (const no of [one.payNo, two.payNo]) await S.call('adminDecidePayment', { sid: SID, no, decision: 'rejected' });
});

test('re-open a rejected payment: it waits for a check again, and the admin who re-opened it cannot confirm it', async () => {
  const r = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0002', amount: 75, paidOn: '2026-12-04', allowDup: true });
  await S.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'rejected' });
  assert.match(await errOf(A.call('adminReopenPayment', { sid: SID, no: r.payNo, reason: 'found it' })), /Only a super admin/);
  await S.call('adminReopenPayment', { sid: SID, no: r.payNo, reason: 'The money is on the bank statement' });
  const p = await doc(`payments/${r.payNo}`);
  assert.deepStrictEqual([p.status, p.reopened.by, p.reopened.wasDecidedBy], ['to-check', 'Sipho Super', 'Sipho Super']);
  assert.match(p.checks, /Re-opened by Sipho Super/);
  assert.match(await errOf(S.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' })), /You re-opened this payment/);
  assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' })), /You recorded this cash yourself/, 'the one who recorded it still cannot');
  await seed({ [`societies/${SID}/admins/x-${tag}@test.local`]: { email: `x-${tag}@test.local`, name: 'Admin X', role: 'full' } });
  const X = client(); X.asAdmin(await adminToken(`x-${tag}@test.local`)); await X.call('adminAcceptPopia', { sid: SID, agree: true });
  // BP-0002 had another R75 confirmed minutes ago: decided on the Doubles page first (2.6.0).
  assert.match(await errOf(X.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' })), /may be the same money as/);
  await bothReal(X, SID, r.payNo, '04/12/2026 BP0002 MEMBER2 75.00');
  await X.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' });
  assert.strictEqual((await doc(`payments/${r.payNo}`)).status, 'confirmed');
  assert.match(await errOf(S.call('adminReopenPayment', { sid: SID, no: r.payNo, reason: 'again' })), /is confirmed\. Use "Undo"/);
});

test('the two-admin rule stays for the super admin: nobody confirms a payment they recorded', async () => {
  const r = await S.call('adminRecordCash', { sid: SID, bp: 'BP-0001', amount: 75, paidOn: '2026-12-05', allowDup: true });
  assert.match(await errOf(S.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' })), /You recorded this cash yourself/);
  await A.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'rejected' });
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// End-to-end admin journeys against the Firebase emulators (made-up data only).
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { initializeApp } = require('firebase/app');
const { getAuth, connectAuthEmulator, signInWithCredential, signInWithCustomToken, GoogleAuthProvider, signOut } = require('firebase/auth');
const { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc } = require('firebase/firestore');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = require('firebase/functions');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');

const PROJECT = 'demo-society', SID = 'demo-admin', PEPPER = 'emulator-test-pepper';
const hash = (bp, code) => crypto.createHmac('sha256', PEPPER).update(`${SID}|${bp}|${code}`).digest('hex');
const PDF = Buffer.from('%PDF-1.4 test').toString('base64');

/** One signed-in browser per person, so admins and members can act side by side. */
function person(name) {
  const app = initializeApp({ projectId: PROJECT, apiKey: 'demo-key', storageBucket: `${PROJECT}.appspot.com` }, name);
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const fns = getFunctions(app, 'africa-south1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  const call = (fn, data) => httpsCallable(fns, fn)({ sid: SID, ...data }).then((r) => r.data);
  const google = async (email) => {
    await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true })));
    const r = await call('adminActivate', {});
    await auth.currentUser.getIdToken(true); // pick up the admin role
    return r;
  };
  return { auth, db, call, google };
}
const errOf = (p) => p.then(() => { throw new Error('expected an error'); }, (e) => e.message);
const A = person('khaya'), B = person('zoliswa'), C = person('limited'), M = person('member');
let env;

test.before(async () => {
  env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host: '127.0.0.1', port: 8080, rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') } });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, `societies/${SID}`), { name: 'Admin Test Society', regFee: 65, levy: 65, maxMembers: 3, popiaVersion: '2026-11', supportOpen: true, owners: ['a@test.local'] });
    await setDoc(doc(d, `societies/${SID}/admins/a@test.local`), { email: 'a@test.local', name: 'Admin A', role: 'full' });
    await setDoc(doc(d, `societies/${SID}/admins/b@test.local`), { email: 'b@test.local', name: 'Admin B', role: 'full' });
    await setDoc(doc(d, `societies/${SID}/admins/c@test.local`), { email: 'c@test.local', name: 'Admin C', role: 'limited' });
    await setDoc(doc(d, `societies/${SID}/members/BP-0001`), { bp: 'BP-0001', name: 'Thandi', surname: 'Testone', cell: '0821234567', status: 'active', joinedAt: new Date('2026-10-01'),
      regFee: { status: 'unpaid' }, popia: { version: '2026-11' }, calls: {}, family: [{ id: 'p1', name: 'Sipho Testone', role: 'next-of-kin', relationship: 'Son' }] });
    await setDoc(doc(d, `societies/${SID}/private/codes/members/BP-0001`), { hash: hash('BP-0001', '1234') });
    await setDoc(doc(d, `societies/${SID}/private/counters`), { nextBp: 0 }); // deliberately behind: BP-0001 already exists
  });
});
test.after(async () => { for (const p of [A, B, C, M]) await signOut(p.auth).catch(() => {}); if (env) await env.cleanup(); });

test('admins sign in with Google; privacy acceptance comes first; roster rebuilds', async () => {
  const r = await A.google('a@test.local');
  assert.deepStrictEqual(r.societies.map((s) => [s.sid, s.role, s.popiaOk, s.owner]), [[SID, 'full', false, true]]);
  assert.match(await errOf(A.call('adminRebuildRoster', {})), /POPIA/);
  for (const p of [A]) await p.call('adminAcceptPopia', {});
  await B.google('b@test.local'); await B.call('adminAcceptPopia', {});
  await C.google('c@test.local'); await C.call('adminAcceptPopia', {});
  assert.strictEqual((await A.call('adminRebuildRoster', {})).members, 1);
  const roster = await getDoc(doc(A.db, `societies/${SID}/stats/roster`));
  assert.strictEqual(roster.data().list[0].bp, 'BP-0001');
  assert.strictEqual(roster.data().list[0].fa, false);
});

test('payment: limited admin cannot confirm; full admin confirms; member becomes fully active', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), `societies/${SID}/members/BP-0001`), { family: [{ id: 'p1', name: 'Sipho Testone', role: 'next-of-kin', relationship: 'Son', cell: '0839998888' }] }, { merge: true }));
  assert.ok((await M.call('memberSignIn', { bp: 'BP-0001', cell: '083 999 8888', code: '1234' })).token, 'next of kin cellphone also signs in, as in the old app');
  const { token } = await M.call('memberSignIn', { bp: 'BP-0001', cell: '0821234567', code: '1234' });
  await signInWithCustomToken(M.auth, token);
  const { payNo } = await M.call('submitPayment', { items: ['REG'], amount: 65, paidOn: '2026-11-19', method: 'EFT', file: { type: 'application/pdf', data: PDF } });
  await assert.rejects(getDoc(doc(C.db, `societies/${SID}/payments/${payNo}`)), 'limited admins cannot read payments');
  assert.match(await errOf(C.call('adminDecidePayment', { no: payNo, decision: 'confirmed' })), /Only full admins/);
  const r = await A.call('adminDecidePayment', { no: payNo, decision: 'confirmed' });
  assert.ok(r.thanks.wa.startsWith('https://wa.me/27821234567'));
  assert.match(await errOf(B.call('adminDecidePayment', { no: payNo, decision: 'confirmed' })), /already dealt with/);
  const roster = (await getDoc(doc(B.db, `societies/${SID}/stats/roster`))).data().list;
  assert.deepStrictEqual([roster[0].fee, roster[0].fa], ['paid', true]);
});

test('family: whoever keys in a change cannot approve it', async () => {
  const { approvalId } = await A.call('adminFamily', { bp: 'BP-0001', op: 'add', person: { name: 'Ayanda', surname: 'Testone', relationship: 'Daughter' } });
  assert.match(await errOf(A.call('adminDecideApproval', { id: approvalId, approve: true })), /different admin/);
  await C.call('adminDecideApproval', { id: approvalId, approve: true });
  const m = (await getDoc(doc(A.db, `societies/${SID}/members/BP-0001`))).data();
  assert.deepStrictEqual(m.family.map((p) => p.name), ['Sipho Testone', 'Ayanda Testone']);
  const req = await M.call('memberRequestAddPerson', { name: 'Lwazi', surname: 'Testone', relationship: 'Grandchild' });
  await A.call('adminDecideApproval', { id: req.id, approve: false });
});

test('support request: approve opens a contribution; a different admin pays; 48-hour rule puts non-payers on hold', async () => {
  const { requestNo } = await M.call('submitRequest', { personId: 'p1', dateOfDeath: '2026-11-18', claimant: 'Thandi Testone', consent: true, file: { type: 'application/pdf', data: PDF } });
  assert.match(await errOf(C.call('adminUpdateRequest', { no: requestNo, status: 'approved', phoned: true, idNumber: '8001015009087' })), /Only full admins/);
  assert.match(await errOf(A.call('adminUpdateRequest', { no: requestNo, status: 'approved', idNumber: '8001015009087' })), /Phone the member/);
  assert.match(await errOf(A.call('adminUpdateRequest', { no: requestNo, status: 'approved', phoned: true, idNumber: '8001015009088' })), /13-digit ID/);
  const { callId } = await A.call('adminUpdateRequest', { no: requestNo, status: 'approved', phoned: true, idNumber: '8001015009087' });
  assert.match(callId, /^L-\d{4}$/);
  assert.match(await errOf(A.call('adminUpdateRequest', { no: requestNo, status: 'paid', bankRef: 'X1' })), /different admin/);
  assert.match(await errOf(B.call('adminUpdateRequest', { no: requestNo, status: 'paid' })), /bank payment reference/);
  await B.call('adminUpdateRequest', { no: requestNo, status: 'paid', bankRef: 'CAPITEC-123', paidTo: 'Thandi Testone' });

  await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), `societies/${SID}/calls/${callId}`), { due: new Date(Date.now() - 36e5) }, { merge: true }));
  assert.strictEqual((await A.call('adminRunHoldCheck', {})).onHold, 1);
  assert.ok((await getDoc(doc(A.db, `societies/${SID}/members/BP-0001`))).data().onHold);
  const { payNo } = await M.call('submitPayment', { items: [callId], amount: 65, paidOn: '2026-11-20', method: 'EFT', file: { type: 'application/pdf', data: PDF } });
  await B.call('adminDecidePayment', { no: payNo, decision: 'confirmed' });
  assert.ok(!(await getDoc(doc(A.db, `societies/${SID}/members/BP-0001`))).data().onHold, 'paying lifts the hold');
});

test('cash: the admin who recorded it cannot confirm it', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), `societies/${SID}/calls/L-9000`), { id: 'L-9000', open: true, person: 'Test Person', amount: 65, openedAt: new Date(), due: new Date(Date.now() + 48 * 36e5) }));
  const { payNo } = await A.call('adminRecordCash', { bp: 'BP-0001', items: ['L-9000'], amount: 65, paidOn: '2026-11-20' });
  assert.match(await errOf(A.call('adminDecidePayment', { no: payNo, decision: 'confirmed' })), /different admin/);
  await B.call('adminDecidePayment', { no: payNo, decision: 'confirmed' });
});

test('new members get a working code; the cap sends extras to the waiting list', async () => {
  const one = await A.call('adminAddMember', { name: 'Nomsa', surname: 'Testtwo', cell: '0830000001' });
  assert.strictEqual(one.bp, 'BP-0002', 'never reuses an existing BP number');
  assert.strictEqual(one.status, 'active');
  assert.match(one.invite, /^https:\/\/wa\.me\/27830000001/);
  const signIn = await M.call('memberSignIn', { bp: one.bp, cell: '0830000001', code: one.code });
  assert.ok(signIn.token);
  await A.call('adminAddMember', { name: 'Peter', surname: 'Testthree', cell: '0830000002' });
  const four = await A.call('adminAddMember', { name: 'Zanele', surname: 'Testfour', cell: '0830000003' });
  assert.strictEqual(four.status, 'waiting', 'cap of 3 reached');
  assert.match(await errOf(A.call('adminAddMember', { name: 'Nomsa', surname: 'Testtwo', cell: '0830000001' })), /already exists/);
});

test('only the owner manages admins; a removed admin loses access at once', async () => {
  assert.match(await errOf(B.call('adminSetAdmin', { email: 'c@test.local', role: null })), /owner/);
  await A.call('adminSetAdmin', { email: 'c@test.local', role: null });
  assert.match(await errOf(C.call('adminDecideApproval', { id: 'x', approve: true })), /not an admin/);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// End-to-end test of the member side against the Firebase emulators (made-up data only).
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { initializeApp } = require('firebase/app');
const { getAuth, connectAuthEmulator, signInWithCustomToken, signOut } = require('firebase/auth');
const { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, collection, getDocs, query, where } = require('firebase/firestore');
const { getFunctions, connectFunctionsEmulator, httpsCallable } = require('firebase/functions');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const fs = require('fs');
const path = require('path');

const PROJECT = 'demo-society', SID = 'demo-society-1', PEPPER = 'emulator-test-pepper';
const hash = (bp, code) => crypto.createHmac('sha256', PEPPER).update(`${SID}|${bp}|${code}`).digest('hex');
const app = initializeApp({ projectId: PROJECT, apiKey: 'demo-key', storageBucket: `${PROJECT}.appspot.com` });
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8080);
const fns = getFunctions(app, 'africa-south1'); connectFunctionsEmulator(fns, '127.0.0.1', 5001);
const call = (name, data) => httpsCallable(fns, name)(data).then((r) => r.data);
const errOf = (p) => p.then(() => { throw new Error('expected an error'); }, (e) => e.message);
const PDF = Buffer.from('%PDF-1.4 test').toString('base64');

let env;
test.before(async () => {
  env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, `societies/${SID}`), { name: 'Demo Society', regFee: 65, levy: 65, popiaVersion: '2026-11', supportOpen: true });
    await setDoc(doc(d, `societies/${SID}/members/BP-0001`), {
      bp: 'BP-0001', name: 'Thandi', surname: 'Mokoena', cell: '0821234567', status: 'active', regFee: { status: 'unpaid' },
      family: [{ id: 'p1', name: 'Sipho Mokoena', role: 'Dependent', relationship: 'Child', addedAt: '2026-10-29T10:00:00Z' }],
    });
    await setDoc(doc(d, `societies/${SID}/members/BP-0002`), { bp: 'BP-0002', name: 'Lindi', surname: 'Nkosi', cell: '0831112222', status: 'active', regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [] });
    await setDoc(doc(d, `societies/${SID}/private/codes/members/BP-0001`), { hash: hash('BP-0001', '1234') });
    await setDoc(doc(d, `societies/${SID}/private/codes/members/BP-0002`), { hash: hash('BP-0002', '5678') });
    await setDoc(doc(d, `societies/${SID}/calls/L-0001`), { open: true, person: 'J. Dlamini', amount: 65 });
  });
});
test.after(async () => { await signOut(auth).catch(() => {}); if (env) await env.cleanup(); });

test('wrong details are refused with one message, and 5 wrong codes block only that member', async () => {
  const bad = { sid: SID, bp: 'BP-0002', cell: '0831112222', code: '0000' };
  for (let i = 0; i < 5; i++) assert.match(await errOf(call('memberSignIn', bad)), /could not match/);
  assert.match(await errOf(call('memberSignIn', { ...bad, code: '5678' })), /Too many wrong tries/);
  assert.match(await errOf(call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0829999999', code: '1234' })), /could not match/);
});

test('member signs in, reads only their own data, accepts privacy, pays, reports a death', async () => {
  const { token } = await call('memberSignIn', { sid: SID, bp: 'bp 1', cell: '082 123 4567', code: '1234' });
  await signInWithCustomToken(auth, token);
  const me = await getDoc(doc(db, `societies/${SID}/members/BP-0001`));
  assert.strictEqual(me.data().name, 'Thandi');
  await assert.rejects(getDoc(doc(db, `societies/${SID}/members/BP-0002`)));

  assert.match(await errOf(call('submitPayment', { items: ['REG'], amount: 65, paidOn: '2026-11-19', method: 'EFT', file: { type: 'application/pdf', data: PDF } })), /privacy notice/);
  await call('acceptPopia', {});

  const pay = await call('submitPayment', { rid: 'r1', items: ['REG', 'L-0001'], amount: 120, paidOn: '2026-11-19', method: 'EFT', file: { type: 'application/pdf', data: PDF } });
  assert.match(pay.payNo, /^P-\d{4}$/);
  const again = await call('submitPayment', { rid: 'r1', items: ['REG'], amount: 65, paidOn: '2026-11-19', method: 'EFT', file: { type: 'application/pdf', data: PDF } });
  assert.strictEqual(again.payNo, pay.payNo, 'a retried send must not save twice');
  const mine = await getDocs(query(collection(db, `societies/${SID}/payments`), where('bp', '==', 'BP-0001')));
  assert.strictEqual(mine.size, 1);
  assert.match(mine.docs[0].data().checks, /does not match the R130 due/);
  assert.match(await errOf(call('submitPayment', { items: ['REG'], amount: 65, paidOn: '2026-11-19', method: 'EFT', file: { type: 'application/pdf', data: PDF } })), /tick what you paid/);

  assert.match(await errOf(call('submitRequest', { personId: 'p1', dateOfDeath: '2026-11-18', claimant: 'Thandi Mokoena', consent: true, file: { type: 'application/pdf', data: PDF } })), /registration fee/);
});

test('a paid-up member can report a death once; status check needs the right cellphone', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `societies/${SID}/members/BP-0001`), { regFee: { status: 'paid' } }, { merge: true });
  });
  const req = await call('submitRequest', { personId: 'p1', dateOfDeath: '2026-11-18', claimant: 'Thandi Mokoena', consent: true, file: { type: 'application/pdf', data: PDF } });
  assert.match(req.requestNo, /^C-\d{4}$/);
  assert.match(await errOf(call('submitRequest', { personId: 'p1', dateOfDeath: '2026-11-18', claimant: 'Thandi Mokoena', consent: true, file: { type: 'application/pdf', data: PDF } })), /already received/);
  await signOut(auth);
  const st = await call('requestStatus', { sid: SID, no: req.requestNo, cell: '0821234567' });
  assert.match(st.status, /Received/);
  assert.match(await errOf(call('requestStatus', { sid: SID, no: req.requestNo, cell: '0800000000' })), /could not match/);
});

test('find my BP number by cellphone and surname (one typing mistake allowed)', async () => {
  const r = await call('findMyNumber', { sid: SID, cell: '0821234567', surname: 'Mokoen' });
  assert.deepStrictEqual(r.found, [{ bp: 'BP-0001', name: 'Thandi Mokoena' }]);
  assert.match(await errOf(call('findMyNumber', { sid: SID, cell: '0821234567', surname: 'Smith' })), /could not find/);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Security rules tests (run against the Firestore emulator).
'use strict';
const test = require('node:test');
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc } = require('firebase/firestore');

const S = 'busizwe-phuthuma', OTHER = 'other-society';
let env;

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-society',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const sid of [S, OTHER]) {
      await setDoc(doc(db, `societies/${sid}`), { name: sid });
      await setDoc(doc(db, `societies/${sid}/members/BP-0001`), { bp: 'BP-0001', name: 'A' });
      await setDoc(doc(db, `societies/${sid}/members/BP-0002`), { bp: 'BP-0002', name: 'B' });
      await setDoc(doc(db, `societies/${sid}/payments/P-0001`), { bp: 'BP-0001', amount: 65 });
      await setDoc(doc(db, `societies/${sid}/payments/P-0002`), { bp: 'BP-0002', amount: 65 });
      await setDoc(doc(db, `societies/${sid}/requests/C-0001`), { bp: 'BP-0002' });
      await setDoc(doc(db, `societies/${sid}/private/codes/members/BP-0001`), { hash: 'x' });
      await setDoc(doc(db, `societies/${sid}/log/1`), { action: 'x' });
      await setDoc(doc(db, `societies/${sid}/errors/1`), { msg: 'x' });
    }
  });
});
test.after(async () => { if (env) await env.cleanup(); });

const member = (sid, bp) => env.authenticatedContext(`m:${sid}:${bp}`, { role: 'member', sid, bp }).firestore();
const admin = (role, sid = S) => env.authenticatedContext('u-' + role, { admin: { [sid]: role } }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

test('strangers can read nothing', async () => {
  await assertFails(getDoc(doc(anon(), `societies/${S}`)));
  await assertFails(getDoc(doc(anon(), `societies/${S}/members/BP-0001`)));
});

test('a member reads only their own record, payments and requests', async () => {
  const db = member(S, 'BP-0001');
  await assertSucceeds(getDoc(doc(db, `societies/${S}/members/BP-0001`)));
  await assertFails(getDoc(doc(db, `societies/${S}/members/BP-0002`)));
  await assertSucceeds(getDoc(doc(db, `societies/${S}/payments/P-0001`)));
  await assertFails(getDoc(doc(db, `societies/${S}/payments/P-0002`)));
  await assertFails(getDoc(doc(db, `societies/${S}/requests/C-0001`)));
  await assertFails(getDoc(doc(db, `societies/${S}/log/1`)));
});

test('a member of one society cannot see another society', async () => {
  const db = member(S, 'BP-0001');
  await assertFails(getDoc(doc(db, `societies/${OTHER}`)));
  await assertFails(getDoc(doc(db, `societies/${OTHER}/members/BP-0001`)));
});

test('members cannot write anything directly', async () => {
  const db = member(S, 'BP-0001');
  await assertFails(setDoc(doc(db, `societies/${S}/members/BP-0001`), { name: 'Changed' }));
  await assertFails(setDoc(doc(db, `societies/${S}/payments/P-9999`), { bp: 'BP-0001' }));
});

test('full admins see money; limited admins do not', async () => {
  await assertSucceeds(getDoc(doc(admin('full'), `societies/${S}/payments/P-0002`)));
  await assertFails(getDoc(doc(admin('limited'), `societies/${S}/payments/P-0002`)));
  await assertSucceeds(getDoc(doc(admin('limited'), `societies/${S}/members/BP-0002`)));
  await assertFails(getDoc(doc(admin('limited'), `societies/${S}/errors/1`)));
});

test('an admin of one society cannot see another', async () => {
  await assertFails(getDoc(doc(admin('full', OTHER), `societies/${S}/members/BP-0001`)));
});

test('secret codes are never readable, even by full admins', async () => {
  await assertFails(getDoc(doc(admin('full'), `societies/${S}/private/codes/members/BP-0001`)));
  await assertFails(getDoc(doc(member(S, 'BP-0001'), `societies/${S}/private/codes/members/BP-0001`)));
});

test('admins cannot write directly either (all changes go through functions)', async () => {
  await assertFails(setDoc(doc(admin('full'), `societies/${S}/members/BP-0001`), { name: 'x' }));
  await assertFails(setDoc(doc(admin('full'), `societies/${S}/log/2`), { action: 'x' }));
});

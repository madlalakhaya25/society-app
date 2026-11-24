// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Refused requests are kept for the admins' Problems page, without anything the person typed.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, codeHash, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('errlog');
const A = client(), M = client();
const EMAIL = `a-${SID.slice(-6)}@test.local`;

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Error Log Test', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11', owners: [EMAIL] },
    [`societies/${SID}/admins/${EMAIL}`]: { email: EMAIL, name: 'Admin A', role: 'full' },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'One', surname: 'Errlog', cell: '0821230000', status: 'active', regFee: { status: 'paid' }, popia: { version: '2026-11' } },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
  });
});

test('a wrong sign-in is logged with the BP number but never the code or phone number', async () => {
  const msg = await errOf(M.call('memberSignIn', { sid: SID, bp: '1', cell: '0821230000', code: '9999' }));
  assert.match(msg, /could not match/i);
  A.asAdmin(await adminToken(EMAIL));
  const { docs } = await A.call('read', { parent: `societies/${SID}/errors`, orderBy: ['at', 'desc'], limit: 20 });
  const row = docs.map((d) => d.data).find((d) => d.fn === 'memberSignIn');
  assert.ok(row, 'the refusal is on the Problems page');
  assert.strictEqual(row.code, 'permission-denied');
  assert.strictEqual(row.kind, 'refused');
  assert.strictEqual(row.who, 'not signed in');
  assert.strictEqual(row.what, '1');
  const text = JSON.stringify(row);
  assert.ok(!text.includes('9999') && !text.includes('0821230000'), 'no code or phone number is kept');
});

test('a page that was shown "Something went wrong" is kept for the Problems page, without anything typed', async () => {
  await M.call('clientIssue', { sid: SID, action: 'read', status: 502, code: '', what: 'members/BP-0001', screen: 'todo', version: '1.14.1', cell: '0821230000', code2: '9999' });
  A.asAdmin(await adminToken(EMAIL));
  const { docs } = await A.call('read', { parent: `societies/${SID}/errors`, orderBy: ['at', 'desc'], limit: 20 });
  const row = docs.map((d) => d.data).find((d) => d.kind === 'browser');
  assert.ok(row, 'the report is on the Problems page');
  assert.strictEqual(row.fn, 'browser:read');
  assert.match(row.message, /502 reply on read members\/BP-0001, screen todo, version 1\.14\.1/);
  const text = JSON.stringify(row);
  assert.ok(!text.includes('9999') && !text.includes('0821230000'), 'only the named fields are kept');
});

test('a fault in the page itself is kept with its type and place, still without anything typed', async () => {
  await M.call('clientIssue', { sid: SID, action: 'page', status: 0, code: '', what: '', screen: 'home', version: '1.14.2',
    detail: "TypeError: Cannot read properties of undefined (reading 'x') [impactCard app.js:446:78] <script>alert(1)</script>" });
  A.asAdmin(await adminToken(EMAIL));
  const { docs } = await A.call('read', { parent: `societies/${SID}/errors`, orderBy: ['at', 'desc'], limit: 20 });
  const row = docs.map((d) => d.data).find((d) => d.fn === 'browser:page');
  assert.ok(row, 'the report is on the Problems page');
  assert.match(row.message, /screen home, version 1\.14\.2\. TypeError: Cannot read properties of undefined \(reading 'x'\) \[impactCard app\.js:446:78\]/);
  assert.ok(!/[<>]/.test(row.message), 'odd characters are stripped');
});

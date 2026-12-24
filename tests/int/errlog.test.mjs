// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Refused requests are kept for the admins' Problems page, without anything the person typed.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, codeHash, newSid, adminToken, errOf, listDocs } from './helpers.mjs';
import { VERSION } from '../../supabase/functions/api/lib/version.js';

const SID = newSid('errlog');
const A = client(), M = client();
const EMAIL = `a-${SID.slice(-6)}@test.local`;

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Error Log Test', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11', owners: [EMAIL] },
    [`societies/${SID}/admins/${EMAIL}`]: { email: EMAIL, name: 'Admin A', role: 'full', super: true, popia: { version: '2026-11' } },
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

// 2.64.0: a forced fault, a refusal and a slow call are each kept with their level, the version and a request id, and nothing personal.
test('a fault, a refusal and a slow call are kept with level, version and request id, and no personal details', async () => {
  A.asAdmin(await adminToken(EMAIL));
  // A fault: a read the database refuses (an operator it does not know), as a real database error.
  const fault = await A.call('read', { parent: `societies/${SID}/members`, where: [['cell', '~~', '0821230000']] }, {}, { s: 'find', p: 'pagefind', v: VERSION }).then(() => null, (e) => e);
  assert.ok(fault && fault.code === 'internal' && /^[a-z2-9]{8}$/.test(fault.rid), 'a fault, with a request id in the reply');
  // A refusal: a wrong secret code.
  const refusal = await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '9999' }, {}, { s: 'signin', p: 'pagesign', v: VERSION }).then(() => null, (e) => e);
  assert.ok(refusal && /^[a-z2-9]{8}$/.test(refusal.rid));
  // A slow call: on the local test stack a call may lower the limit for itself (x-test-slow-ms); the live server ignores it.
  await A.call('adminProblems', { sid: SID }, { 'x-test-slow-ms': '1' }, { s: 'problems', p: 'pageprob', v: VERSION });
  const rows = await listDocs(`societies/${SID}/errors`);
  const f = rows.find((r) => r.rid === fault.rid), r = rows.find((x) => x.rid === refusal.rid), slow = rows.find((x) => x.level === 'slow' && x.op === 'adminProblems');
  assert.ok(f && r && slow, `all three are kept: fault ${!!f}, refusal ${!!r}, slow ${!!slow}; looked for ${fault.rid} and ${refusal.rid} in ${JSON.stringify(rows.map((x) => [x.fn, x.level || x.kind, x.rid || '', x.ms]))}`);
  assert.strictEqual(f.level, 'fault'); assert.strictEqual(f.cause, 'database'); assert.strictEqual(f.pg, 'P0001'); assert.strictEqual(f.screen, 'find'); assert.strictEqual(f.pid, 'pagefind');
  assert.strictEqual(f.caller, 'admin'); assert.strictEqual(f.who, 'admin Admin');
  assert.strictEqual(r.level, 'refusal'); assert.strictEqual(r.caller, 'none'); assert.strictEqual(r.what, 'BP-0001');
  assert.strictEqual(slow.screen, 'problems');
  for (const x of [f, r, slow]) { assert.strictEqual(x.version, VERSION); assert.match(x.rid, /^[a-z2-9]{8}$/); assert.ok(Number.isFinite(x.ms) && x.ms >= 0); }
  const text = JSON.stringify([f, r, slow]);
  for (const bad of ['0821230000', '9999', EMAIL, 'Errlog']) assert.ok(!text.includes(bad), `no ${bad}`);
  // The admins' page has them: the fault under its call, the slow call, the refusal counted (hidden until asked).
  const page = await A.call('adminProblems', { sid: SID });
  assert.ok(page.faults.some((g) => g.op === 'read' && g.requests.some((q) => q.rid === fault.rid)));
  assert.ok(page.slow.some((g) => g.op === 'adminProblems'));
  assert.ok(page.counts.refusal.d1 >= 1 && page.counts.fault.d1 >= 1);
  assert.strictEqual(page.version, VERSION);
});

test('only a super admin or the owner sees Errors and slow calls', async () => {
  const OTHER = `b-${SID.slice(-6)}@test.local`;
  await seed({ [`societies/${SID}/admins/${OTHER}`]: { email: OTHER, name: 'Admin B', role: 'full', popia: { version: '2026-11' } } });
  const B = client();
  B.asAdmin(await adminToken(OTHER));
  assert.match(await errOf(B.call('adminProblems', { sid: SID })), /Only a super admin/);
});

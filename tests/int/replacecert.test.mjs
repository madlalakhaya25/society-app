// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Replace the death certificate on an open support request (2.17.2, adminReplaceCert). The family sent a wrong or unclear
// certificate and an admin received the right one. Only the documents count: the names typed from the NEW certificate are
// checked against the family list by the same rule. Names that match end the name hold; names that do not keep it. The old file
// is kept in the request's history, the robot's read of it is not shown as if it were about the new one, and the admin who
// replaced it cannot give the final approval. Full admins only, never the robot, only on an open request. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, freshPdf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { saIdOk, NAME_HOLD_TEXT } from '../../supabase/functions/api/lib/rules.js';

const SID = newSid('replacecert');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, s: `s-${tag}@test.local`, l: `l-${tag}@test.local` };
const A = client(), B = client(), S = client(), L = client(), R = client(), M = client();
const CELL = '0821237002';
const person = (id, name) => ({ id, name, role: 'dependant', relationship: 'Sister', addedAt: new Date('2026-01-10') });
const doc = (p) => readDoc(`societies/${SID}/${p}`);
const DOD = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
const idNo = (n) => { const p = `80020150${String(n).padStart(4, '0')}`; for (let d = 0; d < 10; d++) if (saIdOk(p + d)) return p + d; throw new Error('no id'); };
let ids = 0;
const report = async (personId, file = freshPdf()) => (await M.call('submitRequest', { personId, dateOfDeath: DOD, claimant: 'Made Up Claimant', claimantCell: CELL, consent: true, file })).requestNo;
const read = (no, surname, names) => R.call('adminRobotSuggest', { sid: SID, kind: 'request', no, fields: { surname, names }, confidence: 'high' });
const replace = (who, no, certSurname, certNames, x = {}) => who.call('adminReplaceCert', { sid: SID, no, file: freshPdf(), certSurname, certNames, reason: 'Family sent the right certificate on WhatsApp', ...x });
const approveData = (no, certSurname, certNames) => { const n = ++ids; return { sid: SID, no, status: 'approved', phoned: true, idNumber: idNo(n), certSurname, certNames, certNo: `R${8000000 + n}`, reason: 'Checked with the family (test)' }; };
const logged = async (action) => (await B.read({ parent: `societies/${SID}/log`, where: [['action', '==', action]] })).docs.map((d) => d.data);
const mine = async (no) => (await M.call('memberRequests', {})).requests.find((q) => q.no === no);

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Replace Certificate Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.s] },
    [`societies/${SID}/admins/${E.s}`]: { email: E.s, name: 'Sipho Super', role: 'full', super: true },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Upmember', cell: CELL, status: 'active', joinedAt: new Date('2026-01-01'),
      regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {},
      family: [person('f1', 'Florence Simelane'), person('f2', 'Nomvula Testtwo'), person('f3', 'Ayanda Testthree'), person('f4', 'Lerato Testfour'), person('f5', 'Zodwa Testfive')] },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '4822') },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(B, E.b); await signIn(S, E.s); await signIn(L, E.l);
  R.asRobot(LOCAL_TEST_KEY);
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: CELL, code: '4822' })).token);
});

test('names that match on the new certificate end the hold; the old file is kept; the admin who replaced it cannot approve', async () => {
  const no = await report('f1');
  assert.strictEqual((await read(no, 'SIMELANE', 'ZILOILE FLORRA')).held, true);
  const before = await doc(`requests/${no}`);
  assert.deepStrictEqual([before.nameHold.by, before.phoneOpen, before.robotRead.names], ['System (name check)', true, 'ZILOILE FLORRA']);
  // Admin B asks to reject it for the names; then the family sends the right certificate and Admin A puts it on the request.
  await B.call('adminNameHold', { sid: SID, no, action: 'reject', certSurname: 'SIMELANE', certNames: 'ZILOILE FLORRA' });
  const r = await replace(A, no, 'SIMELANE', 'FLORENCE ZILOILE');
  assert.deepStrictEqual([r.ok, r.fits, r.held, r.same], [true, true, false, []]);
  assert.match(r.text, /The names match the family list, so the name hold is cleared\. A different full admin gives the final approval\.$/);
  const x = await doc(`requests/${no}`);
  assert.deepStrictEqual([x.status, x.nameHold, x.robotRead, x.nameCheck, x.phoneOpen, x.phoneFamily.ended.by], ['pending', null, null, null, false, 'Admin A']);
  assert.notStrictEqual(x.file, before.file);
  assert.match(x.file, new RegExp(`^societies/${SID}/requests/${no}/${no} BP-0001 cert-\\d+\\.pdf$`));
  assert.deepStrictEqual([x.nameCleared.by, x.nameCleared.via, x.nameCleared.was.by, x.nameCleared.certNames], ['Admin A', 'new certificate', 'System (name check)', 'FLORENCE ZILOILE']);
  // The history: the old file with who, when and why, and what was about it (the robot's read, the hold and the "ask to reject").
  assert.strictEqual(x.certFiles.length, 1);
  const h = x.certFiles[0];
  assert.deepStrictEqual([h.file, h.certHash, h.by, h.byEmail, h.reason, h.newFile, h.result], [before.file, before.certHash, 'Admin A', E.a, 'Family sent the right certificate on WhatsApp', x.file, 'match']);
  assert.deepStrictEqual([h.old.robotRead.names, h.old.nameHold.rejectAsk.by], ['ZILOILE FLORRA', 'Admin B']);
  assert.ok(h.at);
  // Both files can still be opened.
  for (const path of [before.file, x.file]) assert.match((await B.call('adminFileLink', { sid: SID, path })).url, /^https?:\/\//);
  assert.ok((await logged('Replaced the death certificate: names match')).some((d) => d.admin === 'Admin A' && d.details.startsWith(`${no} BP-0001: Family sent the right certificate on WhatsApp.`)));
  // The member sees the usual text again; "Phone the family" closed.
  assert.deepStrictEqual([(await mine(no)).status, (await mine(no)).why], ['pending', undefined]);
  assert.strictEqual((await client().call('requestStatus', { sid: SID, no, cell: CELL })).status, 'Received. Our admins are checking it and will phone you.');
  assert.ok(!(await L.read({ parent: `societies/${SID}/requests`, where: [['phoneOpen', '==', true]] })).docs.some((d) => d.data.no === no));
  // The robot reads the new file in its next queue; its read does not put the hold back (the admins decide now).
  assert.ok((await R.call('adminRobotQueue', { sid: SID })).requests.some((q) => q.no === no));
  assert.strictEqual((await read(no, 'SIMELANE', 'NOMSA')).held, false);
  // Two admins: A replaced it, so A cannot give the final approval; B can (and the names typed then must still match).
  assert.match(await errOf(A.call('adminUpdateRequest', approveData(no, 'SIMELANE', 'FLORENCE'))), /^You replaced the death certificate on this request\. A different full admin must give the final approval\./);
  assert.strictEqual((await doc(`requests/${no}`)).status, 'pending');
  const ok = await B.call('adminUpdateRequest', approveData(no, 'SIMELANE', 'FLORENCE ZILOILE'));
  assert.match(ok.callId, /^L-\d{4}$/);
  assert.strictEqual((await doc(`requests/${no}`)).status, 'approved');
  // Approved: never replaced again.
  assert.match(await errOf(replace(B, no, 'SIMELANE', 'FLORENCE')), new RegExp(`^${no} is approved\\. A certificate can be replaced only while the request is open`));
});

test('names that do not match on the new certificate keep the hold, with the new names; on a request with no hold they put one', async () => {
  const no = await report('f2');
  assert.strictEqual((await read(no, 'TESTTWO', 'BONGIWE')).held, true);
  const r = await replace(A, no, 'TESTTWO', 'ZANELE', { reason: 'Clearer copy from the family' });
  assert.deepStrictEqual([r.fits, r.held], [false, true]);
  assert.match(r.text, /The request is on a name hold: it cannot be approved\. Phone the family\.$/);
  const x = await doc(`requests/${no}`);
  assert.deepStrictEqual([x.status, x.nameHold.by, x.nameHold.certNames, x.nameHold.via, x.nameHold.reason, x.phoneOpen, x.certFiles.length, x.certFiles[0].result],
    ['pending', 'Admin A', 'ZANELE', 'new certificate', 'Clearer copy from the family', true, 1, 'mismatch']);
  assert.deepStrictEqual([(await mine(no)).why, (await client().call('requestStatus', { sid: SID, no, cell: CELL })).status], ['name-hold', NAME_HOLD_TEXT]);
  assert.match(await errOf(B.call('adminUpdateRequest', approveData(no, 'TESTTWO', 'NOMVULA'))), /^The names are on hold/);
  assert.ok((await logged('Replaced the death certificate: name hold')).some((d) => d.admin === 'Admin A' && d.details.startsWith(no)));
  // A request with no hold: a new certificate whose names do not match puts it on one.
  const no2 = await report('f3');
  assert.strictEqual((await replace(B, no2, 'NKOSI', 'AYANDA')).held, true);
  const y = await doc(`requests/${no2}`);
  assert.deepStrictEqual([y.nameHold.by, y.nameHold.diff, y.phoneOpen], ['Admin B', 'surname', true]);
  // Replaced again with the right one (a third admin's turn to approve): the history keeps both.
  assert.strictEqual((await replace(A, no2, 'TESTTHREE', 'AYANDA')).fits, true);
  const z = await doc(`requests/${no2}`);
  assert.deepStrictEqual([z.nameHold, z.certFiles.length, z.certFiles.map((c) => c.by)], [null, 2, ['Admin B', 'Admin A']]);
  for (const who of [A, B]) assert.match(await errOf(who.call('adminUpdateRequest', approveData(no2, 'TESTTHREE', 'AYANDA'))), /You replaced the death certificate/);
  assert.strictEqual((await S.call('adminUpdateRequest', approveData(no2, 'TESTTHREE', 'AYANDA'))).waiting, true, '2.50.0: approved, and waits in line behind the one above');
});

test('the same file on another request is flagged, never silently; the same file as now is refused', async () => {
  const shared = freshPdf();
  const other = await report('f4', shared);
  const no = await report('f5');
  const r = await B.call('adminReplaceCert', { sid: SID, no, file: shared, certSurname: 'TESTFIVE', certNames: 'ZODWA', reason: 'Family sent the right certificate on WhatsApp' });
  assert.deepStrictEqual([r.fits, r.same], [true, [`Same certificate file as ${other} (BP-0001, Lerato Testfour)`]]);
  assert.ok((await doc(`requests/${no}`)).checks.includes(`Same certificate file as ${other} (BP-0001, Lerato Testfour)`));
  assert.match(await errOf(A.call('adminReplaceCert', { sid: SID, no, file: shared, certSurname: 'TESTFIVE', certNames: 'ZODWA', reason: 'Again' })), /same file as the certificate already on/);
});

test('only full admins, never the robot; a file, the names and a reason are needed; never on a closed request', async () => {
  const no = (await M.call('memberRequests', {})).requests.find((q) => q.status === 'pending').no;
  assert.strictEqual((await R.call('adminReplaceCert', { sid: SID, no, file: freshPdf(), certSurname: 'X', certNames: 'Y', reason: 'Robot try' }).catch((e) => e)).code, 'permission-denied');
  assert.match(await errOf(replace(L, no, 'TESTFIVE', 'ZODWA')), /Only full admins/);
  assert.match(await errOf(replace(A, no, 'TESTFIVE', 'ZODWA', { reason: '' })), /^Say why the certificate is replaced/);
  assert.match(await errOf(replace(A, no, 'TESTFIVE', 'ZODWA', { file: null })), /^Please add a photo or PDF\./);
  assert.match(await errOf(replace(A, no, 'TESTFIVE', 'ZODWA', { file: { type: 'text/plain', data: 'aGVsbG8=' } })), /^Please use a photo or a PDF file\./);
  assert.match(await errOf(replace(A, no, '', 'ZODWA')), /^Type the surname and the first names exactly as printed on the new death certificate\./);
  assert.match(await errOf(replace(A, 'C-9999', 'TESTFIVE', 'ZODWA')), /^Request not found\./);
  // An approved request is closed: its certificate stays as it is.
  const closed = (await M.call('memberRequests', {})).requests.find((q) => q.status === 'approved').no;
  assert.match(await errOf(replace(A, closed, 'TESTFIVE', 'ZODWA')), /is approved\. A certificate can be replaced only while the request is open/);
});

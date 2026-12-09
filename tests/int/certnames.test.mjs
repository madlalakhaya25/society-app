// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The name check on death certificates (2.17.0). The robot's sure read of names that do not match makes the system reject a
// request that still waits for its first check; a read it is not sure of is only a flag; a match and an approved request are
// left alone. An admin can never approve past a name that does not match, can reject for the name, and a full admin (never the
// robot) can re-open a request the check rejected, for a different full admin to approve. The member is told why and can
// report the same person again. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, freshPdf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { saIdOk, NAME_MISMATCH_TEXT } from '../../supabase/functions/api/lib/rules.js';

const SID = newSid('certnames');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, b: `b-${tag}@test.local`, y: `y-${tag}@test.local`, l: `l-${tag}@test.local` };
const S = client(), B = client(), Y = client(), L = client(), R = client(), M = client();
const CELL = '0821237001';
const person = (id, name) => ({ id, name, role: 'dependant', relationship: 'Sister', addedAt: new Date('2026-01-10') });
const doc = (p) => readDoc(`societies/${SID}/${p}`);
const DOD = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10); // three days ago: no "reported late" warning
/** A valid made-up South African ID number (the last digit is the check digit). */
const idNo = (n) => { const p = `80010150${String(n).padStart(4, '0')}`; for (let d = 0; d < 10; d++) if (saIdOk(p + d)) return p + d; throw new Error('no id'); };
let ids = 0;
const report = async (personId) => (await M.call('submitRequest', { personId, dateOfDeath: DOD, claimant: 'Made Up Claimant', claimantCell: CELL, consent: true, file: freshPdf() })).requestNo;
const read = (no, surname, names, confidence) => R.call('adminRobotSuggest', { sid: SID, kind: 'request', no, fields: { surname, names }, confidence });
/** Approve with these names: a first approval with warnings is approved again by the other admin. */
async function approve(first, second, no, certSurname, certNames) {
  const n = ++ids;
  const r = await first.call('adminUpdateRequest', { sid: SID, no, status: 'approved', phoned: true, idNumber: idNo(n), certSurname, certNames, certNo: `B${7000000 + n}`, reason: 'Checked with the family (test)' });
  return r.second ? second.call('adminUpdateRequest', { sid: SID, no, status: 'approved' }) : r;
}

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Name Check Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.s] },
    [`societies/${SID}/admins/${E.s}`]: { email: E.s, name: 'Sipho Super', role: 'full', super: true },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.y}`]: { email: E.y, name: 'Admin Y', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Upmember', cell: CELL, status: 'active', joinedAt: new Date('2026-01-01'),
      regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {},
      family: [person('f1', 'Florence Simelane'), person('f2', 'Thandi Grace Mokoena'), person('f3', 'Lindiwe Zanele Dube'), person('f4', 'Nomvula Testfour')] },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '4821') },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(S, E.s); await signIn(B, E.b); await signIn(Y, E.y); await signIn(L, E.l);
  R.asRobot(LOCAL_TEST_KEY);
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: CELL, code: '4821' })).token);
});

let first; // Florence Simelane's first request, rejected by the name check
test('a sure read of names that do not match: the system rejects it, and the member is told why', async () => {
  first = await report('f1');
  const r = await read(first, 'SIMELANE', 'ZILOILE FLORRA', 'high');
  assert.deepStrictEqual([r.nameCheck, r.rejected], ['mismatch', true]);
  const x = await doc(`requests/${first}`);
  assert.deepStrictEqual([x.status, x.rejectedFor, x.rejectedBy, x.certSurnameRead, x.certNamesRead], ['rejected', 'name-mismatch', 'System (name check)', 'SIMELANE', 'ZILOILE FLORRA']);
  assert.strictEqual(x.nameCheck.text, 'Name does not match. List: Florence Simelane. Certificate: SIMELANE, ZILOILE FLORRA. The surname matches; no first name matches.');
  assert.strictEqual((await doc('members/BP-0001')).family.find((p) => p.id === 'f1').requestNo, undefined, 'the member may report Florence again');
  const logs = await B.read({ parent: `societies/${SID}/log`, where: [['action', '==', 'Support request rejected']] });
  assert.ok(logs.docs.some((d) => d.data.admin === 'System (name check)' && d.data.details.startsWith('Rejected by the name check: list Florence Simelane, certificate SIMELANE, ZILOILE FLORRA')));
  // The member's two ways to see it: Your requests, and "Check a request with its number".
  const mine = (await M.call('memberRequests', {})).requests.find((q) => q.no === first);
  assert.deepStrictEqual([mine.status, mine.why], ['rejected', 'name']);
  const st = await client().call('requestStatus', { sid: SID, no: first, cell: CELL });
  assert.strictEqual(st.status, NAME_MISMATCH_TEXT);
  assert.strictEqual(NAME_MISMATCH_TEXT.replace('{no}', first), `Your request ${first} was not accepted. The name on the death certificate does not match the name on your family list. The members agreed that names must match, to prevent fraud. If you uploaded the wrong file, please report the death again with the correct certificate.`);
  // It comes back only through Re-open, never by changing its status or approving it.
  for (const status of ['pending', 'approved', 'disputed']) assert.match(await errOf(B.call('adminUpdateRequest', { sid: SID, no: first, status, phoned: true })), /name check rejected this request/);
  // The robot is done with it: it is no longer open.
  assert.match(await errOf(read(first, 'SIMELANE', 'FLORENCE', 'high')), /no longer open/);
});

let again;
test('the member can report the same person again; the old request stays on record', async () => {
  again = await report('f1');
  assert.notStrictEqual(again, first);
  assert.strictEqual((await doc(`requests/${first}`)).status, 'rejected');
  const nos = (await M.call('memberRequests', {})).requests.map((q) => q.no);
  assert.ok(nos.includes(first) && nos.includes(again));
  // Now Florence has a new request, the old one cannot be re-opened.
  assert.match(await errOf(B.call('adminNameRejection', { sid: SID, no: first, action: 'reopen', reason: 'Misread (test)' })), new RegExp(`already reported Florence Simelane again \\(${again}\\)`));
  // "The robot read it right" takes it off To do, and is kept.
  await B.call('adminNameRejection', { sid: SID, no: first, action: 'agree' });
  assert.strictEqual((await doc(`requests/${first}`)).nameRejectChecked.by, 'Admin B');
});

test('a read the robot is not sure of is only a flag for the admins', async () => {
  const r = await read(again, 'SIMELANE', 'ZILOILE FLORRA', 'medium');
  assert.deepStrictEqual([r.nameCheck, r.rejected], ['mismatch', false]);
  const x = await doc(`requests/${again}`);
  assert.deepStrictEqual([x.status, x.nameCheck.flag, x.rejectedFor], ['pending', 'Name may not match — check the certificate', undefined]);
});

test('names that match are noted, and an approved request is never touched', async () => {
  const no = await report('f2');
  const r = await read(no, 'MOKOENA', 'GRACE NOMSA', 'high');
  assert.deepStrictEqual([r.nameCheck, r.rejected], ['match', false]);
  const x = await doc(`requests/${no}`);
  assert.deepStrictEqual([x.status, x.nameCheck.text], ['pending', 'Names match']);
  const ok = await approve(B, Y, no, 'MOKOENA', 'GRACE NOMSA');
  assert.match(ok.callId, /^L-\d{4}$/);
  assert.match(await errOf(read(no, 'NKOSI', 'SOMEONE ELSE', 'high')), /no longer open/);
  const ap = await doc(`requests/${no}`);
  assert.deepStrictEqual([ap.status, ap.certSurname, ap.certNames, ap.nameMatched], ['approved', 'MOKOENA', 'GRACE NOMSA', true]);
});

test('an admin cannot approve names that do not match, with no override; "Rejected: name does not match" lets the member report again', async () => {
  const no = await report('f3');
  const base = { sid: SID, no, status: 'approved', phoned: true, idNumber: idNo(90), certNo: 'B7999001', sameChecked: true, reason: 'Same person, the member says (test)' };
  assert.match(await errOf(B.call('adminUpdateRequest', { ...base, certSurname: 'DUBE', certNames: 'NOMSA' })),
    /^Name does not match\. List: Lindiwe Zanele Dube\. Certificate: DUBE, NOMSA\. The surname matches; no first name matches\. This request cannot be approved/);
  assert.match(await errOf(B.call('adminUpdateRequest', { ...base, certName: 'Lindiwe Zanele Khumalo' })), /The surname does not match\./, 'one typed line: the last word is the surname');
  assert.strictEqual((await doc(`requests/${no}`)).firstApproval, undefined, 'nothing was saved');
  // Rejecting for the name needs names that really do not match.
  assert.match(await errOf(B.call('adminUpdateRequest', { sid: SID, no, status: 'rejected-name', certSurname: 'DUBE', certNames: 'ZANELE' })), /names match the family list/);
  assert.match(await errOf(L.call('adminUpdateRequest', { sid: SID, no, status: 'rejected-name', certSurname: 'DUBE', certNames: 'NOMSA' })), /Only full admins/);
  const r = await B.call('adminUpdateRequest', { sid: SID, no, status: 'rejected-name', certSurname: 'DUBE', certNames: 'NOMSA' });
  assert.strictEqual(r.rejected, true);
  const x = await doc(`requests/${no}`);
  assert.deepStrictEqual([x.status, x.rejectedFor, x.rejectedBy], ['rejected', 'name-mismatch', 'Admin B']);
  assert.strictEqual((await doc('members/BP-0001')).family.find((p) => p.id === 'f3').requestNo, undefined);
  assert.strictEqual((await M.call('memberRequests', {})).requests.find((q) => q.no === no).why, 'name');
});

test('a full admin re-opens a request the robot misread; a different full admin approves it with names that match', async () => {
  const no = await report('f4');
  assert.strictEqual((await read(no, 'TESTFOUR', 'NOMVUSA', 'high')).rejected, false, 'one letter different is a typing slip');
  assert.strictEqual((await read(no, 'TESTFOUR', 'BONGIWE', 'high')).rejected, true);
  // Never the robot, never a limited admin; a reason is needed.
  assert.strictEqual((await R.call('adminNameRejection', { sid: SID, no, action: 'reopen', reason: 'robot try' }).catch((e) => e)).code, 'permission-denied');
  assert.match(await errOf(L.call('adminNameRejection', { sid: SID, no, action: 'reopen', reason: 'Misread' })), /Only full admins/);
  assert.match(await errOf(Y.call('adminNameRejection', { sid: SID, no, action: 'reopen' })), /Say why/);
  await Y.call('adminNameRejection', { sid: SID, no, action: 'reopen', reason: 'The robot misread the first name: it is Nomvula' });
  const x = await doc(`requests/${no}`);
  assert.deepStrictEqual([x.status, x.rejectedFor, x.nameReopened.by, x.nameRejected.by], ['pending', null, 'Admin Y', 'System (name check)']);
  assert.strictEqual((await doc('members/BP-0001')).family.find((p) => p.id === 'f4').requestNo, no, 'the person is linked to it again');
  const logs = await B.read({ parent: `societies/${SID}/log`, where: [['action', '==', 'Support request re-opened']] });
  assert.ok(logs.docs.some((d) => d.data.admin === 'Admin Y' && d.data.details.includes(no)));
  // A re-opened request is not rejected by the system again: the admins decide it.
  assert.strictEqual((await read(no, 'TESTFOUR', 'BONGIWE', 'high')).rejected, false);
  assert.strictEqual((await doc(`requests/${no}`)).status, 'pending');
  // The admin who re-opened it never approves it; a different one does, and the names must still match.
  assert.match(await errOf(approve(Y, B, no, 'TESTFOUR', 'NOMVULA')), /You re-opened this request/);
  assert.match(await errOf(approve(B, S, no, 'TESTFOUR', 'BONGIWE')), /Name does not match/);
  const ok = await approve(B, S, no, 'TESTFOUR', 'NOMVULA');
  assert.match(ok.callId, /^L-\d{4}$/);
  assert.strictEqual((await doc(`requests/${no}`)).status, 'approved');
});

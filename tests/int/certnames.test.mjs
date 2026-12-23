// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The name check on death certificates (2.17.0, the owner's decision "held with two admins confirming"). Names that do not match
// the family list, read by the robot (at any confidence) or typed by an admin, put the request on a name hold: it stays pending,
// can never be approved as it is, and "Phone the family" opens in To do. Only two different full admins can turn a hold into a
// rejection (then the member may report the same person again); an admin who finds the certificate was misread clears the hold
// with names that match, and a different full admin gives the final approval. The robot decides nothing. A name that a support
// request is checked against changes only with two full admins. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, freshPdf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { saIdOk, NAME_MISMATCH_TEXT, NAME_HOLD_TEXT } from '../../supabase/functions/api/lib/rules.js';

const SID = newSid('certnames');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, b: `b-${tag}@test.local`, y: `y-${tag}@test.local`, l: `l-${tag}@test.local` };
const S = client(), B = client(), Y = client(), L = client(), R = client(), M = client();
const CELL = '0821237001';
const person = (id, name, x = {}) => ({ id, name, role: 'dependant', relationship: 'Sister', addedAt: new Date('2026-01-10'), ...x });
const doc = (p) => readDoc(`societies/${SID}/${p}`);
const family = async (id) => (await doc('members/BP-0001')).family.find((p) => p.id === id);
const DOD = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10); // three days ago: no "reported late" warning
/** A valid made-up South African ID number (the last digit is the check digit). */
const idNo = (n) => { const p = `80010150${String(n).padStart(4, '0')}`; for (let d = 0; d < 10; d++) if (saIdOk(p + d)) return p + d; throw new Error('no id'); };
let ids = 0;
const report = async (personId) => (await M.call('submitRequest', { personId, dateOfDeath: DOD, claimant: 'Made Up Claimant', claimantCell: CELL, consent: true, file: freshPdf() })).requestNo;
const read = (no, surname, names, confidence) => R.call('adminRobotSuggest', { sid: SID, kind: 'request', no, fields: { surname, names }, confidence });
const approveData = (no, certSurname, certNames) => { const n = ++ids; return { sid: SID, no, status: 'approved', phoned: true, idNumber: idNo(n), certSurname, certNames, certNo: `B${7000000 + n}`, reason: 'Checked with the family (test)' }; };
/** Approve with these names: a first approval with warnings is approved again by the other admin. */
async function approve(first, second, no, certSurname, certNames) {
  const r = await first.call('adminUpdateRequest', approveData(no, certSurname, certNames));
  return r.second ? second.call('adminUpdateRequest', { sid: SID, no, status: 'approved' }) : r;
}
const hold = (sid, no, action, certSurname, certNames) => ({ sid, no, action, ...(certSurname ? { certSurname, certNames } : {}) });
const logged = async (action) => (await B.read({ parent: `societies/${SID}/log`, where: [['action', '==', action]] })).docs.map((d) => d.data);
const mine = async (no) => (await M.call('memberRequests', {})).requests.find((q) => q.no === no);

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Name Check Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.s] },
    [`societies/${SID}/admins/${E.s}`]: { email: E.s, name: 'Sipho Super', role: 'full', super: true },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.y}`]: { email: E.y, name: 'Admin Y', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Upmember', cell: CELL, status: 'active', joinedAt: new Date('2026-01-01'),
      regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {},
      family: [person('f1', 'Florence Simelane'), person('f2', 'Thandi Grace Mokoena'), person('f3', 'Lindiwe Zanele Dube'), person('f4', 'Nomvula Testfour'),
        person('f5', 'Sibusiso Testfive'), person('f6', 'Ayanda Testsix'), person('f7', 'Busi Testseven', { deceasedAt: '2026-06-01' }), person('f8', 'Lerato Testeight'), person('f9', 'Zodwa Testnine')] },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '4821') },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(S, E.s); await signIn(B, E.b); await signIn(Y, E.y); await signIn(L, E.l);
  R.asRobot(LOCAL_TEST_KEY);
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: CELL, code: '4821' })).token);
});

let first; // Florence Simelane's first request: held by the robot's read, then rejected by two full admins
test('a sure read of names that do not match only holds the request: never rejected, never approved, and the family is phoned', async () => {
  first = await report('f1');
  const r = await read(first, 'SIMELANE', 'ZILOILE FLORRA', 'high');
  assert.deepStrictEqual([r.nameCheck, r.held], ['mismatch', true]);
  const x = await doc(`requests/${first}`);
  assert.deepStrictEqual([x.status, x.rejectedFor, x.nameHold.by, x.nameHold.diff, x.phoneOpen, x.phoneFamily.kind], ['pending', undefined, 'System (name check)', 'first', true, 'hold']);
  assert.strictEqual(x.nameHold.why, 'Name does not match. List: Florence Simelane. Certificate: SIMELANE, ZILOILE FLORRA. The surname matches; no first name matches.');
  assert.strictEqual((await family('f1')).requestNo, first, 'nothing changes for the person while it is held');
  assert.ok((await logged('Support request on a name hold')).some((d) => d.admin === 'System (name check)' && d.details.startsWith(`${first} BP-0001: Name does not match`)));
  // In To do, "Phone the family" (full admins since 2.55.6; the server still lets a limited admin read the request, without the number).
  assert.ok((await L.read({ parent: `societies/${SID}/requests`, where: [['phoneOpen', '==', true]] })).docs.some((d) => d.data.no === first));
  // The member: "We are checking the names", in Your requests and with "Check a request with its number".
  assert.deepStrictEqual([(await mine(first)).status, (await mine(first)).why], ['pending', 'name-hold']);
  assert.strictEqual((await client().call('requestStatus', { sid: SID, no: first, cell: CELL })).status, NAME_HOLD_TEXT);
  // No approval and no ordinary rejection while it is held; another read does not change the hold.
  assert.match(await errOf(B.call('adminUpdateRequest', approveData(first, 'SIMELANE', 'FLORENCE'))), /^The names are on hold: Name does not match/);
  assert.match(await errOf(B.call('adminUpdateRequest', { sid: SID, no: first, status: 'rejected' })), /The names are on hold/);
  await read(first, 'SIMELANE', 'FLORENCE', 'high');
  assert.strictEqual((await doc(`requests/${first}`)).nameHold.by, 'System (name check)', 'still held: only an admin clears it');
  // The robot and a limited admin cannot act on the hold.
  assert.strictEqual((await R.call('adminNameHold', hold(SID, first, 'reject', 'SIMELANE', 'ZILOILE')).catch((e) => e)).code, 'permission-denied');
  assert.match(await errOf(L.call('adminNameHold', hold(SID, first, 'reject', 'SIMELANE', 'ZILOILE'))), /Only full admins/);
  assert.match(await errOf(L.call('adminNameHold', hold(SID, first, 'misread', 'SIMELANE', 'FLORENCE'))), /Only full admins/);
});

test('rejecting for the names needs two different full admins; the member is told what differs and may report again', async () => {
  assert.match(await errOf(B.call('adminNameHold', hold(SID, first, 'confirm'))), /Nobody has asked to reject it yet/);
  assert.match(await errOf(B.call('adminNameHold', hold(SID, first, 'reject', 'SIMELANE', 'FLORENCE'))), /match the family list/, 'names that match are never a reason');
  assert.deepStrictEqual(await B.call('adminNameHold', hold(SID, first, 'reject', 'SIMELANE', 'ZILOILE FLORRA')), { ok: true, asked: true });
  assert.strictEqual((await doc(`requests/${first}`)).status, 'pending', 'one admin is not enough');
  assert.match(await errOf(B.call('adminNameHold', hold(SID, first, 'confirm'))), /You asked to reject it\. A different full admin must confirm/);
  assert.match(await errOf(Y.call('adminNameHold', hold(SID, first, 'reject', 'SIMELANE', 'ZILOILE'))), /Admin B already asked to reject it/);
  assert.deepStrictEqual(await Y.call('adminNameHold', hold(SID, first, 'confirm')), { ok: true, rejected: true });
  const x = await doc(`requests/${first}`);
  assert.deepStrictEqual([x.status, x.rejectedFor, x.rejectedBy, x.certSurnameRead, x.certNamesRead, x.nameDiff, x.nameHold, x.phoneFamily.kind, x.phoneOpen],
    ['rejected', 'name-mismatch', 'Admin B and Admin Y', 'SIMELANE', 'ZILOILE FLORRA', 'first', null, 'rejected', true]);
  assert.deepStrictEqual(x.rejectedByEmails, [E.b, E.y]);
  const f1 = await family('f1');
  assert.deepStrictEqual([f1.requestNo, f1.nameRejectedNo], [undefined, first], 'the member may report Florence again; the person remembers it');
  assert.ok((await logged('Name hold: asked to reject')).some((d) => d.admin === 'Admin B' && d.details.includes(first)));
  assert.ok((await logged('Support request rejected: names do not match')).some((d) => d.admin === 'Admin Y' && d.details.includes('asked by Admin B, confirmed by Admin Y')));
  // The member sees the list name, the certificate as read, and what differs (never the admins' notes).
  const v = await mine(first);
  assert.deepStrictEqual([v.status, v.why, v.listName, v.certName, v.diff], ['rejected', 'name', 'Florence Simelane', 'ZILOILE FLORRA SIMELANE', 'first']);
  assert.strictEqual((await client().call('requestStatus', { sid: SID, no: first, cell: CELL })).status, NAME_MISMATCH_TEXT);
  // It stays as it is: no status change, no robot read.
  for (const status of ['pending', 'approved', 'disputed']) assert.match(await errOf(B.call('adminUpdateRequest', { sid: SID, no: first, status, phoned: true })), /Two full admins agreed the names do not match/);
  assert.match(await errOf(read(first, 'SIMELANE', 'FLORENCE', 'high')), /no longer open/);
  // 2.19.1: a WhatsApp after the rejection is kept, and the item stays; only a known answer, and only the WhatsApp, after a rejection.
  assert.deepStrictEqual(await B.call('adminNameHold', { sid: SID, no: first, action: 'call', answer: 'whatsapp' }), { ok: true, answer: 'whatsapp', open: true });
  assert.match(await errOf(B.call('adminNameHold', { sid: SID, no: first, action: 'call', answer: 'new-cert' })), /is not on a name hold/);
  const sent = await doc(`requests/${first}`);
  assert.deepStrictEqual([sent.status, sent.phoneOpen, sent.phoneFamily.kind, sent.phoneFamily.calls.slice(-1)[0].by, sent.phoneFamily.calls.slice(-1)[0].answer], ['rejected', true, 'rejected', 'Admin B', 'whatsapp']);
  assert.ok((await logged('WhatsApp to the family')).some((d) => d.admin === 'Admin B' && d.details === `${first} BP-0001 (names did not match): Sent a WhatsApp message`));
  // "Phone the family" stays until a full admin ticks it done (2.55.6: a limited admin has no number to phone).
  assert.match(await errOf(L.call('adminNameHold', hold(SID, first, 'phoned'))), /Only full admins/);
  await Y.call('adminNameHold', hold(SID, first, 'phoned'));
  const done = await doc(`requests/${first}`);
  assert.deepStrictEqual([done.phoneOpen, done.phoneFamily.done.by], [false, 'Admin Y']);
  assert.match(await errOf(B.call('adminNameHold', hold(SID, first, 'phoned'))), /not waiting for a phone call/);
  // The member reports Florence again; the old request stays on record.
  const again = await report('f1');
  assert.notStrictEqual(again, first);
  assert.strictEqual((await doc(`requests/${first}`)).status, 'rejected');
  const nos = (await M.call('memberRequests', {})).requests.map((q) => q.no);
  assert.ok(nos.includes(first) && nos.includes(again));
});

test('a read the robot is not sure of holds too, and so does a name an admin types at approval', async () => {
  const no = await report('f3');
  assert.deepStrictEqual(await read(no, 'DUBE', 'NOMSA', 'low').then((r) => [r.nameCheck, r.held]), ['mismatch', true]);
  assert.strictEqual((await doc(`requests/${no}`)).nameHold.result, 'mismatch');
  // An admin's own typing holds it too: B clears the robot's hold, then types a surname that does not match at approval.
  assert.deepStrictEqual(await B.call('adminNameHold', hold(SID, no, 'misread', 'DUBE', 'LINDIWE')), { ok: true, cleared: true });
  const r = await B.call('adminUpdateRequest', approveData(no, 'KHUMALO', 'LINDIWE ZANELE'));
  assert.deepStrictEqual([r.held, r.ok], [true, true]);
  assert.match(r.text, /The surname does not match\. The request is now on a name hold: it cannot be approved\. Phone the family\.$/);
  const x = await doc(`requests/${no}`);
  assert.deepStrictEqual([x.status, x.nameHold.by, x.firstApproval, x.phoneOpen], ['pending', 'Admin B', undefined, true]);
  assert.ok((await logged('Support request on a name hold')).some((d) => d.admin === 'Admin B' && d.details.startsWith(no)));
  assert.match(await errOf(Y.call('adminUpdateRequest', approveData(no, 'DUBE', 'LINDIWE'))), /The names are on hold/);
});

test('"Robot misread": names that match clear the hold, and that admin cannot give the final approval', async () => {
  const no = await report('f4');
  assert.deepStrictEqual(await read(no, 'TESTFOUR', 'NOMVUSA', 'high').then((r) => [r.nameCheck, r.held]), ['match', false], 'one letter different in a first name is a typing slip');
  // The robot misreads Ayanda's certificate.
  const no2 = await report('f6');
  assert.strictEqual((await read(no2, 'TESTSIX', 'BONGIWE', 'high')).held, true);
  assert.match(await errOf(Y.call('adminNameHold', hold(SID, no2, 'misread', 'TESTSIX', 'BONGIWE'))), /These names do not match either\. .* The hold stays\./);
  assert.match(await errOf(Y.call('adminNameHold', hold(SID, no2, 'misread', 'TESTSIX', ''))), /Type the surname and the first names/);
  assert.deepStrictEqual(await Y.call('adminNameHold', hold(SID, no2, 'misread', 'TESTSIX', 'AYANDA')), { ok: true, cleared: true });
  const x = await doc(`requests/${no2}`);
  assert.deepStrictEqual([x.status, x.nameHold, x.nameCleared.by, x.nameCleared.was.certNames], ['pending', null, 'Admin Y', 'BONGIWE']);
  assert.ok((await logged('Name hold cleared: misread')).some((d) => d.admin === 'Admin Y' && d.details.startsWith(no2)));
  // A later read does not hold it again; the admins decide it now.
  assert.strictEqual((await read(no2, 'TESTSIX', 'BONGIWE', 'high')).held, false);
  assert.match(await errOf(approve(Y, B, no2, 'TESTSIX', 'AYANDA')), /You cleared the name hold on this request\. A different full admin must give the final approval\./);
  assert.strictEqual((await doc(`requests/${no2}`)).status, 'pending');
  // A different admin approves, and the names must still match.
  assert.deepStrictEqual(await B.call('adminUpdateRequest', approveData(no2, 'TESTSIX', 'BONGIWE')).then((q) => q.held), true, 'typing the misread names holds it again');
  assert.deepStrictEqual(await S.call('adminNameHold', hold(SID, no2, 'misread', 'TESTSIX', 'AYANDA')), { ok: true, cleared: true });
  const ok = await approve(B, Y, no2, 'TESTSIX', 'AYANDA');
  assert.match(ok.callId, /^L-\d{4}$/);
  assert.strictEqual((await doc(`requests/${no2}`)).status, 'approved');
});

test('names that are close (a short form, swapped order, one part of a double surname) are held, never rejected', async () => {
  const no = await report('f8');
  const r = await read(no, 'TESTEIGHT', 'LERA', 'high');
  assert.deepStrictEqual([r.nameCheck, r.held], ['soft', true]);
  const x = await doc(`requests/${no}`);
  assert.deepStrictEqual([x.status, x.nameCheck.flag, x.nameHold.result], ['pending', 'Names are close — check the certificate', 'soft']);
  assert.match(x.nameHold.why, /^Names are close, but do not match exactly \(a first name may be a short form of the other\)/);
  assert.match(await errOf(B.call('adminUpdateRequest', approveData(no, 'TESTEIGHT', 'LERATO'))), /The names are on hold/, 'held means held, whatever the reason');
  assert.deepStrictEqual(await B.call('adminNameHold', hold(SID, no, 'misread', 'TESTEIGHT', 'LERATO')), { ok: true, cleared: true });
  assert.strictEqual((await doc(`requests/${no}`)).nameHold, null);
});

test('names that match are noted, and an approved request is never touched', async () => {
  const no = await report('f2');
  const r = await read(no, 'MOKOENA', 'GRACE NOMSA', 'high');
  assert.deepStrictEqual([r.nameCheck, r.held], ['match', false]);
  const x = await doc(`requests/${no}`);
  assert.deepStrictEqual([x.status, x.nameCheck.text, x.nameHold], ['pending', 'Names match', undefined]);
  const ok = await approve(B, Y, no, 'MOKOENA', 'GRACE NOMSA');
  assert.deepStrictEqual([ok.callId, ok.waiting], [null, true], '2.50.0: the contribution opened above still has days to pay, so this one waits in line');
  assert.match(await errOf(read(no, 'NKOSI', 'SOMEONE ELSE', 'high')), /no longer open/);
  const ap = await doc(`requests/${no}`);
  assert.deepStrictEqual([ap.status, ap.certSurname, ap.certNames, ap.nameMatched, ap.nameHold], ['approved', 'MOKOENA', 'GRACE NOMSA', true, undefined]);
  assert.match(await errOf(B.call('adminNameHold', hold(SID, no, 'reject', 'NKOSI', 'SOMEONE'))), /is not on a name hold/);
});

test('fix spelling: a person who died or has a request changes name only with two full admins', async () => {
  const fix = (who, personId, name) => who.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'fix', personId, person: { name } });
  // Sibusiso has a request: the fix waits for a different full admin.
  const no = await report('f5');
  assert.strictEqual((await fix(L, 'f5', 'Sibusiso Testfive-Other').catch((e) => e)).code, 'permission-denied', 'never a limited admin');
  const r = await fix(B, 'f5', 'Sibusiso Testfive-Other');
  assert.deepStrictEqual([r.second, r.note], [true, `The person has a support request (${no}), so a different full admin must approve this name change (To do, Family changes).`]);
  assert.strictEqual((await family('f5')).name, 'Sibusiso Testfive', 'not changed yet');
  assert.ok((await logged('Asked to fix a protected name')).some((d) => d.admin === 'Admin B' && d.details.includes('Sibusiso Testfive -> Sibusiso Testfive-Other')));
  assert.match(await errOf(B.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true })), /You keyed this in yourself/);
  assert.match(await errOf(L.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true })), /Only a full admin can approve this name change/);
  await Y.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true });
  const f5 = await family('f5');
  assert.deepStrictEqual([f5.name, f5.previousName, f5.fixedBy], ['Sibusiso Testfive-Other', 'Sibusiso Testfive', 'Admin B and Admin Y']);
  // A person who has passed away, and one whose request was not accepted for the names, the same.
  assert.match((await fix(B, 'f7', 'Busisiwe Testseven')).note, /^The person has passed away/);
  assert.match((await fix(Y, 'f1', 'Florence Zinhle Simelane')).note, /has a support request/, 'Florence was reported again');
  assert.strictEqual((await family('f7')).name, 'Busi Testseven');
  // Anyone else: fixed at once, as before.
  assert.deepStrictEqual(await fix(L, 'f9', 'Zodwa Nomsa Testnine'), { ok: true });
  assert.strictEqual((await family('f9')).name, 'Zodwa Nomsa Testnine');
});

test('2.18.0: the member sees both names on a hold; the phone answers are saved; "I don\'t agree" keeps the hold', async () => {
  // Zodwa (fixed to "Zodwa Nomsa Testnine" above) is reported; the robot reads another first name.
  const no = await report('f9');
  assert.strictEqual((await read(no, 'TESTNINE', 'ZANELE', 'high')).held, true);
  // The member's own request: both names, and nothing about the admins.
  const v = await mine(no);
  assert.deepStrictEqual([v.status, v.why, v.listName, v.certName], ['pending', 'name-hold', 'Zodwa Nomsa Testnine', 'ZANELE TESTNINE']);
  assert.ok(!JSON.stringify(v).includes('@test.local') && !JSON.stringify(v).includes('System (name check)'), 'no admin names or emails');
  // The phone answers (2.55.6: full admins, who get the number); "No answer" keeps the item, the others end it. The old "Done" still works elsewhere (above).
  assert.match(await errOf(L.call('adminNameHold', { sid: SID, no, action: 'call', answer: 'no-answer' })), /Only full admins/);
  assert.match(await errOf(Y.call('adminNameHold', { sid: SID, no, action: 'call', answer: 'maybe' })), /Choose what the family said/);
  assert.deepStrictEqual(await Y.call('adminNameHold', { sid: SID, no, action: 'call', answer: 'no-answer' }), { ok: true, answer: 'no-answer', open: true });
  let x = await doc(`requests/${no}`);
  assert.deepStrictEqual([x.phoneOpen, x.phoneFamily.calls.length, x.phoneFamily.calls[0].by, x.phoneFamily.calls[0].answer, x.phoneFamily.done], [true, 1, 'Admin Y', 'no-answer', undefined]);
  // 2.19.1: a WhatsApp sent from the card is kept like a call and keeps the item (the family still has to answer).
  assert.deepStrictEqual(await Y.call('adminNameHold', { sid: SID, no, action: 'call', answer: 'whatsapp' }), { ok: true, answer: 'whatsapp', open: true });
  x = await doc(`requests/${no}`);
  assert.deepStrictEqual([x.phoneOpen, x.phoneFamily.calls.map((c) => c.answer), x.phoneFamily.done, !!x.nameHold], [true, ['no-answer', 'whatsapp'], undefined, true]);
  assert.ok((await logged('WhatsApp to the family')).some((d) => d.admin === 'Admin Y' && d.details === `${no} BP-0001 (name hold): Sent a WhatsApp message`));
  assert.deepStrictEqual(await B.call('adminNameHold', { sid: SID, no, action: 'call', answer: 'differ' }), { ok: true, answer: 'differ', open: false });
  x = await doc(`requests/${no}`);
  assert.deepStrictEqual([x.phoneOpen, x.phoneFamily.calls.length, x.phoneFamily.done.by, x.phoneFamily.done.answer, x.status, !!x.nameHold], [false, 3, 'Admin B', 'differ', 'pending', true]);
  assert.match(await errOf(B.call('adminNameHold', { sid: SID, no, action: 'call', answer: 'no-answer' })), /not waiting for a phone call/);
  assert.ok((await logged('Phoned the family')).some((d) => d.admin === 'Admin B' && d.details === `${no} BP-0001 (name hold): The certificate is right: the names differ`));
  // B asks to reject, with a reason. Y does not agree: the ask is taken off and the hold stays.
  assert.match(await errOf(Y.call('adminNameHold', { sid: SID, no, action: 'disagree', reason: 'Misread' })), /Nobody has asked to reject it/);
  assert.deepStrictEqual(await B.call('adminNameHold', { ...hold(SID, no, 'reject', 'TESTNINE', 'ZANELE'), reason: 'Family says the names differ' }), { ok: true, asked: true });
  assert.strictEqual((await doc(`requests/${no}`)).nameHold.rejectAsk.reason, 'Family says the names differ');
  assert.match(await errOf(B.call('adminNameHold', { sid: SID, no, action: 'disagree', reason: 'Changed my mind' })), /cannot disagree with your own ask/);
  assert.match(await errOf(L.call('adminNameHold', { sid: SID, no, action: 'disagree', reason: 'The robot misread it' })), /Only full admins/);
  assert.strictEqual((await R.call('adminNameHold', { sid: SID, no, action: 'disagree', reason: 'The robot misread it' }).catch((e) => e)).code, 'permission-denied');
  assert.match(await errOf(Y.call('adminNameHold', { sid: SID, no, action: 'disagree', reason: '' })), /Say why you do not agree/);
  assert.deepStrictEqual(await Y.call('adminNameHold', { sid: SID, no, action: 'disagree', reason: 'The robot misread the first name' }), { ok: true, kept: true });
  x = await doc(`requests/${no}`);
  assert.deepStrictEqual([x.status, x.nameHold.rejectAsk, x.nameHold.disagreements.length, x.nameHold.disagreements[0].by, x.nameHold.disagreements[0].reason, x.nameHold.disagreements[0].ask.by],
    ['pending', undefined, 1, 'Admin Y', 'The robot misread the first name', 'Admin B']);
  assert.ok((await logged('Name hold: did not agree to reject')).some((d) => d.admin === 'Admin Y' && d.details.includes('Why: The robot misread the first name. The hold stays.')));
  // Still held: never approved, and nothing to confirm now.
  assert.match(await errOf(S.call('adminNameHold', hold(SID, no, 'confirm'))), /Nobody has asked to reject it yet/);
  assert.match(await errOf(S.call('adminUpdateRequest', approveData(no, 'TESTNINE', 'ZODWA'))), /The names are on hold/);
});

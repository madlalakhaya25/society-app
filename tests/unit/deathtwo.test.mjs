// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The owner's decisions of 23 Dec 2026 on approving a death: the admin who reported it for a member never approves it (first or final),
// a certificate with a passport or permit number, or no ID number, is always approved by two different full admins, and no admin acts
// on their own family's request. With the small in-memory store. All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminUpdateRequest, adminNameHold, adminReplaceCert, adminReportDeath } from '../../supabase/functions/api/lib/admincalls.js';
import { fileDeathRequest } from '../../supabase/functions/api/lib/member.js';
import { reportedByAdmin } from '../../supabase/functions/api/lib/rules.js';
import { reportedByMe, statusList, ID_KINDS, idEnding, idChecks } from '../../web/admin/deathform.js';

const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const admin = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (n, data) => ({ auth: { uid: n, token: { email: `${n}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const fam = (id, name, more = {}) => ({ id, name, role: 'dependant', relationship: 'Parent', addedAt: ago(150), ...more });
const member = (bp, name, family, more = {}) => ({ bp, name, surname: 'Madeup', cell: `07100${bp.slice(-5).replace('-', '0')}`, status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, popia: { version: '1', acceptedAt: ago(100) }, calls: {}, credit: 0, family, ...more });
let docs, n = 0;
test.beforeEach(() => {
  docs = {
    [S]: { levy: 75, payout: 15000 },
    [`${S}/admins/one@test.local`]: admin('one'), [`${S}/admins/two@test.local`]: admin('two'), [`${S}/admins/kin@test.local`]: admin('kin', { bp: 'BP-0001' }),
    [`${S}/members/BP-0001`]: member('BP-0001', 'Sipho', [fam('p1', 'Gogo Testing'), fam('p2', 'Mkhulu Testing')]),
    [`${S}/members/BP-0002`]: member('BP-0002', 'Lerato', [fam('q1', 'Rakgadi Elsewhere')]),
  };
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {}, remove: async () => {} };
});
const file = () => ({ name: 'c.pdf', type: 'application/pdf', data: Buffer.from(`%PDF-1.4 ${++n}`).toString('base64') });
const report = (personId, bp = 'BP-0001') => fileDeathRequest('demo', bp, { personId, dateOfDeath: day(1), claimant: 'Nomsa Madeup', claimantCell: '0720000003', consent: true, file: file() }, 'Member').then((r) => r.requestNo);
const adminReport = (who, personId = 'p1') => adminReportDeath(as(who, { bp: 'BP-0001', personId, dateOfDeath: day(1), claimant: 'Nomsa Madeup', claimantCell: '0710000001', consent: true, file: file() })).then((r) => r.requestNo);
const approve = (who, no, more = {}) => adminUpdateRequest(as(who, { no, status: 'approved', phoned: true, idNumber: '8001015000086', certSurname: 'Testing', certNames: 'Gogo', certNo: 'B7654321', reason: 'Checked with the family', sameChecked: true, ...more }));
const req = (no) => docs[`${S}/requests/${no}`];
const calls = () => Object.keys(docs).filter((p) => /\/calls\/L-/.test(p)).length;

test('the admin who reported the death never approves it: not first, not final, also when an old request kept only the name', async () => {
  const no = await adminReport('one');
  assert.deepStrictEqual([req(no).keyedBy, req(no).keyedByEmail], ['Admin: Admin one', 'one@test.local']);
  await assert.rejects(approve('one', no), /You reported this death for the member\. A different full admin must approve it/);
  assert.deepStrictEqual([req(no).status, req(no).firstApproval, calls()], ['pending', undefined, 0], 'nothing was saved');
  // An old request has no email: the name decides.
  delete req(no).keyedByEmail;
  await assert.rejects(approve('one', no), /You reported this death/);
  // Not the final one either.
  Object.assign(req(no), { firstApproval: { by: 'Admin two', email: 'two@test.local', reason: 'x', warns: ['w'], idLast4: '0086', certName: 'Gogo Testing', certSurname: 'Testing', certNames: 'Gogo', certNo: 'B7654321', extra: [] } });
  await assert.rejects(approve('one', no), /You reported this death/);
  delete req(no).firstApproval;
  const r = await approve('two', no);
  assert.ok(r.callId, JSON.stringify(r.warns) || 'a different full admin approves alone when there are no warnings');
});

test('the request card locks Approved for the admin who reported it, by the same rule as the server', async () => {
  const no = await adminReport('one');
  for (const x of [req(no), { keyedBy: 'Admin: Admin one' }, { keyedBy: 'Member' }, {}]) for (const who of [admin('one'), admin('two')]) assert.strictEqual(reportedByMe(x, who), reportedByAdmin(x, who));
  assert.deepStrictEqual([statusList(req(no), true), statusList(req(no), false)], [['pending', 'disputed', 'rejected'], ['pending', 'approved', 'disputed', 'rejected']]);
  assert.deepStrictEqual(statusList({ status: 'approved', callId: 'L-0001' }, true), ['approved']);
  assert.deepStrictEqual(ID_KINDS.map(([k]) => k), ['id', 'other', 'none']);
  assert.deepStrictEqual([{ idLast4: '0086' }, { idKind: 'other', idLast4: '4567' }, { idKind: 'none', idLast4: '' }].map(idEnding), ['ID ending 0086', 'passport or permit number ending 4567', 'no ID number']);
});

test('a passport or permit number: kept only as a hash and its last 4, always two different full admins, never used twice', async () => {
  const no = await report('p1');
  await assert.rejects(approve('one', no, { idKind: 'other', idNumber: 'A1' }), /passport or permit number exactly as on the death certificate/);
  await assert.rejects(approve('one', no, { idKind: 'other', idNumber: '8001015000086' }), /That is a South African ID number/);
  await assert.rejects(approve('one', no, { idKind: 'other', idNumber: 'zn 123-4567', reason: '' }), /Write why you approve it anyway/);
  const first = await approve('one', no, { idKind: 'other', idNumber: 'zn 123-4567' });
  assert.ok(first.second && first.warns.some((w) => /Passport or permit number ending 4567, not a South African ID number/.test(w)));
  assert.strictEqual(calls(), 0);
  await assert.rejects(approve('one', no), /You approved it first/);
  assert.ok((await approve('two', no)).callId);
  assert.deepStrictEqual([req(no).status, req(no).idKind, req(no).idLast4, /^[0-9a-f]{64}$/.test(req(no).idPep)], ['approved', 'other', '4567', true]);
  assert.ok(!JSON.stringify(docs).toUpperCase().includes('ZN1234567'), 'the number is never kept in full');
  // The same number on another request, however it is typed.
  const two = await report('q1', 'BP-0002');
  await assert.rejects(approve('one', two, { idKind: 'other', idNumber: 'ZN1234567', certSurname: 'Elsewhere', certNames: 'Rakgadi', certNo: 'C1111111' }), new RegExp(`already used on ${no}`));
});

test('no ID number on the certificate: two different full admins, the certificate number still counts once', async () => {
  const no = await report('p1');
  const first = await approve('one', no, { idKind: 'none', idNumber: '' });
  assert.ok(first.second && first.warns.some((w) => /No ID number on the death certificate/.test(w)));
  await assert.rejects(approve('one', no), /You approved it first/);
  await approve('two', no);
  assert.deepStrictEqual([req(no).status, req(no).idKind, req(no).idLast4, req(no).idPep], ['approved', 'none', '', undefined]);
  const two = await report('p2');
  await assert.rejects(approve('one', two, { idKind: 'none', idNumber: '', certNames: 'Mkhulu' }), new RegExp(`certificate number was already used on ${no}`));
  await assert.rejects(approve('one', two, { idKind: 'none', idNumber: '', certNames: 'Mkhulu', certNo: '' }), /Type the death certificate number/);
  // An unknown kind, or none sent (an older page), is the 13-digit ID as before.
  await assert.rejects(approve('one', two, { idKind: 'zzz', idNumber: '' }), /13-digit ID number/);
  await assert.rejects(approve('one', two, { idNumber: '' }), /13-digit ID number/);
});

test('a baby listed with a date of birth: without an ID number the two admins are told to check the date themselves', async () => {
  docs[`${S}/members/BP-0001`].family[0].born = day(300);
  const no = await report('p1');
  const first = await approve('one', no, { idKind: 'none', idNumber: '' });
  assert.ok(first.warns.some((w) => w.includes(`The family list says born ${day(300)}: check it on the certificate`)));
});

test('an admin never acts on their own family\'s request: status, a new certificate, or a name hold; phoning is still fine', async () => {
  const no = await report('p1');
  for (const status of ['disputed', 'rejected']) await assert.rejects(adminUpdateRequest(as('kin', { no, status, reason: 'My own family' })), /your own membership/);
  await assert.rejects(adminReplaceCert(as('kin', { no, reason: 'The right one', certSurname: 'Testing', certNames: 'Gogo', file: file() })), /your own membership/);
  await approve('one', no, { certSurname: 'Wrong', certNames: 'Name' });
  assert.ok(req(no).nameHold);
  for (const x of [{ action: 'misread', certSurname: 'Testing', certNames: 'Gogo' }, { action: 'reject', certSurname: 'Wrong', certNames: 'Name' }]) await assert.rejects(adminNameHold(as('kin', { no, ...x })), /your own membership/);
  await adminNameHold(as('one', { no, action: 'reject', certSurname: 'Wrong', certNames: 'Name' }));
  for (const x of [{ action: 'confirm' }, { action: 'disagree', reason: 'It is my family' }]) await assert.rejects(adminNameHold(as('kin', { no, ...x })), /your own membership/);
  assert.ok(req(no).nameHold.rejectAsk && req(no).status === 'pending');
  await adminUpdateRequest(as('kin', { no, status: 'pending', phoned: true, note: 'They will send the right one' }));
  assert.strictEqual(req(no).phoned, true);
});

test('the page asks for what the certificate shows before Approve is armed: the ID number, the other number, or only why', () => {
  const what = (k) => idChecks(k, 3).map(([box, kind]) => `${box} ${kind}`);
  assert.deepStrictEqual([what('id'), what(undefined), what('other'), what('none')], [['id3 digits13'], ['id3 digits13'], ['id3 min:5', 'rs3 reason'], ['rs3 reason']]);
});

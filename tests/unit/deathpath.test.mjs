// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.6: the path of a death report after a rejection. Every rejection frees the person to be reported again (also the ones rejected
// before 2.55.6, whose number is still on the person); an approved request with a contribution is never set back or rejected by one
// admin; a rejection has a reason, who did it and "Phone the family"; two reports at the same moment never both succeed; and "Check a
// request" says the same as Your requests while a request waits its turn. With the small in-memory store. All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { adminUpdateRequest, adminNameHold } from '../../supabase/functions/api/lib/admincalls.js';
import { nameLocked } from '../../supabase/functions/api/lib/adminfamily.js';
import { fileDeathRequest, memberRequests, requestStatus } from '../../supabase/functions/api/lib/member.js';
import { familyWaMsg } from '../../web/admin/familymsg.js';
import zu from '../../web/member/lang/zu.js';
import xh from '../../web/member/lang/xh.js';
import st from '../../web/member/lang/st.js';
import tn from '../../web/member/lang/tn.js';

const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const admin = (n, role = 'full') => ({ name: `Admin ${n}`, email: `${n}@test.local`, role, active: true, popia: { version: '1', acceptedAt: ago(30) } });
const as = (n, data) => ({ auth: { uid: n, token: { email: `${n}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const fam = (id, name, more = {}) => ({ id, name, role: 'dependant', relationship: 'Parent', addedAt: ago(150), ...more });
let docs;
function world(m = {}, more = {}) {
  docs = {
    [S]: { levy: 75, payout: 15000 },
    [`${S}/admins/one@test.local`]: admin('one'), [`${S}/admins/two@test.local`]: admin('two'), [`${S}/admins/lim@test.local`]: admin('lim', 'limited'),
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Sipho', surname: 'Madeup', cell: '0710000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, popia: { version: '1', acceptedAt: ago(100) }, calls: {}, credit: 0,
      family: [fam('p1', 'Gogo Testing'), fam('p2', 'Thandi Madeup')], ...m },
    ...more,
  };
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {}, remove: async () => {} };
}
const report = (personId, x, by = 'Member') => fileDeathRequest('demo', 'BP-0001', { personId, dateOfDeath: day(1), claimant: 'Nomsa Madeup', claimantCell: '0720000003', consent: true,
  file: { name: 'c.pdf', type: 'application/pdf', data: Buffer.from('%PDF-1.4 ' + x).toString('base64') } }, by);
const approve = (n, no) => adminUpdateRequest(as(n, { no, status: 'approved', phoned: true, idNumber: '8001015000086', certSurname: 'Testing', certNames: 'Gogo', certNo: 'B7654321', reason: 'Checked with the family', sameChecked: true }));
const reject = (n, no, reason = 'Wrong person chosen') => adminUpdateRequest(as(n, { no, status: 'rejected', reason }));
const req = (no) => docs[`${S}/requests/${no}`], mem = () => docs[`${S}/members/BP-0001`];
const logs = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/log/`)).map(([, d]) => `${d.action}: ${d.details}`);

test('a rejection needs a reason, keeps who and why, opens Phone the family, and the death can be reported again', async () => {
  world();
  const { requestNo: no } = await report('p1', 'A');
  await assert.rejects(adminUpdateRequest(as('two', { no, status: 'rejected' })), /Write why it is not approved\. Only admins see it/);
  assert.strictEqual(req(no).status, 'pending', 'nothing was saved');
  await reject('two', no);
  const r = req(no);
  assert.deepStrictEqual([r.status, r.rejectedBy, r.rejectedByEmails, r.rejectedReason, !!r.rejectedAt, r.phoneOpen, r.phoneFamily.kind], ['rejected', 'Admin two', ['two@test.local'], 'Wrong person chosen', true, true, 'rejected']);
  assert.ok(logs().some((l) => l.startsWith(`Support request rejected: ${no} BP-0001 Gogo Testing. Why: Wrong person chosen`)));
  const p = mem().family[0];
  assert.deepStrictEqual([p.requestNo, p.rejectedNo, p.nameRejectedNo], [undefined, no, undefined], 'free, without the mark for the names');
  assert.match(nameLocked(p), /had a support request that was not approved/, 'one admin still cannot change the name to fit a certificate');
  // The member never reads the reason.
  const mine = await memberRequests({ auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp: 'BP-0001' } }, data: {} });
  assert.ok(!JSON.stringify(mine).includes('Wrong person'));
  const again = await report('p1', 'B');
  assert.notStrictEqual(again.requestNo, no);
  assert.strictEqual(mem().family[0].requestNo, again.requestNo);
  // A rejection is final, so there are never two open requests for one person.
  await assert.rejects(adminUpdateRequest(as('one', { no, status: 'pending' })), /was not approved, so it stays as it is/);
  await adminNameHold(as('one', { no, action: 'phoned' }));
  assert.ok(logs().includes(`Phoned the family: ${no} BP-0001 (not approved)`));
});

test('a request rejected before 2.55.6 left its number on the person: that number counts as free, for members and admins, and nothing stored is rewritten', async () => {
  const old = { no: 'C-0005', bp: 'BP-0001', personId: 'p1', person: 'Gogo Testing', status: 'rejected' };
  world({ family: [fam('p1', 'Gogo Testing', { requestNo: 'C-0005' })], mainRequestNo: 'C-0006' }, { [`${S}/requests/C-0005`]: old, [`${S}/requests/C-0006`]: { ...old, no: 'C-0006', personId: 'main' }, [`${S}/private/counters`]: { nextRequest: 6 } });
  assert.strictEqual((await report('p1', 'A', 'Admin: Admin one')).requestNo, 'C-0007');
  assert.strictEqual((await report('main', 'B')).requestNo, 'C-0008');
  assert.deepStrictEqual([mem().mainRequestNo, req('C-0005')], ['C-0008', old]);
  await assert.rejects(report('p1', 'C'), /already received \(C-0007\)/, 'an open request still stops a second one');
});

test('two reports for one person at the same moment: one succeeds', async () => {
  world();
  const got = await Promise.allSettled([report('p1', 'A'), report('p1', 'B', 'Admin: Admin one')]);
  assert.deepStrictEqual(got.map((x) => x.status).sort(), ['fulfilled', 'rejected']);
  assert.match(got.find((x) => x.status === 'rejected').reason.message, /already received \(C-000\d\)/);
  assert.strictEqual(Object.values(docs).filter((d) => d.personId === 'p1').length, 1);
});

test('an approved request with a contribution is never set back or rejected by one admin; one that waits in line can be', async () => {
  world();
  const { requestNo: no } = await report('p1', 'A');
  const first = await approve('one', no); if (first.second) await approve('two', no);
  const { callId } = req(no); assert.ok(callId);
  for (const status of ['pending', 'disputed', 'rejected']) await assert.rejects(adminUpdateRequest(as('two', { no, status, reason: 'Touched by mistake' })), new RegExp(`stays approved: members are paying its contribution ${callId}`));
  assert.deepStrictEqual([req(no).status, docs[`${S}/calls/${callId}`].open], ['approved', true]);
  // Set back before 2.55.6: it can be approved again, never rejected.
  Object.assign(req(no), { status: 'pending' });
  await assert.rejects(reject('two', no), /cannot be rejected: members are paying its contribution/);
  // Approved but still in line, without a contribution: rejected as before, and the date of death goes, so it can be reported again.
  Object.assign(req(no), { status: 'approved', callId: null, inLine: { at: new Date() } });
  await reject('two', no, 'Wrong certificate');
  const p = mem().family[0];
  assert.deepStrictEqual([req(no).inLine, p.deceasedAt, p.requestNo, p.rejectedNo], [null, undefined, undefined, no]);
});

test('its contribution opened while the admin was looking at it: the rejection is refused', async () => {
  world();
  const { requestNo: no } = await report('p1', 'A');
  Object.assign(req(no), { status: 'approved', inLine: { at: new Date() } });
  const real = env.db; // the line opens it between the first read and the save
  env.db = { ...real, runTransaction: async (fn) => { Object.assign(req(no), { callId: 'L-0009', inLine: null }); return real.runTransaction(fn); } };
  await assert.rejects(reject('two', no), /members are paying its contribution L-0009/);
  assert.strictEqual(req(no).status, 'approved');
});

test('"Check a request with its number" says the same as Your requests: waiting its turn, members paying, then being arranged', async () => {
  world({}, { [`${S}/requests/C-0003`]: { no: 'C-0003', bp: 'BP-0001', person: 'Gogo Testing', status: 'approved', claimantCell: '0720000003', inLine: { at: new Date() } } });
  const status = async () => (await requestStatus({ data: { sid: 'demo', no: 'C-0003', cell: '0720000003' } })).status;
  assert.strictEqual(await status(), rules.WAITS_TURN_TEXT);
  Object.assign(req('C-0003'), { callId: 'L-0003', inLine: null });
  docs[`${S}/calls/L-0003`] = { id: 'L-0003', open: true, due: new Date(Date.now() + DAY) };
  assert.strictEqual(await status(), rules.MEMBERS_PAYING_TEXT);
  docs[`${S}/calls/L-0003`].due = ago(1);
  assert.strictEqual(await status(), 'Approved. The payment is being arranged.');
  for (const [name, lang] of Object.entries({ zu, xh, st, tn })) for (const k of [rules.WAITS_TURN_TEXT, rules.MEMBERS_PAYING_TEXT]) assert.ok(lang[k], `${name}: ${k}`);
});

test('only full admins phone the family: a limited admin can neither tick it nor close the phone item', async () => {
  world();
  const { requestNo: no } = await report('p1', 'A');
  await assert.rejects(adminUpdateRequest(as('lim', { no, status: 'pending', phoned: true })), { code: 'permission-denied' });
  await adminUpdateRequest(as('lim', { no, status: 'pending', note: 'The family sent a letter' }));
  assert.strictEqual(req(no).phoned, undefined, 'a note is still fine');
  await reject('two', no);
  for (const x of [{ action: 'phoned' }, { action: 'call', answer: 'whatsapp' }]) await assert.rejects(adminNameHold(as('lim', { no, ...x })), { code: 'permission-denied' });
  assert.strictEqual(req(no).phoneOpen, true);
});

test('the WhatsApp message for a request that was not approved: kind, and never the reason', () => {
  const m = familyWaMsg({ no: 'C-0005', status: 'rejected', rejectedReason: 'Certificate looks changed', person: 'Gogo Testing', claimant: 'Nomsa Madeup' }, 'Lerato Admin');
  assert.strictEqual(m, 'Good day Nomsa. This is Lerato from Busizwe Phuthuma. We are very sorry for the loss of Gogo Testing. We checked request C-0005, and we could not approve it as it is. I would like to explain why. May I phone you? You can also reply here.');
});

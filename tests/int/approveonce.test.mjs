// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.29.0: one support request opens one contribution, ever. Two full admins giving the final approval at the same moment open one
// contribution between them; a request set back to Pending (before 2.55.6) and approved again keeps the contribution it had; a
// limited admin cannot set a request back, and since 2.55.6 no one admin can once its contribution was opened. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, PDF } from './helpers.mjs';

const SID = newSid('once');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local`, l: `l-${tag}@test.local` };
const A = client(), B = client(), C = client(), L = client(), M = client();
const member = (bp, name, extra) => ({ bp, name, surname: 'Oncetest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [{ id: 'p1', name: 'Gogo Oncetest', role: 'next-of-kin', relationship: 'Mother' }], ...extra });
const dep = (id, name) => ({ id, name, role: 'dependent', relationship: 'Aunt', addedAt: new Date('2026-10-01') });
const callsFor = async (no) => (await A.read({ parent: `societies/${SID}/calls` })).docs.map((d) => d.data).filter((c) => c.requestNo === no);

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Once Test Society', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Limited L', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', 'One'),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', 'Two', { family: [{ id: 'p1', name: 'Gogo Oncetest', role: 'next-of-kin', relationship: 'Mother' }, dep('p2', 'Lindiwe Linetest'), dep('p3', 'Mandla Linetest')] }),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`societies/${SID}/private/counters`]: { nextBp: 2 },
  });
  for (const [who, email] of [[A, E.a], [B, E.b], [C, E.c], [L, E.l]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '1234' })).token);
});

let no = '', callId = '';
test('two full admins give the final approval at the same moment: one contribution is opened', async () => {
  ({ requestNo: no } = await M.call('submitRequest', { personId: 'p1', dateOfDeath: '2026-12-10', claimant: 'One Oncetest', consent: true, file: { type: 'application/pdf', data: PDF } }));
  // The same name is on BP-0002's family list (a ✗), so a second full admin gives the final approval.
  const first = await A.call('adminUpdateRequest', { sid: SID, no, status: 'approved', phoned: true, idNumber: '8001015050008', certName: 'Gogo Oncetest', certNo: 'C7654321', reason: 'Checked: test family' });
  assert.ok(first.second);
  const both = await Promise.allSettled([B.call('adminUpdateRequest', { sid: SID, no, status: 'approved' }), C.call('adminUpdateRequest', { sid: SID, no, status: 'approved' })]);
  const ok = both.filter((x) => x.status === 'fulfilled' && x.value && x.value.callId);
  assert.strictEqual(ok.length, 1, 'exactly one final approval opened a contribution');
  callId = ok[0].value.callId;
  for (const x of both.filter((y) => y.status === 'rejected')) assert.match(x.reason.message, /already approved|changed by another admin/);
  assert.strictEqual((await callsFor(no)).length, 1, 'one contribution for the request');
  const r = await readDoc(`societies/${SID}/requests/${no}`);
  assert.deepStrictEqual([r.status, r.callId], ['approved', callId]);
  assert.ok(r.idPep && !r.idHash, 'the ID number is kept only with the server secret');
});

test('approved with a contribution: one admin cannot set it back or reject it (2.55.6); set back before that and approved again: the same contribution, never a second one', async () => {
  assert.match(await errOf(L.call('adminUpdateRequest', { sid: SID, no, status: 'pending' })), /Only full admins/, 'a limited admin cannot set it back');
  for (const status of ['pending', 'disputed', 'rejected']) assert.match(await errOf(A.call('adminUpdateRequest', { sid: SID, no, status, reason: 'Touched by mistake' })), /stays approved: members are paying its contribution/);
  await seed({ [`societies/${SID}/requests/${no}`]: { status: 'pending' } }, true);
  assert.strictEqual((await readDoc(`societies/${SID}/requests/${no}`)).status, 'pending');
  assert.match(await errOf(L.call('adminUpdateRequest', { sid: SID, no, status: 'approved' })), /Only full admins/);
  const again = await B.call('adminUpdateRequest', { sid: SID, no, status: 'approved' });
  assert.strictEqual(again.callId || (await readDoc(`societies/${SID}/requests/${no}`)).callId, callId, 'the contribution it had');
  assert.strictEqual((await readDoc(`societies/${SID}/requests/${no}`)).status, 'approved');
  assert.strictEqual((await callsFor(no)).length, 1, 'still one contribution');
  assert.strictEqual((await readDoc(`societies/${SID}/private/counters`)).nextCall, 1, 'no contribution number was used up');
});

// 2.50.0: one contribution at a time (callline.js).
// by: the admin who reports it, never the one who approves it.
const reportApprove = async (by, personId, name, idNumber, certNo) => {
  const { requestNo } = await by.call('adminReportDeath', { sid: SID, bp: 'BP-0002', personId, dateOfDeath: '2026-12-10', claimant: 'Two Oncetest', consent: true, file: { type: 'application/pdf', data: PDF } });
  const data = { sid: SID, no: requestNo, status: 'approved', phoned: true, idNumber, certName: name, certNo, reason: 'Checked: test family', sameChecked: true };
  assert.match(await errOf(by.call('adminUpdateRequest', data)), /You reported this death for the member/);
  // 2.55.2: C7654321 (the first death) typed without its letter is the same certificate.
  assert.match(await errOf(A.call('adminUpdateRequest', { ...data, certNo: '765 4321' })), /certificate number was already used/);
  const first = await A.call('adminUpdateRequest', data);
  assert.ok(first.second, 'the same made-up certificate file is a ✗, so a second full admin approves too');
  return requestNo;
};
test('2.50.0: two more deaths approved at the same moment wait in line and open one by one, never two at once', async () => {
  const x = await reportApprove(C, 'p2', 'Lindiwe Linetest', '6001010050088', 'LINE00001'), y = await reportApprove(B, 'p3', 'Mandla Linetest', '6001015050083', 'LINE00002');
  const both = await Promise.all([B.call('adminUpdateRequest', { sid: SID, no: x, status: 'approved' }), C.call('adminUpdateRequest', { sid: SID, no: y, status: 'approved' })]);
  assert.deepStrictEqual(both.map((r) => [r.callId, r.waiting]), [[null, true], [null, true]]);
  const line = (await L.call('adminLine', { sid: SID })).line;
  assert.deepStrictEqual([line.map((q) => q.no).sort(), line[1].opens - line[0].opens], [[x, y].sort(), 5 * 864e5]);
  await A.call('adminRunHoldCheck', { sid: SID });
  assert.strictEqual((await callsFor(x)).length + (await callsFor(y)).length, 0, 'members still have time to pay the first');
  const past = { openedAt: new Date(Date.now() - 6 * 864e5), due: new Date(Date.now() - 864e5) };
  await seed({ [`societies/${SID}/calls/${callId}`]: past }, true);
  await Promise.all([A.call('adminRunHoldCheck', { sid: SID }), B.call('adminRunHoldCheck', { sid: SID })]);
  assert.deepStrictEqual([(await callsFor(line[0].no)).length, (await callsFor(line[1].no)).length], [1, 0], 'two checks at the same moment open one');
  const r = await readDoc(`societies/${SID}/requests/${line[0].no}`);
  assert.deepStrictEqual([r.callId, r.inLine], ['L-0002', null]);
  // Set back while it waits: it leaves the line.
  await A.call('adminUpdateRequest', { sid: SID, no: line[1].no, status: 'pending' });
  assert.deepStrictEqual((await A.call('adminLine', { sid: SID })).line, []);
  // 2.55.6: rejected with a reason: the person is free, "Phone the family" opens, and the death can be reported again.
  const back = line[1].no, personId = back === x ? 'p2' : 'p3';
  assert.match(await errOf(A.call('adminUpdateRequest', { sid: SID, no: back, status: 'rejected' })), /Write why it is not approved/);
  await A.call('adminUpdateRequest', { sid: SID, no: back, status: 'rejected', reason: 'Wrong person chosen' });
  const gone = await readDoc(`societies/${SID}/requests/${back}`);
  assert.deepStrictEqual([gone.status, gone.rejectedBy, gone.rejectedReason, gone.phoneOpen], ['rejected', 'Admin A', 'Wrong person chosen', true]);
  const report = () => B.call('adminReportDeath', { sid: SID, bp: 'BP-0002', personId, dateOfDeath: '2026-12-10', claimant: 'Two Oncetest', consent: true, file: { type: 'application/pdf', data: PDF } });
  const two = await Promise.allSettled([report(), report()]);
  assert.deepStrictEqual(two.map((r) => r.status).sort(), ['fulfilled', 'rejected'], 'two reports at the same moment: one succeeds');
});

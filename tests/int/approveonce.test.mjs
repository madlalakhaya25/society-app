// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.29.0: one support request opens one contribution, ever. Two full admins giving the final approval at the same moment open one
// contribution between them; a request set back to Pending by a full admin and approved again keeps the contribution it had; a
// limited admin cannot set a request back. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, PDF } from './helpers.mjs';

const SID = newSid('once');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local`, l: `l-${tag}@test.local` };
const A = client(), B = client(), C = client(), L = client(), M = client();
const member = (bp, name, extra) => ({ bp, name, surname: 'Oncetest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [{ id: 'p1', name: 'Gogo Oncetest', role: 'next-of-kin', relationship: 'Mother' }], ...extra });
const callsFor = async (no) => (await A.read({ parent: `societies/${SID}/calls` })).docs.map((d) => d.data).filter((c) => c.requestNo === no);

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Once Test Society', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Limited L', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', 'One'),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', 'Two'),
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

test('approved, set back to Pending (full admins only), approved again: the same contribution, never a second one', async () => {
  assert.match(await errOf(L.call('adminUpdateRequest', { sid: SID, no, status: 'pending' })), /Only full admins/, 'a limited admin cannot set it back');
  await A.call('adminUpdateRequest', { sid: SID, no, status: 'pending', note: 'Family asked to check the certificate again' });
  assert.strictEqual((await readDoc(`societies/${SID}/requests/${no}`)).status, 'pending');
  assert.match(await errOf(L.call('adminUpdateRequest', { sid: SID, no, status: 'approved' })), /Only full admins/);
  const again = await B.call('adminUpdateRequest', { sid: SID, no, status: 'approved' });
  assert.strictEqual(again.callId || (await readDoc(`societies/${SID}/requests/${no}`)).callId, callId, 'the contribution it had');
  assert.strictEqual((await readDoc(`societies/${SID}/requests/${no}`)).status, 'approved');
  assert.strictEqual((await callsFor(no)).length, 1, 'still one contribution');
  assert.strictEqual((await readDoc(`societies/${SID}/private/counters`)).nextCall, 1, 'no contribution number was used up');
});

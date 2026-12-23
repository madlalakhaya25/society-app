// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The next of kin takes over after the main member died (kin.js), on the real server: two full admins, the old sign-ins end, and only
// the new main member signs in, with their own cellphone number and their own new code. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('kin'), tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, l: `l-${tag}@test.local` };
const A = client(), B = client(), L = client(), M = client(), pub = client();
const old = new Date(Date.now() - 200 * 864e5);

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Kin Test Society', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, memberUrl: 'https://members.example.org', owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Limited L', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'Late', surname: 'Kintest', cell: '0821234567', status: 'active', joinedAt: old, regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: { 'L-0001': 'paid' }, credit: 30,
      mainRequestNo: 'C-0001', mainDeceasedAt: '2026-12-10', family: [{ id: 'k1', name: 'Next Kintest', role: 'next-of-kin', relationship: 'Spouse', cell: '0821110000', addedAt: old }] },
    [`societies/${SID}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', member: 'Late Kintest', personId: 'main', person: 'Late Kintest', status: 'approved', callId: 'L-0001', dateOfDeath: '2026-12-10' },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
  });
  for (const [who, email] of [[A, E.a], [B, E.b], [L, E.l]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821234567', code: '1234' })).token);
});

test('a full admin asks, a different full admin approves; the old sign-ins end and the next of kin signs in', async () => {
  const path = `societies/${SID}/members/BP-0001`, request = await readDoc(`societies/${SID}/requests/C-0001`);
  const ask = { sid: SID, op: 'ask', bp: 'BP-0001', personId: 'k1', agreed: true, reason: 'The family asked' };
  assert.match(await errOf(L.call('adminKin', ask)), /Only full admins/);
  assert.deepStrictEqual((await A.call('adminKin', { sid: SID, op: 'see', bp: 'BP-0001' })).blocks, []);
  const { no } = await A.call('adminKin', ask);
  assert.strictEqual((await readDoc(path)).name, 'Late', 'nothing changes before the second admin');
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no, decision: 'confirmed' })), /You asked for this yourself/);
  assert.ok(await M.read({ path }));
  await B.call('adminFixDecide', { sid: SID, no, decision: 'confirmed' });
  const m = await readDoc(path);
  assert.deepStrictEqual([m.name, m.cell, m.credit, m.calls['L-0001'], m.family.length, m.pastMain.length], ['Next', '0821110000', 30, 'paid', 0, 1]);
  assert.deepStrictEqual(await readDoc(`societies/${SID}/requests/C-0001`), request);
  assert.ok(await errOf(M.read({ path })), 'the late member\'s session ended');
  for (const cell of ['0821234567', '0821110000']) assert.ok(await errOf(pub.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell, code: '1234' })), 'the old code is gone');
  const r = await A.call('adminMember', { sid: SID, bp: 'BP-0001', op: 'link' });
  const k = new URL(r.wa).searchParams.get('text').match(/[?&]k=([a-z0-9]+)/)[1];
  assert.ok((await pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k, last4: '0000', newCode: '604917' })).token);
});

test('put back by two full admins', async () => {
  const { no } = await A.call('adminKin', { sid: SID, op: 'undo', bp: 'BP-0001', reason: 'The wrong person was chosen' });
  await B.call('adminFixDecide', { sid: SID, no, decision: 'confirmed' });
  const m = await readDoc(`societies/${SID}/members/BP-0001`);
  assert.deepStrictEqual([m.name, m.cell, m.mainRequestNo, m.family[0].name, m.pastMain], ['Late', '0821234567', 'C-0001', 'Next Kintest', undefined]);
});

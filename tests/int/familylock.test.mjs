// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// After the society's lock time members cannot add or change family; admins still can.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, codeHash, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('flock');
const E = `a-${SID.slice(-6)}@test.local`;
const A = client(), M = client();
const person = { name: 'Ayanda', surname: 'Locktest', relationship: 'Daughter', role: 'dependent' };

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Lock Test', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11', owners: [E], familyLockAt: new Date(Date.now() + 3600e3) },
    [`societies/${SID}/admins/${E}`]: { email: E, name: 'Admin A', role: 'full' },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'One', surname: 'Locktest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [] },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
  });
});

test('before the lock members can add; after it only admins can', async () => {
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '1234' })).token);
  A.asAdmin(await adminToken(E)); await A.call('adminActivate', {}); await A.call('adminAcceptPopia', { sid: SID, agree: true });
  await M.call('memberSaveFamily', { people: [person], confirm: true });
  // before the lock, a paid member who already has a list can still add people
  await M.call('memberSaveFamily', { people: [{ ...person, name: 'Lerato' }], confirm: true });
  // move the lock time to the past
  await seed({ [`societies/${SID}`]: { familyLockAt: new Date(Date.now() - 1000) } }, true);
  assert.match(await errOf(M.call('memberSaveFamily', { people: [{ ...person, name: 'Thabo' }], confirm: true })), /closed/);
  assert.match(await errOf(M.call('memberRequestAddPerson', { name: 'Thabo', surname: 'Locktest', relationship: 'Son' })), /closed/);
  const r = await A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'add', person: { name: 'Thabo', surname: 'Locktest', relationship: 'Son' } });
  assert.ok(r);
});

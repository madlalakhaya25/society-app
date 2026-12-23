// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// After the society's lock time members cannot add or change family; admins still can. 2.55.5: a member who never had a list saves
// their first one themselves, once.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('flock');
const E = `a-${SID.slice(-6)}@test.local`;
const A = client(), M = client();
const DAY = 864e5;
/** A made-up member signed in on their own client: n is the last digit of the BP number and cellphone. */
const signIn = async (n) => { const c = client(); c.asMember((await c.call('memberSignIn', { sid: SID, bp: `BP-000${n}`, cell: `082123000${n - 1}`, code: '1234' })).token); return c; };
const newMember = async (n, more = {}) => ({
  [`societies/${SID}/members/BP-000${n}`]: { bp: `BP-000${n}`, name: `Member${n}`, surname: 'Locktest', cell: `082123000${n - 1}`, status: 'active', joinedAt: new Date('2026-12-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [], ...more },
  [`societies/${SID}/private/codes/members/BP-000${n}`]: { hash: await codeHash(SID, `BP-000${n}`, '1234') },
});
const family = async (n) => (await readDoc(`societies/${SID}/members/BP-000${n}`)).family;
const person = { name: 'Ayanda', surname: 'Locktest', relationship: 'Daughter', role: 'dependent' };

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Lock Test', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11', owners: [E], familyLockAt: new Date(Date.now() + 3600e3) },
    [`societies/${SID}/admins/${E}`]: { email: E, name: 'Admin A', role: 'full' },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'One', surname: 'Locktest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [] },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    ...await newMember(2),
    ...await newMember(3, { family: [{ id: 'd3', name: 'Zola Locktest', role: 'next-of-kin', relationship: 'Mother', addedAt: new Date('2026-10-01'), deceasedAt: '2026-11-20' }] }), // the only person passed away
    ...await newMember(4, { family: [{ id: 'd4', name: 'Kagiso Locktest', role: 'next-of-kin', relationship: 'Brother', addedAt: new Date('2026-10-01') }], familyOpenUntil: new Date(Date.now() + 5 * DAY) }),
    ...await newMember(5),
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

test('locked: a member with no list saves it once; the second save and a request for one person are refused', async () => {
  const N = await signIn(2);
  assert.match(await errOf(N.call('memberRequestAddPerson', { name: 'Thabo', surname: 'Locktest', relationship: 'Son' })), /closed/); // also before their first list
  const kin = { name: 'Lindiwe', surname: 'Locktest', relationship: 'Sister', role: 'next-of-kin' };
  assert.deepStrictEqual(await N.call('memberSaveFamily', { people: [kin, person], confirm: true }), { ok: true, added: 2 });
  assert.deepStrictEqual((await family(2)).map((p) => [p.name, p.firstList]), [['Lindiwe Locktest', true], ['Ayanda Locktest', true]]);
  assert.match(await errOf(N.call('memberSaveFamily', { people: [{ ...person, name: 'Thabo' }], confirm: true })), /closed/);
  assert.match(await errOf(N.call('memberRequestAddPerson', { name: 'Thabo', surname: 'Locktest', relationship: 'Son' })), /closed/);
  assert.strictEqual((await family(2)).length, 2);
});

test('locked: refused when the only person on the list passed away, and an admin cannot open a list for 7 days', async () => {
  const D = await signIn(3), O = await signIn(4);
  assert.match(await errOf(D.call('memberSaveFamily', { people: [person], confirm: true })), /closed/);
  assert.match(await errOf(O.call('memberSaveFamily', { people: [person], confirm: true })), /closed/); // familyOpenUntil is still ahead
  assert.match(await errOf(A.call('adminAllowFamily', { sid: SID, bp: 'BP-0003' })), /Family lists are closed/);
  assert.ok(!(await readDoc(`societies/${SID}/members/BP-0003`)).familyOpenUntil);
  assert.deepStrictEqual([(await family(3)).length, (await family(4)).length], [1, 1]);
});

test('locked: two saves at the same moment give one list', async () => {
  const P = await signIn(5), save = (name) => P.call('memberSaveFamily', { people: [{ ...person, name }], confirm: true });
  const r = await Promise.allSettled([save('Naledi'), save('Tumelo')]);
  assert.deepStrictEqual(r.map((x) => x.status).sort(), ['fulfilled', 'rejected']);
  assert.match(r.find((x) => x.status === 'rejected').reason.message, /closed/);
  assert.strictEqual((await family(5)).length, 1);
});

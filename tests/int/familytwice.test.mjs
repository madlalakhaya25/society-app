// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// One person, one entry on a family list (2.19.0): a person already on the list (or waiting for approval) is refused, for members
// and admins and at approval; the next of kin listed again as a dependant is merged by two different full admins, keeping the
// next of kin entry (id, cellphone) and the earlier date added. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('twice');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, l: `l-${tag}@test.local` };
const A = client(), B = client(), L = client(), M = client();
const member = (bp, n, family, extra = {}) => ({ bp, name: 'Member' + n, surname: 'Twicetest', cell: `082000000${n}`, status: 'active', joinedAt: new Date('2026-09-01'),
  regFee: { status: 'paid' }, popia: { version: '1' }, calls: {}, family, ...extra });
const NOK = { id: 'k1', name: 'Zanele Twicetest', role: 'next-of-kin', relationship: 'Child', cell: '0821110000', addedAt: new Date('2026-11-20T08:00:00Z') };
const DEP = { id: 'd2', name: 'Zanele Twicetest', role: 'dependent', relationship: 'Niece or nephew', addedAt: new Date('2026-10-01T08:00:00Z') };
const SIB = { id: 's3', name: 'Sipho Twicetest', role: 'dependent', relationship: 'Sibling', addedAt: new Date('2026-11-20T08:00:00Z') };
const fam = async (bp) => (await readDoc(`societies/${SID}/members/${bp}`)).family;

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Twice Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '1', supportOpen: true, owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full', popia: { version: '1' } },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full', popia: { version: '1' } },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited', popia: { version: '1' } },
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', 1, [NOK, SIB, DEP], { familyOpenUntil: new Date(Date.now() + 5 * 864e5) }),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', 2, [{ ...NOK }, { ...DEP, requestNo: 'C-0002' }]),
    [`societies/${SID}/members/BP-0003`]: member('BP-0003', 3, [{ ...NOK }, { ...DEP }]),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    // A change sent before 2.19.0 for a person already on the list: it is not approved.
    [`societies/${SID}/approvals/OLD1`]: { id: 'OLD1', bp: 'BP-0001', member: 'Member1 Twicetest', kind: 'add', person: { name: 'Sipho Twicetest', relationship: 'Sibling', role: 'dependent' },
      keyedBy: 'Member', keyedByEmail: '', status: 'waiting', submittedAt: new Date() },
  });
  A.asAdmin(await adminToken(E.a)); B.asAdmin(await adminToken(E.b)); L.asAdmin(await adminToken(E.l));
  await A.call('adminRebuildRoster', { sid: SID });
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0820000001', code: '1234' })).token);
});

test('a member cannot add a person already on the list, waiting, or twice on one form; the words are kind', async () => {
  const p = (name, surname = 'Twicetest') => ({ role: 'dependent', name, surname, relationship: 'Child' });
  assert.match(await errOf(M.call('memberSaveFamily', { people: [p('zanele', 'TWICETEST')], confirm: true })),
    /^zanele TWICETEST is already on your family list\. Your next of kin is supported too, so there is no need to add them again\.$/);
  assert.match(await errOf(M.call('memberSaveFamily', { people: [p('Sipho')], confirm: true })), /^Sipho Twicetest is already on your family list, so there is no need to add them again\.$/);
  assert.match(await errOf(M.call('memberSaveFamily', { people: [p('Lerato'), p('Lerato')], confirm: true })), /^Lerato Twicetest is on this form twice\. Please add each person once\.$/);
  assert.match(await errOf(M.call('memberRequestAddPerson', { name: 'Zanele', surname: 'Twicetest', relationship: 'Child' })), /Your next of kin is supported too/);
  await M.call('memberRequestAddPerson', { name: 'Lwazi', surname: 'Twicetest', relationship: 'Grandchild' });
  assert.match(await errOf(M.call('memberRequestAddPerson', { name: 'Lwazi', surname: 'Twicetest', relationship: 'Grandchild' })), /^Lwazi Twicetest is already waiting for approval/);
  assert.match(await errOf(M.call('memberSaveFamily', { people: [p('Lwazi')], confirm: true })), /already waiting for approval/);
  assert.deepStrictEqual(await M.call('memberSaveFamily', { people: [p('Lerato')], confirm: true }), { ok: true, added: 1 });
});

test('an admin cannot add one either, a name fix cannot make a double, and an old change for a listed person is not approved', async () => {
  assert.match(await errOf(A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'add', person: { name: 'Zanele', surname: 'Twicetest', relationship: 'Child' } })),
    /already on BP-0001's family list as the next of kin\. The next of kin is covered too.*Nothing was sent\./);
  assert.match(await errOf(A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'addMany', persons: [{ name: 'Nomsa', surname: 'Twicetest', relationship: 'Child' }, { name: 'NOMSA', surname: 'twicetest', relationship: 'Child' }] })), /in this list twice/);
  assert.match(await errOf(A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'fix', personId: 's3', person: { name: 'Lerato Twicetest' } })), /The name was not changed\./);
  assert.match(await errOf(B.call('adminDecideApproval', { sid: SID, id: 'OLD1', approve: true })), /Reject this one\. Nothing was approved\./);
  await B.call('adminDecideApproval', { sid: SID, id: 'OLD1', approve: false, reason: 'Listed twice' });
});

test('Listed twice on one family list: shown with both entries, merged by two different full admins, the earlier date kept', async () => {
  const d0 = await L.call('adminDuplicates', { sid: SID });
  const x = d0.twice.find((t) => t.bp === 'BP-0001');
  assert.deepStrictEqual([x.nok.id, x.dep.id, x.sameRel, x.block, x.waiting], ['k1', 'd2', false, '', '']);
  assert.ok(!d0.pairs.some((p) => p.key === x.key), 'not also under People on two family lists');
  assert.match(d0.twice.find((t) => t.bp === 'BP-0002').block, /has a support request \(C-0002\)/);
  assert.match(await errOf(L.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'merge', keepId: 'k1', personId: 'd2', relationship: 'Child' })), /Only full admins/);
  assert.match(await errOf(A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'merge', keepId: 'k1', personId: 'd2' })), /The relationships differ \(Child as next of kin, Niece or nephew as dependant\)/);
  assert.match(await errOf(A.call('adminFamily', { sid: SID, bp: 'BP-0002', op: 'merge', keepId: 'k1', personId: 'd2', relationship: 'Child' })), /has a support request/);
  const r = await A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'merge', keepId: 'k1', personId: 'd2', relationship: 'Child' });
  assert.strictEqual(r.second, true);
  const ids0 = (await fam('BP-0001')).map((p) => p.id);
  assert.ok(['k1', 'd2'].every((id) => ids0.includes(id)), 'nothing changes until a different full admin approves');
  assert.match(await errOf(A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'merge', keepId: 'k1', personId: 'd2', relationship: 'Child' })), /already waiting/);
  assert.strictEqual((await L.call('adminDuplicates', { sid: SID })).twice.find((t) => t.bp === 'BP-0001').waiting, 'Admin A');
  assert.match(await errOf(A.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true })), /different admin/);
  assert.match(await errOf(L.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true })), /Only a full admin can approve a merge/);
  await B.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true });
  const m = await readDoc(`societies/${SID}/members/BP-0001`);
  const k = m.family.find((p) => p.id === 'k1');
  assert.ok(!m.family.some((p) => p.id === 'd2'), 'the dependant entry is gone');
  assert.deepStrictEqual([k.role, k.cell, k.relationship, k.addedAt.$date || k.addedAt], ['next-of-kin', '0821110000', 'Child', '2026-10-01T08:00:00.000Z']);
  assert.match(m.removed.find((p) => p.id === 'd2').reason, /Merged a person listed twice/);
  assert.ok(!(await L.call('adminDuplicates', { sid: SID })).twice.some((t) => t.bp === 'BP-0001'));
});

test('a merge asked for and then blocked (a support request meanwhile) is not approved', async () => {
  const r = await A.call('adminFamily', { sid: SID, bp: 'BP-0003', op: 'merge', keepId: 'k1', personId: 'd2', relationship: 'Niece or nephew' });
  const m = await readDoc(`societies/${SID}/members/BP-0003`);
  await seed({ [`societies/${SID}/members/BP-0003`]: { family: m.family.map((p) => (p.id === 'd2' ? { ...p, requestNo: 'C-0003' } : p)) } }, true);
  assert.match(await errOf(B.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true })), /has a support request \(C-0003\), so the two entries are not merged/);
  assert.strictEqual((await fam('BP-0003')).length, 2);
});

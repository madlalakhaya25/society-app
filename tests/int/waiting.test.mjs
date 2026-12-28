// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The waiting period (2.21.0) end to end: only a super admin sets the start date (a past date like 30 November 2026 is allowed, and
// it can be cleared); open support requests with a death in the wait are marked and cannot be approved, approved ones are never
// touched; the limit of 2 new people (a member is told to speak to an admin, a 3rd needs a full admin with a reason and a different
// full admin); a baby moved from a grandparent's list to a parent's list by two full admins; a name change to a different person
// goes for approval as a new person with a new date. 2.115.0: the day the wait becomes three months. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, approved } from './helpers.mjs';

const SID = newSid('wait');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, l: `l-${tag}@test.local` };
const S = client(), A = client(), B = client(), L = client(), M = client();
const DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY);
const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10);
const TODAY = saDay(Date.now()), dayAgo = (d) => saDay(Date.now() - d * DAY), dayOn = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const START = '2026-11-30';
const OLD = new Date('2026-10-01T08:00:00Z'); // before the start date
const member = (n, family, extra = {}) => ({ bp: `BP-000${n}`, name: 'Member' + n, surname: 'Waittest', cell: `082000000${n}`, status: 'active', joinedAt: new Date('2026-09-01'),
  regFee: { status: 'paid' }, popia: { version: '1' }, calls: {}, family, ...extra });
const nok = (n) => ({ id: `k${n}`, name: `Zanele${n} Waittest`, role: 'next-of-kin', relationship: 'Sibling', cell: `082111000${n}`, addedAt: OLD });
const fam = async (bp) => (await readDoc(`societies/${SID}/members/${bp}`));
const req = (no) => readDoc(`societies/${SID}/requests/${no}`);

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Wait Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '1', supportOpen: true, coverFrom: '2026-01-01', owners: [E.s] },
    [`societies/${SID}/admins/${E.s}`]: { email: E.s, name: 'Sipho Super', role: 'full', super: true, popia: { version: '1' } },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full', popia: { version: '1' } },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full', popia: { version: '1' } },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited', popia: { version: '1' } },
    // A grandparent who listed a newborn grandchild, and the baby's parent.
    [`societies/${SID}/members/BP-0001`]: member(1, [nok(1), { id: 'g1', name: 'Lwazi Waittest', role: 'dependent', relationship: 'Grandchild', addedAt: ago(5) },
      { id: 'm1', name: 'Mandla Waittest', role: 'dependent', relationship: 'Sibling', addedAt: OLD }]),
    [`societies/${SID}/members/BP-0002`]: member(2, [nok(2), { id: 't2', name: 'Thandi Waittest', role: 'dependent', relationship: 'Child', addedAt: OLD }]),
    // Two new people since the start date already: the limit is reached.
    [`societies/${SID}/members/BP-0003`]: member(3, [nok(3), { id: 's3', name: 'Lindiwe Waittest', role: 'dependent', relationship: 'Sibling', addedAt: ago(10) },
      { id: 'b3', name: 'Kagiso Waittest', role: 'dependent', relationship: 'Sibling', addedAt: ago(8) }], { familyOpenUntil: new Date(Date.now() + 5 * DAY) }),
    [`societies/${SID}/private/codes/members/BP-0003`]: { hash: await codeHash(SID, 'BP-0003', '1234') },
    // A person added 3 days ago who died yesterday: one request still open, one approved before the rule (with a contribution).
    [`societies/${SID}/members/BP-0004`]: member(4, [nok(4), { id: 'd4', name: 'Nandi Waittest', role: 'dependent', relationship: 'Sibling', addedAt: ago(3), requestNo: 'C-0001' }]),
    [`societies/${SID}/members/BP-0005`]: member(5, [nok(5), { id: 'd5', name: 'Musa Waittest', role: 'dependent', relationship: 'Sibling', addedAt: ago(3), requestNo: 'C-0002' }]),
    // A new main member (joined 4 days ago, after the start date) who died yesterday: the request is still open.
    [`societies/${SID}/members/BP-0006`]: member(6, [nok(6)], { joinedAt: ago(4), mainRequestNo: 'C-0003' }),
    [`societies/${SID}/requests/C-0003`]: { no: 'C-0003', bp: 'BP-0006', personId: 'main', person: 'Member6 Waittest', claimant: 'Zanele6 Waittest', claimantCell: '0821110006', loginCell: '0821110006',
      dateOfDeath: dayAgo(1), status: 'pending', submittedAt: new Date() },
    [`societies/${SID}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0004', personId: 'd4', person: 'Nandi Waittest', claimant: 'Member4 Waittest', claimantCell: '0820000004', loginCell: '0820000004',
      dateOfDeath: dayAgo(1), status: 'pending', submittedAt: new Date() },
    [`societies/${SID}/requests/C-0002`]: { no: 'C-0002', bp: 'BP-0005', personId: 'd5', person: 'Musa Waittest', claimant: 'Member5 Waittest', claimantCell: '0820000005', loginCell: '0820000005',
      dateOfDeath: dayAgo(1), status: 'approved', callId: 'L-0001', approvedBy: 'Admin A', approvedByEmail: E.a, approvedAt: ago(1), submittedAt: new Date() },
  });
  S.asAdmin(await adminToken(E.s)); A.asAdmin(await adminToken(E.a)); B.asAdmin(await adminToken(E.b)); L.asAdmin(await adminToken(E.l));
  await A.call('adminRebuildRoster', { sid: SID });
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0003', cell: '0820000003', code: '1234' })).token);
});

test('while the start date is not set nothing waits: a member can still add a 3rd person', async () => {
  assert.ok(!(await readDoc(`societies/${SID}`)).waitFrom);
  const r = await A.call('adminFamily', { sid: SID, bp: 'BP-0003', op: 'add', person: { name: 'Ayanda', surname: 'Waittest', relationship: 'Cousin' } });
  assert.ok(r.approvalId);
  await B.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: false, reason: 'Sent by mistake' }); // not needed for the rest
});

test('only a super admin sets the start date; 30 November 2026 (in the past) works; open requests in the wait are marked, approved ones never', async () => {
  for (const who of [A, L]) assert.match(await errOf(who.call('adminSetWaitFrom', { sid: SID, waitFrom: START })), /super admin|full admins/);
  assert.match(await errOf(S.call('adminSetWaitFrom', { sid: SID, waitFrom: '2025-12-31' })), /Choose a date from 2026-01-01/);
  assert.match(await errOf(S.call('adminSetWaitFrom', { sid: SID, waitFrom: '2026-02-30' })), /Choose a date/);
  // 2.31.0: a super admin asks; it is saved when a different full admin approves it (To do, Needs your approval).
  const asked = await S.call('adminSetWaitFrom', { sid: SID, waitFrom: START, reason: 'The owner agreed the start date on 30 Nov' });
  assert.strictEqual(asked.waiting, true);
  assert.ok(!(await readDoc(`societies/${SID}`)).waitFrom, 'nothing saved yet');
  const r = (await A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })).result;
  assert.deepStrictEqual([r.ok, r.waitFrom, r.marked], [true, START, 2]);
  const mainReq = await req('C-0003');
  assert.deepStrictEqual([mainReq.waitBlock.from, mainReq.waitBlock.listed], [dayOn(dayAgo(4), 30), dayAgo(4)], 'a new main member waits too');
  const soc = await readDoc(`societies/${SID}`);
  assert.deepStrictEqual([soc.waitFrom, soc.waitSet.by, soc.waitSet.email, soc.waitSet.was], [START, 'Sipho Super, approved by Admin A', E.s, null]);
  assert.match(await errOf(S.call('adminSetWaitFrom', { sid: SID, waitFrom: START })), /already starts on 2026-11-30/);
  const open = await req('C-0001');
  assert.deepStrictEqual([open.waitBlock.from, open.waitBlock.listed, open.status], [dayOn(dayAgo(3), 30), dayAgo(3), 'pending']);
  const done = await req('C-0002');
  assert.deepStrictEqual([done.waitBlock || null, done.status, done.callId], [null, 'approved', 'L-0001'], 'an approved request is never touched');
  // Clearing it takes the marks away; setting it again puts them back.
  assert.deepStrictEqual((await approved(S, B, 'adminSetWaitFrom', { sid: SID, waitFrom: '' })).marked, 0);
  assert.strictEqual((await req('C-0001')).waitBlock, null);
  await approved(S, A, 'adminSetWaitFrom', { sid: SID, waitFrom: START });
  assert.strictEqual((await readDoc(`societies/${SID}`)).waitSet.was, null);
  assert.ok((await req('C-0001')).waitBlock);
});

test('a new main member who died in the wait: the request cannot be approved, and the message names the date', async () => {
  const e = await errOf(A.call('adminUpdateRequest', { sid: SID, no: 'C-0003', status: 'approved', phoned: true, idNumber: '8001015009087' }));
  assert.match(e, new RegExp(`Waiting period: the main member joined on ${dayAgo(4)}, supported from ${dayOn(dayAgo(4), 30)} \\(30 days\\)`));
});

test('the same person on a second member\'s list: allowed, marked with the day of the other listing (never which member)', async () => {
  const r = await A.call('adminFamily', { sid: SID, bp: 'BP-0005', op: 'add', person: { name: 'Mandla', surname: 'Waittest', relationship: 'Cousin' } });
  await B.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true });
  const z = (await fam('BP-0005')).family.find((p) => p.name === 'Mandla Waittest');
  assert.deepStrictEqual(z.alsoOn, { since: '2026-10-01' });
  // "Not the same person" (2.19.0) takes the mark away.
  await A.call('adminNotDuplicate', { sid: SID, key: [`BP-0001:m1`, `BP-0005:${z.id}`].sort().join('~') });
  assert.strictEqual((await fam('BP-0005')).family.find((p) => p.id === z.id).alsoOn, undefined);
});

test('an open request with the death in the wait cannot be approved: a hard stop that names the date', async () => {
  const e = await errOf(A.call('adminUpdateRequest', { sid: SID, no: 'C-0001', status: 'approved', phoned: true, idNumber: '8001015009087' }));
  assert.match(e, /cannot be approved: .*Waiting period: added on \d{4}-\d\d-\d\d, supported from \d{4}-\d\d-\d\d \(30 days\)/);
  assert.strictEqual((await req('C-0001')).status, 'pending');
});

test('the limit of 2: a member is told to speak to an admin; a 3rd needs a full admin with a reason and a different full admin', async () => {
  assert.match(await errOf(M.call('memberRequestAddPerson', { name: 'Sizwe', surname: 'Waittest', relationship: 'Cousin' })),
    /^You have already added 2 new people in the last 12 months\. To add more, please speak to an admin\.$/);
  assert.match(await errOf(M.call('memberSaveFamily', { people: [{ role: 'dependent', name: 'Sizwe', surname: 'Waittest', relationship: 'Cousin' }], confirm: true })),
    /You have already added 2 new people/);
  const add = (who, reason) => who.call('adminFamily', { sid: SID, bp: 'BP-0003', op: 'add', reason, person: { name: 'Sizwe', surname: 'Waittest', relationship: 'Cousin' } });
  assert.match(await errOf(add(L)), /new person number 3 .*Only a full admin can send it/);
  assert.match(await errOf(add(A)), /Write why they are needed/);
  const r = await add(A, 'His parents passed away and he lives with the member');
  const ap = await readDoc(`societies/${SID}/approvals/${r.approvalId}`);
  assert.deepStrictEqual([ap.overLimit.n, ap.overLimit.by], [3, 'Admin A']);
  assert.match(await errOf(L.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true })), /only a full admin can approve it/);
  await B.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true });
  const added = (await fam('BP-0003')).family.find((p) => p.name === 'Sizwe Waittest');
  assert.deepStrictEqual([added.overLimit.n, added.approvedBy, added.keyedBy], [3, 'Admin B', 'Admin: Admin A']);
});

test("a baby on a grandparent's list is moved to the parent's list by two full admins, keeping where it came from", async () => {
  const born = dayAgo(10);
  const ask = (who, extra = {}) => who.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'move', personId: 'g1', toBp: 'BP-0002', relationship: 'Son', born, bornSeen: true, ...extra });
  assert.match(await errOf(ask(L)), /Only full admins can move/);
  assert.match(await errOf(ask(A, { relationship: 'Grandchild' })), /child, son, daughter or stepchild/);
  assert.match(await errOf(ask(A, { bornSeen: false })), /Tick that you saw the birth certificate/);
  assert.match(await errOf(ask(A, { toBp: 'BP-0001' })), /a different member/);
  const r = await ask(A);
  assert.strictEqual(r.second, true);
  assert.match(r.note, /supported at once on BP-0002's list/);
  assert.ok((await fam('BP-0001')).family.some((p) => p.id === 'g1'), 'nothing changes until a different full admin approves');
  assert.match(await errOf(A.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true })), /different admin/);
  assert.match(await errOf(L.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true })), /Only a full admin can approve moving/);
  await B.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true });
  const g = await fam('BP-0001'), p = await fam('BP-0002');
  assert.ok(!g.family.some((x) => x.id === 'g1'));
  const gone = g.removed.find((x) => x.id === 'g1');
  assert.deepStrictEqual([gone.reason, gone.moved], ["Moved to a parent's family list", true], 'the place is given back; no BP number on the member\'s own list');
  const baby = p.family.find((x) => x.name === 'Lwazi Waittest');
  assert.deepStrictEqual([baby.relationship, baby.born, baby.bornSeen, baby.movedFrom.bp, baby.movedFrom.id, baby.movedFrom.relationship], ['Son', born, true, 'BP-0001', 'g1', 'Grandchild']);
  assert.strictEqual(saDay(Date.parse(baby.movedFrom.addedAt.$date || baby.movedFrom.addedAt)), dayAgo(5), 'the first date is kept');
});

test('a spelling fix stays a fix; a change to a different person goes for approval as a new person with a new date', async () => {
  assert.deepStrictEqual(await A.call('adminFamily', { sid: SID, bp: 'BP-0002', op: 'fix', personId: 't2', person: { name: 'Thandiwe Waittest' } }), { ok: true });
  const t = (await fam('BP-0002')).family.find((x) => x.id === 't2');
  assert.deepStrictEqual([t.name, t.previousName], ['Thandiwe Waittest', 'Thandi Waittest']);
  const swap = (who) => who.call('adminFamily', { sid: SID, bp: 'BP-0002', op: 'fix', personId: 't2', person: { name: 'Lerato Waittest' }, reason: 'Thandiwe moved away' });
  assert.match(await errOf(swap(L)), /a different person, not a spelling fix .*Only a full admin/);
  const r = await swap(A);
  assert.strictEqual(r.second, true);
  assert.strictEqual((await fam('BP-0002')).family.find((x) => x.id === 't2').name, 'Thandiwe Waittest', 'nothing changes until approved');
  assert.match(await errOf(A.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true })), /different admin/);
  await B.call('adminDecideApproval', { sid: SID, id: r.approvalId, approve: true });
  const m = await fam('BP-0002');
  assert.ok(!m.family.some((x) => x.id === 't2'));
  const lerato = m.family.find((x) => x.name === 'Lerato Waittest');
  assert.strictEqual(saDay(Date.parse(lerato.addedAt.$date || lerato.addedAt)), TODAY, 'a new date: the 30 days start again');
  assert.match(m.removed.find((x) => x.id === 't2').reason, /^Replaced by Lerato Waittest \(a different person, not a spelling fix\): Thandiwe moved away$/);
});

test('2.115.0: three months from a day a super admin sets: today or later, a second full admin, members see the day but not who set it', async () => {
  const set = (who, wait3From) => who.call('adminSetWait3From', { sid: SID, wait3From, reason: 'The date members were told' }), soc = () => readDoc(`societies/${SID}`);
  for (const who of [A, L]) assert.match(await errOf(set(who, TODAY)), /super admin|full admins/);
  for (const bad of [dayAgo(1), '2027-02-30']) assert.match(await errOf(set(S, bad)), /Choose a date from/);
  assert.match(await errOf(set(S, '')), /no start date to clear/);
  assert.ok(!(await client().call('joinInfo', { sid: SID })).three, 'not set: nothing new for the Join page');
  const later = dayOn(TODAY, 5), asked = await set(S, later);
  assert.strictEqual(asked.waiting, true);
  assert.ok(!(await soc()).wait3From, 'nothing saved yet');
  await A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' });
  assert.deepStrictEqual([(await soc()).wait3From, (await soc()).wait3Set.email, (await soc()).waitFrom], [later, E.s, START]);
  assert.strictEqual((await client().call('joinInfo', { sid: SID })).three, later);
  const seen = (await M.call('read', { path: `societies/${SID}` })).data;
  assert.deepStrictEqual([seen.wait3From, seen.wait3Set], [later, undefined]);
  // Those who joined or were added before that day keep their 30 days.
  assert.strictEqual((await req('C-0003')).waitBlock.from, dayOn(dayAgo(4), 30));
  // Before the day it can be taken back, or set to today; once the day has come it stays.
  assert.strictEqual((await approved(S, B, 'adminSetWait3From', { sid: SID, wait3From: '' })).wait3From, null);
  await approved(S, A, 'adminSetWait3From', { sid: SID, wait3From: TODAY });
  for (const v of ['', later]) assert.match(await errOf(set(S, v)), /cannot be changed/);
});

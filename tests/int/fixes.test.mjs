// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.31.0, the checks and controls release: risky fixes need a second full admin (fixes.js, To do > Second admin). The admin who
// asks can never approve; with only the owner and one other full admin, the other one approves. A fix is turned down with a reason,
// expires after 7 days, and is never approved for the approver's own membership. Each kind is also covered where it lives
// (undo, reopen, robotundo, partcredit, closecall, superadmin, asked, waiting). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf, approved } from './helpers.mjs';

const SID = newSid('fixes');
const tag = SID.slice(-6);
// Only the owner (a super admin) and one other full admin, plus a limited admin who can do neither.
const E = { o: `o-${tag}@test.local`, x: `x-${tag}@test.local`, l: `l-${tag}@test.local` };
const O = client(), X = client(), L = client();
const member = (n, extra = {}) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Fixtest', cell: `082123800${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], ...extra });
const doc = (p) => readDoc(`societies/${SID}/${p}`);
const left = (who, bp, reason = 'Asked to leave the society on the phone') => who.call('adminMember', { sid: SID, bp, op: 'left', data: { reason } });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Fixes Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.o] },
    [`societies/${SID}/admins/${E.o}`]: { email: E.o, name: 'Owner O', role: 'full', super: true },
    // Admin X is also a member (BP-0004): never approves anything for that membership (2.29.0).
    [`societies/${SID}/admins/${E.x}`]: { email: E.x, name: 'Admin X', role: 'full', bp: 'BP-0004' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: member(1), [`societies/${SID}/members/BP-0002`]: member(2),
    [`societies/${SID}/members/BP-0003`]: member(3), [`societies/${SID}/members/BP-0004`]: member(4),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(O, E.o); await signIn(X, E.x); await signIn(L, E.l);
});

test('marking a member as left is asked, changes nothing, and the asker can never approve it', async () => {
  assert.match(await errOf(left(O, 'BP-0001', 'no')), /Please give a reason/);
  assert.match(await errOf(left(L, 'BP-0001')), /Only full admins/);
  const asked = await left(O, 'BP-0001');
  assert.deepStrictEqual([asked.waiting, asked.no], [true, 'F-0001']);
  assert.match(asked.note, /^Sent to a second admin: a different full admin approves it in To do, Second admin \(F-0001\)\. Nothing has changed yet\.$/);
  assert.strictEqual((await doc('members/BP-0001')).status, 'active');
  const f = await doc('fixes/F-0001');
  assert.deepStrictEqual([f.kind, f.status, f.bp, f.askedBy, f.askedByEmail, f.summary], ['memberLeft', 'to-check', 'BP-0001', 'Owner O', E.o, 'BP-0001: mark as left']);
  assert.ok(!JSON.stringify(f).includes('Member1'), 'numbers only, never a name');
  assert.match(await errOf(left(X, 'BP-0001')), /already waiting for a second admin \(To do, Second admin, F-0001\)/);
  assert.match(await errOf(O.call('adminFixDecide', { sid: SID, no: 'F-0001', decision: 'confirmed' })), /You asked for this yourself/);
  assert.match(await errOf(L.call('adminFixDecide', { sid: SID, no: 'F-0001', decision: 'confirmed' })), /Only full admins/);
  // Only the owner and one other full admin: the other one approves.
  const r = await X.call('adminFixDecide', { sid: SID, no: 'F-0001', decision: 'confirmed' });
  assert.deepStrictEqual([r.done, r.result], [true, { ok: true }]);
  const m = await doc('members/BP-0001');
  assert.deepStrictEqual([m.status, m.leftReason], ['left', 'Asked to leave the society on the phone']);
  const done = await doc('fixes/F-0001');
  assert.deepStrictEqual([done.status, done.decidedBy, done.decidedByEmail], ['done', 'Admin X', E.x]);
  assert.match(await errOf(X.call('adminFixDecide', { sid: SID, no: 'F-0001', decision: 'confirmed' })), /already dealt with/);
  const logs = (await listDocs(`societies/${SID}/log`)).map((l) => [l.action, l.admin]);
  for (const want of [['Asked a second admin', 'Owner O'], ['Marked as left', 'Owner O, approved by Admin X'], ['Approved a fix', 'Admin X']]) {
    assert.ok(logs.some((l) => l[0] === want[0] && l[1] === want[1]), want.join(' by '));
  }
});

test('the other way round: the other admin asks and the owner approves', async () => {
  const r = await approved(X, O, 'adminMember', { sid: SID, bp: 'BP-0002', op: 'left', data: { reason: 'Moved away, asked to leave' } });
  assert.deepStrictEqual([r, (await doc('members/BP-0002')).status], [{ ok: true }, 'left']);
});

test('turned down: needs a reason, nothing changes, and it can be asked again', async () => {
  const asked = await left(X, 'BP-0003');
  assert.match(await errOf(O.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'rejected' })), /Say why it is not accepted/);
  const r = await O.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'rejected', note: 'She paid yesterday' });
  assert.deepStrictEqual([r.done, (await doc(`fixes/${asked.no}`)).status, (await doc(`fixes/${asked.no}`)).note], [false, 'rejected', 'She paid yesterday']);
  assert.strictEqual((await doc('members/BP-0003')).status, 'active');
  assert.match(await errOf(O.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /already dealt with/);
  assert.strictEqual((await left(X, 'BP-0003')).waiting, true, 'asked again');
});

test('a fix asked more than 7 days ago is not approved: the second admin looks at the records as they are now', async () => {
  const f = (await listDocs(`societies/${SID}/fixes`)).find((x) => x.bp === 'BP-0003' && x.status === 'to-check');
  await seed({ [`societies/${SID}/fixes/${f.no}`]: { at: new Date(Date.now() - 8 * 864e5) } }, true);
  assert.match(await errOf(O.call('adminFixDecide', { sid: SID, no: f.no, decision: 'confirmed' })), /asked more than 7 days ago/);
  assert.strictEqual((await doc('members/BP-0003')).status, 'active');
  await O.call('adminFixDecide', { sid: SID, no: f.no, decision: 'rejected', note: 'Too old, ask again' });
});

test('never for the approver\'s own membership, and a fix that can no longer be made waits again with why', async () => {
  const asked = await left(O, 'BP-0004', 'Testing the own-membership rule');
  assert.match(await errOf(X.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /BP-0004 is your own membership, so you cannot confirm or approve this fix/);
  assert.strictEqual((await doc('members/BP-0004')).status, 'active');
  await X.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'rejected', note: 'My own membership' });
  // Asked, then the member was marked as left another way meanwhile: approving fails and the fix waits again.
  const again = await left(O, 'BP-0003', 'Did not pay for three months');
  await seed({ [`societies/${SID}/members/BP-0003`]: { status: 'left' } }, true);
  assert.match(await errOf(X.call('adminFixDecide', { sid: SID, no: again.no, decision: 'confirmed' })), /Already marked as left/);
  const f = await doc(`fixes/${again.no}`);
  assert.deepStrictEqual([f.status, f.lastTry.by, f.lastTry.error], ['to-check', 'Admin X', 'Already marked as left.']);
});

test('full admins read the fixes (for To do); limited admins do not', async () => {
  const full = await X.read({ parent: `societies/${SID}/fixes`, where: [['status', '==', 'to-check']] });
  assert.ok(full.docs.length >= 1);
  assert.match(await errOf(L.read({ parent: `societies/${SID}/fixes`, where: [['status', '==', 'to-check']] })), /insufficient permissions/);
});

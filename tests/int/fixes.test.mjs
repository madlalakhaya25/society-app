// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.31.0, the checks and controls release: risky fixes need a second full admin (fixes.js, To do > Needs a second admin). The admin
// who asks can never approve; with only the owner and one other full admin, the other one approves. A fix is turned down with a
// reason, expires after 7 days, and is never approved for the approver's own membership. Each kind is also covered where it lives
// (undo, reopen, robotundo, partcredit, closecall, superadmin, asked, waiting, secondadmin).
// 2.34.0 (the owner's trim): only five kinds still wait (here: the start of the waiting period); marking a member as left is one full
// admin again, and one asked before 2.34.0 is approved by any full admin, the asker included. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('fixes');
const tag = SID.slice(-6);
// Only the owner (a super admin) and one other full admin, plus a limited admin who can do neither.
const E = { o: `o-${tag}@test.local`, x: `x-${tag}@test.local`, l: `l-${tag}@test.local` };
const O = client(), X = client(), L = client();
const member = (n, extra = {}) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Fixtest', cell: `082123800${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], ...extra });
const doc = (p) => readDoc(`societies/${SID}/${p}`);
const soc = () => readDoc(`societies/${SID}`);
const left = (who, bp, reason = 'Asked to leave the society on the phone') => who.call('adminMember', { sid: SID, bp, op: 'left', data: { reason } });
const waitFrom = (who, day, reason = 'The day the rule was agreed') => who.call('adminSetWaitFrom', { sid: SID, waitFrom: day, reason });
/** A fix as it was saved before 2.34.0, when marking a member as left waited for a second admin. */
const oldLeft = (no, bp, email, name) => seed({ [`societies/${SID}/fixes/${no}`]: { no, kind: 'memberLeft', label: 'Mark a member as left', data: { bp, reason: 'Asked to leave before 2.34.0' },
  key: `memberLeft:${bp}`, summary: `${bp}: mark as left`, reason: 'Asked to leave before 2.34.0', bp, status: 'to-check', askedBy: name, askedByEmail: email, askedSuper: false, at: new Date() } });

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

test('the start of the waiting period is asked, changes nothing, and the asker can never approve it', async () => {
  const asked = await waitFrom(O, '2026-11-30');
  assert.deepStrictEqual([asked.waiting, asked.no], [true, 'F-0001']);
  assert.match(asked.note, /^Sent to a second admin: a different full admin approves it in More, Other tasks, Needs a second admin \(F-0001\)\. Nothing has changed yet\.$/);
  assert.ok(!(await soc()).waitFrom, 'nothing changed yet');
  const f = await doc('fixes/F-0001');
  assert.deepStrictEqual([f.kind, f.status, f.askedBy, f.askedByEmail, f.summary], ['waitFrom', 'to-check', 'Owner O', E.o, 'Start of the waiting period: none to 2026-11-30']);
  assert.match(await errOf(waitFrom(O, '2026-12-01')), /already waiting for a second admin \(More, Other tasks, Needs a second admin, F-0001\)/);
  assert.match(await errOf(O.call('adminFixDecide', { sid: SID, no: 'F-0001', decision: 'confirmed' })), /You asked for this yourself/);
  assert.match(await errOf(L.call('adminFixDecide', { sid: SID, no: 'F-0001', decision: 'confirmed' })), /Only full admins/);
  assert.ok(!(await soc()).waitFrom);
  // Only the owner and one other full admin: the other one approves.
  const r = await X.call('adminFixDecide', { sid: SID, no: 'F-0001', decision: 'confirmed' });
  assert.strictEqual(r.done, true);
  assert.strictEqual((await soc()).waitFrom, '2026-11-30');
  const done = await doc('fixes/F-0001');
  assert.deepStrictEqual([done.status, done.decidedBy, done.decidedByEmail], ['done', 'Admin X', E.x]);
  assert.match(await errOf(X.call('adminFixDecide', { sid: SID, no: 'F-0001', decision: 'confirmed' })), /already dealt with/);
  const logs = (await listDocs(`societies/${SID}/log`)).map((l) => [l.action, l.admin]);
  for (const want of [['Asked a second admin', 'Owner O'], ['Set the start of the waiting period', 'Owner O, approved by Admin X'], ['Approved a fix', 'Admin X']]) {
    assert.ok(logs.some((l) => l[0] === want[0] && l[1] === want[1]), want.join(' by '));
  }
});

test('turned down: needs a reason, nothing changes, and it can be asked again', async () => {
  const asked = await waitFrom(O, '');
  assert.match(await errOf(X.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'rejected' })), /Say why it is not accepted/);
  const r = await X.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'rejected', note: 'The owner agreed the date' });
  assert.deepStrictEqual([r.done, (await doc(`fixes/${asked.no}`)).status, (await doc(`fixes/${asked.no}`)).note], [false, 'rejected', 'The owner agreed the date']);
  assert.strictEqual((await soc()).waitFrom, '2026-11-30');
  assert.match(await errOf(X.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /already dealt with/);
  assert.strictEqual((await waitFrom(O, '')).waiting, true, 'asked again');
});

test('a fix asked more than 7 days ago is not approved: the second admin looks at the records as they are now', async () => {
  const f = (await listDocs(`societies/${SID}/fixes`)).find((x) => x.kind === 'waitFrom' && x.status === 'to-check');
  await seed({ [`societies/${SID}/fixes/${f.no}`]: { at: new Date(Date.now() - 8 * 864e5) } }, true);
  assert.match(await errOf(X.call('adminFixDecide', { sid: SID, no: f.no, decision: 'confirmed' })), /asked more than 7 days ago/);
  assert.strictEqual((await soc()).waitFrom, '2026-11-30');
  await X.call('adminFixDecide', { sid: SID, no: f.no, decision: 'rejected', note: 'Too old, ask again' });
});

test('2.34.0: marking a member as left is one full admin with a reason, at once; never their own membership', async () => {
  assert.match(await errOf(left(O, 'BP-0001', 'no')), /Please give a reason/);
  assert.match(await errOf(left(L, 'BP-0001')), /Only full admins/);
  const r = await left(O, 'BP-0001');
  assert.deepStrictEqual(r, { ok: true });
  const m = await doc('members/BP-0001');
  assert.deepStrictEqual([m.status, m.leftReason], ['left', 'Asked to leave the society on the phone']);
  assert.ok(!(await listDocs(`societies/${SID}/fixes`)).some((f) => f.bp === 'BP-0001'), 'nothing waits for a second admin');
  const logs = (await listDocs(`societies/${SID}/log`)).map((l) => [l.action, l.admin]);
  assert.ok(logs.some((l) => l[0] === 'Marked as left' && l[1] === 'Owner O'));
  assert.match(await errOf(left(X, 'BP-0004')), /BP-0004 is your own membership/);
  assert.strictEqual((await doc('members/BP-0004')).status, 'active');
});

test('2.34.0: marking as left asked before 2.34.0 is approved by any full admin, the asker included; the button points at it meanwhile', async () => {
  await oldLeft('F-0090', 'BP-0002', E.x, 'Admin X');
  assert.match(await errOf(left(O, 'BP-0002')), /already asked before and is waiting in More, Other tasks \(F-0090\)/);
  assert.strictEqual((await doc('members/BP-0002')).status, 'active');
  const r = await X.call('adminFixDecide', { sid: SID, no: 'F-0090', decision: 'confirmed' });
  assert.deepStrictEqual([r.done, r.result], [true, { ok: true }]);
  assert.deepStrictEqual([(await doc('members/BP-0002')).status, (await doc('fixes/F-0090')).status], ['left', 'done']);
  const logs = (await listDocs(`societies/${SID}/log`)).map((l) => [l.action, l.admin]);
  assert.ok(logs.some((l) => l[0] === 'Marked as left' && l[1] === 'Admin X'), 'the asker\'s own name, no "approved by"');
});

test('never for the approver\'s own membership, and a fix that can no longer be made waits again with why', async () => {
  await oldLeft('F-0091', 'BP-0004', E.o, 'Owner O');
  assert.match(await errOf(X.call('adminFixDecide', { sid: SID, no: 'F-0091', decision: 'confirmed' })), /BP-0004 is your own membership, so you cannot confirm or approve this fix/);
  assert.strictEqual((await doc('members/BP-0004')).status, 'active');
  await X.call('adminFixDecide', { sid: SID, no: 'F-0091', decision: 'rejected', note: 'My own membership' });
  // Asked, then the member was marked as left another way meanwhile: approving fails and the fix waits again.
  await oldLeft('F-0092', 'BP-0003', E.o, 'Owner O');
  await seed({ [`societies/${SID}/members/BP-0003`]: { status: 'left' } }, true);
  assert.match(await errOf(X.call('adminFixDecide', { sid: SID, no: 'F-0092', decision: 'confirmed' })), /Already marked as left/);
  const f = await doc('fixes/F-0092');
  assert.deepStrictEqual([f.status, f.lastTry.by, f.lastTry.error], ['to-check', 'Admin X', 'Already marked as left.']);
});

test('full admins read the fixes (for To do); limited admins do not', async () => {
  const full = await X.read({ parent: `societies/${SID}/fixes`, where: [['status', '==', 'to-check']] });
  assert.ok(full.docs.length >= 1);
  assert.match(await errOf(L.read({ parent: `societies/${SID}/fixes`, where: [['status', '==', 'to-check']] })), /insufficient permissions/);
});

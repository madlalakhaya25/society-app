// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.65.0, on the real database: a save writes only what changed, and the hold check writes nothing when nothing is due and skips a
// run when nothing changed. After every kind of member change (a hold, a payment confirmed, a family addition, a new member, one moved
// off the waiting list, one marked as left, a name change) the roster and the society's counts are exactly what rebuilding them from
// the member documents gives. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, versionsOf, newSid, adminToken } from './helpers.mjs';
import { decode } from '../../supabase/functions/api/lib/store.js';
import * as roster from '../../supabase/functions/api/lib/roster.js';

const SID = newSid('srvwrites');
const S = `societies/${SID}`;
const A = client(), C = client();
const tag = SID.slice(-6);
const EMAIL = { a: `a-${tag}@test.local`, c: `c-${tag}@test.local` };
const D = 864e5, H = 36e5, NOW = Date.now();
const member = (bp, extra) => ({ bp, name: 'Made', surname: `Writes${bp.slice(-1)}`, cell: `082123000${bp.slice(-1)}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [{ id: 'p1', name: 'Kin Writes', role: 'next-of-kin', relationship: 'Mother', addedAt: new Date('2026-10-01') }], ...extra });
const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); return who.call('adminActivate', {}); };
const M = (bp) => `${S}/members/${bp}`, R = `${S}/stats/roster`, HC = `${S}/private/holdcheck`;
const WATCH = [S, R, M('BP-0001'), M('BP-0002'), M('BP-0003'), M('BP-0004')];

/** The roster and the counts are exactly what rebuilding them from the member documents gives. */
async function exact(what) {
  const fromMembers = (await listDocs(`${S}/members`)).map((m) => roster.entry(decode(m))).sort((a, b) => (a.bp < b.bp ? -1 : 1));
  assert.deepStrictEqual((await readDoc(R)).list, fromMembers, `${what}: the roster`);
  const { at, ...counts } = (await readDoc(S)).counts;
  assert.deepStrictEqual(counts, roster.counts(fromMembers), `${what}: the counts`);
}
/** Put the hold check's last run 31 minutes back, so signing in runs it again (at most every 30 minutes). */
const sinceLastRun = async () => seed({ [HC]: { at: new Date(Date.now() - 31 * 60e3) } }, true);

test.before(async () => {
  await seed({
    [S]: { name: 'Server Writes Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11' },
    [`${S}/admins/${EMAIL.a}`]: { email: EMAIL.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${EMAIL.c}`]: { email: EMAIL.c, name: 'Admin C', role: 'full' },
    // Open one day, 4 days still to pay: nothing is due.
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: true, person: 'Gogo Writes', amount: 75, openedAt: new Date(NOW - D), due: new Date(NOW + 4 * D) },
    [M('BP-0001')]: member('BP-0001'), [M('BP-0002')]: member('BP-0002'), [M('BP-0003')]: member('BP-0003'),
    [M('BP-0004')]: member('BP-0004', { status: 'waiting' }),
    [`${S}/private/counters`]: { nextBp: 4 },
  });
});

test('nothing due: the hold check writes no member, roster or society, and the next run is skipped', async () => {
  await signIn(A, EMAIL.a); await A.call('adminAcceptPopia', { sid: SID, agree: true });
  await signIn(C, EMAIL.c); await C.call('adminAcceptPopia', { sid: SID, agree: true });
  await A.call('adminRebuildRoster', { sid: SID });
  await exact('start');
  const v0 = await versionsOf(WATCH);
  assert.strictEqual((await A.call('adminRunHoldCheck', { sid: SID })).onHold, 0);
  await sinceLastRun();
  await signIn(A, EMAIL.a); // the society changed since the last run (the roster was rebuilt): a full run, which keeps its stamp
  const first = await readDoc(HC);
  assert.ok(first.stamp && first.full, 'a full run keeps its stamp');
  assert.strictEqual(Date.parse(first.next.$date), NOW + 4 * D, 'the next time anything falls due: L-0001\'s pay-by time');
  await sinceLastRun();
  await signIn(A, EMAIL.a); // nothing changed since: skipped
  const second = await readDoc(HC);
  assert.deepStrictEqual(second.full, first.full, 'skipped: no full run');
  assert.notDeepStrictEqual(second.at, first.at, 'but the run is noted');
  assert.deepStrictEqual(await versionsOf(WATCH), v0, 'no member, roster or society was written');
});

test('a contribution falls due: the next run is in full and puts on hold who has not paid', async () => {
  await seed({ [`${S}/calls/L-0001`]: { openedAt: new Date(NOW - 6 * D), due: new Date(NOW - H) } }, true);
  const before = await readDoc(HC);
  await sinceLastRun();
  await signIn(A, EMAIL.a);
  assert.notDeepStrictEqual((await readDoc(HC)).full, before.full, 'a record changed: a full run');
  for (const bp of ['BP-0001', 'BP-0002', 'BP-0003']) assert.strictEqual((await readDoc(M(bp))).onHold.callId, 'L-0001', bp);
  assert.ok(!(await readDoc(M('BP-0004'))).onHold, 'on the waiting list: does not owe it');
  await exact('holds');
});

test('the roster and counts stay exact after every kind of member change, and only what changed is written', async () => {
  // A payment confirmed: the hold ends.
  const { payNo } = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0001', items: ['L-0001'], amount: 75, paidOn: new Date(NOW).toISOString().slice(0, 10), method: 'Cash to an admin' });
  await C.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' });
  assert.ok(!(await readDoc(M('BP-0001'))).onHold);
  await exact('payment confirmed');
  // A family addition, approved by a different admin.
  const { approvalId } = await A.call('adminFamily', { sid: SID, bp: 'BP-0002', op: 'add', person: { name: 'Ayanda', surname: 'Writes', relationship: 'Daughter' } });
  await C.call('adminDecideApproval', { sid: SID, id: approvalId, approve: true });
  assert.strictEqual((await readDoc(M('BP-0002'))).family.length, 2);
  await exact('family added');
  // A name change: the member and the roster are written; the counts do not change, so the society document is not.
  const v = await versionsOf([S, R, M('BP-0002')]);
  await A.call('adminMember', { sid: SID, bp: 'BP-0002', op: 'details', data: { name: 'Made Thandi', surname: 'Writes2', cell: '0821230002' } });
  const w = await versionsOf([S, R, M('BP-0002')]);
  assert.deepStrictEqual([w[M('BP-0002')] - v[M('BP-0002')], w[R] - v[R], w[S] - v[S]], [1, 1, 0], 'member and roster once, society not at all');
  await exact('name changed');
  // Moved off the waiting list, a new member, one marked as left: the counts change, and are right.
  await A.call('adminMember', { sid: SID, bp: 'BP-0004', op: 'activate' });
  await exact('activated');
  const added = await A.call('adminAddMember', { sid: SID, name: 'Newly', surname: 'Joined', cell: '0827770000' });
  assert.strictEqual(added.status, 'active');
  await exact('joined');
  await A.call('adminMember', { sid: SID, bp: 'BP-0003', op: 'left', data: { reason: 'Moved away (made up)' } });
  assert.strictEqual((await readDoc(M('BP-0003'))).status, 'left');
  await exact('left');
  const counts = (await readDoc(S)).counts;
  assert.deepStrictEqual([counts.active, counts.waiting], [4, 0]);
});

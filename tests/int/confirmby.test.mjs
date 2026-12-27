// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.103.0, "Who confirms payments" and a deputy (the owner's yes of 27 Dec 2026), against the real api: while only super admins confirm,
// another full admin is refused on every way a payment becomes confirmed (To do, a top-up, Approvals, a restore), and still records,
// rejects and pays a family. The owner makes a full admin a deputy: 48 hours, any full admin can stop it, payouts go on, and Claude keeps
// working for the owner. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, approved, bankIt } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { SUPER_ONLY } from '../../supabase/functions/api/lib/confirmby.js';

const SID = newSid('confirmby'), tag = SID.slice(-6), H = 36e5, now = Date.now();
// The owner sorts last by email: a deputy must not become the admin Claude works for.
const E = { o: `z-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, l: `l-${tag}@test.local` };
const O = client(), A = client(), B = client(), L = client(), R = client(), M = client();
const CELL = '0821234101';
const member = (n, extra = {}) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Confirmtest', cell: `082123410${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, credit: 0, family: [], ...extra });
const wait = (no, bp, extra = {}) => ({ no, bp, amount: 75, items: ['ADV1'], status: 'to-check', paidOn: '2026-12-10', method: 'EFT', receivedAt: new Date(now - 5 * H), ...extra });
const doc = (p) => readDoc(`societies/${SID}${p ? `/${p}` : ''}`);
const decide = (who, no, decision = 'confirmed', extra = {}) => who.call('adminDecidePayment', { sid: SID, no, decision, ...extra });
const only = async (p, what) => assert.strictEqual(await errOf(p), SUPER_ONLY, what);

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Confirm Test', regFee: 65, levy: 75, payout: 2000, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.o],
      payoutApprovers: [{ email: E.o, name: 'Owner O' }, { email: E.a, name: 'Admin A' }, { email: E.b, name: 'Admin B' }] },
    [`societies/${SID}/admins/${E.o}`]: { email: E.o, name: 'Owner O', role: 'full', super: true },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited' },
    ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`societies/${SID}/members/BP-000${n}`, member(n, n <= 3 ? { calls: { 'L-0001': 'paid' } } : {})])),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '4821') },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 750, open: true, person: 'Late Person', requestNo: 'C-0001', openedAt: new Date(now - 24 * H), due: new Date(now + 96 * H) },
    [`societies/${SID}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', person: 'Late Person', status: 'approved', callId: 'L-0001', approvedBy: 'Admin A', approvedByEmail: E.a },
    [`societies/${SID}/payments/P-0001`]: wait('P-0001', 'BP-0004'), [`societies/${SID}/payments/P-0002`]: wait('P-0002', 'BP-0005'),
    // A restore: P-0012 was undone as the same money as P-0011, on one R150 line.
    [`societies/${SID}/payments/P-0011`]: wait('P-0011', 'BP-0006', { status: 'confirmed', decidedBy: 'Admin A', applied: { paid: [], credit: 75, short: {}, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } } }),
    [`societies/${SID}/payments/P-0012`]: wait('P-0012', 'BP-0006', { status: 'confirmed', decidedBy: 'Admin A', recordedBy: E.b, applied: { paid: [], credit: 75, short: {}, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } } }),
    [`societies/${SID}/members/BP-0006`]: member(6, { credit: 150 }),
    ...Object.fromEntries(['P-0011', 'P-0012'].map((no) => [`societies/${SID}/ledger/pay-${no}`, { id: `pay-${no}`, dir: 'in', kind: 'payment', amount: 75, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 }, day: '2026-12-10', ref: no, bp: 'BP-0006', method: 'EFT', note: '', by: 'Admin A', byEmail: E.a, at: new Date(now - 4 * H) }])),
    [`societies/${SID}/deposits/dep-1`]: { id: 'dep-1', date: '2026-12-10', desc: 'MADE UP BANK LINE', amount: 150, status: 'assigned', bp: 'BP-0006', payNo: 'P-0011' },
    // A top-up of R25 on a confirmed R50, asked by Admin A from Claude's suggestion.
    [`societies/${SID}/payments/P-0021`]: wait('P-0021', 'BP-0007', { amount: 50, status: 'confirmed', decidedBy: 'Admin A', applied: { paid: [], credit: 50, short: {}, parts: { reg: 0, contrib: 0, ahead: 50, extra: 0 } } }),
    [`societies/${SID}/payments/P-0022`]: wait('P-0022', 'BP-0007', { amount: 25, recordedBy: E.a, topUpOf: 'P-0021', topUp: { of: 'P-0021', total: 75, by: 'Admin A', byEmail: E.a, suggestedBy: 'Claude for Owner', suggestedByEmail: E.o } }),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(O, E.o); await signIn(A, E.a); await signIn(B, E.b); await signIn(L, E.l);
  R.asRobot(LOCAL_TEST_KEY);
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: CELL, code: '4821' })).token);
  await approved(A, B, 'adminUndoPayment', { sid: SID, no: 'P-0012', reason: 'Same slip as P-0011', pair: 'P-0011' });
});

test('the switch: only a super admin, with a reason, and only after it said what would get stuck; never Claude; members never see it', async () => {
  const set = (who, x) => who.call('adminSetConfirmBy', { sid: SID, to: 'super', reason: 'While we fix the records', ...x });
  assert.match(await errOf(set(A)), /Only a super admin can do this/);
  assert.match(await errOf(set(L)), /Only full admins/);
  assert.match(await errOf(set(R, { known: true })), /Claude \(the robot\) cannot do this/);
  assert.match(await errOf(set(O, { reason: '' })), /Say why/);
  assert.match(await errOf(set(O)), /Owner O is the only super admin/);
  assert.deepStrictEqual(await set(O, { known: true }), { ok: true, to: 'super' });
  assert.strictEqual((await doc()).confirmBy, 'super');
  const seen = (await M.read({ path: `societies/${SID}` })).data;
  assert.ok(seen.name && !('confirmBy' in seen) && !('confirmBySet' in seen));
});

test('every way a payment becomes confirmed is refused for another full admin; recording and rejecting still work', async () => {
  await only(decide(B, 'P-0001'), 'To do, and "Confirm the N on the statement" (the same call for each)');
  await only(decide(B, 'P-0022'), 'a top-up');
  const row = (await B.call('adminApprovals', { sid: SID })).rows.find((x) => x.key === 'tuw:P-0022');
  assert.deepStrictEqual([row.mayConfirm, row.tick], [SUPER_ONLY, ''], 'Approvals');
  const asked = await O.call('adminRestorePayment', { sid: SID, no: 'P-0012', reason: 'One R150 line, both are real' });
  await only(A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' }), 'a restore');
  assert.deepStrictEqual([(await doc('payments/P-0001')).status, (await doc('payments/P-0022')).status, (await doc('payments/P-0012')).status, (await doc(`fixes/${asked.no}`)).status], ['to-check', 'to-check', 'undone', 'to-check']);
  assert.match(await errOf(decide(L, 'P-0001')), /Only full admins/);
  assert.match(await errOf(decide(R, 'P-0001')), /Claude \(the robot\) cannot do this/);
  // Recording and rejecting: as before.
  const r = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0008', amount: 75, paidOn: '2026-12-12' });
  assert.strictEqual((await doc(`payments/${r.payNo}`)).status, 'to-check');
  await only(decide(B, r.payNo));
  await decide(B, 'P-0002', 'rejected');
  assert.strictEqual((await doc('payments/P-0002')).status, 'rejected');
  // The super admin confirms it.
  await decide(O, r.payNo);
  assert.strictEqual((await doc(`payments/${r.payNo}`)).status, 'confirmed');
});

test('a family is paid as before while it is on, also while a deputy waits', async () => {
  const w = await O.call('adminSetDeputy', { sid: SID, email: E.b, on: true });
  assert.ok(w.waiting && w.applyAtMs - Date.now() > 47 * H);
  assert.ok(!(await doc(`admins/${E.b}`)).super, 'not before the 48 hours');
  await only(decide(B, 'P-0001'));
  const P = { sid: SID, no: 'C-0001' };
  await bankIt(SID, 'L-0001', { bps: ['BP-0001', 'BP-0002', 'BP-0003'], amount: 750 });
  const { version } = await A.call('adminPayoutPrepare', { ...P, amount: 1500, paidTo: 'Member One', account: 'Bank 12345678' });
  await A.call('adminPayoutApprove', { ...P, version });
  assert.strictEqual((await B.call('adminPayoutApprove', { ...P, version })).agreed, true);
  await B.call('adminPayoutPaid', { ...P, bankRef: 'TEST PAY 1' });
  assert.strictEqual((await doc('requests/C-0001')).paidSoFar, 1500);
});

test('a deputy: only the owner, never a limited admin or Claude; any full admin stops it; after 48 hours it is made', async () => {
  const set = (who, email, on = true) => who.call('adminSetDeputy', { sid: SID, email, on });
  assert.match(await errOf(set(A, E.b)), /Only the society owner/);
  assert.match(await errOf(set(R, E.b)), /Claude \(the robot\) cannot do this/);
  assert.match(await errOf(set(O, E.l)), /Only a full admin can be a deputy/);
  assert.match(await errOf(set(O, E.o, false)), /You are the owner/);
  await A.call('adminStopChange', { sid: SID, id: (await doc()).pendingChange.id });
  assert.strictEqual((await doc()).pendingChange, null);
  await set(O, E.b);
  const { pendingChange } = await doc();
  await seed({ [`societies/${SID}`]: { pendingChange: { ...pendingChange, applyAtMs: Date.now() - 1000 } } }, true);
  await A.call('adminActivate', {});
  const me = (await B.call('adminActivate', {})).societies.find((x) => x.sid === SID);
  assert.deepStrictEqual([me.super, me.owner], [true, false]);
  // The deputy confirms now, and is still not an owner.
  await decide(B, 'P-0001');
  assert.strictEqual((await doc('payments/P-0001')).status, 'confirmed');
  assert.match(await errOf(B.call('adminSetAdmin', { sid: SID, email: E.a, name: 'Admin A', role: 'limited' })), /Only the society owner/);
  assert.match(await errOf(set(B, E.a)), /Only the society owner/);
  // Claude still works for the owner: the deputy confirms what Claude recorded, the owner does not.
  const c = await R.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0005', amount: 75, date: '2026-12-14', line: '14/12/2026 MADE UP LINE 75.00' });
  const no = c.payNo || c.no;
  assert.strictEqual((await doc(`payments/${no}`)).recordedBy, E.o);
  assert.match(await errOf(decide(O, no)), /Claude recorded this payment for you/);
});

test('stopped at once; limited takes super off; switched off, any full admin confirms again', async () => {
  await O.call('adminSetDeputy', { sid: SID, email: E.b, on: false });
  assert.strictEqual((await doc(`admins/${E.b}`)).super, false);
  const r = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0009', amount: 75, paidOn: '2026-12-20' });
  await only(decide(B, r.payNo));
  await seed({ [`societies/${SID}/admins/${E.b}`]: { super: true, deputy: { by: 'Owner O' } } }, true);
  await O.call('adminSetAdmin', { sid: SID, email: E.b, name: 'Admin B', role: 'limited' });
  const b = await doc(`admins/${E.b}`);
  assert.deepStrictEqual([b.role, b.super, b.deputy], ['limited', false, null]);
  await seed({ [`societies/${SID}/admins/${E.b}`]: { role: 'full' } }, true);
  await O.call('adminSetConfirmBy', { sid: SID, to: 'two' });
  await decide(B, r.payNo);
  assert.strictEqual((await doc(`payments/${r.payNo}`)).status, 'confirmed');
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.89.0, "Super admin confirms alone" (the owner's decision of 26 Dec 2026), against the real api: off by default, only a super admin
// switches it, never Claude; while it is on a super admin confirms alone what they recorded, everyone else still needs a second admin;
// a payment recorded twice is undone by the super admin at once; other money and paying back credit too; each is marked on the record and in
// the log. It cannot be switched on before the super admin's own BP number is filled in (or they state they are not a member). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('alone');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, b: `b-${tag}@test.local`, l: `l-${tag}@test.local` };
const S = client(), B = client(), L = client(), R = client(), M = client();
const CELL = '0821239001', WORDS = /confirmed alone by a super admin/;
const member = (n, extra = {}) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Alonetest', cell: `082123900${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, credit: 0, family: [], ...extra });
const conf = (no, extra = {}) => ({ no, bp: 'BP-0003', amount: 75, items: ['L-0001'], paidOn: '2026-12-03', method: 'EFT', status: 'confirmed', decidedBy: 'Admin B', decidedAt: new Date(),
  receivedAt: new Date(Date.now() - 864e5), applied: { paid: ['L-0001'], credit: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } }, ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Alone Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.s, E.b] },
    [`societies/${SID}/admins/${E.s}`]: { email: E.s, name: 'Sipho Super', role: 'full', super: true },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited', super: true }, // a limited admin is never super
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'New Person', openedAt: new Date('2026-11-30'), due: new Date(Date.now() + 5 * 864e5) },
    [`societies/${SID}/members/BP-0001`]: member(1),
    [`societies/${SID}/members/BP-0002`]: member(2),
    // P-0032 is the same bank line as P-0031 recorded again and confirmed, so it became R75 credit.
    [`societies/${SID}/members/BP-0003`]: member(3, { calls: { 'L-0001': 'paid' }, credit: 75 }),
    [`societies/${SID}/members/BP-0004`]: member(4, { status: 'left', leftAt: new Date('2026-12-01'), calls: { 'L-0001': 'paid' }, credit: 75 }),
    [`societies/${SID}/members/BP-0005`]: member(5), // the super admin's own membership
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '4821') },
    [`societies/${SID}/payments/P-0031`]: conf('P-0031'),
    [`societies/${SID}/payments/P-0032`]: conf('P-0032', { items: ['ADV1'], receivedAt: new Date(Date.now() - 36e5), applied: { paid: [], credit: 75, short: {}, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } } }),
    [`societies/${SID}/ledger/pay-P-0032`]: { id: 'pay-P-0032', dir: 'in', kind: 'payment', amount: 75, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 }, day: '2026-12-03', ref: 'P-0032', bp: 'BP-0003', method: 'EFT', note: '', by: 'Admin B', at: new Date() },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(S, E.s); await signIn(B, E.b); await signIn(L, E.l);
  R.asRobot(LOCAL_TEST_KEY);
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: CELL, code: '4821' })).token);
});

const doc = (p) => readDoc(`societies/${SID}/${p}`);
const logged = async () => (await B.read({ parent: `societies/${SID}/log` })).docs.map((d) => d.data);
const set = (who, on, reason = 'The third admin is away and I check each one myself') => who.call('adminSetSuperAlone', { sid: SID, on, reason });

test('off by default: a super admin cannot confirm what they recorded; only a super admin switches it, never Claude, and with a reason', async () => {
  const r = await S.call('adminRecordCash', { sid: SID, bp: 'BP-0001', amount: 75, paidOn: '2026-12-05' });
  assert.match(await errOf(S.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' })), /You recorded this cash yourself/);
  assert.match(await errOf(set(B, true)), /Only a super admin/);
  assert.match(await errOf(set(L, true)), /Only full admins/);
  assert.match(await errOf(set(R, true)), /Claude \(the robot\) cannot do this/);
  assert.match(await errOf(set(S, true, '')), /Say why/);
  // Their own membership first: the app must know it, or "never your own membership" protects nothing.
  assert.match(await errOf(set(S, true)), /Fill in your own BP number first/);
  assert.strictEqual((await S.call('adminSetAdmin', { sid: SID, email: E.s, name: 'Sipho Super', role: 'full', bp: 'BP-0005' })).bp, 'BP-0005');
  const me = (await S.call('adminActivate', {})).societies.find((x) => x.sid === SID);
  assert.deepStrictEqual([me.bp, me.notMember, me.super], ['BP-0005', false, true]);
  assert.match(await errOf(S.call('adminSetSuperAlone', { sid: SID, on: true, reason: 'balancing', notMember: true })), /so you are a member/);
  assert.deepStrictEqual(await set(S, true), { ok: true, on: true });
  // On: the same press goes through, kept on the payment and in the log.
  await S.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' });
  const p = await doc(`payments/${r.payNo}`);
  assert.deepStrictEqual([p.status, p.decidedBy, p.alone.by, p.alone.byEmail], ['confirmed', 'Sipho Super', 'Sipho Super', E.s]);
  const lines = await logged();
  assert.ok(lines.some((l) => l.action === 'Super admin confirms alone' && l.admin === 'Sipho Super'));
  assert.ok(lines.some((l) => WORDS.test(l.details) && l.details.includes(r.payNo)));
});

test('while it is on, every other admin still needs a second admin, and Claude confirms nothing', async () => {
  const r = await B.call('adminRecordCash', { sid: SID, bp: 'BP-0002', amount: 75, paidOn: '2026-12-05' });
  assert.match(await errOf(B.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' })), /You recorded this cash yourself/);
  assert.match(await errOf(R.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' })), /Claude \(the robot\) cannot do this/);
  // The super admin confirms it as any second admin does: no rule was lifted, so it is not marked.
  await S.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' });
  const p = await doc(`payments/${r.payNo}`);
  assert.deepStrictEqual([p.status, p.alone], ['confirmed', undefined]);
});

test('a payment recorded twice: another admin only accepts it, the super admin undoes it alone, and it is marked', async () => {
  await R.call('adminRobotSuggestUndo', { sid: SID, no: 'P-0032', copyOf: 'P-0031', line: { date: '2026-12-03', amount: 75, bal: 1234.5 }, reason: 'Same bank line as P-0031 (3 Dec R75)' });
  assert.deepStrictEqual((await B.call('adminDoubles', { sid: SID })).copies.map((x) => x.step), ['accept']);
  assert.deepStrictEqual((await S.call('adminDoubles', { sid: SID })).copies.map((x) => [x.step, x.alone]), [['undo', true]]);
  const r = await S.call('adminUndoRobotCopies', { sid: SID, nos: ['P-0032'], expect: { 'P-0032': { step: 'undo', copyOf: 'P-0031', acceptedAt: 0 } } });
  assert.deepStrictEqual([r.done, r.failed], [['P-0032'], []]);
  const p = await doc('payments/P-0032');
  assert.deepStrictEqual([p.status, p.undoneBy, p.undoneAlone.by], ['undone', 'Sipho Super', 'Sipho Super']);
  assert.strictEqual((await doc('members/BP-0003')).credit, 0);
  assert.ok((await logged()).some((l) => WORDS.test(l.details) && l.details.includes('P-0032')));
});

test('other money and paying back credit: the super admin records and confirms alone, marked; never for their own membership', async () => {
  const { no } = await S.call('adminOtherAdd', { sid: SID, dir: 'out', amount: 7.5, day: '2026-12-08', reason: 'Bank charges', bankRef: 'FEE 1' });
  assert.deepStrictEqual((await S.call('adminLedger', { sid: SID })).waiting.map((x) => [x.no, x.mine, x.own]), [[no, false, true]]);
  await S.call('adminOtherDecide', { sid: SID, no, decision: 'confirmed' });
  const o = await doc(`others/${no}`);
  assert.deepStrictEqual([o.status, o.alone.byEmail], ['confirmed', E.s]);
  const n2 = (await B.call('adminOtherAdd', { sid: SID, dir: 'in', amount: 10, day: '2026-12-08', reason: 'Interest', bankRef: 'INT 1' })).no;
  assert.match(await errOf(B.call('adminOtherDecide', { sid: SID, no: n2, decision: 'confirmed' })), /You recorded this yourself/);
  await S.call('adminRefundPrepare', { sid: SID, bp: 'BP-0004', account: 'M Four, Bank, 0000' });
  await S.call('adminRefundPaid', { sid: SID, bp: 'BP-0004', bankRef: 'REF123' });
  const m = await doc('members/BP-0004');
  assert.deepStrictEqual([m.credit, m.refund.alone.by], [0, 'Sipho Super']);
  assert.match(await errOf(S.call('adminRefundPrepare', { sid: SID, bp: 'BP-0005', account: 'Own, Bank, 0000' })), /your own membership/);
  const lines = await logged();
  assert.ok(lines.some((l) => WORDS.test(l.details) && l.details.includes(no)) && lines.some((l) => WORDS.test(l.details) && l.details.includes('BP-0004')));
});

test('the BP number cleared while it is on: two admins again for them, until a different owner lets it go and they state they are not a member', async () => {
  const admin = (bp) => S.call('adminSetAdmin', { sid: SID, email: E.s, name: 'Sipho Super', role: 'full', bp });
  await admin('');
  const r = await S.call('adminRecordCash', { sid: SID, bp: 'BP-0001', amount: 150, paidOn: '2026-12-07', allowDup: true });
  const yes = () => S.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' });
  assert.match(await errOf(yes()), /You recorded this cash yourself/);
  const state = () => S.call('adminSetSuperAlone', { sid: SID, on: true, reason: 'I am not a member', notMember: true });
  assert.match(await errOf(state()), /You had a BP number here before/);
  assert.match(await errOf(S.call('adminRefundPrepare', { sid: SID, bp: 'BP-0005', account: 'Own, Bank, 0000' })), /your own membership/);
  await B.call('adminSetAdmin', { sid: SID, email: E.s, name: 'Sipho Super', role: 'full', bp: '' });
  assert.deepStrictEqual(await state(), { ok: true, on: true });
  assert.strictEqual((await doc(`admins/${E.s}`)).notMember.by, 'Sipho Super');
  await yes();
  assert.strictEqual((await doc(`payments/${r.payNo}`)).alone.by, 'Sipho Super');
  await admin('BP-0005'); // a member after all: the statement is gone
  assert.ok(!(await doc(`admins/${E.s}`)).notMember);
});

test('a member never sees the setting; switched off, it takes two admins again', async () => {
  const soc = await M.read({ path: `societies/${SID}` });
  assert.ok(soc.exists && !('superAlone' in soc.data));
  await set(S, false, '');
  const r = await S.call('adminRecordCash', { sid: SID, bp: 'BP-0002', amount: 150, paidOn: '2026-12-06', allowDup: true });
  assert.match(await errOf(S.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' })), /You recorded this cash yourself/);
});

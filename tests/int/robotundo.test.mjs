// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.22.0, "the robot prepares, a person approves in one tap": Claude (the robot) suggests undoing a CONFIRMED payment that is a
// copy (adminRobotSuggestUndo); two different full admins undo the ticked ones (adminUndoRobotCopies; 2.89.0: the first press accepts,
// another admin's press undoes with the normal undo), or one dismisses it (adminRobotUndoDismiss). The robot can never undo. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('robotundo');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, b: `b-${tag}@test.local`, l: `l-${tag}@test.local` };
const S = client(), B = client(), L = client(), R = client(), M = client();
const CELL = '0821239001';
const LINE = { date: '2026-12-03', amount: 75, bal: 1234.5 };
const member = (n, extra = {}) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Copytest', cell: `082123900${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: { 'L-0001': 'paid' }, credit: 75, family: [], ...extra });
const conf = (no, bp, extra = {}) => ({ no, bp, amount: 75, items: ['L-0001'], paidOn: '2026-12-03', method: 'EFT', status: 'confirmed', decidedBy: 'Admin B', decidedAt: new Date(),
  receivedAt: new Date(Date.now() - 864e5), applied: { paid: ['L-0001'], credit: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } }, ...extra });
const copy = (no, bp) => conf(no, bp, { items: ['ADV1'], receivedAt: new Date(Date.now() - 36e5), applied: { paid: [], credit: 75, short: {}, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } } });
const entry = (no, bp, parts) => ({ id: `pay-${no}`, dir: 'in', kind: 'payment', amount: 75, parts, day: '2026-12-03', ref: no, bp, method: 'EFT', note: '', by: 'Admin B', at: new Date() });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Robot Undo Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.s] },
    [`societies/${SID}/admins/${E.s}`]: { email: E.s, name: 'Sipho Super', role: 'full', super: true },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited' },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'New Person', openedAt: new Date('2026-11-30'), due: new Date(Date.now() + 5 * 864e5) },
    // Each member: P-…1 paid L-0001; P-…2 is the same bank line recorded again and confirmed, so it became R75 credit.
    [`societies/${SID}/members/BP-0001`]: member(1),
    [`societies/${SID}/members/BP-0002`]: member(2),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '4821') },
    [`societies/${SID}/payments/P-0011`]: conf('P-0011', 'BP-0001'),
    [`societies/${SID}/payments/P-0012`]: copy('P-0012', 'BP-0001'),
    [`societies/${SID}/payments/P-0021`]: conf('P-0021', 'BP-0002'),
    [`societies/${SID}/payments/P-0022`]: copy('P-0022', 'BP-0002'),
    [`societies/${SID}/payments/P-0030`]: { no: 'P-0030', bp: 'BP-0001', amount: 75, items: ['ADV1'], status: 'to-check', paidOn: '2026-12-03', receivedAt: new Date() },
    [`societies/${SID}/ledger/pay-P-0012`]: entry('P-0012', 'BP-0001', { reg: 0, contrib: 0, ahead: 75, extra: 0 }),
    [`societies/${SID}/ledger/pay-P-0022`]: entry('P-0022', 'BP-0002', { reg: 0, contrib: 0, ahead: 75, extra: 0 }),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(S, E.s); await signIn(B, E.b); await signIn(L, E.l);
  R.asRobot(LOCAL_TEST_KEY);
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: CELL, code: '4821' })).token);
});

const doc = (p) => readDoc(`societies/${SID}/${p}`);
const suggest = (no, copyOf, extra = {}) => R.call('adminRobotSuggestUndo', { sid: SID, no, copyOf, line: LINE, reason: `Same bank line as ${copyOf} (3 Dec R75)`, ...extra });

test('the robot suggests undoing a confirmed copy: nothing about the payment, the money or the member changes', async () => {
  const before = await doc('payments/P-0012');
  assert.deepStrictEqual(await suggest('P-0012', 'P-0011'), { ok: true, no: 'P-0012', copyOf: 'P-0011', again: false });
  const p = await doc('payments/P-0012');
  assert.deepStrictEqual([p.status, p.amount, p.items, p.applied], [before.status, before.amount, before.items, before.applied]);
  assert.deepStrictEqual([p.robotUndo.copyOf, p.robotUndo.line, p.robotUndo.by, p.robotUndo.robot], ['P-0011', LINE, 'Claude for Sipho', true]);
  const m = await doc('members/BP-0001');
  assert.deepStrictEqual([m.credit, m.calls], [75, { 'L-0001': 'paid' }]);
  assert.ok(!(await doc('ledger/pay-P-0012-undo').catch(() => null)), 'no money taken out');
  // Refused: a payment waiting for a check, and a copy of another member's payment.
  assert.match(await errOf(suggest('P-0030', 'P-0011')), /only a confirmed payment can be undone as a copy/);
  assert.match(await errOf(suggest('P-0022', 'P-0011')), /different members/);
});

test('the robot can never undo, one at a time or from the list; limited admins cannot either; members never see the suggestion', async () => {
  for (const [fn, data] of [['adminUndoPayment', { no: 'P-0012', reason: 'same money', pair: 'P-0011' }], ['adminUndoRobotCopies', { nos: ['P-0012'] }], ['adminRobotUndoDismiss', { no: 'P-0012' }]]) {
    assert.match(await errOf(R.call(fn, { sid: SID, ...data })), /Claude \(the robot\) cannot do this/, fn);
  }
  assert.match(await errOf(L.call('adminUndoRobotCopies', { sid: SID, nos: ['P-0012'] })), /Only full admins/);
  assert.match(await errOf(L.call('adminRobotUndoDismiss', { sid: SID, no: 'P-0012' })), /Only full admins/);
  assert.strictEqual((await doc('payments/P-0012')).status, 'confirmed');
  const mine = await M.read({ path: `societies/${SID}/payments/P-0012` });
  assert.ok(mine.exists && !('robotUndo' in mine.data), 'admins only');
});

test('two different full admins undo a copy (2.89.0): the first press accepts it, another admin\'s press undoes it', async () => {
  await suggest('P-0022', 'P-0021');
  const list = await B.call('adminDoubles', { sid: SID });
  assert.deepStrictEqual(list.copies.map((x) => [x.no, x.copyOf, x.block, x.step, x.notYou]), [['P-0012', 'P-0011', '', 'accept', ''], ['P-0022', 'P-0021', '', 'accept', '']]);
  const dry = await B.call('adminUndoRobotCopies', { sid: SID, nos: ['P-0012', 'P-0030'], dryRun: true });
  assert.deepStrictEqual(dry.results.map((r) => [r.no, r.ok, r.took, r.owes]), [['P-0012', true, 75, []], ['P-0030', false, undefined, undefined]]);
  assert.strictEqual((await doc('payments/P-0012')).status, 'confirmed', 'the dry run saves nothing');
  // Claude itself can never undo them.
  assert.match(await errOf(R.call('adminUndoRobotCopies', { sid: SID, nos: ['P-0012'] })), /Claude \(the robot\) cannot do this/);
  // The owner's press accepts it: nothing is undone, and a second press by the same admin is refused (a super admin too: the setting is off).
  const one = await S.call('adminUndoRobotCopies', { sid: SID, nos: ['P-0012'] });
  assert.deepStrictEqual([one.accepted, one.done, one.failed], [['P-0012'], [], []]);
  const kept = await doc('payments/P-0012');
  assert.deepStrictEqual([kept.status, kept.robotUndo.accepted.by], ['confirmed', 'Sipho Super']);
  assert.strictEqual((await doc('members/BP-0001')).credit, 75);
  const again = await S.call('adminUndoRobotCopies', { sid: SID, nos: ['P-0012'] });
  assert.deepStrictEqual([again.done, again.accepted || [], again.failed], [[], [], ['P-0012']]);
  assert.match(again.results[0].error, /You accepted P-0012\. A different full admin must confirm it/);
  assert.strictEqual((await doc('payments/P-0012')).status, 'confirmed');
  // Another full admin undoes it. P-0030 has no suggestion, so it is reported and only P-0012 is undone.
  const r = await B.call('adminUndoRobotCopies', { sid: SID, nos: ['P-0030', 'P-0012'] });
  assert.deepStrictEqual([!!r.waiting, r.done, r.failed], [false, ['P-0012'], ['P-0030']]);
  assert.match(r.results[0].error, /no suggestion to undo it/);
  const p = await doc('payments/P-0012');
  assert.deepStrictEqual([p.status, p.undoneBy, p.undoneByEmail, p.undonePair, p.undoneReason, p.undoneAlone], ['undone', 'Admin B', E.b, 'P-0011', 'Same bank line as P-0011 (3 Dec R75)', undefined]);
  assert.strictEqual((await doc('members/BP-0001')).credit, 0);
  assert.strictEqual((await doc('ledger/pay-P-0012-undo')).amount, -75);
  assert.strictEqual((await doc('doubleChecks/P-0011+P-0012')).decision, 'undone');
  assert.deepStrictEqual((await B.call('adminDoubles', { sid: SID })).copies.map((x) => x.no), ['P-0022']);
});

test('dismissing a suggestion undoes nothing, and the robot cannot suggest it again', async () => {
  assert.deepStrictEqual(await S.call('adminRobotUndoDismiss', { sid: SID, no: 'P-0022', note: 'Two real payments' }), { ok: true, no: 'P-0022' });
  const p = await doc('payments/P-0022');
  assert.deepStrictEqual([p.status, p.robotUndo.dismissed.by], ['confirmed', 'Sipho Super']);
  assert.strictEqual((await doc('members/BP-0002')).credit, 75);
  assert.deepStrictEqual((await B.call('adminDoubles', { sid: SID })).copies, []);
  assert.match(await errOf(suggest('P-0022', 'P-0021')), /already said P-0022 is not to be undone/);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.72.3 (the owner: Claude's "seen in the bank" marks must not count until a person confirms them). Claude's mark (seenOnStatement
// with robot: true) counts nowhere (the payout cap, the nightly bank list, the money check) until a full admin taps "Yes, seen in the
// bank" (adminSeenDecide). A person's own mark counts as before. Claude may not decide its own marks. All data is invented.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { bankedFor, seenIn, seenCounts, seenPending } from '../../supabase/functions/api/lib/banked.js';
import { notSeenInBank } from '../../supabase/functions/api/lib/nightcheck.js';
import { adminMarkSeen, adminSeenDecide, adminSeenPending, adminWaitingMoney } from '../../supabase/functions/api/lib/money.js';
import { ROBOT_ACTIONS } from '../../supabase/functions/api/lib/robot.js';
import { memDb } from './memdb.mjs';

const SID = 'demo', S = `societies/${SID}`;
const A = 'a@test.local', B = 'b@test.local', C = 'c@test.local', L = 'l@test.local';
const ROBOT_MARK = { at: new Date('2026-12-06T08:00:00Z'), from: '2026-12-01', to: '2026-12-05', by: 'Claude for Owner Person', robot: true };
const PERSON_MARK = { at: new Date('2026-12-06T08:00:00Z'), from: '2026-12-01', to: '2026-12-05', by: 'Admin B' };
const pay = (no, bp, more) => ({ no, bp, amount: 75, status: 'confirmed', paidOn: '2026-12-02', method: 'EFT', items: ['L-0005'], applied: { paid: ['L-0005'] }, ...more });
const member = (bp) => ({ bp, calls: { 'L-0005': 'paid' } });

/* ---------- the rule (pure) ---------- */

test("a person's mark counts; Claude's counts only once a full admin confirmed it", () => {
  assert.strictEqual(seenCounts(PERSON_MARK), true);
  assert.strictEqual(seenCounts(ROBOT_MARK), false);
  assert.strictEqual(seenCounts({ ...ROBOT_MARK, ok: { by: 'Admin B', at: new Date() } }), true);
  assert.strictEqual(seenCounts({ ...ROBOT_MARK, ok: {} }), false, 'a confirmation must say who');
  for (const none of [null, undefined, false]) assert.strictEqual(seenCounts(none), false);
  assert.deepStrictEqual([seenPending(ROBOT_MARK), seenPending(PERSON_MARK), seenPending({ ...ROBOT_MARK, ok: { by: 'Admin B' } }), seenPending(null)], [true, false, false, false]);
});

test("the payout cap: Claude's mark alone is not banked; an admin's confirmation makes it count; an admin's own mark counts as before", () => {
  const members = [member('BP-0201'), member('BP-0202')];
  const capOf = (m1, m2) => bankedFor({ callId: 'L-0005', amount: 75, members, payments: [pay('P-0021', 'BP-0201', { seenOnStatement: m1 }), pay('P-0022', 'BP-0202', { seenOnStatement: m2 })], lineNos: new Set() });
  const robotOnly = capOf(ROBOT_MARK, ROBOT_MARK);
  assert.deepStrictEqual([robotOnly.collected, robotOnly.banked, robotOnly.notSeen, robotOnly.unseen], [150, 0, 150, ['P-0021', 'P-0022']]);
  const oneOk = capOf({ ...ROBOT_MARK, ok: { by: 'Admin B', at: new Date() } }, ROBOT_MARK);
  assert.deepStrictEqual([oneOk.banked, oneOk.unseen], [75, ['P-0022']]);
  assert.strictEqual(capOf(PERSON_MARK, PERSON_MARK).banked, 150, "a person's mark, as before");
  // Money paid ahead from a payment Claude alone marked is not banked either (creditUse reads the same seenIn).
  assert.strictEqual(seenIn([pay('P-0030', 'BP-0203', { seenOnStatement: ROBOT_MARK })], new Set())('P-0030'), false);
  assert.strictEqual(seenIn([pay('P-0030', 'BP-0203', { seenOnStatement: ROBOT_MARK })], new Set(['P-0030']))('P-0030'), true, 'a bank line still counts');
});

test("the nightly bank list keeps a payment Claude alone marked, until a person confirms it", () => {
  const d = (mark) => ({ payments: [pay('P-0041', 'BP-0301', { seenOnStatement: mark })], deposits: [], statementLines: [], statements: [{ from: '2026-12-01', to: '2026-12-05' }] });
  const now = Date.parse('2026-12-20T08:00:00Z');
  assert.deepStrictEqual(notSeenInBank(d(ROBOT_MARK), now).payments.map((p) => p.no), ['P-0041']);
  assert.deepStrictEqual(notSeenInBank(d({ ...ROBOT_MARK, ok: { by: 'Admin B' } }), now).payments, []);
  assert.deepStrictEqual(notSeenInBank(d(PERSON_MARK), now).payments, []);
});

/* ---------- the calls, with the in-memory store ---------- */

function world() {
  return {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' },
    [`${S}/admins/${A}`]: { email: A, name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${C}`]: { email: C, name: 'Admin C', role: 'full', bp: 'BP-0405', popia: { version: '2' } },
    [`${S}/admins/${L}`]: { email: L, name: 'Limited L', role: 'limited', popia: { version: '2' } },
    [`${S}/payments/P-0051`]: pay('P-0051', 'BP-0401', { seenOnStatement: ROBOT_MARK }),
    [`${S}/payments/P-0052`]: pay('P-0052', 'BP-0402', { status: 'to-check', seenOnStatement: ROBOT_MARK }),
    [`${S}/payments/P-0053`]: pay('P-0053', 'BP-0403', { seenOnStatement: PERSON_MARK }),
    [`${S}/payments/P-0054`]: pay('P-0054', 'BP-0404'),
  };
}
let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: 'robot:claude' } }, data: { sid: SID, ...data } });
const P = (no) => docs[`${S}/payments/${no}`];
const logs = () => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/log/`)).map(([, v]) => v);
test.beforeEach(() => { docs = world(); env.db = memDb(docs); });

test('Claude can never confirm or list its own marks (refused, nothing changed); limited admins neither', async () => {
  assert.ok(!ROBOT_ACTIONS.has('adminSeenDecide') && !ROBOT_ACTIONS.has('adminSeenPending'));
  const before = structuredClone(P('P-0051'));
  await assert.rejects(adminSeenDecide(robot({ no: 'P-0051', seen: true })), { code: 'permission-denied', message: /Claude \(the robot\) cannot do this/ });
  await assert.rejects(adminSeenPending(robot({})), { code: 'permission-denied' });
  await assert.rejects(adminSeenDecide(as(L, { no: 'P-0051', seen: true })), { code: 'permission-denied' });
  assert.deepStrictEqual(P('P-0051'), before);
  assert.strictEqual(logs().length, 0);
});

test("the list of Claude's marks waiting for a person: numbers only, oldest first", async () => {
  const r = await adminSeenPending(as(B, {}));
  assert.deepStrictEqual(r.list.map((x) => [x.no, x.status, x.from, x.to]), [['P-0051', 'confirmed', '2026-12-01', '2026-12-05'], ['P-0052', 'to-check', '2026-12-01', '2026-12-05']]);
  assert.deepStrictEqual(Object.keys(r.list[0]).sort(), ['amount', 'bp', 'from', 'method', 'no', 'paidOn', 'status', 'to']);
});

test('"Yes, seen in the bank" on a waiting payment: one full admin (the payment still needs its own check); decided once', async () => {
  const r = await adminSeenDecide(as(A, { no: 'P-0052', seen: true }));
  assert.deepStrictEqual([r.ok, r.seen, r.step, r.counts, r.from, r.to], [true, true, 'confirmed', true, '2026-12-01', '2026-12-05']);
  const m = P('P-0052').seenOnStatement;
  assert.deepStrictEqual([m.robot, m.by, m.from, m.ok.by, m.ok.email], [true, 'Claude for Owner Person', '2026-12-01', 'Owner Person', A], "Claude's mark is kept, with who said yes");
  assert.ok(seenCounts(m));
  assert.deepStrictEqual(logs().map((l) => [l.action, l.details, l.admin]), [["Confirmed Claude's mark: seen in the bank", 'P-0052, statement 2026-12-01 to 2026-12-05', 'Owner Person']]);
  // Decided once: again, or on a person's own mark, or with no mark, is refused.
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0052', seen: false })), /no mark from Claude waiting for a person/);
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0053', seen: true, step: 'accept' })), /no mark from Claude waiting for a person/);
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0054', seen: true, step: 'accept' })), /no mark from Claude waiting for a person/);
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0051' })), /Say whether it is in the bank/);
  await assert.rejects(adminSeenDecide(as(A, { no: 'nonsense', seen: true })), /Unknown payment/);
});

/* ---------- 2.92.6: the owner's decision of 26 Dec 2026, "Claude's seen marks need a second admin" ---------- */

test("a confirmed payment: one full admin accepts Claude's mark, a different full admin confirms it; only the confirm makes it count", async () => {
  // A Yes without the step, or the wrong step, is refused and changes nothing.
  await assert.rejects(adminSeenDecide(as(B, { no: 'P-0051', seen: true })), /accepts Claude's mark first, then a different full admin confirms it/);
  await assert.rejects(adminSeenDecide(as(B, { no: 'P-0051', seen: true, step: 'confirm' })), /accepts Claude's mark first/);
  assert.ok(!P('P-0051').seenOnStatement.accepted && !P('P-0051').seenOnStatement.ok);
  // The admin Claude works for may accept (like Claude's proposals).
  const r1 = await adminSeenDecide(as(A, { no: 'P-0051', seen: true, step: 'accept' }));
  assert.deepStrictEqual([r1.step, r1.counts], ['accepted', false]);
  let m = P('P-0051').seenOnStatement;
  assert.deepStrictEqual([m.accepted.by, m.accepted.email, !!m.ok], ['Owner Person', A, false]);
  assert.ok(seenPending(m) && !seenCounts(m), 'accepted is not seen: it does not count yet');
  assert.deepStrictEqual(notSeenInBank({ payments: [P('P-0051')], deposits: [], statementLines: [], statements: [{ from: '2026-12-01', to: '2026-12-05' }] }, Date.parse('2026-12-20T08:00:00Z')).payments.map((p) => p.no), ['P-0051']);
  await assert.rejects(adminSeenDecide(as(B, { no: 'P-0051', seen: true, step: 'accept' })), /already accepted Claude's mark/);
  // Who accepted cannot confirm; nor can the admin Claude works for (here the same person).
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0051', seen: true, step: 'confirm' })), /You accepted Claude's mark on P-0051. A different full admin must confirm it/);
  assert.ok(!P('P-0051').seenOnStatement.ok);
  const r2 = await adminSeenDecide(as(B, { no: 'P-0051', seen: true, step: 'confirm' }));
  assert.deepStrictEqual([r2.step, r2.counts], ['confirmed', true]);
  m = P('P-0051').seenOnStatement;
  assert.deepStrictEqual([m.accepted.email, m.ok.email, !!m.ok.alone], [A, B, false]);
  assert.ok(seenCounts(m));
  assert.deepStrictEqual(logs().map((l) => [l.action, l.details, l.admin]), [
    ["Accepted Claude's mark: seen in the bank", 'P-0051, statement 2026-12-01 to 2026-12-05. A different full admin confirms it', 'Owner Person'],
    ["Confirmed Claude's mark: seen in the bank", 'P-0051, statement 2026-12-01 to 2026-12-05, accepted by Owner Person', 'Admin B']]);
});

test("the admin Claude works for never confirms; never your own membership; Claude and limited admins never; Not seen is one admin", async () => {
  await adminSeenDecide(as(B, { no: 'P-0051', seen: true, step: 'accept' }));
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0051', seen: true, step: 'confirm' })), /Claude works for you, so you can accept its marks but never confirm them/);
  await assert.rejects(adminSeenDecide(robot({ no: 'P-0051', seen: true, step: 'confirm' })), { code: 'permission-denied' });
  await assert.rejects(adminSeenDecide(as(L, { no: 'P-0051', seen: true, step: 'confirm' })), { code: 'permission-denied' });
  assert.ok(!P('P-0051').seenOnStatement.ok);
  // Admin C's own membership is BP-0405: neither step.
  docs[`${S}/payments/P-0055`] = pay('P-0055', 'BP-0405', { seenOnStatement: ROBOT_MARK });
  await assert.rejects(adminSeenDecide(as(C, { no: 'P-0055', seen: true, step: 'accept' })), /about your own membership/);
  await adminSeenDecide(as(B, { no: 'P-0055', seen: true, step: 'accept' }));
  await assert.rejects(adminSeenDecide(as(C, { no: 'P-0055', seen: true, step: 'confirm' })), /about your own membership/);
  // A different full admin confirms P-0051.
  await adminSeenDecide(as(C, { no: 'P-0051', seen: true, step: 'confirm' }));
  assert.ok(seenCounts(P('P-0051').seenOnStatement));
  // Not seen: one full admin, also after an accept.
  await adminSeenDecide(as(B, { no: 'P-0055', seen: false }));
  assert.deepStrictEqual([P('P-0055').seenOnStatement, P('P-0055').seenNot.by], [null, 'Admin B']);
});

/* ---------- 2.92.9: the owner's decision of 26 Dec 2026, "seen marks always need a second admin", and the review of #364 ---------- */

test('"Super admin confirms alone" (on) changes nothing for seen marks: who accepted, and the admin Claude works for, never confirm', async () => {
  docs[S].superAlone = { on: true, by: 'Owner Person', at: new Date() };
  docs[`${S}/admins/${A}`].bp = 'BP-0499'; // A: the super admin Claude works for (the first super admin by email)
  docs[`${S}/admins/d@test.local`] = { email: 'd@test.local', name: 'Super D', role: 'full', super: true, bp: 'BP-0498', popia: { version: '2' } };
  const D = 'd@test.local';
  // The super admin who accepted cannot confirm, also while the setting is on.
  await adminSeenDecide(as(A, { no: 'P-0051', seen: true, step: 'accept' }));
  assert.strictEqual(logs()[0].details, 'P-0051, statement 2026-12-01 to 2026-12-05. A different full admin confirms it', 'never "a super admin" alone');
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0051', seen: true, step: 'confirm' })), /You accepted Claude's mark on P-0051. A different full admin must confirm it/);
  assert.ok(!P('P-0051').seenOnStatement.ok && !seenCounts(P('P-0051').seenOnStatement), 'refused: nothing changed, it does not count');
  // A super admin Claude does not work for, who accepted it: refused too.
  docs[`${S}/payments/P-0056`] = pay('P-0056', 'BP-0406', { seenOnStatement: ROBOT_MARK });
  await adminSeenDecide(as(D, { no: 'P-0056', seen: true, step: 'accept' }));
  await assert.rejects(adminSeenDecide(as(D, { no: 'P-0056', seen: true, step: 'confirm' })), /You accepted Claude's mark on P-0056/);
  // The super admin Claude works for, who did not accept it: refused too.
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0056', seen: true, step: 'confirm' })), /Claude works for you, so you can accept its marks but never confirm them/);
  assert.ok(!P('P-0056').seenOnStatement.ok);
  // Approvals says the same to them, and puts it with others.
  const w = (await adminWaitingMoney(as(A, {}))).seen.find((x) => x.no === 'P-0056');
  assert.deepStrictEqual([w.step, w.mine, w.block], ['confirm', true, 'Claude works for you, so you can accept its marks but never confirm them. A different full admin confirms P-0056.']);
  // A different full admin confirms: two people, never kept as alone, no "confirmed alone" in the log.
  await adminSeenDecide(as(B, { no: 'P-0056', seen: true, step: 'confirm' }));
  const m = P('P-0056').seenOnStatement;
  assert.deepStrictEqual([m.accepted.email, m.ok.email, 'alone' in m.ok], [D, B, false]);
  assert.ok(seenCounts(m));
  assert.ok(logs().every((l) => !/confirmed alone by a super admin/.test(l.details)));
  // Never their own membership.
  docs[`${S}/payments/P-0057`] = pay('P-0057', 'BP-0499', { seenOnStatement: ROBOT_MARK });
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0057', seen: true, step: 'accept' })), /about your own membership/);
});

test('a payment still waiting for a check: one admin says Yes, but never about their own membership (the review of #364)', async () => {
  docs[`${S}/payments/P-0058`] = pay('P-0058', 'BP-0405', { status: 'to-check', seenOnStatement: ROBOT_MARK }); // Admin C's own membership
  const w = (await adminWaitingMoney(as(C, {}))).seen.find((x) => x.no === 'P-0058');
  assert.deepStrictEqual([w.step, w.mine, w.block], ['one', true, 'P-0058 is about your own membership. A different admin must deal with it.']);
  await assert.rejects(adminSeenDecide(as(C, { no: 'P-0058', seen: true })), /P-0058 is about your own membership/);
  await assert.rejects(adminSeenDecide(as(C, { no: 'P-0058', seen: true, step: 'accept' })), /about your own membership/, 'whatever step is sent');
  assert.ok(seenPending(P('P-0058').seenOnStatement), 'nothing changed');
  assert.ok(!(await adminWaitingMoney(as(B, {}))).seen.find((x) => x.no === 'P-0058').mine);
  await adminSeenDecide(as(B, { no: 'P-0058', seen: true }));
  assert.deepStrictEqual([P('P-0058').seenOnStatement.ok.email, seenCounts(P('P-0058').seenOnStatement)], [B, true]);
});

test('a mark accepted on a confirmed payment that is undone and re-opened: who accepted it, and the admin Claude works for, never give the Yes (the review of #364)', async () => {
  await adminSeenDecide(as(B, { no: 'P-0051', seen: true, step: 'accept' }));
  // The payment is undone and re-opened: it waits for a check again. Nothing on the way takes Claude's mark or its accept off.
  docs[`${S}/payments/P-0051`] = { ...P('P-0051'), status: 'to-check' };
  const w = (await adminWaitingMoney(as(B, {}))).seen.find((x) => x.no === 'P-0051');
  assert.deepStrictEqual([w.step, w.acceptedBy, w.mine, w.block], ['one', 'Admin B', true, "You accepted Claude's mark on P-0051. A different full admin must confirm it."]);
  await assert.rejects(adminSeenDecide(as(B, { no: 'P-0051', seen: true })), /You accepted Claude's mark on P-0051/);
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0051', seen: true })), /Claude works for you/);
  docs[S].superAlone = { on: true, by: 'Owner Person', at: new Date() };
  docs[`${S}/admins/${A}`].bp = 'BP-0499';
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0051', seen: true })), /Claude works for you/, 'also while "Super admin confirms alone" is on');
  assert.ok(!P('P-0051').seenOnStatement.ok);
  // A different full admin, not the admin Claude works for, gives the Yes.
  assert.strictEqual((await adminWaitingMoney(as(C, {}))).seen.find((x) => x.no === 'P-0051').mine, undefined);
  await adminSeenDecide(as(C, { no: 'P-0051', seen: true }));
  const m = P('P-0051').seenOnStatement;
  assert.deepStrictEqual([m.accepted.email, m.ok.email], [B, C]);
  assert.strictEqual(logs().at(-1).details, 'P-0051, statement 2026-12-01 to 2026-12-05, accepted by Admin B');
});

test("a person cannot mark it seen instead (refused since 2.92.4); marks confirmed before this release still count", async () => {
  const before = structuredClone(P('P-0051').seenOnStatement);
  await assert.rejects(adminMarkSeen(as(B, { nos: ['P-0051'], from: '2026-12-01', to: '2026-12-05' })), /taken away with "Save this check"/);
  assert.deepStrictEqual(P('P-0051').seenOnStatement, before);
  assert.ok(!seenCounts(P('P-0051').seenOnStatement));
  assert.ok(seenCounts({ ...ROBOT_MARK, ok: { by: 'Admin B', email: B, at: new Date('2026-12-10T08:00:00Z') } }), 'ok.by counts, as before');
});

test('"Not seen" takes the mark off, is logged, and Claude does not mark that payment again (a person cannot mark it either, since 2.92.4)', async () => {
  await adminSeenDecide(as(B, { no: 'P-0051', seen: false }));
  assert.strictEqual(P('P-0051').seenOnStatement, null);
  assert.deepStrictEqual([P('P-0051').seenNot.by, P('P-0051').seenNot.from], ['Admin B', '2026-12-01']);
  assert.deepStrictEqual(logs().map((l) => [l.action, l.details]), [["Claude's mark taken off: not seen in the bank", 'P-0051, statement 2026-12-01 to 2026-12-05']]);
  assert.strictEqual((await adminMarkSeen(robot({ nos: ['P-0051', 'P-0054'], from: '2026-12-01', to: '2026-12-05' }))).marked, 1, 'only P-0054');
  assert.strictEqual(P('P-0051').seenOnStatement, null);
  assert.ok(seenPending(P('P-0054').seenOnStatement), "Claude's new mark waits for a person");
  // 2.92.4: "Save this check" was removed (the owner's decision): a person's mark is refused, and nothing changes. A tie is the proof now.
  await assert.rejects(adminMarkSeen(as(B, { nos: ['P-0051', 'P-0054'], from: '2026-12-01', to: '2026-12-05' })), /taken away with "Save this check"/);
  assert.strictEqual(P('P-0051').seenOnStatement, null);
  assert.ok(seenPending(P('P-0054').seenOnStatement), "Claude's mark still waits for a person's Yes");
});

/* ---------- 2.92.6: what waits for a yes outside the inbox, for Approvals' rows ---------- */

test("Approvals' rows: Claude's seen marks and other money waiting, read for full admins only; who recorded it cannot confirm it", async () => {
  const other = (no, by, more) => ({ no, dir: 'out', amount: 40, day: '2026-12-03', reason: 'Bank charges', bankRef: 'FEE', status: 'to-check', recordedBy: by === A ? 'Owner Person' : 'Admin B', recordedByEmail: by, ...more });
  docs[`${S}/others/M-0003`] = other('M-0003', B);
  docs[`${S}/others/M-0004`] = other('M-0004', A, { dir: 'in', amount: 120, reason: 'Printing paid back' });
  docs[`${S}/others/M-0002`] = other('M-0002', B, { status: 'confirmed' });
  assert.ok(!ROBOT_ACTIONS.has('adminWaitingMoney'));
  await assert.rejects(adminWaitingMoney(robot({})), { code: 'permission-denied' });
  await assert.rejects(adminWaitingMoney(as(L, {})), { code: 'permission-denied' });
  const r = await adminWaitingMoney(as(B, {}));
  assert.deepStrictEqual(r.seen.map(({ step, acceptedBy, block, mine, ...x }) => x), (await adminSeenPending(as(B, {}))).list, 'the same marks as the old list, read with one filtered query');
  assert.deepStrictEqual(r.others.map((o) => [o.no, o.dir, o.amount, !!o.mine]), [['M-0003', 'out', 40, true], ['M-0004', 'in', 120, false]], 'only money still waiting');
  assert.deepStrictEqual(r.counts, { seen: 2, others: 1, mine: 1 });
  // Nothing is changed by reading, and no log line is written.
  assert.strictEqual(logs().length, 0);
  assert.strictEqual(docs[`${S}/others/M-0003`].status, 'to-check');
  // Each mark says its step; who cannot take it says why (2.92.6). Once decided, a mark is no longer listed.
  assert.deepStrictEqual(r.seen.map((x) => [x.no, x.step, !!x.mine]), [['P-0051', 'accept', false], ['P-0052', 'one', false]]);
  await adminSeenDecide(as(B, { no: 'P-0051', seen: true, step: 'accept' }));
  const w = await adminWaitingMoney(as(B, {}));
  assert.deepStrictEqual([w.seen[0].step, w.seen[0].acceptedBy, w.seen[0].mine, w.seen[0].block], ['confirm', 'Admin B', true, "You accepted Claude's mark on P-0051. A different full admin must confirm it."]);
  assert.deepStrictEqual(w.counts, { seen: 1, others: 1, mine: 2 });
  assert.ok(!(await adminWaitingMoney(as(C, {}))).seen[0].mine, 'a different full admin confirms it');
  await adminSeenDecide(as(C, { no: 'P-0051', seen: true, step: 'confirm' }));
  assert.deepStrictEqual((await adminWaitingMoney(as(A, {}))).seen.map((x) => x.no), ['P-0052']);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.72.3 (the owner: Claude's "seen in the bank" marks must not count until a person confirms them). Claude's mark (seenOnStatement
// with robot: true) counts nowhere (the payout cap, the nightly bank list, the money check) until a full admin taps "Yes, seen in the
// bank" (adminSeenDecide). A person's own mark counts as before. Claude may not decide its own marks. All data is invented.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { bankedFor, seenIn, seenCounts, seenPending } from '../../supabase/functions/api/lib/banked.js';
import { notSeenInBank } from '../../supabase/functions/api/lib/nightcheck.js';
import { adminMarkSeen, adminSeenDecide, adminSeenPending } from '../../supabase/functions/api/lib/money.js';
import { ROBOT_ACTIONS } from '../../supabase/functions/api/lib/robot.js';
import { memDb } from './memdb.mjs';

const SID = 'demo', S = `societies/${SID}`;
const A = 'a@test.local', B = 'b@test.local', L = 'l@test.local';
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

test('"Yes, seen in the bank": any full admin; the mark then counts and the confirmation is logged', async () => {
  const r = await adminSeenDecide(as(B, { no: 'P-0051', seen: true }));
  assert.deepStrictEqual([r.ok, r.seen, r.from, r.to], [true, true, '2026-12-01', '2026-12-05']);
  const m = P('P-0051').seenOnStatement;
  assert.deepStrictEqual([m.robot, m.by, m.from, m.ok.by, m.ok.email], [true, 'Claude for Owner Person', '2026-12-01', 'Admin B', B], "Claude's mark is kept, with who confirmed it");
  assert.ok(seenCounts(m));
  // The owner Claude works for may confirm too: Claude is not an admin, so any full admin decides.
  await adminSeenDecide(as(A, { no: 'P-0052', seen: true }));
  assert.ok(seenCounts(P('P-0052').seenOnStatement));
  assert.deepStrictEqual(logs().map((l) => [l.action, l.details, l.admin]), [
    ["Confirmed Claude's mark: seen in the bank", 'P-0051, statement 2026-12-01 to 2026-12-05', 'Admin B'],
    ["Confirmed Claude's mark: seen in the bank", 'P-0052, statement 2026-12-01 to 2026-12-05', 'Owner Person']]);
  // Decided once: again, or on a person's own mark, or with no mark, is refused.
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0051', seen: false })), /no mark from Claude waiting for a person/);
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0053', seen: true })), /no mark from Claude waiting for a person/);
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0054', seen: true })), /no mark from Claude waiting for a person/);
  await assert.rejects(adminSeenDecide(as(A, { no: 'P-0051' })), /Say whether it is in the bank/);
  await assert.rejects(adminSeenDecide(as(A, { no: 'nonsense', seen: true })), /Unknown payment/);
  assert.deepStrictEqual((await adminSeenPending(as(B, {}))).list, []);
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

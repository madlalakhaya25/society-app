// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Unlinked bank deposits: an admin links one to a member, which files a to-check payment for a different admin. 2.92.8: "Add a deposit"
// is gone (every statement upload keeps every line); the deposits typed by hand before it are seeded here as they were saved, and each
// open one is linked to its saved bank line (adminOldDepositLink) or set aside. All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, newSid, adminToken, errOf } from './helpers.mjs';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';

const SID = newSid('dep');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const A = client(), B = client();
const S = `societies/${SID}`;
const hand = (id, date, amount, desc) => ({ [`${S}/deposits/${id}`]: { id, date, desc, amount, status: 'open', addedBy: 'Admin A' } });
const L1 = { d: '2026-11-17', in: 75, out: 0, fee: 0, bal: 900 }, L2 = { d: '2026-11-17', in: 80, out: 0, fee: 0, bal: 980 };
const KEY = lineKey(L1), KEY2 = lineKey(L2);

test.before(async () => {
  await seed({
    [S]: { name: 'Deposit Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.a] },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Test', surname: 'Member', status: 'active', cell: '0710000001', regFee: { status: 'unpaid', amount: 65 } },
    ...hand('hand01', '2026-11-21', 65, 'Payment Received: T Test'),
    ...hand('hand02', '2026-11-22', 70, 'Cash Dep Somewhere'),
    ...hand('hand03', '2026-11-23', 65, 'Payment Received: T Test'),
    ...hand('hand04', '2026-11-16', 75, 'PayShap BP0001 Invented'),
    [`${S}/bankLines/${KEY}`]: { ...L1, key: KEY, desc: 'PayShap Payment Received BP0001 Invented' },
    [`${S}/bankLines/${KEY2}`]: { ...L2, key: KEY2, desc: 'Payment Received: Someone Else' },
  });
});

test('a deposit is linked to a member as a to-check payment, and cannot be linked twice', async () => {
  for (const [who, email] of [[A, E.a], [B, E.b]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  assert.match(await errOf(A.call('adminDepositAdd', { sid: SID, date: '2026-11-21', desc: 'Payment Received: T Test', amount: 65 })), /./, 'Add a deposit is gone');
  let l = await B.call('adminDeposits', { sid: SID });
  assert.strictEqual(l.open.length, 4);
  assert.match(await errOf(A.call('adminDepositAssign', { sid: SID, id: 'hand01', bp: 'BP-9999' })), /Member not found/);
  const { payNo } = await A.call('adminDepositAssign', { sid: SID, id: 'hand01', bp: '0001' });
  assert.match(payNo, /^P-/);
  l = await A.call('adminDeposits', { sid: SID });
  assert.strictEqual(l.open.length, 3);
  assert.match(await errOf(A.call('adminDepositAssign', { sid: SID, id: 'hand01', bp: '0001' })), /already been dealt with/);
});

test('a deposit can be set aside only with a reason', async () => {
  assert.match(await errOf(A.call('adminDepositAssign', { sid: SID, id: 'hand02', ignore: true })), /why/);
  await A.call('adminDepositAssign', { sid: SID, id: 'hand02', ignore: true, reason: 'Not a member payment' });
  assert.strictEqual((await A.call('adminDeposits', { sid: SID })).open.length, 2);
});

test('an old deposit typed by hand is linked to its saved bank line: closed, no payment, the line stays free; the old list then has none', async () => {
  const r = await A.call('adminOldDeposits', { sid: SID });
  const row = r.open.find((x) => x.id === 'hand04');
  assert.strictEqual(row.answer, 'certain');
  assert.deepStrictEqual(row.lines.map((x) => x.key), [KEY]);
  assert.match(await errOf(A.call('adminOldDepositLink', { sid: SID, id: 'hand04', key: KEY2 })), /not one of the lines/);
  assert.deepStrictEqual(await B.call('adminOldDepositLink', { sid: SID, id: 'hand04', key: KEY }), { ok: true, key: KEY });
  assert.match(await errOf(A.call('adminOldDepositLink', { sid: SID, id: 'hand04', key: KEY })), /not an open deposit/);
  const after = await A.call('adminOldDeposits', { sid: SID, closed: true });
  assert.ok(!after.open.some((x) => x.id === 'hand04'));
  const c = after.closedList.find((x) => x.id === 'hand04');
  assert.deepStrictEqual([c.status, c.line.key, c.by], ['on statement', KEY, 'Admin B']);
  // The line is recorded for the member from the statement, as any line in Say who paid: the closed deposit never stops it.
  const rec = await A.call('adminRecordFromStatement', { sid: SID, bp: '0001', amount: 75, date: '2026-11-17', line: 'PayShap Payment Received BP0001 Invented', amounts: [75, 900], key: KEY, items: ['ADV1'], allowDup: true });
  assert.match(rec.payNo, /^P-/);
});

test('a deposit that is the free bank line of its date and amount is never set aside: This statement would hide that money (2.92.8)', async () => {
  await seed({ ...hand('hand05', '2026-11-17', 80, 'Cash dep: typed by hand') });
  const row = (await A.call('adminOldDeposits', { sid: SID })).open.find((x) => x.id === 'hand05');
  assert.strictEqual(row.aside, false);
  assert.match(await errOf(A.call('adminDepositAssign', { sid: SID, id: 'hand05', ignore: true, reason: 'Not a member payment' })), /is the bank line of 2026-11-17/);
  assert.strictEqual((await A.call('adminOldDeposits', { sid: SID })).open.some((x) => x.id === 'hand05'), true, 'still open');
});

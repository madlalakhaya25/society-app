// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.107.0 (WO-13), "Close a month" end to end through the real server and database: a super admin asks, a different full admin approves, a
// closed month refuses a change (and nothing is saved), a longer statement over it still works, Claude can neither ask nor approve, and it is
// opened again by two admins. The store's guard is what refuses, inside the save, so this is the test of it against real Postgres. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('closemonth'), tag = SID.slice(-6), S = `societies/${SID}`, ID = '2026-11-01_2026-11-30', LONG = '2026-11-01_2026-12-10';
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local` };
const SU = client(), A = client(), R = client(), CLOSED = /This month is closed\. Re-open it first \(two admins\)\./;
let bal = 100000;
const row = (d, inn, desc) => { bal += Math.round(inn * 100); return { d, in: inn, out: 0, fee: 0, bal: bal / 100, desc }; };
const NOV = [row('2026-11-10', 75, 'PAYMENT RECEIVED BP9001 MADEUP'), row('2026-11-14', 30, 'CASH DEPOSIT MADEUP TOWN')], novEnd = bal / 100, DEC = row('2026-12-03', 75, 'PAYMENT RECEIVED BP9002 MADEUP');
const lineOf = async (d) => (await listDocs(`${S}/bankLines`)).find((x) => x.d === d);
const page = async (who, id = ID) => (await who.call('adminBankGap', { sid: SID, id })).gap;
const record = async (bp, l) => (await A.call('adminRecordFromStatement', { sid: SID, bp, amount: l.in, date: l.d, line: l.desc, amounts: [l.in, l.bal], key: l.key, fee: l.fee })).payNo;

test.before(async () => {
  const m = (bp) => ({ bp, name: 'Made', surname: 'Closetest', cell: `082000${bp.slice(3)}`, status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, credit: 0, family: [] });
  await seed({
    // "Super admin confirms alone" is on: a close still needs two.
    [S]: { name: 'Close Month Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s], superAlone: { on: true, by: 'Super Person', at: new Date('2026-11-01T08:00:00Z') } },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true, notMember: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full', notMember: true },
    [`${S}/calls/L-9001`]: { person: 'Made Up', amount: 75, liableCount: 2, paidCount: 0, open: true, openedAt: new Date('2026-11-05T08:00:00Z'), due: new Date('2026-12-31T08:00:00Z') },
    [`${S}/members/BP-9001`]: m('BP-9001'), [`${S}/members/BP-9002`]: m('BP-9002'),
  });
  for (const [who, email] of [[SU, E.s], [A, E.a]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  R.asRobot(LOCAL_TEST_KEY);
  await A.call('adminSaveBankLines', { sid: SID, statement: { from: '2026-11-01', to: '2026-11-30', opening: 1000, closing: novEnd, issues: [], lines: NOV } });
});

test('not while a side is over R50; then a super admin asks, a different full admin approves; never Claude, never one person', async () => {
  assert.match(await errOf(SU.call('adminCloseMonth', { sid: SID, id: ID })), /R105\.00 and R0\.00 must each be R50 or less/);
  await SU.call('adminDecidePayment', { sid: SID, no: await record('BP-9001', await lineOf('2026-11-10')), decision: 'confirmed' });
  assert.strictEqual((await page(SU)).close.may, true);
  assert.match(await errOf(A.call('adminCloseMonth', { sid: SID, id: ID })), /super admin/i);
  assert.match(await errOf(R.call('adminCloseMonth', { sid: SID, id: ID })), /super admin|robot/i);
  const { no } = await SU.call('adminCloseMonth', { sid: SID, id: ID });
  assert.ok(no); assert.ok(!(await readDoc(`${S}/bankStatements/${ID}`)).closed, 'asking closes nothing');
  await errOf(SU.call('adminFixDecide', { sid: SID, no, decision: 'confirmed' })); // not the one who asked
  await errOf(R.call('adminFixDecide', { sid: SID, no, decision: 'confirmed' })); // not Claude
  assert.ok(!(await readDoc(`${S}/bankStatements/${ID}`)).closed);
  assert.deepStrictEqual([(await page(A)).close.wait.may, (await page(SU)).close.wait.may], [true, false]);
  await A.call('adminFixDecide', { sid: SID, no, decision: 'confirmed' });
  const { closed, closes } = await readDoc(`${S}/bankStatements/${ID}`);
  assert.deepStrictEqual([closed.askedBy, closed.by, closed.sides, closes.length], ['Super Person', 'Admin A', { bankMore: 3000, appMore: 0 }, 1]);
  const g = await page(A); assert.strictEqual(g.close.state, 'closed');
  assert.ok(g.groups.flatMap((x) => x.rows).every((x) => x.shut), 'every row says why it has no buttons');
});

test('a change to it is refused and saves nothing; a longer statement still uploads, and only its own new line can be worked on', async () => {
  const paid = (await listDocs(`${S}/payments`))[0], cash = await lineOf('2026-11-14'), before = JSON.stringify([await readDoc(`${S}/payments/${paid.no}`), await listDocs(`${S}/bankLines`), await listDocs(`${S}/ledger`)]);
  assert.match(await errOf(A.call('adminBankPark', { sid: SID, key: cash.key, note: 'a made-up note' })), CLOSED);
  assert.match(await errOf(record('BP-9002', cash)), CLOSED);
  assert.match(await errOf(A.call('adminUndoPayment', { sid: SID, no: paid.no, reason: 'a made-up reason' })), CLOSED);
  assert.match(await errOf(A.call('adminSaveBankLines', { sid: SID, statement: { from: '2026-11-01', to: '2026-11-30', opening: 1000, closing: novEnd, issues: [], lines: NOV } })), CLOSED);
  assert.strictEqual(JSON.stringify([await readDoc(`${S}/payments/${paid.no}`), await listDocs(`${S}/bankLines`), await listDocs(`${S}/ledger`)]), before, 'nothing was saved');
  await A.call('adminSaveBankLines', { sid: SID, statement: { from: '2026-11-01', to: '2026-12-10', opening: 1000, closing: bal / 100, issues: [], lines: [...NOV, DEC] } });
  const rows = (await page(A, LONG)).groups.flatMap((x) => x.rows), l = await lineOf('2026-12-03');
  assert.deepStrictEqual(rows.filter((x) => (x.keys || []).includes(l.key)).map((x) => !!x.shut), [false], 'the December line is free');
  assert.ok(rows.filter((x) => (x.keys || []).includes(cash.key)).every((x) => x.shut), 'the November one is not');
  await SU.call('adminDecidePayment', { sid: SID, no: await record('BP-9002', l), decision: 'confirmed' });
  assert.ok((await readDoc(`${S}/members/BP-9002`)).calls['L-9001'], 'a member of December is paid as always');
  assert.deepStrictEqual((await page(A)).close.moved, false, 'and November has not moved');
});

test('two admins re-open it, with a reason: the lock is gone, the history stays, and the line can be changed again', async () => {
  const { no } = await SU.call('adminReopenMonth', { sid: SID, id: ID, reason: 'a made-up reason to open it' });
  await errOf(SU.call('adminFixDecide', { sid: SID, no, decision: 'confirmed' }));
  await A.call('adminFixDecide', { sid: SID, no, decision: 'confirmed' });
  const r = await readDoc(`${S}/bankStatements/${ID}`);
  assert.deepStrictEqual([r.closed || null, r.closes.map((x) => x.what), r.closes[1].why], [null, ['closed', 'opened'], 'a made-up reason to open it']);
  assert.deepStrictEqual([(await listDocs(`${S}/monthLocks`)).length, (await readDoc(`${S}/stats/closedMonths`)).list.length], [0, 0]);
  await A.call('adminBankPark', { sid: SID, key: (await lineOf('2026-11-14')).key, note: 'a made-up note' });
});

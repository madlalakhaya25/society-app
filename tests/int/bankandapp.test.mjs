// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-12a to WO-12c, WO-14), Bank and app end to end through the real server and database: what "If you do this" says about a bank
// line is what the app then really does, asking changes nothing, and the Money tab's row says the same two sides as the page. Claude (the
// robot) can ask for neither. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('bankandapp'), tag = SID.slice(-6), S = `societies/${SID}`, ID = '2026-12-01_2026-12-20';
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local` };
const SU = client(), A = client(), R = client();
let bal = 100000;
const row = (d, inn, desc) => { bal += Math.round(inn * 100); return { d, in: inn, out: 0, fee: 0, bal: bal / 100, desc }; };
const ROWS = [row('2026-12-02', 75, 'PAYMENT RECEIVED BP9001 MADEUP'), row('2026-12-09', 225, 'CASH DEPOSIT MADEUP TOWN')];

test.before(async () => {
  await seed({
    [S]: { name: 'Bank And App Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    // 2.106.0 (WO-12c): a change written straight into the database, as its log line was, and a confirmed proposal of Claude's.
    [`${S}/log/db1`]: { at: new Date('2026-12-05T08:00:00Z'), admin: 'Super Person', email: E.s, via: 'claude:database', action: 'Bank line tied', details: 'P-9009 to its line' },
    [`${S}/log/p1`]: { at: new Date('2026-12-05T08:00:00Z'), admin: 'Admin A', email: E.a, action: 'Signed in', details: '' },
    [`${S}/proposals/Q-0001`]: { no: 'Q-0001', kind: 'setMethod', label: 'Set the method', status: 'confirmed', target: { payNo: 'P-9008', bp: 'BP-9001' }, change: { was: 'Cash to an admin', method: 'EFT' }, evidence: {}, reason: 'its bank line', forEmail: E.s,
      createdAt: new Date(Date.now() - 3 * 864e5), accepted: { by: 'Admin A', byEmail: E.a, at: new Date(Date.now() - 2 * 864e5) }, confirmed: { by: 'Super Person', byEmail: E.s, at: new Date(Date.now() - 864e5) } },
    [`${S}/calls/L-9001`]: { person: 'Made Up', amount: 75, liableCount: 1, paidCount: 0, open: true, openedAt: new Date('2026-12-01T08:00:00Z'), due: new Date('2026-12-15T08:00:00Z') },
    [`${S}/members/BP-9001`]: { bp: 'BP-9001', name: 'Made', surname: 'Bankapptest', cell: '0820009001', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, credit: 0, family: [] },
  });
  for (const [who, email] of [[SU, E.s], [A, E.a]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  R.asRobot(LOCAL_TEST_KEY);
  await A.call('adminSaveBankLines', { sid: SID, statement: { from: '2026-12-01', to: '2026-12-20', opening: 1000, closing: bal / 100, issues: [], lines: ROWS } });
});

test('what the row says it does is what the app does, and the Money row says the same sides as the page', async () => {
  const l = (await listDocs(`${S}/bankLines`)).find((x) => x.in === 75), page = async () => (await A.call('adminBankGap', { sid: SID, id: ID })).gap;
  const g = await page(), x = g.groups.find((y) => y.id === 'unrecorded').rows[0];
  assert.deepStrictEqual([x.bp, x.fit.sure, x.fit.text], ['BP-9001', 'sure', 'The reference and the amount agree.']);
  const ask = { sid: SID, id: ID, kind: 'record', key: l.key, bp: 'BP-9001' }, { effect: e } = await A.call('adminBankEffect', ask);
  assert.deepStrictEqual(e.member, { bp: 'BP-9001', before: { owes: 75, credit: 0 }, after: { owes: 0, credit: 0 } });
  assert.deepStrictEqual([e.sides.before.bankMore, e.sides.after.bankMore], [30000, 22500]);
  assert.strictEqual((await listDocs(`${S}/payments`)).length, 0, 'asking records nothing');
  for (const fn of ['adminBankEffect', 'adminBankSides']) assert.match(await errOf(R.call(fn, ask)), /Claude \(the robot\) cannot do this/);
  assert.strictEqual((await A.call('adminBankSides', { sid: SID })).sides.bankMore, g.sides.bankMore);
  const r = await A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-9001', amount: l.in, date: l.d, line: l.desc, amounts: [l.in, l.bal], key: l.key, fee: l.fee });
  await SU.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' });
  assert.strictEqual((await readDoc(`${S}/members/BP-9001`)).calls['L-9001'] !== undefined, true, 'paid');
  const after = await page();
  assert.deepStrictEqual([after.sides.bankMore, after.sides.appMore], [e.sides.after.bankMore, e.sides.after.appMore]);
  assert.strictEqual((await A.call('adminBankSides', { sid: SID })).sides.bankMore, after.sides.bankMore, 'the page refreshed what the row says');
});

test('What Claude did: the confirmed proposal with its Put back, and the change written in the database with none; never an email', async () => {
  const r = await A.call('adminClaudeDid', { sid: SID }), byKind = Object.fromEntries(r.did.map((x) => [x.src, x]));
  assert.deepStrictEqual([r.did.length, byKind.prop.no, byKind.prop.mayPutBack, byKind.prop.confirmed.by, byKind.db.action, byKind.db.details], [2, 'Q-0001', 'yes', 'Super Person', 'Bank line tied', 'P-9009 to its line']);
  assert.doesNotMatch(JSON.stringify(r), /@test\.local/);
  assert.match(await errOf(R.call('adminClaudeDid', { sid: SID })), /Claude \(the robot\) cannot do this/);
});

test('Check first: an unrecorded bank line and an undone payment of a member on hold, by number only; Claude is refused', async () => {
  assert.deepStrictEqual((await A.call('adminHoldClues', { sid: SID })).list, [], 'nobody is on hold yet');
  const m = (bp, more) => ({ bp, name: 'Made', surname: 'Bankapptest', cell: `082000${bp.slice(3)}`, status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, credit: 0, family: [], ...more });
  const undoneAt = new Date(Date.now() - 2 * 864e5), onHold = { since: new Date('2026-12-16T08:00:00Z'), callId: 'L-9001' };
  await seed({ [`${S}/members/BP-9002`]: m('BP-9002', { onHold }), [`${S}/members/BP-9003`]: m('BP-9003'),
    [`${S}/payments/P-9010`]: { no: 'P-9010', bp: 'BP-9002', member: 'Made Bankapptest', amount: 75, items: ['L-9001'], paidOn: '2026-12-03', status: 'undone', method: 'EFT', receivedAt: new Date('2026-12-03T08:00:00Z'), undoneAt, undoneBy: 'Admin A', undoneByEmail: E.a, undoneReason: 'made up', undoOwes: ['L-9001'] } });
  await A.call('adminSaveBankLines', { sid: SID, statement: { from: '2026-11-01', to: '2026-11-30', opening: 850, closing: 1000, issues: [],
    lines: [{ d: '2026-11-05', in: 75, out: 0, fee: 0, bal: 925, desc: 'PAYMENT RECEIVED BP9002 MADEUP' }, { d: '2026-11-06', in: 75, out: 0, fee: 0, bal: 1000, desc: 'PAYMENT RECEIVED BP9003 MADEUP' }] } });
  const { list } = await A.call('adminHoldClues', { sid: SID });
  assert.deepStrictEqual(list.map((c) => [c.bp, c.lines, c.undone.map((p) => [p.no, p.amount])]), [['BP-9002', [{ d: '2026-11-05', amount: 7500 }], [['P-9010', 75]]]], 'not BP-9003, who is not on hold');
  assert.match(await errOf(R.call('adminHoldClues', { sid: SID })), /Claude \(the robot\) cannot do this/);
});

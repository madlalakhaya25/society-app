// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.72.0, auto-linking (options 1 and 4), end to end through the real server: two cash batches are made before the statement is
// saved; the statement has BP lines (one pair, and a member who paid the same amount twice), a cash deposit with a batch code and its
// exact total, and a cash deposit of a batch total with no code. The app ties the certain ones by itself (t0, t1, the batch code),
// the total-only batch waits for two admins, and the money check (Bank vs app) still adds up. No payment is confirmed or changed and
// no money moves. Claude cannot make a batch. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { parseCsvStatement } from '../../web/admin/bankcsv.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';

const SID = newSid('autoties');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const SU = client(), A = client(), B = client(), R = client();
const S = `societies/${SID}`;

// Capitec's layout, newest first, invented rows: R1,000.00 to start.
const CSV = `Nr,Account,Posting Date,Transaction Date,Description,Original Description,Parent Category,Category,Money In,Money Out,Fee,Balance
5,9999,08/12/2026,08/12/2026,Deposit,Cash Deposit Inventedtown,Income,Other,140.00,,,"1,515.00"
4,9999,06/12/2026,06/12/2026,Deposit,Cash Deposit CB1001,Income,Other,150.00,,,"1,375.00"
3,9999,04/12/2026,04/12/2026,Payment,Payment Received Bp0002 Invented,Income,Other,75.00,,,"1,225.00"
2,9999,03/12/2026,03/12/2026,Payment,Payment Received Bp0002 Invented,Income,Other,75.00,,,"1,150.00"
1,9999,02/12/2026,02/12/2026,Payment,Payment Received Bp0001 Madeup,Income,Other,75.00,,,"1,075.00"
`;
const pay = (no, bp, amount, paidOn, method = 'EFT') => ({ no, bp, amount, paidOn, status: 'confirmed', method, items: [] });
const PAYS = [pay('P-0001', 'BP-0001', 75, '2026-12-02'), pay('P-0002', 'BP-0002', 75, '2026-12-03'), pay('P-0003', 'BP-0002', 75, '2026-12-04'),
  pay('P-0011', 'BP-0011', 75, '2026-12-05', 'Cash to an admin'), pay('P-0012', 'BP-0012', 75, '2026-12-05', 'Cash to an admin'),
  pay('P-0013', 'BP-0013', 75, '2026-12-06', 'Cash to an admin'), pay('P-0014', 'BP-0014', 65, '2026-12-06', 'Cash to an admin')];
const parsed = parseCsvStatement(CSV);
const keyOf = (d) => lineKey(parsed.lines.find((l) => l.d === d));
const tieOf = (d) => readDoc(`${S}/statementLines/${keyOf(d)}`);

test.before(async () => {
  await seed({
    [S]: { name: 'Auto Ties Test', regFee: 0, levy: 75, maxMembers: 20, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    ...Object.fromEntries(PAYS.map((p) => [`${S}/payments/${p.no}`, p])),
    ...Object.fromEntries(PAYS.map((p) => [`${S}/ledger/pay-${p.no}`, { id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day: p.paidOn, ref: p.no, bp: p.bp }])),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(B, E.b);
  R.asRobot(LOCAL_TEST_KEY);
});

test('cash batches are made before the deposits: a code that is never a BP number, and the total; Claude cannot make one', async () => {
  assert.ok(!parsed.error, parsed.error);
  const one = await A.call('adminCashBatch', { sid: SID, op: 'make', payNos: ['P-0011', 'P-0012'], day: '2026-12-06' });
  assert.deepStrictEqual([one.batch.no, one.batch.total], ['CB-1001', 15000]);
  const two = await B.call('adminCashBatch', { sid: SID, op: 'make', payNos: ['P-0013', 'P-0014'], day: '2026-12-08' });
  assert.deepStrictEqual([two.batch.no, two.batch.total], ['CB-1002', 14000]);
  assert.match(await errOf(B.call('adminCashBatch', { sid: SID, op: 'make', payNos: ['P-0011'], day: '2026-12-06' })), /already in CB-1001/);
  assert.match(await errOf(R.call('adminCashBatch', { sid: SID, op: 'make', payNos: ['P-0013'] })), /Claude \(the robot\) cannot do this/);
});

test('the statement: the app ties the BP lines (t0, t1) and the batch with its code; the total-only batch waits for two admins', async () => {
  const r = await A.call('adminSaveBankLines', { sid: SID, statement: parsed });
  assert.deepStrictEqual([r.lines, r.saved, r.tied], [5, 5, 4]);
  const [t1, t2, t3, t4] = await Promise.all(['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-06'].map(tieOf));
  assert.deepStrictEqual([t1.payNos, t1.how, t1.rule], [['P-0001'], 'app', 't0']);
  assert.deepStrictEqual([t2.payNos, t3.payNos, t2.rule, t3.rule, t2.facts.pairs], [['P-0002'], ['P-0003'], 't1', 't1', 2]);
  assert.deepStrictEqual([t4.payNos, t4.batch, t4.rule, t4.how], [['P-0011', 'P-0012'], 'CB-1001', 'batch-code', 'app']);
  assert.ok(!(await tieOf('2026-12-08')), 'a total with no code is never tied by the app');
  // The total-only one: in the batch's card as likely; one admin asks, a different full admin approves.
  const list = await A.call('adminCashBatches', { sid: SID });
  const open = list.batches.find((b) => b.no === 'CB-1002');
  assert.deepStrictEqual(open.likely.map((x) => x.key), [keyOf('2026-12-08')]);
  const asked = await A.call('adminCashBatch', { sid: SID, op: 'ask', no: 'CB-1002', key: keyOf('2026-12-08') });
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  await B.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' });
  const t5 = await tieOf('2026-12-08');
  assert.deepStrictEqual([t5.payNos, t5.rule, t5.how], [['P-0013', 'P-0014'], 'batch-total', 'admins']);
  assert.strictEqual((await readDoc(`${S}/cashBatches/CB-1002`)).status, 'tied');
});

test('the money check stays consistent: every line tied, the groups add up, Claude reads numbers only, no money moved', async () => {
  const g = (await A.call('adminBankGap', { sid: SID })).gap;
  assert.strictEqual(g.sum, g.apart);
  assert.strictEqual(g.groups.reduce((t, x) => t + x.net, 0), g.apart);
  assert.deepStrictEqual([g.byApp.lines, g.byApp.amount], [4, 37500]);
  assert.ok(!g.groups.some((x) => ['unrecorded', 'unknown'].includes(x.id) && x.rows.length), 'no line left unrecorded');
  const rb = await R.call('adminBankGap', { sid: SID });
  assert.ok(!/Inventedtown|INVENTEDTOWN|Madeup|MADEUP/.test(JSON.stringify(rb)), 'no line words for Claude');
  for (const p of PAYS) assert.strictEqual((await readDoc(`${S}/payments/${p.no}`)).status, 'confirmed');
  assert.strictEqual((await listDocs(`${S}/ledger`)).length, PAYS.length, 'a tie never moves money');
  const log = (await listDocs(`${S}/log`)).map((x) => x.action);
  for (const w of ['Cash batch made', 'Bank lines tied by the app', 'Cash batch tied']) assert.ok(log.includes(w), w);
});

test('Put back: the app never ties that line again; switched off, the app ties nothing', async () => {
  await B.call('adminTiePutBack', { sid: SID, key: keyOf('2026-12-02') });
  assert.strictEqual((await A.call('adminAutoTie', { sid: SID })).tied, 0);
  assert.ok(!(await tieOf('2026-12-02')));
  assert.match(await errOf(A.call('adminSetAutoTie', { sid: SID, on: false, reason: 'Checking' })), /Only a super admin/);
  await SU.call('adminSetAutoTie', { sid: SID, on: false, reason: 'Checking the ties' });
  assert.match(await errOf(A.call('adminAutoTie', { sid: SID })), /switched off/);
  await SU.call('adminSetAutoTie', { sid: SID, on: true });
});

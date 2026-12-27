// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.101.0, a joining fees group, end to end through the real server and database: one full admin asks, a different one approves; Bank and
// fixes shows it as one row that adds up; its payment cannot be undone while it is in it; one deposit and one payment are taken out and are
// free again; two approvals at once make it once. Claude can neither see nor make one. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { parseCsvStatement } from '../../web/admin/bankcsv.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';

const SID = newSid('joinfees'), tag = SID.slice(-6), S = `societies/${SID}`;
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local` };
const A = client(), B = client(), C = client(), R = client();
const CSV = `Nr,Account,Posting Date,Transaction Date,Description,Original Description,Parent Category,Category,Money In,Money Out,Fee,Balance
3,9999,14/11/2026,14/11/2026,Payment,Payment Received Invented,Income,Other,65.00,,,"1,265.00"
2,9999,13/11/2026,13/11/2026,Deposit,Cash Deposit Inventedtown,Income,Other,70.00,,,"1,200.00"
1,9999,12/11/2026,12/11/2026,Deposit,Cash Deposit Inventedtown,Income,Other,130.00,,,"1,130.00"
`;
const parsed = parseCsvStatement(CSV), KEYS = parsed.lines.map((l) => ({ d: l.d, key: lineKey(l) }));
const keyOf = (d) => KEYS.find((l) => l.d === d).key;
const PAYS = [1, 2, 3, 4, 5].map((i) => ({ no: `P-000${i}`, bp: `BP-000${i}`, amount: 65, items: ['REG'], applied: { paid: ['REG'] }, paidOn: '2026-11-15', status: 'confirmed', method: 'Cash to an admin' }));
const want = { sid: SID, name: 'November 2026 joining fees', from: '2026-11-01', to: '2026-11-30', reason: 'Before the app kept references' };
const row = async () => (await A.call('adminBankGap', { sid: SID })).gap;

test.before(async () => {
  await seed({
    [S]: { name: 'Joining Fees Test', regFee: 65, levy: 75, maxMembers: 20, popiaVersion: '2026-11', owners: [E.a] },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' }, [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' }, [`${S}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'full' },
    ...Object.fromEntries(PAYS.flatMap((p) => [[`${S}/payments/${p.no}`, p], [`${S}/ledger/pay-${p.no}`, { id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: 65, day: p.paidOn, ref: p.no, bp: p.bp }],
      [`${S}/members/${p.bp}`, { bp: p.bp, name: 'Invented', status: 'active', regFee: { status: 'paid', amount: 65 }, levies: {} }]])),
  });
  for (const [who, email] of [[A, E.a], [B, E.b], [C, E.c]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  R.asRobot(LOCAL_TEST_KEY);
  await A.call('adminSaveBankLines', { sid: SID, statement: parsed });
});

test('asked by one, approved by another, at once by two: one group, one row, and the gap still adds up', async () => {
  assert.ok(!parsed.error, parsed.error);
  const page = await A.call('adminJoinFees', { sid: SID });
  assert.deepStrictEqual([page.free.lines.length, page.free.pays.length], [3, 5]);
  const r = await A.call('adminJoinFeesAsk', { ...want, op: 'make', keys: KEYS.map((k) => k.key), payNos: PAYS.map((p) => p.no) });
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no: r.no, decision: 'confirmed' })), /different/i);
  const two = await Promise.allSettled([B, C].map((x) => x.call('adminFixDecide', { sid: SID, no: r.no, decision: 'confirmed' })));
  assert.strictEqual(two.filter((x) => x.status === 'fulfilled').length, 1);
  assert.strictEqual((await listDocs(`${S}/joinGroups`)).length, 1);
  const g = await row();
  assert.deepStrictEqual([g.apart, g.sum, g.groups.map((x) => [x.id, x.fix, x.count])], [-6000, -6000, [['joinFees', true, 1]]]);
  assert.match(g.groups[0].rows[0].why, /^3 deposits, R265\. 5 joining fees, R325\. At least 1 fee \(R65\) is not covered/);
});

test('in the group: no undo and no Put back; Claude can neither see nor make one', async () => {
  assert.match(await errOf(A.call('adminUndoPayment', { sid: SID, no: 'P-0001', dryRun: true })), /joining fees group JF-0001/);
  assert.match(await errOf(A.call('adminTiePutBack', { sid: SID, key: keyOf('2026-11-13') })), /joining fees group JF-0001/);
  for (const f of ['adminJoinFees', 'adminJoinFeesAsk']) assert.match(await errOf(R.call(f, { sid: SID, op: 'undo', no: 'JF-0001', reason: 'Checking' })), /Claude \(the robot\) cannot do this/);
});

test('one deposit and one payment out: both free; undone: all free, and no money moved', async () => {
  const out = keyOf('2026-11-13');
  const r = await B.call('adminJoinFeesAsk', { ...want, op: 'change', no: 'JF-0001', keys: KEYS.map((k) => k.key).filter((k) => k !== out), payNos: PAYS.slice(1).map((p) => p.no) });
  await A.call('adminFixDecide', { sid: SID, no: r.no, decision: 'confirmed' });
  assert.strictEqual(await readDoc(`${S}/statementLines/${out}`), null);
  assert.strictEqual((await readDoc(`${S}/payments/P-0001`)).joinGroup, null);
  const g = await row();
  assert.strictEqual(g.sum, g.apart);
  assert.strictEqual(g.apart, -6000);
  const u = await A.call('adminJoinFeesAsk', { sid: SID, op: 'undo', no: 'JF-0001', reason: 'All the owners were found' });
  await B.call('adminFixDecide', { sid: SID, no: u.no, decision: 'confirmed' });
  assert.deepStrictEqual([(await listDocs(`${S}/statementLines`)).length, (await readDoc(`${S}/joinGroups/JF-0001`)).status], [0, 'undone']);
  assert.ok((await listDocs(`${S}/payments`)).every((p) => p.status === 'confirmed' && p.amount === 65 && !p.joinGroup));
  assert.strictEqual((await listDocs(`${S}/ledger`)).length, 5);
});

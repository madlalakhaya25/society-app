// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.100.0, the cash deposit fees in the ledger, end to end through the real server and database: off, nothing is added; a super admin
// switches it on and each cash deposit's R5 is added once, also with two runs at once; Put back takes it back with a new entry; switched
// off, nothing changes. Claude can neither see nor switch it. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { parseCsvStatement } from '../../web/admin/bankcsv.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';

const SID = newSid('cashfees'), tag = SID.slice(-6), S = `societies/${SID}`;
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local` };
const SU = client(), A = client(), R = client();
const CSV = `Nr,Account,Posting Date,Transaction Date,Description,Original Description,Parent Category,Category,Money In,Money Out,Fee,Balance
3,9999,04/12/2026,04/12/2026,Payment,Payment Received Invented,Income,Other,80.00,,,"1,230.00"
2,9999,03/12/2026,03/12/2026,Deposit,Cash Deposit Inventedtown,Income,Other,70.00,,,"1,150.00"
1,9999,02/12/2026,02/12/2026,Deposit,Cash Deposit Inventedtown,Income,Other,80.00,,,"1,080.00"
`;
const parsed = parseCsvStatement(CSV), LINES = parsed.lines.map((l) => ({ ...l, key: lineKey(l) }));
const PAYS = [['P-0001', 75], ['P-0002', 65], ['P-0003', 75]].map(([no, amount], i) => ({ no, bp: `BP-000${i + 1}`, amount, paidOn: `2026-12-0${i + 2}`, status: 'confirmed', method: i < 2 ? 'Cash deposit' : 'EFT', items: [] }));
const keyOf = (d) => LINES.find((l) => l.d === d).key;
const fees = async () => (await listDocs(`${S}/ledger`)).filter((e) => e.kind === 'cashFee').map((e) => [e.id, e.amount]).sort((a, b) => (a[0] < b[0] ? -1 : 1));

test.before(async () => {
  await seed({
    [S]: { name: 'Cash Fees Test', regFee: 0, levy: 75, maxMembers: 20, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    ...Object.fromEntries(PAYS.flatMap((p, i) => { const l = LINES.find((x) => x.d === p.paidOn); return [[`${S}/payments/${p.no}`, p],
      [`${S}/ledger/pay-${p.no}`, { id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day: p.paidOn, ref: p.no, bp: p.bp }],
      [`${S}/statementLines/${l.key}`, { key: l.key, d: l.d, amount: l.in, payNos: [PAYS[i].no], bp: p.bp, how: 'admins' }]]; })),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a);
  R.asRobot(LOCAL_TEST_KEY);
});

test('off: a saved statement adds nothing; only a super admin sees and switches it, never Claude', async () => {
  assert.ok(!parsed.error, parsed.error);
  await A.call('adminSaveBankLines', { sid: SID, statement: parsed });
  assert.deepStrictEqual(await fees(), []);
  for (const [f, d] of [['adminCashFees', {}], ['adminSetCashFees', { on: true, reason: 'Checking' }]]) {
    assert.match(await errOf(A.call(f, { sid: SID, ...d })), /Only a super admin/);
    assert.match(await errOf(R.call(f, { sid: SID, ...d })), /Claude \(the robot\) cannot do this/);
  }
  assert.deepStrictEqual(await SU.call('adminCashFees', { sid: SID }), { on: false, add: { added: 2, addedR: 10, back: 0, backR: 0 }, booked: { count: 0, amount: 0 } });
});

test('on: each cash deposit\'s R5 once, also with runs at once; the EFT with R5 more has none; the ledger check agrees', async () => {
  const r = await SU.call('adminSetCashFees', { sid: SID, on: true, reason: 'The deposits are sorted out' });
  assert.deepStrictEqual([r.on, r.done.added], [true, 2]);
  await Promise.all([A.call('adminSaveBankLines', { sid: SID, statement: parsed }), A.call('adminSaveBankLines', { sid: SID, statement: parsed }), A.call('adminMoneyCheck', { sid: SID, run: true })]);
  assert.deepStrictEqual(await fees(), [keyOf('2026-12-02'), keyOf('2026-12-03')].map((k) => [`fee-${k}`, 5]).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  const l = await A.call('adminLedger', { sid: SID });
  assert.deepStrictEqual([l.totals.cashFees, l.totals.otherIn, l.check.ok], [10, 0, true]);
  const g = (await A.call('adminBankGap', { sid: SID })).gap;
  assert.deepStrictEqual([g.apart, g.sum], [500, 500], 'only the EFT\'s R5 is left');
});

test('Put back takes the fee back with a new entry; switched off, what was added stays', async () => {
  const k = keyOf('2026-12-02');
  await A.call('adminTiePutBack', { sid: SID, key: k });
  assert.deepStrictEqual((await fees()).filter(([id]) => id.includes(k)), [[`fee-${k}`, 5], [`fee-${k}-2`, -5]]);
  await SU.call('adminSetCashFees', { sid: SID, on: false });
  await A.call('adminTiePutBack', { sid: SID, key: keyOf('2026-12-03') });
  assert.strictEqual((await fees()).length, 3);
  assert.strictEqual((await readDoc(S)).cashFees.on, false);
});

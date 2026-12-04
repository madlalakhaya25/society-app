// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Money check: reading a bank statement and comparing it with the app's payments. Made-up people and amounts only.
import test from 'node:test';
import assert from 'node:assert';
import { parseStatement, reconcile, bpIn, isoDate, lineKey } from '../../web/admin/reconcile.js';

const ROWS = [
  'Statement Information',
  'From Date:  03/11/2026  Opening Balance:  R0.00',
  'To Date:  30/11/2026  Closing Balance:  R393.02',
  'Date  Description  Category  Money In  Money Out  Fee*  Balance',
  '03/11/2026  Payment Received: Bp 0002  Payment Received  65.00  65.00',
  '04/11/2026  Payment Received: Thandi Dlamini  Payment Received  65.00  130.00',
  '16/11/2026  Cash Deposit: Bp-0003 Cash Dep Testville  Cash Deposit  70.00  -0.98  199.02',
  '23/11/2026  Banking App Immediate Payment: Admin costs  Digital Payment  -50.00  -1.00  148.02',
  '28/11/2026  Payment Received: Bp 0004  Payment Received  75.00  223.02',
  '29/11/2026  Payment Received: Bp0009  Payment Received  75.00  298.02',
  '29/11/2026  Payment Received: Mystery Person  Payment Received  20.00  318.02',
  '29/11/2026  Payment Received: Bp 0004  Payment Received  10.00  328.02',
  '30/11/2026  Payment Received: Bp 0002  Payment Received  65.00  393.02',
  'Page 1 of 1',
];
const ROSTER = [
  { bp: 'BP-0001', n: 'Thandi', s: 'Dlamini' }, { bp: 'BP-0002', n: 'Sipho', s: 'Zulu' },
  { bp: 'BP-0003', n: 'Nomsa', s: 'Cele' }, { bp: 'BP-0004', n: 'Lerato', s: 'Khumalo' }, { bp: 'BP-0005', n: 'Ayanda', s: 'Ndlovu' },
];
const FIGURES = {
  regFee: 65, levy: 75,
  payments: [
    { no: 'P-0001', bp: 'BP-0002', amount: 65, paidOn: '2026-11-03', method: 'EFT', k: 'R' },
    { no: 'P-0002', bp: 'BP-0001', amount: 65, paidOn: '2026-11-04', method: 'Cash to an admin', k: 'R' },
    { no: 'P-0003', bp: 'BP-0003', amount: 65, paidOn: '2026-11-16', method: 'Cash deposit', k: 'R' },
    { no: 'P-0005', bp: 'BP-0004', amount: 75, paidOn: '2026-11-28', method: 'EFT', k: 'L' },
    { no: 'P-0006', bp: 'BP-0005', amount: 65, paidOn: '2026-11-10', method: 'Cash to an admin', k: 'R' },
  ],
  creditEntries: [{ at: '2026-11-29', amount: 75, auto: false }, { at: '2026-11-05', amount: 75, auto: true }],
};

test('dates and member numbers are read from statement text', () => {
  assert.strictEqual(isoDate('03/11/2026  Payment'), '2026-11-03');
  assert.strictEqual(isoDate('2026-11-03 x'), '2026-11-03');
  assert.strictEqual(isoDate('Opening'), '');
  for (const [t, n] of [['Payment Received: Bp 0002', 2], ['PayShap Payment Received: Bp-0067', 67], ['Payment Received: Mb Test(0075)', 75], ['Bp250', 250], ['Z Test Bp0013', 13], ['Transfer 3556379885', 0], ['Payment Received: Someone', 0]]) assert.strictEqual(bpIn(t), n, t);
});

test('the statement is read: balances, money in, money out and fees from the running balance', () => {
  const p = parseStatement(ROWS);
  assert.strictEqual(p.opening, 0);
  assert.strictEqual(p.closing, 393.02);
  assert.strictEqual(p.lines.length, 9);
  assert.deepStrictEqual(p.issues, []);
  const dep = p.lines[2];
  assert.deepStrictEqual([dep.in, dep.out, dep.fee], [70, 0, 0.98]);
  const out = p.lines[3];
  assert.deepStrictEqual([out.in, out.out, out.fee], [0, 50, 1]);
  assert.strictEqual(p.from, '2026-11-03');
  assert.strictEqual(p.to, '2026-11-30');
});

test('a statement without the opening balance on the page is still read', () => {
  const p = parseStatement(ROWS.filter((r) => !/Opening Balance/.test(r)));
  assert.strictEqual(p.opening, 0);
  assert.strictEqual(p.lines[0].in, 65);
});

test('lines are matched to payments, and what is left is grouped', () => {
  const r = reconcile({ parsed: parseStatement(ROWS), figures: FIGURES, roster: ROSTER, coverFrom: '2026-11-23' });
  assert.strictEqual(r.counts.matched, 4);
  assert.deepStrictEqual(r.seen.sort(), ['P-0001', 'P-0002', 'P-0003', 'P-0005']);
  assert.strictEqual(r.matched.find((m) => m.nos[0] === 'P-0002').n, 1, 'matched by name, although the app calls it cash to an admin');
  assert.strictEqual(r.matched.find((m) => m.nos[0] === 'P-0003').extra, 5, 'R5 on top of a deposit is allowed');
  assert.deepStrictEqual(Object.fromEntries(Object.entries(r.groups).map(([k, v]) => [k, v.map((x) => x.amount)])), { A: [75], B: [65], C: [20], D: [10], E: [65], W: [], S: [] });
  assert.strictEqual(r.groups.A[0].bp, 'BP-0009');
  assert.strictEqual(r.groups.E[0].bp, 'BP-0005');
});

test('the totals add up: what the bank received is what the app has plus admin credit plus what is not recorded', () => {
  const r = reconcile({ parsed: parseStatement(ROWS), figures: FIGURES, roster: ROSTER, coverFrom: '2026-11-23' });
  const t = r.totals;
  assert.strictEqual(t.bankIn, 445);
  assert.strictEqual(t.appPaid, 335);
  assert.strictEqual(t.adminCredit, 75, 'only credit an admin added, not credit from paying ahead');
  assert.strictEqual(t.unrecorded, 35);
  assert.strictEqual(t.bankIn, +(t.appPaid + t.adminCredit + t.unrecorded).toFixed(2));
  assert.strictEqual(t.bankFees + t.bankContrib, t.bankIn);
});

test('the balance at the start of cover, and what came in and went out since', () => {
  const c = reconcile({ parsed: parseStatement(ROWS), figures: FIGURES, roster: ROSTER, coverFrom: '2026-11-23' }).cover;
  assert.strictEqual(c.balanceAtCover, 199.02);
  assert.strictEqual(c.closing, 393.02);
  assert.strictEqual(c.inAfter, 245);
  assert.strictEqual(c.feeAfter, 65);
  assert.strictEqual(c.contribAfter, 180);
  assert.strictEqual(c.outAfter, 50);
  assert.strictEqual(c.feesAfter, 1);
  assert.strictEqual(c.outLines.length, 1);
  assert.strictEqual(+(c.balanceAtCover + c.inAfter - c.outAfter - c.feesAfter).toFixed(2), c.closing, 'opening at cover + in - out - fees = closing');
});

test('payments outside the statement dates are left out of the comparison', () => {
  const f = { ...FIGURES, payments: FIGURES.payments.concat([{ no: 'P-0099', bp: 'BP-0003', amount: 75, paidOn: '2026-12-15', method: 'EFT', k: 'L' }]) };
  const r = reconcile({ parsed: parseStatement(ROWS), figures: f, roster: ROSTER, coverFrom: '2026-11-23' });
  assert.strictEqual(r.totals.appPaid, 335);
});

const ROWS2 = [
  'From Date:  01/12/2026  Opening Balance:  R100.00',
  '01/12/2026  Payment Received: Bp0028  Payment Received  65.00  165.00',
  '01/12/2026  Payment Received: Bp-0028  Payment Received  10.00  175.00',
  '01/12/2026  Payment Received: Bp 0030  Payment Received  150.00  325.00',
  '01/12/2026  Cash Deposit: Bp0031 Dsr Testville  Cash Deposit  70.00  -0.98  394.02',
  '01/12/2026  Payment Received: Z Ndlela  Payment Received  75.00  469.02',
  '01/12/2026  Payment Received: Bp0033  Payment Received  75.00  544.02',
  '01/12/2026  Payment Received: Bp0034  Payment Received  75.00  619.02',
];
const ROSTER2 = [{ bp: 'BP-0028', n: 'Modi', s: 'Test' }, { bp: 'BP-0030', n: 'Anna', s: 'Test' }, { bp: 'BP-0031', n: 'Lindi', s: 'Test' },
  { bp: 'BP-0040', n: 'Mabusi', s: 'Ndlela' }, { bp: 'BP-0041', n: 'Zamandlela', s: 'Ndlela' }, { bp: 'BP-0033', n: 'Waiting', s: 'Test' }, { bp: 'BP-0034', n: 'Done', s: 'Test' }];
const pay = (no, bp, amount, k = 'L') => ({ no, bp, amount, paidOn: '2026-12-01', method: 'EFT', k });

test('money check: split and uneven payments, initials, waiting payments and lines dealt with before', () => {
  const parsed = parseStatement(ROWS2);
  const doneKey = lineKey(parsed.lines.find((l) => /Bp0034/.test(l.desc)));
  const figures = {
    regFee: 65, levy: 75,
    payments: [pay('P-0001', 'BP-0028', 75), pay('P-0002', 'BP-0030', 75), pay('P-0003', 'BP-0030', 75, 'A'), pay('P-0004', 'BP-0031', 75), pay('P-0005', 'BP-0034', 75), { ...pay('P-0006', 'BP-0030', 65, 'R'), paidOn: '2026-11-20', seen: true }],
    waiting: [pay('P-0009', 'BP-0033', 75)],
    settled: { [doneKey]: { payNos: ['P-0005'], bp: 'BP-0034', note: 'Checked by hand' } },
  };
  const r = reconcile({ parsed, figures, roster: ROSTER2, coverFrom: '2026-11-23' });
  const by = (no) => r.matched.filter((m) => m.nos.includes(no));
  assert.strictEqual(by('P-0001').length, 2, 'R65 + R10 in the bank is the one R75 payment');
  assert.deepStrictEqual(by('P-0002')[0].nos.sort(), ['P-0002', 'P-0003'], 'R150 in the bank is two R75 payments');
  assert.strictEqual(by('P-0004')[0].extra, -5, 'R70 deposited for R75 is within R5');
  assert.deepStrictEqual(r.groups.A.map((x) => x.bp), ['BP-0041'], '"Z Ndlela" is Zamandlela, not Mabusi');
  assert.deepStrictEqual(r.groups.W.map((x) => x.have), ['P-0009 R75'], 'a payment waiting for a check is found');
  assert.deepStrictEqual(r.groups.S.map((x) => x.todo), ['Checked by hand'], 'a line saved as dealt with is not a problem again');
  assert.deepStrictEqual(r.groups.E, [], 'P-0005 is accounted for by the saved line');
  assert.ok(!r.seen.includes('P-0009'), 'waiting payments are not marked as seen');
  assert.deepStrictEqual(r.waitSeen, ['P-0009'], 'but they are listed to be marked on To do');
  assert.strictEqual(lineKey(parsed.lines[0]), lineKey({ ...parsed.lines[0] }), 'the same line gives the same key');
  assert.notStrictEqual(lineKey(parsed.lines[5]), lineKey(parsed.lines[6]), 'same amount, different line, different key');
});

test('money check: a name shared by members with no initial is not guessed', () => {
  const parsed = parseStatement(['From Date:  01/12/2026  Opening Balance:  R0.00', '01/12/2026  Payment Received: Ndlela  Payment Received  75.00  75.00']);
  const r = reconcile({ parsed, figures: { regFee: 65, levy: 75, payments: [] }, roster: ROSTER2, coverFrom: '2026-11-23' });
  assert.strictEqual(r.groups.C.length, 1); assert.match(r.groups.C[0].todo, /More than one member/);
});

test('money check: the name on the bank statement or the proof reference links a line in someone else\'s name', () => {
  const parsed = parseStatement(['From Date:  01/12/2026  Opening Balance:  R0.00',
    '01/12/2026  Payment Received: X Sample  Payment Received  75.00  75.00',
    '01/12/2026  PayShap Payment Received: Funeral Busizwe  Payment Received  75.00  150.00']);
  const figures = { regFee: 65, levy: 75, payments: [
    { ...pay('P-0010', 'BP-0098', 75), bankRef: 'X Sample' },
    { ...pay('P-0011', 'BP-0099', 75), proofRef: 'Funeral Busizwe' },
  ] };
  const r = reconcile({ parsed, figures, roster: ROSTER2, coverFrom: '2026-11-23' });
  assert.deepStrictEqual(r.matched.map((m) => m.nos[0]), ['P-0010', 'P-0011']);
  assert.ok(r.matched.every((m) => m.byRef));
  assert.deepStrictEqual(r.groups.E, []);
});

test('money check: suggested pairs by amount and day, in the order of the proof times', () => {
  const parsed = parseStatement(['From Date:  01/12/2026  Opening Balance:  R0.00',
    '01/12/2026  Payment Received: Somebody Else  Payment Received  75.00  75.00',
    '01/12/2026  Payment Received: Another Person  Payment Received  75.00  150.00',
    '01/12/2026  Cash Deposit: Cash Dep Testville  Cash Deposit  80.00  -1.12  228.88']);
  const figures = { regFee: 65, levy: 75, payments: [
    { ...pay('P-0021', 'BP-0030', 75), proofTimes: ['15:10'] },
    { ...pay('P-0020', 'BP-0031', 75), proofTimes: ['09:05'] },
    { ...pay('P-0022', 'BP-0033', 75), method: 'Cash deposit' },
    { ...pay('P-0023', 'BP-0034', 75), paidOn: '2026-11-20' },
  ] };
  const r = reconcile({ parsed, figures, roster: ROSTER2, coverFrom: '2026-11-23' });
  const could = (desc) => r.groups.C.find((x) => x.line.includes(desc)).could.map((c) => c.no);
  assert.strictEqual(could('Somebody Else')[0], 'P-0020', 'the first R75 of the day goes with the earliest proof time');
  assert.strictEqual(could('Another Person')[0], 'P-0021');
  assert.strictEqual(could('Cash Dep')[0], 'P-0022', 'a cash deposit line prefers a cash deposit payment');
  assert.ok(!could('Somebody Else').includes('P-0023'), 'not a payment from another week');
  assert.strictEqual(r.groups.C[0].could[0].time, '09:05');
});

test('money check: a line keeps its key when another export cuts its text differently', () => {
  const a = parseStatement(['From Date:  16/11/2026  Opening Balance:  R3 647.20', '16/11/2026  Cash Deposit: Cash Dep Tongaat Mai Ncr Tongaat Main 2nd Cash Deposit  70.00  -0.98  3 716.22']);
  const b = parseStatement(['From Date:  16/11/2026  Opening Balance:  R3 647.20', '16/11/2026  Cash Deposit: Cash Dep Tongaat Mai Ncr Tongaat Main  Cash Deposit  70.00  -0.98  3 716.22']);
  assert.notStrictEqual(a.lines[0].desc, b.lines[0].desc);
  assert.strictEqual(lineKey(a.lines[0]), lineKey(b.lines[0]));
});

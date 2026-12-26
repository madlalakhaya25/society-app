// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.59.0, Bank vs app R3: a statement from the CSV file Capitec gives (web/admin/bankcsv.js). The rows become the same lines as a PDF
// read on the phone, with the same keys, and are kept only when every row was read and each balance follows from the one before it to
// the cent; otherwise the row of the file is named and nothing is kept. The server's own check (banklines.cleanStatement) agrees.
// Every row, name and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { parseCsvStatement, csvRows, centsOf, dayOf, columnsOf, isCsvFile } from '../../web/admin/bankcsv.js';
import { cleanStatement } from '../../supabase/functions/api/lib/banklines.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';

// The layout of Capitec's transaction download (newest first), invented rows.
const CAPITEC = `Nr,Account,Posting Date,Transaction Date,Description,Original Description,Parent Category,Category,Money In,Money Out,Fee,Balance
4,1234,06/12/2026,06/12/2026,Transfer,Transfer To Printing Invented,Transfers,Other,,-400.00,,"1,148.50"
3,1234,05/12/2026,05/12/2026,Payment,Payment Received: Bp0042 N Invented,Income,Other,75.00,,-2.50,"1,548.50"
2,1234,03/12/2026,03/12/2026,Payment,Payment Received: 082 123 4567,Income,Other,"1,000.00",,,"1,476.00"
1,1234,02/12/2026,02/12/2026,Cash,Cash Deposit Town Invented,Income,Other,76.00,,,476.00
`;

test('the Capitec layout, newest first: the same lines as a PDF read, oldest first, with the opening and closing balance', () => {
  const r = parseCsvStatement(CAPITEC);
  assert.ok(!r.error, r.error);
  assert.deepStrictEqual([r.from, r.to, r.opening, r.closing, r.issues], ['2026-12-02', '2026-12-06', 400, 1148.5, []]);
  assert.deepStrictEqual(r.lines.map((l) => [l.d, l.in, l.out, l.fee, l.bal]), [
    ['2026-12-02', 76, 0, 0, 476], ['2026-12-03', 1000, 0, 0, 1476], ['2026-12-05', 75, 0, 2.5, 1548.5], ['2026-12-06', 0, 400, 0, 1148.5]]);
  assert.strictEqual(r.lines[2].desc, 'Payment Received: Bp0042 N Invented', 'the bank\'s own words (Original Description)');
  // The server's check keeps it, with the same keys a PDF read of the same lines gets (so a line is never kept twice).
  const s = cleanStatement(r);
  assert.ok(!s.error, s.error);
  assert.deepStrictEqual(s.lines.map((l) => l.key), r.lines.map((l) => lineKey(l)));
});

test('other common layouts: one Amount column, semicolons, decimal commas, "R", yyyy-mm-dd, an opening balance row', () => {
  const r = parseCsvStatement('\uFEFFDate;Description;Amount (R);Balance (R)\r\n2026-12-01;Opening balance;;500,00\r\n2026-12-02;PAYMENT RECEIVED BP0007;R 75,00;575,00\r\n2026-12-03;"TRANSFER; PRINTING";-R 400,00;175,00\r\n');
  assert.ok(!r.error, r.error);
  assert.deepStrictEqual([r.opening, r.closing, r.lines.length], [500, 175, 2]);
  assert.deepStrictEqual(r.lines.map((l) => [l.d, l.in, l.out, l.desc]), [['2026-12-02', 75, 0, 'PAYMENT RECEIVED BP0007'], ['2026-12-03', 0, 400, 'TRANSFER; PRINTING']]);
  // Debit and Credit columns, and a tab-separated file.
  const t = parseCsvStatement('Transaction Date\tDetails\tDebit\tCredit\tBalance\n3/12/2026\tPAYMENT\t\t75.00\t175.00\n4/12/2026\tFEE\t7.50\t\t167.50\n');
  assert.deepStrictEqual(t.lines.map((l) => [l.d, l.in, l.out]), [['2026-12-03', 75, 0], ['2026-12-04', 0, 7.5]]);
  assert.strictEqual(t.opening, 100);
});

test('a balance that does not add up names the row of the file, and nothing is kept', () => {
  const bad = CAPITEC.replace('"1,548.50"', '"1,549.50"');
  const r = parseCsvStatement(bad);
  assert.match(r.error, /^Row 3 \(5 Dec 2026\) does not add up: R1,476\.00 before it, R75\.00 in, R2\.50 bank fee, but R1,549\.50 after it\. Nothing was kept\./);
  assert.ok(!/Invented|Bp0042/.test(r.error), 'never the row\'s words');
  // A missing row breaks the chain at the row after it.
  const gap = CAPITEC.split('\n').filter((l) => !l.startsWith('2,')).join('\n');
  assert.match(parseCsvStatement(gap).error, /^Row 3 \(5 Dec 2026\) does not add up: R476\.00 before it/);
  // The file's closing balance must be where the rows end.
  assert.match(parseCsvStatement('Date,Description,Amount,Balance\n2026-12-02,A,75.00,175.00\n,Closing balance,,180.00\n').error, /rows end at R175\.00, but the closing balance in the file is R180\.00/);
});

test('bad rows are refused with their row number: a date, an amount, an empty balance, money in and out, no amount', () => {
  const H = 'Posting Date,Description,Money In,Money Out,Balance\n';
  assert.match(parseCsvStatement(`${H}2026-12-02,A,75.00,,175.00\n31/02/2026,B,75.00,,250.00\n`).error, /^Row 3: the date could not be read/);
  assert.match(parseCsvStatement(`${H}2026-12-02,A,75.0O,,175.00\n`).error, /^Row 2 \(2 Dec 2026\): an amount could not be read/);
  assert.match(parseCsvStatement(`${H}2026-12-02,A,75.00,,\n`).error, /^Row 2 \(2 Dec 2026\): the balance is empty/);
  assert.match(parseCsvStatement(`${H}2026-12-02,A,75.00,10.00,165.00\n`).error, /money in or money out, not both/);
  assert.match(parseCsvStatement(`${H}2026-12-02,A,,,100.00\n`).error, /has no amount/);
  assert.match(parseCsvStatement('Name,Value\nA,1\n').error, /no columns for the date, the money and the balance/);
  assert.match(parseCsvStatement(H).error, /No transactions/);
  // A row number counts the file's lines (a quoted line break inside a description does not shift the next row's number wrongly).
  assert.match(parseCsvStatement(`${H}2026-12-02,"A\nB",75.00,,175.00\n2026-12-03,C,x,,250.00\n`).error, /^Row 4 \(3 Dec 2026\)/);
});

test('the small readers', () => {
  assert.deepStrictEqual(['R1,500.00', '1 500,00', '1500', '(75.00)', '75.00-', '-R 12.50', '', 'abc', '1,50,0'].map(centsOf), [150000, 150000, 150000, -7500, -7500, -1250, 0, NaN, NaN]);
  assert.deepStrictEqual(['03/12/2026', '3/12/2026', '2026-12-03', '2026/12/03', '03-12-2026 10:22', '2026-12-03T10:00', '12/31/2026', '2026-02-30', 'x'].map(dayOf),
    ['2026-12-03', '2026-12-03', '2026-12-03', '2026-12-03', '2026-12-03', '2026-12-03', '', '', '']);
  assert.deepStrictEqual(columnsOf(['Posting Date', 'Description', 'Money In (R)', 'Money Out (R)', 'Fees (R)', 'Balance (R)']), { date: 0, desc: 1, in: 2, out: 3, fee: 4, bal: 5 });
  assert.deepStrictEqual(csvRows('a,"b ""c""",d\n\n1,2,3').map((r) => [r.n, r.cells]), [[1, ['a', 'b "c"', 'd']], [3, ['1', '2', '3']]]);
  assert.deepStrictEqual([isCsvFile({ name: 'statement.CSV' }), isCsvFile({ name: 'x', type: 'text/csv' }), isCsvFile({ name: 'statement.pdf', type: 'application/pdf' })], [true, true, false]);
});

test('Bank and fixes takes the PDF and the CSV in one upload, and the page works offline (bankcsv.js is in the saved copy)', () => {
  const page = readFileSync(new URL('../../web/admin/bankgap.js', import.meta.url), 'utf8');
  // 2.90.0: one file field for both, and nothing else asks for a file.
  assert.match(page, /type="file"[^>]*accept="\.csv,text\/csv[^"]*application\/pdf/);
  assert.strictEqual((page.match(/type="file"/g) || []).length, 1);
  assert.match(page, /The PDF or the CSV file from Capitec/);
  assert.match(page, /parseCsvStatement\(await file\.text\(\)\)/);
  assert.match(readFileSync(new URL('../../web/admin/sw.js', import.meta.url), 'utf8'), /'bankcsv\.js'/);
});

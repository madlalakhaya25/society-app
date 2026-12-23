// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.59.0, Bank vs app R3: a bank statement as a CSV file (the transactions downloaded from Capitec's app or internet banking), beside
// the PDF. Capitec does not publish the layout of its CSV, so the common column names are read: the date ("Posting Date", "Date",
// "Transaction Date"), the words ("Description", "Original Description", "Transaction Description"), the money ("Money In" and
// "Money Out", or one "Amount" column with a minus for money out), the bank's fee ("Fee", "Fees") and "Balance"; "(R)" after a
// name is fine. Dates as 03/12/2026 or 2026-12-03; amounts as 1500.00, R1,500.00, 1 500,00 or -75.00. Rows may be newest first.
// The rows become the same lines as a PDF read on the phone (reconcile.js parseStatement: { d, desc, in, out, fee, bal }), and are
// checked the same way before anything is sent: every row read, and each balance is the one before it plus money in, less money out
// and the fee, to the cent. The first row that does not is named by its row number in the file, and nothing is kept. The server checks
// it all again (lib/banklines.js cleanStatement). Pure: no screen, no network. Errors never repeat a row's words.

const DAY = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (d) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : d; };
const rc = (c) => { const a = Math.abs(c); return `${c < 0 ? '-' : ''}R${String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${String(a % 100).padStart(2, '0')}`; };
/** The most rows one file may have (as banklines.js MAX_LINES). */
export const MAX_ROWS = 3000;

/** The cells of a CSV text, row by row (quotes, "" inside quotes, commas, semicolons or tabs). Each row keeps its line number. */
export function csvRows(text) {
  const t = String(text || '').replace(/^\uFEFF/, '');
  const first = (t.split(/\r?\n/).find((l) => l.trim()) || '');
  const count = (ch) => first.split(ch).length - 1;
  const sep = count(';') > count(',') && count(';') >= count('\t') ? ';' : count('\t') > count(',') ? '\t' : ',';
  const rows = [];
  let row = [], cell = '', q = false, line = 1, start = 1;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else { if (ch === '\n') line++; cell += ch; }
      continue;
    }
    if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      row.push(cell); rows.push({ n: start, cells: row.map((c) => c.trim()) }); row = []; cell = ''; line++; start = line;
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push({ n: start, cells: row.map((c) => c.trim()) }); }
  return rows.filter((r) => r.cells.some((c) => c !== ''));
}

/** "R1,500.00", "1 500,00", "-75.00", "(75.00)", "75.00-" as cents; NaN when it is not an amount; 0 for an empty cell. */
export function centsOf(v) {
  let s = String(v == null ? '' : v).replace(/[\s\u00a0]/g, '').replace(/^R/i, '').replace(/^-R/i, '-');
  if (!s) return 0;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
  if (/^-/.test(s)) { neg = !neg; s = s.slice(1); }
  s = s.replace(/^R/i, '');
  if (s.includes(',') && s.includes('.')) s = s.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  const c = Math.round(Number(s) * 100);
  return neg ? -c : c;
}

/** "03/12/2026", "3/12/2026", "03-12-2026", "2026-12-03", "2026/12/03" (a time after it is fine) as "2026-12-03"; '' when not a date. */
export function dayOf(v) {
  const s = String(v || '').trim();
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d)(?:\b|T|\s|$)/);
  let d = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
  if (!m) { m = s.match(/^(20\d\d)[/.-](\d{1,2})[/.-](\d{1,2})(?:\b|T|\s|$)/); d = m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : ''; }
  return DAY.test(d) && !Number.isNaN(Date.parse(d)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d ? d : '';
}

/** The column names this reads, best first. "(R)" and other brackets, dots and case do not matter. */
const NAMES = {
  date: ['posting date', 'date', 'transaction date', 'value date'],
  desc: ['original description', 'description', 'transaction description', 'details', 'narrative', 'reference'],
  in: ['money in', 'credit', 'credits', 'deposits', 'deposit', 'amount in'],
  out: ['money out', 'debit', 'debits', 'withdrawals', 'withdrawal', 'amount out'],
  fee: ['fee', 'fees', 'bank fee', 'bank fees', 'service fee', 'charges'],
  amount: ['amount', 'transaction amount'],
  bal: ['balance', 'running balance', 'available balance'],
};
const plainName = (h) => String(h || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
/** Where each column is in a header row, or null when this is not the header (it needs a date, a balance and the money). */
export function columnsOf(cells) {
  const names = cells.map(plainName), col = {};
  for (const [k, list] of Object.entries(NAMES)) { for (const n of list) { const i = names.indexOf(n); if (i >= 0) { col[k] = i; break; } } }
  return col.date != null && col.bal != null && (col.in != null || col.out != null || col.amount != null) ? col : null;
}

/**
 * A Capitec CSV statement read and checked (pure). Returns what reconcile.js parseStatement returns for a PDF ({ from, to, opening,
 * closing, issues: [], lines: [{ d, desc, in, out, fee, bal }] }, rands), or { error } in plain words naming the row of the file.
 */
export function parseCsvStatement(text) {
  const rows = csvRows(text);
  const h = rows.findIndex((r) => columnsOf(r.cells));
  if (h < 0) return { error: 'This CSV file has no columns for the date, the money and the balance. Download the transactions from Capitec again as CSV, or use the statement PDF.' };
  const col = columnsOf(rows[h].cells);
  const cell = (r, k) => (col[k] == null ? '' : r.cells[col[k]] || '');
  const list = [];
  let opening = null, closing = null;
  for (const r of rows.slice(h + 1)) {
    const where = `Row ${r.n}`;
    const rawDay = cell(r, 'date'), desc = cell(r, 'desc').replace(/\s+/g, ' ').trim();
    const nums = { in: centsOf(cell(r, 'in')), out: centsOf(cell(r, 'out')), fee: centsOf(cell(r, 'fee')), amount: centsOf(cell(r, 'amount')), bal: centsOf(cell(r, 'bal')) };
    // A row the bank adds before or after the transactions ("Opening balance", "Closing balance"): its balance is kept, nothing else.
    if (/^(opening|closing) balance|balance brought forward|balance carried forward/i.test(desc) || (!rawDay && /balance/i.test(r.cells.join(' ')))) {
      if (Number.isFinite(nums.bal) && cell(r, 'bal') !== '') { if (/opening|brought/i.test(r.cells.join(' '))) opening = nums.bal; else closing = nums.bal; }
      continue;
    }
    const d = dayOf(rawDay);
    if (!d) return { error: `${where}: the date could not be read. Use dates like 03/12/2026 or 2026-12-03. Nothing was kept.` };
    if (!['in', 'out', 'fee', 'amount', 'bal'].every((k) => Number.isFinite(nums[k]))) return { error: `${where} (${day(d)}): an amount could not be read. Nothing was kept.` };
    if (cell(r, 'bal') === '') return { error: `${where} (${day(d)}): the balance is empty. Nothing was kept.` };
    let inn = Math.abs(nums.in), out = Math.abs(nums.out);
    if (col.in == null && col.out == null) { inn = nums.amount > 0 ? nums.amount : 0; out = nums.amount < 0 ? -nums.amount : 0; }
    else if (col.out == null && nums.in < 0) { out = -nums.in; inn = 0; } // one "Money in" column with a minus for money out
    if (inn > 0 && out > 0) return { error: `${where} (${day(d)}): a row has money in or money out, not both. Nothing was kept.` };
    const fee = Math.abs(nums.fee);
    if (!inn && !out && !fee) return { error: `${where} (${day(d)}): the row has no amount. Nothing was kept.` };
    list.push({ n: r.n, d, desc: desc.slice(0, 200), in: inn, out, fee, bal: nums.bal });
  }
  if (!list.length) return { error: 'No transactions were found in that CSV file.' };
  if (list.length > MAX_ROWS) return { error: `A statement can have at most ${MAX_ROWS} lines. Download a shorter period.` };
  // Newest first (as the app shows them): turned round, so each balance follows the one before it.
  const chain = (ls, open) => {
    let bal = open;
    for (const l of ls) { if (bal + l.in - l.out - l.fee !== l.bal) return { bad: l, before: bal }; bal = l.bal; }
    return { end: bal };
  };
  const openOf = (ls) => (opening != null ? opening : ls[0].bal - ls[0].in + ls[0].out + ls[0].fee);
  const asc = list[0].d <= list[list.length - 1].d ? list : list.slice().reverse();
  let use = asc, got = chain(asc, openOf(asc));
  if (got.bad && list[0].d === list[list.length - 1].d) { const other = asc.slice().reverse(), g2 = chain(other, openOf(other)); if (!g2.bad) { use = other; got = g2; } }
  if (got.bad) {
    const l = got.bad;
    const what = [l.in ? `${rc(l.in)} in` : '', l.out ? `${rc(l.out)} out` : '', l.fee ? `${rc(l.fee)} bank fee` : ''].filter(Boolean).join(', ');
    return { error: `Row ${l.n} (${day(l.d)}) does not add up: ${rc(got.before)} before it, ${what}, but ${rc(l.bal)} after it. Nothing was kept. Check that no row is missing or changed.` };
  }
  for (let i = 1; i < use.length; i++) if (use[i].d < use[i - 1].d) return { error: `Row ${use[i].n} (${day(use[i].d)}) is out of date order. Nothing was kept.` };
  if (closing != null && closing !== got.end) return { error: `The rows end at ${rc(got.end)}, but the closing balance in the file is ${rc(closing)}. Nothing was kept.` };
  const open = openOf(use);
  return { from: use[0].d, to: use[use.length - 1].d, opening: open / 100, closing: got.end / 100, issues: [],
    lines: use.map((l) => ({ d: l.d, desc: l.desc, in: l.in / 100, out: l.out / 100, fee: l.fee / 100, bal: l.bal / 100 })) };
}

/** Is this file a CSV (by its name or type), not a PDF? */
export const isCsvFile = (f) => !!f && (/\.csv$/i.test(String(f.name || '')) || /csv|comma-separated/i.test(String(f.type || '')));

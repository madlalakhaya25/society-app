// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.56.0, Bank vs app (the owner, 23 December 2026: "tying payments to bank lines one by one... the bank vs app thing is still hard
// to understand and follow or fix"). Until now only a statement's dates and balances were kept, so every tie needed the PDF read
// again on the phone. Now every line of a statement is kept when it is saved (bankLines/{key}, admins only: the text of a money-in
// line can hold a payer's name, so it is never in a member read and never in the activity log), with one record per statement
// (bankStatements/{from_to}: its balances and the keys of its lines), so Bank vs app can explain the gap without the PDF.
// These are the pure rules (tested with made-up data); lib/adminbankgap.js reads and saves.
//
// One key per bank line everywhere: the money check's lineKey (date, money in, money out, fee and the balance after the line). Lines
// recorded as payments before 2.56.0 (deposits/line…) were keyed by a hash of the date, money in and balance; those documents are not
// renamed (their ids are used by payments, the log and the bank line repair). Instead the app reads both: depositIds gives the old
// id a line had, and a deposit recorded from now on also carries lineKey. adminBankKeys can add lineKey to the old ones (a dry run
// first; it only adds a field, so running it twice changes nothing).
import { lineKey } from './reconcile.js';

/**
 * 2.92.4 (the review of #362): a statement record (statementLines/{key}) that is only a note an admin or Claude saved, with nothing
 * else on it: no payment (so it is never bank proof), not booked, no cash batch, no other money or proposal, no hand tie and no seen
 * mark. Only such a record may be taken off by one admin ("Take the note off") or written over by a new note; anything else is a tie
 * or a booking, which only Put back (two admins) or its own undo changes. Its fields must all be a note's (an unknown field is not).
 */
const NOTE_FIELDS = new Set(['key', 'd', 'desc', 'amount', 'payNos', 'bp', 'note', 'rest', 'reasonCode', 'why', 'by', 'byEmail', 'at', 'robot']);
export const pureNote = (t) => !!t && typeof t === 'object' && !(Array.isArray(t.payNos) && t.payNos.length) && Object.keys(t).every((k) => NOTE_FIELDS.has(k));
/** What one admin reads when the record is more than a note. */
export const NOT_A_NOTE = 'This line is tied, booked or linked, not only a note. Use Put back (two admins).';
/**
 * 2.85.0 (banktools.js, tieHandMoney): is this saved bank line tied to money paid ahead an admin added by hand? Then it is used, as a line
 * tied to a payment is: Bank vs app counts it with that money, and it is never recorded, tied, chosen for a top-up or flagged again.
 */
export const handTied = (line) => !!(line && line.handTie && line.handTie.entry);
/** What a person reads when such a line is refused. */
export const HAND_TIED = 'This bank line is tied to money paid ahead that an admin added by hand, so it is already counted. If that is wrong, put it back in Claude\'s proposals, or a super admin unties it in Bank vs app.';
/**
 * 2.101.0 (joinfees.js): what a person reads when a payment that is in a joining fees group is undone, topped up, tied or put in a cash
 * batch: it is taken out of the group first, by two admins like the group itself. '' when it is in none.
 */
export const inGroup = (p, act) => (p && p.joinGroup ? `${p.no} is in the joining fees group ${p.joinGroup}. Take it out there first (Bank and fixes, Joining fees groups), then ${act}.` : '');
/** The same for a bank line's record (statementLines) that is in a group. */
export const lineInGroup = (t) => (t && t.joinGroup ? `This bank line is in the joining fees group ${t.joinGroup}. Take it out there first (Bank and fixes, Joining fees groups).` : '');
/** Whole cents, so a statement is added up exactly. */
/**
 * 2.92.8: the status of a deposit typed by hand (before every statement line was kept) that an admin closed into its saved bank line
 * (olddeposits.js, adminolddeposits.js). Never a claim on the line: the line itself is recorded in Say who paid.
 */
export const ON_LINE = 'on statement';
export const cents = (v) => Math.round(Number(v || 0) * 100);
/** "R1,344.30": rands with a comma between thousands and always the cents (the headline of Bank vs app). */
export const rands = (c) => { const x = Math.round(Number(c || 0)), a = Math.abs(x); return `${x < 0 ? '-' : ''}R${String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${String(a % 100).padStart(2, '0')}`; };
const DAY = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
/** The most lines one statement may have. */
export const MAX_LINES = 3000;
/** The id of a statement's record: its first and last day. */
export const statementId = (from, to) => `${from}_${to}`;
export const STATEMENT_ID = /^20\d\d-\d\d-\d\d_20\d\d-\d\d-\d\d$/;

/**
 * A statement as the phone read it (reconcile.js parseStatement: { from, to, opening, closing, issues, lines }), checked (pure).
 * It is kept only when every line was read and the lines add up exactly, line by line, from the opening balance to the closing
 * balance: a line that was misread would make Bank vs app explain a gap that is not there. Returns { st: { id, from, to, opening,
 * closing }, lines: [{ key, d, desc, in, out, fee, bal }] } or { error } (plain words for the admin; never the text of a line).
 */
export function cleanStatement(p) {
  const x = p || {};
  const from = String(x.from || ''), to = String(x.to || '');
  if (!DAY.test(from) || !DAY.test(to) || from > to) return { error: 'Please check the statement dates.' };
  if (!Number.isFinite(Number(x.opening)) || x.opening === null || x.opening === '' || !Number.isFinite(Number(x.closing)) || x.closing === null || x.closing === '') return { error: 'The opening or closing balance could not be read. Choose the statement PDF from the bank again.' };
  const issues = Array.isArray(x.issues) ? x.issues.length : 0;
  if (issues) return { error: `${issues} ${issues === 1 ? 'line' : 'lines'} of the statement could not be read exactly, so it was not kept. Download the statement from the bank again (PDF) and choose it again.` };
  const raw = Array.isArray(x.lines) ? x.lines : [];
  if (!raw.length) return { error: 'No transactions were found in that statement.' };
  if (raw.length > MAX_LINES) return { error: `A statement can have at most ${MAX_LINES} lines. Save a shorter one.` };
  const lines = [], keys = new Set();
  let bal = cents(x.opening);
  for (let i = 0; i < raw.length; i++) {
    const l = raw[i] || {}, d = String(l.d || ''), where = `Line ${i + 1} (${d || 'no date'})`;
    if (!DAY.test(d) || d < from || d > to) return { error: `${where}: its date is not inside the statement's dates.` };
    const nums = ['in', 'out', 'fee', 'bal'].map((k) => Number(l[k] || 0));
    if (!nums.every(Number.isFinite)) return { error: `${where}: an amount could not be read.` };
    const [inn, out, fee, after] = nums.map(cents);
    if (inn < 0 || out < 0 || fee < 0) return { error: `${where}: an amount is below zero.` };
    if (inn > 0 && out > 0) return { error: `${where}: a line has money in or money out, not both.` };
    if (!inn && !out && !fee) return { error: `${where}: the line has no amount.` };
    if (bal + inn - out - fee !== after) return { error: `${where} does not add up: ${rands(bal)} before it, ${inn ? `${rands(inn)} in` : `${rands(out)} out`}${fee ? `, ${rands(fee)} bank fee` : ''}, but ${rands(after)} after it. The statement was not kept.` };
    bal = after;
    const line = { d, desc: String(l.desc || '').replace(/\s+/g, ' ').trim().slice(0, 200), in: inn / 100, out: out / 100, fee: fee / 100, bal: after / 100 };
    line.key = lineKey(line);
    if (keys.has(line.key)) return { error: `${where} is exactly the same as another line (date, amounts and balance). The statement was not kept.` };
    keys.add(line.key);
    lines.push(line);
  }
  if (bal !== cents(x.closing)) return { error: `The lines end at ${rands(bal)}, but the closing balance is ${rands(cents(x.closing))}. The statement was not kept.` };
  return { st: { id: statementId(from, to), from, to, opening: cents(x.opening) / 100, closing: cents(x.closing) / 100 }, lines };
}

/** Money in, money out and bank fees of some lines, in cents. */
export function lineTotals(lines) {
  const t = { in: 0, out: 0, fee: 0, count: 0 };
  for (const l of lines || []) { t.in += cents(l.in); t.out += cents(l.out); t.fee += cents(l.fee); t.count += 1; }
  return t;
}

async function sha256hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
/**
 * The id a deposit recorded from this money-in line had before 2.56.0 (adminpay.js adminRecordFromStatement: the date, money in and
 * the balance after the line), or '' for a line with no money in.
 */
export async function depositId(line) {
  if (!(cents(line && line.in) > 0)) return '';
  const text = `${line.d}|${Number(line.in).toFixed(2)}|${Number(line.bal).toFixed(2)}`;
  // 2.88.3: the same line always gives the same id, so each is worked out once in this server's memory. Every bulk accept of "set the
  // method" worked out all 946 bank lines' ids again for every row (about 50 ms of the server's 2 s of CPU a row): "CPU Time exceeded".
  const known = IDS.get(text);
  if (known) return known;
  const id = 'line' + (await sha256hex(text)).slice(0, 24);
  if (IDS.size >= IDS_MAX) IDS.delete(IDS.keys().next().value); // the oldest first
  IDS.set(text, id);
  return id;
}
/** depositId's answers kept (the line's date, money in and balance => id): at most IDS_MAX, a few hundred KB. */
const IDS = new Map();
const IDS_MAX = 20000;
/** Map(old deposit id => line key) for the money-in lines given. */
export async function depositIds(lines) {
  const out = new Map();
  for (const l of lines || []) { const id = await depositId(l); if (id) out.set(id, l.key); }
  return out;
}

/**
 * Which bank line each deposit is (pure). deposits: every deposit; lines: the saved bank lines; ids: depositIds(lines). Exact: the
 * deposit's own lineKey (2.56.0), or its old id. Read only (never saved): a deposit added by hand (no key at all) is the one money-in
 * line of its date and amount, when exactly one line fits and no other deposit is that line (2.85.0: never a line tied to money added by
 * hand). Returns Map(deposit id => line key).
 */
export function depositKeys(deposits, lines, ids = new Map()) {
  const out = new Map(), used = new Set();
  const known = new Set((lines || []).map((l) => l.key));
  for (const d of deposits || []) {
    if (!d || !d.id) continue;
    const k = d.lineKey && known.has(d.lineKey) ? d.lineKey : ids.get(d.id) || '';
    if (k) { out.set(d.id, k); used.add(k); }
  }
  const byDay = new Map();
  // A line tied to money added by hand (handTied) is that money: never the line of a deposit by date and amount (the security review of #331).
  for (const l of lines || []) if (cents(l.in) > 0 && !handTied(l)) { const k = `${l.d}|${cents(l.in)}`; byDay.set(k, (byDay.get(k) || []).concat([l.key])); }
  const want = new Map();
  for (const d of deposits || []) {
    if (!d || !d.id || out.has(d.id) || d.lineKey) continue;
    const fit = (byDay.get(`${d.date}|${cents(d.amount)}`) || []).filter((k) => !used.has(k));
    if (fit.length === 1) want.set(d.id, fit[0]);
  }
  const count = new Map();
  for (const k of want.values()) count.set(k, (count.get(k) || 0) + 1);
  for (const [id, k] of want) if (count.get(k) === 1) out.set(id, k);
  // 2.92.8 (the review of #365): a deposit typed by hand that an admin closed into its saved line (ON_LINE) claims nothing: the line is
  // what is recorded. It takes part above exactly as it did while open, so a link never changes another deposit's line (a set-aside or
  // assigned deposit's line is a note or a tie on This statement); it is only left out of the answer.
  for (const d of deposits || []) if (d && d.status === ON_LINE) out.delete(d.id);
  return out;
}

/**
 * The one-time step for deposits recorded before 2.56.0 (pure): the deposits whose old id is a saved line and that do not carry
 * lineKey yet. Returns { add: [{ id, key }], have: n (already carry it), left: n (not found among the saved lines yet) }. Running it
 * again after the add finds nothing more to add.
 */
export function depositKeyPlan(deposits, ids) {
  const add = [];
  let have = 0, left = 0;
  for (const d of deposits || []) {
    if (!d || !d.id || !/^line[0-9a-f]{24}$/.test(d.id)) continue;
    if (d.lineKey) { have += 1; continue; }
    const k = ids.get(d.id);
    if (k) add.push({ id: d.id, key: k }); else left += 1;
  }
  return { add, have, left };
}

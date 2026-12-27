// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.41.0, money out from the bank statement, booked in the ledger (the owner, 21 December 2026: "was hoping you would record and
// balance out everything"). The nightly check "Bank and ledger: each side within R50" (nightcheck.js 'statement') compares what
// the bank went up by with what the ledger went up by. Money that left the bank and was never booked (society costs paid by
// transfer, the bank's own charges, the bank fee on a payment to a family) makes the two differ. Until now each had to be typed by
// hand in Record other money, and a bank fee on a family's payment could not be booked against the payout at all.
//   1. The money-out lines of a statement are saved as they are (bankOut/{line key}, the same key as the money check makes, from the
//      date, money in, money out, fee and the balance after the line): by a full admin from the statement PDF (Money > Bank
//      statement check, "Save the money-out lines") or by Claude (the robot, robot.mjs book-out). A line is saved once, never changed.
//   2. Claude or a super admin suggests a booking (outBookings/{id}, open): one line that is a society cost, the bank charges of one
//      month (the fee column and the fee lines of that month, summed), or the bank fee on a payment to a family: what the bank sent
//      less what the family received (C-…, part n), booked against that payout as the "Bank fees" line of C-0002 was.
//   3. A super admin checks every open booking again now (a dry run: OK, by hand with why, or gone) and asks for the OK ones with one
//      reason: one F-… fix of kind bookOut (fixes.js, TWO_ADMIN_FIXES). Nothing changes until a different full admin approves it.
//   4. Approved: everything is checked again; each booking is made in its own transaction: one ledger entry (money out, on the bank
//      line's date, so the statement check counts it), the line's part marked booked (bankOut.booked.out or .fee = the booking id), and
//      the booking marked done. A line's money out and its fee can each be booked once only.
// The rules: the asker never approves (fixes.js), nor does the admin who suggested a booking (Claude counts as the super admin it
// works for); every amount equals the bank line exactly (a cost is the line's money out; bank charges are the sum of the parts named,
// all in that month; a payout fee is the line's money out less the part the family received, at most FEE_MAX); a line is booked
// once; Claude never checks, asks, drops or approves. A booking that may already be in the ledger (other money of the same amount
// within 3 days, or a payout of that amount) is by hand, never booked twice. These are the pure rules (tested with made-up data);
// lib/adminmoneyout.js reads the records, asks and books.
// 2.42.1: money-out lines that together make up one other money entry (an admin booked several bank lines by hand as one entry in
// Record other money before 2.41.0, M-0004 and M-0005 in November) are already in the ledger too: inLedger finds them, and they are
// never booked again, by anyone (one bank line to one entry; the lines add up to the entry exactly, to the cent).
import * as rules from './rules.js';
import { lineKey } from './reconcile.js';
import { EVIDENCE_WORDS } from './bankrepair.js';
import { KIND as IN_KIND, inWords } from './moneyin.js'; // 2.93.0: money in with no member (bank interest), booked here too

import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const R = (n) => rand(c2(n)); // 2.58.0: as on every page
/** "R11,000", "R1,234.50": rands with a comma between thousands (the words of 2.42.1, as Fix the money writes them). */
const Rc = (v) => { const x = c2(v), [i, f] = Math.abs(x).toFixed(2).split('.'); return `${x < 0 ? '-' : ''}R${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${f === '00' ? '' : `.${f}`}`; };
/** Whole cents, so amounts that add up are compared exactly. */
const cents = (n) => Math.round(Number(n || 0) * 100);
/** What the second admin approves (fixes.js kind) and what Fix the money calls it. */
export const KIND = 'bookOut';
export const LABEL = 'Money out from the bank statement, booked in the ledger';
/** The most bookings one approval makes, the most a call suggests, and the most lines one call saves. */
export const MAX_ROWS = 100;
export const MAX_SUGGEST = 50;
export const MAX_LINES = 300;
/** The most lines one bank charges booking adds up (one month's fee lines). */
export const MAX_CHARGE_LINES = 200;
/** A bank fee on a payment to a family is never more than this: a bigger difference is not a fee, so it is by hand. */
export const FEE_MAX = 250;
/** A payout is marked paid in the app up to this many days after the bank sent it (and at most 3 days before). */
export const PAYOUT_DAYS = 30;
/** Other money of the same amount this many days either side of a line may be the same money. */
export const NEAR_DAYS = 3;
export const STATUSES = Object.freeze(['open', 'done', 'dropped']);
/** The three kinds, in the words an admin reads. */
export const KINDS = Object.freeze({ cost: 'Society cost', charges: 'Bank charges', payoutFee: 'Bank fee on a payment to a family' });
const LINE_KEY = /^L[0-9a-f]{16}$/;
const REQ = /^C-\d{4,6}$/;
const MONTH = /^20\d\d-(0[1-9]|1[0-2])$/;
const DAY = /^20\d\d-\d\d-\d\d$/;
const PARTS = ['out', 'fee'];
const daysApart = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);

/** "L0123ab": the start of a line key, for an admin (the whole key is kept). */
export const shortKey = (k) => String(k || '').slice(0, 7);
/** A short, stable hash (8 hex) of a text, for booking ids. */
export function hash8(s) {
  let a = 0x811c9dc5;
  for (let i = 0; i < String(s).length; i++) a = Math.imul(a ^ String(s).charCodeAt(i), 16777619) >>> 0;
  return a.toString(16).padStart(8, '0');
}

/**
 * A money-out line of a bank statement, cleaned (pure). l: { d, in, out, fee, bal, desc, key? } as the money check reads it
 * (reconcile.js parseStatement). It needs money out or a fee. The key is made here, the money check's way (reconcile.js lineKey);
 * a key that was sent must be the same. Returns { line: { key, d, in, out, fee, bal, desc } } or { error }.
 */
export function cleanLine(l) {
  const x = l || {};
  const d = String(x.d || '');
  if (!DAY.test(d) || !rules.validPastDate(d, 2020)) return { error: 'd must be the line\'s date, like 2026-12-03.' };
  const nums = ['in', 'out', 'fee', 'bal'].map((k) => Number(x[k] || 0));
  if (!nums.every(Number.isFinite)) return { error: `${d}: in, out, fee and bal must be amounts.` };
  const [inn, out, fee, bal] = nums.map(c2);
  if (inn < 0 || out < 0 || fee < 0) return { error: `${d}: in, out and fee are never negative (out is money that left the bank).` };
  if (!(out > 0) && !(fee > 0)) return { error: `${d}: the line has no money out and no fee.` };
  if (inn > 0 && out > 0) return { error: `${d}: a line has money in or money out, not both.` };
  const key = lineKey({ d, in: inn, out, fee, bal });
  if (x.key && String(x.key) !== key) return { error: `${d}: the key is not the one the money check makes from this line (${shortKey(key)}…). Check the amounts and the balance after the line.` };
  return { line: { key, d, in: inn, out, fee, bal, desc: String(x.desc || '').replace(/\s+/g, ' ').trim().slice(0, 160) } };
}

/** What one part of a line is: its money out, or its fee. */
export const partAmount = (line, part) => c2(part === 'fee' ? (line || {}).fee : (line || {}).out);
/** The booking a part of a line is booked by, or ''. */
export const bookedBy = (line, part) => String(((line || {}).booked || {})[part] || '');

/** Words a reason from Claude may use, besides numbers, dates, amounts and record numbers: never a name. */
export const REASON_WORDS = new Set([...EVIDENCE_WORDS, ...('society cost costs charge charges bank bank\'s service monthly admin airtime data '
  + 'printing print stationery transport travel phone sms notification notifications account interest withdrawal family families support helper '
  + 'payout payouts paid sent through via helper\'s funeral death meeting meetings venue food refreshments repair fees fee transfer transfers '
  + 'immediate payment payments for of on the to fund costs card cards domain website hosting app software subscription office supplies postage '
  + 'november december january february march april may june july august september october nov dec jan feb mar apr jun jul aug sep sept oct').split(' ')]);

/**
 * The reason a booking gives (kept on the ledger entry and in the log), cleaned. A person writes freely (3 to 120 characters);
 * Claude may use only numbers, record numbers and plain words (REASON_WORDS), so a name never reaches the records from it, and the
 * refusal never repeats the words. Returns { reason } or { error }.
 */
export function cleanReason(v, { robot = false } = {}) {
  const w = String(v || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (w.length < 3) return { error: 'Say what the money was for, for example "Society cost: printing".' };
  if (!robot) return { reason: w };
  const tokens = w.split(/[\s,;:()[\]+=/·|"'?!]+/).map((t) => t.replace(/^[.-]+|[.-]+$/g, '')).filter(Boolean);
  const ok = (t) => /^R?\d[\d.,:-]*%?$/.test(t) || /^(BP|P|L|C|M|F)-\d{3,6}$/i.test(t) || LINE_KEY.test(t) || REASON_WORDS.has(t.toLowerCase());
  if (!tokens.every(ok)) return { error: 'A reason from Claude may hold only numbers, dates, amounts, record numbers and plain words such as "society cost", "bank charges", "printing" (never a name). Nothing was saved for this row.' };
  return { reason: w };
}

/**
 * One suggested booking, cleaned (pure). x: { kind: 'cost' | 'charges' | 'payoutFee', amount, reason, lineKey (cost, payoutFee) or
 * lines (charges: line keys, or { key, part: 'out' | 'fee' }), month (charges, YYYY-MM), request (payoutFee, C-…), part (payoutFee:
 * the part number, 0 for a family paid in one go) }. robot: the reason's stricter words. Returns { row } or { error }.
 * row: { id, kind, amount, reason, items: [{ key, part }], month?, request?, part? }. A cost and a payout fee are the money out of one
 * line (part 'out'); bank charges name each line's part (a bare key: its fee when it has one, else its money out, decided when it
 * is checked: part 'auto').
 */
export function cleanRow(x, { robot = false } = {}) {
  const r = x || {};
  const kind = Object.prototype.hasOwnProperty.call(KINDS, r.kind) ? r.kind : '';
  if (!kind) return { error: 'kind must be "cost", "charges" or "payoutFee".' };
  const amount = c2(r.amount);
  if (!(amount >= 0.01 && amount <= 100000) || Math.abs(Number(r.amount) - amount) > 1e-9) return { error: `${kind}: amount must be in rands and cents, from R0.01 to R100,000.` };
  const why = cleanReason(r.reason, { robot });
  if (why.error) return why;
  let items, extra = {};
  if (kind === 'charges') {
    const month = String(r.month || '');
    if (!MONTH.test(month)) return { error: 'charges: month must be the statement month, like 2026-11.' };
    const list = Array.isArray(r.lines) ? r.lines : [];
    if (!list.length || list.length > MAX_CHARGE_LINES) return { error: `charges: name 1 to ${MAX_CHARGE_LINES} lines.` };
    items = list.map((l) => (typeof l === 'string' ? { key: l, part: 'auto' } : { key: String((l || {}).key || ''), part: PARTS.includes((l || {}).part) ? l.part : 'auto' }));
    if (!items.every((i) => LINE_KEY.test(i.key))) return { error: 'charges: each line must be a bank line key like L0123456789abcdef.' };
    if (new Set(items.map((i) => i.key)).size !== items.length) return { error: 'charges: a line is named twice.' };
    items.sort((a, b) => (a.key < b.key ? -1 : 1));
    extra = { month };
  } else {
    const key = String(r.lineKey || (Array.isArray(r.lines) && typeof r.lines[0] === 'string' ? r.lines[0] : '') || '');
    if (!LINE_KEY.test(key)) return { error: `${kind}: lineKey must be a bank line key like L0123456789abcdef.` };
    items = [{ key, part: 'out' }];
    if (kind === 'payoutFee') {
      const request = String(r.request || ''), part = Number(r.part ?? 0);
      if (!REQ.test(request)) return { error: 'payoutFee: request must be a support request number like C-0005.' };
      if (!Number.isInteger(part) || part < 0 || part > 9) return { error: 'payoutFee: part must be the part number (1, 2 …), or 0 for a family paid in one go.' };
      if (amount > FEE_MAX) return { error: `payoutFee: a bank fee is at most ${R(FEE_MAX)}; a bigger difference is not a fee.` };
      extra = { request, part };
    }
  }
  const row = { kind, amount, reason: why.reason, items, ...extra };
  return { row: { id: rowId(row), ...row } };
}

/**
 * The booking's id: its kind and a hash of what it books, so the same booking is never saved twice (an id already there, in any
 * status, is left as it is) and a corrected one gets a new id. A payout fee is one per part of a request.
 */
export function rowId(r) {
  if (r.kind === 'payoutFee') return `fee-${r.request}${r.part ? `-p${r.part}` : ''}-${hash8(`${r.items[0].key}|${c2(r.amount)}`)}`;
  return `${r.kind === 'cost' ? 'cost' : `chg-${r.month}`}-${hash8(`${r.items.map((i) => `${i.key}:${i.part}`).join(',')}|${c2(r.amount)}`)}`;
}
/** The same booking, for comparing what was asked with what the rules give when it is approved. */
export const rowKey = (r) => [r.id, r.kind, c2(r.amount), (r.items || []).map((i) => `${i.key}:${i.part}`).join(',')].join('|');
/** The ledger entry a booking makes (one per booking; a payout fee is one per part, so a part's fee is never booked twice). */
export const entryId = (r) => (r.kind === 'payoutFee' ? `bank-fee-${r.request}${r.part ? `-p${r.part}` : ''}` : `bank-${r.id}`);

const ok = (more) => ({ state: 'ok', ...more });
const hand = (why) => ({ state: 'hand', why });
const gone = (why) => ({ state: 'gone', why });
const wait = (why) => ({ state: 'wait', why });

/**
 * A payout part as the bank sent it: { amount, fee, day (when it was marked paid), bp, words } for part n of request r (n 0: a
 * family paid in one go), or null when that part is not marked paid.
 */
export function paidPart(r, n) {
  if (!r) return null;
  const parts = Array.isArray(r.parts) ? r.parts.filter((p) => p && Number(p.amount) > 0) : [];
  if (n > 0) {
    const p = parts.find((x) => Number(x.n) === n);
    return p ? { amount: c2(p.amount), fee: c2(p.fee), day: rules.saDay(rules.whenMs(p.paidAt) || rules.whenMs(r.paidAt) || 0), bp: r.bp || '', words: `part ${n} of ${r.no}` } : null;
  }
  if (parts.length || r.status !== 'paid' || !(Number(r.paidAmount) > 0)) return null;
  return { amount: c2(r.paidAmount), fee: c2(r.payoutFee), day: rules.saDay(rules.whenMs(r.paidAt) || 0), bp: r.bp || '', words: `the payment to the family for ${r.no}` };
}
/** Every payout as the bank sent it: [{ no, n, amount, fee, day, bp, words }] (for "is this line a payout already in the ledger?"). */
export function payoutsOf(requests) {
  const out = [];
  for (const r of requests || []) {
    if (!r || !r.no) continue;
    const parts = Array.isArray(r.parts) ? r.parts.filter((p) => p && Number(p.amount) > 0) : [];
    for (const p of parts) out.push({ no: r.no, n: Number(p.n), ...paidPart(r, Number(p.n)) });
    const one = paidPart(r, 0);
    if (one) out.push({ no: r.no, n: 0, ...one });
  }
  return out;
}
/** The payout a money-out line is (the bank sent the part and its fee, marked paid near the line's date), or null. */
export function payoutFor(line, payouts) {
  const out = partAmount(line, 'out');
  return (payouts || []).find((p) => p.day && Math.abs(c2(p.amount + p.fee) - out) < 0.005 && daysApart(p.day, line.d) >= -NEAR_DAYS && daysApart(p.day, line.d) <= PAYOUT_DAYS) || null;
}
/**
 * Other money out, confirmed, of this amount within NEAR_DAYS of the line (it may be this money already), or null. 2.58.0: never one a
 * correction matched to its own bank line (pinned, see othersAfterFixes and pinnedOther). 2.105.0: nor one paired with the payments it
 * corrects (corrects, paircorrection.js): it was never money out of the bank.
 */
export function otherFor(day, amount, others) {
  return (others || []).find((o) => o && !o.line && !o.corrects && o.status === 'confirmed' && o.dir === 'out' && Math.abs(c2(o.amount) - c2(amount)) < 0.005 && o.day && Math.abs(daysApart(o.day, day)) <= NEAR_DAYS) || null;
}

/**
 * 2.58.0: other money as it is after its corrections in Bank vs app (ledger.otherFixes: fixes = Map(no => { now, line })): the amount
 * it stands for now, and line: the bank line a correction matched it to. One taken back in full (recorded twice, now R0) is left out,
 * so no bank line is ever explained by money that is not there.
 */
export function othersAfterFixes(others, fixes) {
  if (!fixes || !fixes.size) return others || [];
  return (others || []).map((o) => { const f = o && fixes.get(o.no); return f ? { ...o, amount: f.now, ...(f.line ? { line: f.line } : {}) } : o; })
    .filter((o) => !(o && fixes.has(o.no) && !(c2(o.amount) > 0)));
}
/** 2.58.0: the other money out a correction matched to this bank line (its key), or null. */
export const pinnedOther = (key, others) => (others || []).find((o) => o && o.line && o.line === key && o.status === 'confirmed' && o.dir === 'out' && !o.reversedBy) || null; // 2.88.0: not one put back

/**
 * Credit given back to members who left (ledger entries of kind refund), as otherFor reads other money, so its bank line is known and
 * is never booked again as a cost. refund: the member. One refund is one bank payment, so it is never made of several lines (inLedger).
 */
export const refundsOf = (entries) => (entries || []).filter((e) => e && e.kind === 'refund' && e.dir === 'out')
  .map((e) => ({ no: e.id, status: 'confirmed', dir: 'out', amount: c2(e.amount), day: e.day || '', refund: e.bp || e.ref || 'a member' }));

/** 2.42.1: the most bank lines one other money entry is made of, the most lines looked at for one entry, and the most steps. */
export const GROUP_MAX = 8;
export const GROUP_POOL = 24;
export const GROUP_STEPS = 20000;

/**
 * 2.42.1: which of these amounts (whole cents, each more than 0) add up to target exactly (pure): the positions of 2 to max of them,
 * or null. The search is small and always the same: positions in order, the first set found wins (so the lines nearest the entry,
 * which come first, are used first), and it gives up after `steps` tries, so a big list never slows the app down.
 */
export function sumTo(amounts, target, { max = GROUP_MAX, steps = GROUP_STEPS } = {}) {
  const a = (amounts || []).map(Number);
  if (!(target > 0) || !a.every((x) => Number.isInteger(x) && x > 0)) return null;
  let left = steps;
  const pick = [];
  const go = (from, sum) => {
    if (sum === target) return pick.length >= 2;
    if (pick.length >= max) return false;
    for (let j = from; j < a.length; j++) {
      if (--left < 0) return false;
      if (sum + a[j] > target) continue;
      pick.push(j);
      if (go(j + 1, sum + a[j])) return true;
      pick.pop();
    }
    return false;
  };
  return go(0, 0) ? pick.slice() : null;
}

/**
 * 2.42.1: the money-out lines already in the ledger as other money (pure). lines: bankOut lines; others: other money records;
 * payouts: payoutsOf(requests). Only a line's money out counts (its fee column is the bank's charge, never part of other money), and
 * only lines not booked and not a payment to a family.
 *   1. One line of the same amount as other money out within NEAR_DAYS (otherFor, as in 2.41.0): it may be that money. Such an
 *      entry is not used for a group.
 *   2. Then each other entry left (confirmed, money out; oldest first, then by number) takes the first set of 2 to GROUP_MAX lines
 *      within NEAR_DAYS of its day, not used yet, that add up to it exactly, to the cent (sumTo; the nearest days first, then the
 *      date and the key). A line belongs to one entry only.
 * Returns { single: Map(key => other), groups: [{ no, amount, day, keys }] (in that order), byKey: Map(key => group) }.
 */
export function inLedger(lines, { others = [], payouts = [] } = {}) {
  const single = new Map(), used = new Set(), free = [];
  for (const l of lines || []) {
    if (!l || !l.key || bookedBy(l, 'out')) continue;
    const amount = partAmount(l, 'out');
    if (!(amount > 0) || payoutFor(l, payouts)) continue;
    const o = pinnedOther(l.key, others) || otherFor(l.d, amount, others);
    if (o) { single.set(l.key, o); used.add(o.no); } else free.push(l);
  }
  const groups = [], byKey = new Map();
  const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  const entries = (others || []).filter((o) => o && o.no && !o.refund && !o.line && !o.corrects && o.status === 'confirmed' && o.dir === 'out' && DAY.test(String(o.day || '')) && cents(o.amount) > 0 && !used.has(o.no))
    .sort((a, b) => cmp(a.day, b.day) || cmp(a.no, b.no));
  for (const o of entries) {
    const far = (l) => Math.abs(daysApart(o.day, l.d));
    const pool = free.filter((l) => !byKey.has(l.key) && far(l) <= NEAR_DAYS)
      .sort((a, b) => far(a) - far(b) || cmp(a.d, b.d) || cmp(a.key, b.key)).slice(0, GROUP_POOL);
    const pick = sumTo(pool.map((l) => cents(partAmount(l, 'out'))), cents(o.amount));
    if (!pick) continue;
    const g = { no: o.no, amount: c2(o.amount), day: o.day, keys: pick.map((i) => pool[i].key) };
    groups.push(g);
    g.keys.forEach((k) => byKey.set(k, g));
  }
  return { single, groups, byKey };
}
/** "Already in the ledger as M-0004 (R11,000, 4 bank lines)". */
export const inLedgerWords = (g) => `Already in the ledger as ${g.no} (${Rc(g.amount)}, ${g.keys.length} bank lines)`;
/**
 * 2.42.1: why a booking may never be made because a line's money out it names is part of other money already in the ledger (a
 * group), or ''. lines: Map(key => line) holding at least the booking's lines; known: inLedger(every saved line, …).
 */
export function alreadyIn(r, lines, known) {
  for (const it of (r && r.items) || []) {
    const line = lines.get(it.key);
    if (!line) continue;
    const part = r.kind === 'charges' ? chargePart(it, line) : 'out';
    const g = part === 'out' ? known.byKey.get(it.key) : null;
    if (g) return `${inLedgerWords(g)}: bank line ${shortKey(it.key)} (${line.d}, ${Rc(partAmount(line, 'out'))}) is one of them, so it is never booked again`;
  }
  return '';
}

/**
 * An approved support payment not marked paid yet that a money-out line may be (the line is the payment, or the payment plus a bank
 * fee of at most FEE_MAX), or null. Such a line is never booked as a cost: the payment is in the ledger once it is marked paid.
 */
export function waitingFor(line, requests) {
  const out = partAmount(line, 'out');
  for (const r of (requests && typeof requests.values === 'function' ? [...requests.values()] : requests) || []) {
    if (!r || r.status !== 'approved' || !r.payout || !(Number(r.payout.amount) > 0)) continue;
    const a = c2(Number(r.payout.amount) + Number(r.payout.fee || 0));
    if (a <= out + 0.005 && out - a <= FEE_MAX) return r;
  }
  return null;
}

/** The part a charges item books: what it named, or for a bare key the fee when the line has one, else its money out. */
export const chargePart = (item, line) => (item.part !== 'auto' ? item.part : partAmount(line, 'fee') > 0 ? 'fee' : 'out');

/**
 * A booking, checked again with the records as they are now (pure). facts: { lines: Map(key => bankOut line), requests:
 * Map(no => request), others: [other money records], payouts: payoutsOf(requests), entries: Set of ledger entry ids }. OK when every line it names is saved, has that
 * money, is not booked yet, and the amount is exactly what the bank line says:
 *   cost       the line's money out; not other money already recorded of that amount near that day, not a payout, and not an
 *              approved payment to a family waiting to be marked paid (waitingFor);
 *   charges    the sum of the parts named, every line in that month;
 *   payoutFee  the part is marked paid (else "wait": mark it paid first), has no bank fees recorded yet, the line's money out less
 *              the part is the amount, at most FEE_MAX, and the part was marked paid between 3 days before and PAYOUT_DAYS after.
 * Returns { state: 'ok', parts: [{ key, part, amount }], day (the latest line's date: the ledger entry's day), bp? } or
 * { state: 'hand' | 'gone' | 'wait', why }.
 */
export function rowCheck(r, { lines = new Map(), requests = new Map(), others = [], payouts = [], entries = new Set(), known = null } = {}) {
  if (entries.has(entryId(r))) return gone(`${entryId(r)} is in the ledger already: ${r.kind === 'payoutFee' ? 'that part\'s bank fee is booked' : 'this booking was made'}`);
  const parts = [];
  for (const it of r.items || []) {
    const line = lines.get(it.key);
    const L = `bank line ${shortKey(it.key)}`;
    if (!line) return hand(`${L} is not saved: save the statement's money-out lines first (Money, Bank statement check, or Claude's book-out)`);
    const part = r.kind === 'charges' ? chargePart(it, line) : 'out';
    const amount = partAmount(line, part);
    if (!(amount > 0)) return hand(`${L} (${line.d}) has no ${part === 'fee' ? 'fee' : 'money out'}`);
    const by = bookedBy(line, part);
    if (by && by !== r.id) return gone(`the ${part === 'fee' ? 'fee' : 'money out'} of ${L} (${line.d}, ${R(amount)}) is already booked (${by})`);
    if (r.kind === 'charges' && String(line.d).slice(0, 7) !== r.month) return hand(`${L} is dated ${line.d}, not in ${r.month}`);
    parts.push({ key: it.key, part, amount, d: line.d });
  }
  // 2.42.1: a line that is part of other money already in the ledger (several lines booked by hand as one entry) is never booked.
  const inL = alreadyIn(r, lines, known || inLedger([...lines.values()], { others, payouts }));
  if (inL) return gone(inL);
  const total = c2(parts.reduce((t, p) => t + p.amount, 0)), day = parts.map((p) => p.d).sort().pop() || '';
  const done = (more = {}) => ok({ parts: parts.map(({ key, part, amount }) => ({ key, part, amount })), day, ...more });
  if (r.kind === 'charges') {
    if (Math.abs(total - c2(r.amount)) > 0.005) return hand(`the ${parts.length} ${parts.length === 1 ? 'line adds' : 'lines add'} up to ${R(total)}, not ${R(r.amount)}`);
    return done();
  }
  const line = lines.get(r.items[0].key), out = parts[0].amount;
  if (r.kind === 'cost') {
    if (Math.abs(out - c2(r.amount)) > 0.005) return hand(`bank line ${shortKey(line.key)} (${line.d}) is ${R(out)} out, not ${R(r.amount)}`);
    const o = otherFor(line.d, out, others);
    if (o && o.refund) return hand(`${R(o.amount)} credit given back to ${o.refund} on ${o.day} is in the ledger already: it may be this money. Check by hand`);
    if (o) return hand(`${o.no} is ${R(o.amount)} money out on ${o.day} already: it may be this money. Check by hand`);
    const p = payoutFor(line, payouts);
    if (p) return hand(`${p.words} was ${R(p.amount + p.fee)} sent on ${p.day}: it may be this money. Check by hand`);
    const w = waitingFor(line, requests);
    if (w) return hand(`${w.no} is approved, ${R(w.payout.amount)} to the family, not marked paid yet: this may be that payment. Mark it paid (it is booked then), and book only a bank fee here`);
    return done();
  }
  const req = requests.get(r.request);
  if (!req) return gone(`${r.request} was not found`);
  const p = paidPart(req, r.part);
  const what = r.part ? `part ${r.part} of ${r.request}` : `the payment to the family for ${r.request}`;
  if (!p) return wait(`${what} is not marked paid yet: mark it paid in the app first, then check again`);
  if (p.fee > 0) return hand(`${what} already has bank fees of ${R(p.fee)} recorded`);
  const diff = c2(out - p.amount);
  if (Math.abs(diff - c2(r.amount)) > 0.005) return hand(`bank line ${shortKey(line.key)} (${line.d}) is ${R(out)} out and the family received ${R(p.amount)}: ${R(diff)} apart, not ${R(r.amount)}`);
  if (!(diff > 0) || diff > FEE_MAX) return hand(`${R(diff)} is not a bank fee (at most ${R(FEE_MAX)})`);
  const apart = daysApart(p.day, line.d);
  if (apart < -NEAR_DAYS || apart > PAYOUT_DAYS) return hand(`${what} was marked paid on ${p.day}, ${Math.abs(apart)} days ${apart < 0 ? 'before' : 'after'} the bank line (${line.d})`);
  return done({ bp: p.bp });
}

/**
 * Every open booking, checked in id order (pure). Two bookings that name the same part of a line, or two fees for the same part of
 * a request, cannot both be right: the later one is by hand, without being checked. own: the asking admin's own BP number, or a list: a payout
 * fee for their own family is by hand (a different super admin asks). Returns { ok, hand, gone, wait } (each: row + check).
 */
export function planRows(rows, facts, { own = '' } = {}) {
  const out = { ok: [], hand: [], gone: [], wait: [] };
  const taken = new Map(), fees = new Map(), mine = [own].flat().map((b) => String(b || '').toUpperCase()).filter(Boolean);
  for (const r of [...(rows || [])].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const c = rowCheck(r, facts);
    const named = (c.parts || (r.items || []).map((i) => ({ key: i.key, part: i.part }))).map((p) => `${p.key}:${p.part}`);
    const clash = named.find((k) => taken.has(k));
    const feeKey = r.kind === 'payoutFee' ? entryId(r) : '';
    if (clash) { out.hand.push({ ...r, why: `bank line ${shortKey(clash)} is also in ${taken.get(clash)}: one of the two is wrong, check by hand` }); continue; }
    if (feeKey && fees.has(feeKey)) { out.hand.push({ ...r, why: `${fees.get(feeKey)} books the same fee: one of the two is wrong, check by hand` }); continue; }
    if (c.state === 'ok' && mine.includes(String(c.bp || '').toUpperCase())) { out.hand.push({ ...r, why: 'your own membership: a different super admin must ask for it' }); continue; }
    if (c.state !== 'ok') { out[c.state].push({ ...r, why: c.why }); continue; }
    named.forEach((k) => taken.set(k, r.id));
    if (feeKey) fees.set(feeKey, r.id);
    out.ok.push({ ...r, ...c });
  }
  return out;
}

/** "3 Dec 2026" from a date (for the words). */
const shortDay = (d) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(d || '')); return m ? `${Number(m[3])} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1]} ${m[1]}` : String(d || ''); };
/** "Nov 2026" from 2026-11. */
export const monthWords = (m) => shortDay(`${m}-01`).replace(/^1 /, '');

/** What the booking does, in plain words (numbers only, never a bank line's words). */
export function rowWords(r) {
  if (r.kind === IN_KIND) return inWords({ ...r, day: r.day ? shortDay(r.day) : '' }); // 2.93.0
  const when = r.day ? `${shortDay(r.day)}: ` : '';
  if (r.kind === 'charges') return `${monthWords(r.month)}: bank charges ${R(r.amount)} (${(r.items || []).length} ${(r.items || []).length === 1 ? 'line' : 'lines'}) · ${r.reason}`;
  if (r.kind === 'payoutFee') return `${when}bank fee ${R(r.amount)} on ${r.part ? `part ${r.part} of ${r.request}` : `the payment to the family for ${r.request}`} · ${r.reason}`;
  return `${when}society cost ${R(r.amount)} (bank line ${shortKey((r.items[0] || {}).key)}) · ${r.reason}`;
}

/**
 * One line for Needs your approval and the log, in plain words with record numbers only: "Book R1,325.40 of money out in the
 * ledger: 3 society costs (R1,100), bank charges for Nov 2026 and Dec 2026 (R175.40), 1 bank fee on a family's payment (C-0003, R50)".
 */
export function summaryOf(plan) {
  const ok = plan.ok || [];
  const sum = (rs) => R(rs.reduce((t, r) => t + c2(r.amount), 0));
  const costs = ok.filter((r) => r.kind === 'cost'), chg = ok.filter((r) => r.kind === 'charges'), fees = ok.filter((r) => r.kind === 'payoutFee');
  // 2.93.0: money in with no member (bank interest) is booked here too; said apart, so money out is never added to money in.
  const ins = ok.filter((r) => r.kind === IN_KIND), outs = ok.filter((r) => r.kind !== IN_KIND);
  const parts = [];
  if (costs.length) parts.push(`${costs.length} society ${costs.length === 1 ? 'cost' : 'costs'} (${sum(costs)})`);
  if (chg.length) parts.push(`bank charges for ${[...new Set(chg.map((r) => monthWords(r.month)))].join(' and ')} (${sum(chg)})`);
  if (fees.length) parts.push(`${fees.length} bank ${fees.length === 1 ? 'fee' : 'fees'} on a family's payment (${fees.map((r) => (r.part ? `${r.request} part ${r.part}` : r.request)).join(', ')}, ${sum(fees)})`);
  if (ins.length) parts.push(`${ins.length} money in with no member (${sum(ins)})`);
  const left = (plan.hand || []).length + (plan.wait || []).length;
  const head = [outs.length || !ins.length ? `${sum(outs)} of money out` : '', ins.length ? `${sum(ins)} of money in` : ''].filter(Boolean).join(' and ');
  return `Book ${head} in the ledger: ${parts.join(', ') || 'nothing'}${left ? ` · ${left} not booked yet (by hand or waiting)` : ''}`;
}

/**
 * The ledger entry a booking makes once approved (pure): money out, on the date of the latest bank line it books (so the statement
 * check counts it in that statement), with the booking's id (booking) and the lines (lines). A payout fee is a payout entry next to
 * the payout itself (ref C-…, part n), as "Bank fees for <helper>"; a cost and bank charges are other money out.
 */
export function bookEntry(r, c, { by, byEmail, at }) {
  const keys = c.parts.map((p) => p.key);
  const base = { id: entryId(r), dir: 'out', amount: c2(r.amount), cents: true, day: c.day, booking: r.id, lines: keys.slice(0, 200), by: by || '', byEmail: byEmail || '', at };
  if (r.kind === 'payoutFee') {
    return { ...base, kind: 'payout', ref: r.request, bp: c.bp || '', ...(r.part ? { part: r.part } : {}),
      note: `Bank fees on ${r.part ? `part ${r.part}` : 'the payment'} of the support for ${r.request}, from the bank statement (${shortDay(c.day)}): ${r.reason}`.slice(0, 160) };
  }
  return { ...base, kind: 'other', ref: r.kind === 'charges' ? `Bank charges ${monthWords(r.month)}` : 'Bank statement',
    note: `${r.kind === 'charges' ? `Bank charges, ${keys.length} ${keys.length === 1 ? 'line' : 'lines'}` : 'Society cost'}: ${r.reason}`.slice(0, 160) };
}

/**
 * The money-out lines of a statement, and what each part is now (pure): booked (bankOut.booked), a payout already in the ledger (the
 * part and its fee, marked paid near the line's date), other money already recorded (same amount within 3 days, or, since 2.42.1,
 * one of the lines that together make up one other money entry: inLedger), or open (not in the ledger: Fix the money > Money out).
 * lines: bankOut lines. Returns { open: [{ key, part, d, amount }], booked, payout, other, total, groups: [{ no, amount, day, lines }]
 * (the entries made of several lines, with a line in these dates) }.
 */
export function outState(lines, { requests = [], others = [], from = '', to = '' } = {}) {
  const payouts = payoutsOf(requests), out = { open: [], booked: 0, payout: 0, other: 0, total: 0, groups: [] };
  // Matched on every saved line, so a group is the same whichever statement's dates are counted.
  const known = inLedger(lines, { others, payouts });
  const inside = new Set();
  for (const l of lines || []) {
    if (!l || (from && l.d < from) || (to && l.d > to)) continue;
    inside.add(l.key);
    for (const part of PARTS) {
      const amount = partAmount(l, part);
      if (!(amount > 0)) continue;
      out.total += 1;
      if (bookedBy(l, part)) out.booked += 1;
      else if (part === 'out' && payoutFor(l, payouts)) out.payout += 1;
      else if (part === 'out' && (otherFor(l.d, amount, others) || known.byKey.has(l.key))) out.other += 1;
      else out.open.push({ key: l.key, part, d: l.d, amount });
    }
  }
  out.open.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.key < b.key ? -1 : 1));
  out.groups = known.groups.filter((g) => g.keys.some((k) => inside.has(k))).map((g) => ({ no: g.no, amount: g.amount, day: g.day, lines: g.keys.length }));
  return out;
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.70.0: reminding members who leave out their BP number as the bank reference (the owner, 24 Dec 2026, option 2 of the
// auto-linking review). A bank line with the member's BP number is tied to the right payment 99.1% of the time, but only 60% of
// lines carry one, and the share did not rise in 7 weeks although Pay shows the reference with a Copy button. So:
//   - Home: a kind card for a member whose latest confirmed bank payment came in with no BP number in the bank reference.
//   - Admins (full): the members whose bank lines of the last 3 months had no BP number, with counts and a WhatsApp reminder, and
//     the share of bank lines with a BP number this month and last month.
// These are the pure rules (tested with made-up data); adminreftip.js reads and answers. The member is told only yes or no: never
// the words of a bank line, the payer's name or an account number (a line can name someone else who paid).
import { whoOf } from './tiematch.js';

/** How a payment reached the bank with a reference the member typed. Cash (to an admin, or a cash deposit) has no reference to fix. */
export const BANK_METHODS = new Set(['EFT', 'Bank deposit', 'Seen on bank statement']);
/** A bank payment ("EFT / app", as older records say, counts as EFT). */
export const isBankMethod = (m) => BANK_METHODS.has(String(m || '')) || /^EFT\b/.test(String(m || ''));
/** The admin list counts bank lines of the last 3 months. */
export const LOOK_DAYS = 92;
/** Home says nothing about a payment older than this (a member who paid long ago is not reminded about it). */
export const TIP_DAYS = 120;
const DAY = 864e5;

/** A cash or ATM deposit: it has no reference the member could type, so it never counts either way. */
export const isCashText = (desc) => /\b(?:cash|atm)\b/i.test(String(desc || ''));
/**
 * Does a bank reference carry a BP number? The app's one BP reader (tiematch.js whoOf: "Bpoo42" is BP-0042, a cellphone number or
 * the payer's account digits are never read as one). Any BP number counts: one who typed another member's number paid for them.
 */
export const refHasBp = (desc) => whoOf(String(desc || '')).bps.length > 0;

/**
 * The ties of bank lines to payments, in one shape: [{ d, desc, payNos, shared }]. lines: statementLines records ({ key, d, desc,
 * payNos, how, shares }); deposits: deposits recorded from a statement before 2.56.0 ({ date, desc, payNo, status }). shared: one line
 * for several members (split, or more than one payment of different members): nobody is told about it.
 */
export function tiesOf(lines, deposits) {
  const out = [];
  for (const l of lines || []) {
    const payNos = (l.payNos || []).map(String).filter(Boolean);
    if (!payNos.length || !String(l.key || '').startsWith('L')) continue; // a note only, or not a bank line (pay-P-… keys)
    out.push({ d: String(l.d || ''), desc: String(l.desc || ''), payNos, shared: l.how === 'split' || Array.isArray(l.shares) });
  }
  for (const x of deposits || []) {
    if (x.status !== 'assigned' || !x.payNo) continue;
    out.push({ d: String(x.date || ''), desc: String(x.desc || ''), payNos: [String(x.payNo)], shared: false });
  }
  return out;
}

/** Newest first: the day it was paid, then when it reached us, then the number. */
const msOf = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v && v.$date ? Date.parse(v.$date) || 0 : v instanceof Date ? v.getTime() : v ? Date.parse(v) || 0 : 0);
const newestFirst = (a, b) => String(b.paidOn || '').localeCompare(String(a.paidOn || '')) || msOf(b.receivedAt) - msOf(a.receivedAt) || String(b.no).localeCompare(String(a.no));

/**
 * What one payment's bank line says (pure): 'bp' (a BP number in the reference), 'none' (no BP number), or why it cannot be judged:
 * 'buddy' (a buddy paid it with the member's link), 'cash', 'shared' (one line for several members), 'noline' (no bank line tied yet).
 * pays: Map(no => payment) of the payments read, so a line that also holds another member's payment (or one not read) is shared.
 */
export function verdict(p, ties, pays = null) {
  if (p.buddy) return 'buddy';
  if (!isBankMethod(p.method)) return 'cash';
  const mine = ties.filter((t) => t.payNos.includes(p.no));
  if (!mine.length) return 'noline';
  if (mine.some((t) => t.shared || (pays && t.payNos.some((n) => !pays.has(n) || pays.get(n).bp !== p.bp)))) return 'shared';
  if (mine.some((t) => isCashText(t.desc))) return 'cash';
  return mine.some((t) => refHasBp(t.desc)) ? 'bp' : 'none';
}

/**
 * Home's card for one member (pure): { show, no } where no is the payment it is about ("Got it" hides the card until a newer
 * payment without a BP number). Shown only when the member's newest confirmed payment was by EFT or
 * a bank deposit, is tied to a bank line of their own, and that line has no BP number in its reference; and never when the two newest
 * payments both had one. Not for cash, not for a buddy's payment (the buddy page gives the reference), not for a line shared with other
 * members, not before the bank line is tied, and not for a payment older than TIP_DAYS. Never says what the line says.
 */
export function memberTip({ payments, ties, now = Date.now() }) {
  const no = { show: false };
  const mine = (payments || []).filter((p) => p && p.status === 'confirmed').sort(newestFirst);
  if (!mine.length) return no;
  const last = mine[0], paid = Date.parse(String(last.paidOn || '')) || msOf(last.receivedAt);
  if (paid && now - paid > TIP_DAYS * DAY) return no;
  // Only the newest payment decides, so a member whose last two payments had a BP number never sees it, and one who has just started
  // typing it stops seeing it as soon as that payment is tied.
  const pays = new Map((payments || []).filter(Boolean).map((p) => [p.no, p]));
  return verdict(last, ties || [], pays) === 'none' ? { show: true, no: last.no } : no;
}

/** A South African day (UTC+2) as YYYY-MM-DD. */
export const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10);
/** The first day of the month before this one, and of this one ("2026-11-01", "2026-12-01"). */
export function monthsOf(now = Date.now()) {
  const d = saDay(now), y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7));
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  return { now: d.slice(0, 7), before: prev };
}

/**
 * The share of money-in bank lines with a BP number in the reference, this month and last month (pure), by the line's date:
 * { now: { month, lines, bp, pct }, before: { … } }. pct is null with no lines. Every money-in line counts (cash too), as in the review.
 */
export function bpShare(bankLines, now = Date.now()) {
  const m = monthsOf(now), out = { now: { month: m.now, lines: 0, bp: 0, pct: null }, before: { month: m.before, lines: 0, bp: 0, pct: null } };
  for (const l of bankLines || []) {
    if (!(Number(l.in) > 0)) continue;
    const k = String(l.d || '').slice(0, 7), box = k === m.now ? out.now : k === m.before ? out.before : null;
    if (!box) continue;
    box.lines += 1;
    if (refHasBp(l.desc)) box.bp += 1;
  }
  for (const b of [out.now, out.before]) b.pct = b.lines ? Math.round((100 * b.bp) / b.lines) : null;
  return out;
}

/**
 * The admins' list (pure): members whose own bank lines of the last LOOK_DAYS had no BP number in the reference, with counts:
 * [{ bp, n, s, c, lines, without, lastHad }], lastHad: their newest line had one (they may have started already). Members who
 * left are not listed. Lines of cash, a buddy, several members, or a payment not confirmed do not count. Sorted: newest line
 * without a BP number first, then the most lines without one.
 */
export function remindList({ members, payments, ties, now = Date.now() }) {
  const from = saDay(now - LOOK_DAYS * DAY), pays = new Map((payments || []).map((p) => [p.no, p]));
  const per = new Map();
  for (const t of ties || []) {
    if (!t.d || t.d < from) continue;
    const p = pays.get(t.payNos[0]);
    if (!p || p.status !== 'confirmed') continue;
    const v = verdict(p, [t], pays);
    if (v !== 'bp' && v !== 'none') continue;
    const r = per.get(p.bp) || { lines: 0, without: 0, lastD: '', lastHad: false };
    r.lines += 1;
    if (v === 'none') r.without += 1;
    if (t.d >= r.lastD) { r.lastHad = t.d === r.lastD ? r.lastHad && v === 'bp' : v === 'bp'; r.lastD = t.d; }
    per.set(p.bp, r);
  }
  const people = new Map((members || []).map((m) => [m.bp, m]));
  return [...per.entries()].filter(([bp, r]) => r.without > 0 && people.has(bp) && people.get(bp).status !== 'left')
    .map(([bp, r]) => { const m = people.get(bp); return { bp, n: String(m.name || ''), s: String(m.surname || ''), c: String(m.cell || ''), lines: r.lines, without: r.without, lastHad: r.lastHad }; })
    .sort((a, b) => Number(a.lastHad) - Number(b.lastHad) || b.without - a.without || a.bp.localeCompare(b.bp));
}

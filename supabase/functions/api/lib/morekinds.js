// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.1, "More by-hand fixes as Claude's proposals" (the owner, 25 Dec 2026: "build the missing kinds, merge when green"). A kind of
// Claude's proposals, off until a super admin switches it on, made only when a full admin accepts it (A) and a different full admin opens
// the evidence and confirms it (B), checked again in the save, put back within 30 days. These are the pure rules (tested with made-up
// data); adminmorekinds.js reads the records, registers the kind and makes the change. 2.91.7 (the owner, 26 Dec 2026): the other two
// kinds of 2.88.1, undoInsideCopy and untieSecondLine, are retired (none was ever made; proposals.js RETIRED_KINDS).
//   setPaidDate     a confirmed payment's paid date set to the date of its bank line, or of its slip when it has no bank line, as
//                   adminsuper.fixPaidDate does by hand (an R0 correction entry in the ledger; entries are never changed). Records only.
//                   The paid date moves no hold and no arrears today (they count from when a payment reached the app, rules.holdsDue,
//                   paidInTime), but it decides which month and which statement a payment is read against, and a few readers fall back
//                   on it. So a change that crosses a month, or the day a contribution opened or was due, is REFUSED rather than counted
//                   as money: counting it would still make the change (the caps only limit its size), while refusing leaves it to a
//                   super admin by hand, who sees the whole member. Put back: the old date again, with its own correction entry.
import * as rules from './rules.js';
import { cleanReason, paySnapshot, snapshotDiff } from './proposals.js';
import { payDays } from './banktools.js';
import { hasSlip } from './topup.js';

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const DAY = 864e5;
const PAY_NO = /^P-\d{4,6}$/;
const LINE_KEY = /^L[0-9a-f]{16}$/;
const isDay = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) && !Number.isNaN(Date.parse(x)) ? String(x) : '');
const apart = (a, b) => (a && b ? Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / DAY) : Infinity);
const short = (k) => String(k || '').slice(0, 7);
const hand = (why) => ({ state: 'hand', why }), stale = (why) => ({ state: 'stale', why });
const GONE = ['rejected', 'undone', 'withdrawn'];

/** Does this payment give help to a family (help to finish, early help)? A person decides those, always. */
export const helpsFamily = (p) => !!p && (rules.helpsOf(p).length > 0 || rules.helpsGiven(p).length > 0 || !!p.boost || !!p.early || !!p.earlyDone || !!((p.applied || {}).early));
/** A top-up, or a payment with one: never changed on its own (topup.topUpHold). Why, or ''. */
const topUpWhy = (p) => (p.topUpOf ? `${p.no} is a top-up of ${p.topUpOf}` : (p.topUps || []).length || p.topUpOpen ? `${p.no} has a top-up (${[...(p.topUps || []), p.topUpOpen].filter(Boolean).join(', ')})` : '');

/* ---------------- setPaidDate ---------------- */

/** The most days a paid date may move (a line further away is more likely other money: a person looks). */
export const DATE_DAYS = 7;

/** setPaidDate: { payNo, date (the new paid date), lineKey (its bank line; none: its slip's date), reason }. */
export function cleanPaidDate(x) {
  const r = x || {}, payNo = String(r.payNo || ''), date = String(r.date || ''), lineKey = String(r.lineKey || '');
  if (!PAY_NO.test(payNo)) return { error: 'payNo must be a payment number like P-0101.' };
  if (!isDay(date)) return { error: `${payNo}: date must be the new paid date, YYYY-MM-DD.` };
  if (lineKey && !LINE_KEY.test(lineKey)) return { error: `${payNo}: lineKey must be the key of its bank line (L and 16 letters or digits), or none for its slip's date.` };
  const why = cleanReason(r.reason);
  if (why.error) return { error: `${payNo}: ${why.error}` };
  return { payNo, date, ...(lineKey ? { lineKey } : {}), reason: why.reason };
}

/**
 * The date a slip was read as: the phone's read shows one date, and Claude's read, when it has one, agrees (or ''). The security review of
 * #341: Claude's read alone is never enough.
 */
export function slipDate(p) {
  if (!hasSlip(p)) return '';
  const rr = p.robotRead, robot = rr && rr.confidence !== 'low' ? isDay(rr.date) : '';
  const phone = [...new Set(((p.proofRead || {}).dates || []).map(isDay).filter(Boolean))];
  if (phone.length !== 1) return '';
  if (robot && robot !== phone[0]) return '';
  return phone[0];
}

/**
 * The days between two paid dates that matter: a new month, or the day a contribution opened or was due (South African days). calls:
 * every contribution. Returns the first boundary found in words, or ''.
 */
export function boundaryBetween(a, b, calls = []) {
  if (!a || !b || a === b) return '';
  const [lo, hi] = a < b ? [a, b] : [b, a];
  if (lo.slice(0, 7) !== hi.slice(0, 7)) return `${lo} and ${hi} are in different months`;
  for (const c of calls || []) {
    const opened = rules.toMs(c.openedAt), due = rules.callDue(c);
    const o = opened ? rules.saDay(opened) : '', d = due ? rules.saDay(due) : '';
    // Paid on the day it opened counts for it; paid on the day it was due is before the due time (the security review of #341).
    if (o && o > lo && o <= hi) return `${c.id} opened on ${o}, between ${lo} and ${hi}`;
    if (d && d >= lo && d < hi) return `${c.id} was due on ${d}, between ${lo} and ${hi}`;
  }
  return '';
}

/**
 * setPaidDate, checked (pure). facts: { p, ties, loose (topup.bankTies of p), line (the saved line sent), calls, payEntry (its ledger
 * entry of this round), boss, now }. Returns { state: 'ok', diff: 0, amount, was, now, source: 'line' | 'slip' } or why not.
 */
export function paidDatePlan(prop, f = {}) {
  const t = (prop && prop.target) || {}, ch = (prop && prop.change) || {};
  const { p, ties = [], loose = [], line = null, calls = [], payEntry = null, boss = '', now = Date.now() } = f;
  if (!p) return stale(`${t.payNo} was not found`);
  if (prop.before) { const moved = snapshotDiff(prop.before, p); if (moved) return stale(`${p.no} changed since Claude proposed this: ${moved}`); }
  if (p.status !== 'confirmed') return stale(`${p.no} is ${String(p.status || 'not confirmed').replace(/-/g, ' ')} now`);
  if (boss && String(p.bp).toUpperCase() === String(boss).toUpperCase()) return hand(`${p.no} is the membership of the admin Claude works for`);
  const tw = topUpWhy(p);
  if (tw) return hand(tw);
  if (helpsFamily(p)) return hand(`${p.no} gives help to a family: a person decides it`);
  // A payment with no time it reached the app is read by its paid date in a few places: a person decides it.
  if (!rules.toMs(p.receivedAt)) return hand(`${p.no} has no time it reached the app, so its paid date is read as that time`);
  const was = isDay(p.paidOn), to = isDay(ch.date);
  if (!to) return hand('the new date is not a date');
  if (was === to) return hand(`${p.no} already has the paid date ${to}`);
  if (Date.parse(to) > now + DAY) return hand(`${to} is in the future`);
  if (!payEntry) return hand(`the ledger entry of ${p.no} is missing`);
  if (loose.length) return hand(`${p.no} has a bank record that is not a line of a saved bank statement`);
  let source;
  if (ch.lineKey) {
    // Its bank line: the payment's one line, tied to it alone, of its amount, on that day.
    if (ties.length !== 1 || ties[0].key !== ch.lineKey) return hand(ties.length ? `${p.no} has ${ties.length === 1 ? 'a different bank line' : `${ties.length} bank lines`}` : `${p.no} has no bank line`);
    if ((ties[0].nos || []).some((n) => n !== p.no)) return hand(`bank line ${short(ch.lineKey)} is tied to ${ties[0].nos.filter((n) => n !== p.no).join(', ')} too`);
    if (!line) return hand(`bank line ${short(ch.lineKey)} is not saved`);
    if (line.d !== to) return hand(`bank line ${short(ch.lineKey)} is ${line.d}, not ${to}`);
    source = 'line';
  } else {
    // Its slip, only when it has no bank line at all (a bank line's date wins).
    if (ties.length) return hand(`${p.no} has a bank line: its date is the line's`);
    const sd = slipDate(p);
    if (!sd) return hand(hasSlip(p) ? `the slip of ${p.no} was not read as one date` : `${p.no} has no slip and no bank line`);
    if (sd !== to) return hand(`the slip of ${p.no} was read as ${sd}, not ${to}`);
    source = 'slip';
  }
  if (apart(was, to) > DATE_DAYS) return hand(`${was || 'no date'} to ${to} is more than ${DATE_DAYS} days`);
  const cross = boundaryBetween(was, to, calls);
  if (cross) return hand(`${cross}: a person checks a paid date moved across that`);
  return { state: 'ok', diff: 0, amount: c2(p.amount), was, now: to, source };
}

/** The date change this proposal made, as the payment keeps it (dateFixes), or null. */
export const dateFixOf = (p, propNo) => ((p && p.dateFixes) || []).find((x) => x && x.prop === propNo) || null;

/** Putting a date back (pure): the payment still has the date this proposal set, and no later change of it. */
export function paidDateBackPlan(orig, { p, payEntry = null } = {}) {
  if (!p) return stale('the payment was not found');
  if (p.status !== 'confirmed') return stale(`${p.no} is ${String(p.status || '').replace(/-/g, ' ')} now`);
  const fixes = (p.dateFixes || []).filter(Boolean), last = fixes[fixes.length - 1];
  if (!last || last.prop !== orig.no || last.back) return stale(`${p.no}'s paid date was changed again after ${orig.no}`);
  if (String(p.paidOn || '') !== last.now) return stale(`${p.no}'s paid date is ${p.paidOn || 'none'} now, not ${last.now}`);
  if (!payEntry) return hand(`the ledger entry of ${p.no} is missing`);
  return { state: 'ok', diff: 0, amount: c2(p.amount), fix: last };
}

/* ---------------- the candidates Claude reads (numbers only) ---------------- */

/**
 * Confirmed payments whose paid date is not their one bank line's date (or, with no line, their slip's), within 7 days, the same month
 * and no contribution's opening or due day between. calls: every contribution.
 */
export function dateHints({ pays = [], tiesOf = () => ({ ties: [], loose: [] }), lineOf = () => null, calls = [] } = {}) {
  const out = [];
  for (const p of pays || []) {
    if (!p || p.status !== 'confirmed' || topUpWhy(p) || helpsFamily(p) || !rules.toMs(p.receivedAt)) continue;
    const { ties, loose } = tiesOf(p.no);
    if (loose.length || ties.length > 1) continue;
    let to = '', lineKey = '';
    if (ties.length === 1) {
      const l = lineOf(ties[0].key);
      if (!l || (ties[0].nos || []).some((n) => n !== p.no)) continue;
      to = isDay(l.d); lineKey = ties[0].key;
    } else to = slipDate(p);
    const was = isDay(p.paidOn);
    if (!to || to === was || apart(was, to) > DATE_DAYS || boundaryBetween(was, to, calls)) continue;
    out.push({ kind: 'setPaidDate', payNo: p.no, bp: p.bp, amount: c2(p.amount), was: was || '', date: to, ...(lineKey ? { lineKey } : { from: 'slip' }) });
  }
  return out;
}

export { paySnapshot, payDays, GONE };

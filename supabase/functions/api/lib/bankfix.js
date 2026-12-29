// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.58.0, Bank vs app R2: the fix buttons inside every group, so admins never leave the screen. These are the pure rules (tested with
// made-up data); lib/adminbankfix.js reads and saves, web/admin/bankfix.js shows the buttons.
//   Split      one bank line was one transfer for several members: each member gets a payment waiting for a check, for their share;
//              the shares add up to the line exactly, to the cent, and the line is then used in full (a tie, how 'split').
//   Group      one member paid in parts: up to 4 bank lines are one payment; the lines add up to it exactly.
//   Park       a payer nobody knows yet: the line is parked with a note (who it might be, who was asked). No member is chosen and
//              no money moves; it is shown as explained until someone unparks it.
//   Correct    other money out in the ledger with no bank line: recorded twice (taken back out in full) or the wrong amount (changed
//              to what one bank line shows). A new ledger entry for the difference (ledger.otherFixEntry); the first one stays.
//   Two lines  two payments that each have their own bank line are two real payments: never undone as a copy of each other.
import { cents, rands, lineInGroup } from './banklines.js';
import * as codes from './codes.js';
import { pairedWords } from './pairwords.js';
import { otherNoOf } from './othermatch.js'; // 2.117.0

/** The most members one bank line is split across, and the most bank lines in one payment (as tiematch MAX_GROUP). */
export const MAX_SPLIT = 8;
export const MAX_GROUP = 4;
const LINE_KEY = /^L[0-9a-f]{16}$/;
export const isLineKey = (k) => LINE_KEY.test(String(k || ''));
/** Rand typed with at most two decimals, as whole cents; NaN when it is not that. */
const typedCents = (v) => { const n = Number(v); const c = Math.round(n * 100); return Number.isFinite(n) && Math.abs(n * 100 - c) < 1e-6 ? c : NaN; };

/**
 * A line split across members (pure): { parts: [{ bp, amount (rand), c (cents) }], total (cents) } or { error }. line: the saved bank
 * line (money in). parts: [{ bp, amount }] typed by the admin: 2 to MAX_SPLIT members, each once, each more than R0, adding up to the
 * line's money in exactly.
 */
export function cleanSplit(line, parts) {
  if (!line || !(cents(line.in) > 0)) return { error: 'Only money that came in is split across members.' };
  const list = Array.isArray(parts) ? parts : [];
  if (list.length < 2 || list.length > MAX_SPLIT) return { error: `Split the line across 2 to ${MAX_SPLIT} members.` };
  const out = [], seen = new Set();
  for (const p of list) {
    const bp = codes.normBp((p && p.bp) || '');
    if (!/^BP-\d{4,6}$/.test(bp)) return { error: 'Type each BP number, for example BP-0042.' };
    if (seen.has(bp)) return { error: `${bp} is there twice. Give each member one amount.` };
    const c = typedCents(p && p.amount);
    if (!(c > 0)) return { error: `Type the amount for ${bp} in rands and cents.` };
    seen.add(bp); out.push({ bp, amount: c / 100, c });
  }
  const total = out.reduce((t, p) => t + p.c, 0), line$ = cents(line.in);
  if (total !== line$) return { error: `The amounts add up to ${rands(total)}, but the bank line is ${rands(line$)}. They must be the same.` };
  return { parts: out, total };
}

/**
 * Lines grouped into one payment (pure): { lines (by date), total (cents), d (the latest line's date: the paid date) } or { error }.
 * 2 to MAX_GROUP saved money-in lines, each once. amount (rand, optional): the payment they must add up to exactly.
 */
export function cleanGroup(lines, amount = null) {
  const list = (Array.isArray(lines) ? lines : []).filter(Boolean);
  if (list.length < 2 || list.length > MAX_GROUP) return { error: `Choose 2 to ${MAX_GROUP} bank lines for one payment.` };
  if (new Set(list.map((l) => l.key)).size !== list.length) return { error: 'A bank line is chosen twice.' };
  if (list.some((l) => !(cents(l.in) > 0))) return { error: 'Only money that came in is grouped into a payment.' };
  const total = list.reduce((t, l) => t + cents(l.in), 0);
  if (amount != null && typedCents(amount) !== total) return { error: `The bank lines add up to ${rands(total)}, but the payment is ${rands(typedCents(amount) || 0)}. They must be the same.` };
  const sorted = list.slice().sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  return { lines: sorted, total, d: sorted[sorted.length - 1].d };
}

/**
 * Why a bank line cannot be recorded, split, grouped or parked now, or '' (pure). tie: its statementLines record (or null); deposits:
 * the deposits recorded from it (by its old id or its key); status: Map(payment no => status). A tie or deposit whose payments were all
 * rejected or undone is free again (as adminpay lineHolder), unless it is only a note.
 */
export function lineBusy({ tie = null, deposits = [], status = new Map(), line = null } = {}) {
  const live = (nos) => nos.filter((n) => ['confirmed', 'to-check'].includes(status.get(n)));
  // 2.85.0: a line tied to money paid ahead added by hand (tieHandMoney) is that money.
  const other = otherNoOf(((line || {}).handTie || {}).entry); // 2.117.0: matched to other money in
  if (other) return `This bank line is matched to other money in ${other}, so it is already counted. If that is wrong, a super admin takes the match off (Undo ${other} in the Money ledger).`;
  if (line && line.handTie && line.handTie.entry) return 'This bank line is tied to money paid ahead that an admin added by hand, so it is already counted. If that is wrong, a super admin unties it in Bank and app.';
  if (tie) {
    const nos = (tie.payNos || []).map(String);
    if (tie.joinGroup) return lineInGroup(tie); // 2.101.0
    if (!nos.length) return 'This bank line already has a note (dealt with). Put it back first if that is wrong.';
    const l = live(nos);
    if (l.length) return `This bank line is already tied to ${l.join(' and ')}. If that is wrong, put it back first.`;
  }
  for (const d of deposits || []) {
    if (!d) continue;
    if (d.status === 'set aside') return 'This bank line was set aside in the money check.';
    if (d.status === 'open') return 'This bank line is waiting in the money check as a deposit. Link that deposit instead.';
    const l = live([d.payNo, ...(Array.isArray(d.alsoPays) ? d.alsoPays : [])].filter(Boolean).map(String));
    if (l.length) return `This bank line was already recorded as ${l.join(' and ')}.`;
  }
  return '';
}

/** A park note, cleaned (pure): { park: { note, who, asked } } or { error }. Admin-only words, never logged. */
export function cleanPark({ note, who, asked } = {}) {
  const w = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const park = { note: w(note, 160), who: w(who, 80), asked: w(asked, 80) };
  if (park.note.length < 3) return { error: 'Write a short note: what you know about this payment.' };
  return { park };
}

/**
 * Two payments undone as the same money while each has its own bank line (pure): the plain reason why not, or '' (2.58.0, after two
 * separate R75 lines on one day with different balances were undone as a copy). a, b: the payments ({ no }); deposits and lines: the
 * deposits and statementLines records. A line tied to both, or two records that may be the same line (no key, same day and amount),
 * never stops it.
 */
export function twoLines(a, b, deposits = [], lines = []) {
  if (!a || !b || !a.no || !b.no || a.no === b.no) return '';
  const of = (no) => {
    const out = [];
    for (const d of deposits || []) {
      if (!d || d.status !== 'assigned') continue;
      const nos = [d.payNo, ...(Array.isArray(d.alsoPays) ? d.alsoPays : [])].filter(Boolean).map(String);
      if (nos.includes(no)) out.push({ key: String(d.lineKey || ''), day: String(d.date || ''), c: Math.abs(cents(d.amount)), nos });
    }
    for (const l of lines || []) {
      const nos = (l && Array.isArray(l.payNos) ? l.payNos : []).map(String);
      if (nos.includes(no)) out.push({ key: isLineKey(l.key) ? l.key : '', day: String(l.d || ''), c: Math.abs(cents(l.amount)), nos });
    }
    return out;
  };
  const A = of(a.no).filter((x) => !x.nos.includes(b.no)), B = of(b.no).filter((x) => !x.nos.includes(a.no));
  if (!A.length || !B.length) return '';
  const same = (x, y) => (x.key && y.key ? x.key === y.key : x.day === y.day && x.c === y.c);
  if (A.some((x) => B.some((y) => same(x, y)))) return '';
  const words = (x) => `${rands(x.c)} on ${x.day || 'a day not saved'}`;
  return `${a.no} and ${b.no} each have their own bank line (${words(A[0])} and ${words(B[0])}). They are two real payments, not the same money. If a bank line is on the wrong payment, put it back in Bank vs app first.`;
}

/**
 * A correction of other money out (pure): { how, was, now, change (cents), n, line (key or '') } or { error }. o: the others record;
 * fx: what earlier corrections made it (ledger.otherFixes, or none). how: 'correct' (the wrong amount: changed to amount, which must be
 * line's money out exactly). 'reject' (recorded twice) was removed in 2.92.6. The two-admin steps are in adminbankfix.js.
 */
/** 2.92.6: what an old "Reject (recorded twice)" ask is told now. */
export const OTHER_REJECT_GONE = 'Reject (recorded twice) is no longer here. To take this money back, use Undo on its row in the money ledger (a different full admin approves it).';
export function otherFixPlan(o, fx, { how, amount, line } = {}) {
  if (!o || o.status !== 'confirmed') return { error: 'Only other money that was confirmed is corrected here.' };
  if (o.dir !== 'out') return { error: 'Only money out is corrected here.' };
  if (o.corrects) return { error: `${o.no} is paired with ${pairedWords(o.corrects)}, which it corrects. Put that back first: Bank and app, What Claude did.` }; // 2.105.0
  const was = fx ? cents(fx.now) : cents(o.amount), n = (fx ? Number(fx.n || 0) : 0) + 1;
  if (!(was > 0)) return { error: `${o.no} was already taken back out.` };
  // 2.92.6 (the owner's decision of 26 Dec 2026): "Reject (recorded twice)" is gone. Undo M-… on the money ledger (undoOther, two admins)
  // is the one way to take other money back. Old corrections made this way still read (ledger.otherFixes); a waiting one is refused here.
  if (how === 'reject') return { error: OTHER_REJECT_GONE };
  if (how !== 'correct') return { error: 'Choose Correct: the bank line with the right amount.' };
  const now = typedCents(amount);
  if (!(now > 0)) return { error: 'Type the amount the bank line shows.' };
  if (now === was) return { error: `${o.no} is already ${rands(was)}.` };
  if (!line || !isLineKey(line.key) || !(cents(line.out) > 0)) return { error: 'Choose the bank line with the right amount.' };
  if (cents(line.out) !== now) return { error: `The amount must be the bank line's money out exactly: ${rands(cents(line.out))}.` };
  return { how, was, now, change: now - was, n, line: line.key };
}

/** One line for Needs your approval and the log (numbers only). */
export function otherFixWords(no, p, lineDay = '') {
  return p.how === 'reject'
    ? `${no} ${rands(p.was)} of money out is not in the bank (recorded twice): taken back out in full with a new entry of −${rands(p.was)}. The first entry stays`
    : `${no} ${rands(p.was)} corrected to ${rands(p.now)}, as the bank line${lineDay ? ` of ${lineDay}` : ''} shows: a new entry of ${p.change < 0 ? '−' : '+'}${rands(Math.abs(p.change))}. The first entry stays`;
}

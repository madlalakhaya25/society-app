// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.39.0, payments to check fold out (the owner, 20 December 2026: "so we can also be able to see if there has been a recent
// contribution of this amount"). Pure rules only (no network), so the unit tests check them with made-up data:
//   payWarnings     what an admin should look at before confirming one payment: another payment of the same member and amount
//                   within 7 days of its paid date, the same slip on another payment, credit of the same amount added by hand
//                   within 7 days, and a bank line of it that is also tied to another payment. Rejected payments never count.
//   historyOf       the member's payments (newest first), credit history, credit now and what they owe, for the card
//   robotAskBlock   why "Robot, read this" cannot be pressed on a payment ('' when it can), and robotQueueOrder: asked ones first
//   afterRead       what a robot read also writes on a payment: the ask is cleared and kept on the read
// Warnings only advise. Nothing here changes a payment, and the confirm rules (rules.doubleStops, confirmgate.js) are not touched.
import * as rules from './rules.js';
import { rand } from './fmt.js';

/** How many days either side of the paid date count as "near" (the owner: plus or minus 7 days). */
export const NEAR_DAYS = 7;
/** Rows shown before "Show all", and the most "Show all" returns. */
export const HISTORY_SHOWN = 10;
export const HISTORY_MAX = 200;

const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
/** "R150", "R75.50". */
const money = rand; // "R1,500", "R75.50", as on every page (2.57.2)
const sameMoney = (a, b) => Math.abs(r2(a) - r2(b)) < 0.005;
const isDay = (d) => /^\d{4}-\d\d-\d\d$/.test(String(d || ''));
/** Days from day a to day b (b later: positive), or null when either is not a date. */
export const daysBetween = (a, b) => (isDay(a) && isDay(b) ? Math.round((Date.parse(b) - Date.parse(a)) / 864e5) : null);
/** The South African day of a stored time ('' when none). */
const dayOf = (v) => { const t = rules.whenMs(v); return t ? rules.saDay(t) : ''; };

/** The word the card shows for a payment's state. A confirmed payment that was restored (2.37.0) says so. */
export function statusWord(p) {
  if (!p) return '';
  if (p.status === 'to-check') return 'waiting';
  if (p.status === 'confirmed') return p.restored ? 'restored' : 'confirmed';
  return String(p.status || '');
}
/** "the same day", "3 days before", "1 day after": another day against this payment's paid date. */
export function nearWords(days) {
  if (days === 0) return 'the same day';
  const n = Math.abs(days);
  return `${n} day${n === 1 ? '' : 's'} ${days < 0 ? 'before' : 'after'}`;
}
/** The payment a credit line is about (its ref, or "(P-…)" in its words): such a line came with money, not by hand. */
const payOf = (e) => (e && e.payNo) || (/^P-\d+$/.test(String((e && e.ref) || '')) ? String(e.ref) : (/\((?:more than due on |restored )?(P-\d+)\)/.exec(String((e && e.reason) || '')) || [])[1] || '');
/**
 * Credit added by hand: money in that no payment brought (before 2.29.0 an admin could add credit, for example "Advance payment
 * R150"; a credit change asked before 2.34.0). Credit from a confirmed or restored payment names that payment, and the app's own
 * lines (used for a contribution, given back) are money out.
 */
export const byHand = (e) => !!e && r2(e.amount) > 0 && !payOf(e) && String(e.by || '') !== 'The app';

/**
 * The bank lines a payment is tied to, from the deposits (recorded from or linked to it, and a restored payment's alsoPays) and the
 * statement lines saved with it. Returns [{ date, amount, nos }], nos: every payment the line is tied to (this one first).
 */
export function tiedLines(p, { deposits = [], lines = [] } = {}) {
  const out = [];
  const add = (date, amount, nos) => { const all = [...new Set([p.no, ...nos.filter(Boolean)])]; out.push({ date: String(date || ''), amount: r2(amount), nos: all }); };
  for (const d of deposits) if (d && d.status === 'assigned' && (d.payNo === p.no || (d.alsoPays || []).includes(p.no))) add(d.date, d.amount, [d.payNo, ...(d.alsoPays || [])]);
  for (const l of lines) if (l && (l.payNos || []).includes(p.no)) add(l.d, l.amount, l.payNos);
  return out;
}

/**
 * What to look at before confirming payment p (advice only, never a stop), newest kinds of mistake first.
 *   pays: the member's payments (any status)   sameFile: payments with p's slip (its file or fileHash; any member)
 *   credits: the member's whole credit history   lines: tiedLines(p, …)   statusOf: (no) => status of any payment named on a line
 * Each warning is { kind: 'amount' | 'slip' | 'credit' | 'line', text, no? }. A rejected payment never counts.
 */
export function payWarnings(p, { pays = [], sameFile = [], credits = [], lines = [], statusOf = () => '' } = {}) {
  if (!p) return [];
  const out = [], live = (x) => x && x.no !== p.no && x.status !== 'rejected' && x.status !== 'withdrawn'; // 2.82.0: a withdrawn recording is gone
  const day = String(p.paidOn || '');
  // The same amount within 7 days of the paid date: the same money entered twice, or paid twice by mistake.
  for (const x of pays.filter(live)) {
    const gap = daysBetween(day, x.paidOn);
    if (gap == null || Math.abs(gap) > NEAR_DAYS || !sameMoney(x.amount, p.amount)) continue;
    out.push({ kind: 'amount', no: x.no, days: gap, text: `${money(x.amount)} ${statusWord(x)}, paid ${nearWords(gap)} (${x.no})` });
  }
  // The same slip on another payment (its file, or the same picture saved again: fileHash).
  const seen = new Set();
  for (const x of sameFile.filter(live)) {
    const same = (p.fileHash && x.fileHash === p.fileHash) || (p.file && x.file === p.file);
    if (!same || seen.has(x.no)) continue;
    seen.add(x.no);
    out.push({ kind: 'slip', no: x.no, text: `The same slip is on ${x.no}${x.bp && x.bp !== p.bp ? ` (${x.bp})` : ''}, ${statusWord(x)}` });
  }
  // Credit of the same amount added by hand within 7 days: the money may already be in the app as credit.
  for (const e of credits.filter(byHand)) {
    const gap = daysBetween(day, dayOf(e.at));
    if (gap == null || Math.abs(gap) > NEAR_DAYS || !sameMoney(e.amount, p.amount)) continue;
    const why = String(e.reason || '').slice(0, 60);
    out.push({ kind: 'credit', days: gap, text: `${money(e.amount)} credit added by hand ${nearWords(gap)}${why ? ` ("${why}")` : ''}` });
  }
  // A bank line of this payment that is also tied to another payment.
  for (const l of lines) {
    const others = l.nos.filter((n) => n !== p.no && !['rejected', 'undone', 'withdrawn'].includes(statusOf(n))); // 2.82.0: a payment that is gone holds no line
    if (others.length) out.push({ kind: 'line', no: others[0], text: `Its bank line${l.date ? ` of ${l.date}` : ''} (${money(l.amount)}) is also tied to ${others.join(', ')}` });
  }
  return out;
}

/** What a payment paid, in item codes ('L-…', 'REG', 'ADV2'), and the credit it gave. Waiting payments: what they are for. */
function paidFor(p) {
  if (p.status === 'confirmed' && p.applied) return { paid: (p.applied.paid || []).slice(0, 12), credit: r2(p.applied.credit) };
  const items = (p.items || []).slice(0, 12);
  return { paid: items, credit: p.plan && Number(p.plan.credit) > 0 ? r2(p.plan.credit) : 0 };
}
const iso = (v) => { const t = rules.whenMs(v); return t ? new Date(t).toISOString() : ''; };
/** Newest first: by paid date, then by when it reached the app. */
const newest = (a, b) => String(b.paidOn || '').localeCompare(String(a.paidOn || '')) || (rules.whenMs(b.receivedAt) || 0) - (rules.whenMs(a.receivedAt) || 0);

/**
 * The member's history for the card. Only what the card shows: numbers, dates, amounts and statuses; never a name, cellphone,
 * file, email or what Claude read. all: every row (up to HISTORY_MAX) instead of the last HISTORY_SHOWN.
 *   p: the payment being checked   member: the member   pays: their payments   credits: their whole credit history (any order)
 *   owes: rules.owedItems for the member (what they owe now)
 */
export function historyOf(p, { member = {}, pays = [], credits = [], owes = [] } = {}, all = false) {
  const n = all ? HISTORY_MAX : HISTORY_SHOWN;
  const list = pays.filter((x) => x && x.no).slice().sort(newest);
  const lines = credits.filter((e) => e && r2(e.amount)).slice().sort((a, b) => (rules.whenMs(b.at) || 0) - (rules.whenMs(a.at) || 0));
  return {
    payments: list.slice(0, n).map((x) => ({ no: x.no, paidOn: x.paidOn || '', receivedAt: iso(x.receivedAt), amount: r2(x.amount), status: statusWord(x), ...paidFor(x), ...(x.no === p.no ? { here: true } : {}) })),
    morePayments: Math.max(0, list.length - n),
    credit: r2(member.credit),
    credits: lines.slice(0, n).map((e) => ({ amount: r2(e.amount), reason: String(e.reason || '').slice(0, 120), at: iso(e.at) })),
    moreCredits: Math.max(0, lines.length - n),
    owes: owes.map((o) => ({ no: o.no, amount: r2(o.amount) })).filter((o) => o.amount > 0),
    owesTotal: r2(owes.reduce((t, o) => t + Math.max(0, Number(o.amount) || 0), 0)),
  };
}

/* ---------- "Robot, read this" (the owner, 20 December 2026: "use the robot button") ---------- */
/**
 * Why a full admin cannot ask Claude to read this payment's slip ('' when they can). Only a payment waiting for a check, with a
 * slip, that Claude has not read yet; one press per payment (the ask stays until Claude reads it).
 */
export function robotAskBlock(p) {
  if (!p) return 'Payment not found.';
  if (p.status !== 'to-check') return `${p.no} is no longer waiting for a check.`;
  if (!p.file) return `${p.no} has no slip to read.`;
  if (p.robotRead) return `Claude already read ${p.no}.`;
  if (p.robotAsk) return `${p.robotAsk.by || 'An admin'} already asked Claude to read ${p.no}. It is read at the next robot run.`;
  return '';
}
/** The robot's list of slips: the ones an admin asked for first (oldest ask first), then the oldest payment first. */
export function robotQueueOrder(list) {
  const asked = (x) => rules.whenMs(x && x.robotAsk && x.robotAsk.at) || 0;
  return (list || []).slice().sort((a, b) => (!!b.robotAsk - !!a.robotAsk) || (asked(a) - asked(b)) || ((rules.whenMs(a.receivedAt) || 0) - (rules.whenMs(b.receivedAt) || 0)));
}
/** What saving a robot read writes on a payment: the read, with the ask it answers kept on it, and the ask cleared. */
export function afterRead(p, robotRead) {
  const ask = p && p.robotAsk;
  return { robotRead: ask ? { ...robotRead, asked: { by: ask.by || '', at: ask.at || null } } : robotRead, ...(ask ? { robotAsk: null } : {}) };
}

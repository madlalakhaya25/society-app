// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.101.0, a joining fees group (the owner, 27 Dec 2026: "a few November cash deposits that show only a branch, these are most likely
// registration fees, which was before the app was this advanced ... I think we need a way to group those"). In November 2026 members' joining
// fees were paid in at the bank with no BP number, several at once, and others were handed to an admin. Which deposit is whose cannot be known.
// So the deposits and the joining fees are kept together under one name, and nothing says which line paid which member.
//   - Records only: no money, member, hold, fee or ledger entry changes. Two different full admins, like a tie (adminjoinfees.js).
//   - It is honest about the sum: what the deposits do not cover is still something to do (sumOf, sumWords), never "explained".
//   - It is NOT proof that a payment is in the bank: its lines name no payment (payNos is empty), so "seen in the bank" and the payout cap
//     (banked.js) never count it.
// It is kept as a mark on each record, so every place that reads a line or a payment sees it: a line has a statementLines record with
// joinGroup and no payment (anything that wants a free line already refuses one with such a record), and a payment has joinGroup.
// Pure functions only.
import { lineSays } from './banktools.js';
import { rand } from './fmt.js';

const c = (v) => Math.round(Number(v || 0) * 100);
/** The last day a line or a payment in a group may have: after it, every payment is recorded with its reference or slip. */
export const LAST_DAY = '2026-11-30';
export const GROUP_NO = /^JF-\d{4,6}$/;
export const MAX_LINES = 60;
export const MAX_PAYS = 100;
/** The most joining fees one bank line may hold: a bigger deposit may be contributions, which add up to nearly the same. */
export const MAX_HELD = 5;
/** The cash deposit fee a member adds (R5, kept by the society), in cents. */
const FEE = 500;

/** How many whole joining fees a bank line can hold (R65 or R70: 1; R130, R135 or R140: 2), 0 when it cannot be made of them. */
export function heldIn(amount, fee) {
  const a = c(amount), f = c(fee);
  if (!(f > 0) || a < f) return 0;
  const n = Math.floor(a / f);
  return n <= MAX_HELD && a - n * f <= n * FEE ? n : 0;
}
/** The cash deposit fee kept on a line of a group, in cents: what is over its joining fees, R5 at most, only on a cash or ATM line. */
export const keptIn = (line, fee) => {
  const n = heldIn(line.amount, fee);
  return n && lineSays(line.desc) === 'Cash deposit' ? Math.min(FEE, c(line.amount) - n * c(fee)) : 0;
};

/** Why a payment cannot be in a group, or ''. It must have paid only the joining fee. mine: the group being changed. */
export function payWhy(p, { fee, from = '', to = LAST_DAY, lineNos = new Set(), inBatch = new Map(), mine = '' } = {}) {
  if (!p) return 'was not found';
  if (p.status !== 'confirmed') return 'is not confirmed';
  const a = p.applied || {}, more = (a.paid || []).some((x) => x !== 'REG') || Number(a.credit || 0) > 0 || Number(a.boost || 0) > 0 || Object.keys(a.short || {}).length > 0;
  if ((p.items || []).join() !== 'REG' || c(p.amount) !== c(fee) || more || p.topUpOf || p.topUpOpen || (p.topUps || []).length) return `did not pay only the joining fee (${rand(fee)})`;
  if (lineNos.has(p.no)) return 'has a bank line already';
  if (p.joinGroup && p.joinGroup !== mine) return `is in ${p.joinGroup} already`;
  if (inBatch.has(p.no)) return `is in ${inBatch.get(p.no)}`;
  if (!p.paidOn || p.paidOn < from || p.paidOn > to || p.paidOn > LAST_DAY) return 'is outside the dates';
  return '';
}

/** Why a saved bank line cannot be in a group, or ''. taken: why it is not free ('' when it is, or when it is in this group already). */
export function lineWhy(l, { fee, from = '', to = LAST_DAY, taken = '' } = {}) {
  if (!l) return 'is not saved';
  if (!(c(l.in) > 0) || c(l.out) > 0) return 'is not money in';
  if (taken) return taken;
  if (!heldIn(l.in, fee)) return `(${rand(l.in)}) cannot be made of whole joining fees of ${rand(fee)}`;
  if (l.d < from || l.d > to || l.d > LAST_DAY) return 'is outside the dates';
  return '';
}

/**
 * The sum of a group, in cents: lines [{ amount (rand), desc }], pays [{ amount }]. held: the most joining fees the deposits can hold;
 * short: fees the deposits do not cover; over: fees in the deposits that the app does not have; kept: cash deposit fees; more: what is left
 * over on the lines after those (never kept as a fee: a transfer, or a second R5 on one line).
 */
export function sumOf(lines, pays, fee) {
  const bank = lines.reduce((t, l) => t + c(l.amount), 0), app = pays.reduce((t, p) => t + c(p.amount), 0);
  const held = lines.reduce((t, l) => t + heldIn(l.amount, fee), 0), kept = lines.reduce((t, l) => t + keptIn(l, fee), 0);
  return { lines: lines.length, bank, held, pays: pays.length, app, short: Math.max(0, pays.length - held), over: Math.max(0, held - pays.length), kept, more: bank - held * c(fee) - kept, fee: c(fee) };
}
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const R = (cents) => rand(cents / 100);
/** "11 deposits, R895. 17 joining fees, R1,105. At least 4 fees (R260) are not covered by these deposits." */
export function sumWords(s) {
  const gap = s.short ? `At least ${many(s.short, 'fee')} (${R(s.short * s.fee)}) ${s.short === 1 ? 'is' : 'are'} not covered by these deposits.`
    : s.over ? `At least ${many(s.over, 'fee')} (${R(s.over * s.fee)}) in these deposits ${s.over === 1 ? 'is' : 'are'} not in the app.` : 'These deposits can hold all of these fees.';
  return `${many(s.lines, 'deposit')}, ${R(s.bank)}. ${many(s.pays, 'joining fee')}, ${R(s.app)}. ${gap}`;
}
/** What is over the joining fees on the lines, or ''. */
export const overWords = (s) => [s.kept ? `${R(s.kept)} more on the deposits is the cash deposit fee (R5, kept by the society).` : '', s.more ? `${R(s.more)} more on a line is not a cash deposit fee.` : ''].filter(Boolean).join(' ');

/**
 * The groups as the records say (pure): ties (every statementLines record) and payments (every one). A payment counts only while it is
 * confirmed, for the joining fee's amount, and no bank line names it (lineNos). Returns Map(no => { no, name, fee, lines, pays, sum }).
 */
export function groupsOf(ties, payments, lineNos = new Set()) {
  const out = new Map();
  for (const t of ties || []) {
    if (!t || !t.joinGroup || (t.payNos || []).length) continue;
    const g = out.get(t.joinGroup) || { no: t.joinGroup, name: t.joinName || '', fee: Number(t.joinFee || 0), lines: [], pays: [] };
    g.lines.push(t); out.set(g.no, g);
  }
  for (const p of payments || []) { const g = p && p.joinGroup && out.get(p.joinGroup); if (g && p.status === 'confirmed' && c(p.amount) === c(g.fee) && !lineNos.has(p.no)) g.pays.push(p); }
  for (const g of out.values()) g.sum = sumOf(g.lines, g.pays, g.fee);
  return out;
}

const DAY = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const uniq = (l) => [...new Set((Array.isArray(l) ? l : []).map(String))].sort();
/** What an admin asks for, cleaned: { name, from, to, keys, payNos } or { error }. */
export function cleanGroup(x) {
  const r = x || {}, name = String(r.name || '').replace(/\s+/g, ' ').trim(), from = String(r.from || ''), to = String(r.to || ''), keys = uniq(r.keys), payNos = uniq(r.payNos);
  if (!/^[A-Za-z0-9][A-Za-z0-9 ,.()/-]{2,59}$/.test(name)) return { error: 'Give the group a name of 3 to 60 letters and numbers, for example "November 2026 joining fees".' };
  if (!DAY.test(from) || !DAY.test(to) || from > to) return { error: 'Choose the first and the last day.' };
  if (to > LAST_DAY) return { error: 'The last day is 30 Nov 2026 at most. A later payment is recorded or tied by itself.' };
  if (!keys.length || !payNos.length) return { error: 'Tick at least one deposit and one joining fee.' };
  if (keys.length > MAX_LINES || payNos.length > MAX_PAYS) return { error: `A group has at most ${MAX_LINES} deposits and ${MAX_PAYS} joining fees.` };
  if (!keys.every((k) => /^L[0-9a-f]{16}$/.test(k)) || !payNos.every((n) => /^P-\d{4,6}$/.test(n))) return { error: 'Unknown bank line or payment.' };
  return { name, from, to, keys, payNos };
}

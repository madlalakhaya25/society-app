// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The money ledger: one entry for every rand that comes into or goes out of the society's fund.
// Entries are only ever added, never changed or deleted; a mistake is put right with a new entry.
// Each entry's id comes from what caused it (a payment, a payout, or other money an admin recorded),
// and it is created in the same transaction as that action, so the same money can never be counted twice.
//   societies/{sid}/ledger/pay-P-0123   money in: a confirmed payment
//   societies/{sid}/ledger/pay-P-0123-undo   the same money taken back out: that payment was undone
//   societies/{sid}/ledger/pay-P-0123-r2   money in again: the undone payment was re-opened, checked and confirmed a second time
//   societies/{sid}/ledger/pay-P-0123-r2-undo   ... and taken back out if that confirm is undone too (r3, r4 and so on after that)
//   societies/{sid}/ledger/out-C-0008   money out: what a family received for a support request (paid in one go before 2.20.0)
//   societies/{sid}/ledger/out-C-0008-p1   money out: part 1 of the support for that request (2.20.0; -p2, -p3, the last is the final part)
//   societies/{sid}/ledger/oth-M-0001   other money in or out (costs, bank charges, corrections), confirmed by a second admin
//   societies/{sid}/ledger/crd-BP-0007-1764494239745   money in that an admin added as credit before 1.48.4 (no payment): added once by the owner
import * as rules from './rules.js';
import { db } from './core.js';

export const LEDGER_MAX = 5000; // the most rows one read returns (doc_query)
const day = (v) => { const t = rules.toMs(v); return t ? new Date(t + 2 * 36e5).toISOString().slice(0, 10) : ''; }; // South African date (UTC+2)

export const ledgerRef = (sid, id) => db().doc(`societies/${sid}/ledger/${id}`);
/**
 * Which time a payment is being confirmed (2.15.0). An undone payment can be re-opened and confirmed again; its first entries
 * stay, so each new confirm gets its own entry ids (-r2, -r3 …) and never meets the first. Payments never re-opened are round 1.
 */
export const payRound = (p) => { const n = Math.floor(Number(p && p.round)); return n > 1 ? n : 1; };
export const payEntryId = (no, round = 1) => (round > 1 ? `pay-${no}-r${round}` : `pay-${no}`);
export const undoEntryId = (no, round = 1) => `${payEntryId(no, round)}-undo`;
export const payoutEntryId = (requestNo) => `out-${requestNo}`;
/** Bank fees paid to the admin a payout went through (they pay the family from their own account). */
export const payoutFeeEntryId = (requestNo) => `out-${requestNo}-fee`;
/**
 * A part of the support paid to a family (2.20.0): every payment made since 2.20.0 is a part, the last one the final part (a
 * family paid in one go has one part, -p1). The part number comes from the request inside the transaction that records it, so two
 * admins pressing at once cannot make two entries for one part. Its bank fees, when paid through an admin: -p1-fee.
 */
export const partEntryId = (requestNo, n) => `out-${requestNo}-p${n}`;
export const partFeeEntryId = (requestNo, n) => `${partEntryId(requestNo, n)}-fee`;
export const otherEntryId = (no) => `oth-${no}`;
export const creditEntryId = (bp, atMs) => `crd-${bp}-${atMs}`;
export const refundEntryId = (bp, atMs) => `ref-${bp}-${atMs}`;

/**
 * Credit an admin added by hand for money a member paid, with no payment behind it (before 1.48.4 "Add credit" allowed that).
 * Money paid ahead and money paid more than recorded. Our own corrections and credit that points at a payment are not money in.
 */
export function creditMoneyIn(m) {
  const out = [];
  for (const e of m.creditLog || []) {
    const amt = Math.round(Number(e.amount || 0)), by = String(e.by || ''), why = String(e.reason || ''), ref = String(e.ref || '');
    if (!(amt > 0) || by === 'The app' || !rules.toMs(e.at)) continue;
    if (/^P-?\d+$/i.test(ref) || /^Paid \d contributions? in advance \(P-/.test(why) || /^Correction/i.test(why) || /, confirmed by /.test(by)) continue;
    out.push({ id: creditEntryId(m.bp, rules.toMs(e.at)), bp: m.bp, member: `${m.name || ''} ${m.surname || ''}`.trim(), amount: amt, day: day(e.at), at: e.at,
      by, reason: why, ref, kind: /advance/i.test(why) ? 'ahead' : 'extra' });
  }
  return out;
}

/** The ledger entry for credit-added money (see creditMoneyIn). */
export function creditEntry(c, { by, byEmail, at }) {
  return {
    id: c.id, dir: 'in', kind: 'credit', amount: c.amount, parts: { reg: 0, contrib: 0, ahead: c.kind === 'ahead' ? c.amount : 0, extra: c.kind === 'ahead' ? 0 : c.amount },
    day: c.day, ref: c.ref, bp: c.bp, note: `Added as credit by ${c.by}: ${c.reason}`.slice(0, 160), by: by || '', byEmail: byEmail || '', at,
  };
}

/**
 * What a payment was for, in rands: joining fee, contributions, money paid ahead, and anything left over
 * (more or less than was due; negative when less was paid). The parts always add up to the amount.
 */
export function paymentParts(p, society = {}, callAmounts = {}) {
  const levy = Number(society.levy || 0);
  const parts = { reg: 0, contrib: 0, ahead: 0, extra: 0 };
  for (const it of p.items || []) {
    const n = rules.advanceCount([it]);
    if (n) parts.ahead += n * levy;
    else if (it === 'REG') parts.reg += Number(society.regFee || 0);
    else if (/^L-\d+$/.test(it)) parts.contrib += Number(callAmounts[it] ?? levy);
  }
  parts.extra = Math.round(Number(p.amount || 0)) - parts.reg - parts.contrib - parts.ahead;
  return parts;
}

/** The ledger entry for a confirmed payment. */
export function paymentEntry(p, society, callAmounts, { by, byEmail, at }) {
  return {
    id: payEntryId(p.no, payRound(p)), dir: 'in', kind: 'payment', amount: Math.round(Number(p.amount || 0)), parts: p.applied && p.applied.parts ? p.applied.parts : paymentParts(p, society, callAmounts),
    day: String(p.paidOn || day(at)), ref: p.no, bp: p.bp || '', method: p.method || '', note: '',
    by: by || '', byEmail: byEmail || '', at,
  };
}

/**
 * The ledger entry that takes an undone payment back out (the same money recorded twice). The payment's own entry stays, so the
 * history shows both: this one has the same amount and parts, negative, on the day it was undone.
 */
export function undoEntry(p, orig, { reason, by, byEmail, at }) {
  const amount = Math.round(Number((orig && orig.amount) ?? p.amount ?? 0)), parts = (orig && orig.parts) || {};
  return {
    id: undoEntryId(p.no, payRound(p)), dir: 'in', kind: 'payment', amount: -amount, parts: Object.fromEntries(['reg', 'contrib', 'ahead', 'extra'].map((k) => [k, -Number(parts[k] || 0)])),
    day: day(at), ref: p.no, bp: p.bp || '', method: p.method || '', note: `Undone: ${reason}`.slice(0, 160),
    by: by || '', byEmail: byEmail || '', at,
  };
}

/**
 * The ledger entry for what a family received. part (2.20.0): { n, final } for a part ("Part 1 of the support for C-0012",
 * "Final part"); without it, the single entry of a request paid in one go before 2.20.0 (out-C-0008).
 */
export function payoutEntry(r, { amount, bankRef, by, byEmail, at, part }) {
  // 2.20.1: the release of the held amount is a part too (out-C-…-pN), with its own words.
  const what = part ? `${part.release ? 'Release of the held amount' : part.final ? 'Final part' : `Part ${part.n}`} of the support for ${r.no} · ` : '';
  return {
    id: part ? partEntryId(r.no, part.n) : payoutEntryId(r.no), dir: 'out', kind: 'payout', amount: Math.round(Number(amount)), day: day(at),
    ref: r.no, bp: r.bp || '', callId: r.callId || '', note: `${what}${r.person || ''}${bankRef ? ' · ' + bankRef : ''}`.slice(0, 160),
    ...(part ? { part: part.n, final: !!part.final, ...(part.release ? { release: true } : {}) } : {}), by: by || '', byEmail: byEmail || '', at,
  };
}

/** The bank fees for an admin who passed a payout (or one part of it) on to the family: money out, next to the payout itself. */
export function payoutFeeEntry(r, { amount, via, by, byEmail, at, part }) {
  return {
    id: part ? partFeeEntryId(r.no, part.n) : payoutFeeEntryId(r.no), dir: 'out', kind: 'payout', amount: Math.round(Number(amount)), day: day(at),
    ref: r.no, bp: r.bp || '', callId: r.callId || '', note: `Bank fees for ${via || 'the admin'}, who paid the family${part ? ` (${part.release ? 'the held amount' : part.final ? 'final part' : `part ${part.n}`})` : ''}`.slice(0, 160),
    ...(part ? { part: part.n } : {}), by: by || '', byEmail: byEmail || '', at,
  };
}

/** The ledger entry for other money, once a second admin has confirmed it. */
export function otherEntry(o, { by, byEmail, at }) {
  return {
    id: otherEntryId(o.no), dir: o.dir, kind: 'other', amount: Math.round(Number(o.amount)), day: o.day, ref: o.no,
    note: `${o.reason}${o.bankRef ? ' · ' + o.bankRef : ''}`.slice(0, 160), recordedBy: o.recordedBy || '',
    by: by || '', byEmail: byEmail || '', at,
  };
}

/**
 * Totals of a list of entries. balance = money in − money out. Payment parts are added up so admins see
 * how much came in for joining fees, contributions and money paid ahead.
 */
export function ledgerTotals(entries) {
  const t = { in: 0, out: 0, balance: 0, reg: 0, contrib: 0, ahead: 0, extra: 0, payouts: 0, otherIn: 0, otherOut: 0, count: entries.length };
  for (const e of entries) {
    const a = Number(e.amount || 0);
    if (e.dir === 'in') t.in += a; else t.out += a;
    if (e.kind === 'payment' || e.kind === 'credit') for (const k of ['reg', 'contrib', 'ahead', 'extra']) t[k] += Number((e.parts || {})[k] || 0);
    else if (e.kind === 'payout') t.payouts += a;
    else if (e.dir === 'in') t.otherIn += a; else t.otherOut += a;
  }
  t.balance = t.in - t.out;
  return t;
}

/**
 * Does the ledger agree with the records it comes from? Every confirmed payment and every paid request has exactly
 * one entry with the same amount (an undone payment: its entry and the one taking it back out; a re-opened one: those of each
 * earlier round too), and no entry points at a payment or request that is not confirmed or paid. payments: all of them, any status.
 * 2.20.0: a request paid in parts (approved while parts are paid, paid after the final part) has one entry for every part
 * (out-C-…-p1, -p2 …, with its fee entry when paid through an admin) and no out-C-… entry; its parts must add up to what the
 * request says was paid (paidSoFar, and paidAmount once paid). A difference is listed under wrong as "C-… parts".
 */
export function ledgerCheck(entries, payments, requests) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const missing = [], wrong = [], extra = [];
  const want = new Map();
  for (const p of payments) {
    // Earlier rounds of a payment that was undone and re-opened (2.15.0): each kept its entry and the one taking it back out.
    for (const e of Array.isArray(p.earlier) ? p.earlier : []) {
      const r = payRound(e), a = Math.round(Number(e.amount || 0));
      want.set(payEntryId(p.no, r), a); want.set(undoEntryId(p.no, r), -a);
    }
    const r = payRound(p), a = Math.round(Number(p.amount || 0));
    if (p.status === 'confirmed' || p.status === 'undone') want.set(payEntryId(p.no, r), a);
    if (p.status === 'undone') want.set(undoEntryId(p.no, r), -a); // taken back out
  }
  const partsOf = (r) => (Array.isArray(r.parts) ? r.parts.filter((p) => p && Number(p.amount) > 0) : []);
  for (const r of requests) {
    const parts = partsOf(r);
    if (parts.length) {
      for (const p of parts) {
        want.set(partEntryId(r.no, p.n), Math.round(Number(p.amount)));
        if (Number(p.fee) > 0) want.set(partFeeEntryId(r.no, p.n), Math.round(Number(p.fee)));
      }
      const sum = parts.reduce((t, p) => t + Math.round(Number(p.amount)), 0);
      if (sum !== Math.round(Number(r.paidSoFar || 0)) || (r.status === 'paid' && sum !== Math.round(Number(r.paidAmount || 0)))) wrong.push(`${r.no} parts`);
      continue;
    }
    if (r.status === 'paid' && Number(r.paidAmount) > 0) want.set(payoutEntryId(r.no), Math.round(Number(r.paidAmount)));
    if (r.status === 'paid' && Number(r.payoutFee) > 0) want.set(payoutFeeEntryId(r.no), Math.round(Number(r.payoutFee)));
  }
  for (const [id, amt] of want) {
    const e = byId.get(id);
    if (!e) missing.push(id); else if (Number(e.amount) !== amt) wrong.push(id);
  }
  for (const e of entries) if (e.kind !== 'other' && e.kind !== 'credit' && e.kind !== 'refund' && !want.has(e.id)) extra.push(e.id);
  return { ok: !missing.length && !wrong.length && !extra.length, missing, wrong, extra };
}

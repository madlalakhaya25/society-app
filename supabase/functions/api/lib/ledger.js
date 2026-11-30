// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The money ledger: one entry for every rand that comes into or goes out of the society's fund.
// Entries are only ever added, never changed or deleted; a mistake is put right with a new entry.
// Each entry's id comes from what caused it (a payment, a payout, or other money an admin recorded),
// and it is created in the same transaction as that action, so the same money can never be counted twice.
//   societies/{sid}/ledger/pay-P-0123   money in: a confirmed payment
//   societies/{sid}/ledger/out-C-0008   money out: what a family received for a support request
//   societies/{sid}/ledger/oth-M-0001   other money in or out (costs, bank charges, corrections), confirmed by a second admin
import * as rules from './rules.js';
import { db } from './core.js';

export const LEDGER_MAX = 5000; // the most rows one read returns (doc_query)
const day = (v) => { const t = rules.toMs(v); return t ? new Date(t + 2 * 36e5).toISOString().slice(0, 10) : ''; }; // South African date (UTC+2)

export const ledgerRef = (sid, id) => db().doc(`societies/${sid}/ledger/${id}`);
export const payEntryId = (no) => `pay-${no}`;
export const payoutEntryId = (requestNo) => `out-${requestNo}`;
export const otherEntryId = (no) => `oth-${no}`;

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
    id: payEntryId(p.no), dir: 'in', kind: 'payment', amount: Math.round(Number(p.amount || 0)), parts: paymentParts(p, society, callAmounts),
    day: String(p.paidOn || day(at)), ref: p.no, bp: p.bp || '', method: p.method || '', note: '',
    by: by || '', byEmail: byEmail || '', at,
  };
}

/** The ledger entry for what a family received. */
export function payoutEntry(r, { amount, bankRef, by, byEmail, at }) {
  return {
    id: payoutEntryId(r.no), dir: 'out', kind: 'payout', amount: Math.round(Number(amount)), day: day(at),
    ref: r.no, bp: r.bp || '', callId: r.callId || '', note: `${r.person || ''}${bankRef ? ' · ' + bankRef : ''}`.slice(0, 160),
    by: by || '', byEmail: byEmail || '', at,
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
    if (e.kind === 'payment') for (const k of ['reg', 'contrib', 'ahead', 'extra']) t[k] += Number((e.parts || {})[k] || 0);
    else if (e.kind === 'payout') t.payouts += a;
    else if (e.dir === 'in') t.otherIn += a; else t.otherOut += a;
  }
  t.balance = t.in - t.out;
  return t;
}

/**
 * Does the ledger agree with the records it comes from? Every confirmed payment and every paid request has exactly
 * one entry with the same amount, and no entry points at a payment or request that is not confirmed or paid.
 */
export function ledgerCheck(entries, payments, requests) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const missing = [], wrong = [], extra = [];
  const want = new Map();
  for (const p of payments) if (p.status === 'confirmed') want.set(payEntryId(p.no), Math.round(Number(p.amount || 0)));
  for (const r of requests) if (r.status === 'paid' && Number(r.paidAmount) > 0) want.set(payoutEntryId(r.no), Math.round(Number(r.paidAmount)));
  for (const [id, amt] of want) {
    const e = byId.get(id);
    if (!e) missing.push(id); else if (Number(e.amount) !== amt) wrong.push(id);
  }
  for (const e of entries) if (e.kind !== 'other' && !want.has(e.id)) extra.push(e.id);
  return { ok: !missing.length && !wrong.length && !extra.length, missing, wrong, extra };
}

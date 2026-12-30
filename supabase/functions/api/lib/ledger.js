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
//   societies/{sid}/ledger/oth-M-0001-undo   2.91.1: the same money taken back out: that other money was confirmed by mistake and undone
//   societies/{sid}/ledger/crd-BP-0007-1764494239745   money in that an admin added as credit before 1.48.4 (no payment): added once by the owner
//   societies/{sid}/ledger/ref-BP-0007-1764494239745   money out: credit given back to a member who left (refunds.js)
//   societies/{sid}/ledger/fix-P-0123-1766150000000   2.31.0: a correction, R0: the paid date of P-0123 was corrected (the payment's own
//                                                      entry is never edited; the pages show it on the corrected day)
//   societies/{sid}/ledger/pay-P-0123-set1   2.84.0: a confirmed payment set to its real amount (Claude proposed it, two admins approved,
//                                                      proposals.js): the difference, below zero when it was less; -set2 puts it back
//   societies/{sid}/ledger/fee-L0123456789abcdef   2.100.0: money in: the cash deposit fee kept on that bank line (cashfees.js); -2, -3 and so
//                                                      on when it changes: the difference, below zero when it is taken back
// 2.31.0: the database itself refuses to change or delete a ledger entry (migration 20261219200000_append_only.sql).
import * as rules from './rules.js';
import { db, fail } from './core.js';
import { keptRead } from './kept.js';

export const LEDGER_MAX = 5000; // a read with this limit means every row: since 2.68.0 it goes on page by page past 5,000 (store.js)
/** 2.30.0: amounts are kept to the cent (R75.50 stays R75.50); only the pages round them for showing. */
export const cents = (n) => Math.round(Number(n || 0) * 100) / 100;
/** Rows per page for readAll, and the most a money read goes to before it stops and says so (never a part shown as the whole). */
export const PAGE = 1000;
export const READ_MAX = 100000;

/**
 * 2.30.0: every row of a query, never part of them. One read first, as before (up to the database's 5,000-row limit): when fewer
 * come back, that is all of them. When it comes back full, the rows are counted and read again page by page, ordered by key (a
 * field every row has and no two rows share: id, no, bp), so a collection past the limit is read whole. If fewer come back than
 * were counted (a row without the key, or past READ_MAX), the read fails loudly with what: no total is ever worked out from part
 * of the rows. Returns the document snapshots. first: the size of the first read (the tests make it small).
 */
export async function readAll(query, key, what = 'rows', { first = LEDGER_MAX } = {}) {
  // A store that cannot read in pages (the small test stores): one read, refused when it comes back full.
  if (typeof query.page !== 'function' || typeof query.orderBy !== 'function') {
    const docs = (await query.limit(LEDGER_MAX).get()).docs;
    if (docs.length >= LEDGER_MAX) fail(`Too many ${what} to read (${docs.length}). Nothing was shown, so no total is wrong. Ask a developer.`);
    return docs;
  }
  const one = (await query.page(first).get()).docs;
  if (one.length < first) return one;
  const counted = query.count ? Number((await query.count().get()).data().count) || 0 : null;
  const out = [];
  let last;
  for (;;) {
    let q = query.orderBy(key);
    if (last !== undefined) q = q.where(key, '>', last);
    const docs = (await q.page(PAGE).get()).docs;
    out.push(...docs);
    if (docs.length < PAGE) break;
    const next = (docs[docs.length - 1].data() || {})[key];
    if (next == null || next === last || out.length >= READ_MAX) fail(`Too many ${what} to read (${out.length} so far). Nothing was shown, so no total is wrong. Ask a developer.`);
    last = next;
  }
  if (counted != null && out.length < counted) fail(`Only ${out.length} of ${counted} ${what} could be read. Nothing was shown, so no total is wrong. Ask a developer.`);
  return out;
}
/**
 * 2.68.0: only these fields of each document (store.js select), so a read of a big collection fetches what it uses and nothing
 * more. A store that cannot (the small test stores) reads whole documents: the same answer for the fields asked for.
 */
export const only = (query, fields) => (typeof query.select === 'function' ? query.select(...fields) : query);
/** readAll, the data only. */
export const allData = async (query, key, what, o) => (await readAll(query, key, what, o)).map((d) => d.data());
/**
 * 2.88.2: readAll of the collection at path (all of it, or the part the query asks for), kept while the collection does not change
 * (kept.js: the same answer as a fresh read, with only the collection's stamp read when nothing changed). id: names the query and its
 * fields (the same id is always the same query). Only for reads outside a save.
 */
export const keptAll = (path, id, query, key, what) => keptRead(path, id, () => readAll(query, key, what));
/** keptAll, the data only. */
export const keptData = async (path, id, query, key, what) => (await keptAll(path, id, query, key, what)).map((d) => d.data());
/**
 * 2.122.1: a whole collection, read now (wholeNow) or kept while it does not change (wholeKept). What several pages read whole goes through
 * here, so they share one kept read. A function that a page and a save both use takes one of the two as read: wholeNow unless it is told
 * otherwise, and only a call that shows something and saves nothing on it says wholeKept. Both return the document snapshots, in path order.
 */
export const wholeNow = (sid, c, key, what = c) => readAll(db().collection(`societies/${sid}/${c}`), key, what);
export const wholeKept = (sid, c, key, what = c) => keptAll(`societies/${sid}/${c}`, 'all', db().collection(`societies/${sid}/${c}`), key, what);
/** The data of what one of the two gives. */
export const rowsOf = async (docs) => (await docs).map((d) => d.data());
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
export const correctionEntryId = (no, atMs) => `fix-${no}-${atMs}`;
/**
 * 2.84.0: the n-th change of a confirmed payment's amount in its round (pay-P-0123-set1, -r2-set1 …): "set to its real amount" from Claude's
 * proposals, and putting that back (adminproposals.js). The payment's own entry is never changed.
 */
export const setEntryId = (no, round, n) => `${payEntryId(no, round)}-set${n}`;
/** 2.84.0: the amount changes of a payment in one round (payment.amountSets, adminproposals.js), oldest first. */
export const setsOf = (p, round) => (Array.isArray(p && p.amountSets) ? p.amountSets : []).filter((s) => s && s.entry && (Math.floor(Number(s.round)) > 1 ? Math.floor(Number(s.round)) : 1) === round);
/** 2.84.0: what the amount changes of that round add up to (below zero when the payment was set lower). */
export const setTotal = (p, round) => cents(setsOf(p, round).reduce((t, s) => t + Number(s.change || 0), 0));
/**
 * 2.84.0: the entry for one amount change: money in (below zero when the payment was set lower), with its parts. It is on the day of the
 * payment's own entry (day), so Bank vs app sees the payment and its change with the bank line they belong to; at is when it was made.
 */
export function setEntry(p, { n, change, parts, day: d, note, by, byEmail, at }) {
  return { id: setEntryId(p.no, payRound(p), n), dir: 'in', kind: 'payment', amount: cents(change), cents: true,
    parts: Object.fromEntries(['reg', 'contrib', 'ahead', 'extra'].map((k) => [k, cents((parts || {})[k] || 0)])),
    day: String(d || day(at)), ref: p.no, bp: p.bp || '', method: p.method || '', set: n, note: String(note || '').slice(0, 160), by: by || '', byEmail: byEmail || '', at };
}
/** 2.58.0: the n-th correction of other money out (otherFixEntry): oth-M-0003-fix1, -fix2 … */
export const otherFixEntryId = (no, n) => `${otherEntryId(no)}-fix${n}`;

/**
 * 2.31.0: the paid date of a payment was corrected (adminFixPaidDate, two admins). Ledger entries are never changed, so the
 * correction is its own entry for R0 that points at the entry it corrects (fixes) and says the new day. withCorrections shows the
 * corrected entry on its new day; the totals do not change (R0).
 */
export function paidDateCorrection(p, target, { day: d, was, reason, by, byEmail, at }) {
  const id = correctionEntryId(p.no, at.getTime());
  return { id, dir: 'in', kind: 'correction', amount: 0, cents: true, day: d, ref: p.no, bp: p.bp || '', fixes: target, field: 'day', now: d, was: was || '',
    note: `Paid date of ${p.no} corrected from ${was || 'none'} to ${d}: ${reason}`.slice(0, 160), by: by || '', byEmail: byEmail || '', at };
}
/**
 * The entries as the pages show them: an entry whose paid date was corrected (a correction entry points at it) is on the corrected
 * day (the latest correction wins), with dayWas. The correction entries stay in the list (R0). Nothing is saved.
 */
export function withCorrections(entries) {
  const last = new Map();
  for (const e of entries || []) {
    if (!e || e.kind !== 'correction' || e.field !== 'day' || !e.fixes) continue;
    const t = rules.toMs(e.at) || 0, cur = last.get(e.fixes);
    if (!cur || t >= cur.t) last.set(e.fixes, { t, day: e.now });
  }
  return (entries || []).map((e) => (e && last.has(e.id) && last.get(e.id).day !== e.day ? { ...e, dayWas: e.day, day: last.get(e.id).day } : e));
}

/**
 * Is this credit line money in an admin added by hand, which has its own ledger entry (creditEntryId, crd-…)? Our own corrections,
 * credit that points at a payment and credit changes confirmed by a second admin are not (2.85.3: banktools.takenOffBlock uses it so a
 * separate hand entry is never taken for a put-back).
 */
export function isCreditMoneyIn(e) {
  const amt = cents(e && e.amount), by = String((e && e.by) || ''), why = String((e && e.reason) || ''), ref = String((e && e.ref) || '');
  if (!(amt > 0) || by === 'The app' || !rules.toMs(e.at)) return false;
  return !(/^P-?\d+$/i.test(ref) || /^Paid \d contributions? in advance \(P-/.test(why) || /^Correction/i.test(why) || /, confirmed by /.test(by));
}
// 2.91.8: creditMoneyIn and creditEntry went with adminLedgerCredits (money.js); the crd-… entries they made are kept.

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
  parts.extra = cents(cents(p.amount) - parts.reg - parts.contrib - parts.ahead);
  return parts;
}

/** The ledger entry for a confirmed payment. */
export function paymentEntry(p, society, callAmounts, { by, byEmail, at }) {
  return {
    id: payEntryId(p.no, payRound(p)), dir: 'in', kind: 'payment', amount: cents(p.amount), cents: true, parts: p.applied && p.applied.parts ? p.applied.parts : paymentParts(p, society, callAmounts),
    day: String(p.paidOn || day(at)), ref: p.no, bp: p.bp || '', method: p.method || '', note: '',
    by: by || '', byEmail: byEmail || '', at,
  };
}

/**
 * 2.37.0: the entry for a payment restored after it was undone by mistake as a copy (adminrestore.js): money in again, the entry of
 * its next round (pay-P-…-r2), so the first entry and the undo stay as they are. It is on the day it was restored, as the undo is on
 * the day it was undone: the two belong together, and the money check against a bank statement adds them up with the bank. The
 * payment itself keeps its paid date (the note says it).
 */
export function restoredEntry(p, society, { by, byEmail, at, pair }) {
  return { ...paymentEntry(p, society, {}, { by, byEmail, at }), day: day(at),
    note: `Restored: undone by mistake as a copy of ${pair}${p.paidOn ? ` (paid ${p.paidOn})` : ''}`.slice(0, 160) };
}

/**
 * The ledger entry that takes an undone payment back out (the same money recorded twice). The payment's own entry stays, so the
 * history shows both: this one has the same amount and parts, negative, on the day it was undone.
 */
export function undoEntry(p, orig, { reason, by, byEmail, at }) {
  // 2.30.0: exactly what the payment's own entry put in (a whole rand for an entry made before 2.30.0), so the two add up to 0.
  // 2.84.0: and what its amount changes in this round added (setEntry), so the payment, its changes and the undo add up to 0.
  const sets = orig ? setsOf(p, payRound(p)) : [];
  const amount = cents(Number((orig && orig.amount) ?? p.amount ?? 0) + sets.reduce((t, s) => t + Number(s.change || 0), 0)), parts = (orig && orig.parts) || {};
  const part = (k) => Number(parts[k] || 0) + sets.reduce((t, s) => t + Number((s.parts || {})[k] || 0), 0);
  return {
    id: undoEntryId(p.no, payRound(p)), dir: 'in', kind: 'payment', amount: -amount, ...(orig && !orig.cents ? {} : { cents: true }), parts: Object.fromEntries(['reg', 'contrib', 'ahead', 'extra'].map((k) => [k, sets.length ? -cents(part(k)) : -Number(parts[k] || 0)])),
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
    id: part ? partEntryId(r.no, part.n) : payoutEntryId(r.no), dir: 'out', kind: 'payout', amount: cents(amount), cents: true, day: day(at),
    ref: r.no, bp: r.bp || '', callId: r.callId || '', note: `${what}${r.person || ''}${bankRef ? ' · ' + bankRef : ''}`.slice(0, 160),
    ...(part ? { part: part.n, final: !!part.final, ...(part.release ? { release: true } : {}) } : {}), by: by || '', byEmail: byEmail || '', at,
  };
}

/** The bank fees for an admin who passed a payout (or one part of it) on to the family: money out, next to the payout itself. */
export function payoutFeeEntry(r, { amount, via, by, byEmail, at, part }) {
  return {
    id: part ? partFeeEntryId(r.no, part.n) : payoutFeeEntryId(r.no), dir: 'out', kind: 'payout', amount: cents(amount), cents: true, day: day(at),
    ref: r.no, bp: r.bp || '', callId: r.callId || '', note: `Bank fees for ${via || 'the admin'}, who paid the family${part ? ` (${part.release ? 'the held amount' : part.final ? 'final part' : `part ${part.n}`})` : ''}`.slice(0, 160),
    ...(part ? { part: part.n } : {}), by: by || '', byEmail: byEmail || '', at,
  };
}

/** The ledger entry for other money, once a second admin has confirmed it. */
export function otherEntry(o, { by, byEmail, at }) {
  return {
    id: otherEntryId(o.no), dir: o.dir, kind: 'other', amount: cents(o.amount), cents: true, day: o.day, ref: o.no,
    note: `${o.reason}${o.bankRef ? ' · ' + o.bankRef : ''}`.slice(0, 160), recordedBy: o.recordedBy || '',
    by: by || '', byEmail: byEmail || '', at,
  };
}

/** 2.100.0: the entries of the cash deposit fee kept on a bank line: the line's key, and a number when it changed (cashfees.js). */
export const cashFeeEntryId = (line, n = 1) => `fee-${line}${n > 1 ? `-${n}` : ''}`;
/** The most kept on one deposit: R5, or up to R10 on a line a payment was moved to (linemove.MOVE_CASH_EXTRA; a unit test compares them). */
export const CASH_FEE_MAX = 10;
/** The fee kept on a bank line, or a change to it (amount below zero: taken back), on the line's day. Who and when are added when saved. */
export const cashFeeEntry = ({ line, n, amount, day: d, note }) => ({ id: cashFeeEntryId(line, n), dir: 'in', kind: 'cashFee', amount: cents(amount), cents: true, day: d, ref: '', line, n,
  ...(amount < 0 ? { undo: true } : {}), note: String(note || '').slice(0, 160) });
/** The cash deposit fee entries that are not right: not money in, not on their own bank line, or a line's fee below R0 or over the most. */
function badCashFees(entries) {
  const sum = new Map(), bad = new Set(), mine = entries.filter((e) => e.kind === 'cashFee');
  for (const e of mine) {
    if (e.dir !== 'in' || !e.line || e.id !== cashFeeEntryId(e.line, e.n)) bad.add(e.id);
    sum.set(e.line, cents((sum.get(e.line) || 0) + Number(e.amount || 0)));
  }
  for (const e of mine) if (sum.get(e.line) < 0 || sum.get(e.line) > CASH_FEE_MAX) bad.add(e.id);
  return bad;
}

/** 2.106.0: the id of the entry this one takes back, or '': a payment's or other money's undo by its number, a booking's or fee's by `reverses`. */
export const takesBack = (e) => (e && (e.reverses || (/-undo$/.test(String(e.id || '')) ? String(e.id).slice(0, -5) : ''))) || '';
/** 2.91.1: the entry that takes undone other money back out (otherundo.js). */
export const otherUndoEntryId = (no) => `${otherEntryId(no)}-undo`;
/**
 * 2.91.1: the ledger entry that takes confirmed other money back out, when two admins undo it (adminotherundo.js). As a payment's undo
 * (undoEntry): the first entry stays, and this one has the same direction and amount, negative, so the two add up to R0. It is on the
 * first entry's day, as a correction of other money out is (otherFixEntry): the money never moved, so the totals of that month, the
 * nightly statement check and Bank and fixes see it as it really was. reverses: the entry it takes out (bankgap.js keeps the two
 * together, as for a booking put back). orig: the first entry as it is in the ledger.
 */
export function otherUndoEntry(o, orig, { reason, by, byEmail, at }) {
  return {
    id: otherUndoEntryId(o.no), dir: orig.dir, kind: 'other', amount: -cents(orig.amount), cents: true, day: orig.day || o.day, ref: o.no,
    reverses: otherEntryId(o.no), undo: true, note: `Undone: ${reason}`.slice(0, 160), by: by || '', byEmail: byEmail || '', at,
  };
}

/**
 * 2.58.0, Bank vs app: other money out that is not in the bank, put right by two full admins (adminbankfix.js, fix kind otherCorrect).
 * Recorded twice: taken back out in full ("Reject"). The wrong amount: changed to what the bank line shows ("Correct to R…"). The
 * first entry is never changed (the ledger is append-only); this is a new money-out entry for the difference: change = new amount −
 * amount now, in rand (negative when less went out). It points at the entry it corrects (fixes) and is on the same day, so the totals,
 * the night check and Bank vs app all see the money out as it really was. line: the bank line it now matches ("Correct" only).
 */
export function otherFixEntry(o, { n, change, now, was, how, line = '', reason, by, byEmail, at }) {
  return {
    id: otherFixEntryId(o.no, n), dir: 'out', kind: 'otherFix', amount: cents(change), cents: true, day: o.day, ref: o.no, fixes: otherEntryId(o.no), n, how,
    now: cents(now), was: cents(was), ...(line ? { line } : {}), note: `${how === 'reject' ? 'Recorded twice' : 'Wrong amount'}: ${o.no} from R${cents(was)} to R${cents(now)}. ${reason || ''}`.trim().slice(0, 160),
    by: by || '', byEmail: byEmail || '', at,
  };
}
/**
 * 2.58.0: what each other money entry is after its corrections (otherFixEntry), from the ledger's otherFix entries: Map(no => { now,
 * line, n }). now: the amount it stands for after the last correction, in rand (each entry says it); line: the bank line the last
 * correction matched it to ('' if none); n: how many corrections. ledgerCheck checks every entry's now against the money itself.
 */
export function otherFixes(entries) {
  const out = new Map();
  const list = (entries || []).filter((e) => e && e.kind === 'otherFix' && e.ref).sort((x, y) => Number(x.n || 0) - Number(y.n || 0));
  for (const e of list) { const cur = out.get(e.ref) || { line: '' }; out.set(e.ref, { now: cents(e.now), line: e.line || cur.line, n: Number(e.n || 0) }); }
  return out;
}
/** 2.58.0 (ledgerCheck): the otherFix entries that do not add up: below R0, or a now that is not the first amount plus the changes. */
function badOtherFixes(entries, byId) {
  const bad = new Set(), run = new Map();
  const list = (entries || []).filter((e) => e && e.kind === 'otherFix').sort((x, y) => Number(x.n || 0) - Number(y.n || 0));
  for (const e of list) {
    const t = byId.get(e.fixes);
    if (!t || t.kind !== 'other' || t.dir !== 'out' || e.dir !== 'out' || t.ref !== e.ref) { bad.add(e.id); continue; }
    const now = cents((run.has(e.ref) ? run.get(e.ref) : Number(t.amount || 0)) + Number(e.amount || 0));
    run.set(e.ref, now);
    if (now < 0 || !sameAmount(now, e.now)) bad.add(e.id);
  }
  return bad;
}

/**
 * Totals of a list of entries. balance = money in − money out. Payment parts are added up so admins see
 * how much came in for joining fees, contributions and money paid ahead.
 */
export function ledgerTotals(entries) {
  // 2.31.0: a correction entry (R0, paidDateCorrection) is not money: it is not counted.
  const money = entries.filter((e) => e && e.kind !== 'correction');
  const t = { in: 0, out: 0, balance: 0, reg: 0, contrib: 0, ahead: 0, extra: 0, payouts: 0, cashFees: 0, otherIn: 0, otherOut: 0, count: money.length };
  for (const e of money) {
    const a = Number(e.amount || 0);
    if (e.dir === 'in') t.in += a; else t.out += a;
    if (e.kind === 'payment' || e.kind === 'credit') for (const k of ['reg', 'contrib', 'ahead', 'extra']) t[k] += Number((e.parts || {})[k] || 0);
    else if (e.kind === 'payout') t.payouts += a;
    else if (e.kind === 'cashFee') t.cashFees += a; // 2.100.0: kept by the society, never members' money or money paid ahead
    else if (e.dir === 'in') t.otherIn += a; else t.otherOut += a;
  }
  // 2.30.0: amounts in cents add up to tiny fractions in floating point (0.1 + 0.2); the totals are kept to the cent.
  for (const k of Object.keys(t)) if (k !== 'count') t[k] = cents(t[k]);
  t.balance = cents(t.in - t.out);
  return t;
}

/** Two amounts the same to the cent (a whole rand for parts saved before 2.30.0 is compared the same way). */
const sameAmount = (a, b) => Math.abs(cents(a) - cents(b)) < 0.005;
/**
 * 2.30.0: an entry has the amount it should. Entries made since 2.30.0 (cents: true) must match to the cent. Entries made before
 * were saved in whole rands, so one for R75.50 says R76: it still matches (it stays as it is: entries are never changed).
 */
function entryMatches(e, amt) {
  if (sameAmount(e.amount, amt)) return true;
  return !e.cents && Number(e.amount) === Math.sign(amt) * Math.round(Math.abs(amt)); // an undo entry took out -R76 for R75.50
}

/**
 * Does the ledger agree with the records it comes from? Every confirmed payment and every paid request has exactly
 * one entry with the same amount (an undone payment: its entry and the one taking it back out; a re-opened one: those of each
 * earlier round too), and no entry points at a payment or request that is not confirmed or paid. payments: all of them, any status.
 * 2.20.0: a request paid in parts (approved while parts are paid, paid after the final part) has one entry for every part
 * (out-C-…-p1, -p2 …, with its fee entry when paid through an admin) and no out-C-… entry; its parts must add up to what the
 * request says was paid (paidSoFar, and paidAmount once paid). A difference is listed under wrong as "C-… parts".
 * 2.31.0, with others (the other money records) and members: every confirmed other money record has its entry (same amount and
 * direction) and no other-money entry is without one (2.91.1: an undone one has its entry and the one taking it back out); every refund paid to a member has its entry ("refund BP-…" when missing);
 * a correction entry points at an entry that exists and is R0. Without them, other money and refunds are not checked (as before).
 * 2.41.0, with bookings (outBookings, moneyout.js): every booking done has its entry (money out, the same amount) and no entry made by
 * a booking (it has booking) is without one. Without them, those entries are not checked.
 * 2.100.0: a cash deposit fee is money in on its bank line, never below R0 or over R10 in all (badCashFees).
 */
export function ledgerCheck(entries, payments, requests, { others = null, members = null, bookings = null } = {}) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const missing = [], wrong = [], extra = [];
  const want = new Map();
  // 2.84.0: a payment whose amount was changed in a round (setEntry) has an entry for each change; its own entry is what it was before
  // the first change (its amount now less the changes), and an undo takes out its amount now.
  const sets = (p, r) => { for (const s of setsOf(p, r)) want.set(s.entry, cents(s.change)); return setTotal(p, r); };
  for (const p of payments) {
    // Earlier rounds of a payment that was undone and re-opened (2.15.0): each kept its entry and the one taking it back out.
    for (const e of Array.isArray(p.earlier) ? p.earlier : []) {
      const r = payRound(e), a = cents(e.amount);
      want.set(payEntryId(p.no, r), cents(a - sets(p, r))); want.set(undoEntryId(p.no, r), -a);
    }
    const r = payRound(p), a = cents(p.amount);
    if (p.status === 'confirmed' || p.status === 'undone') want.set(payEntryId(p.no, r), cents(a - sets(p, r)));
    if (p.status === 'undone') want.set(undoEntryId(p.no, r), -a); // taken back out
  }
  const partsOf = (r) => (Array.isArray(r.parts) ? r.parts.filter((p) => p && Number(p.amount) > 0) : []);
  for (const r of requests) {
    const parts = partsOf(r);
    if (parts.length) {
      for (const p of parts) {
        want.set(partEntryId(r.no, p.n), cents(p.amount));
        if (Number(p.fee) > 0) want.set(partFeeEntryId(r.no, p.n), cents(p.fee));
      }
      const sum = cents(parts.reduce((t, p) => t + cents(p.amount), 0));
      if (!sameAmount(sum, r.paidSoFar) || (r.status === 'paid' && !sameAmount(sum, r.paidAmount))) wrong.push(`${r.no} parts`);
      continue;
    }
    if (r.status === 'paid' && Number(r.paidAmount) > 0) want.set(payoutEntryId(r.no), cents(r.paidAmount));
    if (r.status === 'paid' && Number(r.payoutFee) > 0) want.set(payoutFeeEntryId(r.no), cents(r.payoutFee));
  }
  // 2.31.0: other money a second admin confirmed has its entry, in the same direction (when the list of other money is given).
  // 2.91.1: other money undone by two admins keeps its entry, and has the one taking it back out (otherUndoEntry): the same direction,
  // the amount negative.
  const otherWant = new Map(), undoWant = new Map();
  for (const o of others || []) if (o && ['confirmed', 'undone'].includes(o.status) && o.no) otherWant.set(otherEntryId(o.no), o);
  for (const o of others || []) if (o && o.status === 'undone' && o.no) undoWant.set(otherUndoEntryId(o.no), o);
  for (const [id, amt] of want) {
    const e = byId.get(id);
    if (!e) missing.push(id); else if (!entryMatches(e, amt)) wrong.push(id);
  }
  for (const [id, o] of otherWant) {
    const e = byId.get(id);
    if (!e) missing.push(id); else if (e.dir !== o.dir || !sameAmount(e.amount, o.amount)) wrong.push(id);
  }
  for (const [id, o] of undoWant) {
    const e = byId.get(id);
    if (!e) missing.push(id); else if (e.dir !== o.dir || !sameAmount(e.amount, -cents(o.amount)) || e.reverses !== otherEntryId(o.no)) wrong.push(id);
  }
  // 2.41.0: money out booked from the bank statement has its entry (money out, the same amount).
  const bookWant = new Map();
  for (const b of bookings || []) if (b && b.status === 'done' && b.entry) bookWant.set(b.entry, b);
  for (const [id, b] of bookWant) {
    const e = byId.get(id);
    if (!e) missing.push(id); else if (e.dir !== 'out' || !sameAmount(e.amount, b.amount) || e.booking !== b.id) wrong.push(id);
  }
  // 2.31.0: credit given back to a member who left has its entry (money out, the same amount, the member's BP number).
  const refundIds = new Set();
  for (const m of members || []) {
    const r = m && m.refund;
    if (!r || !r.paidAt) continue;
    const e = entries.find((x) => x.kind === 'refund' && x.bp === m.bp && !refundIds.has(x.id) && sameAmount(x.amount, r.amount) && x.dir === 'out');
    if (e) refundIds.add(e.id); else missing.push(`refund ${m.bp}`);
  }
  const badFix = badOtherFixes(entries, byId), badFee = badCashFees(entries);
  for (const e of entries) {
    // 2.31.0: a correction points at an entry that exists and changes no money (R0).
    if (e.kind === 'correction') { if (!byId.has(e.fixes) || Number(e.amount || 0) !== 0) wrong.push(e.id); continue; }
    if (e.booking) { if (bookings && !bookWant.has(e.id)) extra.push(e.id); continue; } // 2.41.0: a booking's entry
    // 2.58.0: a correction of other money out points at money out that exists, and never takes it below R0 (otherFixEntry).
    if (e.kind === 'otherFix') { if (badFix.has(e.id)) wrong.push(e.id); continue; }
    if (e.kind === 'other') { if (others && !otherWant.has(e.id) && !undoWant.has(e.id)) extra.push(e.id); continue; }
    if (e.kind === 'cashFee') { if (badFee.has(e.id)) wrong.push(e.id); continue; } // 2.100.0: from the bank lines, not a record of its own
    if (e.kind === 'refund') { if (members && e.dir !== 'out') wrong.push(e.id); continue; }
    if (e.kind !== 'credit' && !want.has(e.id)) extra.push(e.id);
  }
  return { ok: !missing.length && !wrong.length && !extra.length, missing, wrong, extra };
}

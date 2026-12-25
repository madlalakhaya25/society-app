// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.85.0, "Bank-line tools" (the owner's decisions of 24 and 25 Dec 2026: Claude proposes, two different human admins approve). The money
// check of 24 Dec found three kinds of record that are wrong in the app but move no money, and that admins fixed one by one by hand:
//   removeCopy    a payment waiting for its first check that is a copy of money already counted: the same bank line already backs a
//                 confirmed payment of the same member (the statement recorded twice), or it is the money an admin added by hand as
//                 credit on the line's day (8 of the 17 waiting on 24 Dec). Confirming withdraws it quietly, as "Withdraw my recording"
//                 (2.82.0, withdraw.js) does: the member never sees it, nothing counts it, and its bank line is free again.
//   tieHandMoney  money paid ahead an admin added by hand ("Added by an admin", before 2 Dec) and the free bank line it came from:
//                 confirming ties the line to that hand entry, so Bank vs app stops showing both "added by hand, not in the bank" and
//                 "in the bank, not recorded", and the line can never be recorded again. (The kind's name says "money", not "credit":
//                 credit is one of the words Claude may never propose, proposals.js NEVER_WORDS, and that list is never opened.)
//   setMethod     a confirmed payment marked "Cash to an admin" whose money is on a bank line tied to it alone: its method is set to
//                 what the line shows (EFT for "Payment Received", Cash deposit for a cash or ATM deposit).
// None of them moves money. All three change records, so each needs two different admins (registerKind refuses one admin for them):
// the method is not a note: it decides the R5 cash deposit fee on a later top-up (topup.isCashDeposit), whether a payment counts as
// banked before a family is paid (banked.isCash), how a cash deposit is matched to its line (depositmatch.js) and cash batches.
// These are the pure rules (tested with made-up data); adminbanktools.js reads the records, registers the kinds and makes the changes.
import * as rules from './rules.js';
import { byHand } from './payhistory.js';
import { useBackOf } from './advance.js';
import { whoOf } from './tiematch.js';
import { amountNow, isCashDeposit, CASH_FEE } from './topup.js';
import { cleanReason, paySnapshot, snapshotDiff, oweMoreBlock } from './proposals.js';
import { rand } from './fmt.js';
import { handTied, HAND_TIED } from './banklines.js';

export { handTied, HAND_TIED };

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const CENT = 0.004;
const DAY = 864e5;
const PAY_NO = /^P-\d{4,6}$/;
const LINE_KEY = /^L[0-9a-f]{16}$/;
/** The ledger entry of money added by hand (ledger.creditEntryId): "crd-BP-0042-1701590400000". */
export const ENTRY = /^crd-(BP-\d{3,6})-(\d{10,14})$/;
const day = (ms) => (ms ? rules.saDay(ms) : '');
const apart = (a, b) => (a && b ? Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / DAY) : Infinity);
const short = (k) => String(k || '').slice(0, 7);

/** Money added by hand and its bank line: at most this many days apart (the owner's rule for ties, tiematch.js LIKELY_DAYS). */
export const TIE_DAYS = 7;
/** Another bank line of the same money this many days or less from a copy's line could be the copy's own money (bank-statement-check 6d). */
export const NEAR_DAYS = 3;
/** The method a cash payment had: the only one setMethod changes. */
export const CASH_ADMIN = 'Cash to an admin';
/** What setMethod may set: an EFT, or a cash deposit at a branch or an ATM. */
export const METHODS = Object.freeze(['EFT', 'Cash deposit']);
const EFT_LINE = /\bpayment received\b/i;
const CASH_LINE = /\b(?:cash|atm)\b/i;

/** What a bank line's words show about how the money came: 'EFT', 'Cash deposit', or '' (not clear, or both). */
export function lineSays(desc) {
  const d = String(desc || ''), eft = EFT_LINE.test(d), cash = CASH_LINE.test(d);
  return eft && !cash ? 'EFT' : cash && !eft ? 'Cash deposit' : '';
}
/** The ledger id of a credit line (ledger.creditEntryId), kept here so the rules need no ledger. */
export const entryOf = (bp, e) => `crd-${bp}-${rules.toMs(e && e.at) || 0}`;

/* ---------------- what Claude sends, cleaned ---------------- */

/** removeCopy: { payNo, lineKey, copyOf: 'P-…' (a confirmed payment on the same line) or 'crd-…' (money added by hand), reason }. */
export function cleanRemoveCopy(x) {
  const r = x || {}, payNo = String(r.payNo || ''), lineKey = String(r.lineKey || ''), copyOf = String(r.copyOf || '');
  if (!PAY_NO.test(payNo)) return { error: 'payNo must be a payment number like P-0101.' };
  if (!LINE_KEY.test(lineKey)) return { error: `${payNo}: lineKey must be the key of the bank line it was recorded from (L and 16 letters or digits).` };
  if (!(PAY_NO.test(copyOf) || ENTRY.test(copyOf)) || copyOf === payNo) return { error: `${payNo}: copyOf must be the confirmed payment it copies (P-0101) or the money added by hand (crd-BP-0042-…).` };
  const why = cleanReason(r.reason);
  if (why.error) return { error: `${payNo}: ${why.error}` };
  return { payNo, lineKey, copyOf, reason: why.reason };
}
/** tieHandMoney: { bp, entry: 'crd-BP-…-…', lineKey, reason }. */
export function cleanTieHand(x) {
  const r = x || {}, entry = String(r.entry || ''), lineKey = String(r.lineKey || ''), m = ENTRY.exec(entry);
  const bp = String(r.bp || '').toUpperCase();
  if (!m) return { error: 'entry must be the money added by hand, as the list gives it (crd-BP-0042-…).' };
  if (bp !== m[1]) return { error: `${entry} is not ${bp || 'that member'}'s.` };
  if (!LINE_KEY.test(lineKey)) return { error: `${entry}: lineKey must be the key of the free bank line (L and 16 letters or digits).` };
  const why = cleanReason(r.reason);
  if (why.error) return { error: `${bp}: ${why.error}` };
  return { bp, entry, lineKey, reason: why.reason };
}
/** setMethod: { payNo, lineKey, method: 'EFT' | 'Cash deposit', reason }. */
export function cleanSetMethod(x) {
  const r = x || {}, payNo = String(r.payNo || ''), lineKey = String(r.lineKey || ''), method = String(r.method || '');
  if (!PAY_NO.test(payNo)) return { error: 'payNo must be a payment number like P-0101.' };
  if (!LINE_KEY.test(lineKey)) return { error: `${payNo}: lineKey must be the key of the bank line tied to it.` };
  if (!METHODS.includes(method)) return { error: `${payNo}: method must be "EFT" or "Cash deposit".` };
  const why = cleanReason(r.reason);
  if (why.error) return { error: `${payNo}: ${why.error}` };
  return { payNo, lineKey, method, reason: why.reason };
}

/* ---------------- shared ---------------- */

const hand = (why) => ({ state: 'hand', why }), stale = (why) => ({ state: 'stale', why });
/** Was this payment ever decided (confirmed, rejected, undone, re-opened, restored)? As claim.js withdrawBlock. */
const everDecided = (p) => !!(p.reopened || p.decidedAt || p.undoneAt || p.restored || Number(p.round) > 1 || (Array.isArray(p.earlier) && p.earlier.length));

/**
 * Would taking this waiting payment away put the member on hold for days already past, or make them owe more? (pure). A payment that
 * reached the app in time keeps a member off hold while it waits (rules.paidInTime); without it, the hold check would start the hold at
 * their own due time, in the past. waiting: the member's payments waiting for a check (with p). Returns why, or ''.
 */
export function goneBlock(member, p, { waiting = [], openCalls = [], society = {}, requests = [], now = Date.now() } = {}) {
  if (!member) return 'the member was not found';
  const withP = waiting.some((x) => x && x.no === p.no) ? waiting : [...waiting, p];
  const without = withP.filter((x) => x && x.no !== p.no);
  if (member.status === 'active' && !member.onHold) {
    const due = (w) => !!rules.holdsDue([member], openCalls, now, society, w)[member.bp] || !!rules.extraArrearsDue([member], now, { waiting: w, openCalls, society })[member.bp];
    if (due(without) && !due(withP)) return `taking ${p.no} away could put ${member.bp} on hold for days already past`;
  }
  const owed = (w) => c2(rules.owedItems(society, member, openCalls, w).reduce((t, o) => t + Number(o.amount || 0), 0));
  if (owed(without) > owed(withP) + CENT) {
    const why = oweMoreBlock(member, requests, now);
    if (why) return why.replace(/\.?\s*(Fix it by hand later\.)?$/, '');
  }
  return '';
}

/* ---------------- removeCopy ---------------- */

/**
 * removeCopy, checked (pure). facts: { p: the waiting payment, member, ties, loose (topup.bankTies of p), line: the saved bank line,
 * owners: { [no]: { bp, status, amount, topUpOf } } for every payment on that line, credits: the member's credit lines (with entry ids),
 * handTies: { [entry]: { key } }, proved: Set of entry ids another bank line already holds (bankexplain.lineRest), nearLines: [{ key, d, in,
 * free }] (other money-in lines; free: nothing recorded, tied or noted on it), batch: the cash batch it is in ('' when none), waiting,
 * openCalls, society, requests, now, boss }.
 * Returns { state: 'ok', diff: 0, amount, line } or { state: 'stale' | 'hand', why }.
 */
export function copyPlan(prop, f = {}) {
  const t = (prop && prop.target) || {}, ch = (prop && prop.change) || {};
  const { p, member, ties = [], loose = [], line, owners = {}, credits = [], handTies = {}, proved = new Set(), nearLines = [], batch = '', boss = '', now = Date.now() } = f;
  if (!p) return stale(`${t.payNo} was not found`);
  if (prop.before) { const moved = snapshotDiff(prop.before, p); if (moved) return stale(`${p.no} changed since Claude proposed this: ${moved}`); }
  if (p.status !== 'to-check') return stale(`${p.no} is ${String(p.status || 'not waiting').replace(/-/g, ' ')} now`);
  if (everDecided(p)) return hand(`${p.no} was decided before and sent back to check`);
  if (p.applied) return hand(`money from ${p.no} was already counted`);
  if (p.early || p.earlyDone) return hand(`${p.no} has early help marked for Help to finish`);
  if (p.topUpOf) return hand(`${p.no} is a top-up of ${p.topUpOf}: it is rejected in To do`);
  if (boss && String(p.bp).toUpperCase() === String(boss).toUpperCase()) return hand(`${p.no} is the membership of the admin Claude works for`);
  if (batch) return hand(`${p.no} is in cash batch ${batch}`);
  // Never for cash or a slip alone: the copy must be proven by its one bank line (the owner: "unless the copy is proven by a bank line").
  if (loose.length) return hand(`${p.no} has a bank record that is not a line of a saved bank statement`);
  if (ties.length !== 1) return hand(ties.length ? `${p.no} has ${ties.length} bank lines, not one` : `${p.no} has no bank line: a copy is removed only when a bank line proves it`);
  const T = ties[0];
  if (T.key !== ch.lineKey) return hand(`${p.no} is tied to a different bank line`);
  if (!line) return hand(`bank line ${short(ch.lineKey)} is not saved`);
  if (handTied(line)) return hand(`bank line ${short(ch.lineKey)} is tied to money added by hand`);
  const L = c2(line.in), cash = isCashDeposit(p, line.desc), fee = cash ? CASH_FEE : 0;
  if (!(L > 0) || c2(line.out) > 0) return hand(`bank line ${short(ch.lineKey)} is not money in`);
  if (Math.abs(c2(p.amount) - L) > fee + CENT) return hand(`${p.no} is ${rand(p.amount)}, the bank line ${rand(L)}: not a whole copy of it`);
  const others = T.nos.filter((n) => n !== p.no);
  let what;
  if (PAY_NO.test(String(ch.copyOf || ''))) {
    // A copy of a confirmed payment of the same member on the same line; anything else on the line stops it.
    if (!others.includes(ch.copyOf)) return hand(`bank line ${short(ch.lineKey)} is not tied to ${ch.copyOf}`);
    for (const n of others) {
      const o = owners[n];
      if (!o) return hand(`${n} on that bank line was not found`);
      if (o.bp !== p.bp) return hand(`bank line ${short(ch.lineKey)} is tied to another member's payment too (${n})`);
      if (o.status !== 'confirmed') return hand(`${n} on that bank line is ${String(o.status || '').replace(/-/g, ' ')}: anything else on it is decided first`);
    }
    const orig = owners[ch.copyOf];
    if (orig.topUpOf) return hand(`${ch.copyOf} is a top-up`);
    const counted = c2(others.reduce((s, n) => s + Number(owners[n].amount || 0), 0));
    if (counted + fee < L - CENT) return hand(`the confirmed payments on bank line ${short(ch.lineKey)} count ${rand(counted)} of its ${rand(L)}: not all of it is counted yet`);
    what = `a copy of ${ch.copyOf}`;
  } else {
    // A copy of money an admin added by hand on the line's day, for the same money; the line holds nothing else.
    if (others.length) return hand(`bank line ${short(ch.lineKey)} is tied to ${others.join(', ')} too`);
    const e = (credits || []).find((c) => c && c.entry === ch.copyOf);
    if (!e) return stale(`the money added by hand (${ch.copyOf}) was not found`);
    if (!byHand(e) || useBackOf(String(e.reason || ''))) return hand('that credit line was not added by hand for money paid in');
    if (Math.abs(c2(e.amount) - c2(p.amount)) > CENT) return hand(`${rand(e.amount)} was added by hand, ${p.no} is ${rand(p.amount)}: not the same money`);
    const d = day(rules.whenMs(e.at));
    if (d !== line.d) return hand(`the money was added by hand on ${d}, the bank line is ${line.d}: not the same day`);
    if (handTies[ch.copyOf]) return hand(`that money added by hand is tied to bank line ${short(handTies[ch.copyOf].key)}`);
    if (proved.has(ch.copyOf)) return hand('another bank line already holds that money added by hand');
    what = `a copy of money added by hand on ${d}`;
  }
  // Two lines of the same money near each other may be two real payments (bank-statement-check section 3): a person decides.
  const twin = (nearLines || []).find((x) => x && x.key !== T.key && x.free && apart(x.d, line.d) <= NEAR_DAYS && Math.abs(c2(x.in) - L) <= fee + CENT);
  if (twin) return hand(`another bank line of ${rand(twin.in)} on ${twin.d} could be ${p.no}'s own money`);
  const gone = goneBlock(member, p, { waiting: f.waiting || [], openCalls: f.openCalls || [], society: f.society || {}, requests: f.requests || [], now });
  if (gone) return hand(gone);
  return { state: 'ok', diff: 0, amount: c2(p.amount), line: L, what };
}

/** Putting a removed copy back (pure): it must still be withdrawn by this proposal. */
export function copyBackPlan(orig, { p } = {}) {
  if (!p) return stale('the payment was not found');
  if (p.status !== 'withdrawn' || !p.withdrawn || p.withdrawn.prop !== orig.no) return stale(`${p.no} is not the copy ${orig.no} removed any more`);
  return { state: 'ok', diff: 0, amount: c2(p.amount) };
}

/* ---------------- tieHandMoney ---------------- */

/**
 * tieHandMoney, checked (pure). facts: { member, credit: the credit line (with entry), ledgerEntry: its ledger entry, line: the saved bank
 * line, lineTie: its statementLines record or null, lineDeps: deposits recorded from it, handTies, proved, people (the roster, for the name
 * rule), loosePays: the member's payments waiting or confirmed that have no bank line, boss }.
 * Returns { state: 'ok', diff: 0, amount, day } or { state: 'stale' | 'hand', why }.
 */
export function handTiePlan(prop, f = {}) {
  const t = (prop && prop.target) || {}, ch = (prop && prop.change) || {};
  const { member, credit, ledgerEntry, line, lineTie = null, lineDeps = [], handTies = {}, proved = new Set(), people = [], loosePays = [], boss = '' } = f;
  if (!member) return stale(`${t.bp} was not found`);
  if (boss && String(t.bp).toUpperCase() === String(boss).toUpperCase()) return hand(`${t.bp} is the membership of the admin Claude works for`);
  if (!credit) return stale(`the money added by hand (${ch.entry}) was not found`);
  if (!byHand(credit) || useBackOf(String(credit.reason || ''))) return hand('that credit line was not added by hand for money paid in');
  if (!ledgerEntry || c2(ledgerEntry.amount) !== c2(credit.amount)) return hand(`the ledger entry ${ch.entry} is missing or not ${rand(credit.amount)}`);
  if (line && handTied(line)) return line.handTie.entry === ch.entry ? stale(`bank line ${short(ch.lineKey)} is already tied to it`) : hand(`bank line ${short(ch.lineKey)} is tied to other money added by hand`);
  if (handTies[ch.entry]) return hand(`that money added by hand is tied to bank line ${short(handTies[ch.entry].key)}`);
  if (proved.has(ch.entry)) return hand('another bank line already holds that money added by hand');
  if (!line) return hand(`bank line ${short(ch.lineKey)} is not saved`);
  if (!(c2(line.in) > 0) || c2(line.out) > 0) return hand(`bank line ${short(ch.lineKey)} is not money in`);
  if (line.park) return hand(`bank line ${short(ch.lineKey)} is parked in Bank vs app`);
  if (lineTie) return hand(`bank line ${short(ch.lineKey)} is already ${(lineTie.payNos || []).length ? `tied to ${lineTie.payNos.join(', ')}` : 'dealt with (a note)'}`);
  if ((lineDeps || []).some((d) => d && ['assigned', 'set aside', 'open'].includes(d.status))) return hand(`bank line ${short(ch.lineKey)} was recorded as a deposit`);
  if (c2(line.in) !== c2(credit.amount)) return hand(`bank line ${short(ch.lineKey)} is ${rand(line.in)}, the money added by hand ${rand(credit.amount)}: not the same amount`);
  const d = day(rules.whenMs(credit.at));
  if (apart(d, line.d) > TIE_DAYS) return hand(`the money was added by hand on ${d}, the bank line is ${line.d}: more than ${TIE_DAYS} days apart`);
  // The owner's rule: the line names this member alone (their BP number and no other, or a name that fits only them).
  const who = whoOf(line.desc || '', { people });
  const ok = (who.bps.length === 1 && who.bps[0] === t.bp) || (!who.bps.length && who.names.length === 1 && who.names[0] === t.bp);
  if (!ok) return hand(`bank line ${short(ch.lineKey)} does not point at ${t.bp} alone (their BP number and no other, or a name that fits only them)`);
  // A payment of the same money with no bank line may be this line's money instead: a person decides.
  const rival = (loosePays || []).find((x) => x && Math.abs(c2(x.amount) - c2(line.in)) <= CASH_FEE + CENT && apart(x.paidOn, line.d) <= TIE_DAYS);
  if (rival) return hand(`${rival.no} (${rand(rival.amount)}, ${rival.paidOn}) has no bank line and may be this line's money`);
  return { state: 'ok', diff: 0, amount: c2(credit.amount), day: d };
}

/** Taking a tie off again (pure): the line must still be tied by this proposal. */
export function handBackPlan(orig, { line } = {}) {
  if (!line) return stale('the bank line is not saved any more');
  if (!handTied(line) || line.handTie.prop !== orig.no) return stale(`bank line ${short(line.key)} is not tied by ${orig.no} any more`);
  return { state: 'ok', diff: 0, amount: c2(line.handTie.amount) };
}

/* ---------------- setMethod ---------------- */

/**
 * setMethod, checked (pure). facts: { p, payments: the member's payments (for top-ups), ties, loose, line, owners, batch, boss }.
 * Returns { state: 'ok', diff: 0, amount, was } or { state: 'stale' | 'hand', why }.
 */
export function methodPlan(prop, f = {}) {
  const t = (prop && prop.target) || {}, ch = (prop && prop.change) || {};
  const { p, payments = [], ties = [], loose = [], line, owners = {}, batch = '', boss = '' } = f;
  if (!p) return stale(`${t.payNo} was not found`);
  if (prop.before) { const moved = snapshotDiff(prop.before, p); if (moved) return stale(`${p.no} changed since Claude proposed this: ${moved}`); }
  if (p.status !== 'confirmed') return stale(`${p.no} is ${String(p.status || '').replace(/-/g, ' ')} now`);
  if (p.method !== CASH_ADMIN) return stale(`${p.no} is "${p.method || 'no method'}" now, not "${CASH_ADMIN}"`);
  if (!METHODS.includes(ch.method)) return hand('the method must be EFT or Cash deposit');
  if (p.topUpOf) return hand(`${p.no} is a top-up of ${p.topUpOf}`);
  if (boss && String(p.bp).toUpperCase() === String(boss).toUpperCase()) return hand(`${p.no} is the membership of the admin Claude works for`);
  if (batch) return hand(`${p.no} is in cash batch ${batch}: an admin paid it in with other cash`);
  if (loose.length) return hand(`${p.no} has a bank record that is not a line of a saved bank statement`);
  if (ties.length !== 1) return hand(ties.length ? `${p.no} has ${ties.length} bank lines, not one` : `${p.no} has no bank line tied to it`);
  const T = ties[0];
  if (T.key !== ch.lineKey) return hand(`${p.no} is tied to a different bank line`);
  const others = T.nos.filter((n) => n !== p.no && !(owners[n] && owners[n].topUpOf === p.no));
  if (others.length) return hand(`bank line ${short(ch.lineKey)} is tied to ${others.join(', ')} too`);
  if (!line) return hand(`bank line ${short(ch.lineKey)} is not saved`);
  const says = lineSays(line.desc);
  if (!says) return hand(`bank line ${short(ch.lineKey)} does not say how the money came`);
  if (says !== ch.method) return hand(`bank line ${short(ch.lineKey)} shows ${says === 'EFT' ? 'a payment received (EFT)' : 'a cash deposit'}, not ${ch.method}`);
  // The line is this payment's money: the same amount (a cash deposit may hold the R5 cash deposit fee more).
  const now = amountNow(p, payments), extra = c2(c2(line.in) - now);
  if (says === 'EFT' ? Math.abs(extra) > CENT : extra < -CENT || extra > CASH_FEE + CENT) return hand(`bank line ${short(ch.lineKey)} is ${rand(line.in)}, ${p.no} counts ${rand(now)}: fix the amount first`);
  return { state: 'ok', diff: 0, amount: c2(p.amount), was: p.method };
}

/** Setting the method back (pure): it must still be what this proposal set. */
export function methodBackPlan(orig, { p } = {}) {
  if (!p) return stale('the payment was not found');
  const mc = p.methodChecked || {};
  if (p.method !== (orig.change || {}).method || mc.prop !== orig.no) return stale(`${p.no}'s method was changed again after ${orig.no}`);
  return { state: 'ok', diff: 0, amount: c2(p.amount), was: mc.was || CASH_ADMIN };
}

/* ---------------- the candidates Claude reads (numbers only) ---------------- */

/**
 * Waiting payments that look like copies (pure), for Claude to check before it proposes: their one bank line also backs confirmed
 * payments of the same member, or holds nothing else while money of the same amount was added by hand on the line's day.
 * waiting: payments waiting for a check; tiesOf(no) -> { ties, loose }; owners; creditsOf(bp) -> credit lines with entry; lineOf(key).
 * Returns [{ kind: 'removeCopy', payNo, bp, lineKey, copyOf, amount, d }].
 */
export function copyHints({ waiting = [], tiesOf = () => ({ ties: [], loose: [] }), owners = {}, creditsOf = () => [], lineOf = () => null } = {}) {
  const out = [];
  for (const p of waiting) {
    if (!p || p.status !== 'to-check' || p.applied || p.topUpOf || everDecided(p)) continue;
    const { ties, loose } = tiesOf(p.no);
    if (loose.length || ties.length !== 1) continue;
    const T = ties[0], line = lineOf(T.key), others = T.nos.filter((n) => n !== p.no);
    if (!line || handTied(line)) continue;
    const fee = isCashDeposit(p, line.desc) ? CASH_FEE : 0;
    if (Math.abs(c2(p.amount) - c2(line.in)) > fee + CENT) continue;
    let copyOf = '';
    if (others.length) {
      if (others.every((n) => owners[n] && owners[n].bp === p.bp && owners[n].status === 'confirmed')) copyOf = others.find((n) => !owners[n].topUpOf) || '';
    } else {
      const e = creditsOf(p.bp).find((c) => c && byHand(c) && !useBackOf(String(c.reason || '')) && Math.abs(c2(c.amount) - c2(p.amount)) <= CENT && day(rules.whenMs(c.at)) === line.d);
      copyOf = e ? e.entry : '';
    }
    if (copyOf) out.push({ kind: 'removeCopy', payNo: p.no, bp: p.bp, lineKey: T.key, copyOf, amount: c2(p.amount), d: line.d });
  }
  return out;
}

/**
 * Money added by hand with one free bank line that fits it (pure): the same amount, at most 7 days apart, the line naming that member
 * alone. entries: the ledger's hand entries ({ id, bp, amount, day }); lines: the free money-in lines; people: the roster.
 * Returns [{ kind: 'tieHandMoney', bp, entry, lineKey, amount, day, d }] and, apart, entries with more than one line ('several').
 */
export function handHints({ entries = [], lines = [], handTies = {}, people = [] } = {}) {
  const out = [], several = [];
  const whoBy = new Map();
  const names = (l) => { if (!whoBy.has(l.key)) whoBy.set(l.key, whoOf(l.desc || '', { people })); return whoBy.get(l.key); };
  for (const e of entries) {
    if (!e || !ENTRY.test(String(e.id || '')) || handTies[e.id] || !(c2(e.amount) > 0)) continue;
    const fit = lines.filter((l) => l && !handTied(l) && !l.park && c2(l.in) === c2(e.amount) && apart(l.d, e.day) <= TIE_DAYS && (() => {
      const w = names(l);
      return (w.bps.length === 1 && w.bps[0] === e.bp) || (!w.bps.length && w.names.length === 1 && w.names[0] === e.bp);
    })());
    if (fit.length === 1) out.push({ kind: 'tieHandMoney', bp: e.bp, entry: e.id, lineKey: fit[0].key, amount: c2(e.amount), day: e.day, d: fit[0].d });
    else if (fit.length > 1) several.push({ bp: e.bp, entry: e.id, amount: c2(e.amount), day: e.day, lines: fit.map((l) => l.key) });
  }
  return { hints: out, several };
}

/**
 * Confirmed "Cash to an admin" payments whose one bank line, tied to them alone, shows how the money came (pure).
 * Returns [{ kind: 'setMethod', payNo, bp, lineKey, method, amount, d }].
 */
export function methodHints({ payments = [], tiesOf = () => ({ ties: [], loose: [] }), lineOf = () => null, inBatch = new Set() } = {}) {
  const out = [];
  for (const p of payments) {
    if (!p || p.status !== 'confirmed' || p.method !== CASH_ADMIN || p.topUpOf || inBatch.has(p.no)) continue;
    const { ties, loose } = tiesOf(p.no);
    if (loose.length || ties.length !== 1 || ties[0].nos.some((n) => n !== p.no)) continue;
    const line = lineOf(ties[0].key), says = line ? lineSays(line.desc) : '';
    if (!says) continue;
    const extra = c2(c2(line.in) - c2(p.amount));
    if (says === 'EFT' ? Math.abs(extra) > CENT : extra < -CENT || extra > CASH_FEE + CENT) continue;
    out.push({ kind: 'setMethod', payNo: p.no, bp: p.bp, lineKey: ties[0].key, method: says, amount: c2(p.amount), d: line.d });
  }
  return out;
}

/** What a proposal of these kinds keeps of the payment when it is made (proposals.paySnapshot), re-exported for the server module. */
export { paySnapshot };

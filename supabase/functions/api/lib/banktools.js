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
import { cleanReason, paySnapshot, snapshotDiff, oweMoreBlock, PUT_BACK_DAYS } from './proposals.js';
import { rand } from './fmt.js';
import { handTied, HAND_TIED } from './banklines.js';
import { isCreditMoneyIn } from './ledger.js';
import { HAND_ID } from './pairwords.js';

export { handTied, HAND_TIED };

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const CENT = 0.004;
const DAY = 864e5;
const PAY_NO = /^P-\d{4,6}$/;
const LINE_KEY = /^L[0-9a-f]{16}$/;
/** The ledger entry of money added by hand (ledger.creditEntryId): "crd-BP-0042-1701590400000". */
export const ENTRY = HAND_ID;
const day = (ms) => (ms ? rules.saDay(ms) : '');
const apart = (a, b) => (a && b ? Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / DAY) : Infinity);
const short = (k) => String(k || '').slice(0, 7);

/** Money added by hand and its bank line: the line at most this many days before the hand entry (the owner's rule for ties, tiematch.js LIKELY_DAYS). */
export const TIE_DAYS = 7;
/**
 * 2.85.3 (found on live data, 25 Dec 2026: a hand entry of 24 Nov was offered a line of 28 Nov): money is added by hand once an admin
 * has seen it, so its bank line comes first. The line may be at most this many days after the hand entry (a line dated the next day
 * may still be the money the admin saw: the bank's date and the South African day can differ), never more.
 */
export const LINE_AFTER_DAYS = 1;
/** Can a bank line of day lineDay be the money of a hand entry of day entryDay? From TIE_DAYS before to LINE_AFTER_DAYS after. */
export function tieWindow(entryDay, lineDay) {
  const a = Date.parse(entryDay), b = Date.parse(lineDay);
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  const gap = Math.round((b - a) / DAY);
  return gap >= -TIE_DAYS && gap <= LINE_AFTER_DAYS;
}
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
/** Was this payment ever decided (confirmed, rejected, undone, re-opened, restored)? As claim.js withdrawBlock. 2.88.0: or turned down by Claude's proposal and put back (declined). */
export const everDecided = (p) => !!(p.reopened || p.decidedAt || p.undoneAt || p.restored || p.declined || Number(p.round) > 1 || (Array.isArray(p.earlier) && p.earlier.length));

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

/**
 * A take-off an admin put back (the same amount) within this many days, or with a record that names it, nets out (2.85.3). Within the
 * days, only a confirmed credit change or a line that is not itself money added by hand (ledger.isCreditMoneyIn) puts it back.
 */
export const BACK_DAYS = 7;
/** Lines the rules write for Help to finish and early help: money given to a family, or kept for it, never a correction. */
const GIFT = /^(?:Help to finish |Given back: help to finish |Kept for Help to finish \(|Early help )/;
/** Lines the app writes when a different payment is undone or set to its real amount (adminclosedundo, admindoubles, setAmount). */
const UNDO = /^(?:Undone|Corrected): (P-\d+)\b/;
/** A credit change's number (creditChanges, K-0001). */
const K_NO = /^K-\d{4,6}$/;
/**
 * Is this credit line about something other than money added by hand? It is when the app wrote it, it is "Used for" a contribution,
 * a use given back (advance.js USE_BACK), a Help to finish or early help gift, or it comes from undoing (or correcting) a different
 * payment that it names in its words and its ref. A positive line that names a payment is that payment's money. Admin words alone
 * never make a line "elsewhere": an admin's take-off that names a payment in its reference is still counted.
 */
function elsewhere(c) {
  const why = String(c.reason || ''), u = UNDO.exec(why);
  if (String(c.by || '') === 'The app' || /^Used for /.test(why) || useBackOf(why) || GIFT.test(why)) return true;
  if (u && String(c.ref || '') === u[1]) return true;
  return Number(c.amount) > 0 && (/^P-\d+$/.test(String(c.ref || '')) || /\((?:more than due on |restored )?P-\d+\)/.test(why));
}
/**
 * The member's credit lines and confirmed credit changes after the hand entry, as admin take-offs (amount < 0) and put-backs (> 0), each
 * once: a credit change is also written as a credit line (takeCredit, adminCreditDecide), so a change and its line (the same amount, a
 * day or less apart) are one, and a line that is a credit change always counts, whatever its words say.
 * [{ amount, at, no, ref, reason, change (a confirmed credit change), hand (money added by hand with its own ledger entry) }].
 */
function adminMoves(e, credits, changes, since) {
  const lines = (credits || []).filter((c) => c && c !== e && (!e.entry || c.entry !== e.entry) && Number(c.amount))
    .map((c) => ({ amount: c2(c.amount), at: rules.whenMs(c.at) || 0, no: '', c }));
  const out = [];
  for (const k of changes || []) {
    if (!k || (k.status || 'confirmed') !== 'confirmed' || !Number(k.amount)) continue;
    const at = rules.whenMs(k.decidedAt || k.at) || 0, no = K_NO.test(String(k.no || '')) ? String(k.no) : '';
    const fits = lines.filter((x) => !x.k && x.amount === c2(k.amount) && Math.abs(x.at - at) <= DAY);
    const same = fits.find((x) => String(x.c.reason || '') === String(k.reason || '').slice(0, 120)) || fits[0];
    if (same) Object.assign(same, { k: true, no });
    else out.push({ amount: c2(k.amount), at, no, ref: String(k.ref || ''), reason: String(k.reason || ''), change: true, hand: false });
  }
  for (const x of lines) {
    if (x.k || !elsewhere(x.c)) out.push({ amount: x.amount, at: x.at, no: x.no, ref: String(x.c.ref || ''), reason: String(x.c.reason || ''), change: !!x.k, hand: !x.k && isCreditMoneyIn(x.c) });
  }
  return out.filter((x) => x.at > since).sort((a, b) => a.at - b.at);
}
/** Does a put-back name this take-off (its credit change number in the put-back's ref or words)? */
const namesIt = (b, t) => !!t.no && (b.ref === t.no || new RegExp(`\\b${t.no}\\b`).test(b.reason));
/**
 * Does this later line of the same amount put take-off t back? When it names t; or within BACK_DAYS when it is a confirmed credit
 * change, or a line that is not money added by hand. The review of #333: a separate, real hand entry of the same amount (E2) is new
 * money, never a put-back of an earlier entry's take-off, or E1 would count as whole and a real R150 could be hidden.
 */
const putsBack = (b, t) => b.amount === -t.amount && b.at >= t.at && (namesIt(b, t) || (b.at - t.at <= BACK_DAYS * DAY && (b.change || !b.hand)));

/**
 * The security review of #331, narrowed in 2.85.3 (the owner, 25 Dec 2026): money added by hand that an admin later took off (all or
 * part) is not whole any more, so neither a copy of it nor a bank line tied to it may count it again. The 2.85.0 rule refused on any
 * take-off after the entry, and on live data that stopped real copies for unrelated events: a Help to finish gift, the undo of another
 * payment, a take-off put back the next day. Now only money that could be this entry's stops it:
 *   - lines about something else are left out (elsewhere: the app's lines, "Used for", gifts, the undo of a different payment);
 *   - a take-off put back (a later admin line or credit change of the same amount that names it, or comes within BACK_DAYS and is not
 *     itself money added by hand) nets out;
 *   - any take-off left, by an admin, for a reason not tied to another payment, could be part of this money: a person decides, and the
 *     reason says which take-off (date, amount, credit change) so an admin can judge.
 * credits: the member's credit lines; changes: their credit changes (creditChanges, takeCredit). Both are read again in the save
 * (adminbanktools copyAgain, applyTieHand).
 * Returns the take-offs left, oldest first: [{ amount (below 0), at, no }] (2.108.0: a correction paired with money added by hand,
 * paircorrection.js, says them on its card).
 */
export function takenOff(e, { credits = [], changes = [] } = {}) {
  const since = rules.whenMs(e && e.at) || 0;
  const moves = adminMoves(e, credits, changes, since);
  const offs = moves.filter((x) => x.amount < 0), backs = moves.filter((x) => x.amount > 0), used = new Set();
  return offs.filter((t) => {
    const b = backs.find((x) => !used.has(x) && putsBack(x, t));
    if (b) used.add(b);
    return !b;
  });
}
/** Take-offs in words: "R150 on 2026-11-25 (K-0012), R80 on 2026-11-26"; say: another way to write the day. */
export const offWords = (left, say = day) => left.slice(0, 3).map((t) => `${rand(-t.amount)} on ${say(t.at)}${t.no ? ` (${t.no})` : ''}`).join(', ') + (left.length > 3 ? ` and ${left.length - 3} more` : '');
/** Why money added by hand is not whole any more (takenOff), or ''. */
export function takenOffBlock(e, facts = {}) {
  const left = takenOff(e, facts);
  const net = c2(left.reduce((s, t) => s - t.amount, 0));
  if (!(net > 0)) return '';
  const list = offWords(left);
  return left.length === 1
    ? `an admin took ${list.replace(' on ', ' of money paid ahead off on ')} after it was added by hand, and it was not put back: it could be this money`
    : `admins took ${rand(net)} of money paid ahead off after it was added by hand, and it was not put back (${list}): it could be this money`;
}
/** Does a bank line name this member alone: their BP number and no other, or a name that fits only them (the owner's rule)? */
export function namesOnly(desc, bp, people = []) {
  const w = whoOf(String(desc || ''), { people });
  return (w.bps.length === 1 && w.bps[0] === bp) || (!w.bps.length && w.names.length === 1 && w.names[0] === bp);
}
/** The BP numbers of other members in a bank line's words. */
export const otherBps = (desc, bp) => whoOf(String(desc || '')).bps.filter((b) => b !== bp);
/** A YYYY-MM-DD day, or ''. */
const isDay = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) && !Number.isNaN(Date.parse(x)) ? String(x) : '');
/** The days a payment says its money came: its paid date and the dates read on its slip (Claude's read and the phone's). */
export const payDays = (p) => [...new Set([isDay(p && p.paidOn), isDay(p && p.robotRead && p.robotRead.date), ...(((p && p.proofRead && p.proofRead.dates) || []).map(isDay))].filter(Boolean))];

/* ---------------- removeCopy ---------------- */

/**
 * removeCopy, checked (pure). facts: { p: the waiting payment, member, ties, loose (topup.bankTies of p), line: the saved bank line,
 * owners: { [no]: { bp, status, amount, topUpOf } } for every payment on that line, credits: the member's credit lines (with entry ids),
 * handTies: { [entry]: { key } }, proved: Set of entry ids another bank line already holds (bankexplain.lineRest), nearLines: [{ key, d, in,
 * free }] (other money-in lines; free: nothing recorded, tied or noted on it), batch: the cash batch it is in ('' when none), waiting,
 * openCalls, society, requests, now, boss, people (the roster: the line must name the member for a copy of money added by hand),
 * changes (the member's credit changes), statementTo (the last day of the newest saved statement) }.
 * Returns { state: 'ok', diff: 0, amount, line, what, hand? ({ entry, day, amount }: the hand entry the line is then tied to) } or
 * { state: 'stale' | 'hand', why }.
 */
export function copyPlan(prop, f = {}) {
  const t = (prop && prop.target) || {}, ch = (prop && prop.change) || {};
  const { p, member, ties = [], loose = [], line, owners = {}, credits = [], handTies = {}, proved = new Set(), nearLines = [], batch = '', boss = '', now = Date.now(),
    people = [], changes = [], statementTo = '' } = f;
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
  // The security review of #331: the copy's own dates must be the line's (its paid date and every date read on its slip, at most 3
  // days apart), and never after the newest saved statement ends: then its own money may be in a statement not saved yet.
  const days = payDays(p);
  const far = days.find((x) => apart(x, line.d) > NEAR_DAYS);
  if (far) return hand(`${p.no} says ${far}, the bank line is ${line.d}: more than ${NEAR_DAYS} days apart, so it may be other money`);
  const late = days.find((x) => statementTo && x > statementTo);
  if (late || !statementTo) return hand(late ? `${p.no} says ${late}, after the newest saved statement ends (${statementTo}): its own money may be in the next one` : 'no bank statement is saved');
  const others = T.nos.filter((n) => n !== p.no);
  let what, handTie = null;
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
    // The security review of #331: once removed, the copy's line holds that money (it is tied to it in the same save), so one hand
    // entry is used once: never by a second copy, a tie, or a line that does not name this member.
    if (handTies[ch.copyOf]) return hand(`that money added by hand is already used for bank line ${short(handTies[ch.copyOf].key)}`);
    if (proved.has(ch.copyOf)) return hand('another bank line already holds that money added by hand');
    if (!namesOnly(line.desc, p.bp, people)) return hand(`bank line ${short(ch.lineKey)} does not point at ${p.bp} alone (their BP number and no other, or a name that fits only them)`);
    const off = takenOffBlock(e, { credits, changes });
    if (off) return hand(off);
    what = `a copy of money added by hand on ${d}`;
    handTie = { entry: ch.copyOf, day: d, amount: c2(e.amount) };
  }
  // Two lines of the same money near each other may be two real payments (bank-statement-check section 3): a person decides.
  const twin = (nearLines || []).find((x) => x && x.key !== T.key && x.free && apart(x.d, line.d) <= NEAR_DAYS && Math.abs(c2(x.in) - L) <= fee + CENT);
  if (twin) return hand(`another bank line of ${rand(twin.in)} on ${twin.d} could be ${p.no}'s own money`);
  const gone = goneBlock(member, p, { waiting: f.waiting || [], openCalls: f.openCalls || [], society: f.society || {}, requests: f.requests || [], now });
  if (gone) return hand(gone);
  return { state: 'ok', diff: 0, amount: c2(p.amount), line: L, what, ...(handTie ? { hand: handTie } : {}) };
}

/**
 * Putting a removed copy back (pure): it must still be withdrawn by this proposal, and its bank line must not be tied to money added
 * by hand by anything else (the security review of #331: the copy and that money would both count). line: its saved bank line.
 */
export function copyBackPlan(orig, { p, line = null } = {}) {
  if (!p) return stale('the payment was not found');
  if (p.status !== 'withdrawn' || !p.withdrawn || p.withdrawn.prop !== orig.no) return stale(`${p.no} is not the copy ${orig.no} removed any more`);
  if (handTied(line) && line.handTie.prop !== orig.no) return hand(`bank line ${short(line.key)} is tied to money added by hand (${line.handTie.prop || 'by two admins'}): the copy would count it twice`);
  return { state: 'ok', diff: 0, amount: c2(p.amount) };
}

/* ---------------- tieHandMoney ---------------- */

/**
 * tieHandMoney, checked (pure). facts: { member, credit: the credit line (with entry), ledgerEntry: its ledger entry, line: the saved bank
 * line, lineTie: its statementLines record or null, lineDeps: deposits recorded from it, handTies, proved, people (the roster, for the name
 * rule), loosePays: the member's payments waiting or confirmed that have no bank line, boss, person }.
 * person (2.109.0, adminhandjoin.js): two people join them, so the line need not name this member (their reason is kept instead). A line
 * with another member's BP number is still refused, and so is everything else.
 * Returns { state: 'ok', diff: 0, amount, day } or { state: 'stale' | 'hand', why }.
 */
export function handTiePlan(prop, f = {}) {
  const t = (prop && prop.target) || {}, ch = (prop && prop.change) || {};
  const { member, credit, ledgerEntry, line, lineTie = null, lineDeps = [], handTies = {}, proved = new Set(), people = [], loosePays = [], boss = '',
    credits = [], changes = [], fitDeps = [], person = false } = f;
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
  if (!tieWindow(d, line.d)) return hand(`the money was added by hand on ${d}, the bank line is ${line.d}: the line must be from ${TIE_DAYS} days before to ${LINE_AFTER_DAYS} day after it (the money comes first)`);
  // The owner's rule: the line names this member alone (their BP number and no other, or a name that fits only them).
  const others = person ? otherBps(line.desc, t.bp) : [];
  if (others.length) return hand(`bank line ${short(ch.lineKey)} has the BP number of ${others.join(' and ')}`);
  if (!person && !namesOnly(line.desc, t.bp, people)) return hand(`bank line ${short(ch.lineKey)} does not point at ${t.bp} alone (their BP number and no other, or a name that fits only them)`);
  // A payment of the same money with no bank line may be this line's money instead: a person decides.
  const rival = (loosePays || []).find((x) => x && Math.abs(c2(x.amount) - c2(line.in)) <= CASH_FEE + CENT && apart(x.paidOn, line.d) <= TIE_DAYS);
  if (rival) return hand(`${rival.no} (${rand(rival.amount)}, ${rival.paidOn}) has no bank line and may be this line's money`);
  // The security review of #331: a deposit added by hand with no line key, of this line's day and money, may be this line recorded.
  const dep = (fitDeps || []).find(Boolean);
  if (dep) return hand(`a deposit added by hand (${String(dep.id || '').slice(0, 10)}) of ${rand(dep.amount)} on ${dep.date} may be this bank line`);
  const off = takenOffBlock(credit, { credits, changes });
  if (off) return hand(off);
  return { state: 'ok', diff: 0, amount: c2(credit.amount), day: d };
}

/** Taking a tie off again (pure): the line must still be tied by this proposal. */
export function handBackPlan(orig, { line } = {}) {
  if (!line) return stale('the bank line is not saved any more');
  if (!handTied(line) || line.handTie.prop !== orig.no) return stale(`bank line ${short(line.key)} is not tied by ${orig.no} any more`);
  return { state: 'ok', diff: 0, amount: c2(line.handTie.amount) };
}

/**
 * 2.85.1 (the review of 2.85.0): "Untie from money added by hand" (adminbanktools.js untieHand) on the tie a removed copy left (removeCopy,
 * handTie.copy). Untying frees the line while the copy stays withdrawn, so recording the line again would bring back the copy two admins
 * removed. While that proposal can still be put back (proposals.js PUT_BACK_DAYS), it is refused: putting it back unties the line and the
 * copy waits for a check again, in one save. After that, the admin who approves the untie is told which copy it was (pure).
 * tie: the line's handTie; prop: the removeCopy proposal (tie.prop) or null. Returns { stop } or { warn } (words for admins), or {}.
 */
export function copyTieUntie(tie, prop, now = Date.now()) {
  if (!tie || !tie.copy) return {};
  const q = tie.prop || (prop && prop.no) || '';
  // The same time rule as proposals.putBackBlock, so there is always one way: put it back, or untie it.
  const at = rules.toMs(((prop || {}).confirmed || {}).at) || 0;
  const canPutBack = !!prop && prop.status === 'confirmed' && !prop.putBack && now - at <= PUT_BACK_DAYS * DAY;
  if (canPutBack) return { stop: `This line holds a removed copy (${tie.copy}): put back ${q} instead.` };
  return { warn: `This line holds ${tie.copy}, a copy two admins removed${q ? ` (${q})` : ''}. ${tie.copy} stays withdrawn and the line can be recorded again: never as that copy` };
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
 * Money added by hand with one free bank line that fits it (pure): the same amount, the line from 7 days before to 1 day after the
 * entry (tieWindow, 2.85.3), the line naming that member
 * alone. entries: the ledger's hand entries ({ id, bp, amount, day }); lines: the free money-in lines; people: the roster.
 * Returns [{ kind: 'tieHandMoney', bp, entry, lineKey, amount, day, d }] and, apart, entries with more than one line ('several').
 */
export function handHints({ entries = [], lines = [], handTies = {}, people = [] } = {}) {
  const out = [], several = [];
  const whoBy = new Map();
  const names = (l) => { if (!whoBy.has(l.key)) whoBy.set(l.key, whoOf(l.desc || '', { people })); return whoBy.get(l.key); };
  for (const e of entries) {
    if (!e || !ENTRY.test(String(e.id || '')) || handTies[e.id] || !(c2(e.amount) > 0)) continue;
    const fit = lines.filter((l) => l && !handTied(l) && !l.park && c2(l.in) === c2(e.amount) && tieWindow(e.day, l.d) && (() => {
      const w = names(l);
      return (w.bps.length === 1 && w.bps[0] === e.bp) || (!w.bps.length && w.names.length === 1 && w.names[0] === e.bp);
    })());
    if (fit.length === 1) out.push({ kind: 'tieHandMoney', bp: e.bp, entry: e.id, lineKey: fit[0].key, amount: c2(e.amount), day: e.day, d: fit[0].d });
    else if (fit.length > 1) several.push({ bp: e.bp, entry: e.id, amount: c2(e.amount), day: e.day, lines: fit.map((l) => l.key) });
  }
  return { hints: out, several };
}

/**
 * 2.109.0, "Join to money added by hand" (pure): the free lines and the hand entries that fit on the amount to the cent and the days
 * (tieWindow), where the line has no other member's BP number: [{ key, entry }]. A name is not needed: a person decides which it is.
 * entries: [{ id, bp, amount, day }]; lines: the free money-in lines ({ key, d, in, desc }). An entry a line holds already is left out.
 */
export function joinFits({ entries = [], lines = [], handTies = {} } = {}) {
  const by = new Map(), out = [];
  for (const l of lines) if (l && !handTied(l) && !l.park && c2(l.in) > 0) by.set(c2(l.in), [...(by.get(c2(l.in)) || []), l]);
  for (const e of entries) {
    if (!e || !ENTRY.test(String(e.id || '')) || handTies[e.id] || !(c2(e.amount) > 0)) continue;
    for (const l of by.get(c2(e.amount)) || []) if (tieWindow(e.day, l.d) && !otherBps(l.desc, e.bp).length) out.push({ key: l.key, entry: e.id });
  }
  return out;
}

/**
 * Confirmed "Cash to an admin" payments whose one bank line, tied to them alone, shows how the money came (pure).
 * Returns [{ kind: 'setMethod', payNo, bp, lineKey, method, amount, d }].
 */
export function methodHints({ payments = [], tiesOf = () => ({ ties: [], loose: [] }), lineOf = () => null, inBatch = new Set(), all = payments } = {}) {
  const out = [];
  for (const p of payments) {
    if (!p || p.status !== 'confirmed' || p.method !== CASH_ADMIN || p.topUpOf || inBatch.has(p.no)) continue;
    const { ties, loose } = tiesOf(p.no);
    if (loose.length || ties.length !== 1 || ties[0].nos.some((n) => n !== p.no && !all.some((x) => x && x.no === n && x.topUpOf === p.no))) continue;
    const line = lineOf(ties[0].key), says = line ? lineSays(line.desc) : '';
    if (!says) continue;
    const extra = c2(c2(line.in) - amountNow(p, all)); // with its confirmed top-ups, as methodPlan (the security review of #331)
    if (says === 'EFT' ? Math.abs(extra) > CENT : extra < -CENT || extra > CASH_FEE + CENT) continue;
    out.push({ kind: 'setMethod', payNo: p.no, bp: p.bp, lineKey: ties[0].key, method: says, amount: c2(p.amount), d: line.d });
  }
  return out;
}

/** What a proposal of these kinds keeps of the payment when it is made (proposals.paySnapshot), re-exported for the server module. */
export { paySnapshot };

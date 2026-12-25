// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.0, "Claude proposes the by-hand fixes" (the owner, 25 Dec 2026: "build the missing kinds"; Claude proposes every by-hand money fix,
// admins only approve). Two more kinds of Claude's proposals, each off until a super admin switches it on, each made only when a full
// admin accepts it (A) and a different full admin opens the evidence and confirms it (B), each checked again in the save, each put back
// within 30 days. These are the pure rules (tested with made-up data); adminhandkinds.js reads the records, registers the kinds and makes
// the changes.
//   declinePending  turn down a payment waiting for its first check, with one fixed reason the member reads, translated (payreasons.js):
//                   test     a bank test of less than R5                              ("test": a small amount that was a bank test)
//                   copy     the same bank line or slip as a confirmed payment         ("double": already counted in another payment)
//                   bank     no money in the bank: saved statements hold the days around it and no line fits ("bank")
//                   someone  its bank line names one other member alone               ("someone": belongs to someone else)
//                   (Asked for as "rejectWaiting": "reject" and "waiting" are words Claude may never use in a kind's name, and that
//                   list is never opened, so the name is declinePending.)
//   bookBankLine    book a saved statement line that is no member's money into the ledger as other money, for exactly the line's
//                   amount, and tie the line to it in the same save: bank interest (money in) or bank charges (money out). A line the
//                   6g route (book-out) booked, a payment to a family, or other money already recorded near it is refused, so nothing
//                   is booked twice.
import * as rules from './rules.js';
import { cleanReason, paySnapshot, snapshotDiff } from './proposals.js';
import { goneBlock, namesOnly, everDecided, NEAR_DAYS } from './banktools.js';
import { hasSlip } from './topup.js';
import { whoOf } from './tiematch.js';
import { handTied } from './banklines.js';
import { rand } from './fmt.js';

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const DAY = 864e5;
const PAY_NO = /^P-\d{4,6}$/;
const LINE_KEY = /^L[0-9a-f]{16}$/;
const isDay = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) && !Number.isNaN(Date.parse(x)) ? String(x) : '');
const addDays = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const apart = (a, b) => (a && b ? Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / DAY) : Infinity);
const short = (k) => String(k || '').slice(0, 7);
const hand = (why) => ({ state: 'hand', why }), stale = (why) => ({ state: 'stale', why });
const GONE = ['rejected', 'undone', 'withdrawn'];

/* ---------------- declinePending ---------------- */

/** The codes Claude sends, and the reason key (payreasons.js) the member reads for each. */
export const DECLINE_CODES = Object.freeze({ test: 'test', copy: 'double', bank: 'bank', someone: 'someone' });
/** What each code is, for the log and the cards (admins only). */
export const DECLINE_WORDS = Object.freeze({ test: 'a bank test under R5', copy: 'a copy', bank: 'no money in the bank', someone: "another member's money" });
/** Less than this is a bank test (the owner: under R5). */
export const TEST_UNDER = 5;
/** A slip younger than this may still reach the bank: only a copy or a bank test is turned down sooner (the owner: 3 days). */
export const SLIP_DAYS = 3;
/** The days around a payment a saved statement must cover, for "no money in the bank": from 3 days before to 7 days after. */
export const BANK_BEFORE = 3, BANK_AFTER = 7;

/** declinePending: { payNo, code, copyOf (copy), lineKey (the bank line it is about, when there is one), reason }. */
export function cleanDecline(x) {
  const r = x || {}, payNo = String(r.payNo || ''), code = String(r.code || ''), lineKey = String(r.lineKey || ''), copyOf = String(r.copyOf || '');
  if (!PAY_NO.test(payNo)) return { error: 'payNo must be a payment number like P-0101.' };
  if (!Object.hasOwn(DECLINE_CODES, code)) return { error: `${payNo}: code must be one of ${Object.keys(DECLINE_CODES).join(', ')}.` };
  if (lineKey && !LINE_KEY.test(lineKey)) return { error: `${payNo}: lineKey must be the key of a saved bank line (L and 16 letters or digits).` };
  if (code === 'someone' && !lineKey) return { error: `${payNo}: someone needs lineKey, the bank line that names the other member.` };
  if (code === 'bank' && lineKey) return { error: `${payNo}: bank means no bank line fits it, so send no lineKey.` };
  if (code === 'copy' && (!PAY_NO.test(copyOf) || copyOf === payNo)) return { error: `${payNo}: copy needs copyOf, the confirmed payment it copies (P-0101).` };
  const why = cleanReason(r.reason);
  if (why.error) return { error: `${payNo}: ${why.error}` };
  return { payNo, code, ...(lineKey ? { lineKey } : {}), ...(code === 'copy' ? { copyOf } : {}), reason: why.reason };
}

/** The days a "no money in the bank" check looks at: { from, to } (the paid date and the day it reached the app), or null. */
export function bankWindow(p) {
  const got = rules.toMs(p && p.receivedAt);
  const days = [isDay(p && p.paidOn), got ? rules.saDay(got) : ''].filter(Boolean).sort();
  return days.length ? { from: addDays(days[0], -BANK_BEFORE), to: addDays(days[days.length - 1], BANK_AFTER) } : null;
}
/**
 * The security review of #340: a statement counts only when its lines were saved (bankStatements/{from_to} with count and keys, from
 * Bank vs app's Save the lines). stats/statements also lists statements whose dates were saved without any lines (adminSaveStatement):
 * those prove nothing about which money came in, so they never count.
 */
export const withLines = (recs) => (recs || []).filter((x) => x && isDay(x.from) && isDay(x.to) && Number(x.count) > 0 && Array.isArray(x.keys) && x.keys.length === Number(x.count));
/** The saved statements (with lines) that hold any day of the window: [{ from, to, count }] (what B is shown). */
export const statementsFor = (recs, w) => (w ? withLines(recs).filter((x) => x.from <= w.to && x.to >= w.from).sort((a, b) => a.from.localeCompare(b.from))
  .map((x) => ({ from: x.from, to: x.to, count: Number(x.count) })) : []);
/** Is every day of the window on a saved statement whose lines were saved (bankStatements records, joined where they meet)? */
export function covered(list, w) {
  if (!w) return false;
  let upTo = '';
  for (const s of withLines(list).sort((a, b) => a.from.localeCompare(b.from))) {
    if (!upTo) { if (s.from > w.from) return false; upTo = s.to; continue; }
    if (s.from > addDays(upTo, 1)) break;
    if (s.to > upTo) upTo = s.to;
  }
  return !!upTo && upTo >= w.to;
}
/** Saved money-in lines in the window that may be this payment's money: its amount, or naming the member. */
export const fitsIn = (p, w, lines = [], people = []) => (w ? (lines || []).filter((l) => l && l.d >= w.from && l.d <= w.to && Number(l.in) > 0
  && (c2(l.in) === c2(p.amount) || namesOnly(l.desc, p.bp, people))) : []);

/**
 * declinePending, checked (pure). facts: { p, member, ties, loose (its bank records, topup.bankTies), line (the bank line sent, saved),
 * lineTie (its statementLines record), copy (the payment it copies), copyTies (that payment's bank records), statements (the
 * bankStatements records: only those with saved lines count), lines (every saved bank line, for "no money"), waiting (the member's payments waiting), openCalls, society, requests, people (the
 * roster), boss, now }.
 * Returns { state: 'ok', diff: 0, amount, memberWhy, what } or { state: 'stale' | 'hand', why }.
 */
export function declinePlan(prop, f = {}) {
  const t = (prop && prop.target) || {}, ch = (prop && prop.change) || {};
  const { p, member, ties = [], loose = [], line = null, lineTie = null, copy = null, copyTies = { ties: [], loose: [] }, statements = [], lines = [], people = [], boss = '', now = Date.now() } = f;
  if (!p) return stale(`${t.payNo} was not found`);
  if (prop.before) { const moved = snapshotDiff(prop.before, p); if (moved) return stale(`${p.no} changed since Claude proposed this: ${moved}`); }
  if (p.status !== 'to-check') return stale(`${p.no} is ${String(p.status || 'not waiting').replace(/-/g, ' ')} now`);
  if (boss && String(p.bp).toUpperCase() === String(boss).toUpperCase()) return hand(`${p.no} is the membership of the admin Claude works for`);
  if (p.topUpOf) return hand(`${p.no} is a top-up of ${p.topUpOf}: it is decided in To do`);
  if (everDecided(p) || p.declined) return hand(`${p.no} was decided before and sent back to check`);
  // The security review of #340: its days are what "no money in the bank" was checked for; a new paid date or arrival is a new check.
  if (ch.code === 'bank' && ch.window && JSON.stringify(bankWindow(p)) !== JSON.stringify(ch.window)) return stale(`${p.no}'s dates changed since Claude proposed this`);
  if (p.applied) return hand(`money from ${p.no} was already counted`);
  // A payment that gives help to a family (help to finish, early help): a person decides it, always.
  if (rules.helpsOf(p).length || p.early || p.earlyDone) return hand(`${p.no} gives help to a family: a person decides it`);
  const code = ch.code, slip = hasSlip(p), got = rules.toMs(p.receivedAt) || 0;
  if (slip && !['copy', 'test'].includes(code) && now - got < SLIP_DAYS * DAY) return hand(`the slip of ${p.no} is less than ${SLIP_DAYS} days old: the money may still reach the bank`);
  // The bank line sent: saved, money in of exactly the payment's amount, and the line this payment is on.
  if (ch.lineKey) {
    if (!line) return hand(`bank line ${short(ch.lineKey)} is not saved`);
    if (!(Number(line.in) > 0) || Number(line.out) > 0) return hand(`bank line ${short(ch.lineKey)} is not money in`);
    if (c2(line.in) !== c2(p.amount)) return hand(`bank line ${short(ch.lineKey)} is ${rand(line.in)}, not ${rand(p.amount)}`);
    if (handTied(line) && code !== 'copy') return hand(`bank line ${short(ch.lineKey)} is tied to money added by hand`);
    if (!(ties || []).some((x) => x.key === ch.lineKey)) return hand(`${p.no} is not on bank line ${short(ch.lineKey)}`);
    const others = ((lineTie && lineTie.payNos) || []).filter((n) => n !== p.no && n !== ch.copyOf);
    if (others.length) return hand(`bank line ${short(ch.lineKey)} is tied to ${others.join(', ')} too`);
  }
  if (!slip && !ch.lineKey && code !== 'bank') return hand(`${p.no} has no slip and no bank line was sent: nothing for the second admin to open`);
  let what = DECLINE_WORDS[code];
  if (code === 'test') {
    if (!(c2(p.amount) > 0 && c2(p.amount) < TEST_UNDER)) return hand(`${p.no} is ${rand(p.amount)}: a bank test is less than ${rand(TEST_UNDER)}`);
  } else if (code === 'copy') {
    if (!copy) return hand(`${ch.copyOf} was not found`);
    if (copy.status !== 'confirmed') return hand(`${copy.no} is not confirmed`);
    if (copy.bp !== p.bp) return hand(`${copy.no} is another member's payment`);
    // The security review of #340: a copy is the same money: the same amount, never a part of a bigger payment (that is not this kind).
    if (c2(copy.amount) !== c2(p.amount)) return hand(`${copy.no} is ${rand(copy.amount)}, not ${rand(p.amount)}: not the same money`);
    const sameLine = !!ch.lineKey && (copyTies.ties || []).some((x) => x.key === ch.lineKey);
    const sameSlip = !!(p.fileHash && copy.fileHash && p.fileHash === copy.fileHash);
    if (ch.lineKey ? !sameLine : !sameSlip) return hand(ch.lineKey ? `bank line ${short(ch.lineKey)} does not back ${copy.no}` : `${p.no} and ${copy.no} do not have the same slip`);
    what = `a copy of ${copy.no} (${sameLine ? `bank line ${short(ch.lineKey)}` : 'the same slip'})`;
  } else if (code === 'bank') {
    if ((ties || []).length || (loose || []).length) return hand(`${p.no} has a bank record: it is not "no money in the bank"`);
    const w = bankWindow(p);
    if (!w) return hand(`${p.no} has no paid date`);
    if (!covered(statements, w)) return hand(`the saved bank statements with their lines do not hold every day from ${w.from} to ${w.to}`);
    const fit = fitsIn(p, w, lines, people)[0];
    if (fit) return hand(`bank line ${short(fit.key)} (${fit.d}, ${rand(fit.in)}) may be this money`);
    what = `no money in the bank from ${w.from} to ${w.to}`;
  } else if (code === 'someone') {
    const w = whoOf(String(line.desc || ''), { people, payers: f.payers || [], memory: f.memory || new Map() });
    const other = namedOther(w);
    if (!other) return hand(`bank line ${short(ch.lineKey)} does not name one member alone`);
    if (other === p.bp) return hand(`bank line ${short(ch.lineKey)} names ${p.bp} itself`);
    // The security review of #340: the payer register or the payer memory may say this payer pays for both members (a family): then the
    // line naming the other member proves nothing.
    if (w.pays.includes(p.bp) || w.mem.some((m) => m.bp === p.bp) || w.cells.includes(p.bp)) return hand(`the payer of bank line ${short(ch.lineKey)} is linked to ${p.bp} too`);
    // And the other member must have a payment of this money: otherwise it may be this member's after all.
    if (!(f.otherPays || []).some((x) => x && x.bp === other && !GONE.includes(x.status) && c2(x.amount) === c2(p.amount))) return hand(`${other} has no payment of ${rand(p.amount)}`);
    what = `bank line ${short(ch.lineKey)} names ${other}`;
  }
  // Never when turning it down could put the member on hold for days already past, or make a mourning family owe more.
  const gone = goneBlock(member, p, { waiting: f.waiting || [], openCalls: f.openCalls || [], society: f.society || {}, requests: f.requests || [], now });
  if (gone) return hand(gone);
  return { state: 'ok', diff: 0, amount: c2(p.amount), memberWhy: DECLINE_CODES[code], what };
}

/** The one other member a line names (BP number alone, or one name with no BP number), or ''. who: tiematch.whoOf. */
export function namedOther(who) {
  if (!who || who.bps.length > 1) return '';
  return who.bps.length === 1 ? who.bps[0] : who.names.length === 1 ? who.names[0] : '';
}

/** Putting a turned-down payment back: it waits for a check again, when no other payment took its bank line since (others: on its lines now). */
export function declineBackPlan(orig, { p, others = [] } = {}) {
  if (!p) return stale('the payment was not found');
  if (p.status !== 'rejected' || !p.declined || p.declined.prop !== orig.no) return stale(`${p.no} is not the payment ${orig.no} turned down any more`);
  const taken = (others || []).find((x) => x && x.no !== p.no && x.no !== (orig.change || {}).copyOf && !GONE.includes(x.status));
  if (taken) return hand(`its bank line is on ${taken.no} now: one bank line is never two payments`);
  return { state: 'ok', diff: 0, amount: c2(p.amount) };
}

/* ---------------- bookBankLine ---------------- */

/** What Claude may book from a line: { dir, words (kept on the record, as robotlines.js ROBOT_LINE_REASONS), says (the line must say it) }. */
// The security review of #340: the bank's own wording only. Interest: the whole description is the bank's interest line ("Interest",
// "Interest Received", "Credit Interest", "Interest Earned"), nothing else on it, so a member's transfer with "interest" in its
// reference never matches. Charges: the fee or charge words the app already reads as a charge (adminmoneyout looksLikeCharge), on a
// description of letters and spaces only (a bank fee line has no reference or account number). At most R100 of interest a line.
export const BOOK_REASONS = Object.freeze({
  interest: Object.freeze({ dir: 'in', words: 'Interest paid by the bank', says: /^\s*(?:credit\s+)?interest(?:\s+(?:received|earned|paid|capitali[sz]ed))?\s*$/i, most: 100 }),
  'bank-charges': Object.freeze({ dir: 'out', words: 'Bank charges or fees', says: /^(?=[a-z ]+$)(?=.*\b(?:fee|fees|charge|charges)\b)/i }),
});
/** The money a line holds, for its direction: money in, or money out with its fee. */
export const lineMoney = (line, dir) => c2(dir === 'in' ? Number((line || {}).in || 0) : Number((line || {}).out || 0) + Number((line || {}).fee || 0));

/** bookBankLine: { lineKey, reasonCode, reason }. */
export function cleanBook(x) {
  const r = x || {}, lineKey = String(r.lineKey || ''), reasonCode = String(r.reasonCode || '');
  if (!LINE_KEY.test(lineKey)) return { error: 'lineKey must be the key of a saved bank line (L and 16 letters or digits).' };
  if (!Object.hasOwn(BOOK_REASONS, reasonCode)) return { error: `${short(lineKey)}: reasonCode must be one of ${Object.keys(BOOK_REASONS).join(', ')}.` };
  const why = cleanReason(r.reason);
  if (why.error) return { error: `${short(lineKey)}: ${why.error}` };
  return { lineKey, reasonCode, reason: why.reason };
}

/**
 * bookBankLine, checked (pure). facts: { line (saved), lineTie (its statementLines record), deps (deposits recorded from it), outLine (its
 * bankOut record, booked by book-out), payout (a payment to a family that fits it, moneyout.payoutFor), people, others (other money records,
 * and money given back to members who left, moneyout.refundsOf),
 * payments (payments not gone with no bank line, for money in) }.
 * Returns { state: 'ok', diff, amount, dir, day, words } or { state: 'stale' | 'hand', why }.
 */
export function bookPlan(prop, f = {}) {
  const ch = (prop && prop.change) || {}, k = short(ch.lineKey), r = BOOK_REASONS[ch.reasonCode];
  const { line = null, lineTie = null, deps = [], outLine = null, payout = null, people = [], others = [], payments = [] } = f;
  if (!r) return hand('that kind of line is not booked by Claude');
  if (!line) return stale(`bank line ${k} is not saved`);
  const mine = (others || []).find((o) => o && o.line === line.key && o.status !== 'rejected' && !o.reverses && !o.reversedBy);
  if (mine) return stale(`bank line ${k} is booked already (${mine.no})`);
  const amount = lineMoney(line, r.dir);
  if (r.dir === 'in' ? (Number(line.out) > 0 || Number(line.fee) > 0) : Number(line.in) > 0) return hand(`bank line ${k} is not money ${r.dir} alone`);
  if (!(amount > 0)) return hand(`bank line ${k} has no money ${r.dir}`);
  if (ch.amount != null && c2(ch.amount) !== amount) return stale(`bank line ${k} is ${rand(amount)} now, not ${rand(ch.amount)}`);
  if (!r.says.test(String(line.desc || '').trim())) return hand(`bank line ${k} is not the bank's own ${ch.reasonCode === 'interest' ? 'interest' : 'fee or charge'} wording`);
  if (r.most && amount > r.most) return hand(`bank line ${k} is ${rand(amount)}: interest over ${rand(r.most)} is checked by a person`);
  const w = whoOf(String(line.desc || ''), { people });
  if (w.bps.length || w.names.length) return hand(`bank line ${k} names a member`);
  if (lineTie && ((lineTie.payNos || []).length || lineTie.bp)) return hand(`bank line ${k} is tied to a payment`);
  if (lineTie && !lineTie.robot) return hand(`a person noted bank line ${k} already`);
  if ((deps || []).length) return hand(`bank line ${k} was recorded as a deposit`);
  if (handTied(line)) return hand(`bank line ${k} is tied to money added by hand`);
  if (line.suggest && (line.suggest.payNos || []).length) return hand(`bank line ${k} is suggested for ${line.suggest.payNos.join(', ')}`);
  if (line.park || line.movedOff || line.untiedFrom) return hand(`bank line ${k} is set aside or held`); // 2.88.1: or a payment was untied from it
  if (outLine && outLine.booked && (outLine.booked.out || outLine.booked.fee)) return hand(`bank line ${k} is booked with book-out already`);
  if (payout) return hand(`bank line ${k} may be the money sent to a family (${payout.no})`);
  // Money of the same amount already recorded by hand, or a payment with no bank line, 3 days or less away: it may be this line.
  const near = (d) => apart(d, line.d) <= NEAR_DAYS;
  const o = (others || []).find((x) => x && x.dir === r.dir && !x.line && x.status !== 'rejected' && c2(x.amount) === amount && near(x.day));
  if (o) return hand(`${o.no} (${rand(o.amount)} on ${o.day}) may be this money`);
  if (r.dir === 'in') {
    const pay = (payments || []).find((x) => x && !GONE.includes(x.status) && c2(x.amount) === amount && near(x.paidOn));
    if (pay) return hand(`${pay.no} (${rand(pay.amount)}, no bank line) may be this money`);
  }
  return { state: 'ok', diff: r.dir === 'in' ? amount : -amount, amount, dir: r.dir, day: line.d, words: r.words };
}

/** Putting a booking back: the booking is still on the line, not reversed, and the line's record is still this booking's. */
export function bookBackPlan(orig, { other = null, lineTie = null } = {}) {
  if (!other || other.prop !== orig.no || other.status !== 'confirmed') return stale(`the money ${orig.no} booked was not found`);
  if (other.reversedBy) return stale(`${other.no} was put back already (${other.reversedBy})`);
  if (!lineTie || lineTie.prop !== orig.no) return hand(`bank line ${short(orig.change.lineKey)} was saved again since`);
  return { state: 'ok', diff: other.dir === 'in' ? -c2(other.amount) : c2(other.amount), amount: c2(other.amount) };
}

/* ---------------- the candidates Claude reads (numbers only) ---------------- */

/**
 * Waiting payments a fixed reason may fit (a hint: check the statement and the slip first). waiting: payments waiting for a check;
 * tiesOf(no) -> { ties, loose }; statements; lines; people. Returns [{ kind: 'declinePending', payNo, bp, amount, code, lineKey?, from?, to? }].
 */
export function declineHints({ waiting = [], tiesOf = () => ({ ties: [], loose: [] }), statements = [], lines = [], people = [], now = Date.now() } = {}) {
  const out = [];
  for (const p of waiting || []) {
    if (!p || p.status !== 'to-check' || p.topUpOf || p.applied || everDecided(p) || p.declined || rules.helpsOf(p).length || p.early) continue;
    const { ties, loose } = tiesOf(p.no);
    if (c2(p.amount) > 0 && c2(p.amount) < TEST_UNDER) { out.push({ kind: 'declinePending', payNo: p.no, bp: p.bp, amount: c2(p.amount), code: 'test', ...(ties.length === 1 ? { lineKey: ties[0].key } : {}) }); continue; }
    if (ties.length || loose.length || (hasSlip(p) && now - (rules.toMs(p.receivedAt) || 0) < SLIP_DAYS * DAY)) continue;
    const w = bankWindow(p);
    if (w && covered(statements, w) && !fitsIn(p, w, lines, people).length) out.push({ kind: 'declinePending', payNo: p.no, bp: p.bp, amount: c2(p.amount), code: 'bank', from: w.from, to: w.to });
  }
  return out;
}
/** Free lines that say interest (money in) or a fee or charge (money out) and name nobody: [{ kind: 'bookBankLine', lineKey, d, amount, reasonCode }]. */
export function bookHints({ lines = [], busy = new Set(), people = [] } = {}) {
  const out = [];
  for (const l of lines || []) {
    if (!l || busy.has(l.key) || l.park || handTied(l)) continue;
    const w = whoOf(String(l.desc || ''), { people });
    if (w.bps.length || w.names.length) continue;
    const code = Object.keys(BOOK_REASONS).find((c) => { const r = BOOK_REASONS[c], m = lineMoney(l, r.dir); return r.says.test(String(l.desc || '').trim()) && m > 0 && !(r.most && m > r.most) && (r.dir === 'in' ? !(Number(l.out) > 0) && !(Number(l.fee) > 0) : !(Number(l.in) > 0)); });
    if (code) out.push({ kind: 'bookBankLine', lineKey: l.key, d: l.d, amount: lineMoney(l, BOOK_REASONS[code].dir), reasonCode: code });
  }
  return out;
}

export { paySnapshot };

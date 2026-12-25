// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.1, "More by-hand fixes as Claude's proposals" (the owner, 25 Dec 2026: "build the missing kinds, merge when green"). Three more kinds
// of Claude's proposals, each off until a super admin switches it on, each made only when a full admin accepts it (A) and a different full
// admin opens the evidence and confirms it (B), each checked again in the save, each put back within 30 days. These are the pure rules
// (tested with made-up data); adminmorekinds.js reads the records, registers the kinds and makes the changes.
//   undoInsideCopy  undo a confirmed payment P whose money is already inside another confirmed payment Q of the same member: P is on Q's
//                   bank line or has Q's slip, the amounts differ, and Q's line holds exactly Q's amount, so there is no room for P (a
//                   R75 whose slip is the R300 of another payment on the same line: the R75 is counted twice). Money: P's amount counts
//                   in the R500 and the R2,000 a day. Made with the normal undo (admindoubles.undoPayment and its ledger entry); the
//                   member reads "counted twice". Never when it could put the member on hold, when P gives help to a family, or for a
//                   top-up. (Asked for as "undoPartCopy": "part" is a word Claude may never use in a kind's name, and that list is
//                   never opened.)
//   untieSecondLine a confirmed payment tied to two bank lines is taken off one of them; that line is free again and marked so the app
//                   never ties it back by itself (noAuto). Records only. Never when the payment would be left with no line, or when the
//                   line to free is the only one of its amount. (Asked for as "untieExtraLine": "extra" is on the same list.)
//   setPaidDate     a confirmed payment's paid date set to the date of its bank line, or of its slip when it has no bank line, as
//                   adminsuper.fixPaidDate does by hand (an R0 correction entry in the ledger; entries are never changed). Records only.
//                   The paid date moves no hold and no arrears today (they count from when a payment reached the app, rules.holdsDue,
//                   paidInTime), but it decides which month and which statement a payment is read against, and a few readers fall back
//                   on it. So a change that crosses a month, or the day a contribution opened or was due, is REFUSED rather than counted
//                   as money: counting it would still make the change (the caps only limit its size), while refusing leaves it to a
//                   super admin by hand, who sees the whole member. Put back: the old date again, with its own correction entry.
import * as rules from './rules.js';
import { cleanReason, paySnapshot, snapshotDiff, oweMoreBlock } from './proposals.js';
import { payDays } from './banktools.js';
import { fromBlock, moveExtra, MOVE_DAYS } from './linemove.js';
import { hasSlip, slipAmounts } from './topup.js';
import { handTied } from './banklines.js';
import { rand } from './fmt.js';

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const CENT = 0.004;
const DAY = 864e5;
const PAY_NO = /^P-\d{4,6}$/;
const LINE_KEY = /^L[0-9a-f]{16}$/;
const isDay = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) && !Number.isNaN(Date.parse(x)) ? String(x) : '');
const apart = (a, b) => (a && b ? Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / DAY) : Infinity);
const short = (k) => String(k || '').slice(0, 7);
const bare = (x) => String(x || '').replace(/\.+$/, '');
const hand = (why) => ({ state: 'hand', why }), stale = (why) => ({ state: 'stale', why });
const GONE = ['rejected', 'undone', 'withdrawn'];

/** Does this payment give help to a family (help to finish, early help)? A person decides those, always. */
export const helpsFamily = (p) => !!p && (rules.helpsOf(p).length > 0 || rules.helpsGiven(p).length > 0 || !!p.boost || !!p.early || !!p.earlyDone || !!((p.applied || {}).early));
/** A top-up, or a payment with one: never changed on its own (topup.topUpHold). Why, or ''. */
const topUpWhy = (p) => (p.topUpOf ? `${p.no} is a top-up of ${p.topUpOf}` : (p.topUps || []).length || p.topUpOpen ? `${p.no} has a top-up (${[...(p.topUps || []), p.topUpOpen].filter(Boolean).join(', ')})` : '');

/* ---------------- undoInsideCopy ---------------- */

/** undoInsideCopy: { payNo (P, undone), copyOf (Q, the payment its money is in), lineKey (Q's bank line), reason }. */
export function cleanInside(x) {
  const r = x || {}, payNo = String(r.payNo || ''), copyOf = String(r.copyOf || ''), lineKey = String(r.lineKey || '');
  if (!PAY_NO.test(payNo)) return { error: 'payNo must be a payment number like P-0101.' };
  if (!PAY_NO.test(copyOf) || copyOf === payNo) return { error: `${payNo}: copyOf must be the other confirmed payment its money is in (P-0101).` };
  if (!LINE_KEY.test(lineKey)) return { error: `${payNo}: lineKey must be the key of ${copyOf}'s bank line (L and 16 letters or digits).` };
  const why = cleanReason(r.reason);
  if (why.error) return { error: `${payNo}: ${why.error}` };
  return { payNo, copyOf, lineKey, reason: why.reason };
}

/**
 * Would undoing put the member on hold, or make them owe what they cannot pay in time? (pure). u: rules.undoPlan's answer; calls: every
 * contribution (as read in the save); waiting: the member's payments waiting for a check; requests: the member's support requests;
 * callRequests: the requests of the contributions it would make owed again. Never: a contribution owed again that is closed or past the
 * member's own due time, a hold that ended coming back (rules.holdBack), the hold check finding them due, a family that was already paid,
 * or a family dealing with a death or the first days on hold (proposals.oweMoreBlock). Returns why, or ''.
 */
export function undoHoldBlock(member, u, { calls = [], waiting = [], requests = [], callRequests = [], society = {}, no = '', now = Date.now() } = {}) {
  if (!member) return 'the member was not found';
  const unpay = (u && u.unpay) || [];
  if (!unpay.length) return '';
  if (member.onHold) return `${member.bp} is on hold: a person decides what they owe again`;
  const byId = Object.fromEntries((calls || []).map((c) => [c.id, c]));
  for (const id of unpay) {
    const c = byId[id];
    if (!c || c.open === false) return `${id} is closed`;
    const due = rules.memberDue(member, c);
    if (!due || due <= now) return `${id} is past its due time: undoing ${no} would put ${member.bp} on hold`;
    if ((callRequests || []).some((r) => r && r.callId === id && (r.status === 'paid' || (Array.isArray(r.parts) && r.parts.some((x) => x && Number(x.amount) > 0))))) return `the family for ${id} was already paid`;
  }
  const owe = oweMoreBlock(member, requests, now);
  if (owe) return bare(owe).replace(/\.?\s*Fix it by hand later$/, '');
  const copy = { ...member, holds: Array.isArray(member.holds) ? member.holds.slice() : member.holds, ...(member.onHold ? { onHold: { ...member.onHold } } : {}) };
  if (rules.holdBack(copy, unpay, no).length) return 'a hold that ended would start again';
  const after = { ...member, calls: u.calls, credit: u.credit };
  const open = (calls || []).filter((c) => c.open !== false);
  if ((rules.holdsDue([after], open, now, society, waiting)[member.bp] || rules.extraArrearsDue([after], now, { waiting, openCalls: open, society })[member.bp])) return `undoing ${no} would put ${member.bp} on hold`;
  return '';
}

/**
 * undoInsideCopy, checked (pure). facts: { p, q (copyOf), member, pTies, pLoose, qTies, qLoose (topup.bankTies of each), line (Q's saved bank
 * line), free (saved money-in lines no record holds), calls, others (the member's payments), waiting, requests, callRequests, society,
 * boss, now }.
 * Returns { state: 'ok', diff, amount, took, unpay, how: 'line' | 'slip' } or { state: 'stale' | 'hand', why }.
 */
export function insidePlan(prop, f = {}) {
  const t = (prop && prop.target) || {}, ch = (prop && prop.change) || {};
  const { p, q = null, member, pTies = [], pLoose = [], qTies = [], qLoose = [], line = null, free = [], calls = [], others = null, society = {}, boss = '', now = Date.now() } = f;
  if (!p) return stale(`${t.payNo} was not found`);
  if (prop.before) { const moved = snapshotDiff(prop.before, p); if (moved) return stale(`${p.no} changed since Claude proposed this: ${moved}`); }
  if (p.status !== 'confirmed') return stale(`${p.no} is ${String(p.status || 'not confirmed').replace(/-/g, ' ')} now`);
  if (boss && String(p.bp).toUpperCase() === String(boss).toUpperCase()) return hand(`${p.no} is the membership of the admin Claude works for`);
  const tw = topUpWhy(p);
  if (tw) return hand(tw);
  if (helpsFamily(p)) return hand(`${p.no} gives help to a family: a person decides it`);
  // Q: the same member's confirmed payment, more than P, no top-up, on Q's line alone with nothing else of its own.
  if (!q) return hand(`${ch.copyOf} was not found`);
  if (q.status !== 'confirmed') return hand(`${q.no} is ${String(q.status || '').replace(/-/g, ' ')}, not confirmed`);
  if (q.bp !== p.bp) return hand(`${q.no} is another member's payment`);
  const qt = topUpWhy(q);
  if (qt) return hand(qt);
  if (c2(p.amount) === c2(q.amount)) return hand(`${p.no} and ${q.no} are the same amount: that is a copy, not money inside another payment`);
  if (!(c2(p.amount) > 0) || c2(p.amount) > c2(q.amount)) return hand(`${p.no} is ${rand(p.amount)}, ${q.no} is ${rand(q.amount)}: its money cannot be inside ${q.no}`);
  // The proof: Q's line holds exactly Q's amount, so it has no room for P.
  if (!line) return hand(`bank line ${short(ch.lineKey)} is not saved`);
  if (!(c2(line.in) > 0) || c2(line.out) > 0) return hand(`bank line ${short(ch.lineKey)} is not money in`);
  if (handTied(line)) return hand(`bank line ${short(ch.lineKey)} is tied to money added by hand`);
  if ((qLoose || []).length) return hand(`${q.no} has a bank record that is not a line of a saved bank statement`);
  if ((qTies || []).length !== 1 || qTies[0].key !== ch.lineKey) return hand(`${q.no} is not on bank line ${short(ch.lineKey)} alone (it has ${(qTies || []).length} bank lines)`);
  if (Math.abs(c2(line.in) - c2(q.amount)) > CENT) return hand(`bank line ${short(ch.lineKey)} is ${rand(line.in)}, ${q.no} is ${rand(q.amount)}: the line does not show that ${q.no} holds all of it`);
  const onLine = qTies[0].nos || [];
  const strange = onLine.filter((n) => n !== p.no && n !== q.no);
  if (strange.length) return hand(`bank line ${short(ch.lineKey)} is tied to ${strange.join(', ')} too`);
  // P is on that line (and no other), or it has Q's slip and no bank record of its own.
  if ((pLoose || []).length) return hand(`${p.no} has a bank record that is not a line of a saved bank statement`);
  const mine = pTies || [];
  let how;
  if (mine.some((x) => x.key === ch.lineKey)) {
    if (mine.length !== 1) return hand(`${p.no} is on ${mine.length} bank lines: one of them may be its own money`);
    how = 'line';
  } else if (!mine.length && p.fileHash && q.fileHash && p.fileHash === q.fileHash) {
    // The security review of #341: the same slip proves the same money only near the line's day.
    if (apart(isDay(p.paidOn), line.d) > MOVE_DAYS) return hand(`${p.no} is paid ${p.paidOn || 'on no date'}, bank line ${short(ch.lineKey)} is ${line.d}: more than ${MOVE_DAYS} days apart`);
    how = 'slip';
  } else return hand(mine.length ? `${p.no} has its own bank line (${mine.map((x) => short(x.key)).join(', ')}): it may be real money` : `${p.no} is not on bank line ${short(ch.lineKey)} and does not have ${q.no}'s slip`);
  // The security review of #341: signs P is real money of its own. A person decides.
  const own = realMoneyWhy(p, q, free, ch.lineKey);
  if (own) return hand(own);
  // What the normal undo would do (rules.undoPlan), and never a hold.
  const u = rules.undoPlan(member || {}, p, calls, Number(society.levy || 0), others);
  if (u.error) return hand(bare(u.error).replace(/\.?\s*Undo it by hand$/, ''));
  const hold = undoHoldBlock(member, u, { ...f, calls, society, no: p.no, now });
  if (hold) return hand(hold);
  return { state: 'ok', diff: -c2(p.amount), amount: c2(p.amount), took: u.took, unpay: u.unpay, how };
}

/**
 * Is P perhaps real money of its own (pure)? Its own slip (not Q's) that a read shows at P's amount, or a free saved line that fits P
 * (its amount, or a cash line up to R10 more) within MOVE_DAYS of its paid or slip date. Why, or ''.
 */
export function realMoneyWhy(p, q, free = [], lineKey = '') {
  const sameSlip = !!(p.fileHash && q && q.fileHash && p.fileHash === q.fileHash);
  if (hasSlip(p) && !sameSlip && slipAmounts(p).some((v) => Math.abs(v - c2(p.amount)) <= CENT)) return `${p.no} has its own slip, read as ${rand(p.amount)}: it may be real money`;
  const days = payDays(p);
  const fit = (free || []).find((l) => l && l.key !== lineKey && moveExtra(l, p.amount) >= 0 && days.some((x) => apart(x, l.d) <= MOVE_DAYS));
  return fit ? `free bank line ${short(fit.key)} (${fit.d}, ${rand(fit.in)}) fits ${p.no}: it may be its own money` : '';
}

/** The reason the normal undo keeps on the payment (numbers only); the proposal's number in it marks the undo as this proposal's. */
export const insideWhy = (prop) => `money inside ${prop.change.copyOf}: bank line ${short(prop.change.lineKey)} holds ${rand(prop.change.qAmount)} only (${prop.no})`.slice(0, 160);
/** Was this payment undone by this proposal (now, or in a round it ended)? */
export function undoneBy(p, propNo) {
  const re = new RegExp(`\\(${propNo}\\)`);
  return !!p && ((p.status === 'undone' && re.test(String(p.undoneReason || ''))) || (p.earlier || []).some((e) => e && re.test(String(e.undoneReason || ''))));
}

/**
 * Putting an undo back (pure): the payment goes back to Payments to check (as "Undo and check it again", rules.reopenUndone); its money
 * counts again only when a different full admin confirms it, from then on. Only while it is still the undo this proposal made.
 */
export function insideBackPlan(orig, { p } = {}) {
  if (!p) return stale('the payment was not found');
  if (p.status !== 'undone' || !new RegExp(`\\(${orig.no}\\)`).test(String(p.undoneReason || ''))) return stale(`${p.no} is not the payment ${orig.no} undid any more`);
  if (p.restored) return hand(`${p.no} was restored once already`);
  if (p.undonePair) return hand(`${p.no} was undone as a double of ${p.undonePair}`);
  return { state: 'ok', diff: 0, amount: c2(p.amount) };
}

/* ---------------- untieSecondLine ---------------- */

/** untieSecondLine: { payNo, fromKey (the line to free), lineKey (the line it keeps), reason }. */
export function cleanUntie(x) {
  const r = x || {}, payNo = String(r.payNo || ''), fromKey = String(r.fromKey || ''), lineKey = String(r.lineKey || '');
  if (!PAY_NO.test(payNo)) return { error: 'payNo must be a payment number like P-0101.' };
  if (!LINE_KEY.test(fromKey)) return { error: `${payNo}: fromKey must be the key of the bank line to free (L and 16 letters or digits).` };
  if (!LINE_KEY.test(lineKey)) return { error: `${payNo}: lineKey must be the key of the bank line it keeps (L and 16 letters or digits).` };
  if (fromKey === lineKey) return { error: `${payNo}: fromKey and lineKey are the same bank line.` };
  const why = cleanReason(r.reason);
  if (why.error) return { error: `${payNo}: ${why.error}` };
  return { payNo, fromKey, lineKey, reason: why.reason };
}

/**
 * untieSecondLine, checked (pure). facts: { p, ties, loose (topup.bankTies of p), from (the saved line to free), keep (the saved line it
 * keeps), fromTies (statementLines records of the line to free), fromDeps (deposits that are it), batch, boss }.
 * Returns { state: 'ok', diff: 0, amount, from: { key, d, in }, keep: { key, d, in } } or { state: 'stale' | 'hand', why }.
 */
export function untiePlan(prop, f = {}) {
  const t = (prop && prop.target) || {}, ch = (prop && prop.change) || {};
  const { p, ties = [], loose = [], from = null, keep = null, fromTies = [], fromDeps = [], batch = '', boss = '' } = f;
  if (!p) return stale(`${t.payNo} was not found`);
  if (prop.before) { const moved = snapshotDiff(prop.before, p); if (moved) return stale(`${p.no} changed since Claude proposed this: ${moved}`); }
  if (p.status !== 'confirmed') return stale(`${p.no} is ${String(p.status || 'not confirmed').replace(/-/g, ' ')} now`);
  if (boss && String(p.bp).toUpperCase() === String(boss).toUpperCase()) return hand(`${p.no} is the membership of the admin Claude works for`);
  const tw = topUpWhy(p);
  if (tw) return hand(tw);
  if (batch) return hand(`${p.no} is in cash batch ${batch}`);
  if (loose.length) return hand(`${p.no} has a bank record that is not a line of a saved bank statement`);
  const keys = ties.map((x) => x.key);
  if (!keys.includes(ch.fromKey)) return stale(`${p.no} is not on bank line ${short(ch.fromKey)} any more`);
  if (!keys.includes(ch.lineKey)) return hand(`${p.no} is not on bank line ${short(ch.lineKey)}: taking it off ${short(ch.fromKey)} would leave it with no bank line`);
  if (ties.length !== 2) return hand(`${p.no} has ${ties.length} bank lines, not two`);
  if (!from) return hand(`bank line ${short(ch.fromKey)} is not saved`);
  if (!keep) return hand(`bank line ${short(ch.lineKey)} is not saved`);
  const fb = fromBlock(p.no, { ties: fromTies, deps: fromDeps });
  if (fb) return hand(fb);
  if (!fromTies.length && !fromDeps.length) return hand(`bank line ${short(ch.fromKey)} has no record of ${p.no} the app can take off`);
  const fits = (l) => Math.abs(c2(l.in) - c2(p.amount)) <= CENT && !(c2(l.out) > 0);
  // The security review of #341: the line freed is never one of the payment's amount (both lines of its amount: a person decides which).
  if (fits(from)) return hand(fits(keep) ? `both bank lines are ${rand(p.amount)}: a person decides which is ${p.no}'s money` : `bank line ${short(ch.fromKey)} is the only one of ${rand(p.amount)}: it is the one ${p.no} keeps`);
  if (!fits(keep)) return hand(`bank line ${short(ch.lineKey)} is ${rand(keep.in)}, not ${rand(p.amount)}: neither line is ${p.no}'s amount alone`);
  // The line it keeps must be backed by this payment alone (the other's records stay as they are).
  const kt = ties.find((x) => x.key === ch.lineKey);
  const share = (kt.nos || []).filter((n) => n !== p.no);
  if (share.length) return hand(`bank line ${short(ch.lineKey)} is tied to ${share.join(', ')} too`);
  return { state: 'ok', diff: 0, amount: c2(p.amount), from: { key: from.key, d: from.d || '', in: c2(from.in) }, keep: { key: keep.key, d: keep.d || '', in: c2(keep.in) } };
}

/** The untie this proposal made, as the payment keeps it (lineUntied), or null. */
export const untieOf = (p, propNo) => ((p && p.lineUntied) || []).find((x) => x && x.prop === propNo) || null;

/**
 * Putting an untie back (pure): the payment is still confirmed and on the line it kept; the freed line was not recorded, tied, parked or
 * hand-tied since (fromTie: its statementLines record now; fromDeps: every deposit that may be it, read in the save).
 */
export function untieBackPlan(orig, { p, fromTie = null, fromLine = null, fromDeps = [] } = {}) {
  if (!p) return stale('the payment was not found');
  if (p.status !== 'confirmed') return stale(`${p.no} is ${String(p.status || '').replace(/-/g, ' ')} now`);
  const u = untieOf(p, orig.no);
  if (!u || u.back) return stale(`${p.no} is not the payment ${orig.no} untied any more`);
  const since = (what) => hand(`bank line ${short(u.key)} was recorded or tied since (${what}): put that back first`);
  if (fromTie) return since((fromTie.payNos || []).length ? `tied to ${fromTie.payNos.join(', ')}` : 'a note');
  const dep = (fromDeps || []).find((d) => d && (!d.status || ['assigned', 'open', 'set aside'].includes(d.status)));
  if (dep) return since(dep.payNo ? `recorded as ${dep.payNo}` : `a deposit ${String(dep.id || '').slice(0, 10)}`);
  if (handTied(fromLine)) return since('tied to money added by hand');
  if (fromLine && fromLine.park) return hand(`bank line ${short(u.key)} is parked now`);
  return { state: 'ok', diff: 0, amount: c2(p.amount), untie: u };
}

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
 * Confirmed payments whose money looks inside another confirmed payment of the same member (a hint: check the slip and the line first).
 * pays: confirmed payments; tiesOf(no) -> { ties, loose }; lineOf(key) -> saved line. Returns [{ kind, payNo, bp, amount, copyOf, lineKey, how }].
 */
export function insideHints({ pays = [], tiesOf = () => ({ ties: [], loose: [] }), lineOf = () => null, free = [] } = {}) {
  const out = [], seen = new Set();
  const live = (pays || []).filter((p) => p && p.status === 'confirmed' && !topUpWhy(p));
  const byBp = new Map();
  for (const p of live) byBp.set(p.bp, [...(byBp.get(p.bp) || []), p]);
  for (const q of live) {
    const qt = tiesOf(q.no);
    if (qt.loose.length || qt.ties.length !== 1) continue;
    const T = qt.ties[0], line = lineOf(T.key);
    if (!line || Math.abs(c2(line.in) - c2(q.amount)) > CENT) continue;
    for (const p of byBp.get(q.bp) || []) {
      if (p.no === q.no || seen.has(p.no) || !(c2(p.amount) < c2(q.amount)) || helpsFamily(p)) continue;
      const pt = tiesOf(p.no);
      if (pt.loose.length) continue;
      const how = pt.ties.length === 1 && pt.ties[0].key === T.key && T.nos.every((n) => n === p.no || n === q.no) ? 'line'
        : !pt.ties.length && p.fileHash && p.fileHash === q.fileHash && apart(isDay(p.paidOn), line.d) <= MOVE_DAYS ? 'slip' : '';
      if (!how || realMoneyWhy(p, q, free, T.key)) continue;
      seen.add(p.no);
      out.push({ kind: 'undoInsideCopy', payNo: p.no, bp: p.bp, amount: c2(p.amount), copyOf: q.no, copyAmount: c2(q.amount), lineKey: T.key, d: line.d || '', how });
    }
  }
  return out;
}

/**
 * Confirmed payments on two bank lines where only one line is the payment's amount (the other is the line to free). Records of the line
 * to free must be the app's own, of this payment alone (linemove.fromBlock). recsOf(key) -> { ties, deps }.
 */
export function untieHints({ pays = [], tiesOf = () => ({ ties: [], loose: [] }), lineOf = () => null, recsOf = () => ({ ties: [], deps: [] }) } = {}) {
  const out = [];
  for (const p of pays || []) {
    if (!p || p.status !== 'confirmed' || topUpWhy(p)) continue;
    const { ties, loose } = tiesOf(p.no);
    if (loose.length || ties.length !== 2) continue;
    const ls = ties.map((x) => lineOf(x.key));
    if (ls.some((l) => !l)) continue;
    const fit = ls.map((l) => Math.abs(c2(l.in) - c2(p.amount)) <= CENT);
    if (fit[0] === fit[1]) continue; // both or neither: a person decides
    const k = fit[0] ? 0 : 1, f = 1 - k;
    if ((ties[k].nos || []).some((n) => n !== p.no)) continue;
    const r = recsOf(ties[f].key);
    if (fromBlock(p.no, r) || (!r.ties.length && !r.deps.length)) continue;
    out.push({ kind: 'untieSecondLine', payNo: p.no, bp: p.bp, amount: c2(p.amount), fromKey: ties[f].key, fromIn: c2(ls[f].in), fromD: ls[f].d || '', lineKey: ties[k].key, d: ls[k].d || '' });
  }
  return out;
}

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

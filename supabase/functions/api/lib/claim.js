// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// One admin, one decision (2.6.0): an admin who opens a payment to decide it holds it, and nobody else confirms or rejects it
// meanwhile. Since 2.25.0 (the owner, 19 December 2026) the other admins can also see whether that admin is still there. Kept the
// same in two places: the server (supabase/functions/api/lib/claim.js) and the admin site (web/admin/claim.js);
// tests/unit/copies.test.mjs keeps them the same, so the words on the card follow the server's rule. Plain functions only.
//
// A claim is the payment's `checking` mark: { by, email, at, until, seen? }. How the times work together:
//   - CLAIM_IDLE_MIN (3 minutes): while the payment is open on a screen that is showing, the admin site says "still checking"
//     once a minute (adminChecking with beat). Each one saves `seen` (the server's time) and moves `until` to seen + 3 minutes,
//     so with no heartbeat for 3 minutes (the app was closed, the phone locked, the admin went to something else) it is free.
//     A claim made by a 2.25.0 admin site has `seen` from the start.
//   - LEGACY_CLAIM_MIN (10 minutes): a claim with no `seen` (made by an admin site from before 2.25.0, which sends no heartbeat)
//     lasts 10 minutes from when it was opened, as before.
//   - TOUCH_IDLE_MIN (10 minutes): how long after the admin last touched, typed, scrolled or came back to the page the admin site
//     keeps sending heartbeats, so a laptop left open on a payment does not hold it for ever. (Until 2.27.2 both were CLAIM_MIN.)
//   - CLAIM_ACTIVE_SEC (2 minutes): the other admins read "checking now" while the last heartbeat is less than 2 minutes old
//     (one late heartbeat is fine), then "has not been active for 2 min. Free in 1 min." until the 3 minutes are up.
// The server decides who may act, with its own clock (claimState). The words use the phone's clock and are only what admins read.
//
// confirmBlock (2.27.2, moved here from rules.js) is the two-admin rule for confirming a payment. The admin site uses the same rule
// so it does not hold a payment its admin cannot confirm (the others can then confirm it), and the server refuses with it.
import { rand, fmtDay } from './fmt.js'; // the same copy sits next to this file on the admin site

export const LEGACY_CLAIM_MIN = 10;
export const TOUCH_IDLE_MIN = 10;
export const CLAIM_IDLE_MIN = 3;
export const CLAIM_ACTIVE_SEC = 120;

/** A stored time as ms: a Date, a stored timestamp ({ toMillis }, { $date }), an ISO text or ms. 0 when none. */
export function msOf(v) {
  if (!v) return 0;
  if (typeof v === 'number') return v;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  if (v.$date) return Date.parse(v.$date) || 0;
  return Date.parse(v) || 0;
}
/** When a claim ends: 3 minutes after the last heartbeat (seen); with none, its stored end, or 10 minutes after it was made. */
export function claimEnd(c) {
  const seen = msOf(c && c.seen);
  if (seen) return seen + CLAIM_IDLE_MIN * 60e3;
  return msOf(c && c.until) || (msOf(c && c.at) + LEGACY_CLAIM_MIN * 60e3);
}
/**
 * Who holds a payment now, for the admin with this email. 'free': nobody; 'mine'; 'other': another admin, whose claim has not
 * ended (claimEnd); 'lapsed': another admin's claim has ended, so anyone may take it.
 */
export function claimState(c, email, now = Date.now()) {
  if (!c || !c.email) return 'free';
  if (c.email === email) return 'mine';
  return now < claimEnd(c) ? 'other' : 'lapsed';
}
/** "just now", "6 min ago". */
function minsAgo(ms, now) { const m = Math.max(0, Math.round((now - ms) / 60e3)); return m < 1 ? 'just now' : `${m} min ago`; }
/** "just now", "20 s ago", "1 min ago": how long since the last heartbeat. */
function beatAgo(ms) { const s = Math.floor(Math.max(0, ms) / 1e3); return s < 5 ? 'just now' : s < 60 ? `${s} s ago` : `${Math.floor(s / 60)} min ago`; }
/**
 * Another admin's claim as the admins read it (the To do row and the payment card). state: 'active' (a heartbeat in the last
 * 2 minutes), 'idle' (none for 2 minutes, not free yet), 'opened' (no heartbeat at all: an older admin site, 10 minutes), or
 * the claimState when nobody else holds it ('free', 'mine', 'lapsed'), with no words: no chip, and "Take it" just works.
 */
export function claimLook(c, email, now = Date.now()) {
  const state = claimState(c, email, now);
  if (state !== 'other') return { state, line: '', chip: '' };
  const left = Math.max(1, Math.ceil((claimEnd(c) - now) / 60e3)), opened = minsAgo(msOf(c.at) || now, now), seen = msOf(c.seen);
  if (!seen) return { state: 'opened', left, line: `${c.by} is checking this (opened ${opened}). You can take it over in ${left} min.`, chip: `${c.by} is checking` };
  const quiet = Math.max(0, now - seen);
  if (quiet < CLAIM_ACTIVE_SEC * 1e3) {
    const line = `${c.by} is checking now (active ${beatAgo(quiet)})`;
    return { state: 'active', left, line, chip: line };
  }
  const line = `${c.by} opened this ${opened} but has not been active for ${Math.floor(quiet / 60e3)} min. Free in ${left} min.`;
  return { state: 'idle', left, line, chip: line };
}
/** Why this admin may not decide this payment now (another admin holds it), or ''. The server refuses Confirm and Reject with it. */
export function claimBlock(email, p, now = Date.now()) {
  const c = p && p.checking, k = claimLook(c, email, now);
  if (k.state === 'active') return `${c.by} is checking this payment now (active ${beatAgo(now - msOf(c.seen))}). Ask them, or pick a different one.`;
  if (k.state === 'idle') return `${c.by} opened this payment ${minsAgo(msOf(c.at) || now, now)} but has not been active for ${Math.floor((now - msOf(c.seen)) / 60e3)} min. Wait ${k.left} min: then you can take it over.`;
  if (k.state !== 'opened') return '';
  const since = Math.max(0, Math.round((now - msOf(c.at)) / 60e3));
  return `${c.by} is checking this payment (since ${since} min). Ask them, or wait ${k.left} min: then you can take it over.`;
}
/**
 * Two-admin rule: why the admin with this email may not CONFIRM this payment, or '' (rejecting is not stopped by it). Not the admin
 * who recorded it (or for whom Claude recorded it), who had Claude add its proof, who re-opened it, who changed its amount, or who made
 * the pay link it was sent with (2.81.0). A top-up (2.83.0): never the admin who asked for it, nor the admin Claude works for when Claude
 * suggested it.
 * 2.89.0: ctx.alone (the server's admin.alone, alone.js): a super admin who confirms alone while the setting is on. It passes these rules
 * about who; never the rest of proposalTopUpBlock (the switch, and opening the bank line and the slip first).
 */
export function confirmBlock(email, p, ctx = null) {
  if (!p) return '';
  if (ctx && ctx.alone === true) return proposalTopUpBlock(email, p, ctx);
  // The same admin: the same email, whatever its capitals (it can only ever stop more, never less).
  const me = (e) => !!email && !!e && String(e).toLowerCase() === String(email).toLowerCase();
  // 2.83.0: a top-up of a confirmed payment (topup.js) is recorded by the admin who asked for it.
  if (me(p.recordedBy) && p.topUpOf) return 'You asked for this top-up. A different admin must confirm it.';
  // The owner's decision on the review of #326: when Claude suggested a top-up, the admin Claude works for may ask for it, never confirm it.
  // 2.85.2 (the owner, 25 Dec 2026): except a super admin with a reason and the tick, held responsible (ctx.override: only the server sets it,
  // after proposals.js overrideBlock). It lifts this one rule only: every other rule below still holds.
  if (p.topUpOf && p.topUp && me(p.topUp.suggestedByEmail) && !(ctx && ctx.override)) return 'Claude suggested this top-up for you, so a different admin must confirm it.';
  if (me(p.recordedBy)) return p.recordedVia ? 'Claude recorded this payment for you. A different admin must confirm it.' : 'You recorded this cash yourself. A different admin must confirm it.';
  if (p.proofAddedVia && me(p.proofAddedByEmail)) return 'Claude added the proof of this payment for you. A different admin must confirm it.';
  if (p.reopened && me(p.reopened.byEmail)) return 'You re-opened this payment. A different admin must confirm it.';
  if (p.amountFixedBy && me(p.amountFixedBy.byEmail)) return 'You changed the amount, so a different admin must confirm this payment.';
  // 2.81.0: whoever made a member's pay link could open it and send a proof themselves (paylink.js), so they never confirm it.
  if (p.payLinkBy && me(p.payLinkBy.byEmail)) return 'You made this member\'s pay link, so a different admin must confirm the payment sent with it.';
  // 2.84.0: a top-up Claude proposed and a full admin accepted (adminproposals.js), confirmed here in To do.
  return proposalTopUpBlock(email, p, ctx);
}
/**
 * 2.85.2: may this SUPER admin confirm this top-up only because Claude suggested it for them (with a reason and the tick, held
 * responsible)? As if they opened its bank line and slip (the server checks that they did). The card shows "Confirm as super admin" then.
 */
export function overrideTopUp(email, p, isSuper) {
  if (!isSuper || !confirmBlock(email, p)) return false;
  const opened = { override: true, opened: [{ email, line: true, slip: true }], needSlip: false };
  return !confirmBlock(email, p, opened) && !proposalTopUpBlock(email, p, opened);
}
/**
 * 2.84.0, the re-review of #327: the owner's rules for B on a top-up Claude proposed (p.topUp.proposal), as for Claude's proposals.
 * Never an admin who recorded the first payment, added its proof or made its pay link (p.topUp.origBy). With ctx (the server always
 * gives it; the admin site cannot know): never while Claude's proposals, or top-up proposals, are switched off (ctx.on false), and only
 * once this admin opened the bank line, and the slip when there is one (ctx.opened, kept on the proposal when it was opened). '' or why.
 */
export function proposalTopUpBlock(email, p, ctx = null) {
  const t = (p && p.topUpOf && p.topUp) || {};
  if (!t.proposal) return '';
  const me = (e) => !!email && !!e && String(e).toLowerCase() === String(email).toLowerCase();
  if ((t.origBy || []).some(me) && !(ctx && ctx.alone === true)) return 'You recorded or added what this top-up corrects. A different admin must confirm it.';
  if (!ctx) return '';
  if (ctx.on === false) return "Claude's proposals are switched off; decide this after they are back on, or reject it.";
  const mine = (ctx.opened || []).find((o) => o && me(o.email)) || {};
  if (!mine.line) return `Open the bank line on this top-up first (Claude proposed it, ${t.proposal}).`;
  if (ctx.needSlip && !mine.slip) return `Open the slip on this top-up first (Claude proposed it, ${t.proposal}).`;
  return '';
}
/**
 * 2.89.0: confirmBlock as a list or a card asks it: alone (alone.js mayAlone) is this admin a super admin who confirms alone now? Then as
 * if they opened the bank line and the slip of a top-up Claude proposed (the server checks that they did, and says so when they did not).
 */
export const cardBlock = (email, p, alone = false) => confirmBlock(email, p, alone === true ? { alone: true, opened: [{ email, line: true, slip: true }] } : null);
/**
 * 2.46.0 (the owner, 22 Dec 2026): when an admin is away, the two who are left can both be stopped by confirmBlock: one re-opened
 * the payment, the other set its amount. Then, and only then, a super admin may confirm it, with a reason. Returns the name of the
 * other admin who handled it, or '' when this is not such a payment. Two different admins have always handled it:
 *   - re-opened by this admin: another admin set the amount after that;
 *   - amount set by this admin: another admin re-opened it.
 * Never for one admin who did both, and never for cash or a payment this admin recorded, or Claude recorded or proved for them.
 */
export function stuckWith(email, p) {
  const low = (e) => String(e || '').toLowerCase(), me = low(email);
  if (!me || !p || !confirmBlock(email, p)) return '';
  if (low(p.recordedBy) === me || (p.proofAddedVia && low(p.proofAddedByEmail) === me) || (p.payLinkBy && low(p.payLinkBy.byEmail) === me)) return ''; // 2.81.0: never the pay link's maker
  const re = p.reopened || {}, am = p.amountFixedBy || {}, reBy = low(re.byEmail), amBy = low(am.byEmail);
  if (!reBy || !amBy || reBy === amBy) return '';
  if (reBy === me) return msOf(am.at) && msOf(am.at) >= msOf(re.at) ? String(am.by || 'another admin') : '';
  return amBy === me ? String(re.by || 'another admin') : '';
}
/**
 * 2.48.0 (the owner, 22 Dec 2026: wrong amounts were confirmed, R225 where the bank had R150): why this payment's amount needs a look
 * before it is confirmed, or ''. Compared with what Claude read on the slip (not when Claude was unsure), or else what the phone
 * read, and with the bank line it was recorded from (lineAmount). A machine can read a slip wrong, so it is not a full stop: the
 * admin corrects the amount, or says why it is right (kept in the log).
 */
export function amountStop(p, lineAmount = null) {
  if (!p) return '';
  const amt = Number(p.amount || 0), differs = (v) => Math.abs(Number(v) - amt) >= 0.01, R = rand; // "R1,500", as on every page (2.57.2)
  if (lineAmount != null && differs(lineAmount)) return `The bank line shows ${R(lineAmount)}, but this payment is ${R(amt)}.`;
  const rr = p.robotRead;
  if (rr && Number(rr.amount) > 0 && ['high', 'medium'].includes(rr.confidence)) return differs(rr.amount) ? `The slip shows ${R(rr.amount)} (read by Claude), but this payment is ${R(amt)}.` : '';
  const seen = ((p.proofRead || {}).amounts || []).map(Number).filter((v) => v > 0);
  return seen.length && seen.every(differs) ? `The slip shows ${seen.map(R).join(' or ')} (read by the phone), but this payment is ${R(amt)}.` : '';
}
/**
 * 2.104.0 (the owner, 26 Dec 2026): a payment was confirmed although the bank statement of its days had no line for it, and only the
 * statement check showed it later. Now, once a saved statement covers the paid date and COVER_DAYS days after it (a transfer can take
 * that long to show), the confirm asks for the payment's bank line, or a reason of NO_LINE_MIN letters that is kept on the payment.
 *   coveredTo  the last day of a saved statement that covers this payment, or '' (no date, or money handed to an admin, which reaches
 *              the bank later with other cash). statements: [{ from, to }] whose lines were saved
 *   bankStop   what the confirm says, or ''. covered: coveredTo's answer; tiedKeys: the payment's bank lines
 *   noLineStop why the typed reason is not enough, or ''
 * Rejecting never asks, and a payment no statement covers yet is confirmed as before, so no member's hold waits for a statement.
 */
export const COVER_DAYS = 3;
export const NO_LINE_MIN = 10;
const DAY_RE = /^\d{4}-\d\d-\d\d$/;
export function coveredTo(p, statements = []) {
  if (!p || !DAY_RE.test(String(p.paidOn || '')) || !Date.parse(p.paidOn) || p.method === 'Cash to an admin' || p.source === 'cash') return '';
  const until = new Date(Date.parse(p.paidOn) + COVER_DAYS * 864e5).toISOString().slice(0, 10);
  return (statements || []).filter((s) => s && s.from && s.to && s.from <= p.paidOn && s.to >= until).map((s) => s.to).sort().pop() || '';
}
export function bankStop(p, { covered = '', tiedKeys = [] } = {}) {
  if (!p || !covered || (tiedKeys || []).length) return '';
  return `The statement to ${fmtDay(covered)} covers this date, but this payment has no bank line. Choose its line, or say why there is none.`;
}
export const noLineStop = (why) => (String(why || '').trim().length < NO_LINE_MIN ? `Say why there is no bank line, in at least ${NO_LINE_MIN} letters (it is kept on the payment).` : '');
/**
 * 2.82.0 (the owner, 24 Dec 2026): an admin withdraws a payment they recorded themselves, when it should never have been recorded
 * (for example a bank line that was the money behind credit added by hand). A withdrawn payment is gone: it leaves To do, the member
 * never sees it, and nothing counts it. Rejecting it would show the member "not accepted" for 7 days for a mistake that was ours.
 * Why this admin may not withdraw this payment, or '' when they may (the server checks the bank lines, cash batches and fixes too):
 *   - only the admin who recorded it: recordedBy, the same email whatever its capitals. A payment Claude recorded for an admin has
 *     that admin's email in recordedBy (adminauth.js asRobot), so that admin may withdraw it; nobody else may, and a payment the
 *     member sent (no recordedBy) never;
 *   - only while it waits for its first check: never one that was confirmed, rejected, undone, re-opened or restored, nor one whose
 *     money was ever applied, nor one with early help marked for Help to finish (two admins made that mark);
 *   - only one recorded from a bank record (the review of #324): from a statement line (source 'statement': one line, Record all,
 *     lines recorded as one payment) or from a deposit on the bank list (source 'deposit'). Its bank line is the proof the money was
 *     there and it is free again after the withdraw. Never cash given to an admin or a slip sent to an admin (source 'cash' or
 *     'proof', or none on an older payment): one admin could make the member's proof or cash vanish quietly, and cash has no bank
 *     line to show up again. Nor one that a different admin added a proof to later (it may be the member's slip); a proof the
 *     recorder added (Claude's picture of the statement line, for the admin it works for) does not stop it. A different admin
 *     rejects those.
 */
export const WITHDRAW_MIN = 10;
/** 2.82.0: the recordings that came from a bank record, the only ones that can be withdrawn. */
export const WITHDRAW_SOURCES = ['statement', 'deposit'];
export const CASH_SLIP_NO = 'Cash and slips must be rejected by a different admin.';
export function withdrawBlock(email, p) {
  if (!p) return 'Payment not found.';
  const me = !!email && !!p.recordedBy && String(p.recordedBy).toLowerCase() === String(email).toLowerCase();
  if (!me) return `Only the admin who recorded ${p.no} can withdraw it. If it is wrong, a different admin rejects it.`;
  if (p.status === 'withdrawn') return `${p.no} was already withdrawn.`;
  if (p.status !== 'to-check') return `${p.no} is ${String(p.status || 'not waiting').replace(/-/g, ' ')}. Only a payment still waiting for its first check can be withdrawn.`;
  if (p.reopened || p.decidedAt || p.undoneAt || p.restored || Number(p.round) > 1 || (Array.isArray(p.earlier) && p.earlier.length)) return `${p.no} was decided before and sent back to check. A different admin must reject it instead.`;
  if (p.applied) return `Money from ${p.no} was already counted. A different admin must deal with it.`;
  if (p.early || p.earlyDone) return `${p.no} has early help marked for Help to finish. Take the mark off first, or ask a different admin to reject it.`;
  const proofByOther = !!(p.proofAddedBy || p.proofAddedByEmail) && String(p.proofAddedByEmail || '').toLowerCase() !== String(email).toLowerCase();
  // 2.102.0: nor one that carries the member's own slip now (linkslip.js), whoever linked it.
  if (!WITHDRAW_SOURCES.includes(p.source) || proofByOther || p.slipLink) return CASH_SLIP_NO;
  return '';
}

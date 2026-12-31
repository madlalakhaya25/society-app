// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.0, Help to finish (the "boost"; the owner's decisions of 22 December 2026). A trial build: it ships switched off, and only a
// super admin can switch it on, writing down when and how the members voted (as the boost pot, pot.js, which is a different thing:
// the pot is the members' extra money kept for any family and never paid back; help to finish is asked for one family and is given
// back as far as late members pay).
//   When    a contribution's collection has ended (parts.collectionEnded: R15,000, day 7, or closed) below R15,000 (the society's
//           limit). 2.55.2, the owner's decision of 22 December 2026, "for now": any amount short of it; until 2.55.1 at least
//           R1,500 had to be missing (BOOST_SHORT, the one place to put a minimum back). Once per death. A full admin starts it on
//           the support request (Check first, then Start), never for their own family. One admin is enough: the server works out every
//           figure, nobody types an amount, and no money leaves the society here: the family is paid through the usual payout steps
//           (filled in, 2 approvers, a different admin pays).
//   Amount  what is missing ÷ the members asked (active, joining fee paid, not on hold, not the family's own member), rounded UP to
//           R5, at most BOOST_MOST, and never more than BOOST_MONTH asked of members in any BOOST_WINDOW days (all boosts opening
//           within that many days of it; 2.55.1: a calendar month let a boost on the 28th and one on the 2nd ask R30 + R30).
//   Timing  it never makes a contribution wait and never gets its own new day: it opens at once, beside what members already pay on
//           Home, or, when a contribution is waiting in line (callline.js), on the day that one opens, so the two come together.
//           It closes after BOOST_DAYS, or as soon as the family can receive R15,000, or when a full admin stops it.
//   Members voluntary: never a due item, never a hold, never a reason for support. Two ways: added to a normal payment (it goes
//           through every usual check and an admin confirms it; the gift is taken when it is confirmed), or in one tap from money
//           paid ahead (only when nothing is owed). Either way the gift is a credit line ("Help to finish L-…"), so every money check
//           sees it: the payment's money first becomes credit, then the gift takes it. Never more than is still missing: the rest of
//           a payment stays the member's credit. Members on hold, the family's own member and members who already helped never see it.
//   Family  what was collected plus what members gave, never above R15,000 (parts.familyMoney), only as far as it was seen in the
//           bank (payout.js withBoost). The family's last payment waits until it closes, so the gifts go in that payment (2.119.0: the
//           final part, as nothing is held back any more; for a family with an amount held before that, its release).
//           2.55.1: it never starts while a payment to the family is filled in, and a gift is taken only while the family can still
//           be paid (giftBlock: approved, not stopped, the held amount not released), so a gift always has a payment to reach them.
//   Back    late contributions for that death go first to the family, until they have R15,000, while the family can still be paid;
//           the rest goes back to the helpers as credit, in proportion to what each gave, up to what they gave (backPlan). 2.55.1:
//           once the family's last payment is made, everything late members pay for that death beyond what the family received
//           goes back to the helpers (before, only money above R15,000 did, so late money could end up in the fund while helpers
//           were owed). Only as far as late members paid and the money was seen in the bank. After BACK_DAYS what is still unpaid
//           is written off, and each helper sees it plainly on Home. Never promised in full. A payment counted in what was given
//           back cannot be undone in the app (undoBlock).
// Kept in societies/{sid}/boosts/{C-…} (gifts by BP number: no page can read it, reads.js) with a short summary on the request
// (request.boost: dates and the total given, for the payout). The vote is in private/boost; society.boost is only { on }.
// 2.55.8: money members paid early, before it was switched on, that two admins marked as early help (earlyrules.js, early.js) gives
// each such member's ask for a family by itself when that family's help to finish opens (applyEarly), as a gift from money paid ahead.
// 2.62.0: one payment can help several families (payment.helps: their numbers; plan.helps: rands for each; a payment sent before
// has boost and plan.boost: rules.helpsOf reads both). Each family keeps its own ask, limits and gift; the payment must cover everything
// owed plus all the help (rules.helpCounts), when it is sent and again when it is confirmed. An undo takes each gift back first when
// nothing of it can have reached the family or come back to the member (ungiveBlock); otherwise it is undone by hand, as before.
// 2.110.0: what is left over of a member's early help after they gave the ask can be added to that same gift (giveMoreInTx, earlymore.js: two
// admins): the gift's amount goes up, and gift.extra keeps each addition. It is one gift and one helper everywhere.
// 2.118.0: a small part of what a member gave one family can be moved to another (movehelp.js: two admins). The first gift's amount goes down
// (gift.out keeps each part that left); the other family's goes up (gift.extra with from), or a gift of only moved money is made there. Whether
// a member gave what a family asks is then gaveAsk, never only "is there a gift": moved money is not their answer to the ask.
// 2.120.0: a family that took an earlier payment as its last one (finalearly.js, request.finalEarly) had its last payment when that part was
// paid. What members paid after that goes back to the helpers, as above; what was there already and was not paid out stays with the fund.
// 2.121.0 (the owner's decision of 29 December 2026): when all the help for such a family was given only after that last payment, none of it can have
// reached the family (helpUnused). Then all of it goes back at once, and everything else that was not paid out stays with the fund.
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as parts from './parts.js';
import { onCall, fail, db, HttpsError } from './core.js';
import { asAdmin, log, notOwnBp, withMember } from './adminauth.js';
import { lineNow } from './callline.js';
import { payOpenFromCredit, openCallsOldestFirst, waitingOf } from './admincalls.js';
import { bankEvidence, bankedWith, creditUse, seenIn, helpKey, tiedOf } from './banked.js';
import { withFullCredit } from './credits.js';
import { earlyLeft, earlyFor, takeEarly, releaseInTx } from './earlyrules.js';
import { rand } from './fmt.js'; // amounts as on every page ("R1,500")

/** BOOST_SHORT (2.55.2: 0, the owner's decision of 22 December 2026, for now; it was 1500): the least that must be missing to start. */
export const BOOST_SHORT = 0, BOOST_STEP = 5, BOOST_MOST = 30, BOOST_MONTH = 50, BOOST_DAYS = 7, BACK_DAYS = 90;
/** 2.55.1: BOOST_MONTH is counted over this many days around a boost's opening day, not by calendar month. */
export const BOOST_WINDOW = 30;
/** A helper sees what came back (or was written off) on Home for this many days after it ended. */
export const SHOW_DAYS = 30;
const DAY = 864e5, c2 = ledger.cents, ms = rules.toMs;
const SYSTEM = { name: 'System', email: '' };
export const boostRef = (sid, no) => db().doc(`societies/${sid}/boosts/${no}`);
export const reqRef = (sid, no) => db().doc(`societies/${sid}/requests/${no}`);
const setRef = (sid) => db().doc(`societies/${sid}/private/boost`);
const NO = /^C-\d{4,6}$/;
const saDay = (t) => new Date(t + 2 * 36e5).toISOString().slice(0, 10);
const saMonth = (t) => saDay(t).slice(0, 7);
/** The credit line of a gift, and of money given back (banked.js HELP_LINE and BACK_LINE read them). */
export const giftWhy = (b) => `Help to finish ${b.callId} (${b.no})`;
export const backWhy = (b) => `Given back: help to finish ${b.callId} (${b.no})`;

/** Is help to finish switched on? Members see only this (society.boost = { on }). */
export const boostOn = (society) => !!(society && society.boost && society.boost.on);

/**
 * What each member is asked: what is missing ÷ the members asked, rounded UP to R5, at most R30, and never past R50 in 30 days
 * with what members were already asked in those days (monthAsked, windowAsked). 0 when that leaves less than R5 (or nobody to ask).
 */
export function boostEach({ short, asked, monthAsked = 0 }) {
  if (!(asked > 0) || !(short > 0)) return 0;
  const share = Math.ceil(short / asked / BOOST_STEP - 1e-9) * BOOST_STEP;
  const left = Math.floor(Math.max(0, BOOST_MONTH - monthAsked) / BOOST_STEP) * BOOST_STEP;
  const n = Math.min(BOOST_MOST, share, left);
  return n >= BOOST_STEP ? n : 0;
}

/** May this member be asked? Active, joining fee paid (when it is in use), not on hold, and not the family's own member (familyBp). */
export function askable(m, society, familyBp) {
  return !!m && m.status === 'active' && !m.onHold && (!rules.feeInUse(society) || rules.regPaid(m)) && m.bp !== familyBp;
}

/**
 * Can help to finish start on this request now? '' when it can, else why not (the admin's words).
 *   r: the request   call: its contribution   collected: what members paid for it   limit: R15,000   on: switched on
 */
export function startBlock({ r, call, collected, limit, on, now = Date.now() }) {
  if (!on) return 'Help to finish is off. A super admin switches it on in Society settings, after members voted.';
  if (!r || r.status !== 'approved') return 'Only an approved request that is not fully paid yet can get help to finish.';
  if (r.boost || r.boostEnded) return 'This family already had help to finish. It is once per death.'; // boostEnded: before its contribution was stopped (2.76.0)
  if (r.potTop) return 'This family has help from the boost pot. A family gets one or the other, never both.';
  if (r.partsStop && r.partsStop.stopped) return 'Further payments to this family are stopped (two full admins).';
  if (r.heldBack && r.heldBack.released) return 'The family\'s last payment was already made.';
  // 2.55.1 (as the pot): never while a payment to the family is filled in. The release of the held amount, and (2.119.0) the final part,
  // is the family's last payment: filled in before help to finish, what members give would have no payment left to reach the family.
  if (r.payout && r.payout.release) return 'The release of the held amount is already filled in, so help to finish cannot start: what members give would have no payment left to reach the family. If nobody has approved it yet, take it back, then start help to finish.';
  if (r.payout && (r.payout.final || !r.payout.part)) return 'The family\'s last payment is already filled in, so help to finish cannot start: what members give would have no payment left to reach the family. If nobody has approved it yet, take it back, then start help to finish.';
  if (r.payout) return 'A payment to this family is filled in and waiting. Pay it first (or take it back, if nobody has approved it yet), then start help to finish.';
  if (!call) return 'This request has no contribution yet.';
  if (!parts.collectionEnded({ collected, limit, open: call.open !== false, openedAt: call.openedAt, now }).ended) return 'Members are still contributing. Help to finish can start once collection has ended (7 days after the contribution opened).';
  const short = c2(limit - collected);
  if (short <= 0) return `${rand(limit)} was collected: nothing is missing.`;
  if (short < BOOST_SHORT) return `Only ${rand(short)} is missing. Help to finish starts when ${rand(BOOST_SHORT)} or more is missing.`;
  return '';
}

/**
 * Where a boost stands now: { open, why }. why: 'stopped' (a full admin stopped it), 'off' (switched off), 'full' (the family can
 * receive R15,000), 'final' (closed at a final early payment), 'waits' (it opens with the contribution waiting in line), 'days' (its days are over), '' (open).
 */
export function boostState(b, now = Date.now(), on = true) {
  if (!b) return { open: false, why: 'none' };
  if (b.finalEarly) return { open: false, why: 'final' }; // 2.121.0: the family took an earlier payment as its last one (finalearly.js)
  if (b.stopped) return { open: false, why: 'stopped' };
  if (b.full) return { open: false, why: 'full' };
  if (!on) return { open: false, why: 'off' };
  if (now < ms(b.opensAt)) return { open: false, why: 'waits' };
  if (now >= ms(b.closesAt)) return { open: false, why: 'days' };
  return { open: true, why: '' };
}
/**
 * 2.55.1: can a gift still reach the family? '' when it can: the request is approved (not paid or rejected), further payments are not
 * stopped and the held amount was not released. Otherwise there is no payment left to carry the gift, so nothing is taken.
 */
export function giftBlock(r) {
  if (!r || r.status !== 'approved') return 'paid';
  if (r.partsStop && r.partsStop.stopped) return 'stopped';
  if (r.heldBack && r.heldBack.released) return 'released';
  return '';
}

/** Still missing for the family: R15,000 less what was collected and what members gave, never below 0. */
export const roomOf = (b, collected, limit) => Math.max(0, c2(limit - collected - Number((b && b.given) || 0)));

/**
 * What this member is asked now (rands), or 0: switched on, open, the member may be asked, and has not helped yet. r: the request,
 * when it was read (2.55.1: nothing is asked once the family can no longer be paid, giftBlock).
 */
export function askFor(m, society, b, now = Date.now(), r = null) {
  if (!boostOn(society) || !b || !boostState(b, now).open || !askable(m, society, b.bp)) return 0;
  if (r && giftBlock(r)) return 0;
  return gaveAsk(b, m.bp) ? 0 : Number(b.each || 0);
}

/**
 * A gift that came with a payment counts when the payment reached the app (at) while the boost was open: it opened, its days were not
 * over, and nobody had stopped it by then. The family reaching R15,000 since then is checked with what is still missing (room).
 */
export function openAt(b, at) {
  const t = ms(at);
  return !!b && t >= ms(b.opensAt) && t < ms(b.closesAt) && !(b.stopped && ms(b.stopped.at) <= t);
}

/**
 * Give from the member's credit to the family, in a transaction (both ways end here: a payment's money became credit just before).
 * Never more than is still missing (room) or the member's credit. Changes member; writes the boost and the request's summary.
 * Returns the rands given (0: nothing, the money stays the member's credit).
 */
export function giveInTx(tx, sid, { member, b, r, want, room, via, at, by, early = false }) {
  const amount = c2(Math.min(Number(want || 0), Number(room || 0), Number(member.credit || 0)));
  if (!(amount > 0) || gaveAsk(b, member.bp)) return 0;
  if (b.callStopped) return 0; // 2.76.0: the contribution was stopped (callstop.js): what was given went back, nothing more is taken
  if (giftBlock(r)) return 0; // 2.55.1: no payment is left to reach the family: the money stays the member's credit
  member.credit = c2(Number(member.credit || 0) - amount);
  rules.creditNote(member, { amount: -amount, reason: giftWhy(b), ...(/^P-\d+$/.test(String(via)) ? { ref: via } : {}), by, at });
  const had = (b.gifts || {})[member.bp]; // 2.118.0: help moved here before they gave the ask (gaveAsk): it stays, and the ask is added to it
  const gifts = { ...(b.gifts || {}), [member.bp]: { amount: c2(c2(had && had.amount) + amount), at, via, ...(early ? { early: true } : {}), ...(had && had.extra ? { extra: had.extra } : {}), ...(had && had.out ? { out: had.out } : {}) } }, given = c2(Number(b.given || 0) + amount), full = c2(room - amount) <= 0;
  tx.update(boostRef(sid, b.no), { gifts, given, givers: giversOf(gifts), ...(full ? { full: true, fullAt: at } : {}) });
  tx.update(reqRef(sid, b.no), { boost: { ...(r.boost || {}), given, ...(full ? { full: true } : {}) } });
  return amount;
}

const sumOf = (list) => c2((list || []).reduce((t, x) => t + c2(x && x.amount), 0));
/** 2.110.0: what was added to a gift (rands): gift.extra [{ amount, pay, fix, at }]; 2.118.0: with from (C-…), moved from that family. */
export const extraOf = (g) => sumOf(g && g.extra);
/** 2.118.0: the part of it that was moved here from another family. */
export const movedIn = (g) => sumOf(((g && g.extra) || []).filter((x) => x && x.from));
/** 2.118.0: what was moved away from a gift to other families: gift.out [{ amount, to: C-…, pay, fix, at }], not in its amount any more. */
export const movedOut = (g) => sumOf(g && g.out);
/** 2.118.0: what the member gave as their answer to the ask: the gift without what was added later, and with what was moved away. */
export const baseOf = (g) => (g ? c2(c2(g.amount) - extraOf(g) + movedOut(g)) : 0);
/** 2.118.0: did this member give this family what it asked? Help moved here from another family is not an answer to the ask. */
export const gaveAsk = (b, bp) => baseOf(((b && b.gifts) || {})[bp]) > 0;
/** How many members have help with this family now (2.118.0: a gift that was moved away whole is kept at R0, and is not one). */
export const giversOf = (gifts) => Object.values(gifts || {}).filter((g) => c2(g && g.amount) > 0).length;
/**
 * 2.110.0: add to a gift this member gave already, in a transaction (earlymore.js; the money became credit just before, takeEarly). The same
 * checks and the same credit line as a gift, and the same gift: its amount goes up, so what is given back later is up to all of it, and the
 * member counts once. Once for each fix. Changes member; writes the boost and the request. Returns the rands added.
 */
export function giveMoreInTx(tx, sid, { member, b, r, want, room, pay, fix, at, by }) {
  const g = (b.gifts || {})[member.bp], amount = c2(Math.min(Number(want || 0), Number(room || 0), Number(member.credit || 0)));
  if (!g || !(amount > 0) || b.callStopped || giftBlock(r) || (g.extra || []).some((x) => x.fix === fix)) return 0;
  member.credit = c2(Number(member.credit || 0) - amount);
  rules.creditNote(member, { amount: -amount, reason: giftWhy(b), ref: pay, by, at });
  const gifts = { ...b.gifts, [member.bp]: { ...g, amount: c2(c2(g.amount) + amount), extra: [...(g.extra || []), { amount, pay, fix, at }] } }, given = c2(Number(b.given || 0) + amount), full = c2(room - amount) <= 0;
  tx.update(boostRef(sid, b.no), { gifts, given, givers: giversOf(gifts), ...(full ? { full: true, fullAt: at } : {}) });
  tx.update(reqRef(sid, b.no), { boost: { ...(r.boost || {}), given, ...(full ? { full: true } : {}) } });
  return amount;
}

/**
 * What goes back to the helpers (pure). gifts: { bp: { amount } }; back: { bp: rands already given back }; seen: the money for this
 * death seen in the bank (contributions and gifts); limit: R15,000. paid (2.55.1): what the family received in all, once the family
 * can no longer be paid (its last payment was made), else null. late (2.55.13): with paid, the money seen in the bank for the
 * contributions marked paid after the family's last payment (lateSeen), or null when not known.
 *   While the family can still be paid, late money goes to the family first, up to R15,000: total = seen − limit.
 *   Once it cannot, what came in beyond what the family received goes back: total = seen − paid (paid is never above the limit),
 *   2.55.13 (the review of 23 December): and never more than late: only money members paid AFTER the family's last payment. Before,
 *   money confirmed in time but seen in the bank only later (the family's last payment was capped at what the bank showed then) went
 *   back to the helpers as if late members had paid it.
 * Never below 0 and never more than was given: the fund keeps only what is left after every helper had all of their gift back.
 * Each helper: total × their gift ÷ everything given, down to the cent (the cents left over stay with the society). Never less than
 * they already had back. Returns { given, total, all: [{ bp, gave, want, had, add }] }.
 */
export function backPlan({ gifts, back, seen, limit, paid = null, late = null }) {
  const list = Object.entries(gifts || {}).map(([bp, g]) => [bp, c2(g && g.amount)]).filter(([, a]) => a > 0);
  const kept = paid == null ? limit : Math.min(limit, Math.max(0, c2(paid)));
  const most = paid != null && late != null ? Math.max(0, c2(late)) : Infinity;
  const given = c2(list.reduce((t, [, a]) => t + a, 0)), total = c2(Math.max(0, Math.min(given, c2(seen) - kept, most)));
  const all = list.map(([bp, gave]) => {
    const want = given > 0 ? Math.floor((total * gave / given) * 100 + 1e-6) / 100 : 0, had = c2((back || {})[bp] || 0);
    return { bp, gave, want, had, add: c2(Math.max(0, want - had)) };
  });
  return { given, total, all };
}

/** How the boost ended, once: everything given back ('back'), written off after BACK_DAYS ('off'), or nobody gave ('none'). */
export function endOf(b, { given, total, now = Date.now(), closed }) {
  if (!closed) return '';
  if (!(given > 0)) return 'none';
  if (total >= given - 0.004) return 'back';
  return now >= ms(b.opensAt) + BACK_DAYS * DAY ? 'off' : '';
}

/**
 * 2.55.13: when the family had its last payment (ms): the request's paidAt, or the latest part's; 0 when not known (older records:
 * then every contribution counts as late, as before).
 */
export function lastPaidAt(r) {
  return Math.max(ms(r && r.paidAt) || 0, ...parts.partsOf(r).map((x) => ms(x.paidAt) || 0));
}
/**
 * 2.55.13: when this member's contribution was marked paid (ms): the confirmed payment that paid it (when it was confirmed), or the
 * credit line that paid it ("Used for L-…"); 0 when not known. history: the member's whole credit history; payments: every payment.
 * reached (2.120.0, a final early payment): when that payment reached the app instead. That family was closed later than it was paid, so
 * money already here on that day must not count as late only because an admin confirmed it (or restored it) afterwards.
 */
export function paidWhen(m, callId, payments, history, reached = false) {
  const how = ((m && m.calls) || {})[callId];
  if (how === 'credit') return Math.max(0, ...(history || []).filter((e) => String(e.reason || '') === `Used for ${callId}` && Number(e.amount) < 0).map((e) => ms(e.at) || 0));
  return Math.max(0, ...(payments || []).filter((p) => p && p.bp === m.bp && p.status === 'confirmed' && (((p.applied || {}).paid) || p.items || []).includes(callId)).map((p) => (reached && ms(p.receivedAt)) || ms(p.decidedAt) || 0));
}
/**
 * 2.121.0: was none of this family's help used? Only for a final early payment (finalearly.js), and only when every gift the family still has
 * was given after its last payment: the gift itself, what was added to it and what was moved here (extra). One given before, at that
 * very moment or at a time not known: no, and the usual rule holds for all of them. b: its help to finish; r: the request.
 */
export function helpUnused(b, r) {
  const at = lastPaidAt(r), gifts = Object.values((b && b.gifts) || {}).filter((g) => c2(g && g.amount) > 0);
  return !!(r && r.finalEarly && at && gifts.length) && gifts.every((g) => [g, ...(g.extra || [])].every((x) => ms(x && x.at) > at));
}
/** 2.55.13: money seen in the bank for the contributions marked paid after the family's last payment (at), or null before it. */
export function lateSeen(ev, { callId, amount, counted, at, reached = false }) {
  if (!at) return null;
  const late = lateOf(ev, { callId, counted, at, reached });
  return late.length ? bankedWith(ev, { callId, amount, members: late }).banked : 0;
}
/** 2.120.0: the members whose contribution came after the family's last payment (at). */
export function lateOf(ev, { callId, counted, at, reached = false }) {
  const late = new Set(withFullCredit(counted, ev.credits).filter((m) => paidWhen(m, callId, ev.payments, m.creditLog, reached) > at).map((m) => m.bp));
  return counted.filter((m) => late.has(m.bp));
}

/** Rands of gifts seen in the bank: each helper's gift line and the money it took (banked.creditUse, under helpKey). 2.119.0: also money added by hand tied to its bank line. */
export function giftsSeen(ev, helpers, b) {
  const seen = seenIn(ev.payments, ev.lineNos);
  return c2(withFullCredit(helpers, ev.credits).reduce((t, m) => t + Math.min(c2(((b.gifts || {})[m.bp] || {}).amount), (creditUse(m.creditLog, seen, undefined, tiedOf(m, ev.handTies))[helpKey(b.callId)] || {}).banked || 0), 0));
}

/* ---------- reads ---------- */

const allOf = (sid, c, key) => ledger.allData(db().collection(`societies/${sid}/${c}`), key, c);
/** What members paid for a contribution (members marked paid × its amount), as the payout counts it. */
export async function collectedOf(sid, callId, members = null) {
  const call = callId ? (await db().doc(`societies/${sid}/calls/${callId}`).get()).data() || null : null;
  const list = members || await allOf(sid, 'members', 'bp');
  const counted = call ? list.filter((m) => (m.calls || {})[callId]) : [];
  return { call, counted, collected: c2(counted.length * Number((call || {}).amount || 0)) };
}

/** 2.55.1: rands asked of each member by the boosts opening less than BOOST_WINDOW days before or after opensAt (ms). */
export function windowAsked(boosts, opensAt) {
  return (boosts || []).filter((x) => Math.abs(ms(x.opensAt) - opensAt) < BOOST_WINDOW * DAY).reduce((t, x) => t + Number(x.each || 0), 0);
}

/** Everything a start needs, worked out by the server (Check first shows it; Start saves it again in a transaction). */
async function startFacts(sid, society, no, now) {
  const r = (await reqRef(sid, no).get()).data();
  if (!r) fail('Request not found.');
  const [members, boosts, line] = await Promise.all([allOf(sid, 'members', 'bp'), allOf(sid, 'boosts', 'no'), lineNow(sid, now)]);
  const { call, collected } = await collectedOf(sid, r.callId, members), limit = Number(society.payout || 15000);
  const block = startBlock({ r, call, collected, limit, on: boostOn(society), now });
  // With a contribution waiting in line, it opens on the day that one opens (the first of them), so members get the two together.
  const waits = Object.entries(line).sort((a, b) => a[1] - b[1])[0] || null;
  const opensAt = waits ? Math.max(now, waits[1]) : now, closesAt = opensAt + BOOST_DAYS * DAY, month = saMonth(opensAt);
  // 2.55.1: what members were asked by help to finish opening within 30 days of this one (either side: one can wait in line).
  const monthAsked = windowAsked(boosts.filter((x) => x.no !== no), opensAt);
  const asked = members.filter((m) => askable(m, society, r.bp)).length, short = c2(limit - collected);
  const each = block ? 0 : boostEach({ short, asked, monthAsked });
  const why = block || (!asked ? 'No member can be asked now.' : !each ? `Members were already asked ${rand(monthAsked)} for help to finish within ${BOOST_WINDOW} days of this one (at most ${rand(BOOST_MONTH)} in any ${BOOST_WINDOW} days). It can start once that is more than ${BOOST_WINDOW} days apart.` : '');
  return { r, call, collected, limit, short, asked, each, monthAsked, month, opensAt, closesAt, waits: waits ? waits[0] : '', why };
}

/** One boost for the admins (full admins only: who gave is never shown, only how many). */
function adminRow(b, collected, limit, on, now) {
  const st = boostState(b, now, on), back = c2(Object.values(b.back || {}).reduce((t, a) => t + Number(a || 0), 0));
  return { no: b.no, callId: b.callId, person: b.person || '', short: b.short, asked: b.asked, each: b.each, opensAt: ms(b.opensAt), closesAt: ms(b.closesAt),
    state: st.open ? 'open' : st.why, given: c2(b.given), givers: Number(b.givers || 0), movedIn: movedOf(b, movedIn), movedOut: movedOf(b, movedOut), back, off: b.done && b.done.kind === 'off' ? c2(b.done.off) : 0,
    done: b.done ? b.done.kind : '', doneAt: b.done ? ms(b.done.at) : 0, by: b.by || '', at: ms(b.at), stopped: b.stopped ? { by: b.stopped.by, why: b.stopped.why, at: ms(b.stopped.at) } : null,
    room: roomOf(b, collected, limit), backUntil: ms(b.opensAt) + BACK_DAYS * DAY, early: earlyGiven(b),
    // 2.61.0: what members contributed for this death now, and the limit, for the progress bar and picture (web/admin/cards.js boostShown).
    collected: c2(collected), limit, ...(b.callStopped ? { callStopped: true } : {}) }; // 2.76.0: its contribution was stopped (callstop.js)
}

/** 2.118.0: help moved here from another family, or away to one (movehelp.js), for the card. */
const movedOf = (b, of) => c2(Object.values((b && b.gifts) || {}).reduce((t, g) => t + of(g), 0));
/** 2.55.8: how many members gave from early help, and how much (only counts: who gave is never shown). 2.118.0: help moved here is not early help. */
export function earlyGiven(b) {
  const of = (x) => (x && x.early ? Math.max(0, c2(c2(x.amount) - movedIn(x))) : c2(extraOf(x) - movedIn(x))), g = Object.values((b && b.gifts) || {}).filter((x) => of(x) > 0); // 2.110.0: and left-over early help added to any gift
  return { n: g.length, amount: c2(g.reduce((t, x) => t + of(x), 0)) };
}

/* ---------- admins ---------- */

/**
 * op 'see' (full admins): the switch, every boost (asked, given, given back, written off), which approved requests could start one
 *   (can: { no: { short, asked, each } }) and why the others with money missing cannot (why: { no: words }).
 * op 'check' | 'start' (full admins, not for their own family): what it would ask, and start it.
 * op 'stop' (full admins): no more asking; what was given stays with the family.
 * op 'back' (full admins): give back now what late members paid (it also runs every night).
 * op 'on' | 'off' (super admins): why is needed; to switch on, when and how members voted.
 * op 'early' (full admins, not for their own family; 2.55.8): use early help money now for this family (applyEarly; it also runs when
 *   help to finish starts and every night).
 */
export const adminBoost = onCall(async (req) => {
  const { sid, op, no, why } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const said = String(why || '').replace(/\s+/g, ' ').trim().slice(0, 200), now = Date.now();
  if (!['see', 'check', 'start', 'stop', 'back', 'on', 'off', 'early'].includes(op)) fail('Choose what to do.');
  if ((op === 'on' || op === 'off') && !admin.super) throw new HttpsError('permission-denied', 'Only a super admin can do this.');
  const set = (await setRef(sid).get()).data() || null, on = boostOn(society), limit = Number(society.payout || 15000);
  if (op === 'see') {
    const [members, boosts, requests] = await Promise.all([allOf(sid, 'members', 'bp'), allOf(sid, 'boosts', 'no'), allOf(sid, 'requests', 'no')]);
    const calls = Object.fromEntries((await allOf(sid, 'calls', 'id')).map((c) => [c.id, c]));
    const got = (id) => c2(members.filter((m) => (m.calls || {})[id]).length * Number((calls[id] || {}).amount || 0));
    const can = {}, whyNot = {};
    if (on) {
      for (const r of requests) {
        const call = calls[r.callId], collected = got(r.callId);
        const block = startBlock({ r, call, collected, limit, on, now });
        if (block && r.status === 'approved' && !r.boost && call && collected < limit) whyNot[r.no] = block;
        if (block) continue;
        const asked = members.filter((m) => askable(m, society, r.bp)).length, short = c2(limit - collected);
        can[r.no] = { short, asked, each: boostEach({ short, asked }) };
      }
    }
    return { on, everOn: !!set, vote: (set && set.vote) || '', by: (set && set.by) || '', at: set ? ms(set.at) : 0, offWhy: (set && set.offWhy) || '',
      list: boosts.map((b) => adminRow(b, got(b.callId), limit, on, now)).sort((a, b) => (a.no < b.no ? 1 : -1)), can, why: whyNot };
  }
  if (op === 'on' || op === 'off') {
    if (op === 'on' && on) fail('Help to finish is already on.');
    if (op === 'off' && !on) fail('Help to finish is already off.');
    if (op === 'on' && said.length < 10) fail('Say when and how the members voted (at least 10 letters).');
    if (op === 'off' && said.length < 3) fail('Say why (it is kept in the log).');
    return db().runTransaction(async (tx) => {
      const at = new Date();
      tx.set(setRef(sid), op === 'on' ? { ...(set || {}), on: true, vote: said, by: admin.name, byEmail: admin.email, at, offWhy: '' } : { ...(set || {}), on: false, offWhy: said, offBy: admin.name, offAt: at });
      tx.set(db().doc(`societies/${sid}`), { boost: { on: op === 'on' } }, { merge: true });
      log(sid, admin, op === 'on' ? 'Switched help to finish on' : 'Switched help to finish off', said, tx);
      return { ok: true, on: op === 'on' };
    });
  }
  if (!NO.test(String(no || ''))) fail('Request not found.');
  if (op === 'back') return { ok: true, ...(await settleBoost(sid, no, now, admin) || { total: 0 }) };
  if (op === 'early') {
    const r = (await reqRef(sid, no).get()).data();
    if (!r || !r.boost) fail('This family has no help to finish.');
    notOwnBp(admin, r.bp, 'help to finish for its family');
    return { ok: true, ...(await applyEarly(sid, no, now, admin)) };
  }
  if (op === 'stop') {
    if (said.length < 3) fail('Say why (it is kept in the log).');
    return db().runTransaction(async (tx) => {
      const b = (await tx.get(boostRef(sid, no))).data(), r = (await tx.get(reqRef(sid, no))).data();
      if (!b || !r) fail('This family has no help to finish.');
      if (b.stopped) fail('It was already stopped.');
      const stopped = { at: new Date(), by: admin.name, byEmail: admin.email, why: said };
      tx.update(boostRef(sid, no), { stopped });
      tx.update(reqRef(sid, no), { boost: { ...(r.boost || {}), stopped: true } });
      log(sid, admin, 'Stopped help to finish', `${no}: ${said} (${rand(b.given)} given by ${Number(b.givers || 0)} members stays with the family)`, tx);
      return { ok: true };
    });
  }
  const f = await startFacts(sid, society, no, now);
  notOwnBp(admin, f.r.bp, 'help to finish for its family');
  if (f.why) fail(f.why);
  const out = { short: f.short, asked: f.asked, each: f.each, most: c2(Math.min(f.each * f.asked, f.short)), // 2.55.2: never more in all than is missing
    opensAt: f.opensAt, closesAt: f.closesAt, waits: f.waits, monthAsked: f.monthAsked };
  if (op === 'check') return out;
  const started = await db().runTransaction(async (tx) => {
    const r = (await tx.get(reqRef(sid, no))).data(), had = (await tx.get(boostRef(sid, no))).data();
    if (had || (r && r.boost)) fail('This family already had help to finish. It is once per death.');
    if (!r || r.status !== 'approved' || r.potTop || r.payout || (r.heldBack && r.heldBack.released)) fail('The request changed. Please open it again.');
    const at = new Date(now), opensAt = new Date(f.opensAt), closesAt = new Date(f.closesAt);
    tx.create(boostRef(sid, no), { no, callId: r.callId, person: r.person || (f.call || {}).person || '', bp: r.bp, short: f.short, asked: f.asked, each: f.each, month: f.month,
      opensAt, closesAt, ...(f.waits ? { waitsFor: f.waits } : {}), at, by: admin.name, byEmail: admin.email, gifts: {}, given: 0, givers: 0, back: {}, active: true });
    tx.update(reqRef(sid, no), { boost: { at, by: admin.name, each: f.each, short: f.short, opensAt, closesAt, given: 0 } });
    log(sid, admin, 'Started help to finish', `${no}: ${rand(f.short)} missing; ${f.asked} members asked ${rand(f.each)} each; open ${saDay(f.opensAt)} to ${saDay(f.closesAt)}${f.waits ? ` (opens with ${f.waits}'s contribution)` : ''}`, tx);
    return { ok: true, ...out };
  });
  // 2.55.8: members who paid early help give their ask from it at once (when it opens later, the nightly run does it). A failure here
  // never undoes the start: the nightly run tries again.
  let early = { members: 0, amount: 0 };
  try { early = await applyEarly(sid, no, Date.now(), admin); } catch (e) { console.error('boost: early help', sid, no, e && e.message); }
  return { ...started, early };
});

/* ---------- giving back ---------- */

/**
 * What goes back to the helpers now, worked out from the records as they are (reads only): { members, call, counted, collected, paid, late:
 * the late money seen in the bank, lateMembers, unused: helpUnused, plan: backPlan }. r: the request; b: its help to finish, or null (nobody helped). 2.120.0:
 * settleBoost pays exactly this back, and a final early payment shows it first, with the request as it would be (finalearly.js).
 */
export async function backFigures(sid, { callId, b, r, limit }) {
  const [members, ev] = await Promise.all([allOf(sid, 'members', 'bp'), bankEvidence(sid)]);
  const { call, counted, collected } = await collectedOf(sid, callId, members), amount = Number((call || {}).amount || 0);
  const cb = call ? bankedWith(ev, { callId, amount, members: counted }).banked : 0, helpers = b ? members.filter((m) => (b.gifts || {})[m.bp]) : [];
  const paid = familyPaid(r), when = { callId, amount, counted, at: lastPaidAt(r), reached: !!(r && r.finalEarly) }, late = paid != null && call ? lateSeen(ev, when) : null;
  // 2.121.0: help that was never used is not limited to what late members paid, only to the money seen in the bank that the family did not get.
  const unused = helpUnused(b, r), plan = backPlan({ gifts: (b || {}).gifts, back: (b || {}).back, seen: c2(cb + (b ? giftsSeen(ev, helpers, b) : 0)), limit, paid, late: unused ? null : late });
  return { members, call, counted, collected, paid, late, lateMembers: paid != null && when.at ? lateOf(ev, when) : [], unused, plan };
}

/**
 * Give back to the helpers what late members paid for this death, as credit (backPlan), and close the boost when it is over: full
 * when the family can receive R15,000, ended when everything was given back, or written off after BACK_DAYS. Each helper is one
 * transaction (the member and the boost), so a failure part way leaves nothing half done, and running it again gives nothing twice.
 * Returns { total, given, added: rands given back now, members, end } or null when there is nothing to do.
 */
export async function settleBoost(sid, no, now = Date.now(), by = SYSTEM) {
  const b = (await boostRef(sid, no).get()).data();
  if (!b || !b.active) return null;
  const society = (await db().doc(`societies/${sid}`).get()).data() || {}, limit = Number(society.payout || 15000);
  const [open, r] = await Promise.all([openCallsOldestFirst(sid), reqRef(sid, no).get().then((d) => d.data() || null)]);
  const { collected, plan } = await backFigures(sid, { callId: b.callId, b, r, limit });
  if (!b.full && roomOf(b, collected, limit) <= 0) await boostRef(sid, no).update({ full: true, fullAt: new Date(now) }); // late money closed it
  let added = 0, n = 0;
  for (const x of plan.all.filter((y) => y.add > 0)) {
    const waiting = await waitingOf(sid, x.bp);
    const got = await withMember(sid, x.bp, async (m, tx) => {
      const cur = (await tx.get(boostRef(sid, no))).data(), wasHeld = !!m.onHold;
      // 2.118.0: never more than the gift is now (a part of it may have been moved to another family since the plan was made).
      const want = Math.min(x.want, c2(((cur.gifts || {})[x.bp] || {}).amount)), add = c2(want - c2((cur.back || {})[x.bp] || 0));
      if (!cur.active || !(add > 0)) return 0;
      m.credit = c2(Number(m.credit || 0) + add);
      rules.creditNote(m, { amount: add, reason: backWhy(b), by: 'The app', at: new Date(now) });
      // Credit pays a contribution that is open, as all credit does (it is "money paid ahead").
      payOpenFromCredit(m, open, society, null);
      if (wasHeld && rules.holdAgain(m, open, { society, waiting, now })) log(sid, SYSTEM, 'Support on hold', rules.holdAgainText(m), tx); // 2.55.2
      tx.update(boostRef(sid, no), { back: { ...(cur.back || {}), [x.bp]: want }, backAt: new Date(now) });
      return add;
    });
    if (got > 0) { added = c2(added + got); n += 1; }
  }
  const fresh = (await boostRef(sid, no).get()).data();
  // Not while a gift still waits for a check (it reached the app while this was open, so it counts when it is confirmed): what late
  // members pay could then never be given back for it.
  const end = await giftWaits(sid, no) ? '' : endOf(fresh, { given: plan.given, total: plan.total, now, closed: !boostState(fresh, now, boostOn(society)).open && boostState(fresh, now).why !== 'waits' });
  if (end) await boostRef(sid, no).update({ active: false, done: { at: new Date(now), kind: end, back: c2(Object.values(fresh.back || {}).reduce((t, a) => t + Number(a || 0), 0)), off: end === 'off' ? c2(plan.given - plan.total) : 0 } });
  if (added > 0 || end) await log(sid, by, 'Help to finish: given back', `${no}: ${rand(added)} to ${n} members now; ${rand(plan.total)} of ${rand(plan.given)} in all${end === 'off' ? `; the rest (${rand(plan.given - plan.total)}) written off after ${BACK_DAYS} days` : end === 'back' ? '; everything was given back' : ''}`);
  return { total: plan.total, given: plan.given, added, members: n, end };
}

/**
 * 2.55.1: what the family received in all once it can no longer be paid (the request is paid: its last payment, or the release of the
 * held amount, was made), else null (it can still be paid: late money goes to the family first, up to R15,000, backPlan).
 */
export function familyPaid(r) {
  if (!r || r.status !== 'paid') return null;
  return c2(Number(r.paidAmount || 0) || parts.paidSoFar(r));
}

/**
 * 2.55.1: the contributions whose help to finish has given something back to the helpers: { callId: C-… }. Read before an undo
 * (undoBlock), so a payment that may have paid for that money is not undone in the app.
 */
export async function givenBack(sid) {
  const list = (await db().collection(`societies/${sid}/boosts`).limit(200).get()).docs.map((d) => d.data());
  return Object.fromEntries(list.filter((b) => b.callId && Object.values(b.back || {}).some((a) => Number(a) > 0)).map((b) => [b.callId, b.no]));
}
/**
 * 2.55.1: why a payment may not be undone in the app, or '': it makes a contribution owed again (ids) whose late money was already
 * given back to the members who helped finish (given: givenBack). That money is never taken back from them, so undoing the payment
 * would leave it given back with nothing paid for it. A person decides (by hand).
 */
export function undoBlock(no, ids, given) {
  const id = [...new Set((ids || []).map(String))].find((x) => (given || {})[x]);
  return id ? `${no} paid ${id}, and money for that death was already given back to the members who helped finish (${given[id]}). Undoing it would give back money that was never paid. Undo it by hand.` : '';
}

/**
 * 2.55.8: members who paid early help (earlyrules.js) give this family what it asks of them from it, as a gift from money paid ahead
 * (giveInTx: the same line and the same checks as "Use R.. of my money paid ahead"). Only while it is open and switched on and the
 * family can still be paid; never the family's own member, a member who left, or one who already gave; never more than the ask, what
 * is still missing or what is kept for this family. A member on hold may give from it: they paid it on purpose, and it changes no hold.
 * Each member is one transaction. only: one BP number (a mark just approved). Returns { members, amount }.
 */
export async function applyEarly(sid, no, now = Date.now(), by = SYSTEM, only = '') {
  const [society, b0, r0] = await Promise.all([db().doc(`societies/${sid}`).get().then((d) => d.data() || {}), boostRef(sid, no).get().then((d) => d.data()), reqRef(sid, no).get().then((d) => d.data())]);
  if (!b0 || !boostOn(society) || !boostState(b0, now).open || giftBlock(r0)) return { members: 0, amount: 0 };
  const members = await allOf(sid, 'members', 'bp');
  const who = members.filter((m) => (!only || m.bp === only) && m.status === 'active' && m.bp !== b0.bp && !gaveAsk(b0, m.bp) && earlyFor(m, b0.callId) > 0);
  if (!who.length) return { members: 0, amount: 0 };
  const { collected } = await collectedOf(sid, b0.callId, members), limit = Number(society.payout || 15000);
  let n = 0, total = 0;
  for (const m0 of who) {
    try {
      const got = await withMember(sid, m0.bp, async (m, tx) => {
        const [b, r] = await Promise.all([tx.get(boostRef(sid, no)).then((d) => d.data()), tx.get(reqRef(sid, no)).then((d) => d.data())]);
        if (!b || !boostState(b, now).open || giftBlock(r) || gaveAsk(b, m.bp) || m.status !== 'active' || m.bp === b.bp) return 0;
        const room = roomOf(b, collected, limit), want = c2(Math.min(Number(b.each || 0), room, earlyFor(m, b.callId)));
        if (!(want > 0)) return 0;
        const at = new Date(now), { amount, pay } = takeEarly(m, { no, callId: b.callId, want, at, by: 'The app' });
        const gave = giveInTx(tx, sid, { member: m, b, r, want: amount, room, via: pay, at, by: 'The app', early: true });
        if (Math.abs(gave - amount) > 0.004) fail('Early help: the amounts do not agree. Nothing was saved.'); // never half a gift
        return gave;
      });
      if (got > 0) { n += 1; total = c2(total + got); }
    } catch (e) { console.error('boost: early help for', sid, no, m0.bp, e && e.message); }
  }
  if (total > 0) await log(sid, by, 'Help to finish: early help used', `${no}: ${rand(total)} from the early help of ${n} members`);
  return { members: n, amount: total };
}

/** Every night (daily.js): each boost still running, after the hold check. A failure for one does not stop the others. */
export async function settleBoosts(sid, now = Date.now()) {
  const list = (await db().collection(`societies/${sid}/boosts`).where('active', '==', true).limit(200).get()).docs.map((d) => d.data());
  const out = [];
  // 2.55.8: early help first, the family whose help opened first first (a boost that opened since yesterday, or a mark approved since).
  for (const b of [...list].sort((x, y) => ms(x.opensAt) - ms(y.opensAt))) {
    try { await applyEarly(sid, b.no, now); } catch (e) { console.error('boost: early help', sid, b.no, e && e.message); }
  }
  for (const b of list) {
    try { out.push(await settleBoost(sid, b.no, now)); } catch (e) { console.error('boost: settle', sid, b.no, e && e.message); }
  }
  return out;
}

/* ---------- members (the messages here are translated: tests/unit/i18n.test.mjs reads this part) ---------- */

function who(req) {
  const t = req.auth && req.auth.token;
  if (!t || t.role !== 'member' || !t.sid || !t.bp) throw new HttpsError('unauthenticated', 'Please sign in again.');
  return { sid: t.sid, bp: t.bp };
}
const openCalls = async (sid) => (await db().collection(`societies/${sid}/calls`).where('open', '==', true).limit(ledger.LEDGER_MAX).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const sentOf = async (sid, bp) => (await db().collection(`societies/${sid}/payments`).where('bp', '==', bp).where('status', '==', 'to-check').limit(50).get()).docs.map((d) => d.data());
/** The member's payment, still being checked, with help for this family (sent: sentOf), or undefined. 2.62.0: either shape. */
const sentFor = (sent, no) => sent.find((p) => rules.helpsOf(p).some((h) => h.no === no));
/** 2.62.0: the help for this family in that payment (rands). */
const sentAmount = (p, no) => c2((rules.helpsOf(p).find((h) => h.no === no) || {}).amount);
/** The member owes nothing now (money paid ahead may be given only then: it pays their own contributions first). */
const owesNothing = (society, m, calls, sent) => !rules.owedItems(society, m, calls, sent).length;

/** "Sipho M.": only a first name and an initial go to members' phones. */
export const shortName = (n) => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0].toUpperCase()}.` : p[0] || ''; };
/** What a helper sees about a gift: given; given back so far; ended: everything back, or written off. Shown SHOW_DAYS after it ended. */
export function mineOf(b, bp, now = Date.now()) {
  const g = (b.gifts || {})[bp];
  if (!g || !(c2(g.amount) > 0)) return null; // 2.118.0: R0: all of it was moved to another family
  if (b.done && now - ms(b.done.at) > SHOW_DAYS * DAY) return null;
  const back = c2((b.back || {})[bp] || 0), ended = b.done && ['off', 'back'].includes(b.done.kind);
  // 2.122.2: at (ms): when this was news, so Home does not thank for old help again. 0 once part came back: that day is not kept.
  const at = ended ? ms(b.done.at) : back > 0 ? 0 : Math.max(0, ...[g, ...(g.extra || [])].map((x) => ms(x.at) || 0));
  return { no: b.no, person: shortName(b.person), gave: c2(g.amount), back, state: ended ? b.done.kind : 'giving', at };
}

/**
 * 2.112.0, the helper bead (the owner, 28 Dec 2026: "editions for every month there is help"): the months in which this member gave help to
 * finish, oldest first (['2026-12']), by the month each one opened (month). One for a month, however many families; however it was given
 * and also once it came back. Not for a contribution that was stopped, nor for a gift taken back because its payment was undone (it is
 * not in gifts any more). 2.118.0: help moved to another family neither takes a month away nor adds one (baseOf). Only this member's own months: never an amount, a family or another member.
 */
export function helperMonths(boosts, bp) {
  const mine = (boosts || []).filter((b) => b && !b.callStopped && gaveAsk(b, bp));
  return [...new Set(mine.map((b) => String(b.month || (ms(b.opensAt) ? saMonth(ms(b.opensAt)) : ''))).filter((m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m)))].sort();
}

/**
 * op 'see': { asks: [{ no, person, amount, until (ms), credit: may give from money paid ahead }], checking: [{ no, person, amount }]:
 * help in a payment still being checked (that family is not asked for again), mine: [mineOf], beads: helperMonths }. Nothing is asked while it
 * is switched off (what a helper gave is still shown).
 * op 'families' (2.105.0): { families: [{ no, call, person }] }: the families this member's own payments help, in any status, so
 *   the page can say which one: the number of the contribution and the short name every member already sees. Nothing of anyone else's.
 * op 'give' { no }: give the amount asked from money paid ahead, in one tap.
 * op 'unkeep' (2.55.8): the member's early help kept for Help to finish becomes money paid ahead again (then it pays what they owe, as
 *   all money paid ahead does). Only the member chooses this; it works also while Help to finish is off.
 */
export const memberBoost = onCall(async (req) => {
  const { sid, bp } = who(req);
  const { op, no } = req.data || {};
  const now = Date.now();
  if (op === 'see') {
    const [society, m, boosts] = await Promise.all([db().doc(`societies/${sid}`).get().then((d) => d.data() || {}), db().doc(`societies/${sid}/members/${bp}`).get().then((d) => d.data()),
      db().collection(`societies/${sid}/boosts`).limit(200).get().then((q) => q.docs.map((d) => d.data()))]);
    if (!m) return { asks: [], checking: [], mine: [], beads: [] };
    const sent = boosts.length ? await sentOf(sid, bp) : [], waits = (b) => gaveAsk(b, bp) ? null : sentFor(sent, b.no);
    // 2.55.1: with the request, so nothing is asked once the family can no longer be paid (giftBlock).
    const open = boosts.filter((b) => askFor(m, society, b, now) > 0 && !waits(b));
    const reqs = open.length ? (await db().getAll(...open.map((b) => reqRef(sid, b.no)))).map((d) => d.data() || null) : [];
    const asks = open.map((b, i) => ({ b, amount: askFor(m, society, b, now, reqs[i] || {}) })).filter((x) => x.amount > 0);
    const free = asks.length && Number(m.credit || 0) > 0 ? owesNothing(society, m, await openCalls(sid), sent) : false;
    return { asks: asks.map(({ b, amount }) => ({ no: b.no, person: shortName(b.person), amount, until: ms(b.closesAt), credit: free && Number(m.credit || 0) >= amount - 0.004 })),
      checking: boosts.filter(waits).map((b) => ({ no: b.no, person: shortName(b.person), amount: sentAmount(waits(b), b.no) })), mine: boosts.map((b) => mineOf(b, bp, now)).filter(Boolean),
      beads: helperMonths(boosts, bp) };
  }
  if (op === 'families') {
    const [mine, boosts] = await Promise.all([db().collection(`societies/${sid}/payments`).where('bp', '==', bp).limit(ledger.LEDGER_MAX).get(), db().collection(`societies/${sid}/boosts`).limit(200).get()]);
    const nos = new Set(mine.docs.flatMap((d) => { const p = d.data(); return [p.boost, ...(Array.isArray(p.helps) ? p.helps : [])]; }).filter(Boolean));
    return { families: boosts.docs.map((d) => d.data()).filter((b) => nos.has(b.no)).map((b) => ({ no: b.no, call: b.callId, person: shortName(b.person) })) };
  }
  if (op !== 'give' && op !== 'unkeep') fail('Please choose one.');
  if (req.auth.token.viewAs) throw new HttpsError('permission-denied', 'Viewing as a member is read only. Nothing can be changed.');
  if (op === 'unkeep') {
    const [society, calls, waiting] = await Promise.all([db().doc(`societies/${sid}`).get().then((d) => d.data() || {}), openCalls(sid), sentOf(sid, bp)]);
    const open = calls.sort((a, b) => ms(a.openedAt) - ms(b.openedAt));
    return withMember(sid, bp, async (m, tx) => {
      if (!(earlyLeft(m) > 0)) fail('Nothing is kept for Help to finish now.');
      const at = new Date(now), wasHeld = !!m.onHold, back = releaseInTx(m, { kind: 'member', at, by: `Member ${bp}` });
      // As all money paid ahead: it pays what the member owes at once, oldest first, and a hold it clears ends (as settleBoost).
      const paid = payOpenFromCredit(m, open, society, null);
      if (wasHeld && rules.holdAgain(m, open, { society, waiting, now })) log(sid, SYSTEM, 'Support on hold', rules.holdAgainText(m), tx);
      log(sid, { name: `Member ${bp}` }, 'Early help made money paid ahead again', `${bp}: ${rand(back)}${paid.length ? ` · used for ${paid.join(', ')}` : ''}`, tx);
      return { ok: true, amount: back, credit: c2(m.credit), paid };
    });
  }
  if (!NO.test(String(no || ''))) fail('Help to finish is closed. Thank you.');
  const b0 = (await boostRef(sid, no).get()).data();
  if (!b0) fail('Help to finish is closed. Thank you.');
  const [society, calls, sent, got] = await Promise.all([db().doc(`societies/${sid}`).get().then((d) => d.data() || {}), openCalls(sid), sentOf(sid, bp), collectedOf(sid, b0.callId)]);
  const limit = Number(society.payout || 15000);
  return withMember(sid, bp, async (m, tx) => {
    const b = (await tx.get(boostRef(sid, no))).data(), r = (await tx.get(reqRef(sid, no))).data();
    if (gaveAsk(b, bp)) fail('You already helped this family. Thank you.');
    if (sentFor(sent, no)) fail('Your help for this family is being checked. Thank you.');
    const want = r ? askFor(m, society, b, now, r) : 0;
    if (!want) fail('Help to finish is closed. Thank you.');
    if (!owesNothing(society, m, calls, sent)) fail('Please pay what you owe first. Your money paid ahead pays your own contributions first.');
    if (Number(m.credit || 0) < want - 0.004) fail('You do not have enough money paid ahead. You can add it to a payment instead.');
    const room = roomOf(b, got.collected, limit);
    if (room <= 0) fail('The family can now receive the full amount. Thank you: nothing more is needed.');
    const amount = giveInTx(tx, sid, { member: m, b, r, want, room, via: 'credit', at: new Date(now), by: `Member ${bp}` });
    log(sid, { name: `Member ${bp}` }, 'Helped to finish from money paid ahead', `${bp}: ${rand(amount)} for ${no}`, tx);
    return { ok: true, amount, credit: c2(m.credit) };
  });
});

/* ---------- end of members ---------- */

/**
 * A payment a member sent with help to finish (member.js saveSlip): the amount asked of them, or 0 when it is not open to them now
 * (then the money is simply theirs: it pays what they owe, and the rest is money paid ahead, as always).
 */
export async function askForSlip(sid, society, member, no, now = Date.now()) {
  if (!boostOn(society) || !NO.test(String(no || ''))) return 0;
  const [b, r] = await Promise.all([boostRef(sid, no).get().then((d) => d.data()), reqRef(sid, no).get().then((d) => d.data() || {})]);
  return b ? askFor(member, society, b, now, r) : 0;
}

/**
 * For adminDecidePayment: each family a payment gives to (2.62.0: one or more, rules.helpsOf, either shape), read before its
 * transaction: [{ no, want: rands chosen, collected, limit }], in the order the member chose them. A family with no record is left out
 * (its money stays the member's money paid ahead).
 */
export async function giftContexts(sid, society, p) {
  const out = [];
  for (const h of rules.helpsOf(p).filter((x) => NO.test(x.no))) {
    const b = (await boostRef(sid, h.no).get()).data();
    if (!b) continue;
    const { collected } = await collectedOf(sid, b.callId);
    out.push({ no: h.no, want: h.amount, collected, limit: Number(society.payout || 15000) });
  }
  return out;
}
/** In a transaction, before anything is written: the boost and the request as they are now. */
export async function giftRead(tx, sid, ctx) {
  const [b, r] = await Promise.all([tx.get(boostRef(sid, ctx.no)), tx.get(reqRef(sid, ctx.no))]);
  return { b: b.data() || null, r: r.data() || null };
}
/** 2.62.0: giftRead for each family (giftContexts), in the same order. */
export const giftReads = (tx, sid, ctxs) => Promise.all((ctxs || []).map((ctx) => giftRead(tx, sid, ctx)));
/**
 * Then, after the payment's money became credit: give what the member chose for this family (ctx.want), when the payment reached the
 * app while it was open and something is still missing. Returns the rands given (0: it all stays the member's money paid ahead).
 */
export function giveFromPayment(tx, sid, ctx, { b, r }, { member, p, by, at }) {
  if (!b || !r || !openAt(b, p.receivedAt) || b.bp === member.bp) return 0;
  return giveInTx(tx, sid, { member, b, r, want: Number(ctx.want), room: roomOf(b, ctx.collected, ctx.limit), via: p.no, at, by });
}

/**
 * 2.62.0: why the gift a payment gave this family cannot be taken back in the app when the payment is undone, or ''. pay: the payment;
 * bp: its member; amount: what it gave (applied). Only while nothing of it can have reached the family or come back to the member:
 * the record has the gift from this payment, nothing was given back to the member, it is still running, the family can still be paid
 * and no payment to the family is filled in or was made since the gift. Otherwise a person decides (undone by hand), as before.
 * 2.76.0: when the family's contribution was stopped (callstop.js), all of the gift came back to the member already: nothing stops
 * the undo then, and nothing is taken back again (giftIsBack). Not while the stop still has to give it back.
 */
export const giftIsBack = (b, bp) => !!(b && b.callStopped && (b.gifts || {})[bp]) && Math.abs(c2((b.back || {})[bp]) - c2(b.gifts[bp].amount)) < 0.005;
export function ungiveBlock({ b, r, bp, pay, amount }) {
  const g = b && (b.gifts || {})[bp];
  if (!g || g.via !== pay || Math.abs(baseOf(g) - c2(amount)) > 0.004) return `${pay}'s help is not on ${b ? b.no : 'the family'}'s help to finish as it was given`;
  // 2.118.0: before the stopped contribution below: what was moved did not come back to the member with it, another family has it.
  if (movedOut(g) > 0) return `${rand(movedOut(g))} of it was moved to help finish for ${[...new Set(g.out.map((x) => x.to))].join(' and ')}`;
  if (giftIsBack(b, bp)) return '';
  if (movedIn(g) > 0) return `${rand(movedIn(g))} moved from another family was added to it for ${b.no}`; // 2.118.0
  if (extraOf(g) > 0) return `${rand(extraOf(g))} of left-over early help was added to it for ${b.no}`; // 2.110.0
  if (c2((b.back || {})[bp]) > 0) return `money was already given back to ${bp} for ${b.no}`;
  if (!b.active) return `help to finish for ${b.no} has ended`;
  if (giftBlock(r)) return `the family of ${b.no} was paid or cannot be paid any more`;
  if (r.payout) return `a payment to the family of ${b.no} is filled in`;
  if (parts.partsOf(r).some((x) => (ms(x.paidAt) || 0) >= (ms(g.at) || 0))) return `the family of ${b.no} was paid a part since the gift`;
  return '';
}
/**
 * 2.62.0: take a gift back in the undo's transaction (after ungiveBlock said ''): the money comes back to the member's money paid ahead
 * with the same line as the gift, the other way ("Help to finish L-… (C-…)", +amount, so the credit history and the nightly check add
 * up), and the family's record and request no longer count it. The family is asked again from this member (they have not given).
 * Changes member; writes the boost and the request. Returns the rands taken back.
 */
export function ungiveInTx(tx, sid, { member, b, r, pay, by, at, collected, limit }) {
  if (giftIsBack(b, member.bp)) return 0; // 2.76.0: it is in the member's money paid ahead already
  const g = (b.gifts || {})[member.bp], amount = c2(g.amount);
  member.credit = c2(Number(member.credit || 0) + amount);
  rules.creditNote(member, { amount, reason: giftWhy(b), ref: pay, by, at });
  const { [member.bp]: _gone, ...gifts } = b.gifts || {}, given = c2(Number(b.given || 0) - amount);
  const full = roomOf({ given }, collected, limit) <= 0; // it was full only because of this gift: it asks again
  tx.update(boostRef(sid, b.no), { gifts, given, givers: giversOf(gifts), ...(b.full && !full ? { full: false, fullAt: null } : {}) });
  const rb = { ...(r.boost || {}), given };
  if (rb.full && !full) delete rb.full;
  tx.update(reqRef(sid, b.no), { boost: rb });
  return amount;
}

/**
 * 2.62.0: for an undo, read before its transaction: each family a confirmed payment gave to (rules.helpsGiven, either shape):
 * [{ no, want: rands given, collected, limit }].
 */
export async function ungiveContexts(sid, society, p) {
  const out = [];
  for (const h of rules.helpsGiven(p)) {
    const b = NO.test(h.no) ? (await boostRef(sid, h.no).get()).data() : null;
    out.push({ no: h.no, want: h.amount, collected: b ? (await collectedOf(sid, b.callId)).collected : 0, limit: Number(society.payout || 15000) });
  }
  return out;
}
/**
 * 2.62.0: undo a payment's gifts (in the undo's transaction; reads: giftReads of ctxs, made before anything was written). Refused
 * (fail) when any of them cannot be taken back (ungiveBlock): then the payment is undone by hand, as before 2.62.0. Changes member.
 * Returns [{ no, amount }] taken back (amount 0: it had come back already, giftIsBack).
 */
export function ungiveAll(tx, sid, ctxs, reads, { member, pay, by, at }) {
  const why = ctxs.map((ctx, i) => (reads[i].b ? ungiveBlock({ b: reads[i].b, r: reads[i].r, bp: member.bp, pay, amount: ctx.want }) : `${ctx.no} has no help to finish`)).filter(Boolean);
  if (why.length) fail(`${pay} gave ${rules.helpWords(ctxs.map((x) => ({ no: x.no, amount: x.want })))}, and it cannot be taken back in the app: ${why.join('; ')}. Undo it by hand.`);
  return ctxs.map((ctx, i) => ({ no: ctx.no, amount: ungiveInTx(tx, sid, { member, b: reads[i].b, r: reads[i].r, pay, by, at, collected: ctx.collected, limit: ctx.limit }) }));
}

/** Is a payment with help for this family still waiting for a check? 2.62.0: either shape (a payment can help several families). */
const giftWaits = async (sid, no) => (await db().collection(`societies/${sid}/payments`).where('status', '==', 'to-check').limit(ledger.LEDGER_MAX).get()).docs.some((d) => rules.helpsOf(d.data()).some((h) => h.no === no));
/**
 * For the payout (payout.js): is the boost still asking, or a payment for it still waiting for a check? Then the family's last payment
 * waits (the final part, 2.119.0, or the release of an amount held before that), and so does finishing the family with no payment (finish: true; tx: the boost is read in that transaction).
 */
export async function boostBusy(sid, r, now = Date.now(), { tx = null, finish = false } = {}) {
  if (!r || !r.boost) return '';
  const b = (await (tx ? tx.get(boostRef(sid, r.no)) : boostRef(sid, r.no).get())).data();
  const st = boostState(b, now), release = !!(r.heldBack && !r.heldBack.released);
  if (st.open || st.why === 'waits') return `Help to finish is still open for this family, until ${saDay(ms(b.closesAt))}. ${finish ? 'Finishing waits until it closes, so what members give can still reach the family.' : `${release ? 'The release of the held amount' : 'The final part'} waits until it closes, so it can include what members gave.`}`;
  return await giftWaits(sid, r.no) ? `A payment with help to finish for this family is still waiting for a check. Confirm or reject it first, then ${finish ? 'finish' : release ? 'fill in the release' : 'fill in the final part'}.` : '';
}

/** For the bank check of a payout: how much of what members gave this family was seen in the bank. */
export async function boostSeen(sid, r, ev) {
  if (!r || !r.boost || !(Number(r.boost.given) > 0)) return 0;
  const b = (await boostRef(sid, r.no).get()).data();
  if (!b) return 0;
  const helpers = (await db().getAll(...Object.keys(b.gifts || {}).map((bp) => db().doc(`societies/${sid}/members/${bp}`)))).map((d) => d.data()).filter(Boolean);
  return giftsSeen(ev, helpers, b);
}

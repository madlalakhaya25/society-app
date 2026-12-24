// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.23.0: what the member is told about a support hold (the owner's rule of 16 Dec 2026). A hold's end time is when the payment
// REACHED US (not when an admin checks it; 2.59.3: the hold itself ends only once an admin has checked everything late), and support
// is back after a 72-hour gap: from the day after the day the 72 hours end (2.24.0; it was 48 hours in 2.23.0, both the owner's
// decision of 16 Dec 2026). The same rule as the server (rules.HOLD_GAP_HOURS and holdWindow; a unit test checks they agree). Plain
// functions, no page access.

/** The gap after a payment reaches us, in hours (rules.HOLD_GAP_HOURS). */
export const HOLD_GAP_HOURS = 72;
const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10); // South African date (UTC+2, no daylight saving)

/** The first South African day support is back for a hold that ended at endMs: the day after endMs + 72 hours (yyyy-mm-dd). */
export function backFrom(endMs) {
  return saDay(endMs + HOLD_GAP_HOURS * 36e5 + 864e5);
}

/**
 * When the money that ends this hold was all in: the hold ends at the latest payment that put money on something late, whatever order
 * the admins confirm them in (the server's rules.holdEndAt). So every payment waiting for a check counts (with two or more waiting,
 * which of them pays what is late depends on that order: the later day is said, never one that could be too early), and every
 * confirmed one that arrived during the hold and put money on a contribution that was late (wasLate(id, ms): was it late then?
 * without it: one the hold is for). ms, never before the hold began.
 */
export function lastIn(me, payments, msOf, wasLate = null) {
  const h = (me && me.onHold) || {}, since = msOf(h.since), ids = [h.callId, ...(Array.isArray(h.also) ? h.also : [])];
  const late = (id, t) => ids.includes(id) || !!(wasLate && wasLate(id, t));
  const counts = (p, t) => {
    if (p.status === 'to-check') return true;
    if (p.status !== 'confirmed' || !(t > since)) return false;
    const a = p.applied || {}, part = Number((a.parts || {}).contrib) > 0 ? Object.keys(a.short || {}) : [];
    return [...(a.paid || []), ...part, ...(p.paidByCredit || [])].some((id) => id !== 'REG' && late(id, t));
  };
  return (payments || []).reduce((m, p) => { const t = msOf(p && p.receivedAt); return t > m && counts(p, t) ? t : m; }, since);
}

/**
 * The member's hold as the page tells it, or null when there is nothing to say:
 *   { kind: 'unpaid' }        on hold, and something late is not paid yet (2.55.6: also when only part of it was sent)
 *   { kind: 'sent', from }    on hold, payments for all that is late are waiting for a check: support is back from `from` once checked
 *   { kind: 'gap', from }     the hold ended and the 72 hours (to the end of that day) are not over yet: back from `from`
 * me: the member record (onHold, holds)   payments: her payments   msOf: reads a stored time as ms   now: ms
 * late(list): is something still late once these waiting payments are counted (app.js stillLate)? Without it: do they pay what the
 * hold is for (their plan; an older payment with no plan, what it names)?   wasLate(id, ms): see lastIn
 */
export function holdState(me, payments, msOf, now = Date.now(), late = null, wasLate = null) {
  const h = me && me.onHold;
  if (h && msOf(h.since)) {
    const ids = [h.callId, ...(Array.isArray(h.also) ? h.also : [])].filter(Boolean);
    const left = late || ((list) => !ids.every((i) => list.some((p) => ((p.plan && p.plan.paid) || p.items || []).includes(i))));
    const sent = (payments || []).filter((p) => p && p.status === 'to-check' && msOf(p.receivedAt)).sort((a, b) => msOf(a.receivedAt) - msOf(b.receivedAt));
    if (!sent.some((_, i) => !left(sent.slice(0, i + 1)))) return { kind: 'unpaid' };
    return { kind: 'sent', from: backFrom(lastIn(me, payments, msOf, wasLate)) };
  }
  const last = ((me && me.holds) || []).filter((x) => x && !x.void && msOf(x.until)).sort((a, b) => msOf(b.until) - msOf(a.until))[0];
  if (!last) return null;
  const from = backFrom(Math.max(msOf(last.until), msOf(last.since) || 0));
  return from > saDay(now) ? { kind: 'gap', from } : null;
}

/** How many days Home says support is back after a hold. */
export const BACK_SHOW_DAYS = 7;

/**
 * 2.80.0: the South African day support came back (yyyy-mm-dd), for BACK_SHOW_DAYS days from that day, else ''. Only after a hold that
 * was really paid for (ended by a payment or by money paid ahead, never one the app took back or a stopped contribution), and only once
 * its 72 hours are over (holdState says 'gap' until then).
 */
export function backAgain(me, msOf, now = Date.now()) {
  if (!me || (me.onHold && msOf(me.onHold.since))) return '';
  const last = (me.holds || []).filter((x) => x && !x.void && msOf(x.until)).sort((a, b) => msOf(b.until) - msOf(a.until))[0];
  if (!last || !['payment', 'credit'].includes(last.endedBy)) return '';
  const from = backFrom(Math.max(msOf(last.until), msOf(last.since) || 0));
  return from <= saDay(now) && from > saDay(now - BACK_SHOW_DAYS * 864e5) ? from : '';
}

/**
 * A payment still being checked (held ones too), or one not accepted or undone in the last 7 days: Home then keeps its usual card,
 * so that news is never shown inside the "Siyabonga, supported again" one.
 */
export const paymentNews = (payments, msOf, now = Date.now()) => (payments || []).some((p) => p.status === 'to-check'
  || (['rejected', 'undone'].includes(p.status) && now - msOf(p.status === 'undone' ? p.undoneAt : p.decidedAt) < BACK_SHOW_DAYS * 864e5));


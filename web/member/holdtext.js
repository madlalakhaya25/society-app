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
 * The member's hold as the page tells it, or null when there is nothing to say:
 *   { kind: 'unpaid' }        on hold, and something late is not paid yet (2.55.6: also when only part of it was sent)
 *   { kind: 'sent', from }    on hold, payments for all that is late are waiting for a check: support is back from `from` once checked
 *   { kind: 'gap', from }     the hold ended and the 72 hours (to the end of that day) are not over yet: back from `from`
 * me: the member record (onHold, holds)   payments: her payments   msOf: reads a stored time as ms   now: ms
 * late(list): is something still late once these waiting payments are counted (app.js stillLate)? Without it: do they pay what the
 * hold is for (their plan; an older payment with no plan, what it names)?
 */
export function holdState(me, payments, msOf, now = Date.now(), late = null) {
  const h = me && me.onHold;
  if (h && msOf(h.since)) {
    const ids = [h.callId, ...(Array.isArray(h.also) ? h.also : [])].filter(Boolean);
    const left = late || ((list) => !ids.every((i) => list.some((p) => ((p.plan && p.plan.paid) || p.items || []).includes(i))));
    const sent = (payments || []).filter((p) => p && p.status === 'to-check' && msOf(p.receivedAt)).sort((a, b) => msOf(a.receivedAt) - msOf(b.receivedAt));
    // The hold ends when the last payment needed reached us (the server's rules.holdEndAt), never at an earlier part of the money.
    const n = sent.findIndex((_, i) => !left(sent.slice(0, i + 1)));
    if (n < 0) return { kind: 'unpaid' };
    return { kind: 'sent', from: backFrom(Math.max(msOf(sent[n].receivedAt), msOf(h.since))) };
  }
  const last = ((me && me.holds) || []).filter((x) => x && !x.void && msOf(x.until)).sort((a, b) => msOf(b.until) - msOf(a.until))[0];
  if (!last) return null;
  const from = backFrom(Math.max(msOf(last.until), msOf(last.since) || 0));
  return from > saDay(now) ? { kind: 'gap', from } : null;
}

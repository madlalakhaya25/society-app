// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The way back (the owner, 24 Dec 2026): while support is on hold, Home shows the steps to get it back, one after the other, with the
// day. The day decides whether a family believes it is supported, so it comes from the rule the server uses (holdtext.js backFrom,
// rules.holdWindow; tests/unit/wayback.test.mjs confirms payments with the server's own code and compares the days), and there is
// none whenever it is not certain. Plain functions, no page access; app.js puts the words in the member's language.
import { backFrom, holdState } from './holdtext.js';
import { dueFor } from './streak.js';

const cents = (n) => Math.round(Number(n || 0) * 100) / 100;
const sum = (list) => cents(list.reduce((t, o) => t + Number(o.amount || 0), 0));
/** The first moment of a South African day (yyyy-mm-dd), in ms. */
const dayStart = (d) => Date.parse(d + 'T00:00:00+02:00');

/**
 * "Pay one contribution first": what is still to pay for the oldest one, when more than one contribution is owed, else 0. Not while
 * the joining fee is owed: money pays that first, so R75 would not pay a contribution.
 */
export function firstPay(owed) {
  const list = owed || [];
  return list.length > 1 && list.every((o) => o.no !== 'REG') ? Number(list[0].amount) : 0;
}

/**
 * Where a member whose support is on hold (or in the 72 hours after it) stands. null when there is nothing to show.
 *   kind   'pay'      something late is not paid: `from` is the day IF `need` reaches us today and all of it is checked in time
 *          'sent'     everything late is sent and waits for a check: `from` counts from the last payment that reached us
 *          'gap'      paid and checked, the 72 hours are running: `from` is the day
 *          'unclear'  on hold, and the day cannot be said for certain: no `from`
 *   need   what must reach us for that day: money pays the oldest first, so everything up to the last item that is late, or that
 *          falls due before that day (it would put support on hold again)
 *   soon   { amount, due }: 'sent' and 'gap' only: still to pay before that day, or support goes on hold again
 *   credit true: their money paid ahead is enough for everything late; the next hold check uses it, so nothing is asked for
 *   total  all that is owed now   checking: a payment waits for a check
 *   rows   [{ no, state: 'paid' | 'sent' | 'open', … }], in the order money pays them; paid: during this hold
 * Given: me, payments (theirs), calls (every contribution), owedOf(payments): what is owed once the waiting ones among them are
 * counted (app.js owedNow), isLate(item), dueOf(item) in ms, feeOpen: the joining fee is not paid, msOf: reads a stored time, now: ms.
 * notBefore (2.123.0): the first day anybody on the membership is supported while everybody still waits (their own waiting period), else ''.
 * The server stops a death for the hold and for the wait (rules.holdStops, waiting.waitStop), so support is back on the later of the two
 * days: then `from` is that day (later: true), and need and soon count what falls due before it.
 * callsOk: false when the closed contributions could not be read: then no day is said (review of 24 Dec, B1).
 */
export function wayBack({ me, payments = [], calls = [], callsOk = true, owedOf, isLate, dueOf, feeOpen = false, msOf, now = Date.now(), notBefore = '' }) {
  if (!me || me.status !== 'active') return null;
  // A contribution the page does not have (closed since the visit began, or not read) counts as late: a payment for it may then make
  // the day later than the server's, never earlier (review of 24 Dec, B1).
  const wasLate = (id, t) => { const c = calls.find((x) => x.id === id), due = c ? dueFor(me, c, msOf) : 0; return c ? due > 0 && t > due : true; };
  const h = holdState(me, payments, msOf, now, (list) => owedOf(list).some(isLate), wasLate);
  if (!h) return null;
  const waiting = payments.filter((p) => p.status === 'to-check'), owed = owedOf(payments), all = owedOf([]), total = sum(owed);
  const rows = paidRows(me, payments, msOf).filter((r) => !all.some((o) => o.no === r.no))
    .concat(all.map((o) => { const left = owed.find((x) => x.no === o.no); return left ? { ...left, state: 'open' } : { ...o, state: 'sent' }; }));
  const out = { kind: h.kind === 'unpaid' ? 'pay' : h.kind, from: h.from || '', later: false, need: 0, soon: null, credit: false, total, checking: waiting.length > 0, rows };
  const wait = () => { if (notBefore > out.from) { out.from = notBefore; out.later = true; } };
  const before = (from) => owed.filter((o) => dueOf(o) < dayStart(from));
  if (out.kind !== 'pay') {
    wait();
    const list = before(out.from).filter((o) => dueOf(o) > 0);
    if (list.length) out.soon = { amount: sum(list), due: Math.min(...list.map(dueOf)) };
  } else {
    // Paid at any time today, the money is in today: the day is the same from now until midnight.
    out.from = backFrom(Math.max(now, msOf(me.onHold.since)));
    wait();
    const last = owed.reduce((n, o, i) => (isLate(o) || dueOf(o) < dayStart(out.from) ? i : n), -1);
    out.need = sum(owed.slice(0, last + 1));
  }
  if (out.kind === 'gap') return out;
  const late = all.reduce((n, o, i) => (isLate(o) ? i : n), -1), own = feeOpen ? 0 : cents(me.credit), one = all[0];
  out.credit = !waiting.length && late >= 0 && own >= cents(all.slice(0, late + 1).reduce((t, o) => t + o.amount + Number(o.credit || 0), 0));
  // Not certain: the closed contributions could not be read, the joining fee is owed too (contributions count only once it is paid), an admin is asking whether two payments are
  // the same money, a payment does not say what it pays, money paid ahead is about to pay some of it, or nothing is left to pay.
  if (!callsOk || all.some((o) => o.no === 'REG') || waiting.some((p) => p.held || !p.plan) || (one && own >= cents(one.amount + Number(one.credit || 0))) || (out.kind === 'pay' && !(out.need > 0))) {
    return { ...out, kind: 'unclear', from: '', later: false, need: 0, soon: null };
  }
  return out;
}

/** The contributions paid during this hold (or the one that just ended), so the member sees how far they are: [{ no, state: 'paid' }]. */
function paidRows(me, payments, msOf) {
  const h = me.onHold || (me.holds || []).filter((x) => x && !x.void).sort((a, b) => msOf(b.until) - msOf(a.until))[0] || {};
  const ids = new Set([h.callId, ...(Array.isArray(h.also) ? h.also : [])]);
  for (const p of payments) {
    if (p.status !== 'confirmed' || !(msOf(p.receivedAt) > msOf(h.since))) continue;
    [...((p.applied || {}).paid || []), ...(p.paidByCredit || [])].forEach((id) => ids.add(id));
  }
  return [...ids].filter((id) => /^L-/.test(String(id || '')) && (me.calls || {})[id]).sort().map((no) => ({ no, state: 'paid' }));
}

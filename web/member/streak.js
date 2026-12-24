// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: two short lines for Home. While a contribution is unpaid and not yet due: how many days are left (or, with extra time
// an admin gave, "You have until …"). When everything is paid: how many contributions in a row were paid on time. Plain functions,
// no page access (the unit tests check them).
//
// On time: the payment for it reached us before its due time (the member's own extended time, when extra time was given), or it
// was paid from credit, and the member was never on hold for it. The due time is the server's (rules.callDue and memberDue).
// 2.27.2: member.calls[id] says only 'paid' or 'credit', never which payment, so the payment that paid it is found among the
// member's own confirmed payments (applied.paid, or items for older ones), and the due time is worked out as the server does.

const DAY = 864e5;
const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10); // South African date (UTC+2, no daylight saving)
/** Days to pay a contribution after it opens: rules.PAY_DAYS on the server (a unit test checks they agree). */
export const PAY_DAYS = 5;

/**
 * When a contribution must be paid by, as the server's rules.callDue: PAY_DAYS after it opened, but never earlier than the due time
 * saved on it (a contribution saved with 48 hours, before 2.16.0, has the 5 days too). 0 when it has no due time.
 */
export function callDue(call, msOf) {
  const saved = msOf(call && call.due), opened = msOf(call && call.openedAt);
  return saved ? Math.max(saved, opened ? opened + PAY_DAYS * DAY : 0) : 0;
}

/** When this member must pay a contribution (rules.memberDue): its due time, or later when two admins gave this member extra time on it. */
export function dueFor(me, call, msOf) {
  const base = callDue(call, msOf);
  const x = me && me.extra && call ? me.extra[call.id] : null;
  const until = x ? msOf(x.until) : 0;
  return base && until > base ? until : base;
}

/** Whole South African days from today to the day of dueMs: 0 = due today, 1 = tomorrow. Null when past or no date. */
export function daysLeft(dueMs, now = Date.now()) {
  if (!dueMs || dueMs < now) return null;
  return Math.round((Date.parse(saDay(dueMs)) - Date.parse(saDay(now))) / DAY);
}

/**
 * The countdown for Home's money card, for the contribution due first (registration fee left out), or null:
 *   { kind: 'extra', id, person, until }         extra time was given: "You have until {date} for the late {name}."
 *   { kind: 'due', id, person, amount, n, due }  "R{amount} for the late {name} is due in {n} days ({date})." (n 0: today)
 */
export function countdown(me, owed, calls, msOf, now = Date.now()) {
  const byId = Object.fromEntries((calls || []).map((c) => [c.id, c]));
  const list = (owed || []).filter((o) => o.no !== 'REG' && byId[o.no])
    .map((o) => ({ o, due: dueFor(me, byId[o.no], msOf) })).filter((x) => x.due >= now).sort((a, b) => a.due - b.due);
  if (!list.length) return null;
  const { o, due } = list[0];
  if (me && me.extra && me.extra[o.no] && msOf(me.extra[o.no].until) > callDue(byId[o.no], msOf)) return { kind: 'extra', id: o.no, person: o.person || '', until: due };
  return { kind: 'due', id: o.no, person: o.person || '', amount: o.amount, n: daysLeft(due, now), due };
}

/** Was the member on hold for this contribution (an ended hold that was not lifted by the app itself, or on hold now)? */
function heldFor(me, id) {
  const now = me.onHold && (me.onHold.callId === id || (me.onHold.also || []).includes(id));
  return !!now || (me.holds || []).some((h) => h && !h.void && (h.callId === id || (h.also || []).includes(id)));
}

/**
 * Was this contribution paid on time? 'credit': paid from money paid ahead, on time. 'paid': one of the member's confirmed payments
 * that paid it (applied.paid when the app kept it, else the items it was sent for) reached us by the member's due time. A paid
 * contribution with no such payment to look at is not counted as on time: the app never says "on time" without knowing.
 */
function paidOnTime(paid, call, due, payments, msOf) {
  if (paid === 'credit') return true;
  const mine = (payments || []).filter((p) => p && p.status === 'confirmed' && (((p.applied && p.applied.paid) || p.items || []).includes(call.id)));
  return mine.some((p) => { const at = msOf(p.receivedAt); return at && due && at <= due; });
}

/**
 * How many contributions in a row, newest first, this member paid on time. Counts only contributions the member owed (active,
 * joined or came back before it was due). Stops at the first one paid late, put on hold for, or not paid. 0 when the newest
 * was not on time. A contribution that was stopped (2.76.0) counts for nobody: it never breaks the row.
 *   me: the member record   calls: every contribution { id, openedAt, due, firstDue }   payments: the member's own payments
 */
export function onTimeStreak(me, calls, payments, msOf, now = Date.now()) {
  if (!me || me.status !== 'active') return 0;
  const since = Math.max(msOf(me.joinedAt), msOf(me.rejoinedAt));
  const owed = (calls || []).filter((c) => { if (c.stopped) return false; const d = msOf(c.firstDue || c.due); return d && (!since || since < d); })
    .sort((a, b) => msOf(b.openedAt) - msOf(a.openedAt) || String(b.id).localeCompare(String(a.id)));
  let n = 0;
  for (const c of owed) {
    const paid = (me.calls || {})[c.id], due = dueFor(me, c, msOf);
    if (!paid) { if (c.open !== false && due > now) continue; break; } // still open and not due yet: not counted
    if (heldFor(me, c.id)) break;
    if (!paidOnTime(paid, c, due, payments, msOf)) break;
    n += 1;
  }
  return n;
}

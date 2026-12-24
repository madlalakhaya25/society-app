// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// One contribution at a time (2.50.0, the owner's decision of 22 Dec 2026: "bring in the pending or approved one at a time").
// When a death is approved while members still have time to pay another contribution, it waits in line. Its contribution opens by
// itself once the one before it has had its full time to pay (rules.PAY_DAYS), so members never get two new contributions to pay in
// the same days. Everything after that counts from the day it opens, as always: the due time, reminders, holds, extra time and the
// 7 days of collection.
//   societies/{sid}/private/line: { waiting: [C-…, in the order they were approved], callId: the contribution opened last }
//   request.inLine: { at } while it waits (removed when its contribution opens, or when it is set back)
// Every opening reads and writes the line in one transaction, so two approvals, or an approval and the regular check, at the same
// moment never open two contributions.
import * as rules from './rules.js';
import { onCall, db } from './core.js';
import { asAdmin, log } from './adminauth.js';
import { applyCredit, openCallsOldestFirst } from './admincalls.js';

const DAY = 864e5;
const SYSTEM = { name: 'System', email: '' };
export const lineRef = (sid) => db().doc(`societies/${sid}/private/line`);
const waitingIn = (line) => (Array.isArray(line && line.waiting) ? line.waiting.map(String) : []);

/** When the time to pay of the contributions open now ends (the latest one), or 0 when no member still has time to pay one. ms. */
export function runningUntil(calls, now = Date.now()) {
  return Math.max(0, ...(calls || []).filter((c) => c && c.open !== false).map((c) => rules.callDue(c)).filter((t) => t > now));
}
/** When each waiting request's contribution is expected to open: { 'C-0005': ms }. Sooner when one before it is closed or set back. */
export function lineDates(waiting, calls, now = Date.now()) {
  const from = runningUntil(calls, now) || now;
  return Object.fromEntries((waiting || []).map((no, i) => [no, from + i * rules.PAY_DAYS * DAY]));
}
/** The dates for the requests in line now (nothing is read when nobody waits). */
export async function lineNow(sid, now = Date.now()) {
  const waiting = waitingIn((await lineRef(sid).get()).data());
  return waiting.length ? lineDates(waiting, await openCallsOldestFirst(sid), now) : {};
}

/** Read the line in a transaction, with the contributions that may still be running. ids: the open ones, as read just before. */
export async function readLine(tx, sid, ids) {
  const line = (await tx.get(lineRef(sid))).data() || {};
  const all = [...new Set([...ids, line.callId].filter(Boolean))];
  const calls = all.length ? (await tx.getAll(...all.map((id) => db().doc(`societies/${sid}/calls/${id}`)))).filter((d) => d.exists).map((d) => d.data()) : [];
  return { waiting: waitingIn(line), calls };
}

/** Write a new contribution for an approved request (inside a transaction, after its reads). Returns its number. main: the main member
 * is the one who died, so the message to the group never says they lost themself. */
export function writeCall(tx, { sid, r, society, counters, openedBy, now }) {
  const n = Number((counters || {}).nextCall || 0) + 1, callId = 'L-' + String(n).padStart(4, '0');
  tx.set(db().doc(`societies/${sid}/private/counters`), { nextCall: n }, { merge: true });
  tx.create(db().doc(`societies/${sid}/private/calls/requests/${r.no}`), { callId, requestNo: r.no, at: new Date(now) });
  tx.create(db().doc(`societies/${sid}/calls/${callId}`), { id: callId, open: true, person: r.certName, requestNo: r.no, amount: Number(society.levy || 0),
    bp: r.bp, member: r.member, ...(r.personId ? { main: r.personId === 'main' } : {}), dateOfDeath: r.dateOfDeath, openedAt: new Date(now), due: new Date(now + rules.PAY_MS), openedBy }); // members have rules.PAY_DAYS days to pay
  return callId;
}

/**
 * Open the next contribution in line when no member still has time to pay another one. Run by the regular check (adminmembers.js
 * maybeApplyHolds: every 15 minutes from the database's own job). A request that is no longer approved leaves the line. Opens at
 * most one. Returns its number, or null.
 * facts (2.65.0, the hold check): { society, open } it has read already, so they are not read again.
 */
export async function openNext(sid, now = Date.now(), facts = null) {
  if (!waitingIn((await lineRef(sid).get()).data()).length) return null;
  const society = facts ? facts.society : (await db().doc(`societies/${sid}`).get()).data() || {};
  const ids = (facts ? facts.open : await openCallsOldestFirst(sid)).map((c) => c.id);
  const got = await db().runTransaction(async (tx) => {
    const { waiting, calls } = await readLine(tx, sid, ids);
    if (!waiting.length || runningUntil(calls, now)) return null;
    const refs = waiting.map((no) => db().doc(`societies/${sid}/requests/${no}`));
    const rs = (await tx.getAll(...refs)).map((d) => d.data());
    const i = rs.findIndex((r) => r && r.status === 'approved' && r.inLine && !r.callId);
    if (i < 0) { tx.set(lineRef(sid), { waiting: [] }, { merge: true }); return null; }
    const counters = (await tx.get(db().doc(`societies/${sid}/private/counters`))).data();
    const callId = writeCall(tx, { sid, r: rs[i], society, counters, openedBy: rs[i].approvedBy || SYSTEM.name, now });
    tx.update(refs[i], { callId, inLine: null });
    tx.set(lineRef(sid), { waiting: waiting.slice(i + 1), callId }, { merge: true });
    log(sid, SYSTEM, 'Contribution opened', `${callId} for ${rs[i].no}: its turn in line. Due ${new Date(now + rules.PAY_MS + 2 * 36e5).toISOString().slice(0, 16).replace('T', ' ')}`, tx);
    return { callId };
  });
  if (!got) return null;
  // Money paid ahead pays it first. If this stops halfway, the hold check does the rest (it does this for every open contribution).
  await applyCredit(sid, got.callId, Number(society.levy || 0), society);
  return got.callId;
}

/** A request that is no longer approved leaves the line at once, so the ones behind it move up. */
export async function leaveLine(sid, no) {
  await db().runTransaction(async (tx) => {
    const waiting = waitingIn((await tx.get(lineRef(sid))).data());
    if (waiting.includes(no)) tx.set(lineRef(sid), { waiting: waiting.filter((x) => x !== no) }, { merge: true });
  });
}

/** The approved requests waiting in line, first one first: { line: [{ no, opens }] } (opens: the expected time, ms). Read only. */
export const adminLine = onCall(async (req) => {
  const { sid } = req.data || {};
  await asAdmin(req, sid);
  return { line: Object.entries(await lineNow(sid)).map(([no, opens]) => ({ no, opens })) };
});

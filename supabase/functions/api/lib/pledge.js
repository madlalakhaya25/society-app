// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.51.0 (the owner, 22 Dec 2026): a member whose family's support is on hold chooses one of three, on Home:
//   stay    "I am staying": pays everything that is late by a date they choose, at most STAY_DAYS away
//   help    "I need help": an admin contacts them privately and can agree a date, at most HELP_DAYS away
//   leave   "I want to leave": LEAVE_DAYS to change their mind, then one full admin confirms it
// A choice never ends a hold and never changes what is owed: support is back once everything late is paid and checked, the day after
// the 72 hours end (counted from when the last payment reached the app), as before.
// Nothing is automatic: no fine, no removal. A date that passed is only shown (to the member and the admins); a new date within
// AGAIN_DAYS of it goes through an admin. Kept in societies/{sid}/pledges/{bp}, which no page can read (reads.js): the member sees
// only their own through memberHold, and full admins see them in To do (adminTodoMore).
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, HttpsError, fail, db } from './core.js';
import { asAdmin, log, notOwnBp } from './adminauth.js';
import { markLeft } from './adminmembers.js';
import { rand } from './fmt.js'; // amounts as on every page ("R1,500")

export const STAY_DAYS = 14, HELP_DAYS = 28, LEAVE_DAYS = 7, AGAIN_DAYS = 60;
/** After a death in the family the three choices are not shown, for this many days. */
const QUIET_DAYS = 30;
const DAY = 864e5;
const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10); // South African date
const ref = (sid, bp) => db().doc(`societies/${sid}/pledges/${bp}`);
export const OPEN_REQUEST = ['pending', 'disputed', 'approved'];

/** What the member still owes that is past its due time (their own due time, with any extra time): rules.owedItems, only the
 * late ones. sent: the member's payments waiting for a check: what they pay is not asked for again (and never paid twice).
 * R75 sent by someone who owes R150 pays only the first contribution (its plan), so the other one is still late. */
export function lateItems(society, member, openCalls, sent, now = Date.now()) {
  const byId = Object.fromEntries((openCalls || []).map((c) => [c.id, c]));
  return rules.owedItems(society, member, openCalls, sent || []).filter((o) => {
    const extra = o.closed ? rules.toMs(((member.arrears || {})[o.no] || {}).extraUntil) : 0;
    const due = o.closed ? extra || 1 : byId[o.no] ? rules.memberDue(member, byId[o.no]) : rules.toMs(o.due);
    return o.amount > 0 && due > 0 && due <= now;
  });
}
const sum = (items) => Math.round(items.reduce((n, o) => n + o.amount, 0) * 100) / 100;
// 2.76.0: a contribution that was stopped (callstop.js) is not owed any more, so it never breaks a promise.
const paidAll = (p, m) => (p.items || []).every((id) => (id === 'REG' ? (m.regFee || {}).status === 'paid' : (m.calls || {})[id] || (m.callStops || []).some((x) => x.callId === id)));
/** The way back (24 Dec 2026): how many families this member helped (contributions paid, never one that was stopped). 0: "Phone them". */
export const helpedOf = (m) => Object.entries((m && m.calls) || {}).filter(([id, v]) => v && !((m.callStops || []).some((x) => x && x.callId === id))).length;
/** Did the member's own date pass without everything promised being paid? */
const datePassed = (p, m, now) => p.choice === 'stay' && !!p.until && saDay(now) > p.until && !paidAll(p, m);

/** A death the family is dealing with: an open support request, or someone on the list who died in the last QUIET_DAYS. The main member
 * counts too, also after the next of kin took over (pastMain, kin.js). */
export function mourning(member, requests, now = Date.now()) {
  return (requests || []).some((r) => r && OPEN_REQUEST.includes(r.status || 'pending'))
    || [...(member.family || []).map((f) => f && f.deceasedAt), member.mainDeceasedAt, ...(member.pastMain || []).map((p) => p.mainDeceasedAt)]
      .some((at) => at && now - rules.toMs(at) < QUIET_DAYS * DAY);
}

/**
 * Where the member's choice stands: { state, amount, … }, or null when there is nothing to choose (not on hold, or nothing late).
 *   none    not chosen yet (a choice from an earlier hold does not count)
 *   stay    { until }                    passed   { until }  the date has passed and something is still owed
 *   help    waiting for an admin         leave    { confirmFrom }  the day an admin may confirm it
 * mayStay: may they choose a date themselves (not within AGAIN_DAYS of a date that passed)?
 */
export function choiceOf(member, p, late, now = Date.now()) {
  if (!member || member.status !== 'active' || !member.onHold || !late.length) return null;
  const amount = sum(late), brokenAt = p && datePassed(p, member, now) ? Date.parse(p.until + 'T23:59:59+02:00') : rules.toMs(p && p.brokenAt);
  const base = { amount, mayStay: !(brokenAt && now - brokenAt < AGAIN_DAYS * DAY), today: saDay(now), last: saDay(now + STAY_DAYS * DAY) };
  if (!p || !p.choice || p.doneAt || rules.toMs(p.at) < rules.toMs(member.onHold.since)) return { state: 'none', ...base };
  if (p.choice === 'stay') return { state: datePassed(p, member, now) ? 'passed' : 'stay', until: p.until, ...base };
  if (p.choice === 'help') return { state: 'help', ...base };
  return { state: 'leave', confirmFrom: saDay(rules.toMs(p.at) + LEAVE_DAYS * DAY), ...base };
}

export const openCallsOf = async (sid) => (await db().collection(`societies/${sid}/calls`).where('open', '==', true).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
export const sentOf = async (sid, bp) => (await db().collection(`societies/${sid}/payments`).where('bp', '==', bp).where('status', '==', 'to-check').limit(50).get()).docs.map((d) => d.data());
export const requestsOf = async (sid, bp) => (await db().collection(`societies/${sid}/requests`).where('bp', '==', bp).limit(50).get()).docs.map((d) => d.data());

function who(req) {
  const t = req.auth && req.auth.token;
  if (!t || t.role !== 'member' || !t.sid || !t.bp) throw new HttpsError('unauthenticated', 'Please sign in again.');
  return { sid: t.sid, bp: t.bp };
}

/** The member's own choice for Home: { choice: choiceOf(…) or null }. Never shown while the family is dealing with a death. */
export const memberHold = onCall(async (req) => {
  const { sid, bp } = who(req);
  const member = (await db().doc(`societies/${sid}/members/${bp}`).get()).data();
  if (!member || !member.onHold || member.status !== 'active') return { choice: null };
  const [society, p, calls, requests, sent] = await Promise.all([db().doc(`societies/${sid}`).get().then((d) => d.data() || {}), ref(sid, bp).get().then((d) => d.data()), openCallsOf(sid), requestsOf(sid, bp), sentOf(sid, bp)]);
  if (mourning(member, requests)) return { choice: null };
  return { choice: choiceOf(member, p, lateItems(society, member, calls, sent)) };
});

/** The member chooses: { choice: 'stay' (with until, yyyy-mm-dd), 'help', 'leave', or 'undo' (they no longer want to leave) }. */
export const memberChoose = onCall(async (req) => {
  const { sid, bp } = who(req);
  if (req.auth.token.viewAs) throw new HttpsError('permission-denied', 'Viewing as a member is read only. Nothing can be changed.');
  const { choice, until } = req.data || {};
  if (!['stay', 'help', 'leave', 'undo'].includes(choice)) fail('Please choose one.');
  const now = Date.now();
  const [society, calls, requests, sent] = await Promise.all([db().doc(`societies/${sid}`).get().then((d) => d.data() || {}), openCallsOf(sid), requestsOf(sid, bp), sentOf(sid, bp)]);
  return db().runTransaction(async (tx) => {
    const member = (await tx.get(db().doc(`societies/${sid}/members/${bp}`))).data(), p = (await tx.get(ref(sid, bp))).data();
    const late = member ? lateItems(society, member, calls, sent, now) : [], cur = choiceOf(member, p, late, now);
    if (!cur) fail('Your support is not on hold any more. Thank you.');
    if (mourning(member, requests, now)) fail('Please speak to an admin. We will help you.');
    const by = { name: `Member ${bp}` }, keep = { bp, at: new Date(now), items: late.map((o) => o.no), amount: cur.amount, ...(cur.state === 'passed' ? { brokenAt: new Date(Date.parse(p.until + 'T23:59:59+02:00')) } : p && p.brokenAt ? { brokenAt: p.brokenAt } : {}) };
    if (choice === 'undo') {
      if (cur.state !== 'leave') fail('There is nothing to change.');
      tx.set(ref(sid, bp), { ...keep, choice: '' });
      log(sid, by, 'Changed their mind about leaving', bp, tx);
      return { choice: { ...cur, state: 'none' } };
    }
    if (cur.state === choice) return { choice: cur }; // the same choice twice (a weak signal): the first one stands
    if (choice === 'stay') {
      if (!cur.mayStay) fail('Please choose “I need help”. An admin will agree on a new date with you.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(until || '')) || until < cur.today || until > cur.last) fail('Please choose a date in the next 14 days.');
    }
    const next = { ...keep, choice, ...(choice === 'stay' ? { until } : {}) };
    tx.set(ref(sid, bp), next);
    log(sid, by, choice === 'stay' ? 'Promised a date' : choice === 'help' ? 'Asked for help' : 'Asked to leave', `${bp}: owes ${rand(cur.amount)}${choice === 'stay' ? `, will pay by ${until}` : ''}`, tx);
    return { choice: choiceOf(member, next, late, now) };
  });
});

/**
 * The To do list "On hold" for full admins (adminTodoMore), most urgent first:
 *   leave (ready: the 7 days are over), help, passed, silent (no choice yet), stay
 * The way back (the owner, 24 Dec 2026): inside each group, those who owe one contribution come first (one payment from being back),
 * then two, then the rest. owes: how many contributions are late; helped: how many they paid (helpedOf; 0: the admin phones them);
 * levy: one contribution, for "R75 at a time is fine"; said3: an admin saved that they answered "3" (want to leave) on WhatsApp.
 * 2.55.3 (the owner, 22 Dec 2026): silent is everyone who has not chosen, from the day their hold begins, so an admin can save a
 * day agreed on the phone (before, only after 14 days). Left out, as before: nothing late once their waiting payments are counted,
 * an open support request, or a death in the last QUIET_DAYS.
 * told: an admin already contacted them about this (they come last in their group, so the next one to contact is on top).
 * members: the active members; no names of others are ever sent to a member.
 */
export async function pledgeRows(sid, society, members, calls, now = Date.now(), pre = {}) {
  const held = members.filter((m) => m.onHold && !m.mainDeceasedAt); // a main member who died: To do, Main member passed away
  if (!held.length) return [];
  // pre (2.63.1, To do's shared reads, todoreads.js): { toCheck: the payments waiting for a check, requests: () => the open requests }.
  const docs = (q) => q.limit(ledger.LEDGER_MAX).get().then((r) => r.docs.map((d) => d.data()));
  const [pl, sent, requests] = await Promise.all([db().collection(`societies/${sid}/pledges`).limit(ledger.LEDGER_MAX).get(),
    pre.toCheck || docs(db().collection(`societies/${sid}/payments`).where('status', '==', 'to-check')),
    pre.requests ? pre.requests() : Promise.all(OPEN_REQUEST.map((s) => docs(db().collection(`societies/${sid}/requests`).where('status', '==', s)))).then((l) => l.flat())]);
  const by = Object.fromEntries(pl.docs.map((d) => [d.id, d.data()]));
  const ORDER = ['leave', 'help', 'passed', 'silent', 'stay'];
  return held.map((m) => {
    const p = by[m.bp], late = lateItems(society, m, calls, sent.filter((x) => x.bp === m.bp), now), c = choiceOf(m, p, late, now);
    if (!c || mourning(m, requests.filter((r) => r.bp === m.bp), now)) return null;
    const kind = c.state === 'none' ? 'silent' : c.state, told = p && rules.toMs(p.toldAt) > rules.toMs(m.onHold.since) ? p : null;
    const owes = late.filter((o) => o.no !== 'REG').length;
    const said3 = p && rules.toMs(p.leaveSaidAt) > rules.toMs(m.onHold.since) && kind !== 'leave' ? `${p.leaveSaidBy}, ${saDay(rules.toMs(p.leaveSaidAt))}` : '';
    return { bp: m.bp, n: m.name || '', s: m.surname || '', c: m.cell || '', kind, amount: c.amount, until: c.until || '', credit: Number(m.credit || 0),
      owes, helped: helpedOf(m), levy: Number(society.levy || 0), ...(said3 ? { said3 } : {}),
      ...(kind === 'leave' ? { confirmFrom: c.confirmFrom, ready: c.today >= c.confirmFrom } : {}),
      ...(told && kind !== 'stay' && told.toldFor === kind ? { told: `${told.toldBy}, ${saDay(rules.toMs(told.toldAt))}` } : {}) };
  }).filter(Boolean).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || !!a.told - !!b.told || owesRank(a) - owesRank(b) || (a.bp < b.bp ? -1 : 1));
}
/** One contribution late first, then two, then the rest (three or more, in any number). */
const owesRank = (r) => Math.min(Math.max(Number(r.owes) || 0, 1), 3);

/**
 * One full admin: { op: 'told', bp, kind }  contacted them (kept, so two admins do not phone the same person)
 *                 { op: 'agree', bp, until } agreed a date with them, at most HELP_DAYS away (also when they made no choice in the app)
 *                 { op: 'leave', bp }       confirms that they leave, once their LEAVE_DAYS are over
 * The way back (the owner, 24 Dec 2026): what a member answered to the "answer with a number" WhatsApp, saved by the admin who reads it:
 *                 { op: 'agree', bp, until, said: 1 }  "1": the day they will pay. Their own day, so at most STAY_DAYS away, as in the app
 *                 { op: 'help', bp }       "2": they need help, as if they chose "I need help" in the app
 *                 { op: 'said3', bp }      "3": they want to leave. Only a note: leaving is never saved for them. They ask in the app
 *                                          themselves (LEAVE_DAYS to change their mind), so nobody leaves by a typing mistake.
 * Each one also counts as contacted. Never while the family is dealing with a death, never for the admin's own membership.
 */
export const adminPledge = onCall(async (req) => {
  const { sid, op, bp, until, kind } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const B = String(bp || '');
  if (!/^BP-\d{4,}$/.test(B)) fail('Member not found.');
  notOwnBp(admin, B, 'this');
  const now = Date.now(), [calls, sent] = await Promise.all([openCallsOf(sid), sentOf(sid, B)]);
  const check = async (tx, m) => {
    const p = (await tx.get(ref(sid, B))).data(), late = m ? lateItems(society, m, calls, sent, now) : [], c = choiceOf(m, p, late, now);
    if (!c) fail('This member has nothing late any more, or a payment of theirs waits to be checked.');
    return { p, late, c };
  };
  if (op === 'leave') {
    if (mourning((await db().doc(`societies/${sid}/members/${B}`).get()).data() || {}, await requestsOf(sid, B), now)) fail('There is an open support request or a recent death in this family. Leaving waits.');
    return markLeft(sid, admin, B, `Asked to leave in the app, and did not change their mind in ${LEAVE_DAYS} days`, async (tx, m) => {
      const { p, c } = await check(tx, m);
      if (c.state !== 'leave') fail('This member no longer asks to leave.');
      if (c.today < c.confirmFrom) fail(`They can still change their mind. You can confirm from ${c.confirmFrom}.`);
      tx.set(ref(sid, B), { ...p, doneAt: new Date(now), doneBy: admin.name });
    });
  }
  if (!['told', 'agree', 'help', 'said3'].includes(op)) fail('Unknown action.');
  const own = op === 'agree' && Number((req.data || {}).said) === 1; // "1": the member's own day
  const requests = op === 'told' ? [] : await requestsOf(sid, B);
  return db().runTransaction(async (tx) => {
    const m = (await tx.get(db().doc(`societies/${sid}/members/${B}`))).data();
    const { p, late, c } = await check(tx, m);
    // 2.55.3: the list may be from before the death was reported.
    if (op !== 'told' && mourning(m, requests, now)) fail(`There is an open support request or a recent death in this family. ${op === 'agree' ? 'Agreeing on a day' : 'Saving their answer'} waits.`);
    const told = { toldAt: new Date(now), toldBy: admin.name };
    if (op === 'told') {
      tx.set(ref(sid, B), { bp: B, ...(p || {}), ...told, toldFor: ['leave', 'help', 'passed', 'silent'].includes(kind) ? kind : c.state });
      log(sid, admin, 'Contacted a member on hold', B, tx);
      return { ok: true };
    }
    if (c.state === 'leave') fail('This member asked to leave. They must change their mind in the app first.');
    // A day that passed is kept as brokenAt, as memberChoose does: without it the member could choose a new day themselves after an
    // admin saved "2: needs help" or agreed a day, and skip the AGAIN_DAYS rule (the review of 24 Dec, S1).
    const keep = { bp: B, at: new Date(now), items: late.map((o) => o.no), amount: c.amount, ...(c.state === 'passed' ? { brokenAt: new Date(Date.parse(p.until + 'T23:59:59+02:00')) } : p && p.brokenAt ? { brokenAt: p.brokenAt } : {}) };
    if (op === 'help') {
      if (c.state === 'help') return { ok: true }; // saved already (by them in the app, or by another admin)
      tx.set(ref(sid, B), { ...keep, choice: 'help', helpBy: admin.name, ...told, toldFor: 'help' });
      log(sid, admin, 'Saved an answer: needs help', `${B}: owes ${rand(c.amount)}`, tx);
      return { ok: true };
    }
    if (op === 'said3') {
      // A note only: their choice, what they owe and their hold stay as they are.
      tx.set(ref(sid, B), { bp: B, ...(p || {}), leaveSaidAt: new Date(now), leaveSaidBy: admin.name, ...told, toldFor: c.state === 'none' ? 'silent' : c.state });
      log(sid, admin, 'Saved an answer: wants to leave (to confirm in the app)', B, tx);
      return { ok: true };
    }
    const most = own ? STAY_DAYS : HELP_DAYS;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(until || '')) || until < c.today || until > saDay(now + most * DAY)) fail(`Choose a date in the next ${most} days.`);
    tx.set(ref(sid, B), { ...keep, choice: 'stay', until, agreedBy: admin.name, ...(own ? { said: 1 } : {}) });
    log(sid, admin, own ? 'Saved an answer: a day to pay' : 'Agreed a date', `${B}: pays ${rand(c.amount)} by ${until}`, tx);
    return { ok: true };
  });
});

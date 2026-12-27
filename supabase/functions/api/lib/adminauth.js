// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Who is calling: the admin check made on every call, the change log, and small helpers the admin files share.
import * as roster from './roster.js';
import { FieldValue } from './store.js';
import { HttpsError, fail, db } from './core.js';
import { ROBOT_EMAIL, robotFor, robotName } from './robot.js';
import { saveCreditMoves } from './credits.js';
import { canon } from './same.js';
import { mayAlone, isOwnBp } from './alone.js';

const SID_RE = /^[a-z0-9-]{3,40}$/;
export const REQUEST_STATUSES = ['pending', 'approved', 'paid', 'rejected', 'disputed'];
export const HOUR = 36e5;

/* ---------------- who is calling ---------------- */

/** 2.89.1: earlier BP numbers this admin took off themselves (guard.js bpFields): still their own membership (alone.js ownBps). */
const hadOf = (a) => (Array.isArray(a.hadBp) && a.hadBp.length ? { hadBp: a.hadBp } : {});

/**
 * The calling admin for this society, checked against the admins list on every call.
 * robot: this action lets Claude (the robot, robot.js) call it; every other action refuses the robot.
 * admin.super: a full admin marked super: true on their admin record (the owner, set by data, or a deputy: admin.js adminSetDeputy; adminsuper.js).
 * admin.alone (2.89.0): this super admin confirms alone now (alone.js); only set while the society's setting is on.
 */
export async function asAdmin(req, sid, { full = false, popia = true, robot = false } = {}) {
  const t = req.auth && req.auth.token;
  if (t && t.robot) return asRobot(sid, { robot, popia });
  if (!t || !t.email || t.email_verified === false) throw new HttpsError('unauthenticated', 'Please sign in with your Google account.');
  if (!SID_RE.test(String(sid || ''))) throw new HttpsError('invalid-argument', 'Unknown society.');
  // A PIN sign-in counts only for the society it was made in.
  if (t.via === 'pin' && t.sid !== sid) throw new HttpsError('permission-denied', 'You are not an admin for this society.');
  const email = String(t.email).toLowerCase();
  const [a, s] = await db().getAll(db().doc(`societies/${sid}/admins/${email}`), db().doc(`societies/${sid}`));
  if (!a.exists || !['full', 'limited'].includes(a.data().role)) throw new HttpsError('permission-denied', 'You are not an admin for this society.');
  // A PIN session is only good while the admin's PIN version is the one it was signed with (a new PIN signs out every phone).
  if (t.via === 'pin' && (Number(t.pv) || 0) !== (Number(a.data().pv) || 0)) throw new HttpsError('unauthenticated', 'Your PIN was changed. Please sign in again.');
  // bp (2.29.0): the admin's own BP number when they are also a member (set by the owner). They never confirm or approve for it.
  const admin = { email, name: a.data().name || email, role: a.data().role, popia: a.data().popia || null, super: a.data().role === 'full' && a.data().super === true, bp: a.data().bp || '', notMember: !!a.data().notMember, ...hadOf(a.data()), signedIn: t.via === 'pin' ? 'pin' : 'google' };
  const society = s.data() || {};
  if (full && admin.role !== 'full') throw new HttpsError('permission-denied', 'Only full admins can do this.');
  if (popia && !(admin.popia && admin.popia.version === (society.popiaVersion || '1'))) fail('POPIA');
  // 2.89.0: may this super admin confirm alone (alone.js)? Worked out here, from the records as they are now, and nowhere else. Never set
  // for Claude (asRobot), and not set at all while the setting is off, or while the app does not know this admin's own membership (ownKnown).
  if (mayAlone(society, admin)) admin.alone = true;
  return { admin, society };
}

/**
 * Claude (the robot) for this society: only for actions that allow it, and only while the society has a super admin for it to work
 * for (who must have accepted the admin privacy rules). It is never a full admin: role 'robot'.
 * For the two-admin rule the robot IS the admin it works for: admin.email is that admin's email, so everything the robot records
 * or adds counts as theirs, and they cannot confirm it (a different admin must). via says Claude did it (on records and the log);
 * name shows "Claude for <first name>".
 */
async function asRobot(sid, { robot, popia }) {
  if (!robot) throw new HttpsError('permission-denied', 'Claude (the robot) cannot do this. A person must do it in the app.');
  if (!SID_RE.test(String(sid || ''))) throw new HttpsError('invalid-argument', 'Unknown society.');
  const [boss, s] = await Promise.all([robotFor(sid), db().doc(`societies/${sid}`).get()]);
  if (!boss) throw new HttpsError('permission-denied', 'Claude (the robot) works only for a super admin, and this society has none.');
  const society = s.data() || {};
  if (popia && !(boss.popia && boss.popia.version === (society.popiaVersion || '1'))) fail('POPIA');
  return { admin: { email: String(boss.email).toLowerCase(), via: ROBOT_EMAIL, name: robotName(boss.name), role: 'robot', robot: true, forEmail: String(boss.email).toLowerCase(), popia: boss.popia || null, super: false, bp: boss.bp || '', ...hadOf(boss) }, society };
}

/**
 * 2.29.0: an admin who is also a member is linked to their own BP number (admin.bp, set by the owner on More > Admins). They never
 * confirm or approve anything for it: their own payments, support requests, payouts, credit, family changes, cellphone changes or
 * extra time. act: what else they never do for it, for example 'change' its names. Refuses with a plain message; does nothing when the BP number is someone else's.
 * 2.89.1: also for a BP number they took off their own record or changed (hadBp).
 */
export function notOwnBp(admin, bp, what = 'this', act = 'confirm or approve') {
  if (isOwnBp(admin, bp)) fail(`${String(bp).toUpperCase()} is your own membership, so you cannot ${act} ${what}. A different admin must do it.`);
}

/** Write an entry to the activity log (inside a transaction when one is given). */
/**
 * 2.64.0: who wrote a line for something a member did themselves (sent a payment, chose a pledge, gave help, changed their secret
 * code): "Member BP-0001", as Help to finish's lines already were. The BP number only, never a name or cellphone.
 */
export const memberBy = (bp) => ({ name: `Member ${String(bp || '').toUpperCase()}`, email: '' });

export function log(sid, admin, action, details, tx) {
  const ref = db().collection(`societies/${sid}/log`).doc();
  const data = { at: FieldValue.serverTimestamp(), admin: admin.name, email: admin.email || '', ...(admin.via ? { via: admin.via } : {}), action, details: String(details || '').slice(0, 500) };
  return tx ? tx.set(ref, data) : ref.set(data);
}

/**
 * Read a member and the roster, let fn change the member, then save both together. 2.30.0: every credit line fn added
 * (rules.creditNote) is saved as its own document in the same transaction (credits.js), so the history is never cut at 20.
 * 2.65.0: only what changed is saved. A member fn did not change is not written again, and the roster and the society's counts
 * only when they change (roster.put). Before, every save rewrote the member, the 88 KB roster and the society document, so saves at
 * the same moment (an admin confirming while the hold check ran) waited for each other or had to try again. What fn writes itself
 * (a log line, for example) is still saved, and the member and roster read here are still checked to be unchanged at the save.
 */
export async function withMember(sid, bp, fn) {
  let missingRoster = false;
  const mRef = db().doc(`societies/${sid}/members/${bp}`);
  const rRef = db().doc(`societies/${sid}/stats/roster`);
  return db().runTransaction(async (tx) => {
    const [m, r] = await Promise.all([tx.get(mRef), tx.get(rRef)]);
    if (!m.exists) fail('Member not found.');
    const member = m.data(), before = canon(member);
    const out = await fn(member, tx);
    saveMember(tx, sid, mRef, member, before);
    roster.put(tx, sid, r.exists ? r.data() : null, member);
    missingRoster = !r.exists;
    return out;
  }).then(async (out) => { if (missingRoster) await roster.rebuild(sid); return out; });
}

/** 2.65.0: save a member inside a transaction when it changed since it was read (before: canon of it then), with its credit lines. */
function saveMember(tx, sid, ref, member, before) {
  const lines = saveCreditMoves(tx, sid, member); // credit lines are a change too (they also change member.creditLog)
  if (lines || canon(member) !== before) tx.set(ref, member);
}

/**
 * Two members in one transaction (2.21.0: a baby moved from a grandparent's list to a parent's): fn changes both, and both are
 * saved with the roster together, or neither is. 2.65.0: each only when it changed, as withMember.
 */
export async function withTwoMembers(sid, bpA, bpB, fn) {
  let missingRoster = false;
  const aRef = db().doc(`societies/${sid}/members/${bpA}`), bRef = db().doc(`societies/${sid}/members/${bpB}`);
  const rRef = db().doc(`societies/${sid}/stats/roster`);
  return db().runTransaction(async (tx) => {
    const [a, b, r] = await Promise.all([tx.get(aRef), tx.get(bRef), tx.get(rRef)]);
    if (!a.exists || !b.exists) fail('Member not found.');
    const ma = a.data(), mb = b.data(), beforeA = canon(ma), beforeB = canon(mb);
    const out = await fn(ma, mb, tx);
    saveMember(tx, sid, aRef, ma, beforeA); saveMember(tx, sid, bRef, mb, beforeB);
    roster.put(tx, sid, r.exists ? r.data() : null, ma, mb); // both entries in one write
    missingRoster = !r.exists;
    return out;
  }).then(async (out) => { if (missingRoster) await roster.rebuild(sid); return out; });
}

/**
 * 2.30.0: the next number in a series, inside a transaction that also writes what the number is for (a payment and the bank line
 * it was recorded from), so a number is used only when that is saved. Read before any write in tx.
 */
/** The most numbers skipped past records that already have them (a counter behind the records). */
export const MAX_SKIP = 50;
/**
 * The next number in a series inside a transaction: { no, save() } (save writes the counter). used (2.30.0): the record a number
 * is for (no => ref). A number that already has a record, because the counter is behind the records (old or copied data), is
 * skipped, so a record is never written over and never fails as already existing.
 */
export async function takeNo(tx, sid, key, prefix, used = null) {
  const ref = db().doc(`societies/${sid}/private/counters`);
  const fmt = (n) => prefix + String(n).padStart(4, '0');
  let n = ((await tx.get(ref)).data()?.[key] || 0) + 1;
  if (used) {
    let k = 0;
    while ((await tx.get(used(fmt(n)))).exists) {
      if (++k > MAX_SKIP) fail(`The ${prefix} numbers are out of step with the records. Ask a developer.`);
      n += 1;
    }
  }
  return { no: fmt(n), save: () => tx.set(ref, { [key]: n }, { merge: true }) };
}

/**
 * 2.58.0: several numbers in one transaction (Bank vs app's split saves one payment for each member at once): the next count numbers
 * of key, skipping any that already has a record (as takeNo). Returns { nos, save }; save() keeps the last one in the counter.
 */
export async function takeNos(tx, sid, key, prefix, count, used = null) {
  const ref = db().doc(`societies/${sid}/private/counters`);
  const fmt = (n) => prefix + String(n).padStart(4, '0');
  let n = (await tx.get(ref)).data()?.[key] || 0, skipped = 0;
  const nos = [];
  while (nos.length < count) {
    n += 1;
    if (used && (await tx.get(used(fmt(n)))).exists) {
      if (++skipped > MAX_SKIP) fail(`The ${prefix} numbers are out of step with the records. Ask a developer.`);
      continue;
    }
    nos.push(fmt(n));
  }
  const last = n;
  return { nos, save: () => tx.set(ref, { [key]: last }, { merge: true }) };
}

export async function nextNo(sid, key, prefix, used = null) {
  return db().runTransaction(async (tx) => {
    const t = await takeNo(tx, sid, key, prefix, used);
    t.save();
    return t.no;
  });
}

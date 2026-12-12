// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Who is calling: the admin check made on every call, the change log, and small helpers the admin files share.
import * as roster from './roster.js';
import { FieldValue } from './store.js';
import { HttpsError, fail, db } from './core.js';
import { ROBOT_EMAIL, robotFor, robotName } from './robot.js';

const SID_RE = /^[a-z0-9-]{3,40}$/;
export const REQUEST_STATUSES = ['pending', 'approved', 'paid', 'rejected', 'disputed'];
export const HOUR = 36e5;

/* ---------------- who is calling ---------------- */

/**
 * The calling admin for this society, checked against the admins list on every call.
 * robot: this action lets Claude (the robot, robot.js) call it; every other action refuses the robot.
 * admin.super: a full admin marked super: true on their admin record (set by data only; adminsuper.js).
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
  const admin = { email, name: a.data().name || email, role: a.data().role, popia: a.data().popia || null, super: a.data().role === 'full' && a.data().super === true };
  const society = s.data() || {};
  if (full && admin.role !== 'full') throw new HttpsError('permission-denied', 'Only full admins can do this.');
  if (popia && !(admin.popia && admin.popia.version === (society.popiaVersion || '1'))) fail('POPIA');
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
  return { admin: { email: String(boss.email).toLowerCase(), via: ROBOT_EMAIL, name: robotName(boss.name), role: 'robot', robot: true, forEmail: String(boss.email).toLowerCase(), popia: boss.popia || null, super: false }, society };
}

/** Write an entry to the activity log (inside a transaction when one is given). */
export function log(sid, admin, action, details, tx) {
  const ref = db().collection(`societies/${sid}/log`).doc();
  const data = { at: FieldValue.serverTimestamp(), admin: admin.name, email: admin.email || '', ...(admin.via ? { via: admin.via } : {}), action, details: String(details || '').slice(0, 500) };
  return tx ? tx.set(ref, data) : ref.set(data);
}

/** Read a member and the roster, let fn change the member, then save both together. */
export async function withMember(sid, bp, fn) {
  let missingRoster = false;
  const mRef = db().doc(`societies/${sid}/members/${bp}`);
  const rRef = db().doc(`societies/${sid}/stats/roster`);
  return db().runTransaction(async (tx) => {
    const [m, r] = await Promise.all([tx.get(mRef), tx.get(rRef)]);
    if (!m.exists) fail('Member not found.');
    const member = m.data();
    const out = await fn(member, tx);
    tx.set(mRef, member);
    roster.put(tx, sid, r.data(), member);
    missingRoster = !r.exists;
    return out;
  }).then(async (out) => { if (missingRoster) await roster.rebuild(sid); return out; });
}

/**
 * Two members in one transaction (2.21.0: a baby moved from a grandparent's list to a parent's): fn changes both, and both are
 * saved with the roster together, or neither is.
 */
export async function withTwoMembers(sid, bpA, bpB, fn) {
  let missingRoster = false;
  const aRef = db().doc(`societies/${sid}/members/${bpA}`), bRef = db().doc(`societies/${sid}/members/${bpB}`);
  const rRef = db().doc(`societies/${sid}/stats/roster`);
  return db().runTransaction(async (tx) => {
    const [a, b, r] = await Promise.all([tx.get(aRef), tx.get(bRef), tx.get(rRef)]);
    if (!a.exists || !b.exists) fail('Member not found.');
    const ma = a.data(), mb = b.data();
    const out = await fn(ma, mb, tx);
    tx.set(aRef, ma); tx.set(bRef, mb);
    // The roster gets both entries: the second put starts from the list with the first one already in it.
    const list = ((r.data() && r.data().list) || []).filter((e) => e.bp !== ma.bp).concat([roster.entry(ma)]);
    roster.put(tx, sid, { list }, mb);
    missingRoster = !r.exists;
    return out;
  }).then(async (out) => { if (missingRoster) await roster.rebuild(sid); return out; });
}

export async function nextNo(sid, key, prefix) {
  const ref = db().doc(`societies/${sid}/private/counters`);
  return db().runTransaction(async (tx) => {
    const n = ((await tx.get(ref)).data()?.[key] || 0) + 1;
    tx.set(ref, { [key]: n }, { merge: true });
    return prefix + String(n).padStart(4, '0');
  });
}

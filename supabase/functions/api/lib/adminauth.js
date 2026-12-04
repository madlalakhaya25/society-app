// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Who is calling: the admin check made on every call, the change log, and small helpers the admin files share.
import * as roster from './roster.js';
import { FieldValue } from './store.js';
import { HttpsError, fail, db } from './core.js';

const SID_RE = /^[a-z0-9-]{3,40}$/;
export const REQUEST_STATUSES = ['pending', 'approved', 'paid', 'rejected', 'disputed'];
export const HOUR = 36e5;

/* ---------------- who is calling ---------------- */

/** The calling admin for this society, checked against the admins list on every call. */
export async function asAdmin(req, sid, { full = false, popia = true } = {}) {
  const t = req.auth && req.auth.token;
  if (!t || !t.email || t.email_verified === false) throw new HttpsError('unauthenticated', 'Please sign in with your Google account.');
  if (!SID_RE.test(String(sid || ''))) throw new HttpsError('invalid-argument', 'Unknown society.');
  // A PIN sign-in counts only for the society it was made in.
  if (t.via === 'pin' && t.sid !== sid) throw new HttpsError('permission-denied', 'You are not an admin for this society.');
  const email = String(t.email).toLowerCase();
  const [a, s] = await db().getAll(db().doc(`societies/${sid}/admins/${email}`), db().doc(`societies/${sid}`));
  if (!a.exists || !['full', 'limited'].includes(a.data().role)) throw new HttpsError('permission-denied', 'You are not an admin for this society.');
  // A PIN session is only good while the admin's PIN version is the one it was signed with (a new PIN signs out every phone).
  if (t.via === 'pin' && (Number(t.pv) || 0) !== (Number(a.data().pv) || 0)) throw new HttpsError('unauthenticated', 'Your PIN was changed. Please sign in again.');
  const admin = { email, name: a.data().name || email, role: a.data().role, popia: a.data().popia || null };
  const society = s.data() || {};
  if (full && admin.role !== 'full') throw new HttpsError('permission-denied', 'Only full admins can do this.');
  if (popia && !(admin.popia && admin.popia.version === (society.popiaVersion || '1'))) fail('POPIA');
  return { admin, society };
}

/** Write an entry to the activity log (inside a transaction when one is given). */
export function log(sid, admin, action, details, tx) {
  const ref = db().collection(`societies/${sid}/log`).doc();
  const data = { at: FieldValue.serverTimestamp(), admin: admin.name, email: admin.email || '', action, details: String(details || '').slice(0, 500) };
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

export async function nextNo(sid, key, prefix) {
  const ref = db().doc(`societies/${sid}/private/counters`);
  return db().runTransaction(async (tx) => {
    const n = ((await tx.get(ref)).data()?.[key] || 0) + 1;
    tx.set(ref, { [key]: n }, { merge: true });
    return prefix + String(n).padStart(4, '0');
  });
}

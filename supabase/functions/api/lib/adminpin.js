// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin sign-in with name + PIN, as in the old app (Google sign-in remains the other option).
// PINs are stored only as hashes. Five wrong PINs in an hour (or 15 in six hours) lock that admin;
// the admin list is still checked on every request, so removing an admin stops a PIN session at once.
import * as codes from './codes.js';
import { onCall, HttpsError, fail, db, env } from './core.js';
import { signAdminToken } from './signin.js';

const SID_RE = /^[a-z0-9-]{3,40}$/;
const ROLES = ['full', 'limited'];
const LEGACY_SALT = 'bp-admin-2026|'; // the old app's PIN hashing, accepted until each admin's first sign-in here
const WRONG = 'Wrong PIN. Please try again, or sign in with Google.';

const pinHash = async (sid, email, pin) => codes.hashCode(await env.secret('code_pepper'), sid, `admin:${email}`, pin);
const legacyHash = (pin) => codes.digestHex('SHA-256', LEGACY_SALT + pin);
const cleanPin = (p) => String(p || '').replace(/\D/g, '');

/** Names for the sign-in dropdown: admins of this society who have a PIN. No emails or roles are shown. */
export const adminNames = onCall(async (req) => {
  const sid = String(req.data?.sid || '');
  if (!SID_RE.test(sid)) throw new HttpsError('invalid-argument', 'Unknown society.');
  const snap = await db().collection(`societies/${sid}/admins`).get();
  const names = snap.docs.map((d) => d.data()).filter((a) => ROLES.includes(a.role) && (a.pinHash || a.legacyPinHash)).map((a) => a.name).sort();
  return { names };
});

export const adminPinSignIn = onCall(async (req) => {
  const sid = String(req.data?.sid || '');
  const name = String(req.data?.name || '').trim();
  const pin = cleanPin(req.data?.pin);
  const trusted = req.data?.trusted === true;
  if (!SID_RE.test(sid) || !name) throw new HttpsError('invalid-argument', 'Choose your name.');
  const snap = await db().collection(`societies/${sid}/admins`).where('name', '==', name).get();
  const doc = snap.docs.find((d) => ROLES.includes(d.data().role) && (d.data().pinHash || d.data().legacyPinHash));
  if (!doc) throw new HttpsError('permission-denied', 'Choose your name.');
  const a = doc.data();
  const limitRef = db().doc(`societies/${sid}/private/limits/admins/${a.email}`);
  const now = Date.now();
  const fails = codes.pruneFails(((await limitRef.get()).data() || {}).fails || [], now);
  if (codes.isBlocked(fails, now)) throw new HttpsError('resource-exhausted', 'Too many wrong PINs. Wait an hour, sign in with Google, or ask another admin for a new PIN.');
  let ok = false;
  if (/^\d{4,8}$/.test(pin)) {
    if (a.pinHash) ok = codes.sameHash(a.pinHash, await pinHash(sid, a.email, pin));
    else if (a.legacyPinHash) ok = codes.sameHash(a.legacyPinHash, await legacyHash(pin));
  }
  if (!ok) {
    fails.push(now);
    await limitRef.set({ fails });
    throw new HttpsError('permission-denied', WRONG);
  }
  if (fails.length) await limitRef.set({ fails: [] });
  // First sign-in with a PIN from the old app: store it with the stronger hashing and drop the old hash.
  if (!a.pinHash) await doc.ref.set({ ...a, pinHash: await pinHash(sid, a.email, pin), legacyPinHash: null, pinSetAt: new Date() });
  await db().collection(`societies/${sid}/log`).add({ at: new Date(), admin: a.name, email: a.email, action: 'Signed in with PIN', details: '' });
  return { token: await signAdminToken({ role: 'admin', sid, email: a.email, pv: Number(a.pv) || 0 }, now, trusted), email: a.email };
});

/** A new PIN for an admin (full admins only), shown once. Also clears a lock-out. */
export async function newPin(sid, actor, email) {
  const e = String(email || '').trim().toLowerCase();
  const ref = db().doc(`societies/${sid}/admins/${e}`);
  const a = (await ref.get()).data();
  if (!a || !ROLES.includes(a.role)) fail('Admin not found.');
  const pin = String(codes.randomInt(1000000)).padStart(6, '0');
  await ref.set({ ...a, pinHash: await pinHash(sid, e, pin), legacyPinHash: null, pv: (Number(a.pv) || 0) + 1, pinSetAt: new Date(), pinSetBy: actor.name });
  await db().doc(`societies/${sid}/private/limits/admins/${e}`).set({ fails: [] });
  await db().collection(`societies/${sid}/log`).add({ at: new Date(), admin: actor.name, email: actor.email, action: 'Gave an admin a new PIN', details: a.name });
  return pin;
}

/** An admin changes their own PIN (the current one is needed if they have one). At least 6 digits, as in the old app. */
export async function changePin(sid, actor, oldPin, nextPin) {
  const ref = db().doc(`societies/${sid}/admins/${actor.email}`);
  const a = (await ref.get()).data();
  if (!a) fail('Admin not found.');
  const cur = cleanPin(oldPin), next = cleanPin(nextPin);
  if (a.pinHash || a.legacyPinHash) {
    const ok = a.pinHash ? codes.sameHash(a.pinHash, await pinHash(sid, actor.email, cur)) : codes.sameHash(a.legacyPinHash, await legacyHash(cur));
    if (!ok) fail('Your current PIN is wrong.');
  }
  if (!/^\d{6,8}$/.test(next)) fail('Use 6 to 8 digits.');
  await ref.set({ ...a, pinHash: await pinHash(sid, actor.email, next), legacyPinHash: null, pv: (Number(a.pv) || 0) + 1, pinSetAt: new Date(), pinSetBy: actor.name });
  await db().collection(`societies/${sid}/log`).add({ at: new Date(), admin: actor.name, email: actor.email, action: 'Changed PIN', details: '' });
}

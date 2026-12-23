// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin sign-in with name + PIN, as in the old app (Google sign-in remains the other option).
// PINs are stored only as hashes. Five wrong PINs in an hour (or 15 in six hours) lock that admin;
// the admin list is still checked on every request, so removing an admin stops a PIN session at once.
// 2.29.0: an admin changes only their own PIN. Only the owner resets another admin's PIN, and then that admin chooses the new one
// with a one-time link (pinResetLink, adminPinLinkSet): nobody else ever sees it.
import * as codes from './codes.js';
import { onCall, HttpsError, fail, db, env } from './core.js';
import { signAdminToken } from './signin.js';
import { ipRef, takeTry, giveBack } from './throttle.js';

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
  // 2.29.0: every try is counted before the PIN is checked (throttle.js), for this admin and for this internet address.
  const ip = await ipRef(sid, req.ip);
  if (!(await takeTry(ip, now, codes.ipBlocked))) throw new HttpsError('resource-exhausted', 'Too many wrong tries from this phone or network. Wait an hour, or sign in with Google.');
  if (!(await takeTry(limitRef, now, codes.isBlocked))) { await giveBack(ip, now); throw new HttpsError('resource-exhausted', 'Too many wrong PINs. Wait an hour, sign in with Google, or ask the owner to reset your PIN.'); }
  let ok = false;
  if (/^\d{4,8}$/.test(pin)) {
    if (a.pinHash) ok = codes.sameHash(a.pinHash, await pinHash(sid, a.email, pin));
    else if (a.legacyPinHash) ok = codes.sameHash(a.legacyPinHash, await legacyHash(pin));
  }
  if (!ok) throw new HttpsError('permission-denied', WRONG);
  await giveBack(limitRef, now, true);
  await giveBack(ip, now);
  // First sign-in with a PIN from the old app: store it with the stronger hashing and drop the old hash.
  if (!a.pinHash) await doc.ref.set({ ...a, pinHash: await pinHash(sid, a.email, pin), legacyPinHash: null, pinSetAt: new Date() });
  await db().collection(`societies/${sid}/log`).add({ at: new Date(), admin: a.name, email: a.email, action: 'Signed in with PIN', details: '' });
  return { token: await signAdminToken({ role: 'admin', sid, email: a.email, pv: Number(a.pv) || 0 }, now, trusted), email: a.email };
});

/**
 * An admin's own new PIN, shown once to them (the way back when they lost their PIN: they sign in with Google and ask for a new
 * one). Also clears a lock-out, and signs out every phone that used the old PIN (pv).
 */
export async function newPin(sid, actor, email) {
  const e = String(email || '').trim().toLowerCase();
  const ref = db().doc(`societies/${sid}/admins/${e}`);
  const a = (await ref.get()).data();
  if (!a || !ROLES.includes(a.role)) fail('Admin not found.');
  const pin = String(codes.randomInt(1000000)).padStart(6, '0');
  await ref.set({ ...a, pinHash: await pinHash(sid, e, pin), legacyPinHash: null, pinLink: null, pv: (Number(a.pv) || 0) + 1, pinSetAt: new Date(), pinSetBy: actor.name });
  await db().doc(`societies/${sid}/private/limits/admins/${e}`).set({ fails: [] });
  await db().collection(`societies/${sid}/log`).add({ at: new Date(), admin: actor.name, email: actor.email, action: 'Made themselves a new PIN', details: a.name });
  return pin;
}

/* ---------------- 2.29.0: the owner resets another admin's PIN with a one-time link ---------------- */

const LINK_HOURS = 48;
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const linkId = async (sid, token) => (await codes.hashCode(await env.secret('code_pepper'), sid, 'adminpinlink', token)).slice(0, 48);
const linkRef = (sid, id) => db().doc(`societies/${sid}/private/links/admins/${id}`);

/**
 * The owner resets another admin's PIN. The new PIN is never shown to anyone but that admin: their old PIN stops working at once,
 * every phone signed in with it is signed out (pv), and they get a one-time link (48 hours, once, replaced by a newer one) to choose
 * a new PIN themselves. Logged, so they can see it was done. Returns the link's token for the owner to send them.
 */
export async function pinResetLink(sid, actor, email, now = Date.now()) {
  const e = String(email || '').trim().toLowerCase();
  const ref = db().doc(`societies/${sid}/admins/${e}`);
  let token = '';
  for (let i = 0; i < 20; i++) token += ALPHABET[codes.randomInt(ALPHABET.length)];
  const id = await linkId(sid, token);
  const name = await db().runTransaction(async (tx) => {
    const a = (await tx.get(ref)).data();
    if (!a || !ROLES.includes(a.role)) fail('Admin not found.');
    if (a.pinLink) tx.delete(linkRef(sid, a.pinLink)); // an older link stops working
    tx.set(linkRef(sid, id), { email: e, exp: now + LINK_HOURS * 36e5, at: new Date(now), by: actor.name });
    tx.set(ref, { ...a, pinHash: null, legacyPinHash: null, pinLink: id, pv: (Number(a.pv) || 0) + 1, pinSetAt: new Date(now), pinSetBy: `${actor.name} (reset: a link to choose a new PIN)` });
    return a.name;
  });
  await db().doc(`societies/${sid}/private/limits/admins/${e}`).set({ fails: [] });
  await db().collection(`societies/${sid}/log`).add({ at: new Date(now), admin: actor.name, email: actor.email, action: "Reset an admin's PIN", details: `${name}: their old PIN stopped working and their phones were signed out. They choose a new PIN with a one-time link (${LINK_HOURS} hours).` });
  return { token, name, hours: LINK_HOURS };
}

/** The admin opens the owner's link and chooses their new PIN (6 to 8 digits). Signs them in on this phone. */
export const adminPinLinkSet = onCall(async (req) => {
  const sid = String(req.data?.sid || '');
  const token = String(req.data?.k || '');
  const pin = cleanPin(req.data?.pin);
  const trusted = req.data?.trusted === true;
  const NO = 'This link has expired or was already used. Ask the owner for a new one, or sign in with Google.';
  if (!SID_RE.test(sid) || !/^[a-z0-9]{10,40}$/.test(token)) throw new HttpsError('permission-denied', NO);
  const weak = codes.weakPin(pin); if (weak) fail(weak);
  const now = Date.now();
  const id = await linkId(sid, token);
  const hash = (email) => pinHash(sid, email, pin);
  const l0 = (await linkRef(sid, id).get()).data();
  if (!l0 || !(l0.exp > now)) throw new HttpsError('permission-denied', NO);
  const ph = await hash(l0.email);
  const a = await db().runTransaction(async (tx) => {
    const aRef = db().doc(`societies/${sid}/admins/${l0.email}`);
    const [l, cur] = [(await tx.get(linkRef(sid, id))).data(), (await tx.get(aRef)).data()];
    // Works once, until it expires, and only while it is the admin's latest link.
    if (!l || !(l.exp > now) || !cur || !ROLES.includes(cur.role) || cur.pinLink !== id) throw new HttpsError('permission-denied', NO);
    tx.delete(linkRef(sid, id));
    const next = { ...cur, pinHash: ph, legacyPinHash: null, pinLink: null, pv: (Number(cur.pv) || 0) + 1, pinSetAt: new Date(now), pinSetBy: `${cur.name} (with the owner's link)` };
    tx.set(aRef, next);
    return next;
  });
  await db().collection(`societies/${sid}/log`).add({ at: new Date(now), admin: a.name, email: a.email, action: 'Chose a new PIN with a link', details: '' });
  return { token: await signAdminToken({ role: 'admin', sid, email: a.email, pv: Number(a.pv) || 0 }, now, trusted), email: a.email, name: a.name };
});

/**
 * An admin changes their own PIN (the current one is needed if they have one). At least 6 digits, as in the old app. 2.55.6: never one
 * that is too easy to guess, and every try with a current PIN is counted before it is checked, with the same limit as signing in.
 */
export async function changePin(sid, actor, oldPin, nextPin) {
  const ref = db().doc(`societies/${sid}/admins/${actor.email}`);
  const a = (await ref.get()).data();
  if (!a) fail('Admin not found.');
  const cur = cleanPin(oldPin), next = cleanPin(nextPin), now = Date.now();
  const weak = codes.weakPin(next); if (weak) fail(weak);
  if (a.pinHash || a.legacyPinHash) {
    const limitRef = db().doc(`societies/${sid}/private/limits/admins/${actor.email}`);
    if (!(await takeTry(limitRef, now, codes.isBlocked))) throw new HttpsError('resource-exhausted', 'Too many wrong PINs. Wait an hour, or ask the owner to reset your PIN.');
    const ok = a.pinHash ? codes.sameHash(a.pinHash, await pinHash(sid, actor.email, cur)) : codes.sameHash(a.legacyPinHash, await legacyHash(cur));
    if (!ok) fail('Your current PIN is wrong.');
    await giveBack(limitRef, now, true);
  }
  await ref.set({ ...a, pinHash: await pinHash(sid, actor.email, next), legacyPinHash: null, pv: (Number(a.pv) || 0) + 1, pinSetAt: new Date(), pinSetBy: actor.name });
  await db().collection(`societies/${sid}/log`).add({ at: new Date(), admin: actor.name, email: actor.email, action: 'Changed PIN', details: '' });
}

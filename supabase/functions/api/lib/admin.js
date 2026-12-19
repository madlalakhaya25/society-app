// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin actions. Every change is checked against the society's rules here, logged, and kept in step
// with the roster. Admins are identified by their Google account email, checked on every call.
// This file holds sign-in and admin management; the other admin actions live in the admin*.js files
// next to it and are passed on from here, so app.js finds every admin action in one place.
import { FieldValue } from './store.js';
import { onCall, HttpsError, fail, db } from './core.js';
import { newPin, changePin } from './adminpin.js';
import * as ledger from './ledger.js';
import { asAdmin, log } from './adminauth.js';
import { maybeApplyHolds } from './adminmembers.js';
import { RULES_VERSION, RULES_NEW, RULES_WAIT_FROM, rulesAccepted } from './rules.js';
import { adminChangeWaits, propose, applyIfDue } from './guard.js';

export * from './adminauth.js';
export * from './adminpay.js';
export * from './adminfamily.js';
export * from './admincalls.js';
export * from './admindoubles.js';
export * from './adminmembers.js';
export * from './adminsuper.js';
export * from './adminrobot.js';
export * from './adminpayers.js';
export * from './adminflags.js';
export * from './adminextra.js';
export * from './adminweek.js';
export { adminConfirmChange, adminStopChange } from './guard.js';

/* ---------------- sign-in and admin management ---------------- */

/** After Google sign-in: which societies this person administers. */
export const adminActivate = onCall(async (req) => {
  const t = req.auth && req.auth.token;
  if (!t || !t.email || t.email_verified === false) throw new HttpsError('unauthenticated', 'Please sign in with your Google account.');
  const email = String(t.email).toLowerCase();
  const snap = await db().collectionGroup('admins').where('email', '==', email).get();
  const list = [];
  for (const d of snap.docs) {
    const sid = d.ref.parent.parent.id, a = d.data();
    if (!['full', 'limited'].includes(a.role)) continue;
    if (t.via === 'pin' && (t.sid !== sid || (Number(t.pv) || 0) !== (Number(a.pv) || 0))) continue;
    const s = (await db().doc(`societies/${sid}`).get()).data() || {};
    list.push({ sid, name: s.name || sid, role: a.role, adminName: a.name || '', popiaOk: !!(a.popia && a.popia.version === (s.popiaVersion || '1')), owner: (s.owners || []).includes(email), super: a.role === 'full' && a.super === true });
  }
  for (const s of list) { await applyIfDue(s.sid); await maybeApplyHolds(s.sid); }
  return { societies: list };
});

export const adminAcceptPopia = onCall(async (req) => {
  const sid = req.data?.sid;
  const { admin, society } = await asAdmin(req, sid, { popia: false });
  if (req.data?.agree !== true) fail('Please tick the box to show you agree.');
  await db().doc(`societies/${sid}/admins/${admin.email}`).update({ popia: { version: society.popiaVersion || '1', acceptedAt: FieldValue.serverTimestamp() } });
  await log(sid, admin, 'Accepted admin privacy rules', '');
  return { ok: true };
});

/** Owners add, change or remove admins. Removing takes effect at once. */
export const adminSetAdmin = onCall(async (req) => {
  const { sid, email, role, name } = req.data || {};
  const { admin, society } = await asAdmin(req, sid);
  if (!(society.owners || []).includes(admin.email)) throw new HttpsError('permission-denied', 'Only the society owner can manage admins.');
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) fail('Please enter a valid email address.');
  if (e === admin.email && role !== 'full') fail('You cannot remove or limit yourself.');
  const ref = db().doc(`societies/${sid}/admins/${e}`);
  if (!role) {
    await ref.delete();
    await log(sid, admin, 'Removed admin', e);
  } else {
    if (!['full', 'limited'].includes(role)) fail('Choose full or limited.');
    const clean = String(name || '').trim().slice(0, 40);
    if (!clean) fail('Please enter the admin’s name.');
    const same = await db().collection(`societies/${sid}/admins`).where('name', '==', clean).get();
    if (same.docs.some((d) => d.id !== e)) fail('Another admin already has this name. Add a surname or initial, so the sign-in list is clear.');
    // More power (a new admin, or limited to full) waits 48 hours and is shown to every full admin (guard.js).
    const cur = (await ref.get()).data();
    if (adminChangeWaits(cur, role)) {
      const c = await propose(sid, admin, { kind: 'admin', admin: { email: e, name: clean, role } });
      return { ok: true, waiting: true, applyAtMs: c.applyAtMs };
    }
    await ref.set({ email: e, name: clean, role }, { merge: true });
    await log(sid, admin, 'Set admin', `${clean} (${e}): ${role}`);
  }
  return { ok: true };
});

/** Full admins give an admin (themselves included) a new sign-in PIN, shown once. */
export const adminNewPin = onCall(async (req) => {
  const { sid, email } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  return { pin: await newPin(sid, admin, email || admin.email) };
});

/** An admin sets or changes their own sign-in PIN. */
export const adminChangePin = onCall(async (req) => {
  const { sid, oldPin, newPin: next } = req.data || {};
  const { admin } = await asAdmin(req, sid);
  await changePin(sid, admin, oldPin, next);
  return { ok: true };
});

/** Owners: who has accepted the current privacy notice (members and admins). */
export const adminPopiaStats = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin, society } = await asAdmin(req, sid);
  if (!(society.owners || []).includes(admin.email)) throw new HttpsError('permission-denied', 'Only the society owner can see this.');
  const v = society.popiaVersion || '1';
  const ms = (await db().collection(`societies/${sid}/members`).where('status', 'in', ['active', 'waiting']).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  const act = ms.filter((m) => m.status === 'active');
  const rv = society.rulesVersion || null;
  const privOk = (m) => !!(m.popia && m.popia.version === v);
  const rulesOk = (m) => rulesAccepted(m, society); // 2.28.0: these rules or newer ones (accepted before a super admin asked everyone)
  const missing = act.filter((m) => !(privOk(m) && rulesOk(m)))
    .map((m) => ({ bp: m.bp, name: `${m.name} ${m.surname}`.trim(), cell: m.cell || '', privacy: privOk(m), rules: rulesOk(m) }))
    .sort((a, b) => (a.bp < b.bp ? -1 : 1));
  const admins = (await db().collection(`societies/${sid}/admins`).get()).docs.map((d) => d.data())
    .map((a) => ({ name: a.name, ok: !!(a.popia && a.popia.version === v), when: a.popia && a.popia.acceptedAt ? a.popia.acceptedAt : null }));
  // latestRules (2.27.0): the version of the rules the member page shows now, so a super admin can ask members to accept it.
  // latestNew (2.28.0): what is new in it; rulesWaitFrom: the day the rules box says the waiting period applies from, next to the
  // society's own start date (waitFrom), so the owner can check they agree before asking members.
  return { version: v, rulesVersion: rv, latestRules: RULES_VERSION, latestNew: RULES_NEW, rulesWaitFrom: RULES_WAIT_FROM, waitFrom: society.waitFrom || null, rulesSet: society.rulesSet || null, active: act.length, accepted: act.length - missing.length, rulesAccepted: rv ? act.filter(rulesOk).length : null, waiting: ms.length - act.length, missing, admins };
});

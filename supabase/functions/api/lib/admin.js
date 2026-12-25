// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin actions. Every change is checked against the society's rules here, logged, and kept in step
// with the roster. Admins are identified by their Google account email, checked on every call.
// This file holds sign-in and admin management; the other admin actions live in the admin*.js files
// next to it and are passed on from here, so app.js finds every admin action in one place.
import { FieldValue } from './store.js';
import * as codes from './codes.js';
import { onCall, HttpsError, fail, db } from './core.js';
import { newPin, changePin, pinResetLink } from './adminpin.js';
import * as ledger from './ledger.js';
import { asAdmin, log } from './adminauth.js';
import { maybeApplyHolds } from './adminmembers.js';
import { RULES_VERSION, RULES_NEW, RULES_WAIT_FROM, rulesAccepted } from './rules.js';
import { adminChangeWaits, propose, applyIfDue } from './guard.js';

export * from './adminauth.js';
export * from './adminpay.js';
export * from './adminfamily.js';
export * from './admincalls.js';
export { adminLine } from './callline.js';
export * from './admindoubles.js';
export * from './adminmembers.js';
export * from './adminsuper.js';
export * from './adminrobot.js';
export * from './adminpayers.js';
export * from './adminflags.js';
export * from './adminextra.js';
export * from './adminweek.js';
export { adminPledge } from './pledge.js';
export { adminKin } from './kin.js';
export { adminLeftUndo } from './leftundo.js';
export { adminStopCall } from './callstop.js';
export { adminPot } from './pot.js';
export { adminBoost, memberBoost } from './boost.js';
export { adminEarly, adminEarlySuggest } from './early.js'; // 2.55.8, early help for Help to finish
export * from './adminrestore.js';
export * from './adminusedline.js';
export * from './adminholdchain.js';
export * from './adminbankrepair.js';
export * from './adminmoneyout.js';
export * from './adminbankgap.js'; // 2.56.0, Bank vs app
export * from './admincash.js'; // 2.72.0, cash batches
export { adminStorage } from './adminstorage.js'; // 2.66.0, slip storage and backups (super admins)
export * from './adminbankfix.js'; // 2.58.0, Bank vs app R2: fix buttons inside the groups
export * from './adminfixmoney.js';
export { adminTopUps, adminTopUp, adminTopUpSuggest, adminTopUpDismiss } from './admintopup.js'; // 2.83.0, top up a payment
export * from './adminclosedundo.js';
export * from './adminhistory.js';
export * from './withdraw.js'; // 2.82.0, an admin withdraws a payment they recorded
export * from './adminproposals.js'; // 2.84.0, Claude proposes, two admins approve
export { adminUntieHand } from './adminbanktools.js'; // 2.85.0 (the security review of #331): a super admin asks, a second admin approves
export { adminFlagAdd, adminClaudeFlags, adminFlagDismiss } from './adminclaudeflags.js'; // 2.84.2, Claude flags for admins
export { adminConfirmChange, adminStopChange } from './guard.js';
export { adminPinLinkSet } from './adminpin.js';
export { adminCellDecide } from './admincells.js';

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
  const { sid, email, role, name, bp } = req.data || {};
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
    // 2.29.0: the admin's own BP number when they are also a member (empty: not a member). They never confirm or approve for it.
    const own = bp == null ? null : String(bp).trim() ? codes.normBp(bp) : '';
    if (own) { const m = (await db().doc(`societies/${sid}/members/${own}`).get()).data(); if (!m) fail(`${own} is not a member. Check the BP number.`); }
    // More power (a new admin, or limited to full) waits 48 hours and is shown to every full admin (guard.js).
    const cur = (await ref.get()).data();
    if (adminChangeWaits(cur, role)) {
      const c = await propose(sid, admin, { kind: 'admin', admin: { email: e, name: clean, role, ...(own !== null ? { bp: own } : {}) } });
      return { ok: true, waiting: true, applyAtMs: c.applyAtMs };
    }
    await ref.set({ email: e, name: clean, role, ...(own !== null ? { bp: own } : {}) }, { merge: true });
    await log(sid, admin, 'Set admin', `${clean} (${e}): ${role}${own ? `, own membership ${own}` : own === '' ? ', not a member' : ''}`);
  }
  return { ok: true };
});

/**
 * A new sign-in PIN (2.29.0, the owner's decision of 19 Dec 2026).
 * - For yourself: signed in with Google (the way back when you lost your PIN), shown once, to you only.
 * - For another admin: the society owner only. Their PIN stops working and their phones are signed out at once, and the owner gets
 *   a one-time link to send them, with which they choose a new PIN themselves. Nobody else ever sees it.
 */
export const adminNewPin = onCall(async (req) => {
  const { sid, email } = req.data || {};
  const { admin, society } = await asAdmin(req, sid);
  const e = String(email || admin.email).trim().toLowerCase();
  if (e === admin.email) {
    if (admin.signedIn !== 'google') throw new HttpsError('permission-denied', 'To make yourself a new PIN, sign in with Google first. To change your PIN, use More > My PIN.');
    return { pin: await newPin(sid, admin, e) };
  }
  if (!(society.owners || []).map((x) => String(x).toLowerCase()).includes(admin.email)) throw new HttpsError('permission-denied', "Only the society owner can reset another admin's PIN. Each admin can change their own PIN on More > My PIN.");
  const r = await pinResetLink(sid, admin, e);
  return { link: r.token, name: r.name, hours: r.hours };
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
    .map((m) => ({ bp: m.bp, name: `${m.name} ${m.surname}`.trim(), cell: m.mainDeceasedAt ? '' : m.cell || '', privacy: privOk(m), rules: rulesOk(m) }))
    .sort((a, b) => (a.bp < b.bp ? -1 : 1));
  const admins = (await db().collection(`societies/${sid}/admins`).get()).docs.map((d) => d.data())
    .map((a) => ({ name: a.name, ok: !!(a.popia && a.popia.version === v), when: a.popia && a.popia.acceptedAt ? a.popia.acceptedAt : null }));
  // latestRules (2.27.0): the version of the rules the member page shows now, so a super admin can ask members to accept it.
  // latestNew (2.28.0): what is new in it; rulesWaitFrom: the day the rules box says the waiting period applies from, next to the
  // society's own start date (waitFrom), so the owner can check they agree before asking members.
  return { version: v, rulesVersion: rv, latestRules: RULES_VERSION, latestNew: RULES_NEW, rulesWaitFrom: RULES_WAIT_FROM, waitFrom: society.waitFrom || null, rulesSet: society.rulesSet || null, active: act.length, accepted: act.length - missing.length, rulesAccepted: rv ? act.filter(rulesOk).length : null, waiting: ms.length - act.length, missing, admins };
});

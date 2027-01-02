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
import { rulesNow, RULES_WAIT_FROM, rulesAccepted } from './rules.js';
import { rulesWant, threeOn } from './waiting.js';
import { adminChangeWaits, propose, applyIfDue, bpFields, superFields, describe } from './guard.js';
import { cleanAwayUntil } from './proposals.js';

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
export { adminEarlyMore } from './earlymore.js'; // 2.110.0, the left-over of it
export { adminMoveHelp } from './movehelp.js'; // 2.118.0, move help from one family to another
export { adminFinalEarly } from './finalearly.js'; // 2.120.0, a family's part was its last payment
export * from './adminrestore.js';
export * from './adminusedline.js';
export * from './adminholdchain.js';
export * from './adminbankrepair.js';
export * from './adminmoneyout.js';
export * from './adminbankgap.js'; // 2.56.0, Bank vs app
export { adminBankEffect } from './bankeffect.js'; // 2.106.0, "If you do this" on a row of Bank and app
export * from './adminolddeposits.js'; // 2.92.8, the old deposits list: each open one linked to its saved bank line, then retired
export * from './admincash.js'; // 2.72.0, cash batches
export { adminJoinFees, adminJoinFeesAsk } from './adminjoinfees.js'; // 2.101.0, joining fees groups
export { adminStorage } from './adminstorage.js'; // 2.66.0, slip storage and backups (super admins)
export { adminNewPicture, adminSwapPictures } from './adminnewpics.js'; // 2.111.0, new statement pictures without the account balance
export * from './adminbankfix.js'; // 2.58.0, Bank vs app R2: fix buttons inside the groups
export * from './adminfixmoney.js';
export { adminTopUps, adminTopUp, adminTopUpSuggest, adminTopUpDismiss } from './admintopup.js'; // 2.83.0, top up a payment
export * from './adminclosedundo.js';
export * from './adminreverse.js'; // 2.104.0
export { adminOtherUndo } from './adminotherundo.js';
export { adminRejectPayments } from './adminrejectmany.js'; // 2.91.1, reject several payments to check, each as the single Reject // 2.91.1, undo confirmed other money (a second admin approves)
export * from './adminhistory.js';
export { adminPaymentWhy } from './saywhy.js'; // 2.128.0, why a payment was rejected, said afterwards
export * from './withdraw.js'; // 2.82.0, an admin withdraws a payment they recorded
export { adminLinkSlip } from './adminlinkslip.js'; // 2.102.0, a slip linked to the payment already recorded from the bank
export * from './adminproposals.js'; // 2.84.0, Claude proposes, two admins approve
export { adminClaudeDid } from './claudedid.js'; // 2.106.0, What Claude did
export { adminCloseMonth, adminReopenMonth } from './adminclosemonth.js'; // 2.107.0, close a month
export { adminHoldClues } from './holdclues.js'; // 2.106.0, Check first for a member on hold
export { adminAmountRight } from './amountright.js'; // 2.93.0, Put the amount right (less: a person asks, a different full admin confirms)
export { adminHandJoinList, adminHandJoin } from './adminhandjoin.js'; // 2.109.0: a bank line joined to money added by hand, by two admins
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
    list.push({ sid, name: s.name || sid, role: a.role, adminName: a.name || '', popiaOk: !!(a.popia && a.popia.version === (s.popiaVersion || '1')), owner: (s.owners || []).includes(email), super: a.role === 'full' && a.super === true, bp: a.bp || '', notMember: !!a.notMember }); // 2.89.0: bp and notMember (alone.js)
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
    // 2.89.1: an earlier BP number is kept when it is cleared or changed (guard.js bpFields), read in the save.
    await db().runTransaction(async (tx) => {
      const now = (await tx.get(ref)).data();
      if (!now) fail('This admin was removed a moment ago. Open the page again.');
      tx.set(ref, { email: e, name: clean, role, ...superFields(now, role), ...bpFields(now, own, e !== admin.email) }, { merge: true });
    });
    await log(sid, admin, 'Set admin', `${clean} (${e}): ${role}${own ? `, own membership ${own}` : own === '' ? ', not a member' : ''}`);
    if (own) return { ok: true, bp: own };
  }
  return { ok: true };
});

/**
 * 2.103.0 (the owner's yes of 27 Dec 2026): a deputy, a full admin who is a super admin too, so the society does not hang on one person.
 * The society owner only: { email, on }. on: it gives more power, so it waits 48 hours, every full admin sees it and any of them can stop
 * it (guard.js). Off: at once, it only takes power away (and it stops one that still waits). For an existing full admin; never a limited
 * admin, never yourself, never an owner (their super admin is set by data and is not given or taken here). A deputy confirms payments,
 * confirms alone while that switch is on, and changes the society settings; they are not an owner, so they never add, change or remove an
 * admin, nor choose who approves payouts. Kept on the admin's record: super: true and deputy { by, byEmail, at }. Claude keeps working for
 * the owner, never for a deputy (robot.js bossOf). Logged. Never Claude (asAdmin refuses the robot).
 */
export const adminSetDeputy = onCall(async (req) => {
  const { sid, email, on } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const owners = (society.owners || []).map((x) => String(x).toLowerCase());
  if (!owners.includes(admin.email)) throw new HttpsError('permission-denied', 'Only the society owner can make or stop a deputy.');
  if (typeof on !== 'boolean') fail('Say whether they are a deputy.');
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(e)) fail('Choose the admin.');
  if (owners.includes(e)) fail(e === admin.email ? 'You are the owner, so you are not a deputy. Nothing changes for you.' : 'They are an owner, not a deputy.');
  const ref = db().doc(`societies/${sid}/admins/${e}`), cur = (await ref.get()).data();
  if (!cur) fail('Admin not found.');
  if (on) {
    if (cur.role !== 'full') fail('Only a full admin can be a deputy. Make them a full admin first.');
    if (cur.super === true) fail(`${cur.name || e} is a super admin already.`);
    const c = await propose(sid, admin, { kind: 'deputy', admin: { email: e, name: cur.name || e } });
    return { ok: true, waiting: true, applyAtMs: c.applyAtMs };
  }
  const socRef = db().doc(`societies/${sid}`);
  await db().runTransaction(async (tx) => {
    const [a, s] = await Promise.all([tx.get(ref), tx.get(socRef)]);
    const now = a.data(), c = (s.data() || {}).pendingChange;
    const waits = !!c && c.kind === 'deputy' && c.admin.email === e;
    if (!now) fail('Admin not found.');
    if (now.super !== true && !now.deputy && !waits) fail(`${now.name || e} is not a deputy.`);
    tx.update(ref, { super: false, deputy: null });
    if (waits) tx.update(socRef, { pendingChange: null, recentChange: { text: `Stopped by ${admin.name}: ${describe(c)}`, atMs: Date.now() } });
    log(sid, admin, 'Stopped a deputy', `${now.name || e} (${e}): not a super admin any more, still a ${now.role} admin`, tx);
  });
  return { ok: true };
});

/**
 * 2.88.9, "Mark an admin away" (26 Dec 2026: the third admin is away for days, and the warnings counted him as one who could confirm
 * Claude's proposals). A super admin (a person) marks a full admin away until a day at most 30 days ahead, or back now:
 * { email, until: 'yyyy-mm-dd' | null }. Kept on the admin's record as away: { until, by, at } and logged. While marked, that admin is
 * not counted as one who could confirm (proposals.js confirmersOf, and so the stuck rule), so the warnings say how it really is. It is
 * only a count: the admin still signs in and does everything as before. It ends by itself after that day. Only this call sets it: a
 * super admin switches it; no code ever does.
 */
export const adminSetAway = onCall(async (req) => {
  const { sid, email, until } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can mark an admin away.');
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(e)) fail('Choose the admin.');
  const ref = db().doc(`societies/${sid}/admins/${e}`);
  const back = until == null || until === '';
  const day = back ? null : cleanAwayUntil(until);
  if (day && day.error) fail(day.error);
  const name = await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    if (!cur) fail('Admin not found.');
    if (cur.role !== 'full') fail('Only a full admin can be marked away (limited admins never confirm anything).');
    if (back && !cur.away) fail(`${cur.name || e} is not marked away.`);
    tx.update(ref, { away: back ? null : { until: day.until, by: admin.name, at: new Date() } });
    return cur.name || e;
  });
  await log(sid, admin, back ? 'Marked an admin back' : 'Marked an admin away', back ? `${name}: counted again as an admin who can confirm`
    : `${name}: away until ${day.until}. Not counted as an admin who can confirm until then; they can still sign in and do everything`);
  return { ok: true, until: back ? null : day.until };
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
  const rv = rulesWant(society), latest = rulesNow(society);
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
  return { version: v, rulesVersion: rv, latestRules: latest.version, latestNew: latest.isNew, ...(threeOn(society) ? { wait3From: threeOn(society) } : {}), rulesWaitFrom: RULES_WAIT_FROM, waitFrom: society.waitFrom || null, rulesSet: society.rulesSet || null, active: act.length, accepted: act.length - missing.length, rulesAccepted: rv ? act.filter(rulesOk).length : null, waiting: ms.length - act.length, missing, admins };
});

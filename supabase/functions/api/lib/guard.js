// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Changes to who controls the money wait before they take effect. Adding an admin, making an admin full, or changing who
// approves payouts is shown to every full admin at the top of To do and takes effect after 48 hours, or at once when a second owner
// confirms it. Any full admin can stop it in that time. While a change waits, no payout can be approved or recorded as paid.
// Removing an admin or making an admin limited takes effect at once (it only takes power away).
// 2.103.0: making a full admin a deputy (a super admin who is not the owner: admin.js adminSetDeputy) waits the same 48 hours, is shown and
// can be stopped the same way. It is the one change that does not pause payouts: a deputy has no more say over a family's money than any
// full admin (payout.js never looks at super), and a family must not wait for it.
import { onCall, fail, db, HttpsError } from './core.js';
import { asAdmin, log } from './adminauth.js';

export const WAIT_MS = 48 * 36e5;
/** How long a change that took effect stays at the top of To do, so every admin sees it. */
export const SHOW_MS = 14 * 864e5;

/** Does this admin change give someone more power (a new admin, or limited to full)? Those wait. */
export function adminChangeWaits(current, role) {
  if (!role) return false; // removing takes power away
  if (!current) return true; // a new admin
  return role === 'full' && current.role !== 'full';
}

/** Does this approvers change wait? The first list is set at once (nobody approves payouts yet); later changes wait. */
export function approversChangeWait(currentList) {
  return Array.isArray(currentList) && currentList.length > 0;
}

/**
 * 2.89.1: what changes on an admin's record (cur) when their own BP number is set to bp ('' clears it; null leaves it as it is). The
 * earlier number is kept (hadBp, never sent to a page): it stays their own membership for every "never your own membership" check, so
 * nobody takes their own number off to confirm something about themselves. byOther: a different owner does it; when they clear it, the
 * earlier numbers are let go too (two people then agree that it was never theirs). With a number they are a member, so an earlier
 * "I am not a member" (alone.js) is gone, and clearing the number never brings it back.
 */
export function bpFields(cur, bp, byOther) {
  if (bp == null) return {};
  const had = (cur && Array.isArray(cur.hadBp) && cur.hadBp) || [], was = String((cur && cur.bp) || '').trim().toUpperCase();
  const keep = !bp && byOther ? [] : [...new Set([...had, was])].filter((b) => b && b !== bp);
  return { bp, ...(keep.length || had.length ? { hadBp: keep } : {}), ...(bp ? { notMember: null } : {}) };
}

/**
 * 2.103.0: super admin and deputy on an admin's record (cur) when their role is set to role. Super admin belongs to a full admin only: made
 * limited, it is taken off the record, so it does not come back by itself when they are made full again later. A full admin who stays full
 * (a new name, a BP number) keeps what they have.
 */
export const superFields = (cur, role) => (cur && (cur.super || cur.deputy) && !(role === 'full' && cur.role === 'full') ? { super: false, deputy: null } : {});

/** Plain words for a change, used at the top of To do and in the log. */
export function describe(c) {
  if (!c) return '';
  if (c.kind === 'admin') return `${c.by} asked to make ${c.admin.name} (${c.admin.email}) a ${c.admin.role} admin`;
  if (c.kind === 'deputy') return `${c.by} asked to make ${c.admin.name} (${c.admin.email}) a deputy (super admin)`;
  return `${c.by} asked to change who approves payouts to ${c.approvers.map((a) => a.name).join(', ')}`;
}

/** Does this waiting change pause payouts? Every kind but a deputy: that gives no say over a family's money. */
export const pausesPayouts = (c) => !!c && c.kind !== 'deputy';

/** A waiting change that is due (48 hours passed). */
export const isDue = (c, now = Date.now()) => !!c && Number(c.applyAtMs || 0) <= now;

/** Save a change to wait for 48 hours. Only one change can wait at a time. */
export async function propose(sid, admin, change) {
  const ref = db().doc(`societies/${sid}`);
  const now = Date.now();
  const c = { ...change, id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, by: admin.name, byEmail: admin.email, atMs: now, applyAtMs: now + WAIT_MS };
  await db().runTransaction(async (tx) => {
    const s = (await tx.get(ref)).data() || {};
    if (s.pendingChange) fail('Another change to the admins or payout approvers is already waiting. Confirm or stop it first (at the top of To do).');
    tx.update(ref, { pendingChange: c });
    log(sid, admin, 'Asked for a change (waits 48 hours)', describe(c), tx);
  });
  return c;
}

/** Make a waiting change take effect (inside a transaction). Checks again that it still makes sense. */
async function apply(sid, tx, s, c, who) {
  const ref = db().doc(`societies/${sid}`);
  if (c.kind === 'admin') {
    const aRef = db().doc(`societies/${sid}/admins/${c.admin.email}`), cur = (await tx.get(aRef)).data() || {};
    tx.set(aRef, { email: c.admin.email, name: c.admin.name, role: c.admin.role, ...superFields(cur, c.admin.role), ...bpFields(cur, c.admin.bp, c.byEmail !== c.admin.email) }, { merge: true });
  } else if (c.kind === 'deputy') {
    // Still a full admin, as when it was asked (one made limited or removed meanwhile never becomes a super admin).
    const aRef = db().doc(`societies/${sid}/admins/${c.admin.email}`), cur = (await tx.get(aRef)).data();
    if (!cur || cur.role !== 'full') {
      tx.update(ref, { pendingChange: null, recentChange: { text: `Not made: ${describe(c)} (they are no longer a full admin)`, atMs: Date.now() } });
      log(sid, who, 'Change not made', describe(c), tx);
      return;
    }
    tx.update(aRef, { super: true, deputy: { by: c.by, byEmail: c.byEmail, at: new Date() } });
  } else {
    const docs = await Promise.all(c.approvers.map((a) => tx.get(db().doc(`societies/${sid}/admins/${a.email}`))));
    if (docs.some((d) => !d.exists || d.data().role !== 'full')) {
      tx.update(ref, { pendingChange: null, recentChange: { text: `Not made: ${describe(c)} (one of them is no longer a full admin)`, atMs: Date.now() } });
      log(sid, who, 'Change not made', describe(c), tx);
      return;
    }
  }
  tx.update(ref, { ...(c.kind === 'approvers' ? { payoutApprovers: c.approvers } : {}), pendingChange: null, recentChange: { text: `Done: ${describe(c)}`, atMs: Date.now(), how: who.name } });
  log(sid, who, 'Change took effect', describe(c), tx);
}

/** Apply the waiting change if its 48 hours are up. Called when admins sign in, before payouts, and each night. */
export async function applyIfDue(sid, now = Date.now()) {
  const ref = db().doc(`societies/${sid}`);
  return db().runTransaction(async (tx) => {
    const s = (await tx.get(ref)).data() || {};
    if (!isDue(s.pendingChange, now)) return false;
    await apply(sid, tx, s, s.pendingChange, { name: 'System (48 hours passed)', email: '' });
    return true;
  });
}

/** Stop payouts while a change to the people who control them is waiting. Applies a due change first, and returns the society as it is then. */
export async function checkNoWaitingChange(sid) {
  await applyIfDue(sid);
  const s = (await db().doc(`societies/${sid}`).get()).data() || {};
  if (pausesPayouts(s.pendingChange)) {
    fail(`Payouts are paused: ${describe(s.pendingChange)}. It takes effect on ${new Date(s.pendingChange.applyAtMs).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' })} unless an admin stops it, or a second owner confirms it sooner (see the top of To do).`);
  }
  return s; // the society as it is now (a change that was due has been made)
}

/** A second owner (not the one who asked) confirms a waiting change: it takes effect at once. */
export const adminConfirmChange = onCall(async (req) => {
  const { sid, id } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!(society.owners || []).includes(admin.email)) throw new HttpsError('permission-denied', 'Only an owner can confirm this change.');
  const ref = db().doc(`societies/${sid}`);
  await db().runTransaction(async (tx) => {
    const s = (await tx.get(ref)).data() || {};
    const c = s.pendingChange;
    if (!c || c.id !== id) fail('This change is no longer waiting. Please open To do again.');
    if (c.byEmail === admin.email) fail('A different owner must confirm the change you asked for. Otherwise it takes effect after 48 hours.');
    await apply(sid, tx, s, c, admin);
  });
  return { ok: true };
});

/** Any full admin stops a waiting change. */
export const adminStopChange = onCall(async (req) => {
  const { sid, id } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const ref = db().doc(`societies/${sid}`);
  await db().runTransaction(async (tx) => {
    const s = (await tx.get(ref)).data() || {};
    const c = s.pendingChange;
    if (!c || c.id !== id) fail('This change is no longer waiting. Please open To do again.');
    tx.update(ref, { pendingChange: null, recentChange: { text: `Stopped by ${admin.name}: ${describe(c)}`, atMs: Date.now() } });
    log(sid, admin, 'Stopped a change', describe(c), tx);
  });
  return { ok: true };
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.81.0 (the security review of 24 Dec 2026): how a one-proof link (the member's own pay link, paylink.js; the buddy link, buddy.js)
// is used. Before, the link was deleted while the proof was saved and written back if saving failed: a link an admin stopped (or
// replaced) during that moment came back to life, and a link made during it was forgotten on the member's record. Now the link is
// claimed (marked with this attempt's id, in a transaction) and only deleted once the proof is saved. A failed save lets go of the
// claim only if the link is still there and still this attempt's; a stopped or replaced link stays gone. The member's record forgets
// the link only when it is still the same link.
import { db } from './core.js';

/**
 * A claim older than this belongs to an attempt that stopped half way: another attempt may take the link. Longer than an edge
 * function can ever run (the security re-review of 24 Dec 2026: 2 minutes was shorter, so a stalled save and a second attempt could
 * both have saved a payment with one link).
 */
export const CLAIM_MS = 7 * 60e3;
export const claimId = () => crypto.randomUUID();

/** Claim the link for this attempt: its record, or null when it is gone, has expired or another attempt is saving with it. */
export function claimLink(ref, id, now = Date.now()) {
  return db().runTransaction(async (tx) => {
    const l = (await tx.get(ref)).data();
    if (!l || !(l.exp > now)) return null;
    if (l.claim && l.claim !== id && now - Number(l.claimAt || 0) < CLAIM_MS) return null;
    tx.set(ref, { ...l, claim: id, claimAt: now });
    return l;
  });
}
/**
 * The proof is saved: the link is used up, whoever holds the claim now (a later attempt that took over an old claim must not keep a
 * link whose proof is in). Stop or a new link may have deleted it already.
 */
export function useLink(ref) {
  return db().runTransaction(async (tx) => { if ((await tx.get(ref)).exists) tx.delete(ref); });
}
/** Saving failed: the link works again, only if it is still there and still this attempt's. */
export function releaseLink(ref, id) {
  return db().runTransaction(async (tx) => {
    const l = (await tx.get(ref)).data();
    if (!l || l.claim !== id) return;
    const { claim, claimAt, ...rest } = l; // eslint-disable-line no-unused-vars
    tx.set(ref, rest);
  });
}
/**
 * The member's record after a proof: `fields` are always kept (the payment number: the buddy's 6 months count from it); `forget`
 * (the link's hash cleared) only when the record still points at this link, not at a newer one made in the meantime.
 */
export function markUsed(ref, hash, fields, forget) {
  return db().runTransaction(async (tx) => {
    const mine = (await tx.get(ref)).data() || {};
    tx.set(ref, { ...mine, ...fields, ...(mine.hash === hash ? forget : {}) });
  });
}

/**
 * Every night (daily.js): the records of pay and buddy links whose time is up are deleted (they open nothing already). At most 200 of
 * each a night; the members' own records (members/{bp}) stay, the buddy's 6 months count from them. Returns how many went.
 */
export async function trimLinks(sid, now = Date.now()) {
  let n = 0;
  for (const kind of ['paylink', 'buddy']) {
    const snap = await db().collection(`societies/${sid}/private/${kind}/links`).where('exp', '<', now).limit(200).get();
    for (const d of snap.docs) { await db().doc(d.ref.path).delete(); n += 1; }
  }
  return n;
}

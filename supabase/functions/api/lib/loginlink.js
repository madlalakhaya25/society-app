// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// A one-time sign-in link for a member, sent on WhatsApp by an admin (an invite, or "Send sign-in link").
// Opening the link and typing the last 4 digits of their cellphone number signs the member in. Since 2.29.0 (the owner's decision
// of 19 Dec 2026: admins no longer see members' secret codes) a new link also asks the member to choose their own secret code
// (6 digits): that is how a member gets a code, or a new one. The link works once, for 48 hours, is dead after 5 wrong tries, and
// a newer link replaces it. Only a hash of it is kept.
import * as codes from './codes.js';
import { db, env } from './core.js';

export const LINK_HOURS = 48;
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alike letters or digits

export function newLinkToken() { let s = ''; for (let i = 0; i < 20; i++) s += ALPHABET[codes.randomInt(ALPHABET.length)]; return s; }
const hashOf = async (sid, bp, token) => codes.hashCode(await env.secret('code_pepper'), sid, bp, 'link:' + token);
const refOf = (sid, bp) => db().doc(`societies/${sid}/private/links/members/${bp}`);

/**
 * Make a fresh link token for a member (replacing any earlier one, which stops working) and return it. set (2.29.0, every link made
 * now): the member chooses their own secret code when they use it.
 */
export async function createLoginLink(sid, bp, now = Date.now(), { set = true, by = '' } = {}) {
  const token = newLinkToken();
  await refOf(sid, bp).set({ hash: await hashOf(sid, bp, token), exp: now + LINK_HOURS * 36e5, tries: 0, at: new Date(now), ...(set ? { set: true } : {}), ...(by ? { by } : {}) });
  return token;
}

/** Do the last 4 digits belong to the member's own cellphone number or their next of kin's? */
export function lastFourOk(member, last4) {
  const four = String(last4 || '').replace(/\D/g, '');
  return /^\d{4}$/.test(four) && !!member && member.status !== 'left' &&
    [member.cell, ...(member.family || []).filter((p) => p.role === 'next-of-kin').map((p) => p.cell)].some((c) => codes.normCell(c) && codes.normCell(c).slice(-4) === four);
}

/**
 * Check a link and the last 4 digits of the member's cellphone (their own or their next of kin's number), in a transaction, so tries
 * sent at the same moment are all counted (2.29.0). Returns null when it did not work (a try is counted; every failure looks the
 * same to the caller), { needCode: true } when it is right but the member still has to choose a secret code (the link is kept), { weak }
 * when it is right but the code they chose is too easy (2.55.6: weak, worked out by the caller; the link is kept), or { set } when it is used up now (set: the member's chosen code must be saved).
 */
export async function useLoginLink(sid, bp, token, last4, member, now = Date.now(), { hasCode = false, weak = '' } = {}) {
  const ref = refOf(sid, bp);
  const t = String(token || '');
  const want = /^[a-z0-9]{10,40}$/.test(t) ? await hashOf(sid, bp, t) : '';
  return db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) return null;
    const l = s.data();
    if (!(l.exp > now) || (l.tries || 0) >= 5) { tx.delete(ref); return null; }
    // 2.55.6: another link (an older one, or a made-up one) is not a try on this link: it was, and an old WhatsApp message could use
    // up the new link. The limit for one internet address still counts it (signin.js).
    if (!(want && codes.sameHash(l.hash, want))) return null;
    if (!lastFourOk(member, last4)) {
      if ((l.tries || 0) + 1 >= 5) tx.delete(ref); else tx.set(ref, { ...l, tries: (l.tries || 0) + 1 });
      return null;
    }
    if (l.set === true && !hasCode) return { needCode: true };
    if (weak) return { weak };
    tx.delete(ref); // single use
    return { set: l.set === true };
  });
}

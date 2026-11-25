// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// A one-time sign-in link for a member, sent in the invite / new-code WhatsApp message.
// Opening the link and typing the last 4 digits of their cellphone number signs the member in, without typing the secret code.
// The link works once, for 48 hours, and is dead after 5 wrong tries. Only a hash of it is kept.
import * as codes from './codes.js';
import { db, env } from './core.js';

export const LINK_HOURS = 48;
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alike letters or digits

export function newLinkToken() { let s = ''; for (let i = 0; i < 20; i++) s += ALPHABET[codes.randomInt(ALPHABET.length)]; return s; }
const hashOf = async (sid, bp, token) => codes.hashCode(await env.secret('code_pepper'), sid, bp, 'link:' + token);
const refOf = (sid, bp) => db().doc(`societies/${sid}/private/links/members/${bp}`);

/** Make a fresh link token for a member (replacing any earlier one) and return it. */
export async function createLoginLink(sid, bp, now = Date.now()) {
  const token = newLinkToken();
  await refOf(sid, bp).set({ hash: await hashOf(sid, bp, token), exp: now + LINK_HOURS * 36e5, tries: 0, at: new Date(now) });
  return token;
}

/**
 * Check a link and the last 4 digits of the member's cellphone (their own or their next of kin's number).
 * Returns true and uses the link up, or false (and counts a try). Every failure looks the same to the caller.
 */
export async function useLoginLink(sid, bp, token, last4, member, now = Date.now()) {
  const ref = refOf(sid, bp);
  const s = await ref.get();
  if (!s.exists) return false;
  const l = s.data();
  if (!(l.exp > now) || (l.tries || 0) >= 5) { await ref.delete(); return false; }
  const tokenOk = /^[a-z0-9]{10,40}$/.test(String(token || '')) && codes.sameHash(l.hash, await hashOf(sid, bp, String(token)));
  const four = String(last4 || '').replace(/\D/g, '');
  const lastOk = /^\d{4}$/.test(four) && !!member && member.status !== 'left' &&
    [member.cell, ...(member.family || []).filter((p) => p.role === 'next-of-kin').map((p) => p.cell)].some((c) => codes.normCell(c) && codes.normCell(c).slice(-4) === four);
  if (!(tokenOk && lastOk)) {
    if ((l.tries || 0) + 1 >= 5) await ref.delete(); else await ref.set({ ...l, tries: (l.tries || 0) + 1 });
    return false;
  }
  await ref.delete(); // single use
  return true;
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Member sign-in and member session tokens.
import * as codes from './codes.js';
import { FieldValue } from './store.js';
import { onCall, HttpsError, env } from './core.js';
import { maybeApplyHolds } from './admin.js';

const db = { doc: (p) => env.db.doc(p), collection: (p) => env.db.collection(p), getAll: (...r) => env.db.getAll(...r), runTransaction: (f) => env.db.runTransaction(f) };
const SID_RE = /^[a-z0-9-]{3,40}$/;
const NO_MATCH = 'We could not match those details. Please check your BP number, cellphone number and secret code, or ask an admin for help.';

/**
 * Member sign-in: BP number + cellphone + secret code -> a token that can read only this member's data.
 * Wrong codes block only that member (5 an hour, 15 in 6 hours). Admins are alerted when many codes fail.
 */
export const memberSignIn = onCall(async (req) => {
  const sid = String(req.data?.sid || '');
  const bp = codes.normBp(req.data?.bp);
  const cell = codes.normCell(req.data?.cell);
  const code = String(req.data?.code || '').trim();
  if (!SID_RE.test(sid) || !bp || !cell || !/^\d{4,6}$/.test(code)) throw new HttpsError('invalid-argument', NO_MATCH);

  const now = Date.now();
  const memberRef = db.doc(`societies/${sid}/members/${bp}`);
  const codeRef = db.doc(`societies/${sid}/private/codes/members/${bp}`);
  const limitRef = db.doc(`societies/${sid}/private/limits/members/${bp}`);

  const [m, c, l] = await db.getAll(memberRef, codeRef, limitRef);
  const fails = codes.pruneFails((l.exists && l.data().fails) || [], now);
  if (codes.isBlocked(fails, now)) {
    throw new HttpsError('resource-exhausted', 'Too many wrong tries for this BP number. Please wait an hour, or ask an admin for help.');
  }

  // As in the old app, the member's own cellphone or their next of kin's cellphone works.
  const cellOk = m.exists && (codes.normCell(m.data().cell) === cell ||
    (m.data().family || []).some((p) => p.role === 'next-of-kin' && p.cell && codes.normCell(p.cell) === cell));
  const ok = m.exists && c.exists && m.data().status !== 'left' && cellOk &&
    codes.sameHash(c.data().hash, await codes.hashCode(await env.secret('code_pepper'), sid, bp, code));

  if (!ok) {
    fails.push(now);
    await limitRef.set({ fails }, { merge: true });
    await countSocietyFailure(sid, now);
    throw new HttpsError('permission-denied', NO_MATCH);
  }
  if (fails.length) await limitRef.set({ fails: [] }, { merge: true });

  await maybeApplyHolds(sid, now);
  const token = await signMemberToken({ role: 'member', sid, bp }, now);
  return { token };
});

/** Society-wide wrong-code counter: alerts admins at 30, 100 and 300 an hour; never closes the site. */
async function countSocietyFailure(sid, now) {
  const ref = db.doc(`societies/${sid}/private/limits`);
  const hourKey = Math.floor(now / codes.HOUR);
  await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() || {};
    const n = d.hourKey === hourKey ? (d.count || 0) + 1 : 1;
    tx.set(ref, { hourKey, count: n }, { merge: true });
    if (codes.LIMITS.alertAt.includes(n)) {
      tx.create(db.collection(`societies/${sid}/log`).doc(), {
        at: FieldValue.serverTimestamp(), admin: 'System', action: 'Possible code guessing',
        details: `${n} wrong secret codes in the last hour, across members. Only the members being guessed are blocked.`,
      });
    }
  });
}

/* ---------------- member session tokens ---------------- */

const SESSION_HOURS = 12;
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function hmacKey() {
  const raw = new TextEncoder().encode(await env.secret('member_session_key'));
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

/** A signed member session token: "m.<payload>.<signature>", valid for 12 hours. */
export async function signMemberToken(claims, now = Date.now()) {
  const body = b64u(new TextEncoder().encode(JSON.stringify({ ...claims, exp: now + SESSION_HOURS * 36e5 })));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(), new TextEncoder().encode(body));
  return `m.${body}.${b64u(sig)}`;
}

/** The member's claims if the token is genuine and current, otherwise null. */
export async function verifyMemberToken(token, now = Date.now()) {
  const m = /^m\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(String(token || ''));
  if (!m) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(), fromB64u(m[2]), new TextEncoder().encode(m[1]));
    if (!ok) return null;
    const c = JSON.parse(new TextDecoder().decode(fromB64u(m[1])));
    return c.role === 'member' && c.sid && c.bp && c.exp > now ? c : null;
  } catch { return null; }
}

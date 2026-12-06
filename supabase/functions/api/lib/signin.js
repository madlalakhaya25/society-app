// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Member sign-in and member session tokens.
import * as codes from './codes.js';
import { FieldValue } from './store.js';
import { onCall, HttpsError, env } from './core.js';
import { maybeApplyHolds } from './adminmembers.js';
import { useLoginLink } from './loginlink.js';

const db = { doc: (p) => env.db.doc(p), collection: (p) => env.db.collection(p), getAll: (...r) => env.db.getAll(...r), runTransaction: (f) => env.db.runTransaction(f) };
const SID_RE = /^[a-z0-9-]{3,40}$/;
const NO_MATCH = 'We could not match those details. Please check your BP number, cellphone number and secret code, or ask an admin for help.';

/**
 * Member sign-in: BP number + cellphone + secret code -> a token that can read only this member's data.
 * Wrong codes block only that member (5 an hour, 15 in 6 hours). Admins are alerted when many codes fail.
 */
/** An error that also carries the reason it was refused, so the server can count reasons. The message is not changed. */
function refused(code, message, reason) { const e = new HttpsError(code, message); e.reason = reason; return e; }

/**
 * "I forgot my secret code": the member gives a BP number and a cellphone number. The reply is always the same, whatever the details,
 * so nobody can find out who is a member. Only when the details match is a request put in the admins' To do; the admin then sends
 * a new code to the WhatsApp number on file, so the code never goes to whoever typed the request. One request per BP number per hour,
 * and at most 100 waiting at once.
 */
export const requestNewCode = onCall(async (req) => {
  const same = { ok: true };
  const sid = String(req.data?.sid || '');
  const bp = codes.normBp(req.data?.bp);
  const cell = codes.normCell(req.data?.cell);
  if (!SID_RE.test(sid) || !bp || !cell) return same;
  const now = Date.now();
  const limitRef = db.doc(`societies/${sid}/private/limits/codereq/${bp}`);
  const [m, l] = await db.getAll(db.doc(`societies/${sid}/members/${bp}`), limitRef);
  if (!m.exists || m.data().status === 'left') return same;
  if (l.exists && now - (l.data().at || 0) < 36e5) return same;
  const cellOk = codes.normCell(m.data().cell) === cell || (m.data().family || []).some((p) => p.role === 'next-of-kin' && p.cell && codes.normCell(p.cell) === cell);
  if (!cellOk) return same; // a changed number is handled by an admin (the page tells the member how to reach one)
  const waiting = await db.collection(`societies/${sid}/codeRequests`).where('status', '==', 'waiting').get();
  if (waiting.size >= 100 && !waiting.docs.some((d) => d.id === bp)) return same;
  await limitRef.set({ at: now });
  await db.doc(`societies/${sid}/codeRequests/${bp}`).set({ bp, member: `${m.data().name || ''} ${m.data().surname || ''}`.trim(), status: 'waiting', at: new Date(now) });
  return same;
});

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
    throw refused('resource-exhausted', 'Too many wrong tries for this BP number. Please wait an hour, or ask an admin for help.', 'failBlocked');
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
    // Only a count of why (never shown to the member: the message stays the same for every reason).
    throw refused('permission-denied', NO_MATCH, !m.exists || m.data().status === 'left' ? 'failNoMember' : !cellOk ? 'failCell' : 'failCode');
  }
  if (fails.length) await limitRef.set({ fails: [] }, { merge: true });

  await maybeApplyHolds(sid, now);
  const trusted = req.data?.trusted === true;
  const token = await signMemberToken({ role: 'member', sid, bp, ...(trusted ? { trusted: true, cv: Number(m.data().cv) || 0 } : {}) }, now, trusted);
  return { token };
});

/**
 * A signed-in member chooses a new secret code. Needs the current one (so a phone left open cannot lock the member out), counts wrong
 * tries like sign-in does, and refuses codes that are too easy to guess. Other phones that stayed signed in are signed out (cv), and
 * this phone gets a fresh session of the same kind, so it stays signed in.
 */
export const memberChangeCode = onCall(async (req) => {
  const t = req.auth && req.auth.token;
  if (!t || t.role !== 'member' || !t.sid || !t.bp) throw new HttpsError('unauthenticated', 'Please sign in again.');
  const { sid, bp } = t;
  const oldCode = String(req.data?.oldCode || '').trim(), next = String(req.data?.newCode || '').trim();
  const now = Date.now();
  const memberRef = db.doc(`societies/${sid}/members/${bp}`);
  const codeRef = db.doc(`societies/${sid}/private/codes/members/${bp}`);
  const limitRef = db.doc(`societies/${sid}/private/limits/members/${bp}`);
  const [m, c, l] = await db.getAll(memberRef, codeRef, limitRef);
  if (!m.exists || m.data().status === 'left') throw new HttpsError('permission-denied', 'This membership has ended. Please speak to an admin.');
  const fails = codes.pruneFails((l.exists && l.data().fails) || [], now);
  if (codes.isBlocked(fails, now)) throw refused('resource-exhausted', 'Too many wrong tries. Please wait an hour, or ask an admin for help.', 'failBlocked');
  const pepper = await env.secret('code_pepper');
  if (!/^\d{4,6}$/.test(oldCode) || !c.exists || !codes.sameHash(c.data().hash, await codes.hashCode(pepper, sid, bp, oldCode))) {
    fails.push(now);
    await limitRef.set({ fails }, { merge: true });
    await countSocietyFailure(sid, now);
    throw refused('permission-denied', 'Your current secret code is not right. Please try again, or ask an admin for a new one.', 'failCode');
  }
  const weak = codes.weakCode(next, m.data().cell);
  if (weak) throw new HttpsError('invalid-argument', weak);
  if (next === oldCode) throw new HttpsError('invalid-argument', 'Your new code is the same as the old one. Please choose a different one.');
  const cv = (Number(m.data().cv) || 0) + 1;
  await codeRef.set({ hash: await codes.hashCode(pepper, sid, bp, next), setAt: new Date(now), setBy: 'member' });
  await limitRef.set({ fails: [] }, { merge: true });
  await memberRef.set({ cv }, { merge: true });
  await db.collection(`societies/${sid}/log`).add({ at: new Date(now), admin: 'Member', action: 'Member changed their secret code', details: bp });
  const trusted = t.trusted === true;
  return { token: await signMemberToken({ role: 'member', sid, bp, ...(trusted ? { trusted: true, cv } : {}) }, now, trusted), trusted };
});

/**
 * Sign in with the one-time link from the invite message plus the last 4 digits of the member's cellphone number.
 * Every failure gives the same message, whatever was wrong.
 */
export const memberLinkSignIn = onCall(async (req) => {
  const sid = String(req.data?.sid || '');
  const bp = codes.normBp(req.data?.bp);
  const NO = 'This link has expired or did not work. You can sign in with your secret code instead, or ask for a new code on the sign-in page.';
  if (!SID_RE.test(sid) || !bp) throw new HttpsError('permission-denied', NO);
  const now = Date.now();
  const m = (await db.doc(`societies/${sid}/members/${bp}`).get()).data();
  const ok = await useLoginLink(sid, bp, req.data?.k, req.data?.last4, m, now);
  if (!ok) throw refused('permission-denied', NO, 'failLink');
  await maybeApplyHolds(sid, now);
  const trusted = req.data?.trusted === true;
  return { token: await signMemberToken({ role: 'member', sid, bp, ...(trusted ? { trusted: true, cv: Number(m.cv) || 0 } : {}) }, now, trusted) };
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

/* ---------------- session tokens (members and PIN-signed-in admins) ---------------- */

const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function hmacKey() {
  const raw = new TextEncoder().encode(await env.secret('member_session_key'));
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

/** "<kind>.<payload>.<signature>"; the kind is part of what is signed, so one kind can never pass as another. */
async function signToken(kind, claims, hours, now) {
  const body = b64u(new TextEncoder().encode(JSON.stringify({ ...claims, exp: now + hours * 36e5 })));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(), new TextEncoder().encode(`${kind}.${body}`));
  return `${kind}.${body}.${b64u(sig)}`;
}
async function verifyToken(kind, token, now) {
  const m = new RegExp(`^${kind}\\.([A-Za-z0-9_-]+)\\.([A-Za-z0-9_-]+)$`).exec(String(token || ''));
  if (!m) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(), fromB64u(m[2]), new TextEncoder().encode(`${kind}.${m[1]}`));
    if (!ok) return null;
    const c = JSON.parse(new TextDecoder().decode(fromB64u(m[1])));
    return c.exp > now ? c : null;
  } catch { return null; }
}

/** Member session: 12 hours, kept by the browser only until the tab closes. */
/** Member session: 12 hours, or 6 months (4320 hours) on the member's own phone ("trusted"; ended at once by a new secret code). */
export const memberTokenHours = (trusted) => (trusted ? 4320 : 12);
export const signMemberToken = (claims, now = Date.now(), trusted = false) => signToken('m', claims, memberTokenHours(trusted), now);
export async function verifyMemberToken(token, now = Date.now()) {
  const c = await verifyToken('m', token, now);
  return c && c.role === 'member' && c.sid && c.bp ? c : null;
}

/**
 * A super admin's "view as member" session (adminsuper.js): a member token that also names the admin (viewAs), for 30 minutes.
 * The api answers it with reads only (app.js), and stops it at once when that admin is no longer a super admin.
 */
export const VIEW_MINUTES = 30;
export const signViewToken = (claims, now = Date.now()) => signToken('m', claims, VIEW_MINUTES / 60, now);

/** Admin session after name + PIN: 6 hours (as in the old app), or 7 days (168 hours) on the admin's own phone ("trusted").
 *  The admin list is still checked on every request, and the PIN version (pv) must match, so a new PIN signs out every phone. */
export const adminTokenHours = (trusted) => (trusted ? 168 : 6);
export const signAdminToken = (claims, now = Date.now(), trusted = false) => signToken('a', claims, adminTokenHours(trusted), now);
export async function verifyAdminToken(token, now = Date.now()) {
  const c = await verifyToken('a', token, now);
  return c && c.role === 'admin' && c.sid && c.email ? { email: c.email, email_verified: true, via: 'pin', sid: c.sid, pv: Number(c.pv) || 0 } : null;
}

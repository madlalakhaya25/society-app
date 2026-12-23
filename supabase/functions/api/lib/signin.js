// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Member sign-in and member session tokens.
import * as codes from './codes.js';
import { FieldValue } from './store.js';
import { onCall, HttpsError, env } from './core.js';
import { maybeApplyHolds } from './adminmembers.js';
import { useLoginLink } from './loginlink.js';
import { ipRef, takeTry, giveBack, societyBusy } from './throttle.js';

const db = { doc: (p) => env.db.doc(p), collection: (p) => env.db.collection(p), getAll: (...r) => env.db.getAll(...r), runTransaction: (f) => env.db.runTransaction(f) };
const SID_RE = /^[a-z0-9-]{3,40}$/;
const NO_MATCH = 'We could not match those details. Please check your BP number, cellphone number and secret code, or ask an admin for help.';

/**
 * Member sign-in: BP number + cellphone + secret code -> a token that can read only this member's data.
 * Wrong codes block only that member (5 an hour, 15 in 6 hours), and one internet address (20 an hour, 2.29.0). Admins are alerted
 * when many codes fail; past 600 in an hour, codes wait until the hour is over (2.29.0).
 */
/** An error that also carries the reason it was refused, so the server can count reasons. The message is not changed. */
function refused(code, message, reason) { const e = new HttpsError(code, message); e.reason = reason; return e; }

/**
 * "I forgot my secret code": the member gives a BP number and a cellphone number. The reply is always the same, whatever the details,
 * so nobody can find out who is a member. Only when the details match is a request put in the admins' To do; the admin then sends
 * a sign-in link to the WhatsApp number on file (2.29.0: the member chooses the new code), so it never goes to whoever typed the
 * request. One request per BP number per hour, and at most 100 waiting at once.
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

/** 2.29.0: what a member is told when one internet address, or the whole society, has had too many wrong tries. */
const IP_MSG = 'Too many wrong tries from this phone or network. Please wait an hour, or ask an admin for help.';
const BUSY_MSG = 'Too many wrong tries right now. Please wait an hour, or ask an admin for a sign-in link.';

export const memberSignIn = onCall(async (req) => {
  const sid = String(req.data?.sid || '');
  const bp = codes.normBp(req.data?.bp);
  const cell = codes.normCell(req.data?.cell);
  const code = String(req.data?.code || '').trim();
  // Codes given before 2.29.0 have 4 digits and keep working; new ones have 6.
  if (!SID_RE.test(sid) || !bp || !cell || !/^\d{4,6}$/.test(code)) throw new HttpsError('invalid-argument', NO_MATCH);

  const now = Date.now();
  const memberRef = db.doc(`societies/${sid}/members/${bp}`);
  const codeRef = db.doc(`societies/${sid}/private/codes/members/${bp}`);
  const limitRef = db.doc(`societies/${sid}/private/limits/members/${bp}`);

  // 2.29.0: every try is counted before the code is checked (throttle.js), for this BP number and for this internet address, and
  // the whole society stops taking codes for the rest of the hour after very many wrong ones (a sign-in link still works).
  if (await societyBusy(sid, now)) throw refused('resource-exhausted', BUSY_MSG, 'societyBusy');
  const ip = await ipRef(sid, req.ip);
  if (!(await takeTry(ip, now, codes.ipBlocked))) throw refused('resource-exhausted', IP_MSG, 'ipBlocked');
  if (!(await takeTry(limitRef, now, codes.isBlocked))) {
    await giveBack(ip, now);
    throw refused('resource-exhausted', 'Too many wrong tries for this BP number. Please wait an hour, or ask an admin for help.', 'failBlocked');
  }

  const [m, c] = await db.getAll(memberRef, codeRef);
  // As in the old app, the member's own cellphone or their next of kin's cellphone works.
  const cellOk = m.exists && (codes.normCell(m.data().cell) === cell ||
    (m.data().family || []).some((p) => p.role === 'next-of-kin' && p.cell && codes.normCell(p.cell) === cell));
  const ok = m.exists && c.exists && m.data().status !== 'left' && cellOk &&
    codes.sameHash(c.data().hash, await codes.hashCode(await env.secret('code_pepper'), sid, bp, code));

  if (!ok) {
    await countSocietyFailure(sid, now);
    // Only a count of why (never shown to the member: the message stays the same for every reason).
    throw refused('permission-denied', NO_MATCH, !m.exists || m.data().status === 'left' ? 'failNoMember' : !cellOk ? 'failCell' : 'failCode');
  }
  await giveBack(limitRef, now, true);
  await giveBack(ip, now);

  await maybeApplyHolds(sid, now);
  const trusted = req.data?.trusted === true;
  // 2.29.0: every session carries the code's version (cv), so a new code or leaving ends it, not only "own phone" ones.
  const token = await signMemberToken({ role: 'member', sid, bp, cv: Number(m.data().cv) || 0, ...(trusted ? { trusted: true } : {}) }, now, trusted);
  return { token };
});

/**
 * A signed-in member chooses a new secret code. Needs the current one (so a phone left open cannot lock the member out), counts wrong
 * tries like sign-in does, and refuses codes that are too easy to guess (2.29.0: a new code has 6 digits). Every other session is
 * signed out (cv), and this phone gets a fresh session of the same kind, so it stays signed in.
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
  const [m, c] = await db.getAll(memberRef, codeRef);
  if (!m.exists || m.data().status === 'left') throw new HttpsError('permission-denied', 'This membership has ended. Please speak to an admin.');
  const weak = codes.weakCode(next, m.data().cell);
  if (weak) throw new HttpsError('invalid-argument', weak);
  if (!(await takeTry(limitRef, now, codes.isBlocked))) throw refused('resource-exhausted', 'Too many wrong tries. Please wait an hour, or ask an admin for help.', 'failBlocked');
  const pepper = await env.secret('code_pepper');
  if (!/^\d{4,6}$/.test(oldCode) || !c.exists || !codes.sameHash(c.data().hash, await codes.hashCode(pepper, sid, bp, oldCode))) {
    await countSocietyFailure(sid, now);
    throw refused('permission-denied', 'Your current secret code is not right. Please try again, or ask an admin for a new one.', 'failCode');
  }
  if (next === oldCode) { await giveBack(limitRef, now); throw new HttpsError('invalid-argument', 'Your new code is the same as the old one. Please choose a different one.'); }
  const cv = await saveChosenCode(sid, bp, next, 'member', now);
  await giveBack(limitRef, now, true);
  await db.collection(`societies/${sid}/log`).add({ at: new Date(now), admin: 'Member', action: 'Member changed their secret code', details: bp });
  const trusted = t.trusted === true;
  return { token: await signMemberToken({ role: 'member', sid, bp, cv, ...(trusted ? { trusted: true } : {}) }, now, trusted), trusted };
});

/**
 * Save a secret code the member chose (2.29.0: never one an admin made up), clear the wrong tries, and end every other session (cv).
 * Returns the new code version.
 */
async function saveChosenCode(sid, bp, code, setBy, now) {
  const memberRef = db.doc(`societies/${sid}/members/${bp}`);
  const hash = await codes.hashCode(await env.secret('code_pepper'), sid, bp, code);
  return db.runTransaction(async (tx) => {
    const m = (await tx.get(memberRef)).data() || {};
    const cv = (Number(m.cv) || 0) + 1;
    tx.set(db.doc(`societies/${sid}/private/codes/members/${bp}`), { hash, setAt: new Date(now), setBy, digits: code.length });
    tx.set(memberRef, { cv }, { merge: true });
    return cv;
  });
}

/**
 * Sign in with the one-time link an admin sent on WhatsApp, plus the last 4 digits of the member's cellphone number. A link made
 * since 2.29.0 also needs the secret code the member chooses now (newCode, 6 digits): it is saved, every other session ends, and the
 * member is signed in. Every failure of the link itself gives the same message, whatever was wrong.
 */
export const memberLinkSignIn = onCall(async (req) => {
  const sid = String(req.data?.sid || '');
  const bp = codes.normBp(req.data?.bp);
  const NO = 'This link has expired or did not work. You can sign in with your secret code instead, or ask for a new code on the sign-in page.';
  if (!SID_RE.test(sid) || !bp) throw new HttpsError('permission-denied', NO);
  const now = Date.now();
  const m = (await db.doc(`societies/${sid}/members/${bp}`).get()).data();
  const newCode = String(req.data?.newCode || '').trim();
  // The chosen code is checked first, so a code that is too easy never uses up the link. 2.55.6: here without the member's cellphone
  // number, for any BP number: only someone with the right link and digits is told that it ends like the number (useLoginLink), so
  // the answer never gives away the number or whether a BP number exists.
  const easy = newCode && codes.weakCode(newCode, '');
  if (easy) throw new HttpsError('invalid-argument', easy);
  const ip = await ipRef(sid, req.ip);
  if (!(await takeTry(ip, now, codes.ipBlocked))) throw refused('resource-exhausted', IP_MSG, 'ipBlocked');
  const used = await useLoginLink(sid, bp, req.data?.k, req.data?.last4, m, now, { hasCode: !!newCode, weak: newCode ? codes.weakCode(newCode, (m || {}).cell) : '' });
  if (!used) throw refused('permission-denied', NO, 'failLink');
  await giveBack(ip, now);
  if (used.weak) throw new HttpsError('invalid-argument', used.weak);
  if (used.needCode) throw new HttpsError('failed-precondition', 'Please choose your own secret code: 6 digits that only you know.');
  let cv = Number(m.cv) || 0;
  if (newCode) {
    cv = await saveChosenCode(sid, bp, newCode, 'member (sign-in link)', now);
    await db.doc(`societies/${sid}/private/limits/members/${bp}`).set({ fails: [] }, { merge: true });
    await db.collection(`societies/${sid}/log`).add({ at: new Date(now), admin: 'Member', action: 'Member chose a secret code with a sign-in link', details: bp });
  }
  await maybeApplyHolds(sid, now);
  const trusted = req.data?.trusted === true;
  return { token: await signMemberToken({ role: 'member', sid, bp, cv, ...(trusted ? { trusted: true } : {}) }, now, trusted), codeSet: !!newCode };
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

/**
 * Member session: 12 hours (kept by the browser only until the tab closes), or 6 months (4320 hours) on the member's own phone
 * ("trusted"). 2.29.0: both carry the code's version (cv), and app.js ends either at once when the member gets a new code or leaves.
 */
export const memberTokenHours = (trusted) => (trusted ? 4320 : 12);
export const signMemberToken = (claims, now = Date.now(), trusted = false) => signToken('m', claims, memberTokenHours(trusted), now);
export async function verifyMemberToken(token, now = Date.now()) {
  const c = await verifyToken('m', token, now);
  return c && c.role === 'member' && c.sid && c.bp ? c : null;
}

/**
 * A super admin's "view as member" session (adminsuper.js): a member token that also names the admin (viewAs), for 30 minutes.
 * The api answers it with reads only (app.js), and stops it at once when that admin is no longer a super admin, or (2.29.0) when the
 * member gets a new code or leaves (cv).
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

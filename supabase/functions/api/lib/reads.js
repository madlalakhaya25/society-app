// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// What a browser may read. Same rules as before: members see only their own records,
// limited admins never see money, private data (code hashes, counters) is never readable.
import { ApiError, db } from './core.js';
import { robotFor } from './robot.js';

const SID_RE = /^[a-z0-9-]{3,40}$/;
const ROLES = ['full', 'limited'];

/** Admin role for this society, read fresh on every request (removal takes effect at once). */
async function adminRole(token, sid, cache) {
  if (!token || !token.email) return null;
  if (token.via === 'pin' && token.sid !== sid) return null; // a PIN sign-in counts only for its own society
  // Claude (the robot) reads what a full admin reads, while the society has a super admin it works for (robot.js).
  if (token.robot) { if (!(sid in cache)) cache[sid] = (await robotFor(sid)) ? 'full' : null; return cache[sid]; }
  if (!(sid in cache)) {
    const a = await db().doc(`societies/${sid}/admins/${String(token.email).toLowerCase()}`).get();
    cache[sid] = a.exists && ROLES.includes(a.data().role) && (token.via !== 'pin' || (Number(token.pv) || 0) === (Number(a.data().pv) || 0)) ? a.data().role : null;
  }
  return cache[sid];
}

/**
 * May this caller read the document at path (with its data)? Mirrors the old firestore.rules.
 * path: societies/{sid}[/{collection}/{id}]
 */
export async function canRead(token, path, data, cache = {}) {
  const p = String(path).split('/');
  if (p[0] !== 'societies' || !SID_RE.test(p[1] || '')) return false;
  const sid = p[1];
  const member = token && token.role === 'member' && token.sid === sid ? token : null;
  const role = member ? null : await adminRole(token, sid, cache);
  const admin = ROLES.includes(role), full = role === 'full';
  if (p.length === 2) return admin || !!member;
  if (p.length !== 4) return false; // nothing deeper (private/codes/... etc.) is ever readable
  const coll = p[2], id = p[3];
  switch (coll) {
    case 'members': return admin || (!!member && member.bp === id);
    case 'payments': return full || (!!member && !!data && data.bp === member.bp);
    case 'calls': return admin || !!member;
    // Members see their own support requests only through memberRequests (member.js), which returns the safe fields alone (2.11.0).
    case 'requests': return admin;
    case 'approvals': case 'admins': case 'log': return admin;
    case 'stats': return admin && id !== 'roster'; // the member list stays on the server (adminRoster)
    case 'errors': case 'codeRequests': case 'creditChanges': case 'robotCalls': return full;
    default: return false;
  }
}

/** What a member's app needs from a contribution call: nothing about who paid, who was reminded or how much was collected. */
const MEMBER_CALL_FIELDS = ['id', 'person', 'amount', 'open', 'openedAt', 'due', 'firstDue'];
/**
 * Fields never sent to a browser: PINs to anyone; to members, everything about a call except what they must pay, the society's
 * admin emails, and what Claude (the robot) read from their proof (robotRead, 2.8.0: a help for the admins only) or said about it
 * (robotUndo, 2.22.0). Members never read requests here.
 */
function hide(path, data, token) {
  if (!data) return data;
  const p = path.split('/'), isMember = !!(token && token.role === 'member');
  if (p[2] === 'admins') {
    const { pinHash, legacyPinHash, ...rest } = data;
    return { ...rest, hasPin: !!(pinHash || legacyPinHash) };
  }
  if (isMember && p[2] === 'calls') return Object.fromEntries(MEMBER_CALL_FIELDS.filter((k) => k in data).map((k) => [k, data[k]]));
  // waitSet (2.21.0): which admin set the start of the waiting period. Members see the date (waitFrom), not who set it. rulesSet
  // (2.27.0): the same for the rules version (rulesVersion is still sent: the member page needs it).
  if (isMember && p.length === 2) { const { owners, migrators, waitSet, rulesSet, ...rest } = data; return rest; }
  // robotUndo (2.22.0): Claude's undo suggestion, admins only. payerCheck (2.26.0): what the payer register says, admins only.
  if (isMember && p[2] === 'payments') { const { robotRead, robotUndo, payerCheck, ...rest } = data; return rest; }
  // 2.21.0: a baby moved from another member's list keeps where it came from (movedFrom) for the admins; members see the dates, never
  // the other member's BP number or entry. 2.21.1: nor who verified the day a person was asked for, or the proof.
  if (isMember && p[2] === 'members' && p.length === 4) {
    // 2.21.1: who verified the day asked, the proof and the old values are for the admins; members get only that it was verified,
    // so their "Supported from" date is the date the server uses.
    const plain = (x) => {
      if (!x || typeof x !== 'object') return x;
      const { askedProof, askedWas, askedVerified, ...y } = x;
      if (askedVerified) y.askedVerified = true;
      if (!y.movedFrom) return y;
      const { bp, id, ...was } = y.movedFrom;
      return { ...y, movedFrom: plain(was) };
    };
    // 2.26.0: extra time on a contribution: the member sees until when, not the reason or which admins gave it.
    const extra = data.extra && typeof data.extra === 'object' ? { extra: Object.fromEntries(Object.entries(data.extra).map(([id, x]) => [id, { until: x && x.until, days: x && x.days }])) } : {};
    return { ...data, ...extra, ...(Array.isArray(data.family) ? { family: data.family.map(plain) } : {}), ...(Array.isArray(data.removed) ? { removed: data.removed.map(plain) } : {}) };
  }
  return data;
}

/**
 * Read one document: { path } -> { exists, data }.
 * Read a collection: { parent, where: [[field, op, value]], orderBy: [field, dir], limit } -> { docs: [{ id, data }] }.
 * Every returned document passes canRead; a query that would return documents the caller may not
 * see is refused (as the old rules did), so nothing leaks through filters.
 */
export async function read(token, q) {
  const cache = {};
  if (q && q.path) {
    const s = await db().doc(String(q.path)).get().catch(() => null);
    if (!s) throw new ApiError('invalid-argument', 'Bad path.');
    if (!(await canRead(token, s.ref.path, s.exists ? s.data() : null, cache))) throw new ApiError('permission-denied', 'Missing or insufficient permissions.');
    return { exists: s.exists, data: s.exists ? hide(s.ref.path, s.data(), token) : null };
  }
  const parent = String((q && q.parent) || '');
  if (parent.split('/').length !== 3) throw new ApiError('invalid-argument', 'Bad collection.');
  let query = db().collection(parent);
  for (const [f, op, v] of (q.where || [])) query = query.where(String(f), String(op), v);
  if (q.orderBy) query = query.orderBy(String(q.orderBy[0]), q.orderBy[1] === 'desc' ? 'desc' : 'asc');
  query = query.limit(Math.min(Number(q.limit) || 1000, 1000));
  // Members may list payments only when asking for their own (as the old rules required); requests not at all (memberRequests).
  const coll = parent.split('/')[2];
  if (token && token.role === 'member' && ['payments', 'requests'].includes(coll) &&
    !(q.where || []).some(([f, op, v]) => f === 'bp' && op === '==' && v === token.bp)) {
    throw new ApiError('permission-denied', 'Missing or insufficient permissions.');
  }
  // A collection the caller cannot read at all is refused before anything is fetched.
  if (!(await canRead(token, `${parent}/_`, token && token.role === 'member' ? { bp: token.bp } : null, cache))) {
    throw new ApiError('permission-denied', 'Missing or insufficient permissions.');
  }
  const snap = await query.get();
  const docs = [];
  for (const d of snap.docs) {
    const data = d.data();
    if (!(await canRead(token, d.ref.path, data, cache))) throw new ApiError('permission-denied', 'Missing or insufficient permissions.');
    docs.push({ id: d.id, data: hide(d.ref.path, data, token) });
  }
  return { docs };
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// What a browser may read. Same rules as before: members see only their own records,
// limited admins never see money, private data (code hashes, counters) is never readable.
import { ApiError, db } from './core.js';
import { robotFor } from './robot.js';
import { maskAccounts } from './checks.js';
import { isPayReason } from './payreasons.js';
import { memberEarly } from './earlyrules.js';
import { MOVED_LINE } from './banked.js'; // 2.118.0
import { setTotal, payRound } from './ledger.js';
import { wantsSlip, bankCash } from './slipmatch.js'; // 2.102.0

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
    // The member list stays on the server (adminRoster); 2.31.0: the nightly money check is for full admins.
    case 'stats': return admin && id !== 'roster' && (!['moneyCheck', 'bankSides', 'closedMonths'].includes(id) || full);
    // 2.31.0: fixes waiting for a second full admin (fixes.js).
    case 'errors': case 'codeRequests': case 'creditChanges': case 'robotCalls': case 'cellChanges': case 'fixes': return full;
    // 2.84.2: Claude's flags (claudeFlags) are never read from a browser, by anyone: adminClaudeFlags serves them to full admins.
    // 2.87.0: nor the asks for Claude (claudeAsks) or who opened a row of the approvals inbox (approvalOpens): adminapprovals.js serves them.
    // 2.87.2: nor To do's kept approvals count (approvalCounts).
    default: return false;
  }
}

/**
 * 2.29.0: no admin's email address ever reaches a member's page. Taken out at any depth: every field whose name has "email" in it
 * (askedByEmail, decidedByEmail, payoutApprovers' email, ...), and any text that is an email address (owners, recordedBy, ...).
 * Dates and other values are left as they are.
 */
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export function noEmails(x) {
  if (typeof x === 'string') return EMAIL_RE.test(x.trim()) ? undefined : x;
  if (Array.isArray(x)) return x.map(noEmails).filter((v) => v !== undefined);
  if (!x || typeof x !== 'object' || typeof x.toMillis === 'function' || x instanceof Date) return x;
  const o = {};
  for (const [k, v] of Object.entries(x)) {
    if (/email/i.test(k)) continue;
    const w = noEmails(v);
    if (w !== undefined) o[k] = w;
  }
  return o;
}
/**
 * 2.29.0: a limited admin reads support requests without the bank account a family is paid into, or the cellphone numbers of the
 * person who reported the death (full admins pay the family and phone them). Fields named account… and …Cell are taken out, at any
 * depth (the payout, each part paid, the bank letter as read).
 */
export function noAccounts(x) {
  if (Array.isArray(x)) return x.map(noAccounts);
  if (!x || typeof x !== 'object' || typeof x.toMillis === 'function' || x instanceof Date) return x;
  const o = {};
  for (const [k, v] of Object.entries(x)) {
    if (/^(account|payAccount)/i.test(k) || /Cell$/.test(k)) continue;
    // The bank confirmation letter: only that there is one (its file opens for full admins only, adminFileLink), not what it says.
    if (k === 'bankLetter' && v && typeof v === 'object') { const { facts, robotRead, ...rest } = v; o[k] = noAccounts(rest); continue; }
    o[k] = noAccounts(v);
  }
  return o;
}

/** What a member's app needs from a contribution call: nothing about who paid, who was reminded or how much was collected. */
const MEMBER_CALL_FIELDS = ['id', 'person', 'amount', 'open', 'openedAt', 'due', 'firstDue'];
/**
 * Fields never sent to a browser: PINs to anyone; to members, everything about a call except what they must pay, the society's
 * admin emails, and what Claude (the robot) read from their proof (robotRead, 2.8.0: a help for the admins only) or said about it
 * (robotUndo, 2.22.0). Members never read requests here.
 */
function hide(path, data, token, role) {
  if (!data) return data;
  const p = path.split('/'), isMember = !!(token && token.role === 'member');
  if (isMember) return noEmails(hideForMember(p, data, token));
  if (role === 'limited') return hideForLimited(p, data);
  return hideAdmins(p, data);
}
/**
 * A limited admin: support requests without bank accounts and the reporter's number (noAccounts); 2.55.6: a member's record without
 * the bank account their refund goes to, and the activity log with long numbers cut to their last 4 digits (lines written before
 * 2.55.6 have account numbers in full, and the log cannot be edited).
 */
function hideForLimited(p, data) {
  if (p[2] === 'requests') return noAccounts(data);
  if (p[2] === 'members' && data.refund) { const { account, ...refund } = data.refund; return { ...data, refund }; }
  if (p[2] === 'log' && data.details) return { ...data, details: maskAccounts(data.details) };
  return hideAdmins(p, data);
}
/** Admins: never a PIN hash (or the one-time PIN link, 2.29.0). */
function hideAdmins(p, data) {
  if (p[2] === 'admins') {
    const { pinHash, legacyPinHash, pinLink, hadBp, ...rest } = data; // 2.89.1: hadBp (guard.js bpFields)
    return { ...rest, hasPin: !!(pinHash || legacyPinHash) };
  }
  if (p[2] === 'fixes' && data.askedHadBp) { const { askedHadBp, ...rest } = data; return rest; }
  return data;
}
/**
 * 2.55.6: the fields of a payment the member's page uses, and nothing else. Left out: every note for the admins (checks, why it was
 * undone or re-opened, fixes, earlier rounds, what Claude read or suggests, what the payer register says), who decided it, and the
 * other payments it may be a double of, which can name another member's BP number (doubles, and the pairs in held: the page only
 * needs to know that it is held). recordedBy holds the admin's email: only that an admin recorded it.
 */
const MEMBER_PAY_FIELDS = ['no', 'bp', 'items', 'amount', 'due', 'plan', 'applied', 'paidOn', 'method', 'status', 'receivedAt', 'decidedAt', 'undoneAt', 'boost', 'helps', 'pot', 'paidByCredit']; // 2.62.0: helps (a payment can help several families)
function memberPayment(data) {
  const out = Object.fromEntries(MEMBER_PAY_FIELDS.filter((k) => k in data).map((k) => [k, data[k]]));
  if (data.held) out.held = true;
  if (data.recordedBy) out.recordedBy = true;
  // 2.102.0 (slipmatch.js): recorded from the bank and no slip of theirs yet, so Pay can ask "Is this the same payment?"; cash: a cash
  // deposit (the R5 fee). slipOf: the number their slip had before an admin linked it here. Never the bank's words, or who linked it.
  if (wantsSlip(data)) { out.noSlip = true; if (bankCash(data)) out.cash = true; }
  if (data.slipLink && /^P-\d{4,6}$/.test(String(data.slipLink.from || ''))) out.slipOf = data.slipLink.from;
  // 2.84.0: its amount was set to the real amount (adminproposals.js): only that, never by whom, Claude, or what it was.
  if (Math.abs(setTotal(data, payRound(data))) >= 0.005) out.corrected = true;
  // 2.83.0: a top-up (topup.js): which payment it adds to, its real amount and day. Never who asked, why or the bank line.
  if (data.topUpOf && data.topUp) out.topUp = { of: data.topUpOf, total: Number(data.topUp.total) || 0, day: String(data.topUp.day || '') };
  // The reason an admin chose from the list (payreasons.js), only while the payment is not accepted or undone.
  if (['rejected', 'undone'].includes(data.status) && isPayReason(data.memberWhy)) out.memberWhy = data.memberWhy;
  return out;
}
/**
 * 2.55.6: a line of the member's money paid ahead in fixed words, also for old lines: never what an admin typed, or which admin. The
 * member page translates them (creditTxt in app.js).
 */
export function memberCreditLine(c) {
  const r = String((c && c.reason) || ''), id = (re) => (r.match(re) || [])[1] || '', pay = id(/(P-\d{4,6})/);
  const moved = MOVED_LINE.exec(r);
  const reason = /^Used for L-\d+$/.test(r) ? r
    : /^Undone: P-\d+/.test(r) ? `Undone: ${pay}`
      : moved ? `Help moved${moved[3] === 'to' ? '' : ' here'}: ${moved[3] === 'to' ? `${moved[1]} to ${moved[4]}` : `${moved[4]} to ${moved[1]}`}` // 2.118.0 (movehelp.js)
      : /^L-\d+ was stopped\b/.test(r) ? `Stopped: ${id(/^(L-\d+)/)}` // 2.76.0 (callstoprules.js)
      : /^L-\d+ owed again:/.test(r) ? `Owed again: ${id(/^(L-\d+)/)}`
        : /^Help to finish L-\d+/.test(r) ? `Help to finish: ${id(/(L-\d+)/)}`
          : /^Given back: help to finish L-\d+/.test(r) ? `Help to finish given back: ${id(/(L-\d+)/)}`
            : /^Kept for Help to finish \(P-\d+\)$/.test(r) ? `Kept for Help to finish: ${pay}` // 2.55.8 (earlyrules.js)
              : /^Early help used \(P-\d+\)$/.test(r) ? `Early help used: ${pay}`
                : /^Early help (?:back to money paid ahead|mark removed) \(P-\d+\)$/.test(r) ? `Early help back: ${pay}`
            : /^Corrected: P-\d+/.test(r) ? `Corrected: ${pay}` // 2.84.0 (adminproposals.js): set to its real amount, or put back
            : /^Given back after leaving/.test(r) ? 'Given back after leaving'
              : /^Paid /.test(r) && c.amount > 0 && pay ? `Paid ahead: ${pay}`
                : c && c.amount < 0 ? 'Taken off by an admin' : 'Added by an admin';
  // 2.104.0: a gift given from money paid ahead (boost.js giveInTx: a gift that came with a payment, or from early help, has that payment in
  // ref). Then the page shows it in Your payments; the other two are on their payment's row already. Only that, never the payment or an admin.
  const ahead = /^Help to finish: L-\d+$/.test(reason) && c.amount < 0 && !c.ref;
  // 2.118.0: pay: which of the member's own payments that help came with, so the page says it on that payment's row ('' from money paid ahead).
  return { amount: c && c.amount, at: c && c.at, reason, ...(ahead ? { fromAhead: true } : {}), ...(moved && /^P-\d+$/.test(String(c.ref || '')) ? { pay: c.ref } : {}) };
}
/** What a member reads of their own records. */
function hideForMember(p, data, token) {
  // stopped (2.76.0, callstop.js): only that it was stopped, never who or why.
  // own (2.79.0): this contribution is for their own family, so "Your own beads" leaves it out. Never whose any other one is.
  if (p[2] === 'calls') return { ...Object.fromEntries(MEMBER_CALL_FIELDS.filter((k) => k in data).map((k) => [k, data[k]])), ...(data.stopped ? { stopped: true } : {}),
    ...(data.bp && token && data.bp === token.bp ? { own: true } : {}) };
  // waitSet (2.21.0): which admin set the start of the waiting period. Members see the date (waitFrom), not who set it
  // (2.115.0: the same for the three months, wait3Set and wait3From). rulesSet
  // (2.27.0): the same for the rules version (rulesVersion is still sent: the member page needs it).
  // 2.29.0: nor the admins' pending or recent changes, or who approves payouts (noEmails then takes out any email left).
  if (p.length === 2) { const { owners, migrators, waitSet, wait3Set, rulesSet, pendingChange, recentChange, cashFees, confirmBy, confirmBySet, payoutApprovers, superAlone, ...rest } = data; return rest; } // 2.89.0: superAlone (how the admins work), 2.103.0: confirmBy; 2.100.0: cashFees
  if (p[2] === 'payments') return memberPayment(data);
  // 2.21.0: a baby moved from another member's list keeps where it came from (movedFrom) for the admins; members see the dates, never
  // the other member's BP number or entry. 2.21.1: nor who verified the day a person was asked for, or the proof.
  if (p[2] === 'members' && p.length === 4) {
    // 2.21.1: who verified the day asked, the proof and the old values are for the admins; members get only that it was verified,
    // so their "Supported from" date is the date the server uses.
    const plain = (x) => {
      if (!x || typeof x !== 'object') return x;
      const { askedProof, askedWas, askedVerified, correctedBy, correctedWas, offList, ...y } = x; // nor who corrected or put back
      if (askedVerified) y.askedVerified = true;
      if (!y.movedFrom) return y;
      const { bp, id, ...was } = y.movedFrom;
      return { ...y, movedFrom: plain(was) };
    };
    // 2.55.7: why a person was taken off the list, and by which admin, is for the admins (the page never showed it).
    const takenOff = (x) => { if (!x || typeof x !== 'object') return x; const { reason, removedBy, ...y } = plain(x); return y; };
    // 2.26.0: extra time on a contribution: the member sees until when, not the reason or which admins gave it.
    const extra = data.extra && typeof data.extra === 'object' ? { extra: Object.fromEntries(Object.entries(data.extra).map(([id, x]) => [id, { until: x && x.until, days: x && x.days }])) } : {};
    // 2.29.0: which admin sent a sign-in link or changed the cellphone number (resets) is for the admins only.
    // Leaving and coming back: the member sees the days only (the page needs them), not the reasons or which admin.
    const { resets, leftReason, leftByMistake, ...own } = data;
    if (Array.isArray(own.pastLeaving)) own.pastLeaving = own.pastLeaving.map((x) => ({ leftAt: (x && x.leftAt) || null, backAt: (x && x.backAt) || null }));
    // A main member who died before the next of kin took over (kin.js): the new main member never gets the late member's number, ID
    // ending or who did it here, only what their own dates need (waiting.js everListed).
    if (Array.isArray(own.pastMain)) own.pastMain = own.pastMain.map((x) => ({ kin: { addedAt: (x && x.kin && x.kin.addedAt) || null, ...(x && x.kin && x.kin.firstList ? { firstList: true } : {}) } }));
    if (Array.isArray(own.creditLog)) own.creditLog = own.creditLog.map(memberCreditLine);
    // 2.55.8: early help: only what is kept now and what went back lately, never who marked it or why (earlyrules.memberEarly).
    if (own.early) own.early = memberEarly(own.early);
    // 2.76.0: a contribution that was stopped: what they had paid for it, told once (callstop.js). Nothing else.
    if (Array.isArray(own.callStops)) own.callStops = own.callStops.map((x) => ({ callId: x && x.callId, amount: x && x.amount, at: (x && x.at) || null }));
    // 2.89.0: that credit was given back by one super admin (alone.js) is how the admins work: never sent.
    if (own.refund && own.refund.alone) { const { alone, ...refund } = own.refund; own.refund = refund; }
    return { ...own, ...extra, ...(Array.isArray(data.family) ? { family: data.family.map(plain) } : {}), ...(Array.isArray(data.removed) ? { removed: data.removed.map(takenOff) } : {}) };
  }
  return data;
}

/**
 * 2.82.0: a payment the admin who recorded it withdrew (withdraw.js) is gone for the member: not on Home, Pay, a receipt or anywhere
 * else, as if it had never been recorded. It stays for full admins, with who withdrew it and why.
 */
// 2.83.0: a top-up (topup.js) only once it is confirmed (or undone after): waiting or not accepted, it is the admins' own check.
export const hiddenFromMember = (token, path, data) => !!token && token.role === 'member' && String(path).split('/')[2] === 'payments' && !!data
  && (data.status === 'withdrawn' || (!!data.topUpOf && ['to-check', 'rejected'].includes(data.status)));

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
    if (s.exists && hiddenFromMember(token, s.ref.path, s.data())) return { exists: false, data: null };
    return { exists: s.exists, data: s.exists ? hide(s.ref.path, s.data(), token, await adminRole(token, s.ref.path.split('/')[1], cache)) : null };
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
    if (hiddenFromMember(token, d.ref.path, data)) continue;
    docs.push({ id: d.id, data: hide(d.ref.path, data, token, await adminRole(token, d.ref.path.split('/')[1], cache)) });
  }
  return { docs };
}

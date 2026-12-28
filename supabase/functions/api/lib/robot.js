// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The robot: Claude, working for the society's super admin from a computer (tools/money/robot.mjs). It sends a secret key in the
// "x-robot-key" header. Only a SHA-256 hash of the key is kept, as the edge function secret ROBOT_KEY_SHA256 (index.ts); the key
// itself is never in git. With no hash set, robot access is off.
//
// What the robot may do: read what a full admin reads, record a payment from the bank statement (it waits for a check, as
// adminRecordFromStatement always does), and add a proof to a payment that has none, while it waits for a check or after it was
// confirmed (never to a rejected or undone one, and never replacing a proof: rules.proofAddBlock). It also runs the money check
// after a statement check (2.6.1): marks payments as seen on the statement and saves statement lines as dealt with (notes only;
// it never overwrites what a person saved, and never takes a line back off; since 2.72.1 a line with payments is only its suggestion
// in Bank vs app, never a tie: money.js adminSettleLines, adminbankgap.js routeChecked). The To do button "Confirm the N on the
// statement" leaves out what the robot marked, so a person opens each of those. Robot suggestions (2.8.0, adminrobot.js): it gets the queue
// of proofs, death certificates and possible doubles to look at, and sends back what it read (robotRead) and a note on a pair
// (robotNote); suggestions only, shown to the admin who checks. Since 2.22.0 it may also say that a confirmed payment is a copy
// (adminRobotSuggestUndo, kept as robotUndo); two full admins undo it (2.89.0), or one dismisses it. Since 2.26.0 it may read the
// payer register and suggest a payer link (adminPayers, adminPayerSuggest); an admin confirms each. Since 2.40.0 it may suggest bank
// line repairs (adminBankRepairSuggest: a person checks, a different full admin approves) and read the slips of the confirmed payments
// on the nightly bank list (adminRobotBankQueue; adminRobotSuggest keeps the read). Since 2.84.0 it may propose a fix of a few kinds
// (adminProposalAdd: a full admin accepts it and a different full admin confirms it; never the admin it works for). Since 2.84.2 it may
// leave flags for the admins (adminFlagAdd: warnings only; a full admin dismisses them, never Claude). Nothing else: never confirm,
// reject or undo, never payouts, member or admin changes, or viewing as a member. Two locks keep it so: app.js refuses
// any action not listed in ROBOT_ACTIONS before it runs, and asAdmin (adminauth.js) refuses the robot unless the action itself
// says it may ({ robot: true }). For the two-admin rule, what it records or adds counts as done by the super admin it works for
// (adminauth.js asRobot, rules.confirmBlock), so a different admin always confirms it. It shows as "Claude for <owner>".
// Every robot call is counted (at most ROBOT_PER_HOUR an hour) and kept in robotCalls, which full admins can read.
import { ApiError, env, db } from './core.js';
import { sameHash, digestHex } from './codes.js';
import { rand } from './fmt.js'; // amounts as on every page ("R1,500")

/** Marks what the robot did ("via" on payments and the log). Not an email address, so it can never match an admin's sign-in. */
export const ROBOT_EMAIL = 'robot:claude';
/** The actions the robot may call, besides 'read'. */
export const ROBOT_ACTIONS = new Set(['adminRecordFromStatement', 'adminPaymentProof', 'adminOwed', 'adminDeposits', 'adminMoneyFigures', 'adminRoster', 'adminMarkSeen', 'adminSettleLines',
  'adminRobotQueue', 'adminRobotSuggest', 'adminRobotDoubleNote', 'adminRobotSuggestUndo',
  // 2.26.0: read the payer register and suggest a link ("this payer pays for BP-…"); an admin confirms it. Never confirm, reject,
  // add, edit or remove a link, run the backfill, look at or close a flag, or give extra time.
  'adminPayers', 'adminPayerSuggest',
  // 2.40.0: suggest bank line repairs (bankRepairs: a move of one line, or an undo of the same money; a super admin checks them and
  // a different full admin approves; the robot never drops, applies or approves one), and read the slips of the confirmed payments
  // on the nightly "Confirmed payments seen in the bank" list only (never any other confirmed payment's file).
  'adminBankRepairSuggest', 'adminRobotBankQueue',
  // 2.41.0: save the money-out lines of a saved statement (a note of what the bank shows) and suggest bookings of money out (a cost,
  // bank charges, a bank fee on a payout); a super admin checks them and a different full admin approves. Never check, drop or approve.
  'adminSaveOutLines', 'adminBookOutSuggest',
  // 2.55.8: read the payments that look like early help for Help to finish (R40 since 21 December). Never mark, give back or approve.
  'adminEarlySuggest',
  // 2.56.0, Bank vs app: read the gap (numbers and record numbers only, never a line's words) and suggest likely ties, kept on the line for
  // a person to tick (2.59.0: with Claude's reason, shown "Suggested by Claude"). Never tie, ask, approve or put back.
  'adminBankGap', 'adminTieAsk',
  // 2.83.0 (the owner: "give Claude more permission but two admins approve"): read the payments smaller than their bank line (numbers only)
  // and suggest top-ups, kept on the payment. A full admin asks for one and a different full admin confirms it; Claude never does either.
  'adminTopUps', 'adminTopUpSuggest',
  // 2.84.0: propose a fix of a kind it may (adminproposals.js; the first: a confirmed payment set to its real amount) and read the list.
  // A full admin accepts it and a different full admin confirms it. Never accept, confirm, turn down, open, put back or switch.
  'adminProposalAdd', 'adminProposals',
  // 2.84.2: leave a flag for the admins (adminclaudeflags.js: checked against the records, at most 50 a day, never two open for one
  // thing) and read the flags and the month. A full admin (a person) dismisses a flag; Claude never does, and a flag decides nothing.
  'adminFlagAdd', 'adminClaudeFlags',
  // 2.87.0: read what admins asked it to fix ("Ask Claude to fix this") and mark one answered with the proposal or flag it made, or why it
  // cannot. Never the inbox itself (adminApprovals, adminApprovalOpen, adminApprovalsDecide): never accept, confirm or turn down.
  'adminClaudeAsks',
  // 2.111.0: send a new statement picture for one it made and added itself (adminnewpics.js: it waits beside the old one, which stays the
  // proof) and read which payments still need one (numbers only). Never swap or delete a picture: a super admin does (adminSwapPictures).
  'adminNewPicture']);
export const robotMay = (fn) => fn === 'read' || ROBOT_ACTIONS.has(fn);
/** At most this many robot calls an hour for one society, so a runaway script stops. */
export const ROBOT_PER_HOUR = 300;
/** Keys shorter than this are refused (the owner makes one with `openssl rand -hex 32`, 64 characters). */
export const MIN_KEY = 32;
/**
 * A key for the local test stack only: index.ts uses its hash when the server is the local stack (kong or localhost) and no
 * ROBOT_KEY_SHA256 is set. It is not a secret and never works on the live server.
 */
export const LOCAL_TEST_KEY = 'local-test-robot-key-not-a-secret-0000';

/** SHA-256 of a key, as lowercase hex (what ROBOT_KEY_SHA256 holds). */
export const keyHash = (key) => digestHex('SHA-256', String(key));

/** The robot's sign-in from the key in the header. A wrong, short or empty key, or robot access switched off, is refused. */
export async function robotFromKey(key) {
  const want = String(env.robotKeyHash || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(want)) throw new ApiError('unauthenticated', 'Robot access is switched off.');
  const k = String(key || '');
  if (k.length < MIN_KEY || !sameHash(await keyHash(k), want)) throw new ApiError('unauthenticated', 'Wrong robot key.');
  return { robot: true, email: ROBOT_EMAIL, email_verified: true, uid: 'robot' };
}

/** The super admin the robot works for in this society (the first by email when there are several, never a deputy), or null: then it can do nothing. */
export async function robotFor(sid) {
  return bossOf(await adminsOf(sid));
}
/** 2.88.5: the society's admin records, read once (a caller that needs the list too reads it here and picks the boss with bossOf). */
export const adminsOf = async (sid) => (await db().collection(`societies/${sid}/admins`).get()).docs.map((d) => d.data());
/** The super admin the robot works for, from the admin records (robotFor without a read). 2.103.0: never a deputy (admin.js adminSetDeputy), or
 * making one would move everything Claude records and proposes to them, by the order of the email addresses. */
export const bossOf = (list) => (list || []).filter((a) => a && a.role === 'full' && a.super === true && !a.deputy && a.email).sort((a, b) => (a.email < b.email ? -1 : 1))[0] || null;
/** "Claude for Khaya": the name in payments and the log. */
export const robotName = (forName) => `Claude for ${String(forName || '').trim().split(/\s+/)[0] || 'the owner'}`;

/** The society a robot call is about: data.sid, or the society in the path of a read. */
export function robotSid(fn, data) {
  const d = data || {};
  const s = fn === 'read' ? (String(d.path || d.parent || '').match(/^societies\/([a-z0-9-]{3,40})(\/|$)/) || [])[1] : d.sid;
  return /^[a-z0-9-]{3,40}$/.test(String(s || '')) ? String(s) : '';
}

/** What a robot call was about, for robotCalls: the page read, or the BP and payment numbers. Never the key or a file. */
export function robotWhat(fn, data) {
  const d = data || {};
  if (fn === 'read') return String(d.path || d.parent || '').replace(/^societies\/[^/]+\//, '').slice(0, 80);
  if (fn === 'adminRobotSuggestUndo') return [d.no, d.copyOf ? 'copy of ' + d.copyOf : ''].filter(Boolean).map(String).join(' ').slice(0, 80);
  if (fn === 'adminPayerSuggest') return [d.bp, d.payer && d.payer.bank, d.from && d.from.kind].filter(Boolean).map(String).join(' ').slice(0, 80); // never the payer's name
  if (fn === 'adminBankRepairSuggest') return `${Array.isArray(d.rows) ? d.rows.length : 0} rows`;
  // 2.85.0: the bank-line tools name a BP number, a bank line (its first 7) or a method instead of an amount. Never the reason's words.
  if (fn === 'adminProposalAdd') return [d.kind, /^P-\d{4,6}$/.test(String(d.payNo || '')) ? d.payNo : /^BP-\d{3,6}$/i.test(String(d.bp || '')) ? String(d.bp).toUpperCase() : '', d.to != null ? rand(Number(d.to)) : '',
    /^L[0-9a-f]{16}$/.test(String(d.lineKey || '')) && d.to == null ? String(d.lineKey).slice(0, 7) : '', ['EFT', 'Cash deposit'].includes(d.method) ? d.method : '', ['test', 'copy', 'bank', 'someone'].includes(d.code) ? d.code : '', ['interest', 'bank-charges'].includes(d.reasonCode) ? d.reasonCode : '',
    /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || '')) ? d.date : '', /^M-\d{4,6}$/.test(String(d.no || '')) ? d.no : ''].filter(Boolean).map(String).join(' ').slice(0, 80); // 2.105.0: no, a correction paired
  if (fn === 'adminProposals' && d.op === 'candidates') return `candidates ${['copies', 'ties', 'methods', 'moves', 'declines', 'bookings', 'insides', 'unties', 'dates'].includes(d.what) ? d.what : ''}`.trim();
  if (fn === 'adminFlagAdd') { const l = Array.isArray(d.items) ? d.items : [d]; return `${l.length} ${l.length === 1 ? 'flag' : 'flags'}: ${[...new Set(l.map((x) => (x && x.kind) || '?'))].join(', ')}`.slice(0, 80); } // kinds only
  if (fn === 'adminRobotDoubleNote') return [Array.isArray(d.pair) ? d.pair.join('+') : d.pair, d.verdict].filter(Boolean).map(String).join(' ').slice(0, 80);
  return [d.op, d.bp, d.no, d.amount != null ? `${rand(Number(d.amount))}` : '', d.date].filter((x) => x != null && x !== '').map(String).join(' ').slice(0, 80);
}

/**
 * Before a robot call runs: only allowed actions, only for a society, and at most ROBOT_PER_HOUR an hour.
 * Returns the society id. The refusals are written to robotCalls by the caller (app.js).
 */
export async function robotGate(fn, data) {
  if (!robotMay(fn)) throw new ApiError('permission-denied', 'Claude (the robot) cannot do this. A person must do it in the app.');
  const sid = robotSid(fn, data);
  if (!sid) throw new ApiError('invalid-argument', 'Unknown society.');
  const hourKey = Math.floor(Date.now() / 36e5);
  const ref = db().doc(`societies/${sid}/private/robot`);
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data() || {};
    const n = cur.hourKey === hourKey ? Number(cur.count || 0) : 0;
    if (n >= ROBOT_PER_HOUR) throw new ApiError('resource-exhausted', `Claude (the robot) made ${ROBOT_PER_HOUR} calls this hour. Please wait for the next hour.`);
    tx.set(ref, { hourKey, count: n + 1, lastAt: new Date(), lastFn: fn });
  });
  return sid;
}

/** Keep one line for every robot call, allowed or refused. Never fails the call itself. */
export async function robotRecord(fn, data, err) {
  try {
    const sid = robotSid(fn, data);
    if (!sid) return;
    await db().collection(`societies/${sid}/robotCalls`).add({ at: new Date(), fn: String(fn).slice(0, 40), what: robotWhat(fn, data),
      ok: !err, ...(err ? { code: String(err.code || 'internal'), message: String(err.message || err).slice(0, 200) } : {}) });
  } catch { /* the record never gets in the way */ }
}

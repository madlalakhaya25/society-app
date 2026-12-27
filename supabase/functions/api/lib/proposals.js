// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.84.0, "Claude proposes, two admins approve" (the owner's decisions of 24 Dec 2026). Claude (the robot) finds money that is wrong in the
// app when it checks the bank statement. Until now it could only say so in a note, and an admin fixed each one by hand, slowly and with
// mistakes. Now Claude can PROPOSE a fix of a few kinds; a full admin accepts it (A) and a different full admin confirms it (B), and only
// then is it made. These are the pure rules (tested with made-up data); lib/adminproposals.js reads the records, asks and makes them.
//   who   Claude proposes, never anything else (it never accepts, confirms, rejects or switches). A and B are full admins, people, never a
//         view as a member. The admin Claude works for may be A, never B. B is never A, never the admin who recorded or added the entry
//         being corrected, never an admin whose own membership it touches. A kind that only changes notes (no money, no member record)
//         needs one admin (the owner, 24 Dec); a kind that changes money or member records always needs two (registerKind refuses
//         otherwise).
//   caps  R500 a proposal, R2,000 a South African day of confirmed changes, at most 100 waiting at once and 100 made a day (30 and
//         50 until 2.85.5); since 2.87.1 setMethod has its own 300 and 300, and a super admin can switch on higher clean-up limits for at
//         most 30 days. Over a cap it is refused with a plain message; admins can still fix it by hand.
//   never a hard-coded list of things Claude may never propose (NEVER_WORDS): payouts, deaths, name holds, holds, family lists,
//         leaving, refunds, next of kin, cellphones, codes, sign-in, pay links, buddies, roles, settings, switches, Help to finish, the
//         pot, messages, and anything about the membership of the admin Claude works for.
//   time  a proposal waits at most 7 days (as a fix, fixes.js FIX_DAYS); everything is checked again when it is accepted and when it is
//         confirmed, and one whose record changed meanwhile is "out of date" (stale). A confirmed change can be put back within 30 days,
//         by the same two-admin steps.
//   off   a super admin switches Claude's proposals off (with why) or one kind off; waiting ones are then frozen. A kind switches itself
//         off when, in 30 days, 2 or more of its changes were put back or more than 20% were turned down as wrong.
//   members never see Claude or a proposal; they see only the result, with a fixed reason. Nothing makes a member owe more while their
//         family has an open support request or in the 30 days after a death (quiet Home), or in their first 7 days on hold, and never
//         so that a hold would start on a day already past.
// The first kind (2.84.0) is setAmount: a confirmed payment set to its real amount, when the bank line tied to it, the slip read and
// Claude's own read all agree on a lower amount (for example R150 recorded where R75 came in). It never rewrites history: the payment
// keeps its first ledger entry and gets one for the difference (ledger.setEntry); the difference comes off the money paid ahead this
// payment made. Raising an amount is a top-up, its own payment (2.83.0). Claude suggests one with admintopup.js adminTopUpSuggest
// (2.91.7: the kind topUp, which did the same job and was never used, is retired; see RETIRED_KINDS).
// The security review of #327 (24 Dec 2026): the bank line must be the payment's ONLY bank record (a payment over two lines is fixed
// by hand); a phone read of the slip must agree too (Claude's own read is never enough alone); a decided proposal is never marked
// out of date or expired; the caps and the one-per-payment rule are checked inside the save; a put-back is not counted in the R2,000.
// 2.85.0, "Bank-line tools" (banktools.js, adminbanktools.js): three kinds that change records, never money: removeCopy (a waiting copy
// of money already counted, withdrawn quietly), tieHandMoney (a free bank line tied to money paid ahead an admin added by hand) and
// setMethod ("Cash to an admin" set to what its bank line shows). Each needs two admins, starts switched off (defaultOff: a super admin
// switches each one on), and can be put back. The one-a-payment rule became one-a-thing (slots: a payment, a bank line, a hand entry).
// 2.86.0, "Move a payment to its own bank line" (linemove.js, adminlinemove.js): moveToLine, a confirmed payment moved from the bank line
// it is on to its own free line; records only, two admins, off until switched on, put back within 30 days. B opens both bank lines.
// 2.105.0 (WO-08): every proposal of a kind that changes money or records says what agrees (cleanProof: amount, date, reference, slip), how
// sure Claude is and what else it could be. One that is only "likely" is decided on its own, never with others (likelyBlock). What it
// changes is worked out and shown (propeffect.js), and worked out again when it is accepted.
import * as rules from './rules.js';
import { EVIDENCE_WORDS } from './bankrepair.js';
import { mourning } from './pledge.js';
import { rand } from './fmt.js';
import { hasSlip } from './topup.js';
import { pairedWords } from './pairwords.js';
import { isAlone, mayAlone, isOwnBp } from './alone.js'; // 2.89.0: a super admin confirms alone while the setting is on

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const DAY = 864e5;
export const CAP_EACH = 500;
export const CAP_DAY = 2000;
// 2.85.5, "Higher caps for Claude's proposals" (the owner's decision of 25 Dec 2026, "we can increase"): 100 waiting and 100 made a
// day (were 30 and 50). The R500 a proposal and the R2,000 a day stay for kinds that move or hide money; setMethod, which moves
// none, is not counted in either (adminbanktools.js).
// 2.87.1, "Method fixes don't fill the proposal limits" (the owner's decision of 25 Dec 2026: the 100 waiting were full, mostly with
// method fixes): a kind may have its own limits (ownCaps: { waiting, made }). It is counted only in them, and the 100s never count it.
// setMethod, which moves no money, has 300 waiting and 300 made a day; the money and records kinds keep 100 and 100. It still holds its
// payment (slots), so there is still one proposal a payment.
export const CAP_WAITING = 100;
export const CAP_MADE = 100;
export const METHOD_WAITING = 300;
export const METHOD_MADE = 300;
// 2.87.1, "Clean-up limits" (the owner, 25 Dec 2026: "the increase should be high now because of the fixes and balancing. When done,
// we can put it back to normal"): a super admin switches them on for at most 30 days (private/proposals cleanup: { on, until, by, at });
// they end by themselves at until. While on: 300 waiting and 300 made a day for the kinds counted together, 500 and 500 for setMethod.
// The R500 a proposal and the R2,000 a day never change. Claude never switches them, and no code switches them on.
export const CLEANUP_DAYS = 30;
export const CLEANUP_WAITING = 300;
export const CLEANUP_MADE = 300;
export const CLEANUP_METHOD_WAITING = 500;
export const CLEANUP_METHOD_MADE = 500;
/** B confirms at most this many in one press. */
export const CONFIRM_MAX = 10;
/** A proposal waits at most this many days (the same as a fix, fixes.js FIX_DAYS). */
export const EXPIRE_DAYS = 7;
export const PUT_BACK_DAYS = 30;
/** A kind switches itself off when, in AUTO_DAYS, AUTO_PUT_BACKS changes were put back or more than AUTO_WRONG were turned down as wrong. */
export const AUTO_DAYS = 30;
export const AUTO_PUT_BACKS = 2;
export const AUTO_WRONG = 0.2;
/** Nothing makes a member owe more in their first days on hold. */
export const HOLD_FIRST_DAYS = 7;
/** A proposal that a person still has to act on. */
export const WAITING = Object.freeze(['proposed', 'accepted']);
/** asked: a top-up proposal a full admin accepted, so the top-up was asked for (admintopup.js); its own check decides it in To do. */
export const STATUSES = Object.freeze(['proposed', 'accepted', 'running', 'confirmed', 'asked', 'rejected', 'expired', 'stale']);
/** Why a person turned one down (one tap); 'wrong' counts towards switching the kind off. */
export const CHIPS = Object.freeze({ wrong: 'Wrong record', fixed: 'Already fixed', unsure: 'Not sure' });
/** Making a change that was already made (a confirm that ran twice): nothing is made again. */
export const MADE = 'already made';
/** The one sentence a member reads on a payment whose amount was changed (translated on the member page). */
export const MEMBER_TEXT = 'The amount was corrected to match the bank.';
export const PROPOSAL_NO = /^Q-\d{4,6}$/;

/* ---------------- what Claude may never propose ---------------- */

/**
 * The words of a kind's name that are never allowed (the name split at its capitals: "putHoldOn" is put, hold, on). A kind with any of
 * them is refused when it is registered and when Claude sends it, whatever the rest of the name says. Hard-coded: no setting opens them.
 */
export const NEVER_WORDS = Object.freeze(['payout', 'payouts', 'part', 'parts', 'family', 'families', 'death', 'deaths', 'request', 'requests', 'approve', 'approval', 'reject',
  'name', 'names', 'hold', 'holds', 'lift', 'extend', 'extra', 'list', 'person', 'people', 'dependant', 'left', 'leave', 'refund', 'refunds', 'kin', 'next',
  'cell', 'cellphone', 'phone', 'code', 'codes', 'sign', 'signin', 'login', 'pin', 'link', 'links', 'paylink', 'buddy', 'role', 'roles', 'admin', 'admins',
  'setting', 'settings', 'switch', 'switches', 'rule', 'rules', 'help', 'finish', 'boost', 'pot', 'message', 'messages', 'whatsapp', 'sponsor', 'owner', 'member', 'members',
  'cert', 'certificate', 'wait', 'waiting', 'close', 'stop', 'credit']);
/** The parts of a kind's name, small letters. */
export const kindWords = (kind) => String(kind || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(Boolean);
/** Why Claude may never propose this kind, or ''. */
export function neverKind(kind) {
  const bad = kindWords(kind).filter((w) => NEVER_WORDS.includes(w));
  return bad.length ? `Claude may never propose this (${bad.join(', ')}). A person does it in the app.` : '';
}

/* ---------------- the kinds ---------------- */

const KINDS = new Map();
/**
 * A kind of proposal: { label, changes: 'money' | 'records' | 'notes', approvers: 1 | 2, check, apply, ... } (the server module adds
 * what it needs). Refused (thrown, so a mistake in the code never ships quietly): a name with a never word, approvers other than 1 or
 * 2, one admin for a kind that changes money or member records (the owner, 24 Dec: two admins for those, always), and a retired kind
 * (2.91.7, RETIRED_KINDS). stopNew: Claude may no longer propose it; one already made is still decided and put back (below).
 */
export function registerKind(kind, def) {
  if (!/^[a-z][A-Za-z]{2,30}$/.test(String(kind || ''))) throw new Error(`Bad kind name: ${kind}`);
  const never = neverKind(kind);
  if (never) throw new Error(`${kind}: ${never}`);
  if (RETIRED_KINDS[kind]) throw new Error(`${kind} is retired (2.91.7): ${RETIRED_KINDS[kind]}.`);
  const d = def || {};
  if (!['money', 'records', 'notes'].includes(d.changes)) throw new Error(`${kind}: say what it changes (money, records or notes).`);
  if (![1, 2].includes(d.approvers)) throw new Error(`${kind}: approvers must be 1 or 2.`);
  if (d.approvers === 1 && d.changes !== 'notes') throw new Error(`${kind}: a kind that changes money or member records needs two admins.`);
  // 2.87.1: own limits only for a kind that moves no money, whole numbers from 1 to 1,000 (and the same for its clean-up limits).
  if (d.ownCaps) {
    if (d.changes === 'money') throw new Error(`${kind}: a kind that changes money is counted in the shared limits.`);
    const whole = (n) => Number.isInteger(n) && n >= 1 && n <= 1000;
    const ok = (c) => !!c && whole(c.waiting) && whole(c.made);
    if (!ok(d.ownCaps) || (d.ownCaps.cleanup && !ok(d.ownCaps.cleanup))) throw new Error(`${kind}: own limits are whole numbers from 1 to 1,000.`);
  }
  KINDS.set(kind, Object.freeze({ ...d, kind })); // the review of #327: a kind is never changed after it is registered
}
export const kindOf = (kind) => KINDS.get(String(kind || '')) || null;
export const kinds = () => [...KINDS.keys()];

/*
 * 2.91.7 (the owner, 26 Dec 2026: "tools that do the same job? ... use one"): kinds Claude no longer proposes.
 * RETIRED_KINDS are gone from the app; none was ever made. Only their names stay, so a log line, a list row or a switch saved for one
 * still reads (a saved switch for one is never used). The tool that does the same job:
 *   topUp            Claude's top-up suggestion (admintopup.js adminTopUpSuggest), asked by one full admin, confirmed by another.
 *   undoInsideCopy   the normal undo of a payment counted twice (admindoubles.js), with its pair, so it can be restored.
 *   untieSecondLine  Put back on This statement (adminbankgap.js).
 * A kind registered with stopNew (declinePending: Reject in To do; bookBankLine: Record other money, or Money out) is never proposed again, and its switch is
 * not shown, but one already made still reads, can still be decided by two admins and can be put back. Its put-back looks up the kind
 * (adminproposals.js adminProposalPutBack), so the kind stays registered until STOP_NEW_UNTIL: the last one was made on 25 Dec 2026 and
 * a put-back is possible for PUT_BACK_DAYS after it is confirmed. After that day both kinds can be taken out of the app.
 */
export const RETIRED_KINDS = Object.freeze({
  topUp: 'Top up a confirmed payment to its bank line',
  undoInsideCopy: 'Undo a payment whose money is inside another payment',
  untieSecondLine: 'Take a payment off its second bank line',
});
export const STOP_NEW_UNTIL = '2027-01-24';
/** A kind's name in words: a kind of the app, or a retired one, or the name as it is. */
export const labelOf = (kind) => (kindOf(kind) || {}).label || RETIRED_KINDS[String(kind || '')] || String(kind || '');
/** May Claude propose this kind now? Never a person's kind (putBack), a retired one, or one that stops new ones. */
export const mayPropose = (kind) => { const k = kindOf(kind); return !!k && !k.person && !k.stopNew; };
/** Why Claude may not propose this kind: a retired one or one that stops new ones say so; anything else is unknown. */
export const notProposable = (kind) => (RETIRED_KINDS[String(kind || '')] || (kindOf(kind) || {}).stopNew
  ? `Claude no longer proposes this (${labelOf(kind)}). The admins use the app's own tool for it.` : 'Unknown kind of proposal.');
/** Approvers a proposal needs: from its kind; never fewer than 2 when its kind is unknown. */
export const approversOf = (prop) => { const k = kindOf(prop && prop.kind); return k && k.approvers === 1 && k.changes === 'notes' ? 1 : 2; };

/* ---------------- Claude's reason: numbers and plain words only ---------------- */

/** Words a reason may use besides numbers, amounts, dates and record numbers (bankrepair.js EVIDENCE_WORDS and a few more). */
export const REASON_WORDS = new Set([...EVIDENCE_WORDS, 'real', 'new', 'set', 'correct', 'corrected', 'should', 'be', 'came', 'into', 'all', 'three',
  'agree', 'agrees', 'read', 'claude', 'captured', 'lower', 'higher', 'difference', 'put', 'back', 'out', 'too', 'much', 'little', 'ahead',
  // 2.85.0, the bank-line tools.
  'atm', 'method', 'counted', 'waiting', 'remove', 'removed', 'withdraw', 'withdrawn', 'given', 'free', 'names', 'bp', 'its', 'own',
  // 2.86.0, moving a payment to its own bank line.
  'sits', 'belongs', 'really', 'old', 'onto', 'off', 'within',
  // 2.88.0, the by-hand fixes: turning down a waiting payment, booking a bank line.
  'test', 'interest', 'charges', 'charge', 'fees', 'fits', 'window', 'nobody', 'someone', 'else', 'names',
  // 2.88.1, more by-hand fixes: money inside another payment, a second bank line, the paid date.
  'inside', 'untie', 'untied', 'holds', 'room', 'whole', 'dated',
  // 2.105.0: what else it could be, money that is not in the bank, a correction and the payments it corrects.
  'could', 'looks', 'also', 'different', 'account', 'gone', 'correction', 'corrections', 'corrects', 'pair', 'same']);
/**
 * Claude's reason, cleaned (up to 160 characters), or { error }. Numbers, amounts, dates, P-, BP-, L-, C-, K-, F-, Q-, M- numbers, line keys
 * and REASON_WORDS only: never a name. The refusal never repeats what was sent (a robot call's error is kept in robotCalls).
 */
export function cleanReason(v) {
  const w = String(v || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (w.length < 3) return { error: 'Give the reason in numbers and plain words (the slip, the bank line and your read).' };
  const tokens = w.split(/[\s,;:()[\]+=/·|"'?!]+/).map((t) => t.replace(/^[.-]+|[.-]+$/g, '')).filter(Boolean);
  const ok = (t) => /^R?\d[\d.,:-]*%?$/.test(t) || /^(BP|P|L|C|K|F|Q|M)-\d{3,6}$/i.test(t) || /^L[0-9a-f]{6,16}$/.test(t) || REASON_WORDS.has(t.toLowerCase());
  // The review of #327: 9 or more digits in a row look like a cellphone, ID or account number (a line key is fine).
  const longDigits = (t) => !/^L[0-9a-f]{16}$/.test(t) && /\d{9,}/.test(t.replace(/[.,]/g, ''));
  // The re-review: also when spaced out ("071 234 5678"): the spaces between digits are taken out first (line keys left aside).
  const spaced = w.replace(/\bL[0-9a-f]{16}\b/g, ' ').replace(/(\d)[.,]+(?=\d)/g, '$1').replace(/(\d)\s+(?=\d)/g, '$1');
  if (tokens.some(longDigits) || /\d{9,}/.test(spaced)) return { error: 'The reason may not hold a cellphone, ID or account number (9 or more digits). Nothing was saved.' };
  if (!tokens.every(ok)) return { error: 'The reason may hold only numbers, amounts, dates, record numbers, line keys and plain words such as "bank line", "slip read" (never a name). Nothing was saved.' };
  return { reason: w };
}

/* ---------------- Claude's evidence: what agrees, how sure, what else it could be (2.105.0) ---------------- */

/** What can agree between the payment and the bank. 'slip': the slip shows it too. */
export const AGREES = Object.freeze(['amount', 'date', 'reference', 'slip']);
export const SURE = Object.freeze(['certain', 'likely']);
/** No other money it could be (Claude looked). */
export const NO_RIVAL = 'none found';
/**
 * The evidence every proposal of a kind that changes money or records must have: { lineKey?, agrees, sure, rival }, cleaned ({ proof })
 * or { error }. rival: 'none found', or { what: the record or bank line it could be instead, why }. keys: the proposal's own bank lines.
 */
export function cleanProof(v, keys = []) {
  const e = v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  if (!e) return { error: 'Say what agrees: evidence { agrees, sure, rival }. Without it nothing is proposed.' };
  const agrees = Array.isArray(e.agrees) ? [...new Set(e.agrees.map(String))] : [];
  if (!agrees.length || !agrees.every((a) => AGREES.includes(a))) return { error: `Say what agrees: one or more of ${AGREES.join(', ')}.` };
  if (!SURE.includes(e.sure)) return { error: `Say how sure you are: ${SURE.join(' or ')}.` };
  if (e.lineKey != null && !keys.includes(e.lineKey)) return { error: 'The evidence names a bank line this proposal is not about.' };
  const out = { agrees: AGREES.filter((a) => agrees.includes(a)), sure: e.sure };
  if (e.rival === NO_RIVAL) return { proof: { ...out, rival: NO_RIVAL } };
  const r = e.rival && typeof e.rival === 'object' ? e.rival : null, what = String((r && r.what) || '');
  if (!r || !/^(?:(?:BP|P|M|C|K)-\d{3,6}|L[0-9a-f]{16}|crd-BP-\d{3,6}-\d{10,14})$/.test(what)) return { error: `Say what else it could be: rival '${NO_RIVAL}', or { what: a record number or line key, why }.` };
  const why = cleanReason(r.why);
  if (why.error) return why;
  return { proof: { ...out, rival: { what, why: why.reason } } };
}
/** Why these proposals may not be decided together, or '': one Claude is not certain of is opened and decided on its own. */
export function likelyBlock(list) {
  const l = (list || []).filter((p) => p && p.evidence && p.evidence.sure === 'likely').map((p) => p.no);
  return l.length && list.length > 1 ? `Claude is not certain of ${l.join(', ')}. Open ${l.length > 1 ? 'each one' : 'it'} and decide it on its own.` : '';
}

/* ---------------- caps ---------------- */

/**
 * 2.87.1: are the clean-up limits on now? sw: private/proposals. Only while switched on and before until, and never more than
 * CLEANUP_DAYS after they were switched on, whatever until says.
 */
export function cleanupOn(sw, now = Date.now()) {
  const c = sw && sw.cleanup;
  if (!(c && c.on === true)) return false;
  const at = rules.toMs(c.at) || 0, until = rules.toMs(c.until) || 0;
  return at > 0 && now < Math.min(until, at + CLEANUP_DAYS * DAY);
}
/** When the clean-up limits end (the earlier of until and 30 days after they were switched on), or null when they are off. */
export const cleanupUntil = (sw, now = Date.now()) => (cleanupOn(sw, now) ? new Date(Math.min(rules.toMs(sw.cleanup.until), rules.toMs(sw.cleanup.at) + CLEANUP_DAYS * DAY)) : null);
/** The pool a kind is counted in: its own name when it has its own limits, '' for the shared ones. */
const poolOf = (kind) => ((kindOf(kind) || {}).ownCaps ? String(kind) : '');
/**
 * The limits this kind is counted in now: { waiting, made, own }. Its own (ownCaps) or the shared 100s; with the clean-up limits on,
 * the kind's clean-up limits (ownCaps.cleanup) or the shared 300s.
 */
export function capsOf(kind, sw = null, now = Date.now()) {
  const own = (kindOf(kind) || {}).ownCaps, up = cleanupOn(sw, now);
  if (own) { const c = up && own.cleanup ? own.cleanup : own; return { waiting: c.waiting, made: c.made, own: true }; }
  return up ? { waiting: CLEANUP_WAITING, made: CLEANUP_MADE, own: false } : { waiting: CAP_WAITING, made: CAP_MADE, own: false };
}
/**
 * What counts against this kind's limits now: { waiting, made }. open: the waiting ones ({ [Q-no]: { kind } }); count: today's
 * ({ made, madeBy }). The shared limits count every kind without its own (never a put-back); a kind with its own counts only itself.
 */
export function capCounts(kind, open, count) {
  const pool = poolOf(kind), c = count || {};
  const waiting = Object.values(open || {}).filter((v) => v && v.kind !== 'putBack' && poolOf(v.kind) === pool).length;
  return { waiting, made: pool ? Number((c.madeBy || {})[pool] || 0) : Number(c.made || 0) };
}
/** Today's count with one more of this kind made: in its own (madeBy) or in the shared (made). */
export function countMade(kind, count) {
  const c = { ...(count || {}) }, pool = poolOf(kind);
  if (pool) c.madeBy = { ...(c.madeBy || {}), [pool]: Number((c.madeBy || {})[pool] || 0) + 1 };
  else c.made = Number(c.made || 0) + 1;
  return c;
}
/**
 * Why Claude may not make this proposal now (the caps), or ''. amount: what it changes, in rands; waiting, made: counts now (capCounts);
 * caps: the limits it is counted in (capsOf; the shared 100s when not given).
 */
export function capBlock({ amount = 0, waiting = 0, made = 0, caps = null } = {}) {
  const cap = caps || { waiting: CAP_WAITING, made: CAP_MADE, own: false };
  const these = cap.own ? 'proposals of this kind' : 'proposals';
  if (c2(Math.abs(amount)) > CAP_EACH) return `${rand(c2(Math.abs(amount)))} is more than ${rand(CAP_EACH)}, the most one proposal may change. An admin fixes it by hand.`;
  if (waiting >= cap.waiting) return `${cap.waiting} ${these} are already waiting for the admins. Wait until they are dealt with.`;
  if (made >= cap.made) return `Claude already made ${cap.made} ${these} today. Try again tomorrow, or an admin fixes it by hand.`;
  return '';
}
/** Why this change may not be confirmed today (R2,000 of confirmed changes a day), or ''. done: rands confirmed today already. */
export function dayCapBlock(amount, done) {
  const a = c2(Math.abs(amount)), d = c2(done);
  return d + a > CAP_DAY + 0.004 ? `${rand(d)} of changes were already confirmed today; ${rand(a)} more is over ${rand(CAP_DAY)} a day. Confirm it tomorrow, or fix it by hand.` : '';
}

/* ---------------- time ---------------- */

export const expiresAt = (createdMs) => new Date(createdMs + EXPIRE_DAYS * DAY);
/** Has this proposal waited too long? (from when it was made; a put-back from when it was asked) */
export const isExpired = (prop, now = Date.now()) => !!prop && WAITING.includes(prop.status) && now - (rules.toMs(prop.createdAt) || 0) > EXPIRE_DAYS * DAY;
/** The status as an admin sees it now: a waiting one past its 7 days reads "expired". */
export const statusNow = (prop, now = Date.now()) => (isExpired(prop, now) ? 'expired' : String((prop && prop.status) || ''));
/** May this confirmed change still be put back? '' when it may. */
export function putBackBlock(prop, now = Date.now()) {
  if (!prop || prop.status !== 'confirmed' || !(kindOf(prop.kind) || {}).putBack) return 'Only a change Claude proposed and two admins confirmed can be put back.';
  if (prop.putBack) return `${prop.no} was already put back (${prop.putBack}).`;
  if (now - (rules.toMs((prop.confirmed || {}).at) || 0) > PUT_BACK_DAYS * DAY) return `${prop.no} was confirmed more than ${PUT_BACK_DAYS} days ago. Fix it by hand.`;
  return '';
}

/* ---------------- who ---------------- */

const low = (e) => String(e || '').toLowerCase();
const ROBOT_NO = 'Claude (the robot) cannot do this. A person must do it in the app.';
/** The BP numbers a proposal touches (its target), upper case. */
export const touchesBps = (prop) => [...new Set([((prop || {}).target || {}).bp, ...((((prop || {}).target || {}).bps) || [])].filter(Boolean).map((b) => String(b).toUpperCase()))];

/**
 * Why this admin may not accept (A) this proposal, or ''. Any full admin, a person (the admin Claude works for too), never for their own
 * membership. A put-back is accepted by the admin who asks for it (adminProposalPutBack), so it is never accepted here.
 */
export function acceptBlock(prop, admin) {
  if (!admin || admin.robot) return ROBOT_NO;
  if (admin.role !== 'full') return 'Only full admins can do this.';
  if (!prop) return 'Proposal not found.';
  // 2.88.2: a repeat says who did it and that it waits (the owner, 25 Dec 2026: no duplicate action for what is already done).
  if (prop.status !== 'proposed') return prop.status === 'accepted' ? `${prop.no} was already accepted by ${(prop.accepted && prop.accepted.by) || 'an admin'}: waiting for a second admin to confirm it.` : `${prop.no} is ${prop.status} now.`;
  if (isOwnBp(admin, touchesBps(prop))) return `${prop.no} is about your own membership. A different admin must deal with it.`;
  return '';
}
/**
 * 2.85.2 (the owner's decision of 25 Dec 2026, a third admin off sick): a SUPER admin may be B even though Claude works for them, and is
 * held responsible for it. It lifts only that one rule: B is still never A, never who recorded or added what it corrects, never about
 * their own membership, still opens the slip and the bank line first; the caps and the switch hold. B types why (at least 10 letters)
 * and ticks "I confirm this myself and am responsible for it". It is kept on the proposal (confirmed.override) and in the log.
 */
export const OVERRIDE_MIN = 10;
export const OVERRIDE_TICK = 'I confirm this myself and am responsible for it';
/** The activity log's action for such a confirm. */
export const overrideAction = (name) => `Confirmed by super admin ${name} as second admin (held responsible)`;
/** 9 or more digits in a row, also with spaces, dots, commas or dashes between them: a cellphone, ID or account number. 2.88.7: kept
 * here (approvals.js uses this one) so every reason given as the admin Claude works for is held to it in overrideBlock. */
export const longNumber = (s) => /\d{9,}/.test(String(s == null ? '' : s).replace(/(\d)[\s.,-]+(?=\d)/g, '$1'));
/** 2.88.7: the words when a reason holds one (the same on the page, propwait.js). */
export const OVERRIDE_LONG = 'The reason may not hold a cellphone, ID or account number (9 or more digits).';
/**
 * Why this admin may not confirm as the super admin Claude works for, or ''. ov: { why, own } as sent; the reason in plain letters.
 * 2.88.7 (the security review of #347): the reason goes in the log and on the record, so it never holds a cellphone, ID or account
 * number, on every route (a proposal's card, Approvals' batch, a top-up in To do); before, only the batch checked it.
 */
export function overrideBlock(admin, ov) {
  if (!admin || admin.robot) return ROBOT_NO;
  if (!admin.super) return 'Only a super admin can confirm as the admin Claude works for.';
  const why = String((ov && ov.why) || '').replace(/\s+/g, ' ').trim();
  if ((why.match(/[A-Za-z]/g) || []).length < OVERRIDE_MIN) return `Say why you confirm it yourself, in at least ${OVERRIDE_MIN} letters (it is kept in the log).`;
  if (!(ov && ov.own === true)) return `Tick "${OVERRIDE_TICK}".`;
  if (longNumber(why)) return OVERRIDE_LONG;
  return '';
}
/**
 * 2.88.6 (the owner's decision of 25 Dec 2026, "yes build the batch confirm with one reason"; it changes 2.85.2's "one at a time" for
 * this case only): in Approvals a super admin Claude works for may confirm several accepted proposals with ONE reason and ONE tick. Each
 * row is still checked on its own (confirmBlock with override only where that one rule stops them), keeps the reason, own and the
 * batch's id (confirmed.override), and has its own log line; the batch has one more line with its Q numbers. At most this many rows in
 * one call (the inbox's 25 in all, approvals.js RECORDS_MAX); there is no daily limit beyond the caps (the R500, the R2,000 a day).
 */
export const OVERRIDE_BATCH_MAX = 25;
/**
 * A batch's id: "OV-", the time, 4 random letters and a signature. It ties the rows of one confirm together, across the calls of one run.
 * 2.88.7 (the security review of #347): before, any id of the right shape sent back by a page was kept, so a page could put its rows in
 * another admin's batch or make one up. Now the server signs what it issues (HMAC-SHA256 with the server's signing key, over the
 * society, the admin's email, the time and the random letters) and keeps a sent id only when it is its own signature for this admin and
 * at most BATCH_TTL old; anything else gets a new id.
 */
export const BATCH_RE = /^OV-([0-9a-z]{6,12})-([0-9a-f]{4})-([0-9a-f]{16})$/;
/** How long an issued id may be sent back: one run of batches (stops for time included) takes a few minutes. */
export const BATCH_TTL = 15 * 60e3;
const te = new TextEncoder();
/** The signature: 16 hex of HMAC-SHA256(key, "ovbatch|society|email|time|random"). The "ovbatch|" start keeps it apart from any other use of the key. */
async function batchSig(key, sid, email, t36, rnd) {
  const k = await crypto.subtle.importKey('raw', te.encode(String(key)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, te.encode(`ovbatch|${sid}|${low(email)}|${t36}|${rnd}`)));
  return Array.from(sig.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}
const randHex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
/** A new batch id for this admin (key: the server's signing key; without one, a throwaway key, so the id is never kept). */
export async function newBatchId(key, sid, email, now = Date.now()) {
  const t36 = Math.floor(now).toString(36), rnd = randHex(2);
  return `OV-${t36}-${rnd}-${await batchSig(key || randHex(32), sid, email, t36, rnd)}`;
}
/** Did the server issue this id to this admin in this society, less than BATCH_TTL ago? Never without a key. */
export async function batchIssued(id, key, sid, email, now = Date.now()) {
  const m = BATCH_RE.exec(String(id || ''));
  if (!m || !key || !low(email)) return false;
  const age = now - parseInt(m[1], 36);
  if (!(age >= -60e3 && age < BATCH_TTL)) return false; // a minute's leeway between the server's machines
  const want = await batchSig(key, sid, email, m[1], m[2]);
  let d = want.length ^ m[3].length;
  for (let i = 0; i < want.length; i++) d |= want.charCodeAt(i) ^ m[3].charCodeAt(i); // the same time whatever is wrong
  return d === 0;
}
/** The log line for the whole batch (Q numbers only, never a name, a BP number or the reason, which each row's own line keeps). */
export const batchLogText = (batch, nos) => `${batch}: ${nos.length} confirmed with one reason as the admin Claude works for: ${nos.join(', ')}`;
/** May this admin confirm only because Claude works for them, as a super admin with a reason? The list shows the reason box then. */
export const mayOverride = (prop, admin, ctx = {}) => !!admin && !!admin.super && !!confirmBlock(prop, admin, ctx) && !confirmBlock(prop, admin, { ...ctx, override: true });

/**
 * Why this admin may not confirm (B) this proposal, or ''. ctx: { bosses: emails of the admins Claude works for (when it was made and
 * now), recorders: emails of who recorded or added the entry being corrected, recorderNames: their names when only a name was kept (credit
 * added by hand, 2.85.0), needSlip: the slip must be opened too, override: a super admin Claude works for confirms with a reason
 * (2.85.2, overrideBlock checked it) }.
 * 2.89.0: a super admin who confirms alone while the setting is on (admin.alone, alone.js) passes the three rules about who (accepted it,
 * Claude works for them, recorded it). Never their own membership, nor opening the slip and the bank line first.
 */
export function confirmBlock(prop, admin, { bosses = [], recorders = [], recorderNames = [], needSlip = false, needFrom = false, override = false } = {}) {
  if (!admin || admin.robot) return ROBOT_NO;
  if (admin.role !== 'full') return 'Only full admins can do this.';
  if (!prop) return 'Proposal not found.';
  if (prop.status !== 'accepted') return prop.status === 'proposed' ? `${prop.no} must be accepted by a full admin first.` : `${prop.no} is ${prop.status} now.`;
  const me = low(admin.email);
  if (!me) return 'Only full admins can do this.';
  const alone = isAlone(admin);
  if (!alone && me === low((prop.accepted || {}).byEmail)) return `You accepted ${prop.no}. A different full admin must confirm it.`;
  // 2.85.2: a super admin may pass this one rule with a reason, held responsible (overrideBlock); nobody passes any other.
  if (!alone && bosses.map(low).includes(me) && !(override && admin.super)) return `Claude works for you, so you can accept its proposals but never confirm them. A different full admin confirms ${prop.no}.`;
  // 2.85.0: credit added by hand keeps only the admin's name (not an email): a name that is the same counts too.
  const myName = low(admin.name).trim();
  if (!alone && (recorders.map(low).includes(me) || (myName && recorderNames.map((n) => low(n).trim()).includes(myName)))) return `You recorded or added what ${prop.no} corrects. A different full admin must confirm it.`;
  if (isOwnBp(admin, touchesBps(prop))) return `${prop.no} is about your own membership. A different admin must confirm it.`;
  const o = openedBy(prop, me);
  // 2.86.0 (moveToLine): a move has two bank lines, the one it is on (change.fromKey) and its own: B opens both.
  const from = needFrom || !!((prop.change || {}).fromKey);
  // 2.88.0 (declinePending): a proposal may have no bank line (needLine false, kept on it) and may need the bank statement of its days
  // opened (needStatement: "no money in the bank"). Every other proposal has its line, as before.
  // 2.108.0 (pairCorrection): only money added by hand with no bank line: opening it shows each one.
  const line = prop.needLine !== false, stmt = !!prop.needStatement, own = !!(prop.change || {}).lineKey || !((prop.change || {}).entries || []).length;
  if ((line && !o.line) || (needSlip && !o.slip) || (from && !o.from) || (stmt && !o.statement)) {
    return `Open ${[needSlip ? 'the slip' : '', from ? 'both bank lines' : line ? (own ? 'the bank line' : 'it') : '', stmt ? 'the bank statement' : ''].filter(Boolean).join(' and ')} on the card first.`;
  }
  return '';
}
/** What this admin opened on the card: { slip, line, from, statement } (true once each was opened, server's record; from: a move's old bank line; statement: 2.88.0). */
export function openedBy(prop, email) {
  const o = ((prop && prop.opened) || []).find((x) => x && low(x.email) === low(email)) || {};
  return { slip: !!o.slip, line: !!o.line, from: !!o.from, statement: !!o.statement };
}

/**
 * 2.88.5 (the owner's decision of 25 Dec 2026, "yes build the warning"): who could confirm (B) this proposal once aEmail has accepted it
 * (A), by confirmBlock's rules about WHO confirms, never what they opened: not A, not the admin Claude works for (unless a super admin's
 * override), not who recorded or added what it corrects, not about their own membership. The owner accepted 17 proposals about payments
 * the second admin recorded, and only the third admin could confirm them; nothing said so before he accepted.
 * admins: the society's admin records (read once a call); only full admins count, and not one marked active: false, nor (2.88.9) one a
 * super admin marked away until a day not yet past (awayNow). ctx: { bosses, recorders, recorderNames, now } as for confirmBlock.
 * -> { confirmers: how many other full admins could confirm it, onlyOverride: nobody could, but a super admin could with the override
 * (with a reason; 2.88.6: also several with one reason in Approvals), overridable (2.88.8, only when true): a super admin who is not A
 * and did not record it could confirm it with the override, whatever the count }. Numbers and flags only: never who.
 * 2.89.0: ctx.aloneOn (the setting "Super admin confirms alone" is on): every super admin who may confirm alone (alone.js mayAlone) counts, A too, unless it is about their own
 * membership; self (only when true): A can confirm it alone after accepting it.
 */
export function confirmersOf(prop, admins, aEmail, ctx = {}) {
  const a = low(aEmail), now = Number.isFinite(ctx.now) ? ctx.now : Date.now();
  const sole = (x) => mayAlone({ superAlone: { on: ctx.aloneOn === true } }, x); // 2.89.0: the same rule asAdmin uses (alone.js)
  const people = (admins || []).filter((x) => x && x.role === 'full' && x.active !== false && x.email && (low(x.email) !== a || sole(x)) && !awayNow(x, now))
    .map((x) => ({ email: low(x.email), name: String(x.name || x.email), role: 'full', super: x.super === true, bp: x.bp || '', hadBp: x.hadBp || [], ...(sole(x) ? { alone: true } : {}) }));
  // As if each of them had opened everything: only who they are counts here (the page asks them to open it).
  const p = { ...(prop || {}), status: 'accepted', accepted: { ...((prop || {}).accepted || {}), byEmail: a },
    opened: people.map((x) => ({ email: x.email, slip: true, line: true, from: true, statement: true })) };
  const c = { bosses: ctx.bosses || [], recorders: ctx.recorders || [], recorderNames: ctx.recorderNames || [] };
  let confirmers = 0, override = false, self = false;
  for (const x of people) {
    if (!confirmBlock(p, x, c)) { confirmers += 1; if (x.email === a) self = true; }
    else if (x.super && !confirmBlock(p, x, { ...c, override: true })) override = true;
  }
  return { confirmers, onlyOverride: confirmers === 0 && override, ...(override ? { overridable: true } : {}), ...(self ? { self: true } : {}) };
}

/* ---------------- 2.88.9: an admin marked away, and taking back an accept ---------------- */
// 26 Dec 2026, 07:07 UTC: the owner accepted Q-0150 to Q-0167 himself, about payments the second admin recorded. Then only the third
// admin could confirm them, and he is away for days; the warning was amber ("Only one other admin can confirm this") because he counted.
// It was the second time. His only way out was to turn each one down on its card and have Claude propose it again.

/** A super admin marks a full admin away until a day at most this many days ahead (admins/{email}.away: { until, by, at }). */
export const AWAY_MAX_DAYS = 30;
const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/**
 * Is this admin marked away now? Until the end of the South African day away.until (a yyyy-mm-dd date); from the day after, the mark
 * counts for nothing (it ends by itself; nothing needs to clear it). It is only a count (confirmersOf and the stuck rule): an admin
 * marked away still signs in and does everything as before.
 */
export function awayNow(a, now = Date.now()) {
  const u = String((a && a.away && a.away.until) || '');
  return DAY_RE.test(u) && saDay(now) <= u;
}
/** The yyyy-mm-dd day n days after this one. */
const plusDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/**
 * The day an admin is marked away until, as a super admin sent it: { until } or { error } (pure). A real date, today (South African) or
 * later, and at most AWAY_MAX_DAYS days ahead.
 */
export function cleanAwayUntil(v, now = Date.now()) {
  const u = String(v == null ? '' : v).trim();
  if (!DAY_RE.test(u) || saDay(Date.parse(`${u}T12:00:00Z`) || 0) !== u) return { error: 'Choose the day they are back (a date).' };
  const today = saDay(now), last = plusDays(today, AWAY_MAX_DAYS);
  if (u < today) return { error: 'That day is past. Choose today or a later day.' };
  if (u > last) return { error: `At most ${AWAY_MAX_DAYS} days ahead (until ${last}). Mark them away again later if they are still away.` };
  return { until: u };
}

/** The activity log's action when an accept is taken back. */
export const UNACCEPT_ACTION = 'Took back their accept';
/** How many take-backs a proposal keeps (unaccepted: [{ at, byEmail }]): never sent to a page or to Claude, only counted. */
export const UNACCEPT_KEEP = 10;
/**
 * Who may take back this accept now: 'own' (the admin who accepted it), 'super' (another super admin, with a reason) or ''. Only one of
 * Claude's proposals that is accepted, not a put-back (its asker accepted it by asking: Not right turns it down).
 */
export function unacceptWho(prop, admin) {
  if (!admin || admin.robot || admin.role !== 'full' || !prop || prop.status !== 'accepted' || prop.kind === 'putBack') return '';
  const me = low(admin.email), a = low((prop.accepted || {}).byEmail);
  if (me && a && me === a) return 'own';
  return admin.super ? 'super' : '';
}
/**
 * Why this admin may not take back the accept of this proposal (back to proposed, so any full admin may accept it again), or ''. The
 * robot never; only while it is accepted (not running, confirmed, asked or turned down); the admin who accepted it; or a super admin,
 * with a reason (at least OVERRIDE_MIN letters, never a cellphone, ID or account number: it goes in the log).
 */
export function unacceptBlock(prop, admin, why = '') {
  if (!admin || admin.robot) return ROBOT_NO;
  if (admin.role !== 'full') return 'Only full admins can do this.';
  if (!prop) return 'Proposal not found.';
  // 2.93.0, the review of #366: also a kind a person asked (amountDown): once taken back nobody could accept it again (acceptOne refuses
  // every person kind), so it would hold its payment. The asker withdraws it by turning it down.
  if (prop.kind === 'putBack' || (kindOf(prop.kind) || {}).person) return `${prop.no} was accepted by the admin who asked for it. Turn it down (Not right) instead.`;
  if (prop.status !== 'accepted') {
    if (prop.status === 'proposed') return `${prop.no} was already taken back: it waits to be accepted.`;
    return prop.status === 'running' ? `${prop.no} is being confirmed now.` : `${prop.no} is ${prop.status} now.`;
  }
  const who = unacceptWho(prop, admin);
  if (who === 'own') return '';
  if (who !== 'super') return `Only the admin who accepted ${prop.no}, or a super admin with a reason, can take the accept back.`;
  const w = String(why || '').replace(/\s+/g, ' ').trim();
  if ((w.match(/[A-Za-z]/g) || []).length < OVERRIDE_MIN) return `Say why you take back another admin's accept, in at least ${OVERRIDE_MIN} letters (it is kept in the log).`;
  if (longNumber(w)) return OVERRIDE_LONG;
  return '';
}
/** What the proposal keeps of a take-back (when, and who by email; never sent to a page or to Claude: the page gets a count). */
export const unacceptedNext = (prop, admin, at) => [...(Array.isArray(prop && prop.unaccepted) ? prop.unaccepted : []), { at, byEmail: low(admin && admin.email) }].slice(-UNACCEPT_KEEP);

/* ---------------- 2.88.10: the security review of #350 (2.88.9) ---------------- */
// Since a take-back exists, a proposal can stay "accepted" while its accept changes: taken back and accepted again, by the same admin or
// another. A confirm or an opening that read the proposal before its save must not use the accept it read then: in the save it checks
// that the accept is still the same one (same admin, same time), or it changes nothing and says so.

/** The words when a proposal's accept (or its status) changed between what an admin read and the save. */
export const changedSince = (no) => `${no} changed since you opened it: its accept was taken back or it was decided. Nothing changed. Open it again.`;
/** When this proposal was accepted (ms), or 0. A take-back clears it and a new accept sets a new time. */
export const acceptedAtOf = (prop) => rules.toMs(((prop && prop.accepted) || {}).at) || 0;
/** Is the accept of `now` (read in the save) the same one as `before` (read earlier): the same admin at the same time? */
export function sameAccept(before, now) {
  const a = (before && before.accepted) || {}, b = (now && now.accepted) || {};
  return acceptedAtOf(before) === acceptedAtOf(now) && low(a.byEmail) === low(b.byEmail);
}
/**
 * May an opening (adminProposalOpen) of the proposal read as `before` be kept on the record as it is in the save (`now`)? '' or why.
 * It must still wait (WAITING; or still be the top-up it asked, 'asked', which B opens in To do). An opening made while it was accepted
 * is for B: it is kept only for that same accept (a take-back clears the openings; one in flight must not land after it).
 */
export function openKeepBlock(before, now, at = Date.now()) {
  if (!now) return 'Proposal not found.';
  const no = (before && before.no) || now.no, was = String((before && before.status) || ''), is = statusNow(now, at);
  if (was === 'asked') return is === 'asked' ? '' : changedSince(no);
  if (!WAITING.includes(is)) return changedSince(no);
  if (was === 'accepted' && (is !== 'accepted' || !sameAccept(before, now))) return changedSince(no);
  return '';
}

/* ---------------- the switch ---------------- */

/**
 * Are Claude's proposals on, and this kind? sw: private/proposals { on, kinds: { [kind]: { on } } }. Off unless a super admin switched it on.
 * 2.85.0: a kind registered with defaultOff (the bank-line tools) is off until a super admin switches that kind on too.
 */
export const switchedOn = (sw, kind = '') => {
  if (!(sw && sw.on === true)) return false;
  const k = kind && sw.kinds ? sw.kinds[kind] : null;
  if (kind && (kindOf(kind) || {}).defaultOff) return !!(k && k.on === true);
  return !(k && k.on === false);
};
/**
 * 2.91.7, the review of #360: may one already made be accepted or confirmed now? A stopNew kind (declinePending, bookBankLine) can no
 * longer be switched, so its own switch is never read for one made before (an old one would be frozen for good otherwise): only the
 * main switch counts. Every other kind: as switchedOn. kindFor: the kind for offText.
 */
export const decideOn = (sw, kind) => ((kindOf(kind) || {}).stopNew ? switchedOn(sw) : switchedOn(sw, kind));
export const kindFor = (kind) => ((kindOf(kind) || {}).stopNew ? '' : kind);
export const offText = (sw, kind = '') => (!(sw && sw.on === true) ? "Claude's proposals are switched off. Waiting ones stay as they are until a super admin switches them on."
  : `Claude's proposals of this kind are switched off${((sw.kinds || {})[kind] || {}).auto ? ' by themselves (too many put back or turned down as wrong)' : ''}. Waiting ones stay as they are.`);

/**
 * Should this kind switch itself off? list: its proposals (any status), puts: the put-backs confirmed. In the last AUTO_DAYS: AUTO_PUT_BACKS
 * or more of its changes were put back, or more than AUTO_WRONG of those decided (confirmed or turned down) were turned down as wrong.
 * Returns the reason, or ''.
 */
export function autoOff(list, puts = [], now = Date.now()) {
  const recent = (t) => t && now - t <= AUTO_DAYS * DAY;
  const back = (puts || []).filter((p) => p && p.status === 'confirmed' && recent(rules.toMs((p.confirmed || {}).at))).length;
  if (back >= AUTO_PUT_BACKS) return `${back} of its changes were put back in ${AUTO_DAYS} days`;
  // The re-review of #327: a top-up asked (decided by the admin who accepted it) counts as decided; one rejected in To do reads rejected.
  const decided = (list || []).filter((p) => p && ((p.status === 'confirmed' && recent(rules.toMs((p.confirmed || {}).at))) || (p.status === 'asked' && recent(rules.toMs((p.asked || {}).at)))
    || (p.status === 'rejected' && recent(rules.toMs((p.rejected || {}).at)))));
  const wrong = decided.filter((p) => p.status === 'rejected' && (p.rejected || {}).chip === 'wrong').length;
  if (decided.length && wrong / decided.length > AUTO_WRONG) return `${wrong} of ${decided.length} decided in ${AUTO_DAYS} days were turned down as wrong`;
  return '';
}

/* ---------------- owing more ---------------- */

/**
 * Why a change that makes this member owe more may not be made now, or ''. requests: the member's support requests. Never while their
 * family has an open support request or in the 30 days after a death (pledge.js mourning, quiet Home), never in their first 7 days on hold.
 */
export function oweMoreBlock(member, requests = [], now = Date.now()) {
  if (!member) return 'Member not found.';
  if (mourning(member, requests, now)) return `${member.bp}'s family is dealing with a death, so nothing may make them owe more now. Fix it by hand later.`;
  const since = rules.toMs((member.onHold || {}).since);
  if (member.onHold && since && now - since < HOLD_FIRST_DAYS * DAY) return `${member.bp} is in the first ${HOLD_FIRST_DAYS} days on hold, so nothing may make them owe more now.`;
  return '';
}

/**
 * Why these contributions may not be owed again by a proposal, or '' (setAmount, and undoCounted since 2.105.0). ids: the contributions;
 * calls: every one; callRequests: their support requests. Never while oweMoreBlock says so, never a closed one or one past its due time
 * (a hold would start on a day already past), and never one whose family was already paid from it.
 */
export function owedAgainBlock(member, ids, { calls = [], requests = [], callRequests = [], now = Date.now() } = {}) {
  const why = oweMoreBlock(member, requests, now);
  if (why) return why;
  const byId = Object.fromEntries((calls || []).map((c) => [c.id, c]));
  for (const id of ids) {
    const c = byId[id];
    if (!c || c.open === false) return `${id} is closed`;
    const due = rules.memberDue(member, c);
    if (!due || due <= now) return `${id} is past its due time, so owing it again would put support on hold for days already past`;
    if ((callRequests || []).some((r) => r && r.callId === id && (r.status === 'paid' || (Array.isArray(r.parts) && r.parts.some((x) => x && Number(x.amount) > 0))))) return `the family for ${id} was already paid`;
  }
  return '';
}

/* ---------------- setAmount: a confirmed payment set to its real amount ---------------- */

const LINE_KEY = /^L[0-9a-f]{16}$/;
const PAY_NO = /^P-\d{4,6}$/;
const round = (p) => { const n = Math.floor(Number(p && p.round)); return n > 1 ? n : 1; };
/** What the amount changes of this round add up to (as ledger.setTotal, kept here so the rules need no ledger). */
const setTotalOf = (p) => c2(((p && p.amountSets) || []).filter((x) => x && x.entry && (Math.floor(Number(x.round)) > 1 ? Math.floor(Number(x.round)) : 1) === round(p)).reduce((t, x) => t + Number(x.change || 0), 0));

/** Claude's proposal of this kind, cleaned: { payNo, to, lineKey, read, reason } or { error }. */
export function cleanSetAmount(x) {
  const r = x || {};
  const payNo = String(r.payNo || ''), lineKey = String(r.lineKey || ''), to = c2(r.to), read = c2(r.read);
  if (!PAY_NO.test(payNo)) return { error: 'payNo must be a payment number like P-0101.' };
  if (!LINE_KEY.test(lineKey)) return { error: `${payNo}: lineKey must be the key of the bank line tied to it (L and 16 letters or digits).` };
  if (!(to > 0 && to < 100000)) return { error: `${payNo}: "to" must be the real amount, more than R0.` };
  if (read !== to) return { error: `${payNo}: your own read of the slip or line ("read") must be the same as "to".` };
  const why = cleanReason(r.reason);
  if (why.error) return { error: `${payNo}: ${why.error}` };
  return { payNo, to, lineKey, read, reason: why.reason };
}

/**
 * What a proposal keeps of the payment when it is made, to see later whether it changed (out of date). 2.83.0 top-ups too (the review
 * of #327): a top-up asked or confirmed after Claude proposed makes it out of date.
 */
export const paySnapshot = (p) => ({ amount: c2(p && p.amount), status: String((p && p.status) || ''), round: round(p), credit: c2(((p && p.applied) || {}).credit), sets: ((p && p.amountSets) || []).length, file: String((p && p.fileHash) || (p && p.file) || ''),
  topUpOf: String((p && p.topUpOf) || ''), topUps: ((p && p.topUps) || []).length, topUpOpen: String((p && p.topUpOpen) || ''),
  // 2.88.0, the security review of #340: the paid date and when it reached the app (a turned-down payment's days are its evidence).
  paidOn: String((p && p.paidOn) || ''), receivedAt: rules.toMs(p && p.receivedAt) || 0 });
/** What changed in the payment since the snapshot, in a few words, or ''. */
export function snapshotDiff(before, p) {
  const now = paySnapshot(p), b = before || {};
  const what = [];
  if (b.status !== now.status) what.push(`it is ${now.status || 'gone'} now`);
  if (b.round !== now.round) what.push('it was undone and checked again');
  if (c2(b.amount) !== now.amount) what.push(`its amount is ${rand(now.amount)} now`);
  if (c2(b.credit) !== now.credit) what.push('what it paid changed');
  if (Number(b.sets || 0) !== now.sets) what.push('its amount was changed meanwhile');
  if (String(b.file || '') !== now.file) what.push('its proof changed');
  // Snapshots made before 2.88.0 have no paidOn or receivedAt: those are not compared.
  if ('paidOn' in b && (String(b.paidOn || '') !== now.paidOn || Number(b.receivedAt || 0) !== now.receivedAt)) what.push('its paid date or arrival changed');
  if (String(b.topUpOf || '') !== now.topUpOf || Number(b.topUps || 0) !== now.topUps || String(b.topUpOpen || '') !== now.topUpOpen) what.push('a top-up was asked or made meanwhile');
  return what.join(', ');
}

/**
 * The slip as read: does it show this amount? (the review of #327: never Claude's read alone.) Every read there is must agree: the
 * phone's read when the slip was sent (proofRead) must include the amount, and Claude's stored read (when it was sure) must be it. With a
 * slip, at least one read; and Claude's alone is not enough when the phone read something else. Without a slip: true (the payment's only
 * bank line is then the evidence, oneLine).
 */
export function slipShows(p, amount) {
  if (!hasSlip(p)) return true;
  const a = c2(amount), rr = p.robotRead;
  const robot = rr && Number(rr.amount) > 0 && ['high', 'medium'].includes(rr.confidence) ? c2(rr.amount) : null;
  const phone = ((p.proofRead || {}).amounts || []).map(c2).filter((v) => v > 0);
  if (robot != null && robot !== a) return false;
  if (phone.length && !phone.includes(a)) return false;
  return robot != null || phone.length > 0;
}

/**
 * Is this bank line the payment's only bank record, tied to it alone, for exactly this amount? ties: every record naming the payment
 * (topup.js tiesOf: statement lines and deposits, each saved bank line once, 2.84.1); loose: its records that are no saved bank line.
 * The review of #327: a payment split over two lines (R100 and R50) must never be "set" to one of them. Returns '' or why not.
 */
export function oneLine(no, key, to, ties = [], loose = []) {
  const list = ties || [];
  // 2.84.1: a record that is no saved bank line may be this money or another: fixed by hand.
  if ((loose || []).length) return `${no} has a bank record that is not a line of a saved bank statement`;
  if (list.length !== 1) return list.length ? `${no} has ${list.length} bank records, not one` : `${no} has no bank line tied to it`;
  const t = list[0];
  if (t.key !== key) return `${no} is tied to a different bank line`;
  if (t.nos.length !== 1 || t.nos[0] !== no) return `bank line ${String(key).slice(0, 7)} is not tied to ${no} alone`;
  if (c2(t.amount) !== c2(to)) return `bank line ${String(key).slice(0, 7)} is tied as ${rand(t.amount)}, not ${rand(to)}`;
  return '';
}

/**
 * Set a confirmed payment to its real amount: the plan, checked (pure). facts: { p, member, line: bankLines/{key}, ties: every bank record naming it (topup.js tiesOf), payEntry: its own ledger entry, calls:
 * every contribution, requests: the member's support requests, callRequests: the requests of contributions it would make owed again, levy,
 * now, boss: BP number of the admin Claude works for }.
 * Returns { state: 'ok', diff, took, credit, calls, unpay, back, backAmount, part, partBeforeCredit, parts } or { state: 'stale' | 'hand', why }.
 * stale: the payment is not what it was when Claude proposed it; hand: it cannot be done this way (an admin fixes it by hand).
 */
export function setAmountPlan(prop, facts = {}) {
  const { p, member, line, ties = [], loose = [], payEntry = null, calls = [], requests = [], callRequests = [], levy = 0, now = Date.now(), boss = '' } = facts;
  const t = (prop && prop.target) || {}, ch = (prop && prop.change) || {};
  const hand = (why) => ({ state: 'hand', why }), stale = (why) => ({ state: 'stale', why });
  if (!p) return stale(`${t.payNo} was not found`);
  if (!member || member.status !== 'active') return hand(`${(member && member.bp) || t.bp} is not an active member`);
  const moved = snapshotDiff(prop.before, p);
  if (moved) return stale(`${p.no} changed since ${prop.kind === 'amountDown' ? 'this was asked' : 'Claude proposed this'}: ${moved}`); // 2.93.0: amountDown, a person asked it
  if (p.status !== 'confirmed') return stale(`${p.no} is ${p.status} now`);
  if (boss && String(p.bp).toUpperCase() === String(boss).toUpperCase()) return hand(`${p.no} is the membership of the admin Claude works for`);
  const from = c2(p.amount), to = c2(ch.to), diff = c2(from - to);
  if (to >= from) return hand(`${rand(to)} is not less than ${rand(from)}: more money is a top-up, its own payment`);
  if (diff > CAP_EACH) return hand(`${rand(diff)} is more than ${rand(CAP_EACH)}, the most one proposal may change`);
  const ap = p.applied;
  if (!ap) return hand(`${p.no} was confirmed before the app kept where its money went`);
  if (rules.helpsGiven(p).length || p.boost || (p.helps || []).length || p.early || (p.earlyDone && Number(p.earlyDone.kept) > 0) || ap.early) return hand(`${p.no} gave help to finish or early help`);
  if (diff > c2(ap.credit) + 0.004) return hand(`only ${rand(c2(ap.credit))} of ${p.no} became money paid ahead; taking off ${rand(diff)} would change what it paid`);
  if (!line) return hand(`bank line ${String(ch.lineKey || '').slice(0, 7)} is not saved`);
  if (c2(line.in) !== to || c2(line.out) > 0) return hand(`bank line ${String(line.key || '').slice(0, 7)} is ${rand(c2(line.in))}, not ${rand(to)}`);
  const alone = oneLine(p.no, ch.lineKey, to, ties, loose);
  if (alone) return hand(alone);
  // 2.83.0 (the review of #327): a payment with a top-up, or a top-up, is fixed by hand; and one put back before is never set again.
  if (p.topUpOf) return hand(`${p.no} is a top-up of ${p.topUpOf}`);
  if ((p.topUps || []).length || p.topUpOpen) return hand(`${p.no} has a top-up (${[...(p.topUps || []), p.topUpOpen].filter(Boolean).join(', ')})`);
  if ((p.amountSets || []).some((x) => x && x.putBackOf)) return hand(`a change of ${p.no} was put back before`);
  // Its own ledger entry must be there and hold what it was before any change (the review of #327).
  if (!payEntry) return hand(`the ledger entry of ${p.no} is missing`);
  if (c2(payEntry.amount) !== c2(from - setTotalOf(p))) return hand(`the ledger entry of ${p.no} does not match it`);
  if (!slipShows(p, to)) return hand(`the slip of ${p.no} was not read as ${rand(to)}`);
  // The difference comes off money paid ahead first (undoPlan's rule: what credit already paid comes back from the newest open
  // contribution it paid, so that one is owed again).
  const u = rules.undoPlan(member, { no: p.no, status: 'confirmed', applied: { paid: [], credit: diff, short: {} } }, calls, levy, []);
  if (u.error) return hand(u.error);
  if (u.unpay.length) {
    const why = owedAgainBlock(member, u.unpay, { calls, requests, callRequests, now });
    if (why) return hand(why);
    const copy = { ...member, holds: Array.isArray(member.holds) ? member.holds.slice() : member.holds, ...(member.onHold ? { onHold: { ...member.onHold } } : {}) };
    if (rules.holdBack(copy, u.unpay, p.no).length) return hand('a hold that ended would start again on a day already past');
  }
  // The ledger parts the difference comes off: what was more than due first (extra), then money paid ahead.
  const ps = ap.parts || {}, fromExtra = c2(Math.min(diff, Math.max(0, Number(ps.extra || 0)))), fromAhead = c2(diff - fromExtra);
  return { state: 'ok', diff, from, to, took: u.took, credit: u.credit, calls: u.calls, unpay: u.unpay, back: u.back, backAmount: u.backAmount, part: u.part, partBeforeCredit: u.partBeforeCredit,
    parts: { reg: 0, contrib: 0, ahead: c2(0 - fromAhead), extra: c2(0 - fromExtra) } };
}

/**
 * The member as this plan leaves them: money paid ahead first; a contribution credit paid is owed again, as an undo does it. The one
 * place it is written: the save uses it (adminproposals.applySetAmount) and what the admin is shown before (propeffect.js). Changes m.
 */
export function setAmountMember(m, plan) {
  m.calls = plan.calls; m.credit = plan.credit;
  if (Object.keys(plan.part || {}).length) m.part = plan.part; else delete m.part;
  if (Object.keys(plan.partBeforeCredit || {}).length) m.partBeforeCredit = plan.partBeforeCredit; else delete m.partBeforeCredit;
  return m;
}

/**
 * Putting a setAmount change back (pure): the payment must still be confirmed in the same round, with that change as its last one. facts:
 * { p, orig: the confirmed proposal }. Returns { state: 'ok', set, back } or { state: 'stale' | 'hand', why }.
 */
export function putBackPlan(orig, { p } = {}) {
  if (!p) return { state: 'stale', why: 'the payment was not found' };
  if (p.status !== 'confirmed') return { state: 'stale', why: `${p.no} is ${p.status} now` };
  const sets = (p.amountSets || []).filter((s) => s && s.round === round(p));
  const last = sets[sets.length - 1];
  if (!last || last.prop !== orig.no) return { state: 'stale', why: `${p.no} was changed again after ${orig.no}` };
  return { state: 'ok', set: last, back: c2(-Number(last.change || 0)) };
}

/** On the member's page: did this payment's amount change in this round (and is it not back as it was)? */
export const amountCorrected = (p) => Math.abs((Array.isArray(p && p.amountSets) ? p.amountSets : []).filter((s) => s && (Math.floor(Number(s.round)) > 1 ? Math.floor(Number(s.round)) : 1) === round(p)).reduce((t, s) => t + Number(s.change || 0), 0)) >= 0.005;

/** A proposal in one line for the log and the cards: numbers only, never a name. */
export function propWords(prop) {
  const t = prop.target || {}, ch = prop.change || {};
  if (prop.kind === 'setAmount' || prop.kind === 'amountDown') return `${t.payNo} ${t.bp}: ${rand(ch.from)} to ${rand(ch.to)} (bank line ${String(ch.lineKey || '').slice(0, 7)})`; // 2.93.0: amountDown, a person's
  if (prop.kind === 'putBack' && !prop.ofKind) return `put back ${prop.of}: ${t.payNo} ${t.bp} ${rand(ch.from)} to ${rand(ch.to)}`;
  // 2.91.7: topUp, undoInsideCopy and untieSecondLine are retired (none was made); their words stay so an old record would still read.
  if (prop.kind === 'topUp') return `${t.payNo} ${t.bp}: top-up of ${rand(Math.abs(Number(ch.diff || 0)))} to ${rand(ch.to)} (bank line ${String(ch.lineKey || '').slice(0, 7)})`;
  // 2.85.0, the bank-line tools: numbers only.
  const line = `bank line ${String(ch.lineKey || '').slice(0, 7)}`;
  if (prop.kind === 'removeCopy') return `${t.payNo} ${t.bp}: ${rand(ch.amount)} waiting, a copy of ${/^P-/.test(String(ch.copyOf || '')) ? ch.copyOf : `money added by hand on ${ch.day || ''}`.trim()} (${line})`;
  if (prop.kind === 'tieHandMoney') return `${t.bp}: ${rand(ch.amount)} added by hand on ${ch.day || ''} tied to ${line}`;
  if (prop.kind === 'setMethod') return `${t.payNo} ${t.bp}: ${ch.was || 'Cash to an admin'} to ${ch.method} (${line})`;
  // 2.86.0: a payment moved from the bank line it is on to its own.
  if (prop.kind === 'moveToLine') return `${t.payNo} ${t.bp}: ${rand(ch.amount)} moved from bank line ${String(ch.fromKey || '').slice(0, 7)}${ch.fromD ? ` (${ch.fromD})` : ''} to ${line}${ch.toD ? ` (${ch.toD})` : ''}`;
  // 2.88.0: the by-hand fixes.
  if (prop.kind === 'declinePending') return `${t.payNo} ${t.bp}: ${rand(ch.amount)} waiting, turned down: ${{ test: 'a bank test', copy: `a copy of ${ch.copyOf}`, bank: 'no money in the bank', someone: "another member's money" }[ch.code] || ch.code}${ch.lineKey ? ` (${line})` : ''}`;
  if (prop.kind === 'bookBankLine') return `${line}${ch.d ? ` (${ch.d})` : ''}: ${rand(ch.amount)} ${ch.dir === 'out' ? 'out' : 'in'} booked as ${ch.reasonCode === 'interest' ? 'bank interest' : 'bank charges'}`;
  // 2.88.1: more by-hand fixes.
  if (prop.kind === 'undoInsideCopy') return `${t.payNo} ${t.bp}: ${rand(ch.amount)} undone, its money is inside ${ch.copyOf} (${rand(ch.qAmount)} on ${line}${ch.d ? `, ${ch.d}` : ''})`;
  if (prop.kind === 'untieSecondLine') return `${t.payNo} ${t.bp}: ${rand(ch.amount)} taken off bank line ${String(ch.fromKey || '').slice(0, 7)}${ch.fromD ? ` (${ch.fromD})` : ''}, kept on ${line}${ch.toD ? ` (${ch.toD})` : ''}`;
  if (prop.kind === 'setPaidDate') return `${t.payNo} ${t.bp}: paid date ${ch.was || 'none'} to ${ch.date} (${ch.lineKey ? line : 'its slip'})`;
  // 2.105.0: money counted that is not in the bank, or that is another member's; and a correction with the payments it corrects.
  if (prop.kind === 'undoCounted') return `${t.payNo} ${t.bp}: ${rand(ch.amount)} undone, ${ch.code === 'someone' ? `the money is ${(t.bps || [])[0] || 'another member'}'s (${line})` : `not in the bank (${(ch.window || {}).from || ''} to ${(ch.window || {}).to || ''})`}. It cannot be put back; the payment can be recorded again`;
  if (prop.kind === 'pairCorrection') return `${ch.no}: ${rand(ch.amount)} money out paired with ${pairedWords(ch)}, counted ${rand(ch.amount)} too high`;
  if (prop.kind === 'putBack' && prop.ofKind === 'pairCorrection') return `put back ${prop.of}: ${ch.no} apart from ${pairedWords(ch)} again`;
  if (prop.kind === 'putBack' && prop.ofKind) return `put back ${prop.of}: ${prop.ofKind} ${t.payNo || t.bp || ''}`.trim();
  return `${prop.kind} ${t.payNo || t.bp || ''}`.trim();
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.5, "Approvals says who can still confirm, before you accept" (the owner's decision of 25 Dec 2026, "yes build the warning"). The
// owner accepted 17 of Claude's proposals about payments the second admin had recorded. The admin who accepts (A), the admin Claude works
// for and who recorded what it corrects can never confirm it (B), so only the third admin could, and nothing said so before he accepted.
// The server now says, for each of Claude's proposals, how many other full admins could confirm it (confirmers) and whether only a super
// admin's override could (onlyOverride): if this admin accepts it now, or as it was accepted. Numbers only, never who. This file turns
// them into the words on the row and in the bulk Accept's question. No rule changed: the server still checks every row.
// 2.88.6 (the owner's decision of 25 Dec 2026, "yes build the batch confirm with one reason"): a super admin Claude works for confirms
// several with one reason and one tick (overrideAsk), and a stuck row (accepted; only one admin or nobody can confirm it) may be ticked
// for Turn down only (stuckOf, skipNote).
// 2.88.8 (the owner, 26 Dec 2026: three repairs the server refused, and no Dismiss): Dismiss on Claude's bank line repairs asks for one
// reason (DROP_WHY to start with, the admin can change it) and drops the row, or every repair row that cannot go ahead (dropRows).
// 2.88.9 (26 Dec 2026: the owner accepted Q-0150 to Q-0167, and only the away third admin could confirm them): the admin who accepted one
// of Claude's proposals may take the accept back (mineOf, UNACCEPT_STEP); a row of theirs nobody else can confirm says so.
// Pure (no page access): the unit tests check it.
import { longNumber } from './propwait.js';

/** The server's count, or null when it sent none (not one of Claude's proposals, or an older server). */
const countOf = (r) => (r && r.group === 'prop' && Number.isInteger(r.confirmers) && r.confirmers >= 0 ? r.confirmers : null);

/**
 * The warning on a row this admin can accept: { level: 'err' | 'warn', text } or null (two or more others can confirm it).
 *   nobody else, no override: red, let another admin accept it;
 *   nobody else but a super admin's override: amber, better to let another admin accept it;
 *   one other admin: amber.
 */
export function acceptWarn(r) {
  const n = countOf(r);
  if (n === null || !r || r.next !== 'accept' || r.tick !== 'accept') return null;
  if (r.aloneSelf === true) return null; // 2.89.0: a super admin who can confirm it alone after accepting it: it never gets stuck
  // 2.88.8: a super admin's override is a way to confirm it: amber, never red.
  if (n === 0 && !r.onlyOverride && !r.overridable) return { level: 'err', text: 'Nobody else can confirm this if you accept it. Let another admin accept it instead.' };
  if (n === 0) return { level: 'warn', text: 'Only a super admin can confirm this, with a reason, if you accept it. Better: let another admin accept it.' };
  if (n === 1) return { level: 'warn', text: 'Only one other admin can confirm this if you accept it.' };
  return null;
}

const AGAIN = 'turn it down as Not sure, so Claude can propose it again for another admin to accept.';
/** 2.88.8: the neutral notes on an accepted row that one admin, or a super admin with a reason, can still confirm. */
export const WAIT_ONE = 'Waiting for the one admin who can confirm it.';
export const WAIT_SUPER = 'Waiting for a super admin to confirm it, with a reason.';
export const WAIT_EITHER = 'Waiting for the one admin who can confirm it, or a super admin with a reason.';
/**
 * A small grey note on a row already accepted that this admin cannot confirm, when at most one admin can: '' otherwise. 2.88.8 (26 Dec
 * 2026: the second admin turned down 18 rows the owner was to confirm with the override, because "Stuck?" told her to): only a row nobody
 * can confirm, not even a super admin with the override, is stuck and says to turn it down; one admin, or the override, is a neutral
 * "Waiting for…". The admin who accepted it is never told to turn it down. "Not sure" never counts against Claude (only "Wrong record"
 * can switch a kind off), and a proposal turned down frees its payment for a new one.
 */
export function stuckNote(r) {
  const n = countOf(r);
  if (n === null || n > 1 || !r || r.next !== 'confirm' || r.tick === 'confirm') return '';
  const over = !!(r.onlyOverride || r.overridable);
  if (n === 1) return over ? WAIT_EITHER : WAIT_ONE;
  if (over) return WAIT_SUPER;
  if (r.state === 'yours') return r.tick === 'unaccept' ? YOURS_BACK : 'No other admin can confirm it now.';
  return `Stuck? No admin can confirm this now. Please ${AGAIN}`;
}

/** 2.88.9: the note on a row this admin accepted that nobody else can confirm: the way out is theirs. */
export const YOURS_BACK = 'No other admin can confirm it now. Take back your accept, so another admin can accept it.';
/** 2.88.9: the line on a row this admin accepted and may take back. */
export const UNACCEPT_STEP = 'You accepted it. To let another admin accept it instead, tick it and tap Take back my accept.';
/** 2.88.9: the rows this admin accepted and may take back ("Tick the ones you accepted"; never by "Tick all"). */
export const mineOf = (rows) => (rows || []).filter((r) => r && r.group === 'prop' && r.state === 'yours' && r.tick === 'unaccept');

/** The rows of a bulk Accept that carry a warning (only one other admin, or nobody, could confirm them). */
export const warnedOf = (rows) => (rows || []).filter((r) => !!acceptWarn(r));

/**
 * The bulk Accept's question when some of what it sends carry a warning: { title, anyway, leave, leaveNote }. k: how many carry one;
 * n: how many are sent.
 */
export function bulkWarnText(k, n) {
  const one = n === 1, rest = n - k;
  return {
    title: one ? 'This one can be confirmed by only one admin (or nobody). Accept it anyway?'
      : `${k} of these can be confirmed by only one admin (or nobody). Accept them anyway?`,
    anyway: one ? 'Accept it anyway' : `Accept all ${n} anyway`,
    leave: one ? 'Leave it out' : 'Leave those out',
    leaveNote: rest > 0 ? `Leave those out: ${k === 1 ? 'that one is' : 'they are'} unticked and the other ${rest} ${rest === 1 ? 'is' : 'are'} accepted.`
      : `Leave ${one ? 'it' : 'them'} out: ${one ? 'it is' : 'they are'} unticked and nothing is accepted.`,
  };
}

/* ---------------- 2.88.6 ---------------- */

/**
 * The Confirm's question when k of the n rows sent are confirmed by this super admin as the admin Claude works for: { title, text }.
 * One reason box and one tick for all of them (the page's askText); the rows that need no override go through as usual.
 */
export function overrideAsk(k, n) {
  if (n === 1) return { title: 'Confirm this one yourself?', text: 'You confirm it as the super admin Claude works for, held responsible for it. Your reason is kept on it.' };
  return { title: `Confirm these ${n}?`, text: `You confirm ${k} of these as the super admin Claude works for, held responsible for each. The same reason is kept on every one.` };
}
/** The rows of a group that are stuck (accepted; only one admin or nobody can confirm them) and may be ticked to turn them down. */
export const stuckOf = (rows) => (rows || []).filter((r) => r && r.stuck && r.tick === 'reject');
/** The short note when Accept or Confirm leaves out ticked stuck rows (only Turn down takes them), or ''. */
export const skipNote = (n) => (n > 0 ? `${n === 1 ? '1 stuck row was' : `${n} stuck rows were`} left out: only Turn down takes ${n === 1 ? 'it' : 'them'}.` : '');

/* ---------------- 2.88.8: dropping Claude's bank line repairs ---------------- */

/** The words the reason box starts with (the server's approvals.js DROP_WHY). The admin can change them. */
export const DROP_WHY = 'No longer needed: the bank line is already in order';
/**
 * What is wrong with the reason before the page sends it, or '' (the server's dropWhyOf checks again): as the drop on Fix the money, at
 * least 3 letters (at most 160 are kept), and never 9 or more digits in a row (a cellphone, ID or account number: it goes in the log).
 */
export function dropProblem(why) {
  const w = String(why == null ? '' : why).replace(/\s+/g, ' ').trim();
  if (w.length < 3) return 'Say why (it is kept in the log).';
  if (longNumber(w)) return 'The reason may not hold a cellphone, ID or account number (9 or more digits).';
  return '';
}
/** The repair rows that show Dismiss (they cannot go ahead as they are): one reason drops them all (sent in the usual batches). */
export const dropRows = (rows) => (rows || []).filter((r) => r && r.group === 'rep' && r.dismiss);
/** The question: { title, ok }. One row: its number; several: how many. Each is dropped in its own save, with its own log line. */
export function dropAsk(rows) {
  const n = (rows || []).length;
  if (n === 1) return { title: `Drop ${rows[0].no || 'this repair'}? It cannot go ahead as it is. Nothing about the money changes.`, ok: 'Drop' };
  return { title: `Drop these ${n} bank line repairs? None can go ahead as it is. Nothing about the money changes. The same reason is kept on each.`, ok: `Drop ${n}` };
}

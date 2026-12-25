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
// Pure (no page access): the unit tests check it.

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
  if (n === 0 && !r.onlyOverride) return { level: 'err', text: 'Nobody else can confirm this if you accept it. Let another admin accept it instead.' };
  if (n === 0) return { level: 'warn', text: 'Only a super admin can confirm this, with a reason, if you accept it. Better: let another admin accept it.' };
  if (n === 1) return { level: 'warn', text: 'Only one other admin can confirm this if you accept it.' };
  return null;
}

const AGAIN = 'turn it down as Not sure, so Claude can propose it again for another admin to accept.';
/**
 * A small note on a row already accepted that this admin cannot confirm, when only one admin or nobody can: '' otherwise. "Not sure" never
 * counts against Claude (only "Wrong record" can switch a kind off), and a proposal turned down frees its payment for a new one.
 */
export function stuckNote(r) {
  const n = countOf(r);
  if (n === null || n > 1 || !r || r.next !== 'confirm' || r.tick === 'confirm') return '';
  if (n === 1) return `Stuck? Only one admin can confirm this. If they cannot, ${AGAIN}`;
  if (r.onlyOverride) return `Stuck? Only a super admin can confirm this, with a reason. Or ${AGAIN}`;
  return `Stuck? No admin can confirm this now. Please ${AGAIN}`;
}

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

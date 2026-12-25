// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.5, "Approvals says who can still confirm, before you accept" (the owner's decision of 25 Dec 2026, "yes build the warning"). The
// owner accepted 17 of Claude's proposals about payments the second admin had recorded. The admin who accepts (A), the admin Claude works
// for and who recorded what it corrects can never confirm it (B), so only the third admin could, and nothing said so before he accepted.
// The server now says, for each of Claude's proposals, how many other full admins could confirm it (confirmers) and whether only a super
// admin's override could (onlyOverride): if this admin accepts it now, or as it was accepted. Numbers only, never who. This file turns
// them into the words on the row and in the bulk Accept's question. No rule changed: the server still checks every row.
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
  if (n === 0) return { level: 'warn', text: 'Only a super admin can confirm this, one at a time with a reason, if you accept it. Better: let another admin accept it.' };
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
  if (r.onlyOverride) return `Stuck? Only a super admin can confirm this, one at a time with a reason. Or ${AGAIN}`;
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

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.116.0: where a payment to a family is, as one line of beads (beads.js stageLine) on Pay the family: Fill in, Approve, Pay, Proof.
// These are the four steps every payment goes through (payouts.js, the server's payout.js): each part, the final part and the release.
// It only shows what the request already says. The rules are parts.js's: how many approvals are needed, whose count and for which
// version. Paying a family always needs two approvers, also while "Super admin confirms alone" is on.
import * as parts from './parts.js';
import { stageLine } from './beads.js';

const LABELS = ['Fill in', 'Approve', 'Pay', 'Proof'];
/**
 * The state of the four steps, or null when no payment was begun and none can be filled in yet.
 * list: the approvers. canFill: the next payment can be filled in now. stop: it may not be paid now (payments stopped, or not seen in
 * the bank), so Pay waits with a "!"; the card says why.
 */
export function payStages(x, { list, canFill = false, stop = false }) {
  const p = x.payout, last = parts.lastPart(x), row = (...s) => s.map((state, i) => ({ label: LABELS[i], state }));
  if (p) {
    if (parts.enoughApproved(p, list)) return row('done', 'done', stop ? 'held' : 'now', '');
    const steps = row('done', 'now', '', '');
    Object.assign(steps[1], { got: parts.approvedBy(p, list).length, need: parts.approvalsNeeded(list) });
    return steps;
  }
  if (last && !(last.proof && last.proof.file)) return row('done', 'done', 'done', 'now');
  if (canFill) return row('now', '', '', '');
  return last ? row('done', 'done', 'done', 'done') : null;
}
/** The line of beads, with the state in words for a screen reader. '' when there is nothing to show. */
export function payLine(x, opts) {
  const say = (s) => (s.need ? `: ${s.got} of ${s.need} approved` : { done: ' (done)', held: ' (waiting)' }[s.state] || '');
  const steps = payStages(x, opts);
  return steps ? stageLine(steps.map((s) => ({ ...s, more: say(s) ? `<span class="sr-only">${say(s)}</span>` : '' })), { colours: 'gs' }) : '';
}

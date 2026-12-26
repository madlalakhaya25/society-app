// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The quick wins (26 Dec 2026): a greyed button on the member page's "Fix a payment" (super.js) says why it is off, in one line under it.
// Pure (the words only): tests/unit/quickwins.test.mjs checks them. Nothing here decides anything: the same rules as super.js paint, and
// the server checks every fix again.

/**
 * Why each by-hand fix is off for this payment, or '' when it is on: { reopen, undo, reopenClosed, restore }. p: the payment
 * ({ status, undonePair, restored }), as super.js has it.
 */
export function offWhy(p) {
  const x = p || {}, st = x.status;
  const reopen = x.undonePair ? 'Undone as the same money as another: use Restore instead.' : ['rejected', 'undone'].includes(st) ? '' : 'Only for a payment that was rejected or undone.';
  const confirmedOnly = st === 'confirmed' ? '' : 'Only for a confirmed payment.';
  const restore = x.restored ? 'Restored already: a payment is restored only once.' : st !== 'undone' ? 'Only for a payment that was undone.'
    : x.undonePair ? '' : 'Only for a payment undone as the same money as another.';
  return { reopen, undo: confirmedOnly, reopenClosed: confirmedOnly, restore };
}

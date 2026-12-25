// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.6: why a payment was not accepted or was undone, as the member reads it. The admin chooses one from this short list (key); the
// payment keeps only the key (memberWhy) and the member's page shows the sentence, translated. What an admin types is for admins only
// (the log, undoneReason) and is never sent to a member's phone (reads.js).
// The same file is in web/admin, web/member and the server's lib (tests/unit/copies.test.mjs). Tests: tests/unit/payreasons.test.mjs.

/** [key, what the admin chooses, what the member reads]. New member sentences need translations in web/member/lang/. */
export const PAY_REASONS = Object.freeze([
  ['slip', 'Slip not readable', 'We could not read the slip. Please send a clear one.'],
  ['bank', 'Money not in the bank yet', 'The money is not in our bank account yet. Please check with your bank.'],
  ['amount', 'Wrong amount', 'The amount is not the same as the money we received. Please check it and send it again.'],
  ['double', 'Counted twice', 'This money was already counted in another payment.'],
  ['someone', 'Belongs to someone else', 'This money belongs to someone else.'],
  ['other', 'Other: an admin will contact them', 'An admin will contact you.'],
  // 2.88.0: a few rand sent to see that the account number is right (Claude's proposals, declinePending "test").
  ['test', 'Bank test (under R5)', 'This small amount was a bank test, so it does not count as a payment.'],
]);
/** Payments from before 2.55.6, or with no reason chosen. */
export const NO_REASON = 'Please speak to an admin.';
export const isPayReason = (key) => PAY_REASONS.some(([k]) => k === key);
/** The sentence the member reads for this key. */
export const payReasonText = (key) => (PAY_REASONS.find(([k]) => k === key) || [])[2] || NO_REASON;

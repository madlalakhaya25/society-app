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
  ['double', 'Counted twice', 'This is the same money as another payment.'],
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

/**
 * 2.97.0, Your payments: the clear stop for each reason, so a member knows what to do and not only that it failed:
 * [the bar's words, one more sentence under the reason, the button]. The button is 'slip' (Send the slip again) only where sending
 * the slip again is right; 'ask' (WhatsApp an admin) where a person must look; '' where there is nothing to do or an admin is already
 * busy with it. Wherever a member could think of paying again, the words say not to, so nobody pays the same money twice. All of it needs translations in web/member/lang/.
 */
export const PAY_NEXT = Object.freeze({
  slip: ['Please send this slip again', 'Do not pay again. Take the photo in good light, with the whole slip in it.', 'slip'],
  bank: ['We have not found this money', 'It will not count by itself, even if the money arrives later. If the money left your account, or you gave it to an admin, do not pay again. WhatsApp an admin.', 'ask'],
  amount: ['Please check the amount', 'Do not pay again. Send the same slip and type the amount that is on it.', 'slip'],
  double: ['Same money as another payment', 'You do not need to send it again. If you paid two times, WhatsApp an admin.', 'ask'],
  someone: ['Not counted for you', 'If you think this is your money, do not pay again. WhatsApp an admin.', 'ask'],
  other: ['An admin will contact you', 'Please do not pay or send it again before you have spoken to them.', ''],
  test: ['This was only a bank test', 'You do not need to send it again.', ''],
});
/** No reason was chosen (payments from before 2.55.6). */
export const NEXT_NONE = Object.freeze(['Please speak to an admin', 'They can tell you why. Do not pay again before you have spoken to them.', 'ask']);
/** What the member's page shows for a payment that was not accepted: { head, why, next, act }. why is '' when the bar already says it. */
export function payNext(key) {
  const [head, next, act] = PAY_NEXT[key] || NEXT_NONE, why = payReasonText(key);
  return { head, why: why.toLowerCase().includes(head.toLowerCase()) ? '' : why, next, act };
}

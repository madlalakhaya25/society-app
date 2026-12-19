// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.31.0: when Claude (the robot) saves a bank statement line as dealt with without a payment (adminSettleLines), it must say why
// with one of these reasons. A free note is not enough: these lines leave the bank statement check, so the nightly money check
// (nightcheck.js, robotLines) lists every one of them until a person saves the line themselves. A person still writes their own
// note, as before. The words are for admins only.
export const ROBOT_LINE_REASONS = Object.freeze({
  'bank-charges': 'Bank charges or fees',
  'interest': 'Interest paid by the bank',
  'payout': 'Money paid to a family (already recorded in the app)',
  'refund': 'Credit given back to a member who left (already recorded in the app)',
  'other-money': 'Other money already recorded in the money ledger',
  'reversal': 'A payment the bank reversed or returned',
  'own-transfer': "A transfer between the society's own accounts",
});
/** The reason code Claude gave, checked: one of ROBOT_LINE_REASONS, or '' when it is not one of them. */
export const robotLineReason = (code) => (Object.prototype.hasOwnProperty.call(ROBOT_LINE_REASONS, String(code || '')) ? String(code) : '');

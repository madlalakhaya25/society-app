// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.64.0: every action that changes something writes an activity-log line (More > Activity log). Each action of the api is sorted
// here: it only reads, or it is part of signing in, or it changes something; an action that changes something and never writes a
// log line fails this test. A new action counts as a change until it is listed as a read, so it cannot be forgotten.
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { actions, logs } from './logscan.mjs';
import { ACTION_NAMES } from '../../supabase/functions/api/lib/app.js';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { memberBy } from '../../supabase/functions/api/lib/adminauth.js';

/** Sign-in and asking for a sign-in (their own records: sign-in counts, codeRequests, the PIN log lines in adminpin.js). */
const SIGN_IN = ['memberSignIn', 'memberLinkSignIn', 'requestNewCode', 'adminActivate', 'adminNames', 'adminPinSignIn'];
/** Read only: pages, lists and figures. Nothing is changed, so there is nothing to log. */
const READS = [
  // members, and people who are not signed in
  'memberHold', 'memberRequests', 'requestStatus', 'findMyNumber', 'buddyInfo', 'payLinkInfo', 'helpInfo', 'joinInfo', 'memberRefTip',
  // admins
  'adminAlerts', 'adminOwed', 'adminDeposits', 'adminDoubles', 'adminPayers', 'adminPayerMemory', 'adminFlags',
  'adminTodoMore', 'adminTodoExtras', 'adminThisWeek', 'adminRoster', 'adminPopiaStats', 'adminBankGap', 'adminBankEffect', 'adminBankSides', // 2.106.0: adminBankSides keeps only the sums it worked out (stats/bankSides), to show, never to decide
   'adminFixMoney', 'adminPayHistory', 'adminPayoutBanked',
  'adminWeekly', 'adminDuplicates', 'adminMoneyFigures', 'adminAdvanceFigures', 'adminLedger', 'adminPayoutHeld', 'adminLine',
  'adminEarlySuggest', 'adminProblems', 'adminRefTips', 'adminTiesToLook', 'adminCashBatches', 'adminSeenPending',
  'adminProposals', // 2.84.0: Claude's proposals, the list
  'adminClaudeDid', 'adminHoldClues', // 2.106.0: what Claude did, and Check first for members on hold
  'adminClaudeFlags', // 2.84.2: Claude's flags and the month in numbers
  'adminHandJoinList', // 2.109.0: what fits a bank line or money added by hand
  'adminTopUps', // 2.83.0: payments smaller than their bank line
  'adminApprovals', // 2.87.0: the approvals inbox, the list
  'adminWaitingMoney', // 2.92.6: Claude's seen marks and other money waiting, for Approvals
  'adminReversePreview', // 2.104.0: what a full reverse of a payment would do
  'adminJoinFees', // 2.101.0: the joining fees groups and what fits in one
  'adminCashFees', // 2.100.0: what the cash deposit fee switch would add
  'adminOldDeposits', // 2.92.8: the old deposits typed by hand and the lines each can be
];

/** The money and member-changing actions the owner named (2.64.0): each must be an action, sorted as a change, and log. */
const MUST_LOG = [
  'adminDecidePayment', 'adminUndoPayment', 'adminUndoClosedPayment', 'adminReversePayment', 'adminFixAmount', 'adminRecordCash', 'adminReopenPayment', 'adminRestorePayment', 'adminWithdrawPayment', 'adminLinkSlip', 'adminLineIsPayment', // payments (2.82.0: withdraw my recording; 2.102.0: a slip linked to a recorded payment)
  'adminProposalAdd', 'adminProposalOpen', 'adminProposalDecide', 'adminProposalPutBack', 'adminProposalSwitch', // 2.84.0: Claude proposes, two admins approve
  'adminEarly', 'adminEarlyMore', 'adminMoveHelp', 'adminFinalEarly', 'adminBoost', 'adminPot', 'memberBoost', // early help, Help to finish, the pot
  'memberBuddy', 'buddyPay', // buddy
  'adminPayLink', 'payLinkPay', // 2.81.0: each member's own pay link
  'adminRefundPrepare', 'adminRefundPaid', // refunds
  'adminPledge', 'memberChoose', 'adminRunHoldCheck', 'adminSetExtraTime', // holds and pledges
  'adminMember', 'adminAddMember', 'adminFamily', 'adminDecideApproval', 'adminLeftUndo', 'adminKin', // members and families
  'adminSetLook', 'adminSetLoader', 'adminSetWaitFrom', 'adminSetWait3From', 'adminSetRulesVersion', 'adminSetNotice', 'adminSetHelpCell', 'adminSetAdmin', 'adminSetPayoutApprovers', 'adminSetSuperAlone', 'adminSetConfirmBy', 'adminSetDeputy', 'adminSetCashFees', // settings
  'adminBankSplit', 'adminBankGroup', 'adminBankPark', 'adminBankUnpark', 'adminOtherCorrect', 'adminTieAsk', 'adminTiePutBack', 'adminAutoTie', 'adminFixDecide', 'adminSetAutoTie', 'adminCashBatch', 'adminJoinFeesAsk', 'adminHandJoin', 'adminUntieHand', // bank vs app
  'adminRobotSuggest', 'adminRobotDoubleNote', 'adminRobotSuggestUndo', 'adminPayerSuggest', 'adminSettleLines', // Claude (the robot); 2.72.1: its ties are suggestions, logged
  'adminMarkSeen', 'adminSeenDecide', // 2.72.3: a person confirms or takes off Claude's "seen in the bank" mark
  'submitPayment', 'submitRequest', 'memberChangeCode', 'memberSaveFamily', 'acceptPopia', 'memberSetId', 'memberBankLetter', 'memberRequestAddPerson', // members themselves
  'adminMarkReminded', 'adminSaveProofFacts', // were not logged before 2.64.0
  'adminSetPayMethod', // 2.75.0: EFT or a cash deposit
  'adminStopCall', // 2.76.0: stop a wrongly approved request
  'adminPaymentWhy', // 2.128.0: why a payment was rejected, said afterwards
  'adminOtherUndo', 'adminRejectPayments', // 2.91.1: undo confirmed other money (asked), reject several payments
  'adminTopUp', 'adminTopUpSuggest', 'adminTopUpDismiss', // 2.83.0: top up a payment (asked, Claude's suggestion, dismissed)
  'adminNewPicture', 'adminSwapPictures', // 2.111.0: a new statement picture sent by Claude, swapped in by a super admin
  'adminFlagAdd', 'adminFlagDismiss', // 2.84.2: Claude leaves a flag, a full admin dismisses it
];

test('every action of the api is sorted, and the lists name only actions that exist', () => {
  const names = actions().map(([n]) => n);
  assert.deepStrictEqual([...names].sort(), [...ACTION_NAMES].sort(), 'the scan reads the same actions as app.js has');
  for (const n of [...SIGN_IN, ...READS, ...MUST_LOG]) assert.ok(ACTION_NAMES.includes(n), `${n} is not an action any more: take it off the list`);
  for (const n of MUST_LOG) assert.ok(!READS.includes(n) && !SIGN_IN.includes(n), `${n} changes money or members: it is not a read`);
});

test('every action that changes something writes an activity-log line', () => {
  const quiet = actions().filter(([n, f, fn]) => !SIGN_IN.includes(n) && !READS.includes(n) && !logs(f, fn)).map(([n]) => n);
  assert.deepStrictEqual(quiet, [], `These actions change something but never write to the activity log (adminauth.js log; memberBy for a member's own act). Add a log line, or list the action in READS if it only reads: ${quiet.join(', ')}`);
});

test('the money and member actions the owner named all log', () => {
  const byName = Object.fromEntries(actions().map(([n, f, fn]) => [n, [f, fn]]));
  for (const n of MUST_LOG) assert.ok(logs(...byName[n]), `${n} writes an activity-log line`);
});

test("a member's own act is written as Member BP-…, never with a name or cellphone", () => {
  assert.deepStrictEqual(memberBy('bp-0012'), { name: 'Member BP-0012', email: '' });
});

// The two admin actions that were not logged before 2.64.0, run against a small made-up store.
test('Remind and a slip read on the phone now write a line each', async () => {
  const S = 'societies/s-actlog', A = 'a@test.local';
  const docs = {
    [S]: { name: 'Made-up Society', levy: 75, popiaVersion: '1' },
    [`${S}/admins/${A}`]: { email: A, name: 'Ayanda Test', role: 'full', popia: { version: '1' } },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: true, amount: 75 },
    [`${S}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', amount: 75, status: 'to-check', items: [] },
  };
  env.db = memDb(docs);
  const as = (data) => ({ auth: { token: { email: A, email_verified: true } }, data: { sid: 's-actlog', ...data } });
  const { adminMarkReminded } = await import('../../supabase/functions/api/lib/messages.js');
  const { adminSaveProofFacts } = await import('../../supabase/functions/api/lib/adminpay.js');
  await adminMarkReminded(as({ callId: 'L-0001', bp: 'BP-0001' }));
  await adminSaveProofFacts(as({ no: 'P-0001', facts: { amounts: [75], dates: ['2026-12-01'] } }));
  const lines = Object.entries(docs).filter(([p]) => p.startsWith(`${S}/log/`)).map(([, d]) => d);
  assert.ok(lines.some((l) => l.action === 'Reminded a member' && l.details === 'BP-0001 for L-0001' && l.admin === 'Ayanda Test'));
  assert.ok(lines.some((l) => l.action === 'Read a slip on the phone' && /^P-0001 BP-0001/.test(l.details)));
});

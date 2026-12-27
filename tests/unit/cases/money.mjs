// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The money cases: invented records that replay the kinds of mistakes that happen with money (a slip recorded twice, a wrong bank line,
// credit added by hand for money recorded again…). Each function returns a fresh case (build.mjs kase); moneycases.test.mjs says what the
// app does with it. Everything is invented; the numbers start at 9001.
import { bank, call, CASH, eft, JOIN, kase, member, pay, tie, at } from './build.mjs';

/** 1. One slip, sent to two admins: each records it, so there are two payments and one bank line. typed: the date the second admin typed. */
export function oneSlipTwice({ typed = '2026-11-10', received = typed, status = 'confirmed' } = {}) {
  const b = bank([['2026-11-10', eft('BP-9001'), 75]]);
  return kase({ ...b, members: [member('BP-9001')], calls: [call(9001, '2026-11-08')],
    payments: [pay(9001, 'BP-9001', 75, '2026-11-10', { status, recordedBy: 'one@test.local', recordedByName: 'Admin one' }),
      pay(9002, 'BP-9001', 75, typed, { status, receivedAt: at(received, '15:00'), recordedBy: 'two@test.local', recordedByName: 'Admin two' })] });
}

/** 2. Two real payments of the same amount by one member on one day: 08:10 and 17:40, two slips, two bank lines. Both are real. */
export function twoReal({ status = 'confirmed' } = {}) {
  const b = bank([['2026-11-10', eft('BP-9002'), 75], ['2026-11-10', eft('BP-9002'), 75]]);
  const slip = (time) => ({ status, receivedAt: at('2026-11-10', time), fileHash: `made-up-${time}`, proofRead: { amounts: [75], dates: ['2026-11-10'], times: [time] } });
  return kase({ ...b, members: [member('BP-9002')], calls: [call(9001, '2026-11-08'), call(9002, '2026-11-09')],
    payments: [pay(9003, 'BP-9002', 75, '2026-11-10', slip('08:10')), pay(9004, 'BP-9002', 75, '2026-11-10', { ...slip('17:40'), items: ['L-9002'] })] });
}

/** 3. BP-9003's payment and BP-9004's bank line (its reference says BP9004). tied: two admins tied the two together. */
export function wrongLine({ tied = true, status = 'confirmed' } = {}) {
  const b = bank([['2026-11-12', eft('BP-9004'), 75]]);
  return kase({ ...b, members: [member('BP-9003'), member('BP-9004')], calls: [call(9001, '2026-11-08')], ties: tied ? [tie(b.lines[0], ['P-9005'])] : [],
    payments: [pay(9005, 'BP-9003', 75, '2026-11-12', { status }), pay(9006, 'BP-9004', 75, '2026-11-12')] });
}

/** 4. An admin added a deposit of R75 as money paid ahead by hand. recorded: the same deposit was then recorded as a payment too. */
export function handCredit({ recorded = true } = {}) {
  const b = bank([['2026-11-13', eft('BP-9005'), 75]]), when = at('2026-11-13', '12:00');
  const m = member('BP-9005', { credit: recorded ? 150 : 75, creditLog: [{ amount: 75, reason: 'Paid ahead by hand', by: 'Admin one', at: when }] });
  return kase({ ...b, members: [m], extra: [{ id: `crd-BP-9005-${when.getTime()}`, dir: 'in', kind: 'credit', amount: 75, day: '2026-11-13', ref: 'BP-9005', bp: 'BP-9005' }],
    ties: recorded ? [tie(b.lines[0], ['P-9007'])] : [], payments: recorded ? [pay(9007, 'BP-9005', 75, '2026-11-13', { source: 'statement', items: ['ADV1'] })] : [] });
}

/** 5. The slip shows another bank account than the society's: the money never came. */
export const otherAccount = ({ status = 'confirmed' } = {}) => kase({ ...bank([]), members: [member('BP-9006')], calls: [call(9001, '2026-11-08')], payments: [pay(9008, 'BP-9006', 75, '2026-11-14', { status, file: 'made-up.png' })] });

/** 6. R80 in the bank for a payment of R75: a cash deposit (R5 is the deposit fee) or a transfer (R5 is the member's money). */
export function fiveMore(cash) {
  const b = bank([['2026-11-16', cash ? CASH : eft('BP-9007'), 80]]);
  return kase({ ...b, members: [member('BP-9007')], calls: [call(9001, '2026-11-08')], ties: [tie(b.lines[0], ['P-9009'])], payments: [pay(9009, 'BP-9007', 75, '2026-11-16', { method: cash ? 'Cash deposit' : 'EFT' })] });
}

/** 7. One cash deposit of R200 holding three joining fees (R195 and R5 deposit fee). how: 'loose', 'tied' to all three, or in a 'group'. */
export function joiningFees(how) {
  const b = bank([['2026-11-18', CASH, 200]]), g = how === 'group' ? { joinGroup: 'JF-9001' } : {};
  const payments = [9010, 9011, 9012].map((n, i) => pay(n, `BP-${9008 + i}`, JOIN, '2026-11-17', { items: ['REG'], applied: { paid: ['REG'] }, method: 'Cash to an admin', ...g }));
  return kase({ ...b, members: payments.map((p) => member(p.bp)), payments,
    ties: how === 'tied' ? [tie(b.lines[0], payments.map((p) => p.no))] : how === 'group' ? [tie(b.lines[0], [], { joinName: 'Invented', joinFee: JOIN, ...g })] : [] });
}

/** 8. P-9013 has no bank line, and the statement covers its paid date (day) and the days after it. The only line is another member's. */
export function noLine({ day = '2026-11-19', status = 'confirmed' } = {}) {
  const b = bank([['2026-11-19', eft('BP-9012'), 75]]);
  return kase({ ...b, members: [member('BP-9011'), member('BP-9012')], calls: [call(9001, '2026-11-08')], ties: [tie(b.lines[0], ['P-9015'])],
    payments: [pay(9013, 'BP-9011', 75, day, { status }), pay(9015, 'BP-9012', 75, '2026-11-19')] });
}

/** 9. A payment that waits for a check, for the undo cases (confirmed by the app itself in the test, so what it paid is the app's own). */
export const toUndo = ({ amount = 75, items = ['L-9001'], calls = [call(9001, '2026-11-08')], who = {} } = {}) =>
  kase({ ...bank([['2026-11-20', eft('BP-9013'), amount]]), members: [member('BP-9013', who)], calls, payments: [pay(9014, 'BP-9013', amount, '2026-11-20', { items, status: 'to-check' })] });

/** 10. A bank line nobody recorded yet: an admin records it, and the member sends the slip for it later. */
export const lateSlip = () => kase({ ...bank([['2026-11-21', eft('BP-9014'), 75]]), members: [member('BP-9014')], calls: [call(9001, '2026-11-08')] });

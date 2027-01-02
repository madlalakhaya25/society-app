// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.70.0: the BP number as the bank reference (the rules are in reftip.js). Both calls only read.
//   memberRefTip   asked only by member pages from before 2.127.0 (Home now shows the number in the card that says what is owed): show Home's "Please use BP-0123 as the reference" card or not ({ show, bp, no }). Worked out
//                  here from the member's own bank lines; the member never receives a line's words, a payer's name or an account.
//   adminRefTips   full admins (Money > Reference reminders): who to remind, with counts for the last 3 months, and the share of
//                  bank lines with a BP number this month and last month.
import * as ledger from './ledger.js';
import { onCall, db } from './core.js';
import { asAdmin } from './adminauth.js';
import { who } from './member.js';
import { tiesOf, memberTip, remindList, bpShare, saDay, monthsOf, LOOK_DAYS } from './reftip.js';

const S = (sid) => `societies/${sid}`;
const all = (sid, c, key, q) => ledger.allData(q(db().collection(`${S(sid)}/${c}`)), key, c);
/** Only what the rules use: the line's words stay on the server. */
const PAY_FIELDS = ['no', 'bp', 'status', 'method', 'buddy', 'paidOn', 'receivedAt'];
const LINE_FIELDS = ['key', 'd', 'desc', 'payNos', 'how', 'shares'];
const DEPOSIT_FIELDS = ['date', 'desc', 'payNo', 'status', 'bp'];

/** Home's card: { show, bp, no }. Three small reads, each of this member's own records only. */
export const memberRefTip = onCall(async (req) => {
  const { sid, bp } = who(req);
  const [payments, lines, deposits] = await Promise.all([
    all(sid, 'payments', 'no', (q) => ledger.only(q.where('bp', '==', bp), PAY_FIELDS)),
    all(sid, 'statementLines', 'key', (q) => ledger.only(q.where('bp', '==', bp), LINE_FIELDS)),
    all(sid, 'deposits', 'id', (q) => ledger.only(q.where('bp', '==', bp), [...DEPOSIT_FIELDS, 'id'])),
  ]);
  const tip = memberTip({ payments, ties: tiesOf(lines, deposits) });
  return tip.show ? { show: true, bp, no: tip.no } : { show: false, bp };
});

/** The admins' list and the share this month: { rows, share, from }. */
export const adminRefTips = onCall(async (req) => {
  const { sid } = req.data || {};
  await asAdmin(req, sid, { full: true });
  const now = Date.now(), from = [saDay(now - LOOK_DAYS * 864e5), `${monthsOf(now).before}-01`].sort()[0];
  const [members, payments, lines, deposits, bank] = await Promise.all([
    all(sid, 'members', 'bp', (q) => ledger.only(q, ['bp', 'name', 'surname', 'cell', 'status'])),
    all(sid, 'payments', 'no', (q) => ledger.only(q.where('status', '==', 'confirmed'), PAY_FIELDS)),
    all(sid, 'statementLines', 'key', (q) => ledger.only(q.where('d', '>=', from), LINE_FIELDS)),
    all(sid, 'deposits', 'id', (q) => ledger.only(q.where('date', '>=', from), [...DEPOSIT_FIELDS, 'id'])),
    all(sid, 'bankLines', 'key', (q) => ledger.only(q.where('d', '>=', from), ['key', 'd', 'desc', 'in'])),
  ]);
  return { rows: remindList({ members, payments, ties: tiesOf(lines, deposits), now }), share: bpShare(bank, now), from: saDay(now - LOOK_DAYS * 864e5) };
});

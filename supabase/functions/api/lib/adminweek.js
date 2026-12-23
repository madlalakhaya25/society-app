// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0 (the owner's list of 19 Dec 2026), the admin side (the rules are in week.js):
//   adminTodoMore   what the To do rows need in one call: payer links to confirm (2.36.0: grouped by payer, only the ones to
//                   check: payers.payerReview), extra time asked before 2.34.0 and still waiting,
//                   and "Remind today" (members who still owe on day 3 or 4, before the hold on day 5). 2.34.0 (the owner's trim of
//                   19 Dec 2026): Claude's warnings (flags) are no longer in To do, so they are not read here; they are worked out
//                   every night (daily.js) and when a member's page opens (adminFlags), and shown there, read only.
//   adminThisWeek   the "This week" page: the owner's numbers, the WhatsApp summary drafted from them, and each admin's work
// Full admins only; the robot can use neither. Nothing here changes anything.
import { onCall, db } from './core.js';
import * as ledger from './ledger.js';
import * as rules from './rules.js';
import { asAdmin } from './adminauth.js';
import { kinRows } from './kin.js';
import { remindToday, weekNumbers, weekText } from './week.js';
import { reviewNow } from './adminpayers.js';
import { pledgeRows } from './pledge.js';

const col = (sid, c) => db().collection(`societies/${sid}/${c}`);
const rows = (q) => q.limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data()));
/** due: the day to pay by, for the reminder's words (remindmsg.js dueLine). */
const callRow = (c) => ({ id: c.id, person: c.person || '', amount: Number(c.amount || 0), due: c.due || null });

/**
 * The "Remind today" rows, with everything each member still owes (for the WhatsApp message). 2.55.2: contributions kept owing from
 * closed ones come first (a member with extra time on one is not on hold, so can be here).
 */
function remindRows(members, calls, society, now, waiting) {
  const byId = Object.fromEntries(calls.map((c) => [c.id, c]));
  return remindToday(members, calls, now, society, waiting).map((r) => ({ ...r, owes: r.owesCalls.map((c) => c.id), call: callRow(byId[r.callId]) }));
}

/**
 * Full admins: { payerLinks, payerTidy, extra, remind } for To do. 2.36.0: payerLinks are the payers to check, one item per payer
 * (payers.payerReview: a payer of two or more BP numbers, most first, then a name that is not the member's); payerTidy: how many
 * waiting from before need no check ({ quiet: own name, junk: no payer in it }), for the one-tap tidy (adminPayerTidy).
 */
export const adminTodoMore = onCall(async (req) => {
  const { sid } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true });
  const now = Date.now();
  const [review, extra, members, calls, waiting] = await Promise.all([
    reviewNow(sid),
    rows(col(sid, 'extraTime').where('status', '==', 'asked')),
    rows(col(sid, 'members').where('status', '==', 'active')), rows(col(sid, 'calls').where('open', '==', true)),
    rows(col(sid, 'payments').where('status', '==', 'to-check')),
  ]);
  const remind = remindRows(members, calls, society, now, waiting);
  return {
    payerLinks: review.items,
    payerTidy: { quiet: review.counts.quiet, quietPayers: review.counts.quietPayers, junk: review.counts.junk },
    extra: extra.map((a) => ({ id: `${a.callId}_${a.bp}`, callId: a.callId, bp: a.bp, days: Number(a.days), reason: a.reason || '', askedBy: a.askedBy || '', askedByEmail: a.askedByEmail || '', until: a.until || null })),
    remind,
    kin: kinRows(members), // the main member died: speak to the family, and sign the new main member in (kin.js)
    holds: await pledgeRows(sid, society, members, calls, now), // 2.51.0: what members on hold chose (pledge.js)
  };
});

/** Full admins: the "This week" numbers, the WhatsApp summary, and the admins' work over 7 and 30 days. */
export const adminThisWeek = onCall(async (req) => {
  const { sid } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true });
  const now = Date.now();
  const [payments, members, calls, flags, log] = await Promise.all([
    rows(col(sid, 'payments')), rows(col(sid, 'members')), rows(col(sid, 'calls')), rows(col(sid, 'flags')),
    rows(col(sid, 'log').where('action', '==', 'Took over a payment')),
  ]);
  const w = weekNumbers({ payments, members, calls, flags, log, limit: Number(society.payout || 15000), now });
  return { ...w, text: weekText(w, society.name || 'Busizwe Phuthuma') };
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0 (the owner's list of 19 Dec 2026), the admin side (the rules are in week.js):
//   adminTodoMore   what the To do rows need in one call: payer links to confirm (2.36.0: grouped by payer, only the ones to
//                   check: payers.payerReview), extra time asked before 2.34.0 and still waiting,
//                   and "Remind today" (members who still owe on day 3 or 4, before the hold on day 5; since the way back, 24 Dec
//                   2026, also the last day before a hold and days 1 and 3 of a new hold, with "N reminded, N paid"). 2.34.0 (the owner's trim of
//                   19 Dec 2026): Claude's warnings (flags) are no longer in To do, so they are not read here; they are worked out
//                   every night (daily.js) and when a member's page opens (adminFlags), and shown there, read only.
//   adminThisWeek   the "This week" page: the owner's numbers, the WhatsApp summary drafted from them, and each admin's work
// Full admins only; the robot can use neither. Nothing here changes anything.
import { onCall, db } from './core.js';
import * as ledger from './ledger.js';
import * as rules from './rules.js';
import { asAdmin } from './adminauth.js';
import { kinRows } from './kin.js';
import { remindToday, remindScore, weekNumbers, weekText } from './week.js';
import { reviewNow } from './adminpayers.js';
import { pledgeRows, OPEN_REQUEST } from './pledge.js';
import { todoReads } from './todoreads.js';

const col = (sid, c) => db().collection(`societies/${sid}/${c}`);
const rows = (q) => q.limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data()));
/** due: the day to pay by, for the reminder's words (remindmsg.js dueLine). */
const callRow = (c) => ({ id: c.id, person: c.person || '', amount: Number(c.amount || 0), due: c.due || null });

/**
 * The "Remind today" rows, with everything each member still owes (for the WhatsApp message). 2.55.2: contributions kept owing from
 * closed ones come first (a member with extra time on one is not on hold, so can be here). The way back (24 Dec 2026): opt passes
 * who on hold may be reminded and the closed contributions their holds are for (week.js remindToday).
 */
function remindRows(members, calls, society, now, waiting, opt = {}) {
  const byId = Object.fromEntries([...(opt.holdCalls || []), ...calls].map((c) => [c.id, c]));
  return remindToday(members, calls, now, society, waiting, opt).map((r) => ({ ...r, owes: r.owesCalls.map((c) => c.id), call: callRow(byId[r.callId]) }));
}
/** The closed contributions that members' holds are for (a hold outlives the 7 days of collecting): read one by one, a few at most. */
async function holdCallsOf(sid, members, open) {
  const ids = [...new Set(members.map((m) => m.onHold && m.onHold.callId).filter((id) => id && !open.some((c) => c.id === id)))];
  return (await Promise.all(ids.map((id) => db().doc(`societies/${sid}/calls/${id}`).get().then((d) => d.data())))).filter(Boolean);
}

/**
 * Full admins: { payerLinks, payerTidy, extra, remind } for To do. 2.36.0: payerLinks are the payers to check, one item per payer
 * (payers.payerReview: a payer of two or more BP numbers, most first, then a name that is not the member's); payerTidy: how many
 * waiting from before need no check ({ quiet: own name, junk: no payer in it }), for the one-tap tidy (adminPayerTidy).
 */
export const adminTodoMore = onCall(async (req) => {
  const { sid } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true });
  return todoMoreOf(sid, society, todoReads(sid));
});

/**
 * What adminTodoMore answers, from the request's shared reads (todoreads.js, 2.63.1): the member list is read once (it was read
 * twice: the active members, and every member's name for the payer list) and the payments waiting for a check once (they were
 * read again for On hold).
 */
export async function todoMoreOf(sid, society, reads, now = Date.now()) {
  const [review, extra, members, calls, waiting] = await Promise.all([
    reads.members().then((list) => reviewNow(sid, { members: list })),
    rows(col(sid, 'extraTime').where('status', '==', 'asked')),
    reads.membersIn('active'), reads.openCalls(),
    reads.toCheck(),
  ]);
  // 2.51.0: what members on hold chose (pledge.js); the payments to check and the open requests from the shared reads.
  const holds = await pledgeRows(sid, society, members, calls, now, { toCheck: waiting, requests: () => reads.requestsIn(...OPEN_REQUEST) });
  // The way back (24 Dec 2026): a member on hold is reminded on days 1 and 3 only while they are in On hold with nothing chosen and
  // nobody has contacted them (so never during a death in the family: pledgeRows leaves those out).
  const quiet = new Set(holds.filter((r) => r.kind === 'silent' && !r.told).map((r) => r.bp)), holdCalls = await holdCallsOf(sid, members, calls);
  const remind = remindRows(members, calls, society, now, waiting, { holdOk: (bp) => quiet.has(bp), holdCalls });
  return {
    payerLinks: review.items,
    payerTidy: { quiet: review.counts.quiet, quietPayers: review.counts.quietPayers, junk: review.counts.junk },
    extra: extra.map((a) => ({ id: `${a.callId}_${a.bp}`, callId: a.callId, bp: a.bp, days: Number(a.days), reason: a.reason || '', askedBy: a.askedBy || '', askedByEmail: a.askedByEmail || '', until: a.until || null })),
    remind,
    remindScore: remindScore(members, [...calls, ...holdCalls], now), // "N reminded, N paid" over the last 7 days
    kin: kinRows(members), // the main member died: speak to the family, and sign the new main member in (kin.js)
    holds,
  };
}

/** Full admins: the "This week" numbers, the WhatsApp summary, and the admins' work over 7 and 30 days. */
export const adminThisWeek = onCall(async (req) => {
  const { sid } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true });
  const now = Date.now();
  const [payments, members, calls, flags, log, proposals] = await Promise.all([
    rows(col(sid, 'payments')), rows(col(sid, 'members')), rows(col(sid, 'calls')), rows(col(sid, 'flags')),
    rows(col(sid, 'log').where('action', '==', 'Took over a payment')), rows(col(sid, 'proposals')), // 2.84.0: Claude's proposals
  ]);
  const w = weekNumbers({ payments, members, calls, flags, log, proposals, limit: Number(society.payout || 15000), now });
  return { ...w, text: weekText(w, society.name || 'Busizwe Phuthuma') };
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0 (the owner's list of 19 Dec 2026), the admin side (the rules are in week.js):
//   adminTodoMore   what the To do rows need in one call: payer links to confirm, extra time asked before 2.34.0 and still waiting,
//                   and "Remind today" (members who still owe on day 3 or 4, before the hold on day 5). 2.34.0 (the owner's trim of
//                   19 Dec 2026): Claude's warnings (flags) are no longer in To do, so they are not read here; they are worked out
//                   every night (daily.js) and when a member's page opens (adminFlags), and shown there, read only.
//   adminThisWeek   the "This week" page: the owner's numbers, the WhatsApp summary drafted from them, and each admin's work
// Full admins only; the robot can use neither. Nothing here changes anything.
import { onCall, db } from './core.js';
import * as ledger from './ledger.js';
import { asAdmin } from './adminauth.js';
import { remindToday, weekNumbers, weekText } from './week.js';

const col = (sid, c) => db().collection(`societies/${sid}/${c}`);
const rows = (q) => q.limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data()));
const callRow = (c) => ({ id: c.id, person: c.person || '', amount: Number(c.amount || 0) });

/** The "Remind today" rows, with the contributions each member owes (for the WhatsApp message). */
async function remindRows(sid, society, now) {
  const [members, calls] = await Promise.all([rows(col(sid, 'members').where('status', '==', 'active')), rows(col(sid, 'calls').where('open', '==', true))]);
  const byId = Object.fromEntries(calls.map((c) => [c.id, c]));
  return remindToday(members, calls, now, society).map((r) => ({ ...r, call: callRow(byId[r.callId]), owesCalls: r.owes.map((id) => callRow(byId[id])) }));
}

/** Full admins: { payerLinks, extra, remind } for To do. */
export const adminTodoMore = onCall(async (req) => {
  const { sid } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true });
  const now = Date.now();
  const [links, extra, remind] = await Promise.all([
    rows(col(sid, 'payerLinks').where('status', '==', 'suggested')),
    rows(col(sid, 'extraTime').where('status', '==', 'asked')),
    remindRows(sid, society, now),
  ]);
  return {
    payerLinks: links.map((s) => ({ key: s.key, payer: s.payer, payerId: s.payerId || '', bp: s.bp, from: s.from || [], refSays: s.refSays || [], by: s.by || '', robot: !!s.robot })).sort((a, b) => (a.bp < b.bp ? -1 : 1)),
    extra: extra.map((a) => ({ id: `${a.callId}_${a.bp}`, callId: a.callId, bp: a.bp, days: Number(a.days), reason: a.reason || '', askedBy: a.askedBy || '', askedByEmail: a.askedByEmail || '', until: a.until || null })),
    remind,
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

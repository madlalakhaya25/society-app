// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.2: the WhatsApp reminder to one member who owes (Money > Still to pay, and To do > Remind today), moved out of shell.js.
// 2.70.0: also the reminder to type the BP number as the bank reference (refMsg) and the words of that page (Money > Reference reminders).
// Nothing here reads the page or the server: the unit tests check it (tests/unit/remindmsg.test.mjs).
import { R, first, nameCase, fmtDate } from './format.js';
import { toDate } from './fmt.js';

/**
 * A reminder to one member. soc: the society. c: the contribution it is sent for. e: { n, bp, hold }. owes: every contribution they
 * still owe, oldest first (kept owing from closed ones too), with what is still to pay (2.55.6: less any part already in). With more than one, the message names each person, gives the total, and
 * says a payment pays the oldest first (so nobody pays "for the new death" and finds the old one still counted). On hold: support is
 * back once everything late is paid and checked, the day after the 72 hours end, counted from when the payment reached the app (2.55.6:
 * with the days named; 2.59.3: the check said too), never "until" one contribution is paid.
 */
export function remindMsg(soc, c, e, owes, now = Date.now()) {
  const due = dueLine(c, now);
  const site = (soc.memberUrl || '').replace(/\/$/, '');
  const list = owes && owes.length ? owes : [c];
  const hold = e.hold ? '\nYour family\'s support is on hold. Once everything late is paid and checked, it is back the day after the 72 hours end, counted from when your payment reaches us. If it reaches us on a Monday, it is back from Friday.' : '';
  const pay = `Your payment reference: ${e.bp}\n${site ? `Pay here: ${site}/?go=pay` : 'Pay on the member page'}`;
  const some = list.length === 1 && Number(list[0].amount) < Number(c.amount) ? `${R(list[0].amount)} of ` : '';
  if (list.length === 1) return `Sawubona ${first(e.n)}. A reminder from ${soc.name || 'the society'}: ${some}the ${R(c.amount)} bereavement contribution for the late ${nameCase(c.person)} (${c.id}) is ${some ? 'still to pay' : 'due'}.${due}${hold}\n\n${pay}\n\nTip: you can pay ahead for up to 6 contributions in the app, and they are paid for you automatically.\n\nThank you!`;
  const total = list.reduce((t, x) => t + Number(x.amount || 0), 0), old = list[0];
  return `Sawubona ${first(e.n)}. A reminder from ${soc.name || 'the society'}: you owe ${list.length} contributions.\n\n${list.map((x) => `• ${R(x.amount)} for the late ${nameCase(x.person)} (${x.id})`).join('\n')}\n\nTotal: ${R(total)}. A payment pays the oldest one first: ${R(old.amount)} pays ${old.id} for the late ${nameCase(old.person)}.${due}${hold}\n\n${pay}\n\nThank you!`;
}

/**
 * 2.56.1 (item 18 of the admin review): the day to pay by, which the reminder did not say. " Please pay by Mon, 21 Dec." while it is
 * still to come; once it has passed, " It was due on Mon, 21 Dec: please pay as soon as you can." Nothing when the day is not known.
 */
export function dueLine(c, now = Date.now()) {
  const d = toDate(c && c.due); if (!d) return '';
  return d.getTime() > now ? ` Please pay by ${fmtDate(d)}.` : ` It was due on ${fmtDate(d)}: please pay as soon as you can.`;
}
/** The joining fee reminder. fee: the society's fee. e.left (2.55.6): what is still to pay, when a part of it is already in. */
export function feeMsg(soc, fee, e) {
  const some = e.left > 0 && e.left < Number(fee);
  return `Sawubona ${first(e.n)}. A reminder from ${soc.name || 'the society'}: ${some ? `${R(e.left)} of ` : ''}the once-off ${R(fee)} registration fee for ${e.bp} is ${some ? 'still to pay' : 'not paid yet'}. Please pay and send your proof of payment on the member page. Thank you!`;
}
/**
 * 2.70.0: a kind reminder to type the BP number as the bank reference (Money > Reference reminders). e: { n, bp }. Never what the bank
 * line said or who paid: only the member's own BP number and where Pay shows it with a Copy button.
 */
export function refMsg(soc, e) {
  const site = (soc.memberUrl || '').replace(/\/$/, '');
  return `Sawubona ${first(e.n)}. A small request from ${soc.name || 'the society'}: when you pay, please type *${e.bp}* as the reference. It lets us find your payment in the bank straight away.\n\n${site ? `Pay in the app shows your reference with a Copy button: ${site}/?go=pay` : 'Pay in the app shows your reference with a Copy button.'}\n\nThank you! Izandla Ziyagezana.`;
}
/** "BP in reference: 62% this month (was 58% last month)", or what is missing when no lines are saved for a month. */
export function shareLine(share) {
  const n = (share && share.now) || {}, b = (share && share.before) || {};
  if (n.pct == null && b.pct == null) return 'BP in reference: no bank lines saved for this month or last month yet.';
  if (n.pct == null) return `BP in reference: no bank lines saved for this month yet (was ${b.pct}% last month).`;
  return `BP in reference: ${n.pct}% this month${b.pct == null ? '' : ` (was ${b.pct}% last month)`}.`;
}
/** The grey line under it: how many lines the share is out of. */
export const shareCount = (share) => `Money-in bank lines saved so far: ${(share && share.now && share.now.lines) || 0} this month, ${(share && share.before && share.before.lines) || 0} last month. A statement adds them when it is saved.`;
/** One member's counts: "3 of 4 payments without the BP number · the last one had it". */
export const rowLine = (r) => `${r.without} of ${r.lines} payment${r.lines === 1 ? '' : 's'} without the BP number${r.lastHad ? ' · the last one had it' : ''}`;

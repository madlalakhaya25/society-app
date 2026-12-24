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
  // 2.81.0: with the member's own pay link (e.link) the message carries it instead of the sign-in Pay page.
  const pay = `Your payment reference: ${e.bp}\n${e.link ? ownLine(e.link) : site ? `Pay here: ${site}/?go=pay` : 'Pay on the member page'}`;
  const some = list.length === 1 && Number(list[0].amount) < Number(c.amount) ? `${R(list[0].amount)} of ` : '';
  // 2.78.0 (the owner, 24 Dec 2026): no pay-ahead tip for a member on hold: what is late comes first. Kept for everyone else.
  const tip = e.hold ? '' : '\n\nTip: you can pay ahead for up to 6 contributions in the app, and they are paid for you automatically.';
  if (list.length === 1) return `Sawubona ${first(e.n)}. A reminder from ${soc.name || 'the society'}: ${some}the ${R(c.amount)} bereavement contribution for the late ${nameCase(c.person)} (${c.id}) is ${some ? 'still to pay' : 'due'}.${due}${hold}\n\n${pay}${tip}\n\nThank you!`;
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

/**
 * 2.81.0 (the owner, 24 Dec 2026): the line with a member's own pay link ({ url, until }), made by an admin for this message
 * (paylink.js). No code is needed to open it, so the member is asked to keep it to themselves.
 */
export function ownLine(link) {
  return `Your own pay page (no code needed): ${link.url}\nIt shows what you owe and where to send your proof. It works until ${fmtDate(new Date(link.until))}. Please keep it to yourself.`;
}
/** 2.81.0: the message for a pay link made on the member's page (Money > a member > Their own pay link). e: { n, bp }. */
export function payLinkMsg(soc, e, link) {
  return `Sawubona ${first(e.n)}. From ${soc.name || 'the society'}: your payment reference is ${e.bp}.\n${ownLine(link)}\n\nThank you!`;
}

const holdDay = (d) => (d ? fmtDate(new Date(d + 'T12:00:00+02:00')) : '');
/** 2.51.0, To do > On hold (holdtalk.js): the private WhatsApp message to a member on hold, written for the admin. r.link: their pay link. */
export function holdMsg(r) {
  const words = holdWords(r);
  return r.link ? `${words}\n\n${ownLine(r.link)}` : words; // 2.81.0: their own pay link, when the admin added one
}
function holdWords(r) {
  const hi = `Sawubona ${first(r.n)}, this is Busizwe Phuthuma. `;
  if (r.kind === 'leave') return `${hi}We saw that you asked to leave. We would love you to stay. Can we talk? If money is tight, we can agree on a day that works for you. You can still change your mind in the app. Siyabonga.`;
  if (r.kind === 'help') return `${hi}Thank you for telling us that you need help. This stays between you and the admins. You owe ${R(r.amount)} that is late. Which day would work for you? You can pay R75 at a time. Siyabonga.`;
  if (r.kind === 'passed') return `${hi}You hoped to pay ${R(r.amount)} by ${holdDay(r.until)}. If you have paid, thank you: please send us the proof. If not, please pay, or tell us how we can help. Only the admins know. Siyabonga.`;
  return answerMsg(r);
}
/**
 * The way back (the owner, 24 Dec 2026): "Just answer with a number". Most members on hold never open the app, so the three choices
 * come to them on WhatsApp; the admin saves the answer with the buttons on the card (1 a day, 2 needs help, 3 a note). The thank-you
 * only for those who helped a family before; R75 at a time, and when support is back (society-facts: paid and checked, the day after
 * the 72 hours end, counted from when the payment reaches us).
 */
function answerMsg(r) {
  const n = Number(r.helped) || 0, thanks = n ? ` You helped ${n} ${n === 1 ? 'family' : 'families'}. Thank you.` : '';
  const step = Number(r.levy) > 0 && Number(r.amount) > Number(r.levy) ? `You can pay ${R(r.levy)} at a time. ` : '';
  return `Sawubona ${first(r.n)}, this is Busizwe Phuthuma.${thanks}\n\n${R(r.amount)} is still to pay, so your family's support is on hold. We would love you to stay. Just answer with a number:\n*1* I will pay. On which day? (in the next 14 days)\n*2* I need help\n*3* I want to leave (you must also ask in the app)\n\n${step}Once everything late is paid and checked, support is back the day after the 72 hours end, counted from when your payment reaches us. Your payment reference: ${r.bp}. Only the admins know. Siyabonga.`;
}

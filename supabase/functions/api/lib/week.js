// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Two admin helpers of 2.26.0 (the owner's list of 19 Dec 2026), pure functions only (the actions are in adminweek.js):
//   remindToday   "Remind today": members who still owe an open contribution on day 3 or day 4 after it opened, before the hold
//                 on day 5. The admin page writes each WhatsApp message (shell.js callRemindMsg) and the admin sends them one after
//                 another ("Remind all"); the app cannot send WhatsApp on its own.
//   weekNumbers   "This week": the numbers for the owner (money in, open deaths, holds, payments waiting, flags, reminders) and each
//                 admin's work over 7 and 30 days, and weekText, the same numbers as a WhatsApp message with no member names.
import * as rules from './rules.js';

const DAY = 864e5;
const ms = (v) => rules.whenMs(v) || 0;
const saDay = (t) => new Date(t + 2 * 36e5).toISOString().slice(0, 10);
const dayNo = (d) => Date.parse(d + 'T00:00:00Z') / DAY;
/** Remind on these days after a contribution opened (it opens on day 0, the hold comes on day 5: rules.PAY_DAYS). */
export const REMIND_DAYS = [3, 4];

/** Which day after it opened this contribution is today, in South African dates (the day it opened is day 0). */
export const remindDay = (call, now = Date.now()) => (ms(call && call.openedAt) ? dayNo(saDay(now)) - dayNo(saDay(ms(call.openedAt))) : -1);

/** Does this member owe this open contribution now? The same members the hold check would put on hold (rules.holdsDue). */
function owes(m, c, society) {
  return m.status === 'active' && !(m.calls || {})[c.id] && rules.joinedInTime(m, c) && !(rules.feeInUse(society) && !rules.regPaid(m));
}

/**
 * The "Remind today" list: [{ bp, n, s, c, callId, day, owes: [callId…], owesCalls, reminded }], one row per member (the oldest contribution
 * on day 3 or 4 that they owe). Left out: members on hold already, members with extra time on it (an admin already spoke to them),
 * and contributions past their due time. reminded: an admin ticked a reminder for it today (adminMarkReminded): shown as done.
 *   members: member records   calls: open contributions   now: ms   society: the society (registration fee in use or not)
 *   waiting: payments waiting for a check (2.55.6: a contribution they pay is not asked for again, and a part they pay comes off)
 * owesCalls: everything they still owe, with the amounts (rules.owedCalls).
 */
export function remindToday(members = [], calls = [], now = Date.now(), society = {}, waiting = []) {
  const open = calls.filter((c) => c && c.open !== false && c.id).sort((a, b) => ms(a.openedAt) - ms(b.openedAt) || (a.id < b.id ? -1 : 1));
  const today = saDay(now), out = [];
  for (const m of members) {
    if (!m || !m.bp || m.onHold || m.mainDeceasedAt) continue; // never a reminder to a main member who died (To do, Main member passed away)
    const owesCalls = rules.owedCalls(society, m, open, waiting.filter((p) => p.bp === m.bp));
    const mine = open.filter((c) => owes(m, c, society) && owesCalls.some((x) => x.id === c.id));
    const c = mine.find((x) => REMIND_DAYS.includes(remindDay(x, now)) && !(m.extra || {})[x.id] && rules.callDue(x) && now < rules.memberDue(m, x));
    if (!c) continue;
    const r = (c.reminded || {})[m.bp];
    out.push({ bp: m.bp, n: m.name || '', s: m.surname || '', c: m.cell || '', callId: c.id, day: remindDay(c, now), owes: mine.map((x) => x.id), owesCalls, reminded: !!(r && ms(r.at) && saDay(ms(r.at)) === today) });
  }
  return out.sort((a, b) => (a.callId < b.callId ? -1 : a.callId > b.callId ? 1 : a.bp < b.bp ? -1 : 1));
}

/** The middle value (minutes), or null with nothing to count. */
export function median(list) {
  const v = list.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const i = Math.floor(v.length / 2);
  return v.length % 2 ? v[i] : Math.round((v[i - 1] + v[i]) / 2);
}

/**
 * The numbers for "This week" (the last 7 South African days, today included) and the admins' work over 7 and 30 days.
 *   payments: every payment   members: every member   calls: every contribution   flags: flags/{key} records   log: log lines
 *   'Took over a payment' (admin, at)   limit: what a family receives at most (R15,000)   now: ms
 * Returns { days: [{ day, n, amount }], moneyIn, moneyN, deaths: [{ id, collected, limit, short, daysLeft, paidBy }], onHold,
 *   newHolds, waiting: { n, oldestHours }, flags: { opened, closed }, reminders, admins: [{ name, d7, d30 }] } where d7 and d30 are
 *   { decided, medianMinutes, takeovers, reminders }.
 */
export function weekNumbers({ payments = [], members = [], calls = [], flags = [], log = [], limit = 15000, now = Date.now() } = {}) {
  const today = saDay(now), first = saDay(now - 6 * DAY);
  const inWeek = (t) => t && saDay(t) >= first && saDay(t) <= today;
  const since = (days) => (t) => t && t > now - days * DAY && t <= now;
  const days = [];
  for (let i = 6; i >= 0; i--) days.push({ day: saDay(now - i * DAY), n: 0, amount: 0 });
  const byDay = Object.fromEntries(days.map((d) => [d.day, d]));
  // Money in: payments confirmed on each day (when an admin confirmed them; the same money the ledger counts).
  for (const p of payments) {
    if (!p || p.status !== 'confirmed' || !inWeek(ms(p.decidedAt))) continue;
    const d = byDay[saDay(ms(p.decidedAt))];
    d.n += 1; d.amount = Math.round((d.amount + Number(p.amount || 0)) * 100) / 100;
  }
  // Open deaths: collected so far against the limit, counted as the payout counts it (payout.js collectedFor: each member marked
  // paid for it, by a payment or from credit, times the amount), and the days left to pay.
  const paidBy = {};
  for (const m of members) for (const [id, how] of Object.entries((m && m.calls) || {})) if (how) paidBy[id] = (paidBy[id] || 0) + 1;
  const deaths = calls.filter((c) => c && c.open).sort((a, b) => (a.id < b.id ? -1 : 1)).map((c) => {
    const collected = (paidBy[c.id] || 0) * Number(c.amount || 0), due = rules.callDue(c);
    const short = Math.max(0, Math.round((limit - collected) * 100) / 100);
    return { id: c.id, paidBy: paidBy[c.id] || 0, collected, limit, short, daysLeft: due ? Math.max(0, Math.ceil((due - now) / DAY)) : null };
  });
  // Holds: on hold now, and holds that began this week (the current ones and the ones that ended; never the app's own void ones).
  let onHold = 0, newHolds = 0;
  for (const m of members) {
    if (!m) continue;
    if (m.onHold) { onHold += 1; if (inWeek(ms(m.onHold.since))) newHolds += 1; }
    for (const h of m.holds || []) if (h && !h.void && inWeek(ms(h.since))) newHolds += 1;
  }
  const waitingList = payments.filter((p) => p && p.status === 'to-check');
  const oldest = waitingList.reduce((t, p) => (ms(p.receivedAt) && (!t || ms(p.receivedAt) < t) ? ms(p.receivedAt) : t), 0);
  const flagsOpened = flags.filter((f) => f && inWeek(ms(f.firstSeen))).length;
  const flagsClosed = flags.filter((f) => f && f.status === 'fine' && inWeek(ms(f.at))).length;
  // Reminders ticked as sent (any contribution), by day and by admin. 2.27.2: with the earlier ones for the same member (before),
  // not only the latest, so a member reminded on day 3 and again on day 4 counts twice.
  const reminds = [];
  for (const c of calls) {
    for (const r of Object.values((c && c.reminded) || {})) {
      for (const x of [r, ...((r && Array.isArray(r.before)) ? r.before : [])]) if (x && ms(x.at)) reminds.push({ at: ms(x.at), by: x.by || '' });
    }
  }
  const reminders = reminds.filter((r) => inWeek(r.at)).length;
  // Each admin's work: payments decided (confirmed or rejected), the median minutes from reaching the app to the decision,
  // take-overs and reminders.
  const names = new Set();
  const work = (days) => {
    const ok = since(days), per = {};
    const one = (n) => { names.add(n); return per[n] || (per[n] = { decided: 0, waits: [], takeovers: 0, reminders: 0 }); };
    for (const p of payments) {
      if (!p || !p.decidedBy || !['confirmed', 'rejected', 'undone'].includes(p.status) || !ok(ms(p.decidedAt))) continue;
      const w = one(p.decidedBy);
      w.decided += 1;
      if (ms(p.receivedAt) && ms(p.decidedAt) >= ms(p.receivedAt)) w.waits.push(Math.round((ms(p.decidedAt) - ms(p.receivedAt)) / 60e3));
    }
    for (const l of log) if (l && l.admin && ok(ms(l.at))) one(l.admin).takeovers += 1;
    for (const r of reminds) if (r.by && ok(r.at)) one(r.by).reminders += 1;
    return per;
  };
  const w7 = work(7), w30 = work(30);
  const pick = (w) => (w ? { decided: w.decided, medianMinutes: median(w.waits), takeovers: w.takeovers, reminders: w.reminders } : { decided: 0, medianMinutes: null, takeovers: 0, reminders: 0 });
  const admins = [...names].sort().map((name) => ({ name, d7: pick(w7[name]), d30: pick(w30[name]) }));
  return {
    from: first, to: today, days, moneyIn: Math.round(days.reduce((t, d) => t + d.amount, 0) * 100) / 100, moneyN: days.reduce((t, d) => t + d.n, 0),
    deaths, onHold, newHolds, waiting: { n: waitingList.length, oldestHours: oldest ? Math.floor((now - oldest) / 36e5) : null },
    flags: { opened: flagsOpened, closed: flagsClosed }, reminders, admins,
  };
}

const dd = (d) => { const [y, m, x] = d.split('-').map(Number); return `${x} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]}`; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * "Copy for WhatsApp": the week in a few lines for the owner, from weekNumbers. Counts only: no contribution amounts or progress,
 * no member names, no names of the people who passed away, and none of the words the society never uses (no claim, payout, cover,
 * insurance, premium or policy).
 */
export function weekText(w, societyName = 'Busizwe Phuthuma') {
  const lines = [`${societyName}: this week (${dd(w.from)} to ${dd(w.to)})`, ''];
  lines.push(`${plural(w.moneyN, 'payment', 'payments')} confirmed this week.`);
  if (w.deaths.length) {
    lines.push(`Open contributions: ${w.deaths.length}.`);
    for (const d of w.deaths) lines.push(`• ${d.id}${d.daysLeft != null ? `: ${d.daysLeft ? plural(d.daysLeft, 'day', 'days') + ' left to pay' : 'due today'}` : ''}.`);
  } else lines.push('Open contributions: none.');
  lines.push(`On hold now: ${w.onHold} (${plural(w.newHolds, 'new hold', 'new holds')} this week).`);
  lines.push(`Payments waiting to be checked: ${w.waiting.n}${w.waiting.n && w.waiting.oldestHours != null ? ` (the oldest waits ${w.waiting.oldestHours >= 48 ? plural(Math.floor(w.waiting.oldestHours / 24), 'day', 'days') : plural(w.waiting.oldestHours, 'hour', 'hours')})` : ''}.`);
  lines.push(`Flags: ${w.flags.opened} new, ${w.flags.closed} looked at and fine.`);
  lines.push(`Reminders sent: ${w.reminders}.`);
  lines.push('', 'Izandla Ziyagezana.');
  return lines.join('\n');
}

/** Words the society never uses, for the unit test of weekText and anything else written from these numbers. */
export const NEVER_WORDS = /\b(claims?|payouts?|cover|covered|insurance|insured|premiums?|polic(?:y|ies))\b/i;

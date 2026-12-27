// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Two admin helpers of 2.26.0 (the owner's list of 19 Dec 2026), pure functions only (the actions are in adminweek.js):
//   remindToday   "Remind today": members who still owe an open contribution on day 3 or day 4 after it opened, before the hold
//                 on day 5 (the way back, 24 Dec 2026: also the last day before a hold, and days 1 and 3 of a new hold; at most three
//                 for each contribution). The admin page writes each WhatsApp message (shell.js callRemindMsg) and the admin sends
//                 them one after another ("Remind all"); the app cannot send WhatsApp on its own. remindScore: "N reminded, N paid".
//   weekNumbers   "This week": the numbers for the owner (money in, open deaths, holds, payments waiting, flags, reminders) and each
//                 admin's work over 7 and 30 days, and weekText, the same numbers as a WhatsApp message with no member names.
import * as rules from './rules.js';
import { rand } from './fmt.js'; // 2.84.0: amounts as on every page ("R1,500")

const DAY = 864e5;
const ms = (v) => rules.whenMs(v) || 0;
const saDay = (t) => new Date(t + 2 * 36e5).toISOString().slice(0, 10);
const dayNo = (d) => Date.parse(d + 'T00:00:00Z') / DAY;
/** Remind on these days after a contribution opened (it opens on day 0, the hold comes on day 5: rules.PAY_DAYS). */
export const REMIND_DAYS = [3, 4];
/**
 * The way back (the owner, 24 Dec 2026): also on days 1 and 3 of a new hold (the day it began is day 0). Most members who came back
 * after a hold did so within 3 days, so that is when a kind word counts; after that they are in To do > On hold.
 */
export const HOLD_REMIND_DAYS = [1, 3];
/** At most this many reminders for one contribution to one member, before and during a hold together (too many messages put people off). */
export const REMIND_MOST = 3;
/** How many reminders this member has had for this contribution (the latest one and the earlier ones kept in before, adminMarkReminded). */
const remindCount = (c, bp) => { const r = ((c && c.reminded) || {})[bp]; return r && ms(r.at) ? 1 + (Array.isArray(r.before) ? r.before.length : 0) : 0; };
/** The last South African day before this member's hold for this contribution: the day before their own due day (normally day 4). */
const lastDay = (m, c) => { const due = rules.memberDue(m, c); return due ? saDay(due - DAY) : ''; };

/** Which day after it opened this contribution is today, in South African dates (the day it opened is day 0). */
export const remindDay = (call, now = Date.now()) => (ms(call && call.openedAt) ? dayNo(saDay(now)) - dayNo(saDay(ms(call.openedAt))) : -1);

/** Does this member owe this open contribution now? The same members the hold check would put on hold (rules.holdsDue). */
function owes(m, c, society) {
  return m.status === 'active' && !(m.calls || {})[c.id] && rules.joinedInTime(m, c) && !(rules.feeInUse(society) && !rules.regPaid(m));
}

/**
 * The "Remind today" list: [{ bp, n, s, c, callId, day, why, hold, sent, owes: [callId…], owesCalls, reminded }], one row per member.
 *   why 'day3' (or 'day4' for a contribution given a later due time): day 3 or 4 after it opened, before the hold
 *       'last'  the last day before their hold for it (the day before their own due day: day 4, or with extra time the day before
 *               it ends; a member with extra time gets only this one, as an admin already spoke to them)
 *       'hold1', 'hold3'  day 1 or 3 of a new hold (the way back, 24 Dec 2026), for the contribution the hold is for
 *   day: the day after it opened (before the hold) or the day of the hold   hold: on hold   sent: reminders so far for it
 * At most REMIND_MOST reminders for one contribution. Left out: contributions past their due time (before a hold), what they paid
 * or what a payment waiting for a check pays, and on hold: a member with any payment waiting for a check, and anyone holdOk(bp)
 * does not allow (adminweek.js: only those in To do > On hold who chose nothing and were not contacted, so never a family dealing
 * with a death). Without holdOk nobody on hold is reminded. reminded: an admin ticked a reminder for it today (adminMarkReminded).
 *   members: member records   calls: open contributions   now: ms   society: the society (registration fee in use or not)
 *   waiting: payments waiting for a check (2.55.6: a contribution they pay is not asked for again, and a part they pay comes off)
 *   holdCalls: closed contributions a hold is for (kept owing, member.arrears), with their reminders
 * owesCalls: everything they still owe, with the amounts (rules.owedCalls).
 */
export function remindToday(members = [], calls = [], now = Date.now(), society = {}, waiting = [], { holdOk = null, holdCalls = [] } = {}) {
  const open = calls.filter((c) => c && c.open !== false && c.id).sort((a, b) => ms(a.openedAt) - ms(b.openedAt) || (a.id < b.id ? -1 : 1));
  const byId = Object.fromEntries([...holdCalls, ...open].filter((c) => c && c.id).map((c) => [c.id, c]));
  const today = saDay(now), out = [];
  const doneToday = (c, bp) => { const r = (c.reminded || {})[bp]; return !!(r && ms(r.at) && saDay(ms(r.at)) === today); };
  const room = (c, bp) => doneToday(c, bp) || remindCount(c, bp) < REMIND_MOST;
  const row = (m, c, day, why, hold, owesCalls) => ({ bp: m.bp, n: m.name || '', s: m.surname || '', c: m.cell || '', callId: c.id, day, why, hold,
    sent: remindCount(c, m.bp), owes: owesCalls.map((x) => x.id), owesCalls, reminded: doneToday(c, m.bp) });
  for (const m of members) {
    if (!m || !m.bp || m.mainDeceasedAt) continue; // never a reminder to a main member who died (To do, Main member passed away)
    const mineWaiting = waiting.filter((p) => p.bp === m.bp);
    const owesCalls = rules.owedCalls(society, m, open, mineWaiting);
    if (m.onHold) {
      const h = m.onHold, c = byId[h.callId], day = ms(h.since) ? dayNo(today) - dayNo(saDay(ms(h.since))) : -1;
      if (!holdOk || !holdOk(m.bp) || !c || !HOLD_REMIND_DAYS.includes(day) || mineWaiting.length) continue;
      if (owesCalls.some((x) => x.id === c.id) && room(c, m.bp)) out.push(row(m, c, day, `hold${day}`, true, owesCalls));
      continue;
    }
    const why = (x) => (today === lastDay(m, x) ? 'last' : !(m.extra || {})[x.id] && REMIND_DAYS.includes(remindDay(x, now)) ? `day${remindDay(x, now)}` : '');
    const mine = open.filter((c) => owes(m, c, society) && owesCalls.some((x) => x.id === c.id));
    const c = mine.find((x) => rules.callDue(x) && now < rules.memberDue(m, x) && why(x) && room(x, m.bp));
    if (c) out.push(row(m, c, remindDay(c, now), why(c), false, owesCalls));
  }
  return out.sort((a, b) => (a.callId < b.callId ? -1 : a.callId > b.callId ? 1 : a.bp < b.bp ? -1 : 1));
}

/**
 * "N reminded, N paid" (the way back, 24 Dec 2026), for the admins on Remind today: the members reminded in the last 7 days, and how many
 * of them have since paid every contribution they were reminded about. calls: with their reminders (open ones, and closed ones a hold
 * is for). Counts only. It shows whether reminding helps; it does not prove that a reminder made anyone pay.
 */
export function remindScore(members = [], calls = [], now = Date.now()) {
  const byBp = Object.fromEntries(members.filter((m) => m && m.bp).map((m) => [m.bp, m])), asked = {};
  for (const c of calls) for (const [bp, r] of Object.entries((c && c.reminded) || {})) if (r && ms(r.at) > now - 7 * DAY && ms(r.at) <= now) (asked[bp] = asked[bp] || []).push(c.id);
  const who = Object.keys(asked);
  return { reminded: who.length, paid: who.filter((bp) => asked[bp].every((id) => ((byBp[bp] || {}).calls || {})[id])).length };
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
 *   newHolds, waiting: { n, oldestHours }, flags: { opened, closed }, reminders, admins: [{ name, d7, d30 }], withdrawn: [{ no, bp, amount,
 *   by, why, at }] (2.82.0), proposals: { made, confirmed, amount, rejected, putBack, expired } (2.84.0: Claude's proposals, counts and
 *   rands only) } where d7 and d30 are
 *   { decided, medianMinutes, takeovers, reminders }.
 */
export function weekNumbers({ payments = [], members = [], calls = [], flags = [], log = [], proposals = [], limit = 15000, now = Date.now() } = {}) {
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
  // 2.82.0: payments the admin who recorded them withdrew this week (withdraw.js), newest first: who, when and why, for the other admins.
  // 2.85.0: a copy two admins removed from Claude's proposal (withdrawn.prop) is counted with the bank-line tools, not here.
  // 2.102.0: nor one closed because its slip was linked to the same payment (linkslip.js): no recording was taken back.
  const withdrawn = payments.filter((p) => p && p.status === 'withdrawn' && p.withdrawn && !p.withdrawn.prop && !p.withdrawn.linkedTo && inWeek(ms(p.withdrawn.at)))
    .sort((a, b) => ms(b.withdrawn.at) - ms(a.withdrawn.at))
    .map((p) => ({ no: p.no, bp: p.bp || '', amount: Number(p.amount || 0), by: String(p.withdrawn.by || ''), why: String(p.withdrawn.why || ''), at: ms(p.withdrawn.at) }));
  // 2.84.0: Claude's proposals this week (adminproposals.js): made, confirmed (and the rands they changed), turned down, put back and
  // expired. Counts and rands only: never a member, a payment or an admin.
  const claude = proposals.filter((p) => p && p.kind !== 'putBack');
  const conf = claude.filter((p) => p.status === 'confirmed' && inWeek(ms((p.confirmed || {}).at)));
  const lapsed = (p) => (p.status === 'expired' && inWeek(ms(p.expiredAt))) || (['proposed', 'accepted'].includes(p.status) && ms(p.expiresAt) && ms(p.expiresAt) <= now && inWeek(ms(p.expiresAt)));
  const props = { made: claude.filter((p) => inWeek(ms(p.createdAt))).length, confirmed: conf.length,
    amount: Math.round(conf.reduce((t, p) => t + Math.abs(Number((p.change || {}).diff || 0)), 0) * 100) / 100,
    asked: claude.filter((p) => p.status === 'asked' && inWeek(ms((p.asked || {}).at))).length, // topUp: asked as a top-up, confirmed in To do
    rejected: claude.filter((p) => p.status === 'rejected' && inWeek(ms((p.rejected || {}).at))).length,
    putBack: proposals.filter((p) => p && p.kind === 'putBack' && p.status === 'confirmed' && inWeek(ms((p.confirmed || {}).at))).length, expired: claude.filter(lapsed).length };
  // 2.85.0: the bank-line tools confirmed this week (counts only): copies removed, bank lines tied to money added by hand, methods set.
  const tool = (k) => conf.filter((p) => p.kind === k).length;
  const bankTools = { copies: tool('removeCopy'), ties: tool('tieHandMoney'), methods: tool('setMethod'), moves: tool('moveToLine'), declines: tool('declinePending'), bookings: tool('bookBankLine'),
    dates: tool('setPaidDate'), undone: tool('undoCounted'), pairs: tool('pairCorrection') }; // 2.86.0: moves; 2.88.0: declines, bookings; 2.88.1: dates (2.91.7: insides and unties retired, none made); 2.105.0: undone, pairs
  // 2.85.2 (the owner, 25 Dec 2026): confirmed by a super admin as second admin although Claude works for them (held responsible): a
  // proposal or put-back (confirmed.override) and a top-up Claude suggested (override on the payment). A count only.
  const overrides = proposals.filter((p) => p && p.status === 'confirmed' && (p.confirmed || {}).override && inWeek(ms(p.confirmed.override.at))).length
    + payments.filter((p) => p && p.status === 'confirmed' && p.override && inWeek(ms(p.override.at))).length;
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
    flags: { opened: flagsOpened, closed: flagsClosed }, reminders, admins, withdrawn, proposals: props, bankTools, overrides,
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
  if ((w.withdrawn || []).length) lines.push(`Recordings withdrawn by the admin who made them: ${w.withdrawn.length}.`); // 2.82.0: a count only
  const q = w.proposals; // 2.84.0: counts and rands only
  if (q && (q.made || q.confirmed || q.asked || q.rejected || q.putBack || q.expired)) lines.push(`Claude's proposals: ${q.made} made, ${q.confirmed} confirmed (${rand(q.amount)}), ${q.rejected} turned down, ${q.putBack} put back${q.asked ? `, ${q.asked} asked as top-ups` : ''}${q.expired ? `, ${q.expired} expired` : ''}.`);
  const t = w.bankTools; // 2.85.0: counts only
  if (t && (t.copies || t.ties || t.methods || t.moves || t.declines || t.bookings || t.dates || t.undone || t.pairs)) lines.push(`Bank-line tools: ${plural(t.copies, 'copy', 'copies')} removed, ${plural(t.ties, 'bank line', 'bank lines')} tied to money added by hand, ${plural(t.methods, 'method', 'methods')} set${t.moves ? `, ${plural(t.moves, 'payment moved to its own bank line', 'payments moved to their own bank lines')}` : ''}${t.declines ? `, ${plural(t.declines, 'waiting payment turned down', 'waiting payments turned down')}` : ''}${t.bookings ? `, ${plural(t.bookings, 'bank line booked', 'bank lines booked')}` : ''}${t.dates ? `, ${plural(t.dates, 'paid date set', 'paid dates set')}` : ''}${t.undone ? `, ${plural(t.undone, 'payment that should not count undone', 'payments that should not count undone')}` : ''}${t.pairs ? `, ${plural(t.pairs, 'correction paired', 'corrections paired')}` : ''}.`);
  if (w.overrides) lines.push(`Confirmed by a super admin as second admin (held responsible): ${w.overrides}.`); // 2.85.2: a count only
  lines.push('', 'Izandla Ziyagezana.');
  return lines.join('\n');
}

/** Words the society never uses, for the unit test of weekText and anything else written from these numbers. */
export const NEVER_WORDS = /\b(claims?|payouts?|cover|covered|insurance|insured|premiums?|polic(?:y|ies))\b/i;

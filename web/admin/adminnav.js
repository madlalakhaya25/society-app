// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Where each admin job lives since 2.10.0 ("one place per job"), as small rules with no screen, so the unit tests can check them:
// the old screen names that now open another place, which bottom-bar button lights up, the To do rows and their counts,
// and the money ledger added up by month. Nothing here touches the page or the server.
import { holdsLine, payoutsForMe } from './adminux.js';
import { aloneFix } from './alone.js'; // 2.89.0: which fixes always need two people
import { rand as R } from './fmt.js';

/**
 * Old screen names open the place where that job is now, so old links, WhatsApp messages, notifications and the phone's Back
 * button still land somewhere sensible. who: { owner, full, super }. tab: the To do list asked for, if any. Returns { v } (the
 * screen) and, for some, the Find filter, the To do group (tab) and the part of it to show (at), the ledger view or the part of the
 * page to show.
 *   2.9.0: send (WhatsApp messages), ideas, bank (Match bank statement).
 *   2.10.0: home (To do is the first screen); reg, nofam and paused (Find filters); dups (Possible doubles in To do);
 *   deposits (2.90.0: in Bank and fixes, Checks on all records; 2.92.8: its open deposits, on This statement); report (the ledger's "By month" view; 2.99.5: also Other money); money (the Money button).
 *   2.32.0: week, errors, usage (Insights) and thisweek are one page, This week (full admins); waiting is Society settings (super
 *   admins); the old To do lists are parts of the 8 groups (todoTab), so an old list name opens its group at that part.
 *   2.91.2 (tidier screens): notice and helpcell are parts of Society settings (every admin opens it and sees what they may change);
 *   problems and storage are parts of App health (health), and so are errors and usage for super admins and the owner.
 */
export function moved(v, who = {}, tab = '') {
  const full = !!who.full;
  if (v === 'home') return { v: 'todo' };
  if (v === 'send') return { v: 'find' };
  // 2.91.2: the problems list (errors) and the owner's numbers (usage) are in App health, for those who may see them there.
  if ((v === 'errors' || v === 'usage') && (who.super || who.owner)) return { v: 'health', at: v === 'usage' && who.owner ? 'numbers' : 'problems' };
  if (['week', 'errors', 'usage', 'thisweek'].includes(v)) return { v: full ? 'thisweek' : 'more' }; // 2.32.0: one page, This week
  if (v === 'ideas') return { v: 'more' };
  // 2.90.0: the statement is one page, Bank and fixes (bankgap): the old check opens it at its line by line check, and Bank deposits is
  // on its second part, Checks on all records (fixmoney).
  // 2.92.4 (one statement, one list): the line by line check is This statement's Totals and Excel fold; its old names open it there.
  if (v === 'bank' || v === 'reconcile' || v === 'moneycheck') return full ? { v: 'bankgap', at: 'totals' } : { v: 'todo' };
  if (v === 'reg') return { v: 'find', filter: 'fee' };
  if (v === 'nofam') return { v: 'find', filter: 'nofam' };
  if (v === 'paused') return { v: 'find', filter: 'paused' };
  if (v === 'dups') return { v: 'todo', tab: 'doubles' };
  // 2.92.8: the old deposits list is retired: its open deposits are rows on This statement, under Say who paid.
  if (v === 'deposits') return full ? { v: 'bankgap', at: 'olddeps' } : { v: 'todo' };
  if (v === 'report') return full ? { v: 'ledger', mode: 'month' } : { v: 'todo' };
  if (v === 'money') return { v: 'calls' };
  // 2.21.0: the start of the waiting period is for super admins; 2.32.0: with Extra time, on one page, Society settings.
  if (v === 'waiting') return { v: who.super ? 'society' : 'more' };
  // 2.91.2: Society settings opens for every admin: the notice (every admin), the help number (full admins) and, for super admins,
  // the loading picture and the society's rules. The old Member notice and Help number open it at that part.
  if (v === 'society') return { v: 'society' };
  if (v === 'notice' || v === 'helpcell') return { v: 'society', at: v === 'helpcell' && full ? 'help' : 'notice' };
  // 2.106.0 (WO-12c): Claude's proposals is only its switch and limits now, a part of Society settings (full admins).
  if (v === 'proposals') return full ? { v: 'society', at: 'claude' } : { v: 'more' };
  // 2.31.0: the nightly money check is for full admins. 2.92.6: its page is folded into Checks on all records, which the old name opens
  // (at the failing check when a link names it: its tab).
  if (v === 'nightcheck') return full ? { v: 'fixmoney' } : { v: 'todo' };
  // 2.64.0: Errors and slow calls (super admins and the owner); 2.66.0: Storage and backups (super admins); 2.91.2: both are parts of
  // App health, which super admins and the owner open.
  if (v === 'health') return { v: who.super || who.owner ? 'health' : 'more' };
  if (v === 'problems') return who.super || who.owner ? { v: 'health', at: 'problems' } : { v: 'more' };
  if (v === 'storage') return who.super ? { v: 'health', at: 'storage' } : { v: 'more' };
  // 2.47.0: Other tasks is only Confirm with one tap now (Needs your approval is on To do), so the old page opens that list. 2.106.0: it
  // is a part of Approvals, no longer in More; the old name opens Approvals there.
  if (v === 'othertasks') return full ? { v: 'todo', tab: 'confirm' } : { v: 'more' };
  // 2.47.0: Other tools was a page in More (super admins). 2.92.6: it is the fold "Other tools (super admin)" at the end of Checks on all
  // records; the old name opens the page there.
  if (v === 'othertools') return who.super ? { v: 'fixmoney', at: 'tools' } : { v: 'more' };
  // 2.56.1: Admins and PINs, and Privacy and rules, are the owner's (More shows them only to the owner; the server refuses the rest).
  if ((v === 'admins' || v === 'popiastats') && !who.owner) return { v: 'more' };
  if (v === 'todo' && tab) return { v: 'todo', ...todoTab(tab, full) };
  // 2.41.0: Repair tools is Fix the money now; the old name (links, Back) opens it.
  if (v === 'tools') v = 'fixmoney';
  if (['quick', 'bankgap', 'cash', 'joinfees', 'reftip', 'ledger', 'add', 'fixmoney', 'inbox', 'payers'].includes(v) && !full) return { v: v === 'add' ? 'find' : v === 'payers' ? 'more' : 'todo' }; // money and repair screens are for full admins (2.26.0: Payers too; 2.87.0: Approvals, 'inbox', goes to To do; 2.90.0: Fix the money too, it is in Money now)
  return { v };
}

/** Which bottom-bar button (To do, Find, Money, More) is lit on each screen. 2.32.0: Families to pay (topay) is in Money. 2.90.0: so are the fixes and Payers. */
export const NAV_GROUP = {
  todo: 'todo', nightcheck: 'calls', inbox: 'todo', find: 'find', add: 'find', member: 'find',
  calls: 'calls', quick: 'calls', bankgap: 'calls', fixmoney: 'calls', cash: 'calls', joinfees: 'calls', payers: 'calls', reftip: 'calls', ledger: 'calls', topay: 'calls',
  more: 'more', othertasks: 'todo', how: 'more', log: 'more', health: 'more', thisweek: 'more', pin: 'more', look: 'more', society: 'more', othertools: 'calls', admins: 'more', popiastats: 'more',
};

/**
 * The To do rows (2.32.0: 15 rows became 8 groups), in the order they show and are worked: [key, label, grey line, money only].
 * "Start with the next one" opens the first row with something waiting; the button at the end of each list opens the next one.
 * Empty rows are not shown. Approved support requests are not here: they are "Families to pay" in Money (toPayCount).
 * 2.11.2: no "Not found in the bank" row: a payment the admins confirmed is taken as received.
 */
export const TODO_ROWS = [
  ['payments', 'Payments to check', '', true],
  ['approvals', 'Family changes', '', false],
  // 2.34.0: family payment proof (payouts with no proof after 7 days) is back under Support requests.
  ['requests', 'Support requests', 'Death reports to check, and families to phone', false],
  // 2.32.0: everything one admin asked and a different full admin decides, in one group. 2.34.0 (the owner's trim of 19 Dec 2026):
  // only the things that still need a second admin (TWO_ADMIN_FIXES, and cellphone numbers). Each part says who asked. 2.127.0: called
  // Approvals, the page it opens (before, Needs your approval).
  ['second', 'Approvals', 'Asked by another admin', true],
  // 2.34.0: what one full admin confirms with one tap: Claude's payer links, and what was asked of a second admin before 2.34.0
  // that now needs only one (any full admin, the one who asked included).
  ['confirm', 'Confirm with one tap', 'Who pays for whom, and things asked before this update', true],
  ['doubles', 'Possible doubles', 'Money twice, a person on two lists, one member twice', false],
  // 2.34.0: "Check these" (Claude's warnings) is gone from To do; the warnings are on each member's page, read only.
  ['codes', 'Sign-in links to send', 'Members who asked for a new secret code', true],
  // 2.93.0 (fewer money tools, the owner, 26 Dec 2026): one "Talk to them today" list: Remind today (2.26.0: members who still owe
  // on day 3, the last day before a hold, and days 1 and 3 of a new hold) and On hold: talk to them (2.51.0: members on hold who chose
  // I am staying, I need help or I want to leave, and those who have not chosen yet), with Reference reminders at the end. Every mark
  // and WhatsApp link of both lists stays; the old names (remind, holds) open their part.
  ['talk', 'Talk to them today', 'Remind before a hold, and members on hold', true],
];
/**
 * The parts of a group (2.32.0), in the order they show on its page: [part, group, heading]. A part is one of the old To do lists;
 * its key is still the list's name, so old links (todoTab) and the code that draws each list keep working.
 *   copies (2.22.0): confirmed payments Claude says are copies; two full admins undo the ticked ones (copies.js; 2.89.0).
 *   phone (2.17.0): names on a death certificate that do not match the list, until an admin has phoned the family.
 *   fixes (2.31.0) and cells (2.29.0): waiting for a different full admin (2.34.0: only the TWO_ADMIN_FIXES kinds of fixes).
 *   payerlinks (2.26.0): Claude's suggestions, one full admin confirms. 2.34.0: oldfixes (fixes of the other kinds), credits and
 *   extra, asked of a second admin before 2.34.0, now confirmed by any full admin, the one who asked included.
 *   onward: a family payment with no proof after 7 days (2.34.0: under Support requests again).
 *   2.34.0: flags (Claude's warnings) are no longer a part; an old link to them opens the rows.
 */
export const TODO_PARTS = [
  ['payments', 'payments', 'Payments to check'], ['copies', 'payments', 'Payments recorded twice'],
  ['approvals', 'approvals', 'Family changes'],
  ['phone', 'requests', 'Phone the family'], ['requests', 'requests', 'Death reports to check'], ['onward', 'requests', 'Family payment proof'], ['kin', 'requests', 'Main member passed away'],
  ['fixes', 'second', 'Undos and fixes'], ['cells', 'second', 'Cellphone changes'],
  // 2.56.1 (item 1 of the admin review): a family payment filled in and waiting for this admin's approval (they are on the list).
  ['payouts', 'second', 'Family payments to approve'],
  ['payerlinks', 'confirm', 'Who pays for whom'], ['oldfixes', 'confirm', 'Fixes asked before this update'], ['credits', 'confirm', 'Money paid ahead'],
  ['extra', 'confirm', 'Extra days asked before this update'],
  ['doubles', 'doubles', 'Possible doubles'],
  ['codes', 'codes', 'Sign-in links to send'],
  ['remind', 'talk', 'Remind today'], ['holds', 'talk', 'On hold: talk to them'], ['refs', 'talk', 'Reference reminders'], // 2.93.0
];
/**
 * 2.34.0 (the owner's trim of 19 Dec 2026): the fixes that still need a different full admin, the same list as the server's
 * (supabase/functions/api/lib/fixes.js TWO_ADMIN_FIXES; a unit test checks): undoing a confirmed payment, paying a family more than
 * the bank has shown, moving a bank line, the day a person was asked for and the start of the waiting period; 2.37.0: and restoring a
 * payment undone by mistake as a copy; 2.38.0: and the one-time repair of a missing "Used for" credit line; 2.39.1: and the one-time repair of holds after a restore; 2.40.0: and the bulk bank line repair; 2.41.0: and money out from the bank statement booked in the ledger; 2.55.1: and taking credit off a member; 2.56.0: and many likely bank line ties at once (tieLines); 2.76.0: and correcting money out that is not in the bank (otherCorrect); 2.76.0: and stopping a wrongly approved request before the family is paid (stopCall); 2.85.0: and untying a bank line from money added by hand (untieHand); 2.101.0: and a joining fees group (joinFees). A fix of another kind waiting from before 2.34.0 is for any full admin.
 */
export const TWO_ADMIN_FIXES = Object.freeze(['undoPayment', 'undoClosedPayment', 'reversePayment', 'overBanked', 'moveLine', 'askedDay', 'waitFrom', 'wait3From', 'restorePayment', 'usedLine', 'holdChain', 'bankRepair', 'bookOut', 'takeCredit', 'earlyHelp', 'earlyBack', 'earlyMore', 'moveHelp', 'finalEarly', 'tieLines', 'kinTakeover', 'kinUndo', 'leftUndo', 'otherCorrect', 'tieBatch', 'stopCall', 'untieHand', 'joinHand', 'undoOther', 'joinFees', 'closeMonth', 'reopenMonth']);
/** A fix still for a different full admin than the one who asked. A fix with no kind is treated as one (the safe side). */
export const needsSecond = (f) => !f || !f.kind || TWO_ADMIN_FIXES.includes(f.kind);
/**
 * A fix that needs a different full admin (or the super admin alone, alone.js), as its card and Approvals show it: the TWO_ADMIN_FIXES
 * kinds, and since 2.89.0 an undo of Claude's copies too (the server's fixes.js approveBlock asks a different admin again). To do's and
 * More's counts use it as well, so they match the sections of Approvals.
 */
export const fixTwo = (f) => needsSecond(f) || (f || {}).kind === 'undoCopies';
/**
 * Approving a fix that needs a second admin is tap twice, as before. Of the fixes asked before 2.34.0 that now need one full admin,
 * the destructive ones (undoing Claude's copies, marking members as left) are tap twice too, as the buttons that asked for them
 * were; a paid date or a proof is one tap.
 */
export const TAP_TWICE_FIXES = Object.freeze(['undoCopies', 'memberLeft', 'closeRemove']);
export const tapTwice = (f) => needsSecond(f) || TAP_TWICE_FIXES.includes(f.kind);
/**
 * 2.35.0 (To do layout A, the owner's choice of 19 Dec 2026: "the dashboard looks too busy"): Confirm with one tap is not on To do:
 * it was one row in More, with its count on the More button. 2.106.0: it is a part of Approvals, counted there. 2.47.0 (the owner, 22 Dec
 * 2026: approvals "feel far or confusing"): Needs a second admin came back from there to the top of To do as one row, Needs your
 * approval, shown only when something waits for this admin. Who may approve what is the same; only where it is shown changes.
 */
export const OTHER_TASKS = Object.freeze(['confirm']);
export const isOther = (key) => OTHER_TASKS.includes(key);
/** The rows To do shows (and counts on its button), and Confirm with one tap (2.106.0: counted on Approvals' row). */
export const mainRows = (rows) => rows.filter((r) => !isOther(r.key));
export const otherRows = (rows) => rows.filter((r) => isOther(r.key));
/** The parts of one group, in order: [[part, heading], …]. */
export const partsOf = (group) => TODO_PARTS.filter((p) => p[1] === group).map((p) => [p[0], p[2]]);
/**
 * A To do list name, old or new, as { tab: the group, at: the part to show } (2.32.0). Old names (credits, extra, payerlinks,
 * flags, onward, copies, phone, cells, fixes) open their group at that part. A money group for a limited admin, or a name the app
 * does not know (notseen, before 2.11.2), opens the rows: { tab: '' }.
 */
export function todoTab(name, full = true) {
  const p = TODO_PARTS.find((x) => x[0] === name), group = p ? p[1] : TODO_ROWS.some((r) => r[0] === name) ? name : '';
  const row = TODO_ROWS.find((r) => r[0] === group);
  if (!row || (row[3] && !full)) return { tab: '' };
  return p && p[0] !== group ? { tab: group, at: p[0] } : { tab: group };
}
/** 2.51.0: the members on hold an admin must do something about: each one asking for help or whose day passed (not contacted yet), each
 * ready to leave. 2.99.3 (the owner, 27 Dec 2026): those who have not chosen yet are not in the number (from 2.55.3 they were 1, however
 * many); the row stays and says how many (noChoice, quiet in todoRows). A promise that still runs needs nothing. */
export function holdsToDo(rows) {
  const open = rows.filter((r) => !r.told);
  return open.filter((r) => ['help', 'passed'].includes(r.kind)).length + rows.filter((r) => r.kind === 'leave' && r.ready).length;
}
/** 2.55.3: the members on hold who have not chosen in the app and were not contacted yet: said on the row, never counted. */
export const noChoice = (rows) => rows.filter((r) => r.kind === 'silent' && !r.told).length;
/** The groups only full admins (money) see. */
export const FIN_LISTS = TODO_ROWS.filter((r) => r[3]).map((r) => r[0]);

/** The payout version an admin sees on a request (0: nothing filled in), and the last one it ever had: one that was paid or taken back counts too. */
export const payoutSeen = (x) => { const v = Number(((x || {}).payout || {}).version || 0); return { sawVersion: v, sawLast: Math.max(v, Number((x || {}).payoutVersion || 0)) }; };
/** 2.126.0: one item of a list as the admin saw it. Another one later: another admin changed it. */
export const itemMark = (list, x) => (list !== 'requests' ? String(x.id || x.no || x.bp)
  : [x.no, x.status, (x.payout || {}).amount || 0, ...Object.values(payoutSeen(x))].join(' '));
/**
 * 2.126.0: what the open list of To do shows, in its order, as one text. Its buttons go by the place in the list, so when this is another
 * after the lists were read again, the page is drawn again, and until then no button decides anything (todo.js listMoved). Before, only the
 * number of items was compared: one gone and one new was the same number. Payments to check go by their own numbers.
 */
export function listMark(tab, todo, extra) {
  const t = todo || {}, e = extra || {}, pay = (p) => `${p.no} ${p.amount} ${p.status}`;
  const req = (t.requests || []).map((x) => itemMark('requests', x));
  const of = { payments: [], topay: [req, (t.fixes || []).map((x) => x.no)], requests: [req, (t.phone || []).map((x) => x.no)],
    doubles: [(t.doubles || []).map((d) => [pay(d.a), pay(d.b)]), ((e.alerts || {}).same || []).map((x) => [x.a, x.b]), ((e.dups || {}).twice || []).map((x) => x.key || x.bp)] };
  return JSON.stringify([tab || '', of[tab] || (t[tab] || []).map((x) => itemMark(tab, x))]);
}
/** An open support request (to check): pending or disputed. A name hold is one too. Approved, paid and rejected are not. */
const openRequest = (x) => !!x && (!x.status || ['pending', 'disputed'].includes(x.status));
/** 2.50.0: approved, and its contribution waits its turn (one contribution at a time): nothing to pay the family from yet. */
export const waitsInLine = (x) => !!(x && x.status === 'approved' && x.inLine && !x.callId);
/** Approved support requests: Families to pay, at the top of Money (2.32.0), counted on the Money button, not in To do. */
export const toPayCount = (todo) => ((todo && todo.requests) || []).filter((x) => x && x.status === 'approved' && !waitsInLine(x)).length;

/**
 * The To do rows with their counts. todo: the lists loaded from the server (payments, approvals, requests, phone, codes, credits,
 * cells, fixes, doubles, copies); extra: { alerts (adminAlerts, full admins), dups (adminDuplicates: people listed twice), more
 * (adminTodoMore, 2.26.0: remind, extra, payerLinks) }. me: this admin's email (what they asked for themselves is not
 * counted: a different admin decides it). Limited admins never get a money row, and their "Possible doubles" counts only people
 * listed twice. Returns every row (n may be 0), each with parts: { part: count } for its page.
 * 2.32.0: Support requests counts each request once, by its number, even when it is also in Phone the family (a name hold).
 * 2.34.0: Claude's warnings (flags) are never counted; what one full admin confirms (Confirm with one tap) is counted for every full
 * admin, the one who asked included; only Needs your approval leaves out what this admin asked (waitingForOther).
 * 2.56.1: who ({ approvers, bp }): Needs your approval also counts the family payments waiting for this admin's approval.
 */
/**
 * 2.89.0: does what this admin (me) asked for wait for a different admin? Always, except when they confirm alone (alone: state.js aloneNow)
 * and it is not one of the kinds that need two people whatever the setting says (alone.js aloneFix). fix: a fix (F-), else a cellphone change.
 */
export const asksOther = (x, me, alone = false, fix = false) => !!me && !!x && String(x.askedByEmail || '').toLowerCase() === me && !(alone === true && (!fix || aloneFix(x.kind)));
export function todoRows(todo, extra, isFull, me = '', who = {}) {
  const t = todo || {}, x = extra || {}, a = (isFull && x.alerts) || {}, len = (v) => (Array.isArray(v) ? v.length : 0);
  const m = x.more || {}, list = (v) => (Array.isArray(v) ? v : []);
  const more = { remind: list(m.remind), extra: list(m.extra), payerLinks: list(m.payerLinks) };
  // 2.36.0: Who pays for whom counts the payers to check (one per payer), and 1 for the "No check needed" card when it is there.
  const tidy = m.payerTidy || {}, tidyOne = Number(tidy.quietPayers || 0) + Number(tidy.junk || 0) > 0 ? 1 : 0;
  const listed = len(x.dups && x.dups.pairs) && Math.max(len(x.dups.pairs), Number(x.dups.total) || 0);
  // 2.19.0: the next of kin listed again as a dependant on one list; a merge already waiting is counted in Family changes instead.
  const twice = ((x.dups && x.dups.twice) || []).filter((p) => !p.waiting).length;
  const open = list(t.requests).filter(openRequest), phone = list(t.phone);
  // 2.89.0, each waiting thing once: a pair Claude says is a payment recorded twice counts there only, not in Possible doubles too (its
  // card stays there; said "Not a copy", it counts there again); and a main member who passed away counts as the fix to approve once the
  // next of kin's takeover was asked. A pair that stops a waiting payment always counts.
  const copyPairs = new Set(list(t.copies).map((c) => [c.no, c.copyOf].sort().join('+')));
  const pairs = list(t.doubles).filter((d) => len(d && d.stops) || !copyPairs.has(d && d.key)).length;
  const asked = new Set(list(t.fixes).filter((f) => !f.done && f.kind === 'kinTakeover').map((f) => f.bp).filter(Boolean));
  const count = {
    payments: len(t.payments), approvals: len(t.approvals), requests: open.length, phone: phone.length,
    codes: list(t.codes).filter((c) => !c.sent).length, credits: isFull ? list(t.credits).filter((c) => !c.done).length : 0,
    cells: isFull ? list(t.cells).filter((c) => !c.done && !asksOther(c, me, who.alone)).length : 0,
    // 2.56.1: who: { approvers (the owner's list), bp (this admin's own membership, if known) }.
    payouts: isFull && me ? payoutsForMe(t.requests, who.approvers, { email: me, bp: who.bp }).length : 0,
    fixes: isFull ? list(t.fixes).filter((f) => !f.done && fixTwo(f) && !asksOther(f, me, who.alone, true)).length : 0,
    oldfixes: isFull ? list(t.fixes).filter((f) => !f.done && !fixTwo(f)).length : 0,
    doubles: (isFull ? pairs + len(a.same) : 0) + listed + twice,
    onward: len(a.onward), kin: isFull ? list(m.kin).filter((k) => !asked.has(k && k.bp)).length : 0, copies: isFull ? list(t.copies).filter((c) => !c.notYou).length : 0, // 2.89.0: not the ones that wait for another admin (notYou)
    // 2.26.0 (adminTodoMore, full admins): reminders not yet sent today, extra time still waiting (2.34.0: asked before 2.34.0, for
    // any full admin), payer links.
    remind: isFull ? more.remind.filter((r) => !r.reminded).length : 0, extra: isFull ? more.extra.length : 0,
    holds: isFull ? holdsToDo(list(m.holds)) : 0,
    payerlinks: isFull ? len(more.payerLinks) + tidyOne : 0,
  };
  const quiet = isFull ? noChoice(list(m.holds)) : 0;
  const seen = list(t.payments).filter((p) => p.seenOnStatement && (!p.seenOnStatement.robot || !!(p.seenOnStatement.ok && p.seenOnStatement.ok.by))).length; // 2.72.3: Claude's mark once a person confirmed it
  // 2.18.0: how many support requests are on a name hold, for the red "Names do not match" label on the Support requests row.
  const held = open.filter((r) => r.nameHold).length;
  // 2.23.0: how many open requests have a hold stop (holdClash), for the red "Support was on hold" label.
  const clash = open.filter((r) => r.holdClash).length;
  const requests = new Set([...open, ...phone].map((r) => r && r.no).filter(Boolean)).size;
  return TODO_ROWS.filter(([, , , fin]) => isFull || !fin).map(([key, label, sub]) => {
    const parts = Object.fromEntries(partsOf(key).map(([p]) => [p, count[p] || 0]));
    const n = key === 'requests' ? requests + parts.onward + parts.kin : Object.values(parts).reduce((s, v) => s + v, 0);
    const named = partsOf(key).filter(([p]) => p !== key && parts[p]).map(([p, h]) => `${h} ${parts[p]}`);
    // 2.56.1 (item 14 of the admin review): "3 answered, 10 not contacted yet" (2.99.3: the number counts only those who answered).
    // 2.93.0: on the one "Talk to them today" row, after Remind today's count.
    const grey = key === 'payments' ? [seen ? `${seen} already seen in the bank` : '', ...named].filter(Boolean).join(' · ')
      : key === 'talk' && quiet ? [parts.remind ? `Remind today ${parts.remind}` : '', `On hold: ${holdsLine(list(m.holds))}`].filter(Boolean).join(' · ')
        : key === 'doubles' && !isFull ? 'The same name on two family lists, or twice on one' : named.length && key !== 'requests' ? named.join(' · ')
          : key === 'requests' && parts.onward ? `${sub} · Family payment proof ${parts.onward}` : sub;
    return { key, label, n, parts, sub: grey, ...(key === 'talk' && quiet ? { quiet } : {}), ...(key === 'requests' && held ? { hold: held } : {}), ...(key === 'requests' && clash ? { clash } : {}) };
  });
}
/** 2.47.0: how many things this admin asked for still wait for another admin (the "Waiting for another admin" part and its To do row, "With another admin"). */
export function waitingForOther(todo, me = '', alone = false) { // 2.89.0: alone: what they confirm themselves is on the "Needs your approval" row
  const t = todo || {}, open = (x) => !!x && !x.done;
  return (t.fixes || []).filter((f) => open(f) && fixTwo(f) && asksOther(f, me, alone, true)).length + (t.cells || []).filter((c) => open(c) && asksOther(c, me, alone)).length;
}
/**
 * 2.89.0: To do's Approvals line, with each waiting thing counted once: the server's counts (approvals.js countsOf) less the ones To do
 * counts itself in the lists under it (below). { n: the number on the line, toAccept, toConfirm, below, sub: its words }, or null when
 * nothing waits. All of them below: n is 0 and the line stays, with no number, as the way in.
 */
export function approvalsLeft(counts) {
  const c = counts || {}, b = c.below || {}, left = (k) => Math.max(0, Number(c[k] || 0) - Number(b[k] || 0));
  if (!Number(c.n || 0)) return null;
  const n = left('n'), toAccept = left('toAccept'), toConfirm = left('toConfirm'), below = Number(c.n) - n;
  const mine = [toAccept ? `${toAccept} to accept` : '', toConfirm ? `${toConfirm} to confirm` : ''].filter(Boolean).join(' · ') || (n ? `${n} waiting for another admin` : '');
  return { n, toAccept, toConfirm, below, sub: [mine, below ? `${below} ${n ? 'more ' : ''}counted in the lists below` : ''].filter(Boolean).join(' · ') };
}
/**
 * 2.89.0: doors on To do: plain links to approvals that are only on their own page, so nobody waits for an admin who does not know: a
 * family's payments to stop, restart or finish (the request's card on Families to pay), and credit to pay back (the member's page). A
 * door only opens that page: nothing is approved from it, and it is never counted. Only full admins (the caller asks full()). todo: To
 * do's lists; refunds: [{ bp, amount }], the server's (2.89.1, todoextras.js); me: this admin's email. Each: { label, sub, go, open }
 * or { label, sub, bp }.
 * Not here, as To do has no cheap way to know they wait: other money (M- numbers) and "Claude saw these in the bank".
 */
export function doorsOf(todo, refunds, me = '') {
  const who = (email, name) => (me && String(email || '').toLowerCase() === String(me).toLowerCase() ? 'You asked. A different full admin confirms.' : `Asked by ${name || 'another admin'}. Open it to decide.`);
  const out = [];
  for (const x of ((todo && todo.requests) || []).filter((r) => r && r.status === 'approved')) {
    const stop = x.partsStop && x.partsStop.ask, fin = x.finishAsk;
    if (stop) out.push({ label: `${stop.op === 'restart' ? 'Restart' : 'Stop'} a family's payments · ${x.no}`, sub: who(stop.byEmail, stop.by), go: 'topay', open: x.no });
    if (fin) out.push({ label: `Finish paying a family · ${x.no}`, sub: who(fin.byEmail, fin.by), go: 'topay', open: x.no });
  }
  for (const r of refunds || []) out.push({ label: `Pay back credit · ${r.bp} · ${R(r.amount)}`, sub: 'It is filled in. Open it to pay, or to see who does.', bp: r.bp });
  return out;
}
/** Everything waiting in these rows: for the To do button and the tab title (mainRows), and Confirm with one tap (otherRows, 2.35.0). */
export const waitingCount = (rows) => rows.reduce((n, r) => n + r.n, 0);
/**
 * The row to open after the list `from`: the next one down with something waiting, then from the top. '' when nothing else waits.
 * 2.35.0: within the same page: To do's rows go to To do's rows, never to Confirm with one tap (no `from`: To do's rows).
 */
export function nextList(rows, from = '') {
  const same = rows.filter((r) => isOther(r.key) === isOther(from));
  const i = same.findIndex((r) => r.key === from);
  const order = i < 0 ? same : same.slice(i + 1).concat(same.slice(0, i));
  const hit = order.find((r) => r.n > 0);
  return hit ? hit.key : '';
}

/**
 * The money ledger by month (2.10.0: the Monthly report is a view of the ledger, so there is one set of totals). entries: the
 * ledger rows (day "YYYY-MM-DD", dir "in" or "out", amount, kind). Payments counts the members' payments (not credit added by an
 * admin or other money). Newest month first.
 */
export function byMonth(entries) {
  const m = {};
  for (const e of entries || []) {
    const k = /^\d{4}-\d{2}/.test(String(e.day || '')) ? String(e.day).slice(0, 7) : 'unknown';
    const row = m[k] || (m[k] = { month: k, in: 0, out: 0, n: 0 });
    const amt = Math.round(Number(e.amount || 0) * 100) / 100;
    if (e.dir === 'in') row.in += amt; else row.out += amt;
    if (e.kind === 'payment') row.n += 1;
  }
  return Object.values(m).map((r) => ({ ...r, in: Math.round(r.in * 100) / 100, out: Math.round(r.out * 100) / 100 }))
    .sort((a, b) => (a.month === 'unknown' ? 1 : b.month === 'unknown' ? -1 : a.month < b.month ? 1 : -1));
}

/**
 * 2.106.0 (WO-12c): the ledger's rows, an entry that was taken back together with the one that took it back (its `of`), at the newer one's
 * place: [{ e, back: the entry it takes back, or null }]. Only how they are shown: every entry is there exactly once (an entry is in one
 * pair at most), and the totals are the server's.
 */
export function pairedEntries(entries) {
  const list = entries || [], by = new Map(list.map((e) => [e.id, e])), backOf = new Map(), used = new Set();
  for (const e of list) if (e.of && e.of !== e.id && by.has(e.of) && !used.has(e.id) && !used.has(e.of)) { backOf.set(e.id, by.get(e.of)); used.add(e.id).add(e.of); }
  const under = new Set([...backOf.values()].map((e) => e.id));
  return list.filter((e) => !under.has(e.id)).map((e) => ({ e, back: backOf.get(e.id) || null }));
}

/**
 * 2.99.5: the money ledger's "Other money" view (pure): the entries that are other money (M- numbers and bookings from the statement: money in or out that is not a member's payment, credit or money
 * to a family), with their undos and corrections, in the order given. Among over a thousand payments they took many taps to reach.
 */
export const otherMoney = (entries) => (entries || []).filter((e) => e && (['other', 'otherFix'].includes(e.kind) || /^M-\d/.test(String(e.ref || ''))));

/**
 * 2.100.0: the cash deposit fees in the ledger (kind cashFee, lib/cashfees.js), folded into one row of "Other money" (pure): how many
 * deposits have one now, their total, and the same by month, newest first. A fee taken back counts as none.
 */
export function cashFeesIn(entries) {
  const by = new Map(), months = new Map();
  for (const e of entries || []) {
    if (!e || e.kind !== 'cashFee') continue;
    const line = String(e.id || '').replace(/^fee-|-\d+$/g, ''), x = by.get(line) || { month: String(e.day || '').slice(0, 7), c: 0 };
    x.c += Math.round(Number(e.amount || 0) * 100); by.set(line, x);
  }
  for (const x of by.values()) if (x.c > 0) { const m = months.get(x.month) || { month: x.month, n: 0, c: 0 }; m.n += 1; m.c += x.c; months.set(x.month, m); }
  const list = [...months.values()].sort((a, b) => (a.month < b.month ? 1 : -1)).map((m) => ({ month: m.month, n: m.n, amount: m.c / 100 }));
  return { n: list.reduce((t, m) => t + m.n, 0), amount: list.reduce((t, m) => t + Math.round(m.amount * 100), 0) / 100, months: list };
}

/** Find's filter counts, from the roster summary (adminRoster summary): the same rules as the filters on the server. */
export function findCounts(s) {
  const x = s || {};
  return { fee: Math.max(0, (x.all || 0) - (x.fee || 0)), nofam: x.nofam || 0, paused: x.paused || 0, hold: x.hold || 0, waiting: x.waiting || 0 };
}

/**
 * Support requests in groups (2.20.2, the owner: "the list gets long"): [key, label, open at first]. Work first: a name hold, then
 * Pending (to check), then Disputed (more checks needed), then Approved (members contributing, the family being paid). Paid and
 * Rejected are finished and start closed. These are the app's own statuses (adminauth.js REQUEST_STATUSES); a name hold is a
 * pending or disputed request with nameHold set.
 */
export const REQUEST_GROUPS = [
  ['hold', 'Names do not match', true], ['pending', 'Pending', true], ['disputed', 'Disputed', true], ['approved', 'Approved', true],
  ['paid', 'Paid', false], ['rejected', 'Rejected', false],
];
/** The group of one request: 'hold' for a name hold, else its status. */
export const requestGroup = (x) => (x && x.nameHold && ['pending', 'disputed'].includes(x.status) ? 'hold' : String((x && x.status) || 'pending'));
/**
 * The requests in their groups, in REQUEST_GROUPS order, each with { key, label, open, items: [{ x, i }] } (i: the place in
 * `list`, which the cards' buttons use). Only groups with something in them. A status the app does not know yet gets its own
 * group at the end, open, so a request is never hidden. Within a group the order of `list` is kept.
 */
export function requestGroups(list) {
  const known = new Map(REQUEST_GROUPS.map(([key, label, open]) => [key, { key, label, open, items: [] }]));
  const other = new Map();
  (list || []).forEach((x, i) => {
    if (!x) return;
    const k = requestGroup(x);
    const g = known.get(k) || other.get(k) || other.set(k, { key: k, label: k.charAt(0).toUpperCase() + k.slice(1).replace(/-/g, ' '), open: true, items: [] }).get(k);
    g.items.push({ x, i });
  });
  return [...known.values(), ...other.values()].filter((g) => g.items.length);
}

/* ---------------- 2.64.0: the activity log's filters, and the words of Errors and slow calls ---------------- */

/**
 * The kinds the activity log can be filtered by: [key, label]. Who did it first (a member themselves, the system or Claude), then
 * what it was about, from the line's words (logKind). Every line has exactly one kind.
 */
export const LOG_KINDS = [
  ['pay', 'Payments and credit'], ['help', 'Help to finish and the pot'], ['hold', 'Holds and reminders'], ['family', 'Members and families'],
  ['death', 'Deaths, contributions and payouts'], ['bank', 'Bank and money checks'], ['settings', 'Settings, admins and sign-in'], ['members', "Members' own actions"],
  ['system', 'System and Claude'], ['other', 'Other'],
];
const KIND_RULES = [
  ['help', /help to finish|early help|boost pot|\bpot\b/i],
  ['bank', /bank|statement|\bties?\b|\btied\b|ledger|money out|deposit|money check|fix the money|book(ed)? out/i],
  ['death', /death|support request|certificate|payout|pa(y|id|ying) the family|family (was )?paid|part paid|name hold|phoned the (family|claimant)|next of kin took|contribution/i],
  ['hold', /hold|pledge|promised|extra time|agreed a date|unpaid|remind|buddy|leave\b|left\b|came back/i],
  ['pay', /payment|payer|cash|slip|credit|paid ahead|refund|undo|undid|restor|amount|joining fee|registration|reopen|copy|double/i],
  ['family', /family|member|person|next of kin|name|cellphone|ID number|baby|merge|waiting list|brought back|spelling/i],
  ['settings', /setting|look|loader|loading picture|colour|notice|help number|\bPIN\b|admin|rules|privacy|waiting period|switched|sign-in|signed in|secret code|link/i],
];
/** The kind of one activity-log line (LOG_KINDS key). */
export function logKind(r) {
  const who = String((r && r.admin) || '');
  if (/^(Member|Buddy for)\b/.test(who)) return 'members';
  if (/^(System|Claude)\b/.test(who) || (r && r.via)) return 'system';
  const text = String((r && r.action) || '');
  for (const [k, re] of KIND_RULES) if (re.test(text)) return k;
  for (const [k, re] of KIND_RULES) if (re.test(String((r && r.details) || ''))) return k;
  return 'other';
}
/** "12", "bp12" or "BP-0012" as the app writes it ("BP-0012"), or '' when it is not a BP number. */
export const bpOf = (q) => { const m = String(q || '').trim().match(/^(?:bp-?)?(\d{1,5})$/i); return m ? `BP-${m[1].padStart(4, '0')}` : ''; };
/**
 * Does an activity-log line pass the filters? f: { admin (who wrote it, exactly), kind (LOG_KINDS key), bp (a BP number, matched as a
 * whole word in the line), q (any words) }. Empty filters let every line through.
 */
export function logMatches(r, f = {}) {
  const text = `${(r && r.action) || ''} ${(r && r.details) || ''} ${(r && r.admin) || ''}`;
  const bp = bpOf(f.bp);
  if (f.admin && (r && r.admin) !== f.admin) return false;
  if (f.kind && logKind(r) !== f.kind) return false;
  if (f.bp && !(bp && new RegExp(`\\b${bp}\\b`).test(text))) return false;
  return !f.q || text.toLowerCase().includes(String(f.q).trim().toLowerCase());
}

/** Plain words for the kind of fault (errlog.js causeOf), with the database's own code when there is one. */
export function causeText(cause, pg) {
  const w = { timeout: 'The database took too long (timeout)', busy: 'The system was busy', 'too-many': 'Too many records to read at once', database: 'A database error', code: 'An error in the app' }[cause] || 'Something broke';
  return `${w}${pg ? ` (code ${pg})` : ''}`;
}
/** A call's name in plain words where there is one; otherwise the name the code uses (admins can search for it). */
export function opLabel(op) {
  const o = String(op || '');
  if (o === 'read') return 'Reading records';
  if (o === 'page') return 'The page itself';
  if (o === 'load') return 'Opening the app';
  const n = o.match(/^night:(\w+)$/); if (n) return `Nightly job: ${n[1]}`;
  if (o === 'after:learn') return 'Learning who paid, after a payment was decided'; // 2.78.0 (afterpay.js)
  const m = o.match(/^moneyCheck:(\w+)$/); if (m) return `Money check: reading ${m[1]}`;
  return o;
}
/** Seconds with one decimal ("4.2 s"); '' for none. */
export const secs = (ms) => (Number(ms) > 0 ? `${Math.round(Number(ms) / 100) / 10} s` : '');
/** Who called, in a word: member, admin, Claude or not signed in. */
export const callerText = (c) => ({ member: 'a member', admin: 'an admin', robot: 'Claude', none: 'not signed in' }[c] || '');

/* ---------------- 2.91.2: This week's four numbers (week.js) ---------------- */
/**
 * 2.91.2, This week: sign-in problems this week, from the weekly summary's "Sign-in success this week: 92%" line (adminWeekly, every admin): the share
 * that did not work, or null when there were no sign-ins or the line is not there (pure).
 */
export function signInTrouble(text) {
  const m = String(text || '').match(/^Sign-in success this week: (\d+)%$/m);
  return m ? 100 - Number(m[1]) : null;
}
/** This week's four numbers at the top (week.js; pure): [label, number, small line under it]. */
export function weekTiles(w, trouble) {
  const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;
  const hrs = (h) => (h >= 48 ? `${Math.floor(h / 24)} days` : `${h} ${h === 1 ? 'hour' : 'hours'}`);
  return [
    ['Money in', R(w.moneyIn), n(w.moneyN, 'payment', 'payments')],
    ['Payments waiting', String(w.waiting.n), w.waiting.n && w.waiting.oldestHours != null ? `oldest ${hrs(w.waiting.oldestHours)}` : 'for a check'],
    ['On hold', String(w.onHold), `${w.newHolds} new this week`],
    ['Sign-in problems', trouble == null ? '–' : `${trouble}%`, trouble == null ? 'no sign-ins yet' : 'of sign-ins did not work'],
  ];
}

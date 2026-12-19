// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Where each admin job lives since 2.10.0 ("one place per job"), as small rules with no screen, so the unit tests can check them:
// the old screen names that now open another place, which bottom-bar button lights up, the To do rows and their counts,
// and the money ledger added up by month. Nothing here touches the page or the server.

/**
 * Old screen names open the place where that job is now, so old links, WhatsApp messages, notifications and the phone's Back
 * button still land somewhere sensible. who: { owner, full }. Returns { v } (the screen) and, for some, the Find filter, the
 * To do list, the ledger view or the part of the page to show.
 *   2.9.0: send (WhatsApp messages), week and errors (now in Insights), ideas, bank (Match bank statement).
 *   2.10.0: home (To do is the first screen); reg, nofam and paused (Find filters); dups (Possible doubles in To do);
 *   deposits (under the bank statement check); report (the ledger's "By month" view); money (the Money button).
 */
export function moved(v, who = {}) {
  const full = !!who.full, owner = !!who.owner;
  if (v === 'home') return { v: 'todo' };
  if (v === 'send') return { v: 'find' };
  if (v === 'week' || v === 'errors') return { v: owner ? 'usage' : 'more' };
  if (v === 'ideas') return { v: 'more' };
  if (v === 'bank') return { v: full ? 'reconcile' : 'todo' };
  if (v === 'usage' && !owner) return { v: 'more' }; // Insights is the owner's page
  if (v === 'reg') return { v: 'find', filter: 'fee' };
  if (v === 'nofam') return { v: 'find', filter: 'nofam' };
  if (v === 'paused') return { v: 'find', filter: 'paused' };
  if (v === 'dups') return { v: 'todo', tab: 'doubles' };
  if (v === 'deposits') return full ? { v: 'reconcile', at: 'deposits' } : { v: 'todo' };
  if (v === 'report') return full ? { v: 'ledger', mode: 'month' } : { v: 'todo' };
  if (v === 'money') return { v: 'calls' };
  if (v === 'waiting' && !who.super) return { v: 'more' }; // 2.21.0: the start of the waiting period is for super admins
  if (v === 'nightcheck' && !full) return { v: 'todo' }; // 2.31.0: the nightly money check is for full admins
  if (['quick', 'reconcile', 'ledger', 'add', 'tools', 'helpcell', 'thisweek', 'payers'].includes(v) && !full) return { v: v === 'add' ? 'find' : ['tools', 'helpcell', 'thisweek', 'payers'].includes(v) ? 'more' : 'todo' }; // money and repair screens are for full admins (2.26.0: This week and Payers too)
  return { v };
}

/** Which bottom-bar button (To do, Find, Money, More) is lit on each screen. */
export const NAV_GROUP = {
  todo: 'todo', nightcheck: 'todo', find: 'find', add: 'find', member: 'find',
  calls: 'calls', quick: 'calls', reconcile: 'calls', ledger: 'calls',
  more: 'more', how: 'more', log: 'more', thisweek: 'more', payers: 'more', pin: 'more', look: 'more', notice: 'more', helpcell: 'more', waiting: 'more', admins: 'more', popiastats: 'more', usage: 'more', tools: 'more',
};

/**
 * The To do rows, in the order they show and are worked: [key, label, grey line, money only]. "Start with the next one" opens
 * the first row with something waiting; the button at the end of each list opens the next one. 2.11.2: no "Not found in the
 * bank" row: a payment the admins confirmed is taken as received (it may be in the bank under another name, or in a cash
 * deposit). The bank statement check still lists app payments with no bank line (section E) when an admin asks for it.
 */
export const TODO_ROWS = [
  ['payments', 'Payments to check', '', true],
  ['approvals', 'Family changes', '', false],
  ['requests', 'Support requests', 'Death reports to check, and families to pay', false],
  ['phone', 'Phone the family', 'Names on a death certificate that do not match the list', false],
  // 2.26.0: members who still owe on day 3 or 4, before the hold on day 5 (the page writes each WhatsApp message).
  ['remind', 'Remind today', 'Still to pay on day 3 or 4 of a contribution', true],
  ['codes', 'Code requests', 'Members who asked for a new secret code', true],
  ['credits', 'Credit changes', 'Waiting for a second admin', true],
  // 2.29.0: a member's or next of kin's new cellphone number, asked by one admin, waiting for a different full admin.
  ['cells', 'Cellphone changes', 'Waiting for a second admin', true],
  // 2.31.0: undoing a payment, fixing a record, marking a member as left, paying more than banked: asked by one full admin,
  // made when a different full admin approves it (fixes.js on the server).
  ['fixes', 'Second admin', 'Fixes and undos waiting for a different full admin', true],
  // 2.26.0: extra days on one contribution, asked by a full admin, waiting for a different full admin.
  ['extra', 'Extra time to confirm', 'Extra days on a contribution, waiting for a second admin', true],
  ['doubles', 'Possible doubles', 'Money twice, a person on two lists, one member twice', false],
  // 2.22.0: confirmed payments Claude says are copies; a full admin undoes the ticked ones in one press (copies.js).
  ['copies', "Undo the robot's copies", 'Confirmed payments Claude says were recorded twice', true],
  // 2.26.0: the robot's suggestions for the payer register, and its fraud flags (an admin looks at each).
  ['payerlinks', 'Payer links to confirm', 'Claude says who pays for which member', true],
  ['flags', 'Flags to look at', 'Linked accounts, repeat late payers, a death soon after a hold', true],
  ['onward', 'Family payment proof', 'Paid through an admin, no proof after 7 days', true],
];
/** The lists only full admins (money) see. */
export const FIN_LISTS = TODO_ROWS.filter((r) => r[3]).map((r) => r[0]);

/**
 * The To do rows with their counts. todo: the lists loaded from the server (payments, approvals, requests, codes, credits,
 * doubles, copies); extra: { alerts (adminAlerts, full admins), dups (adminDuplicates: people listed twice), more (adminTodoMore,
 * 2.26.0: remind, extra, payerLinks, flags) }. me: this admin's email (extra time they asked for themselves is not counted: a
 * different admin confirms it). Limited admins never get
 * a money row, and their "Possible doubles" counts only people listed twice. Returns every row (n may be 0).
 */
export function todoRows(todo, extra, isFull, me = '') {
  const t = todo || {}, x = extra || {}, a = (isFull && x.alerts) || {}, len = (v) => (Array.isArray(v) ? v.length : 0);
  const m = x.more || {}, list = (v) => (Array.isArray(v) ? v : []);
  const more = { remind: list(m.remind), extra: list(m.extra), payerLinks: list(m.payerLinks), flags: list(m.flags) };
  const listed = len(x.dups && x.dups.pairs) && Math.max(len(x.dups.pairs), Number(x.dups.total) || 0);
  // 2.19.0: the next of kin listed again as a dependant on one list; a merge already waiting is counted in Family changes instead.
  const twice = ((x.dups && x.dups.twice) || []).filter((p) => !p.waiting).length;
  const count = {
    payments: len(t.payments), approvals: len(t.approvals), requests: len(t.requests), phone: len(t.phone),
    codes: (t.codes || []).filter((c) => !c.sent).length, credits: len(t.credits),
    cells: isFull ? (t.cells || []).filter((c) => !c.done && (!me || c.askedByEmail !== me)).length : 0,
    fixes: isFull ? (t.fixes || []).filter((f) => !f.done && (!me || String(f.askedByEmail || '').toLowerCase() !== me)).length : 0,
    doubles: (isFull ? len(t.doubles) + len(a.same) : 0) + listed + twice,
    onward: len(a.onward), copies: isFull ? len(t.copies) : 0,
    // 2.26.0 (adminTodoMore, full admins): reminders not yet sent today, extra time asked by another admin, payer links, new flags.
    remind: isFull ? more.remind.filter((r) => !r.reminded).length : 0, extra: isFull ? more.extra.filter((e) => !me || e.askedByEmail !== me).length : 0,
    payerlinks: isFull ? len(more.payerLinks) : 0, flags: isFull ? more.flags.filter((f) => f.status === 'open').length : 0,
  };
  const seen = (t.payments || []).filter((p) => p.seenOnStatement).length;
  // 2.18.0: how many support requests are on a name hold, for the red "Name hold" label on the Support requests row.
  const held = (t.requests || []).filter((x) => x && x.nameHold).length;
  // 2.23.0: how many open requests have a hold stop (holdClash), for the red "Hold clash" label.
  const clash = (t.requests || []).filter((x) => x && x.holdClash && ['pending', 'disputed'].includes(x.status)).length;
  return TODO_ROWS.filter(([, , , fin]) => isFull || !fin).map(([key, label, sub]) => ({
    key, label, n: count[key],
    sub: key === 'payments' ? (seen ? `${seen} already seen in the bank` : '') : key === 'doubles' && !isFull ? 'The same name on two family lists, or twice on one' : sub,
    ...(key === 'requests' && held ? { hold: held } : {}),
    ...(key === 'requests' && clash ? { clash } : {}),
  }));
}
/** Everything waiting, for the bottom-bar number, the tab title and "N things are waiting". */
export const waitingCount = (rows) => rows.reduce((n, r) => n + r.n, 0);
/** The row to open after the list `from`: the next one down with something waiting, then from the top. '' when nothing else waits. */
export function nextList(rows, from = '') {
  const i = rows.findIndex((r) => r.key === from);
  const order = i < 0 ? rows : rows.slice(i + 1).concat(rows.slice(0, i));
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
  ['hold', 'Name hold', true], ['pending', 'Pending', true], ['disputed', 'Disputed', true], ['approved', 'Approved', true],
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

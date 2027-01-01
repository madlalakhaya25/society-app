// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.90.0, Bank and fixes: one page (Money > Bank and fixes) for what were Bank vs app, Check the bank statement and Fix the money. This
// is its map: where every group of the statement goes, by what the admin must do, and the words of each row. Nothing here talks to the
// server or the page, so the unit tests check that every group has exactly one place and that the amounts add up to the gap, to the cent.
//   This statement (view 'bankgap'): the 22 groups of the server's lib/bankgap.js, over one saved statement, in 6 action groups (2.92.4).
//   They add up to its gap. It is the one list of a statement: the old line by line check is only its Totals and Excel fold now.
//   Checks on all records (view 'fixmoney'): the nightly checks, the repairs, small payments, Claude's flags, money not linked to a
//   member, old ties and the bank line keys. They look at every record, so their numbers are never added to the statement's.
import { esc } from './format.js';

/**
 * What the admin must do, in the order it is worked: [id, heading, 'in' or 'out' or '' (both), the groups in it]. 2.92.4 (one statement,
 * one list; the finance review's "12 action groups become 6"): Confirm, Say who paid, Match, Put right, Money out, then Explained,
 * folded. Every one of the server's 22 groups (2.101.0: two are the joining fees group's; 2.105.0: paired; 2.126.2: short) is in exactly one of them, so they still add up to the gap, to the cent; each row keeps
 * its own buttons (they follow the row's group, never its section).
 */
export const ACTIONS = Object.freeze([
  ['confirm', 'Confirm', 'in', ['waiting']],
  ['who', 'Say who paid', 'in', ['unrecorded', 'unknown', 'joinFees', 'parked']],
  ['match', 'Match', 'in', ['certain', 'likely']],
  ['right', 'Put right', 'in', ['differs', 'dateFar', 'notSeen', 'undone', 'notSaved']],
  ['out', 'Money out', 'out', ['outBank', 'outApp']],
]);
/** Nothing to do: closed, under the list. */
export const EXPLAINED = Object.freeze(['app', 'timing', 'spare', 'short', 'fees', 'joinDone', 'paired', 'noted']);
/**
 * Names from before 2.92.4 that links, the nightly check and Back may still use: the sections of 2.90.0 (find, undone, twice, again)
 * and the old line by line check (reconcile, moneycheck, compare), which is the Totals and Excel fold now.
 */
const OLD = Object.freeze({ find: 'right', undone: 'right', twice: 'out', again: 'right' });
const TOTALS = Object.freeze(['totals', 'compare', 'reconcile', 'moneycheck']);
/**
 * Where a name opens This statement (pure): a section's id ('match'), one of its groups ('likely'), an old section name ('find'),
 * 'explained' for Explained and its groups ('noted'), 'totals' for Totals and Excel (and the old check's names), or '' for the top.
 */
export const sectionOf = (at) => {
  const a = String(at || '');
  if (TOTALS.includes(a)) return 'totals';
  if (a === 'explained' || EXPLAINED.includes(a)) return 'explained';
  if (OLD[a]) return OLD[a];
  return (ACTIONS.find(([id, , , groups]) => a === id || groups.includes(a)) || [''])[0];
};

/**
 * 2.92.4: the two hints the old line by line check had, on Say who paid rows (the server's lib/stmthints.js decides which): [the chip on
 * the closed row, the words when it is opened]. Words only: no money moves.
 */
export const HINTS = Object.freeze({
  twice: ['Paid twice?', 'The joining fee is paid already, so this may be a second joining fee. Ask the member: record it (it pays what they owe, the rest is money paid ahead), or give it back.'],
  odd: ['Odd amount', 'Not a usual amount for a contribution or the joining fee. Check with the member: part of a payment, or more than they owe.'],
});
/**
 * 2.92.4: the key a note is saved on for a row (adminSettleLines, as "Dealt with…" saved it), or '' when the row cannot have one: a bank
 * line not recorded (its member known or not), or a confirmed payment with no bank line ("pay-P-…").
 */
export function noteKey(gid, x) {
  if (['unknown', 'unrecorded'].includes(gid)) return x.keys.length === 1 ? x.keys[0] : '';
  const pays = (x.refs || []).filter((n) => /^P-\d{4,6}$/.test(n));
  return gid === 'notSeen' && !x.keys.length && pays.length === 1 ? `pay-${pays[0]}` : '';
}
/** The name of the action group a server group is in: 'Confirm' … 'Money out', 'Explained' (pure; Excel's first column). */
export const sectionName = (gid) => (ACTIONS.find(([, , , groups]) => groups.includes(gid)) || [, 'Explained'])[1];
/** What is wrong with one line, said first on its row. */
export const ROW_TITLE = Object.freeze({
  waiting: 'In the bank, not confirmed yet', unrecorded: 'Paid, but not recorded', unknown: 'Payer not known', parked: 'Parked',
  certain: 'Sure match, not tied yet', likely: 'Looks like', differs: 'The amounts differ', dateFar: 'The dates are far apart',
  notSeen: 'Recorded, not in the bank', undone: 'Undone, but the money came', outBank: 'Money out, not in the ledger',
  outApp: 'In the ledger, not in the bank', notSaved: 'Lines of this statement are missing',
  joinFees: 'Joining fees group, still to do', joinDone: 'Joining fees, all covered',
  app: 'Tied by the app', timing: 'In another statement', spare: 'A few rand more', short: 'A few rand less', fees: 'Bank charge', paired: 'Correction and payments', noted: 'Note kept',
});
/**
 * What the server says of a group (lib/bankgap.js todo), with the names these pages had before 2.90.0 put right. Who approves is the
 * server's to say: those words are never changed here.
 */
export const todoWords = (t) => String(t || '').replace('Book them in Fix the money, Money out.', 'Write them down in Checks on all records.')
  .replace(' and tap Tie all.', ' and tap Tie.').replace(' in Bank vs app,', ' here,');
/** The one filled button of an opened row: the first of these it has. The rest are outlined. */
const FILLED = ['data-bgrec', 'data-bgrestore', 'data-bgcorrect', 'data-bgdate', 'data-bgunpark', 'data-bxmain', 'data-bglines', 'data-bgjoin', 'data-bp'];
/** The buttons of an opened row (pure): the same buttons with the same data names, one filled and first, the others outlined. */
export function dressBtns(btns, fix) {
  const at = fix ? FILLED.map((a) => btns.findIndex((b) => b.includes(` ${a}="`))).find((i) => i >= 0) ?? -1 : -1;
  const look = (b, i) => b.replace(/class="link inl( bad)?"/, (m, bad) => `class="btn${i === at ? '' : ' alt'} sm${bad || ''}"`);
  const all = btns.map(look);
  return at < 0 ? all : [all[at], ...all.filter((b, i) => i !== at)];
}

/**
 * The groups of one statement, by what to do (pure). g: the server's gap; count: how many a group shows ('certain' and 'likely' count
 * ties, not rows). Returns { sections: [{ id, title, dir, groups, n, net }], explained: { groups, n, net }, fixNet, all, ok }. n counts
 * what is still to fix; net (cents) is every group in the section, so the sections and Explained always add up to the gap (all). A group
 * this page does not know yet (a newer server) is shown under "Look at this", never left out.
 */
export function sectionsOf(g, count = (x) => x.count) {
  const groups = (g && g.groups) || [], by = new Map(groups.map((x) => [x.id, x])), placed = new Set([...ACTIONS.flatMap((a) => a[3]), ...EXPLAINED]);
  const sum = (l) => l.reduce((t, x) => t + (x.net || 0), 0), fixes = (l) => l.filter((x) => x.fix).reduce((t, x) => t + count(x), 0);
  // Lines of this statement not saved (notSaved) are both money in and money out: Put right then shows under both buttons.
  const sec = (id, title, dir, l) => ({ id, title, dir: l.some((x) => x.id === 'notSaved') ? '' : dir, groups: l, n: fixes(l), net: sum(l) });
  const other = groups.filter((x) => !placed.has(x.id) && x.fix);
  const sections = [...ACTIONS.map(([id, title, dir, ids]) => sec(id, title, dir, ids.map((x) => by.get(x)).filter(Boolean))), sec('other', 'Look at this', '', other)].filter((s) => s.groups.length);
  const done = [...EXPLAINED.map((x) => by.get(x)).filter(Boolean), ...groups.filter((x) => !placed.has(x.id) && !x.fix)];
  const explained = { groups: done, n: done.reduce((t, x) => t + x.count, 0), net: sum(done) }, fixNet = sum(sections);
  return { sections, explained, fixNet, all: fixNet + explained.net, ok: fixNet + explained.net === ((g && g.apart) || 0) };
}
/** How many things to fix there are in all, in money in and in money out (a section for both counts in both). */
export const chipCounts = (sections) => {
  const n = (dir) => sections.filter((s) => !dir || !s.dir || s.dir === dir).reduce((t, s) => t + s.n, 0);
  return { all: n(''), in: n('in'), out: n('out') };
};

/** The top of the page: Back to Money and the name on one line, then the two parts. on: 'bankgap' or 'fixmoney'. */
export const bankHead = (on) => {
  const tab = (v, label) => `<button type="button" data-go="${v}"${v === on ? ' class="on" aria-current="page"' : ''}>${esc(label)}</button>`;
  return `<div class="phead"><button class="back" type="button" data-go="calls" aria-label="Back to Money"><svg class="i" aria-hidden="true"><use href="#i-back"/></svg></button><h1>Bank and app</h1></div>
    <div class="tabs bxtabs">${tab('bankgap', 'This statement')}${tab('fixmoney', 'Checks on all records')}</div>`;
};

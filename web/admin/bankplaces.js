// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.90.0, Bank and fixes: one page (Money > Bank and fixes) for what were Bank vs app, Check the bank statement and Fix the money. This
// is its map: where every group of the statement goes, by what the admin must do, and the words of each row. Nothing here talks to the
// server or the page, so the unit tests check that every group has exactly one place and that the amounts add up to the gap, to the cent.
//   This statement (view 'bankgap'): the 18 groups of the server's lib/bankgap.js, over one saved statement. They add up to its gap.
//   Checks on all records (view 'fixmoney'): the nightly checks, the repairs, small payments, Claude's flags, money not linked to a
//   member, old ties and the bank line keys. They look at every record, so their numbers are never added to the statement's.
import { esc } from './format.js';

/** What the admin must do, in the order it is worked: [id, heading, 'in' or 'out' or '' (both), the groups in it]. */
export const ACTIONS = Object.freeze([
  ['confirm', 'Confirm: it is in the bank', 'in', ['waiting']],
  ['who', 'Say who paid', 'in', ['unrecorded', 'unknown', 'parked']],
  ['match', 'Match to a payment', 'in', ['certain', 'likely']],
  ['right', 'Put the amount or date right', 'in', ['differs', 'dateFar']],
  ['find', 'In the app, not in the bank', 'in', ['notSeen']],
  ['undone', 'Undone, but the money came', 'in', ['undone']],
  ['out', 'Write down money that went out', 'out', ['outBank']],
  ['twice', 'Money out, not in the bank', 'out', ['outApp']],
  ['again', 'Upload this statement again', '', ['notSaved']],
]);
/** The section a name opens: its own id or one of its groups ('likely' is in 'match'); '' for anything else. */
export const sectionOf = (at) => (ACTIONS.find(([id, , , groups]) => at === id || groups.includes(at)) || [''])[0];
/** Nothing to do: closed, under the list. */
export const EXPLAINED = Object.freeze(['app', 'timing', 'spare', 'fees', 'noted']);

/** What is wrong with one line, said first on its row. */
export const ROW_TITLE = Object.freeze({
  waiting: 'In the bank, not confirmed yet', unrecorded: 'Paid, but not recorded', unknown: 'Payer not known', parked: 'Parked',
  certain: 'Sure match, not tied yet', likely: 'Looks like', differs: 'The amounts differ', dateFar: 'The dates are far apart',
  notSeen: 'Recorded, not in the bank', undone: 'Undone, but the money came', outBank: 'Money out, not in the ledger',
  outApp: 'In the ledger, not in the bank', notSaved: 'Lines of this statement are missing',
  app: 'Tied by the app', timing: 'In another statement', spare: 'A few rand more', fees: 'Bank charge', noted: 'Note kept',
});
/**
 * What the server says of a group (lib/bankgap.js todo), with the names these pages had before 2.90.0 put right. Who approves is the
 * server's to say: those words are never changed here.
 */
export const todoWords = (t) => String(t || '').replace('Book them in Fix the money, Money out.', 'Write them down in Checks on all records.')
  .replace(' and tap Tie all.', ' and tap Tie.').replace(' in Bank vs app,', ' here,');
/** The one filled button of an opened row: the first of these it has. The rest are outlined. */
const FILLED = ['data-bgrec', 'data-bgrestore', 'data-bgcorrect', 'data-bgdate', 'data-bgunpark', 'data-bxmain', 'data-bp'];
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
  const sec = (id, title, dir, l) => ({ id, title, dir, groups: l, n: fixes(l), net: sum(l) });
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
  return `<div class="phead"><button class="back" type="button" data-go="calls" aria-label="Back to Money"><svg class="i" aria-hidden="true"><use href="#i-back"/></svg></button><h1>Bank and fixes</h1></div>
    <div class="tabs bxtabs">${tab('bankgap', 'This statement')}${tab('fixmoney', 'Checks on all records')}</div>`;
};

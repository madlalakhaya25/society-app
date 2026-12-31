// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.95.1 (the owner, 26 Dec 2026: "on some pages, when clicking back it takes you to the main screen instead of the previous screen"):
// the names for Back, as pure rules (the history itself is in app.js). The Back button at the top of a page does the same as the
// phone's: one step back. So its words come from the page before, kept with each history entry, and never from a fixed parent.
import { moved, TODO_ROWS } from './adminnav.js';

/** The page names a person knows, by screen (after adminnav.js moved). Every screen app.js navTo opens is here (a unit test checks). */
export const PAGE_NAMES = Object.freeze({
  todo: 'To do', topay: 'Families to pay', find: 'Find', calls: 'Money', more: 'More', quick: 'Record a payment', log: 'Activity log', health: 'App health',
  add: 'Add a member', admins: 'Admins', fixmoney: 'Checks on all records', inbox: 'Approvals', ledger: 'Money ledger',
  bankgap: 'Bank and app', cash: 'Cash paid in together', joinfees: 'Joining fees groups', reftip: 'Reference reminders', pin: 'Change my PIN', popiastats: 'Privacy and rules',
  society: 'Society settings', how: 'How-to videos', look: 'Colours and writing', thisweek: 'This week', payers: 'Who pays for whom',
});
const PICTURES = { notice: 'Death notice picture', prog: 'Progress picture', bprog: 'Help to finish picture', thanks: 'Thank-you picture' };

/**
 * A history entry: { v, tab } a screen, { m } a member's page, { v: 'picture', a: [kind, id, …] } or { v: 'close', a: [id] } a page about
 * one thing. Two entries with the same key are the same page.
 */
export const keyOf = (st) => [st.m ? 'm:' + st.m : st.v || 'todo', st.tab || '', ...(st.a || [])].join('|');

/** The name of the page an entry opens for this admin (who: as moved() takes it); '' when it is not known: the button then says Back. */
export function pageName(st, who = {}) {
  if (!st) return '';
  if (st.m) return String(st.m);
  if (st.v === 'picture') return PICTURES[(st.a || [])[0]] || '';
  if (st.v === 'close') return (st.a || [])[0] ? `Close ${st.a[0]}` : '';
  const to = moved(st.v || 'todo', who, st.tab || '');
  if (to.v !== 'todo' || !to.tab) return PAGE_NAMES[to.v] || '';
  // 2.126.0: Payments to Check, and one payment of it.
  if (to.tab === 'payments') return (st.a || [])[0] ? `Payment ${st.a[0]}` : 'Payments to Check';
  return ['second', 'confirm'].includes(to.tab) ? PAGE_NAMES.inbox : (TODO_ROWS.find((r) => r[0] === to.tab) || [])[1] || '';
}

/** The words of a Back button: words on it, or (icon: only the arrow shows) what a screen reader says. */
export const backWords = (name, icon = false) => (name ? (icon ? `Back to ${name}` : name) : 'Back');

/**
 * What a refresh opens: the entry the browser kept for this page, or null (then To do, as after signing in). Only a real place, with
 * its number of steps; d is 0 for the first page, and there is always an entry of ours under a higher one.
 */
export function kept(state) {
  const s = state || {};
  return Number.isInteger(s.d) && s.d >= 0 && ((typeof s.v === 'string' && s.v) || typeof s.m === 'string') ? s : null;
}

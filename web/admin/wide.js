// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.98.0, the laptop layout (the owner, 26 Dec 2026: "big screen or laptop looks not proper, like small screen just enlarged"): what it
// decides, without a page, so the unit tests can check it (tests/unit/widelayout.test.mjs). The left menu is drawn by sidemenu.js, the
// list with the opened one beside it by beside.js, and how both look is in wide.css. Phones never get any of it.
import { mainRows } from './adminnav.js';

/** From this width there is a left menu; from PANE_FROM a list keeps the opened one beside it, and the menu starts open. */
export const MENU_FROM = 900, PANE_FROM = 1100;
/** Where this computer remembers the menu: 'open' or 'slim'. Nothing kept (or a private window): by the width. */
export const MENU_KEY = 'admin-menu';

/** Is the menu open? What was chosen on this computer; the first time, open from 1100 px and slim under it. */
export const menuOpen = (width, kept) => (kept === 'open' || kept === 'slim' ? kept === 'open' : width >= PANE_FROM);

// The order of the owner's drawing: Approvals first, then the money, the families, the doubles. A list To do gets later comes last.
const ORDER = ['payments', 'requests', 'approvals', 'doubles', 'codes', 'talk'];
// The menu is narrow: a shorter name where To do's own does not fit on one line. The page itself keeps its full name.
const SHORT = { codes: 'Sign-in links' };
const at = (key) => { const i = ORDER.indexOf(key); return i < 0 ? ORDER.length : i; };
/**
 * To do's pages under it in the menu: [{ key, go, tab, label, n }], with the counts To do has. rows: adminnav.js todoRows for this admin
 * (a limited admin's has no money rows, so none of those pages shows). tabs: the Approvals page's own counts, { me, others }, or null
 * until they are read; the page is for full admins only. "Needs your approval" is in Approvals' number, as on To do.
 */
export function menuPages(rows, tabs, isFull) {
  const main = mainRows(rows || []), second = main.find((r) => r.key === 'second');
  return [{ key: 'next', go: 'todo', tab: '', label: 'Next thing', n: 0 },
    ...(isFull ? [{ key: 'inbox', go: 'inbox', tab: tabs && !tabs.me && tabs.others ? 'others' : '', label: 'Approvals', n: tabs ? tabs.me : (second && second.n) || 0 }] : []),
    ...main.filter((r) => r.key !== 'second').sort((a, b) => at(a.key) - at(b.key)).map((r) => ({ key: r.key, go: 'todo', tab: r.key, label: SHORT[r.key] || r.label, n: r.n }))];
}
/** Which of those pages is open: navOn is the screen (state.js S.navOn), tab To do's list. '' on the other screens. */
export const menuHere = (navOn, tab) => (navOn === 'inbox' ? 'inbox' : navOn === 'todo' ? tab || 'next' : '');
/** The letter in the round badge. */
export const firstLetter = (name) => (String(name || '').trim()[0] || '?').toUpperCase();

/**
 * The row whose details are beside the list: the one the admin chose while it is still there, else the first, only shown. opened: the rows
 * the admin opened on this visit. Shown is not opened: a row that is only shown (opened: false) must not read its slip or bank line, claim
 * its payment, or be kept as opened by the server; the admin opens it (a tap, Enter or the arrow keys), as on a phone.
 */
export function paneRow(keys, chosen, opened) {
  const key = keys.includes(chosen) ? chosen : keys[0] || '';
  return { key, opened: !!key && opened.has(key) };
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.95.1 (the owner, 26 Dec 2026: Back must go to the page the person came from): coming back shows a page as it was left. When a page
// is left, placeOf notes how it stood: the scroll place, the rows opened, the button pressed in a group and the words in a search box.
// When Back opens it again its data is read fresh as always, and putBack sets those again while the page is being drawn. A row that is
// gone is simply not there. It is all in memory only (never saved on the phone: search words can be a member's name).
// It only opens rows and presses the page's own tabs: never a button that saves, and never a slip or a bank line.
// 2.98.0: a list that scrolls on its own (a laptop's list with the opened one beside it) keeps its place too: data-scrolls="its name".
// 2.99.1: while it puts the page back the browser's own scroll anchoring is off (overflow-anchor): with it, rows that open or are drawn
// above the place moved the page up to 100px away from it. It is on again as soon as putBack ends or the person touches the page.
// The same file on both sites (a unit test checks).

/** What a row that opens is known by, the same after the page is drawn again: its own name, else the words on it. */
const nameOf = (d) => d.id || d.dataset.bxsec || d.dataset.fmrow || String((d.querySelector('summary') || {}).textContent || '').replace(/\s+/g, ' ').trim();
/**
 * Every row that opens, [name, element]; two with the same words are told apart by their order. Not data-fold rows (they keep themselves,
 * todo.js), nor the how-to videos: opening one plays it, and that is the person's data.
 */
function rowsOf(root) {
  const n = new Map();
  return [...root.querySelectorAll('details:not([data-fold]):not(.how)')].map((d) => { const k = nameOf(d), i = n.get(k) || 0; n.set(k, i + 1); return [`${k}#${i}`, d]; });
}
/**
 * How the page in root stands now. fields: the ids of its search boxes and lists; press: the data names of its tab buttons
 * ('data-lv'), of which the pressed one (aria-pressed) is noted.
 */
export function placeOf(root, { fields = [], press = [] } = {}) {
  return {
    y: window.scrollY,
    lists: [...root.querySelectorAll('[data-scrolls]')].map((el) => [el.dataset.scrolls, el.scrollTop]),
    open: rowsOf(root).map(([k, d]) => [k, d.open]),
    fields: fields.map((id) => document.getElementById(id)).filter(Boolean).map((el) => [el.id, el.value]),
    press: press.flatMap((a) => [...root.querySelectorAll(`[${a}][aria-pressed="true"]`)].map((b) => [a, b.getAttribute(a)])),
  };
}

let stop = () => {};
/** A page opened in the usual way starts at its top: an earlier putBack ends. */
export const stopPutBack = () => stop();
/**
 * Set the page in root as it was left (place), now and each time more of it is drawn, until the person touches the page, types or
 * scrolls, or after ms. ended: called once when it stops.
 */
export function putBack(root, place, { ms = 10e3, ended = () => {} } = {}) {
  stop();
  const done = new WeakSet(), open = new Map(place.open);
  const once = (el, fn) => { if (el && !done.has(el) && fn(el) !== false) done.add(el); };
  const stilled = new Set(), still = (el) => { stilled.add(el); el.style.overflowAnchor = 'none'; };
  const apply = () => {
    if (!on) return;
    for (const [a, v] of place.press) once(root.querySelector(`[${a}="${CSS.escape(v)}"]`), (b) => { if (b.getAttribute('aria-pressed') !== 'true') b.click(); });
    for (const [id, v] of place.fields) once(document.getElementById(id), (el) => {
      if (el.value === v) return;
      el.value = v;
      if (el.value !== v) return false; // a list whose choices are not there yet
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    });
    for (const [k, d] of rowsOf(root)) once(d, () => { if (open.has(k) && d.open !== open.get(k)) d.open = open.get(k); });
    window.scrollTo(0, place.y);
    for (const [k, y] of place.lists || []) { const el = root.querySelector(`[data-scrolls="${CSS.escape(k)}"]`); if (el) { still(el); el.scrollTop = y; } }
  };
  let on = true;
  const see = new MutationObserver(apply), acts = ['pointerdown', 'touchstart', 'wheel', 'keydown'];
  const t = setTimeout(() => stop(), ms);
  stop = () => {
    if (!on) return;
    on = false; clearTimeout(t); see.disconnect(); acts.forEach((a) => window.removeEventListener(a, stop, true));
    stilled.forEach((el) => { el.style.overflowAnchor = ''; });
    ended();
  };
  acts.forEach((a) => window.addEventListener(a, stop, { capture: true, passive: true }));
  still(document.documentElement);
  see.observe(root, { childList: true, subtree: true });
  queueMicrotask(apply); // after the page's own code has set up its buttons and boxes
}

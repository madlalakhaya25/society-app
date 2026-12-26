// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.98.0, a list with the opened one beside it (from 1100 px; the owner's drawing of 26 Dec 2026). The same pattern as Payments to check
// had (.split, .slist, .srow and .sdetail in style.css), for the lists that open in place on a phone: Support requests, Families to pay and
// Possible doubles here, Approvals (approvals.js) and Find (members.js) with the helpers below.
// The cards are the page's own, moved to the right as they are, so every button and every two-admin step in them stays the same. Nothing
// is asked of the server here: a card shown by itself is only shown (wide.js paneRow).
import { esc } from './format.js';
import { PANE_FROM, paneRow } from './wide.js';

const PANE = typeof matchMedia === 'function' ? matchMedia(`(min-width: ${PANE_FROM}px)`) : null;
/** Is there room for a list and the opened one beside it? */
export const panes = () => !!(PANE && PANE.matches);
/** fn runs when the window crosses that width: the page draws itself again. */
export const onPanes = (fn) => { if (PANE && PANE.addEventListener) PANE.addEventListener('change', fn); };

/** The right side: focus lands on it when a row is opened, so the keyboard goes on there; Escape goes back to the row. */
export const paneHtml = (id, inside = '') => `<div class="sdetail" id="${id}" tabindex="-1" role="region" aria-label="The opened one">${inside}</div>`;
/** After the admin opened a row: the pane gets the focus, and its top is in view. */
export function showPane(pane) {
  if (!pane) return;
  pane.focus({ preventScroll: true });
  if (pane.getBoundingClientRect().top < 0) pane.scrollIntoView({ block: 'start' });
}
document.addEventListener('keydown', (ev) => {
  const p = ev.key === 'Escape' && !document.querySelector('#ask, #lb') && ev.target.closest && ev.target.closest('.sdetail');
  const row = p && p.parentElement.querySelector('.slist [aria-current="true"]');
  if (row) (row.matches('button,summary') ? row : row.querySelector('button')).focus();
});

const picked = {}, seen = {}; // by page: the card chosen, and the cards opened on this visit
/** A page is opened anew: nothing is chosen on it yet. */
export function freshPane(page) { picked[page] = ''; seen[page] = new Set(); }
const words = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
/** What a card's row says: its heading (or the first name on it), and its first grey line (or the first answer of its table: the member). */
function rowWords(card) {
  const h = card.querySelector('h2,h3') || card.querySelector('b'), grey = [...card.querySelectorAll('.muted,.kv>span')].find((m) => words(m) && !m.contains(h));
  return { title: words(h), sub: words(grey) };
}
/**
 * box: the list as the page drew and wired it. cards: which cards in it get a row of their own (a request's fold is its own row). pre: a
 * second box whose content belongs at the top of the list (Phone the family). Under 1100 px nothing changes.
 */
export function beside(box, { page, label, cards = '', pre = null }) {
  if (!box || !panes()) return;
  const list = document.createElement('div'), split = document.createElement('div');
  list.className = 'slist'; list.dataset.scrolls = page; list.setAttribute('role', 'group'); list.setAttribute('aria-label', label);
  list.append(...(pre ? pre.childNodes : []), ...box.childNodes);
  const items = [];
  const add = (key, row, nodes, fold) => { const body = document.createElement('div'); body.hidden = true; body.append(...nodes); items.push({ key, row, body, fold }); };
  (cards ? [...list.querySelectorAll(cards)] : []).forEach((c, i) => {
    const w = rowWords(c), row = document.createElement('button');
    row.type = 'button'; row.className = 'srow'; row.innerHTML = `<b>${esc(w.title || `${label} ${i + 1}`)}</b>${w.sub ? `<span class="muted">${esc(w.sub)}</span>` : ''}`;
    c.replaceWith(row); add(`${w.title}|${w.sub}`, row, [c]);
  });
  list.querySelectorAll('details.acc.req').forEach((d) => { const row = d.querySelector('summary'); add(d.dataset.fold, row, [...d.childNodes].filter((n) => n !== row), d); });
  if (!items.length) { box.append(...list.childNodes); return; }
  split.className = 'split beside'; split.innerHTML = paneHtml('bspane'); split.prepend(list); box.append(split); box.classList.add('splitmode');
  const pane = split.querySelector('.sdetail'), was = seen[page] = seen[page] || new Set();
  // A fold left open (or opened by a link, "Open it in Families to pay") is the chosen one.
  const open = items.find((x) => x.fold && x.fold.open);
  if (open) { picked[page] = open.key; was.add(open.key); }
  const paint = () => {
    const now = paneRow(items.map((x) => x.key), picked[page], was);
    for (const x of items) {
      const on = x.key === now.key;
      x.body.hidden = !on; x.row.setAttribute('aria-current', String(on)); x.row.classList.toggle('on', on && now.opened); x.row.classList.toggle('shown', on && !now.opened);
      if (x.fold) { x.fold.open = on && now.opened; x.fold.classList.toggle('on', on && now.opened); x.fold.classList.toggle('shown', on && !now.opened); }
    }
    const cur = items.find((x) => x.key === now.key);
    pane.setAttribute('aria-label', cur ? words(cur.row.querySelector('.srqh') || cur.row.querySelector('b') || cur.row) : 'The opened one');
  };
  pane.append(...items.map((x) => x.body)); paint();
  items.forEach((x) => { x.row.addEventListener('click', (ev) => { ev.preventDefault(); picked[page] = x.key; was.add(x.key); paint(); showPane(pane); }); });
}

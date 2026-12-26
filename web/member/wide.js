// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.99.0, computers only (the owner, 26 Dec 2026: "big screen or laptop looks not proper, like small screen just enlarged").
// wide.css does nearly all of it. Here: the menu in the header, Pay's steps side by side, and dropping a file on the slip box.
// Nothing here changes a rule, a check or an amount: app.js decides what happens, as on a phone.

/** The four pages in the header's menu, and which one is marked for each screen (every payment is opened from Pay). '' when none is. */
export const menuOf = (v) => ({ home: 'home', pay: 'pay', history: 'pay', family: 'family', help: 'help', me: 'me' })[v] || '';
/** Marks the open page in the menu and on the BP number button (My details), for the eye and for screen readers. */
export function markMenu(v, root = document) {
  for (const b of root.querySelectorAll('#topnav [data-go], #mebtn')) {
    if (b.dataset.go === menuOf(v)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
}

/** Side by side needs room for three cards: 1100px, or as much again as Bigger writing (15% larger) takes. */
export const sideWidth = (big) => (big ? 1265 : 1100);
export const sideBySide = () => window.matchMedia(`(min-width:${sideWidth(document.documentElement.classList.contains('big'))}px)`).matches;
/** Pay's steps are drawn again when the window is made wider or narrower. */
export function onWidth(fn) { for (const big of [false, true]) window.matchMedia(`(min-width:${sideWidth(big)}px)`).addEventListener('change', fn); }

/**
 * What Pay shows for step n of 3. One step per screen: only that step. Side by side: all three, but a step that is not reached yet
 * waits (greyed, and it cannot be clicked, typed in or reached with the keyboard) until the step before it is done, as on a phone.
 */
export const payParts = (n, side) => [1, 2, 3].map((i) => ({ hide: !side && i !== n, wait: side && i > n }));

/** A card stays in view while the page is scrolled only when all of it fits in the window: a taller one would hide its own end. */
export const fitsWindow = (tall, windowTall) => tall > 0 && tall + 32 <= windowTall;
/** Keeps these cards in view (wide.css .stay), checked again when a card or the window changes size (a language, Bigger writing). */
export function keepInView(cards) {
  if (typeof ResizeObserver === 'undefined') return;
  const look = () => cards.forEach((c) => c.classList.toggle('stay', fitsWindow(c.getBoundingClientRect().height, window.innerHeight)));
  const ro = new ResizeObserver(look); cards.forEach((c) => ro.observe(c));
  window.addEventListener('resize', look);
}

const hasFile = (e) => !!(e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files'));
/**
 * Dropping a file on the slip box: take(file) is the same as choosing it (app.js), so every check is the same. One file, as when
 * choosing. ready(): is the box in use now? A file dropped anywhere else does nothing: the browser would open it in place of the
 * page, and what was typed would be lost.
 */
export function dropFile(box, ready, take) {
  const over = (on) => box.classList.toggle('over', on);
  const here = (e) => box.contains(e.target) && ready();
  document.addEventListener('dragover', (e) => {
    if (!hasFile(e)) return;
    e.preventDefault(); over(here(e)); e.dataTransfer.dropEffect = here(e) ? 'copy' : 'none';
  });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) over(false); }); // left the window
  document.addEventListener('drop', (e) => {
    if (!hasFile(e)) return;
    e.preventDefault(); over(false);
    if (here(e) && e.dataTransfer.files[0]) take(e.dataTransfer.files[0]);
  });
}

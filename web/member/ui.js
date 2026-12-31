// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Shared by both sites (identical copy in web/member and web/admin; CI checks they match): looks (themes), the loader, drawn icons, tick,
// counting numbers.
import { fillSvg, beadSign, signMask } from './beads.js';
import { isChunkError } from './issues.js';
const LS = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private window: the look just is not remembered */ } } };

/* ---------- looks ---------- */
// 2.63.0: three more, added beside the first three (which did not change): Shweshwe indigo, Night ember (a second dark look) and Big
// and clear (bigger words, black on white, for older members). A phone in dark mode still gets Night sky unless it chose a look.
// 2.91.6: Evening (warm, dim paper for after sunset), a look to choose; it never comes by itself.
export const LOOKS = [['shweshwe', 'Shweshwe navy'], ['shweshwe-gold', 'Shweshwe gold'], ['indigo', 'Shweshwe indigo'], ['night', 'Night sky'], ['evening', 'Evening'], ['ember', 'Night ember'], ['clear', 'Big and clear']];
// The colour of the phone's own top bar for each look (the header's colour); Shweshwe navy's for the rest.
const BAR = { 'shweshwe-gold': '#EBB963', indigo: '#1E2A6E', ember: '#10161E', night: '#0F1D2E', evening: '#22395A' };
export const DEFAULT_LOOK = 'shweshwe';
// Looks that are gone (2.14.0: Sunrise) become Shweshwe navy, whether a phone or the society had chosen them.
const GONE = { sunrise: DEFAULT_LOOK };
const fix = (l) => GONE[l] || l;
const valid = (l) => LOOKS.some(([k]) => k === l);
const darkPhone = () => { try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch { return false; } };
/** The look in use: this phone's own choice, else Night sky when the phone is in dark mode, else the society's default, else Shweshwe navy. */
export function currentLook() { const mine = fix(LS.get('look')), soc = fix(LS.get('look-soc')); return valid(mine) ? mine : darkPhone() ? 'night' : valid(soc) ? soc : DEFAULT_LOOK; }
// The phone switching between light and dark follows at once (unless this phone chose a look).
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyLook()); } catch { /* old browser */ }
export function applyLook() {
  const l = currentLook();
  document.documentElement.dataset.look = l;
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', BAR[l] || '#002F57');
  return l;
}
/** Remember the society's default look (from its settings) so the next visit paints it at once. */
export function setSocietyLook(l) { l = fix(l); LS.set('look-soc', valid(l) ? l : null); return applyLook(); }
/** This phone's own choice; '' goes back to the society's default. */
export function chooseLook(l) { l = fix(l); LS.set('look', valid(l) ? l : null); return applyLook(); }
export const hasOwnLook = () => valid(fix(LS.get('look')));
/** A button for each look, with a small picture of it; onPick(lookName) is called with the one chosen. */
export function lookPicker(el, onPick, selected) {
  const sel = selected || currentLook();
  el.className = 'looks'; el.setAttribute('role', 'group');
  el.innerHTML = LOOKS.map(([k, n]) => `<button type="button" class="look lk-${k}" data-look="${k}" aria-pressed="${k === sel}"><i aria-hidden="true"></i>${n}${icon('check', 'i lkon')}</button>`).join('');
  el.onclick = (e) => { const b = e.target.closest('[data-look]'); if (!b) return; el.querySelectorAll('[data-look]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); onPick(b.dataset.look); };
}

/* ---------- the loader (2.60.0): the moving picture while a page loads ---------- */
// The society's super admin chooses one for everybody (More > Colours and writing; the server keeps it as society.loader). Each is
// drawn in theme.css from a class on #loader (ld-comet, ...), using the same few empty pieces inside .ldlogo (LOADER_INNER, also
// written out in each index.html). The default, 'beads', is since 2.80.0 the bead diamond filling in turn (the owner, 24 Dec 2026;
// before, a ring of beads round the logo), so it changes for a society that never chose another.
export const LOADERS = [['beads', 'Beads filling (today)'], ['comet', 'Comet orbit'], ['draw', 'Drawing ring'], ['ripple', 'Heartbeat ripple'], ['hands', 'Three hands'], ['shine', 'Shine and bar'],
  ['circle', 'Community circle'], ['gold', 'Gathering gold'], ['motto', 'Motto ring']];
export const DEFAULT_LOADER = 'beads';
export const LOADER_INNER = '<img src="logo.jpg" alt=""><svg viewBox="0 0 112 112"><circle class="ldtrack" cx="56" cy="56" r="52"/><circle class="ldarc" cx="56" cy="56" r="52"/></svg><i></i><i></i><i></i>';
const validLoader = (l) => LOADERS.some(([k]) => k === l);
// 2.63.0: Community circle, Gathering gold and Motto ring bring their own drawing: an svg on a 148-unit stage round the 92-unit logo
// (the logo sits at 28 to 120; theme.css sizes the stage in em, so it is the same at every size). Only the chosen loader's drawing is
// put in the page. Everything stays inside the stage (the furthest piece is about 70 units from the middle, the stage edge 74).
const at = (r, deg) => { const a = (deg * Math.PI) / 180; return [+(74 + r * Math.cos(a)).toFixed(2), +(74 + r * Math.sin(a)).toFixed(2)]; };
const MOTTO = 'IZANDLA ZIYAGEZANA · BUSIZWE PHUTHUMA ·';
/** The drawing of a loader that has one (else ''); id keeps the motto's path id different in the loader and in each preview. */
export function loaderSvg(k, id = '') {
  if (k === 'beads') return fillSvg();
  let inner = '';
  if (k === 'circle') {
    // Eight people (a head and shoulders) at 45° steps, gold and navy in turn; the ring's gaps fall where they stand.
    const seg = (2 * Math.PI * 62) / 8, dash = seg - 18;
    inner = `<circle class="ca" cx="74" cy="74" r="62" style="--seg:${seg.toFixed(2)}px;--dash:${dash.toFixed(2)}px;stroke-dasharray:${dash.toFixed(2)}px 18px;stroke-dashoffset:-9px"/>`
      + Array.from({ length: 8 }, (_, i) => { const [x, y] = at(62, -90 + 45 * i), r = (v) => +v.toFixed(2);
        return `<g class="pp ${i % 2 ? 'n' : 'g'}" style="animation-delay:${(i * 0.18).toFixed(2)}s"><circle cx="${x}" cy="${r(y - 3.2)}" r="2.9"/><path d="M${r(x - 5.2)},${r(y + 5.6)} A5.2,5.2 0 0 1 ${r(x + 5.2)},${r(y + 5.6)} Z"/></g>`; }).join('');
  } else if (k === 'gold') {
    // Sixteen specks (6, 5 or 4 units), each with its own angle and start, and the thin ring they settle on.
    inner = '<circle class="gr" cx="74" cy="74" r="56"/>' + Array.from({ length: 16 }, (_, i) => { const d = [6, 5, 4][i % 3];
      return `<circle class="spk ${i % 2 ? 'g2' : 'g'}" cx="74" cy="74" r="${d / 2}" style="--a:${i * 22.5}deg;animation-delay:${(((i * 7) % 16) * 0.07).toFixed(2)}s"/>`; }).join('');
  } else if (k === 'motto') {
    inner = `<circle class="mc" cx="74" cy="74" r="52"/><circle class="mc" cx="74" cy="74" r="69.5"/><g class="mg"><path id="ldmp${id}" d="M74,14 a60,60 0 1,1 0,120 a60,60 0 1,1 0,-120" fill="none"/>`
      + `<text><textPath href="#ldmp${id}" textLength="368" lengthAdjust="spacing">${MOTTO}</textPath></text></g>`;
  } else return '';
  return `<svg class="ldx" viewBox="0 0 148 148" aria-hidden="true" focusable="false">${inner}</svg>`;
}
/** The society's loader as this phone last read it (kept like the look, so the loader is right even before signing in). */
export const currentLoader = () => { const l = LS.get('loader-soc'); return validLoader(l) ? l : DEFAULT_LOADER; };
export function applyLoader() {
  const l = currentLoader();
  try {
    const el = document.getElementById('loader'); LOADERS.forEach(([k]) => el.classList.toggle('ld-' + k, k === l));
    const box = el.querySelector('.ldlogo'), old = box.querySelector('.ldx');
    if (old) old.remove();
    box.insertAdjacentHTML('afterbegin', loaderSvg(l)); // before the logo, so the logo is drawn over it
  } catch { /* no page (tests) */ }
  return l;
}
/** Remember the society's loader (from its settings) so the next loader, after a reload too, already uses it. */
export function setSocietyLoader(l) { LS.set('loader-soc', validLoader(l) ? l : null); return applyLoader(); }
/** The loaders, each with a small moving preview of the logo; onPick(name) is called with the one chosen. */
export function loaderPicker(el, onPick, selected) {
  const sel = validLoader(selected) ? selected : DEFAULT_LOADER;
  el.className = 'looks ldpick'; el.setAttribute('role', 'group');
  el.innerHTML = LOADERS.map(([k, n]) => `<button type="button" class="look ldchoice" data-loader="${k}" aria-pressed="${k === sel}"><span class="ldp ld-${k}" aria-hidden="true"><span class="ldlogo">${loaderSvg(k, 'p')}${LOADER_INNER}</span></span>${n}${icon('check', 'i lkon')}</button>`).join('');
  el.onclick = (e) => { const b = e.target.closest('[data-loader]'); if (!b) return; el.querySelectorAll('[data-loader]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); onPick(b.dataset.loader); };
}
// #loader is already on the page when this file runs (modules run after the page is read), before anything shows the loader.
applyLoader();

/* ---------- drawn icons (24x24, drawn with a line; colour follows the text) ---------- */
// Icons: Lucide 0.460.0 (lucide.dev), ISC licence. Copyright (c) Cole Bemis 2013-2022 (Feather, MIT) and Lucide Contributors 2022.
// Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided
// that the above copyright notice and this permission notice appear in all copies. The candle is our own.
// 2.91.6: one line set. Before, the page's own sprite (index.html, Lucide 0.460) and these drew check, chevrons, Back, chat, bank and
// others twice, in different shapes. Now these are the only shapes, in Lucide's (ISC licence) on its 24px grid with round ends, our
// own candle beside them; style.css draws them at one weight (2.2 in the warm look). The sprite is put on the page as soon as this
// file runs, under two names: #ic-x for icon('x') and #i-x for the markup in index.html (ALIAS: where the page's old name meant
// another shape, such as #i-check, a tick in a circle).
const PATHS = {
  home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  coins: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  candle: '<path d="M12 2.8c1.7 2 1.7 3.6 0 5.2-1.7-1.6-1.7-3.2 0-5.2z"/><rect x="8.5" y="10" width="7" height="11" rx="1.2"/><path d="M6 21h12"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  usercircle: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="10" r="3"/><path d="M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662"/>',
  userplus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkcircle: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M14 8H8"/><path d="M16 12H8"/><path d="M13 16H8"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  chev: '<path d="m9 18 6-6-6-6"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  key: '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  cal: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
  sliders: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  list: '<path d="M3 12h.01M3 18h.01M3 6h.01M8 12h13M8 18h13M8 6h13"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  bank: '<path d="M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7"/><path d="M12 2l8 5H4z"/>',
  pay: '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
  play: '<circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4z"/>',
  dots: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  warn: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  mark: '<circle cx="12" cy="12" r="10"/><path d="M12 7.5v5.5"/><path d="M12 16.5h.01"/>',
  bang: '<path d="M12 5v9"/><path d="M12 19h.01"/>',
  stop: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  celebrate: '<path d="M5.8 11.3 2 22l10.7-3.79"/><path d="M4 3h.01M22 8h.01M15 2h.01M22 20h.01"/><path d="M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z"/><path d="m22 2-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10"/>',
  up: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  down: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  megaphone: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  phone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
  open: '<circle cx="12" cy="12" r="9"/>',
  minus: '<path d="M5 12h14"/>',
  // 2.96.0: the admin's pop-up messages (popup.js): sent to a second admin, something to do first, no signal
  send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-4 0"/><path d="M14 10V4a2 2 0 0 0-4 0v2"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
  nosignal: '<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/>',
  pen: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
};
// The page's own names (index.html and older markup: <use href="#i-…">) that mean another shape than icon() of the same name.
const ALIAS = { check: 'checkcircle', tick: 'check', user: 'usercircle', family: 'users', join: 'userplus', dups: 'copy' };
const SPRITE = [...Object.keys(PATHS), ...Object.keys(ALIAS)];
let sprite = false;
/** Put the one sprite on the page (once): #ic-name for icon(), #i-name for the page's markup. */
export function iconSprite() {
  if (sprite || typeof document === 'undefined' || !document.body) return;
  sprite = true;
  const sym = (id, p) => `<symbol id="${id}" viewBox="0 0 24 24">${p}</symbol>`;
  document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">${Object.entries(PATHS).map(([n, p]) => sym('ic-' + n, p)).join('')}${[...new Set(SPRITE)].map((n) => sym('i-' + n, PATHS[ALIAS[n] || n])).join('')}</svg>`);
}
/** An icon as markup: icon('home'). */
export function icon(name, cls = 'i') {
  if (!PATHS[name]) return '';
  iconSprite();
  return `<svg class="${cls}" aria-hidden="true"><use href="#ic-${name}"/></svg>`;
}
/** An icon that carries meaning on its own (no words beside it): read out as its label. */
export function iconSay(name, label, cls = 'i') {
  return icon(name, cls).replace('aria-hidden="true"', `role="img" aria-label="${String(label).replace(/[&<>"]/g, '')}"`);
}
/** The same drawn icons for CSS (2.14.0): the message boxes and lists draw them with mask-image: var(--ic-info) and friends,
 *  in the box's own colour. Set once on <html>; html.ic tells theme.css they are there. */
const MASKS = ['info', 'check', 'clock', 'warn', 'mark', 'stop', 'lock', 'celebrate', 'arrow', 'x', 'open', 'plus', 'minus'];
const SIGN_MASKS = ['info', 'check', 'clock', 'warn', 'stop', 'lock'];
export function iconMasks(root = typeof document !== 'undefined' ? document.documentElement : null) {
  if (!root) return;
  for (const n of MASKS) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${PATHS[n]}</svg>`;
    root.style.setProperty('--ic-' + n, `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
  }
  for (const n of SIGN_MASKS) root.style.setProperty('--ib-' + n, signMask(n)); // 2.113.0: the message boxes, as beads on a thread
  root.classList.add('ic');
}
iconMasks();
iconSprite(); // at once: index.html's own markup (the bottom menu, the tiles) uses it too

/* ---------- typing boxes ---------- */
/** A mistake in one box: a red line round it and red words under it, read out with the box (aria-invalid, aria-describedby).
 *  fieldError(box, '') clears it; typing in the box clears it too. */
export function fieldError(el, msg) {
  if (!el) return;
  const id = (el.id || 'f') + '-err', after = el.closest('.pw') || el;
  let p = document.getElementById(id);
  if (!p) { p = document.createElement('p'); p.className = 'ferr'; p.id = id; after.insertAdjacentElement('afterend', p); }
  p.textContent = msg || '';
  const by = (el.getAttribute('aria-describedby') || '').split(' ').filter((x) => x && x !== id);
  if (msg) { el.setAttribute('aria-invalid', 'true'); by.push(id); } else el.removeAttribute('aria-invalid');
  if (by.length) el.setAttribute('aria-describedby', by.join(' ')); else el.removeAttribute('aria-describedby');
  if (msg) el.addEventListener('input', () => fieldError(el, ''), { once: true });
}

/* ---------- bigger writing ---------- */
/** "Bigger writing": everything a little larger, kept on this phone (both sites). bigWriting() reads it, bigWriting(true) sets it. */
export function bigWriting(on) {
  if (on !== undefined) LS.set('bp-big', on ? '1' : null);
  const v = LS.get('bp-big') === '1';
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('big', v);
  return v;
}

/* ---------- loading and empty ---------- */
/** One calm line with an icon in a soft circle: an empty list (a tick by default) or something loading (a turning ring). */
export const emptyState = (text, name = 'check', cls = 'ok') => `<div class="empty"><span class="eic ${cls}">${icon(name)}</span><p>${text}</p></div>`;
export const loadingState = (text) => `<div class="empty loading" role="status"><span class="eic" aria-hidden="true"></span><p>${text}</p></div>`;

/* ---------- the clear stop, and a page that cannot load ---------- */
const plain = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// The box of 2.94.0 (theme.css .hbox), for every page since 2.97.0: a coloured bar that says it in a few words, then what is wrong, why
// and what to do. The kind is never told by the colour alone: the bar has an icon and words.
//   bad   red, this cannot go on     warn  amber, wait or check first     ''  navy, good to know (what a family reads is never red)
const STOP_ICON = { bad: 'stop', warn: 'mark', '': 'mark' };
/** title: plain words. inner: markup (the white panel is class hline). o.icon: another icon (clock: wait); o.cls: one more class. */
export const clearStop = (kind, title, inner, o = {}) => `<section class="hbox${kind ? ' ' + kind : ''}${o.cls ? ' ' + o.cls : ''}"><h3>${icon(o.icon || STOP_ICON[kind] || 'mark')}<span>${plain(title)}</span></h3><div class="hbin">${inner}</div></section>`;

/**
 * Why a read failed (2.97.0), so the page does not say "no signal" about our own fault: 'offline' (the phone has no connection), 'weak'
 * (it has one, but nothing came back), 'system' (our side answered with a fault), 'out' (the sign-in ended), or 'said' (the server's
 * own sentence, shown as it is). A bug in the page itself (a TypeError and the like) is our side too: its raw words are never shown; but a
 * page file that did not arrive is also a TypeError, and is the connection. e: the error backend.js made (network, status, code). online: navigator.onLine.
 */
export function failKind(e, online = typeof navigator === 'undefined' ? true : navigator.onLine !== false) {
  const x = e && typeof e === 'object' ? e : {}, m = String(x.message || e || '');
  if (x.code === 'unauthenticated') return 'out';
  if (Number(x.status) >= 500 || x.code === 'internal' || !m || /^Something went wrong on our side/.test(m)) return 'system';
  if (x.network || isChunkError(e)) return online ? 'weak' : 'offline';
  if (x.name && x.name !== 'Error') return 'system';
  return 'said';
}
/** [icon, bold line, what to do] for each. The member site needs them in every language (tests/unit/clearstop.test.mjs). */
export const FAIL_WORDS = Object.freeze({
  offline: ['nosignal', 'No signal right now', 'Check your data or Wi-Fi.'],
  weak: ['nosignal', 'We could not reach the system', 'Check your data or Wi-Fi.'],
  system: ['warn', 'Something is wrong on our side', 'It is not your phone or your data. Please try again in a moment.'],
  out: ['lock', 'You are signed out', 'Please sign in again.'],
  said: ['mark', 'This could not open', ''],
});
export const UNCHANGED = 'Nothing was changed.';
/**
 * The calm card for a page (or a part of one) that could not be read. Only for a read: after a failed save nobody knows what was saved.
 * sure: nothing was saved just before either, so "Nothing was changed." is true (a list that is drawn again after a save: false).
 * say: the words in the reader's language. The one button is Try again, or Sign in when the sign-in ended.
 */
export function failCard(e, { sure = false, say = (s) => s, online } = {}) {
  const kind = failKind(e, online), [pic, title, todo] = FAIL_WORDS[kind];
  const text = [sure && kind !== 'out' ? say(UNCHANGED) : '', kind === 'said' ? say(String(e.message || e)) : say(todo)].filter(Boolean).join(' ');
  return `<div class="empty failc" role="alert" data-why="${kind}"><span class="eic">${beadSign(pic)}</span><p class="fct">${plain(say(title))}</p><p class="fcw">${plain(text)}</p><button class="btn" type="button" data-fail="${kind === 'out' ? 'in' : 'again'}">${plain(say(kind === 'out' ? 'Sign in' : 'Try again'))}</button></div>`;
}
/** Put the card in box and make its button work: again() reads once more, signIn() opens the sign-in. */
export function showFail(box, e, { again, signIn, ...o } = {}) {
  if (!box) return;
  box.innerHTML = failCard(e, o);
  const b = box.querySelector('[data-fail]');
  b.onclick = () => (b.dataset.fail === 'in' && signIn ? signIn() : again && again());
}

/* ---------- small animations ---------- */
const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The green tick that draws itself. */
export const tick = () => '<svg class="tick" viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="26"/><path d="M16 29l8 8 16-17"/></svg>';
/** Count a number up to n (plain text; whole numbers only). Shows n at once for people who turned animations off. */
export function countUp(el, n, fmt = (v) => String(v), ms = 700) {
  n = Math.round(Number(n) || 0);
  if (still() || n < 2 || typeof requestAnimationFrame !== 'function') { el.textContent = fmt(n); return; }
  const t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / ms); el.textContent = fmt(Math.round(n * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

/* ---------- folds (2.20.2) ---------- */
// A fold opened with a tap, or Enter on the keyboard, eases in (theme.css .acc-in); one the page draws already open does not move.
if (typeof document !== 'undefined') document.addEventListener('click', (ev) => {
  const s = ev.target && ev.target.closest ? ev.target.closest('summary') : null, d = s && s.parentElement;
  if (!d || d.tagName !== 'DETAILS' || d.open) return;
  d.classList.remove('acc-in'); void d.offsetWidth; d.classList.add('acc-in'); // start the easing again on each opening
});

/* ---------- a new version (2.53.0) ---------- */
/**
 * Register the offline helper (sw.js) and say when a new version is waiting: ready(use) is called, and use() switches to it and
 * opens the page again. Nothing is ever changed under a form being filled in. A helper from before 2.53.0 is replaced quietly: it
 * already opened this page from the network.
 */
export async function watchUpdate(ready) {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  const reg = await sw.register('sw.js').catch(() => null); if (!reg) return;
  const keepsCopy = () => new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => ok(true); setTimeout(() => ok(false), 4000); sw.controller.postMessage('who', [c.port2]); });
  let told = null;
  const waiting = async () => {
    const w = reg.waiting; if (!w || !sw.controller || told === w) return;
    told = w;
    if (!await keepsCopy()) { w.postMessage('use'); return; }
    ready(() => { sw.addEventListener('controllerchange', () => location.reload(), { once: true }); (reg.waiting || w).postMessage('use'); });
  };
  const watch = (w) => { if (w) w.addEventListener('statechange', () => { if (w.state === 'installed') waiting(); }); };
  reg.addEventListener('updatefound', () => watch(reg.installing)); watch(reg.installing); waiting();
  // An app left open for days: look again when it comes back to the front, at most once an hour.
  let at = Date.now();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - at > 36e5) { at = Date.now(); reg.update().catch(() => {}); } });
}

/* ---------- 2.114.0: the main button shows the waiting (theme.css .sending) ---------- */
const MAIN_BTN = '.btn:not(.btn2,.alt,.bad,.sm,.wa,.wagreen,.ok,[disabled])';
/** How long the button waits alone; after that the usual loader shows, with its words. */
export const ALONE_MS = 4000;
let pressed = null, waitTick = 0;
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('click', (e) => { const b = e.target.closest ? e.target.closest('button,a,summary') : null; pressed = b && b.matches(MAIN_BTN) ? { b, at: Date.now() } : null; }, true);
const seen = (b) => b.isConnected && b.offsetParent !== null && getComputedStyle(b).getPropertyValue('--btn-bead').trim() !== 'transparent';
function endPress(ld) { clearInterval(waitTick); waitTick = 0; ld.classList.remove('onbtn'); document.querySelectorAll('.btn.sending').forEach((b) => b.classList.remove('sending')); }
/**
 * Called by busy() on both sites, after the loader is shown or hidden. When the wait began with a tap on a main button that is still on the
 * page, its beads fill and the loader stays unseen (it still stops taps); without one, or when it takes long, the loader shows as always.
 */
export function pressWait(on) {
  const ld = document.getElementById('loader');
  if (!on) { pressed = null; return endPress(ld); }
  if (waitTick || !pressed || Date.now() - pressed.at > ALONE_MS || !seen(pressed.b)) return;
  const { b } = pressed, from = Date.now(); pressed = null;
  b.classList.add('sending'); ld.classList.add('onbtn');
  waitTick = setInterval(() => { if (Date.now() - from > ALONE_MS || !seen(b)) endPress(ld); }, 150);
}

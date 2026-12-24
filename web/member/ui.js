// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Shared by both sites (identical copy in web/member and web/admin; CI checks they match): looks (themes), the loader, drawn icons, tick,
// counting numbers.
import { fillSvg } from './beads.js';
const LS = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private window: the look just is not remembered */ } } };

/* ---------- looks ---------- */
// 2.63.0: three more, added beside the first three (which did not change): Shweshwe indigo, Night ember (a second dark look) and Big
// and clear (bigger words, black on white, for older members). A phone in dark mode still gets Night sky unless it chose a look.
export const LOOKS = [['shweshwe', 'Shweshwe navy'], ['shweshwe-gold', 'Shweshwe gold'], ['indigo', 'Shweshwe indigo'], ['night', 'Night sky'], ['ember', 'Night ember'], ['clear', 'Big and clear']];
// The colour of the phone's own top bar for each look (the header's colour); Shweshwe navy's for the rest.
const BAR = { 'shweshwe-gold': '#EBB963', indigo: '#1E2A6E', ember: '#10161E' };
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
const PATHS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/><circle cx="16.5" cy="14.5" r="1.2"/>',
  coins: '<circle cx="9" cy="9" r="5.5"/><path d="M14.5 9.6A5.5 5.5 0 1 1 9.6 14.5"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5c2.8.3 5 2.6 5 5.5"/>',
  candle: '<path d="M12 3c1.6 2 1.6 3.6 0 4.6-1.6-1-1.6-2.6 0-4.6z"/><rect x="9" y="10" width="6" height="11" rx="1"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
  userplus: '<circle cx="10" cy="8" r="4"/><path d="M3 21c0-3.9 3.1-7 7-7 1.6 0 3 .5 4.2 1.3M18 14v6M15 17h6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M3 13h5l1.5 2.5h5L16 13h5"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h8M8 13h5"/>',
  chart: '<path d="M4 20V11M10 20V5M16 20v-7M2 20h20"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  file: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17.5v.5"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7v.5M12 17h.01"/>',
  bank: '<path d="M3 10l9-6 9 6M5 10v8M9.7 10v8M14.3 10v8M19 10v8M3 20h18"/>',
  dots: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.01"/>',
  stop: '<circle cx="12" cy="12" r="9.5"/><path d="M5.5 18.5l13-13"/>',
  celebrate: '<path d="M4 20l5-14 9 9z"/><path d="M14 4v.01M19 3v.01M20 9v.01M17 7l3-3"/>',
  up: '<path d="M12 20V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 4v15M6 13l6 6 6-6"/>',
  megaphone: '<path d="M3 10v4a1 1 0 0 0 1 1h3l8 4V5L7 9H4a1 1 0 0 0-1 1z"/><path d="M18.5 9a4 4 0 0 1 0 6M7 15l1.5 5h3L10 16"/>',
  phone: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  open: '<circle cx="12" cy="12" r="8"/>',
  minus: '<path d="M5 12h14"/>',
  pen: '<path d="M21.2 6.8a2.8 2.8 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8l-1.3 4.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5z"/><path d="M15 5l4 4"/>',
};
let sprite = false;
/** An icon as markup: icon('home'). The sprite is added to the page the first time. */
export function icon(name, cls = 'i') {
  if (!PATHS[name]) return '';
  if (!sprite && typeof document !== 'undefined') {
    sprite = true;
    document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">${Object.entries(PATHS).map(([n, p]) => `<symbol id="ic-${n}" viewBox="0 0 24 24">${p}</symbol>`).join('')}</svg>`);
  }
  return `<svg class="${cls}" aria-hidden="true"><use href="#ic-${name}"/></svg>`;
}
/** An icon that carries meaning on its own (no words beside it): read out as its label. */
export function iconSay(name, label, cls = 'i') {
  return icon(name, cls).replace('aria-hidden="true"', `role="img" aria-label="${String(label).replace(/[&<>"]/g, '')}"`);
}
/** The same drawn icons for CSS (2.14.0): the message boxes and lists draw them with mask-image: var(--ic-info) and friends,
 *  in the box's own colour. Set once on <html>; html.ic tells theme.css they are there. */
const MASKS = ['info', 'check', 'clock', 'warn', 'stop', 'lock', 'celebrate', 'arrow', 'x', 'open', 'plus', 'minus'];
export function iconMasks(root = typeof document !== 'undefined' ? document.documentElement : null) {
  if (!root) return;
  for (const n of MASKS) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${PATHS[n]}</svg>`;
    root.style.setProperty('--ic-' + n, `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
  }
  root.classList.add('ic');
}
iconMasks();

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

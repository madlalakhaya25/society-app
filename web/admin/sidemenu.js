// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.98.0, the left menu on a laptop or a big screen (the owner's drawing of 26 Dec 2026, "a with the option of c, like a button to close to
// slim"): navy, with the gold zigzag on its edge and a round button there that makes it slim or opens it, remembered on that computer. It is
// the phone's bottom bar (index.html #botnav, the same four buttons) with more round it: the logo and the society's name, To do's pages
// with their counts under To do, and the admin's name with Sign out at the bottom. So the strip at the top goes on these screens (wide.css).
// On a phone none of this is made.
import { $, S, full, superAdmin } from './state.js';
import { admin } from './backend.js';
import { esc } from './format.js';
import { icon } from './ui.js';
import { roleWord } from './adminux.js';
import { rowsNow, menuTabs } from './todo.js';
import { MENU_FROM, MENU_KEY, menuOpen, menuPages, menuHere, firstLetter } from './wide.js';

const MENU = typeof matchMedia === 'function' ? matchMedia(`(min-width: ${MENU_FROM}px)`) : null;
const kept = () => { try { return localStorage.getItem(MENU_KEY) || ''; } catch (e) { return ''; } };
let chosen = ''; // when the browser keeps nothing: at least for this visit
const isOpen = () => menuOpen(innerWidth, chosen || kept());
const count = (n) => (n > 99 ? '99+' : String(n));

/** The parts the bottom bar does not have, made once. */
function build(nav) {
  const el = (id, cls, html) => { const d = document.createElement('div'); d.id = id; d.className = cls; d.innerHTML = html; return d; };
  nav.prepend(el('sm-head', 'smhead', '<img src="logo.jpg" alt=""><div class="smt"><b id="sm-soc"></b><span>Admin</span></div>'));
  nav.querySelector('[data-nav="todo"]').after(el('sm-sub', 'smsub', ''));
  nav.append(el('sm-who', 'smwho', ''));
  const edge = document.createElement('i'); edge.id = 'sm-edge'; edge.setAttribute('aria-hidden', 'true');
  const b = document.createElement('button'); b.type = 'button'; b.id = 'sm-btn'; b.setAttribute('aria-controls', 'botnav');
  b.innerHTML = icon('chev');
  b.onclick = () => { chosen = isOpen() ? 'slim' : 'open'; try { localStorage.setItem(MENU_KEY, chosen); } catch (e) { /* this visit only */ } paintMenu(); };
  nav.before(b, edge);
  // Slim: the letter opens a small box with the name and Sign out. Escape, a tap elsewhere or moving on closes it.
  nav.addEventListener('click', (ev) => {
    if (ev.target.closest('#sm-out')) return admin.signOut();
    if (ev.target.closest('#sm-me')) return who($('sm-box').hidden);
  });
  document.addEventListener('click', (ev) => { if (!ev.target.closest('#sm-who')) who(false); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && $('sm-me') && !$('sm-box').hidden) { who(false); $('sm-me').focus(); } });
  $('sm-who').addEventListener('focusout', (ev) => { if (ev.relatedTarget && !ev.relatedTarget.closest('#sm-who')) who(false); });
}
/** Open or close the small box (slim menu only). */
function who(on) { const b = $('sm-me'), box = $('sm-box'); if (!b || !box) return; box.hidden = !on; b.setAttribute('aria-expanded', String(on)); if (on) $('sm-out').focus(); }

/** The name, what they may do, and Sign out: in full at the bottom of the open menu; behind the letter when it is slim. */
function whoHtml(open) {
  const letter = esc(firstLetter(S.me.name)), role = superAdmin() ? 'Super admin' : roleWord(S.me.role);
  const box = `<span class="smn"><b>${esc(S.me.name)}</b><small>${esc(role)}</small></span><button type="button" id="sm-out">Sign out</button>`;
  return open ? `<span class="smav" aria-hidden="true">${letter}</span>${box}`
    : `<button type="button" class="smav" id="sm-me" aria-expanded="false" aria-controls="sm-box" aria-label="${esc(S.me.name)}: name and Sign out">${letter}</button><div class="smbox" id="sm-box" hidden>${box}</div>`;
}
/** Draws the menu again: called whenever the bar or its counts are (shell.js), and when the window crosses the width. */
export function paintMenu() {
  const nav = $('botnav'); if (!nav) return;
  const on = !!(MENU && MENU.matches && S.me && !nav.classList.contains('hide'));
  const open = on && isOpen(), was = document.body.classList;
  was.toggle('smopen', open); was.toggle('smslim', on && !open);
  if (!on) return;
  if (!$('sm-head')) build(nav);
  $('sm-soc').textContent = S.name || $('sname').textContent;
  const b = $('sm-btn'); b.setAttribute('aria-expanded', String(open)); b.setAttribute('aria-label', open ? 'Make the menu small' : 'Open the menu'); b.title = b.getAttribute('aria-label');
  const here = menuHere(S.navOn, S.tab);
  const sub = menuPages(rowsNow(), menuTabs(), !!full()).map((p) => `<button type="button" data-go="${p.go}"${p.tab ? ` data-tab="${esc(p.tab)}"` : ''}${p.key === here ? ' class="on" aria-current="page"' : ''}><span>${esc(p.label)}</span>${p.n ? `<b>${count(p.n)}</b>` : ''}</button>`).join('');
  const box = $('sm-sub'); if (box.dataset.h !== sub) { const f = [...box.children].indexOf(document.activeElement); box.innerHTML = sub; box.dataset.h = sub; if (f >= 0 && box.children[f]) box.children[f].focus({ preventScroll: true }); }
  const w = $('sm-who'), html = whoHtml(open); if (w.dataset.h !== html) { w.innerHTML = html; w.dataset.h = html; }
}
if (MENU && MENU.addEventListener) for (const m of [MENU, matchMedia('(min-width: 1100px)')]) m.addEventListener('change', paintMenu);

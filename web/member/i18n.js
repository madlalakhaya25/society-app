// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Languages for the member site: English, isiZulu, isiXhosa, Sesotho and Setswana.
// The English text in the page is the key: a language file maps that exact English text to its translation,
// and anything without a translation simply stays in English. Admin pages stay in English.
export const LANGS = [['en', 'English'], ['zu', 'isiZulu'], ['xh', 'isiXhosa'], ['st', 'Sesotho'], ['tn', 'Setswana']];
const KEY = 'bp-lang';
let dict = {}, lang = 'en';

const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
const SKIP = /^(SCRIPT|STYLE|SVG|SYMBOL|TEXTAREA)$/i;

/** The language this phone last used, or one of the phone's own languages, or English. */
export function startLang() {
  try { const k = localStorage.getItem(KEY); if (LANGS.some(([c]) => c === k)) return k; } catch { /* storage blocked */ }
  const prefs = (typeof navigator !== 'undefined' && (navigator.languages || [navigator.language])) || [];
  for (const p of prefs) { const c = String(p || '').slice(0, 2).toLowerCase(); if (c !== 'en' && LANGS.some(([x]) => x === c)) return c; }
  return 'en';
}
export const getLang = () => lang;

/** Translate a sentence written in code. Words in {braces} are filled from vars. */
export function t(en, vars) {
  let s = dict[en] !== undefined ? dict[en] : en;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined ? '' : vars[k]));
  return s;
}

/** Walk the page and put each known English text into the chosen language (or back to English). */
export function applyDom(root = document.body) {
  if (!root) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement && SKIP.test(n.parentElement.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const src = n.__en || norm(n.nodeValue);
    if (!src) continue;
    const tr = lang === 'en' ? undefined : dict[src];
    if (tr === undefined && !n.__en) continue;
    if (!n.__en) n.__en = src;
    const lead = (n.nodeValue.match(/^\s*/) || [''])[0], trail = (n.nodeValue.match(/\s*$/) || [''])[0];
    n.nodeValue = lead + (tr === undefined ? n.__en : tr) + trail;
  }
  for (const el of root.querySelectorAll ? root.querySelectorAll('[placeholder],[aria-label],[title],[alt]') : []) {
    for (const a of ATTRS) {
      if (!el.hasAttribute(a)) continue;
      const k = 'en' + a, src = el.dataset[k] || norm(el.getAttribute(a));
      const tr = lang === 'en' ? undefined : dict[src];
      if (tr === undefined && !el.dataset[k]) continue;
      el.dataset[k] = src; el.setAttribute(a, tr === undefined ? src : tr);
    }
  }
}

/** Choose a language: load its file, remember the choice on this phone, and translate the page. */
export async function setLang(code, { remember = true } = {}) {
  if (!LANGS.some(([c]) => c === code)) code = 'en';
  try { dict = code === 'en' ? {} : (await import(`./lang/${code}.js`)).default; } catch { dict = {}; code = 'en'; }
  lang = code;
  if (remember) { try { localStorage.setItem(KEY, code); } catch { /* storage blocked */ } }
  document.documentElement.lang = code;
  applyDom();
}

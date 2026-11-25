// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Languages for the member site: English, isiZulu, isiXhosa, Sesotho and Setswana.
// The English text in the page is the key: a language file maps that exact English text to its translation,
// and anything without a translation simply stays in English. Admin pages stay in English.
export const LANGS = [['en', 'English'], ['zu', 'isiZulu'], ['xh', 'isiXhosa'], ['st', 'Sesotho'], ['tn', 'Setswana']];
const KEY = 'bp-lang';
let dict = {}, lang = 'en', pats = [];

const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
const SKIP = /^(SCRIPT|STYLE|SVG|SYMBOL|TEXTAREA)$/i;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A text with {values} in it (for example "A family list can have {max} people.") matches any sentence of that shape. */
function buildPatterns() {
  pats = Object.keys(dict).filter((k) => /\{\w+\}/.test(k)).map((k) => {
    const names = [];
    const re = new RegExp('^' + k.split(/(\{\w+\})/).map((p) => { const m = p.match(/^\{(\w+)\}$/); if (m) { names.push(m[1]); return '(.+?)'; } return esc(p); }).join('') + '$');
    return { re, names, key: k };
  });
}
const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined ? '' : vars[k]));
/** The translation of an English text, or undefined. Values inside {braces} are translated too when they are known texts. */
export function lookup(src, depth = 0) {
  if (dict[src] !== undefined) return dict[src];
  if (depth > 2) return undefined;
  for (const p of pats) {
    const m = src.match(p.re);
    if (!m) continue;
    const vars = {};
    p.names.forEach((n, i) => { const x = lookup(m[i + 1], depth + 1); vars[n] = x !== undefined ? x : m[i + 1]; });
    return fill(dict[p.key], vars);
  }
  return undefined;
}
/** A word typed or picked in the chosen language (for example a relationship) turned back into the English the admins' pages use. */
let rev = null, revFor = null;
export function toEnglish(text) {
  const v = String(text || '').trim();
  if (!v || lang === 'en') return v;
  if (revFor !== dict) { rev = new Map(Object.entries(dict).filter(([k]) => !/\{\w+\}/.test(k)).map(([k, x]) => [String(x).toLowerCase(), k])); revFor = dict; }
  return rev.get(v.toLowerCase()) || v;
}
/** The locale for dates and numbers in the chosen language (falls back to English where a phone does not know it). */
export const locale = () => {
  const l = `${lang}-ZA`;
  try { return lang !== 'en' && Intl.DateTimeFormat.supportedLocalesOf([l]).length ? l : 'en-ZA'; } catch { return 'en-ZA'; }
};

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
  const hit = lookup(en);
  let s = hit !== undefined ? hit : en;
  if (vars) s = fill(s, vars);
  return s;
}

/** Put one text node into the chosen language (or back to English). */
function textNode(n) {
  if (!n.parentElement || SKIP.test(n.parentElement.tagName)) return;
  const src = n.__en || norm(n.nodeValue);
  if (!src) return;
  const tr = lang === 'en' ? undefined : lookup(src);
  if (tr === undefined && !n.__en) return;
  if (n.__en && tr !== undefined && n.__done === tr) return;
  if (!n.__en) n.__en = src;
  const lead = (n.nodeValue.match(/^\s*/) || [''])[0], trail = (n.nodeValue.match(/\s*$/) || [''])[0];
  const out = lead + (tr === undefined ? n.__en : tr) + trail;
  n.__done = tr === undefined ? undefined : tr;
  if (n.nodeValue !== out) n.nodeValue = out;
}
function attrs(el) {
  for (const a of ATTRS) {
    if (!el.hasAttribute(a)) continue;
    const k = 'data-en-' + a, kept = el.getAttribute(k), src = kept || norm(el.getAttribute(a));
    const tr = lang === 'en' ? undefined : lookup(src);
    if (tr === undefined && !kept) continue;
    el.setAttribute(k, src); el.setAttribute(a, tr === undefined ? src : tr);
  }
}

/** Walk the page (or part of it) and put each known English text into the chosen language. */
export function applyDom(root = document.body) {
  if (!root) return;
  if (root.nodeType === 3) return textNode(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) textNode(n);
  if (root.matches && root.matches('[placeholder],[aria-label],[title],[alt]')) attrs(root);
  for (const el of root.querySelectorAll ? root.querySelectorAll('[placeholder],[aria-label],[title],[alt]') : []) attrs(el);
}

/** Texts on the page that have no translation yet (for the tests and for finding gaps). Names and numbers are left out. */
export function missing(root = document.body) {
  const out = new Set();
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!n.parentElement || SKIP.test(n.parentElement.tagName) || n.__en) continue;
    const t = norm(n.nodeValue);
    if (/[A-Za-z]{3,}/.test(t) && lookup(t) === undefined) out.add(t);
  }
  for (const el of root.querySelectorAll('[placeholder],[aria-label],[title],[alt]')) for (const a of ATTRS) { const t = el.hasAttribute('data-en-' + a) ? '' : norm(el.getAttribute(a) || ''); if (/[A-Za-z]{3,}/.test(t) && lookup(t) === undefined) out.add(t); }
  return [...out];
}
try { globalThis.__i18nMissing = () => missing(); } catch { /* not in a page */ }

/** Translate whatever the page adds or changes later (account summary, messages, errors). */
export function watch() {
  new MutationObserver((muts) => {
    if (lang === 'en') return;
    for (const m of muts) {
      if (m.type === 'characterData') { textNode(m.target); continue; }
      for (const n of m.addedNodes) if (n.nodeType === 1 || n.nodeType === 3) applyDom(n);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}

/** Choose a language: load its file, remember the choice on this phone, and translate the page. */
export async function setLang(code, { remember = true } = {}) {
  if (!LANGS.some(([c]) => c === code)) code = 'en';
  try { dict = code === 'en' ? {} : (await import(`./lang/${code}.js`)).default; } catch { dict = {}; code = 'en'; }
  lang = code;
  if (remember) { try { localStorage.setItem(KEY, code); } catch { /* storage blocked */ } }
  buildPatterns();
  document.documentElement.lang = code;
  applyDom();
}

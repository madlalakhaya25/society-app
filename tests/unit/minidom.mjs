// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.126.0: a very small page for the unit tests, so a page file of the admin site is run as it is (payseen.test.mjs): HTML written with
// innerHTML becomes elements that are found, clicked, focused and typed on, and events go up to the document. Only what those pages use:
// selectors by tag, #id, .class, [attribute] and [attribute="value"], :not(), inside each other, and lists of them. No layout and no styles.
const VOID = /^(input|br|img|use|hr|meta|link)$/i;
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&');
const dash = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
/** One part of a selector: "button.x[data-no="P-1"]:not(.y)". */
function test1(el, sel) {
  let s = sel, m;
  while (s) {
    if ((m = /^:not\(([^()]*)\)/.exec(s))) { if (m[1].split(',').some((x) => el.matches(x.trim()))) return false; }
    else if ((m = /^#([\w-]+)/.exec(s))) { if (el.id !== m[1]) return false; }
    else if ((m = /^\.([\w-]+)/.exec(s))) { if (!el.classList.contains(m[1])) return false; }
    else if ((m = /^\[([\w-]+)(?:="([^"]*)")?\]/.exec(s))) { if (!(m[1] in el.attrs) || (m[2] != null && el.attrs[m[1]] !== m[2])) return false; }
    else if ((m = /^(\w+)/.exec(s))) { if (el.tagName !== m[1].toUpperCase()) return false; }
    else throw new Error(`minidom: selector ${sel}`);
    s = s.slice(m[0].length);
  }
  return true;
}
function fits(el, sel, scope) {
  const parts = sel.replace(/\s*>\s*/g, ' > ').trim().split(/\s+(?![^[]*\])/), last = parts.pop();
  if (last === ':scope' ? el !== scope : !test1(el, last)) return false;
  if (!parts.length) return true;
  if (parts[parts.length - 1] === '>') { parts.pop(); return !!el.parentElement && fits(el.parentElement, parts.join(' '), scope); }
  for (let p = el.parentElement; p; p = p.parentElement) if (fits(p, parts.join(' '), scope)) return true;
  return false;
}
class Text { constructor(t) { this.text = t; } get textContent() { return this.text; } get html() { return this.text; } }
export class El {
  constructor(tag, doc) {
    Object.assign(this, { tagName: tag.toUpperCase(), attrs: {}, kids: [], parentElement: null, doc, on: {}, offsetHeight: 20, offsetWidth: 40, clientWidth: 240 });
    this.style = { setProperty() {} };
    this.dataset = new Proxy({}, { get: (o, k) => (typeof k === 'string' ? this.attrs[`data-${dash(k)}`] : undefined), has: (o, k) => `data-${dash(k)}` in this.attrs,
      set: (o, k, v) => { this.attrs[`data-${dash(k)}`] = String(v); return true; }, deleteProperty: (o, k) => delete this.attrs[`data-${dash(k)}`] });
    const list = () => (this.attrs.class || '').split(/\s+/).filter(Boolean), put = (l) => { this.attrs.class = l.join(' '); };
    this.classList = { contains: (c) => list().includes(c), add: (...c) => put([...new Set([...list(), ...c])]), remove: (...c) => put(list().filter((x) => !c.includes(x))),
      toggle: (c, on = !list().includes(c)) => { if (on) this.classList.add(c); else this.classList.remove(c); return on; } };
  }
  get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = v; }
  get className() { return this.attrs.class || ''; } set className(v) { this.attrs.class = v; }
  get hidden() { return 'hidden' in this.attrs; } set hidden(v) { if (v) this.attrs.hidden = ''; else delete this.attrs.hidden; }
  get disabled() { return 'disabled' in this.attrs; } set disabled(v) { if (v) this.attrs.disabled = ''; else delete this.attrs.disabled; }
  get open() { return 'open' in this.attrs; } set open(v) { if (v) this.attrs.open = ''; else delete this.attrs.open; }
  get checked() { return 'checked' in this.attrs; } set checked(v) { if (v) this.attrs.checked = ''; else delete this.attrs.checked; }
  get value() { return this.val != null ? this.val : this.attrs.value || ''; } set value(v) { this.val = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; } setAttribute(k, v) { this.attrs[k] = String(v); }
  get defaultValue() { return this.attrs.value || ''; } get type() { return this.attrs.type || ''; } get defaultSelected() { return 'selected' in this.attrs; } get options() { return this.querySelectorAll('option'); }
  get textContent() { return this.kids.map((k) => k.textContent).join(''); } set textContent(t) { this.innerHTML = ''; this.kids = [new Text(String(t))]; }
  get html() { return `<${this.tagName.toLowerCase()}${Object.entries(this.attrs).map(([k, v]) => ` ${k}="${v}"`).join('')}>${this.innerHTML}</${this.tagName.toLowerCase()}>`; }
  get innerHTML() { return this.kids.map((k) => k.html).join(''); }
  set innerHTML(h) {
    const a = this.doc.activeElement; if (a && a !== this && this.contains(a)) this.doc.activeElement = this.doc.body; // as a browser: what had the focus is gone
    for (const k of this.kids) k.parentElement = null;
    this.kids = []; let at = this;
    for (const m of String(h).matchAll(/<!--[\s\S]*?-->|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[\w:@-]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/g)) {
      if (m[5]) at.kids.push(new Text(unesc(m[5])));
      else if (m[1]) { for (let p = at; p && p !== this; p = p.parentElement) if (p.tagName === m[1].toUpperCase()) { at = p.parentElement; break; } }
      else if (m[2]) {
        const e = new El(m[2], this.doc);
        for (const b of m[3].matchAll(/([\w:@-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) e.attrs[b[1]] = unesc(b[2] ?? b[3] ?? b[4] ?? '');
        e.parentElement = at; at.kids.push(e); if (!m[4] && !VOID.test(m[2])) at = e;
      }
    }
  }
  insertAdjacentHTML(where, h) { const d = new El('div', this.doc); d.innerHTML = h; for (const k of d.kids) { k.parentElement = this; this.kids.push(k); } }
  appendChild(e) { e.remove(); e.parentElement = this; this.kids.push(e); return e; }
  insertBefore(e, next) { e.remove(); e.parentElement = this; this.kids.splice(next ? this.kids.indexOf(next) : this.kids.length, 0, e); return e; }
  get children() { return this.kids.filter((k) => k instanceof El); }
  remove() { const p = this.parentElement; if (!p) return; if (this.contains(this.doc.activeElement)) this.doc.activeElement = this.doc.body; p.kids = p.kids.filter((k) => k !== this); this.parentElement = null; }
  * all() { for (const k of this.kids) if (k instanceof El) { yield k; yield* k.all(); } }
  contains(e) { for (let p = e; p; p = p.parentElement) if (p === this) return true; return false; }
  matches(sel) { return sel.split(/,(?![^(]*\))/).some((s) => fits(this, s.trim(), this)); }
  closest(sel) { for (let p = this; p; p = p.parentElement) if (p.matches(sel)) return p; return null; }
  querySelectorAll(sel) { const l = sel.split(/,(?![^(]*\))/).map((s) => s.trim()); return [...this.all()].filter((e) => l.some((s) => fits(e, s, this))); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  get isConnected() { return this.doc.body.contains(this); }
  get scrollIntoView() { return () => {}; }
  getBoundingClientRect() { return { top: 0, bottom: 0, height: 0, left: 0, width: 0 }; }
  focus() { if (this.isConnected) this.doc.activeElement = this; } blur() { this.doc.activeElement = this.doc.body; }
  setPointerCapture() {}
  addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); } removeEventListener(t, f) { this.on[t] = (this.on[t] || []).filter((x) => x !== f); }
  click() { if (!this.disabled) this.doc.fire(this, 'click'); }
}
/** The page: document and the few things of the window the admin site asks for. Set on globalThis; returns { doc, fire(el, type, more) }. */
export function miniPage({ wide = false } = {}) {
  const doc = { on: {}, visibilityState: 'visible', hidden: false, title: '' };
  doc.createElement = (t) => new El(t, doc);
  doc.documentElement = new El('html', doc); doc.body = new El('body', doc); doc.documentElement.appendChild(doc.body); doc.activeElement = doc.body;
  doc.getElementById = (id) => [...doc.body.all()].find((e) => e.id === id) || null;
  doc.querySelector = (s) => doc.documentElement.querySelector(s); doc.querySelectorAll = (s) => doc.documentElement.querySelectorAll(s);
  doc.addEventListener = (t, f) => { (doc.on[t] = doc.on[t] || []).push(f); }; doc.removeEventListener = (t, f) => { doc.on[t] = (doc.on[t] || []).filter((x) => x !== f); };
  /** An event on el, up to the document; the element's own on… goes too. */
  doc.fire = (el, type, more = {}) => {
    const ev = { type, target: el, key: '', repeat: false, pointerId: 1, clientX: 0, stopped: false, prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...more };
    for (let p = el; p && !ev.stopped; p = p.parentElement) { if (typeof p[`on${type}`] === 'function') p[`on${type}`](ev); for (const f of p.on[type] || []) f(ev); }
    if (!ev.stopped) for (const f of [...(doc.on[type] || [])]) f(ev);
    return ev;
  };
  const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const G = { document: doc, matchMedia: () => ({ matches: wide, addEventListener() {} }), location: { search: '', origin: 'https://example.invalid', pathname: '/', href: 'https://example.invalid/' }, sessionStorage: store(), localStorage: store(),
    CSS: { escape: (s) => String(s) }, requestAnimationFrame: () => 0, addEventListener() {}, innerWidth: wide ? 1280 : 390, innerHeight: 800, scrollY: 0, scrollTo() {}, window: globalThis };
  for (const [k, v] of Object.entries(G)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  return doc;
}

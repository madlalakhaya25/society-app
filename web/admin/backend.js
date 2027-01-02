// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Talks to the society's server (the api function). Same file in web/member and web/admin.
//
// Reads use the same small vocabulary as before (doc, getDoc, collection, query, where, orderBy,
// limit, getDocs), but every read goes through the server, which applies the society's privacy
// rules. Nothing in the browser can reach the database directly.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { newPid, phoneKind, isChunkError, limiter, netKind, callLimit, asksOnly } from './issues.js';

const LOCAL = ['127.0.0.1', 'localhost'].includes(location.hostname);
// Local testing uses the local Supabase stack.
const URL_ = LOCAL ? 'http://127.0.0.1:54321' : SUPABASE_URL;
// The local stack's standard publishable key (works only against a test database on this machine).
const KEY = LOCAL ? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH' : SUPABASE_KEY;
// 2.53.0: run next to the database (Ireland). Left to itself the server ran in Paris, and every read crossed over and back.
const API = `${URL_}/functions/v1/api${LOCAL ? '' : '?forceFunctionRegion=eu-west-1'}`;
export const isLocal = LOCAL;
/** The app's version (Semantic Versioning); a test keeps it in step with CHANGELOG.md. */
export const VERSION = '2.127.0';

/* ---------- dates: stored as { $date }, used as Timestamp-like objects ---------- */
class Stamp {
  constructor(ms) { this.ms = ms; }
  toDate() { return new Date(this.ms); }
  toMillis() { return this.ms; }
  get seconds() { return Math.floor(this.ms / 1000); }
}
const revive = (v) => {
  if (Array.isArray(v)) return v.map(revive);
  if (v && typeof v === 'object') {
    if (typeof v.$date === 'string' && Object.keys(v).length === 1) return new Stamp(Date.parse(v.$date));
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, revive(x)]));
  }
  return v;
};

/* ---------- who is signed in ---------- */
const store = (kind) => { try { return kind === 'local' ? localStorage : sessionStorage; } catch { return null; } };
const get = (kind, k) => { try { return JSON.parse(store(kind).getItem(k)); } catch { return null; } };
const put = (kind, k, v) => { try { if (v == null) store(kind).removeItem(k); else store(kind).setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

/** A name + PIN sign-in: kept for the tab (session) or, on the admin's own phone, for 7 days (local). */
const pinSession = () => { const p = get('session', 'adminPin') || get('local', 'adminPin'); return p && p.exp > Date.now() ? p : null; };
const clearPin = () => { put('session', 'adminPin', null); put('local', 'adminPin', null); };

const claimsOf = (t) => { try { return JSON.parse(atob(String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) || {}; } catch { return {}; } };
/**
 * A super admin viewing a member's page (read only): the admin site opens the member page with #viewas=<token>. The token is kept
 * for this tab only and comes before any member session on this phone, which it never touches. When it runs out, the page shows
 * nothing rather than falling back to someone else's session. "Stop viewing" (member.signOut) ends it.
 */
const VIEW = 'viewAsToken';
if (typeof location !== 'undefined' && location.hash.startsWith('#viewas=')) {
  put('session', VIEW, decodeURIComponent(location.hash.slice(8)));
  history.replaceState(null, '', location.pathname + location.search);
}
/**
 * What a page may ask the server while viewing as a member: reads only, nothing that changes anything (the server refuses it too).
 * 2.120.1: the same calls as the server's VIEW_CALLS (lib/app.js; a unit test compares them), each with when it is only a read, so
 * a super admin sees what the member sees: their requests, the choices on hold, help to finish and the helper beads.
 */
const always = () => true;
export const VIEW_CALLS = { read: always, helpInfo: always, joinInfo: always, memberRequests: always,
  memberHold: (d) => !Object.keys(d).length, // it only asks what may be chosen; choosing is memberChoose
  memberBoost: (d) => d.op === 'see' || d.op === 'families' }; // never 'give' or 'unkeep'
const mayView = (fn, data) => !!VIEW_CALLS[fn] && VIEW_CALLS[fn](data || {});
export const VIEW_ONLY = 'Viewing as a member is read only. Nothing can be changed.';

/** Members: a session token from memberSignIn. Kept until the tab closes, or for 30 days if the member says it is their own phone. */
export const member = {
  get token() {
    const v = get('session', VIEW); if (v) return (claimsOf(v).exp || 0) > Date.now() ? v : null;
    const t = get('session', 'memberToken') || get('local', 'memberToken'); if (!t) return null;
    try { const exp = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp; if (exp && exp < Date.now()) { this.signOut(); return null; } } catch { /* keep it: the server decides */ }
    return t;
  },
  /** The BP number a super admin is viewing as (read only), or ''. */
  get viewing() { const v = get('session', VIEW); return v ? String(claimsOf(v).bp || '') : ''; },
  /** trusted = the member's own phone: kept for 30 days. Otherwise only until the tab closes (shared phones). */
  set(token, trusted = false) { put(trusted ? 'local' : 'session', 'memberToken', token); put(trusted ? 'session' : 'local', 'memberToken', null); },
  signOut() { if (get('session', VIEW)) { put('session', VIEW, null); return; } put('session', 'memberToken', null); put('local', 'memberToken', null); },
  /** BP number in the current token, or ''. */
  get bp() { try { return JSON.parse(atob(this.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).bp || ''; } catch { return ''; } },
};

/** Admins: Google sign-in through Supabase Auth. */
const listeners = new Set();
const authHeaders = { apikey: KEY, 'Content-Type': 'application/json' };
async function tokenCall(grant, body) {
  const { r, b } = await fetchAll(`${URL_}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: authHeaders, body: JSON.stringify(body) }, 30e3);
  if (!r.ok || !b.access_token) throw new Error(b.error_description || b.msg || 'Sign-in failed. Please try again.');
  return b;
}
function saveSession(s) {
  const session = s ? { access: s.access_token, refresh: s.refresh_token, exp: Number(s.expires_at) * 1000 || Date.now() + Number(s.expires_in || 3600) * 1000,
    email: (s.user && s.user.email) || s.email || '' } : null;
  put('local', 'adminSession', session);
  listeners.forEach((f) => f(admin.session));
  return session;
}
// Coming back from Google: the sign-in result is in the address bar (#access_token=...).
if (location.hash.includes('access_token=')) {
  const h = new URLSearchParams(location.hash.slice(1));
  const access = h.get('access_token');
  let email = '';
  try { email = JSON.parse(atob(access.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || ''; } catch { /* ignore */ }
  saveSession({ access_token: access, refresh_token: h.get('refresh_token'), expires_at: h.get('expires_at'), expires_in: h.get('expires_in'), email });
  history.replaceState(null, '', location.pathname + location.search);
}

export const admin = {
  /** Google sign-in (kept on this device), or name + PIN sign-in (kept only until the tab closes). */
  get session() {
    const pin = pinSession();
    if (pin) return { access: pin.token, email: pin.email, pin: true };
    return get('local', 'adminSession');
  },
  get pinToken() { const p = pinSession(); return p ? p.token : null; },
  /** Names for the PIN sign-in list. */
  async names(sid) { return (await call('adminNames', { sid })).names || []; },
  /** trusted = "This is my own phone": the session is kept on this phone for 7 days. Otherwise only until the tab closes (6 hours). */
  async signInWithPin(sid, name, pin, trusted = false) {
    const r = await call('adminPinSignIn', { sid, name, pin, ...(trusted ? { trusted: true } : {}) });
    put(trusted ? 'local' : 'session', 'adminPin', { token: r.token, email: r.email, exp: Date.now() + (trusted ? 168 : 6) * 36e5 - 60e3 });
    put(trusted ? 'session' : 'local', 'adminPin', null);
    listeners.forEach((f) => f(admin.session));
  },
  /**
   * 2.29.0: the owner reset this admin's PIN and sent a one-time link (?pin=…): the admin chooses a new PIN with it and is signed in,
   * kept as a PIN sign-in is.
   */
  async setPinWithLink(sid, k, pin, trusted = false) {
    const r = await call('adminPinLinkSet', { sid, k, pin, ...(trusted ? { trusted: true } : {}) });
    put(trusted ? 'local' : 'session', 'adminPin', { token: r.token, email: r.email, exp: Date.now() + (trusted ? 168 : 6) * 36e5 - 60e3 });
    put(trusted ? 'session' : 'local', 'adminPin', null);
    listeners.forEach((f) => f(admin.session));
  },
  signInWithGoogle() {
    location.assign(`${URL_}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(location.origin + location.pathname)}`);
  },
  /** Local testing only (Google is not available offline). */
  async signInWithPassword(email, password) { return saveSession(await tokenCall('password', { email, password })); },
  async signOut() {
    clearPin();
    const s = get('local', 'adminSession');
    saveSession(null);
    if (s) fetch(`${URL_}/auth/v1/logout`, { method: 'POST', headers: { ...authHeaders, Authorization: `Bearer ${s.access}` } }).catch(() => {});
  },
  onChange(fn) { listeners.add(fn); fn(this.session); },
  async accessToken() {
    let s = get('local', 'adminSession');
    if (!s) return null;
    if (s.exp - Date.now() < 60e3) {
      try { s = saveSession(await tokenCall('refresh_token', { refresh_token: s.refresh })); } catch (e) { if (e.late) throw noAnswer(UNREACHED); saveSession(null); return null; } // 2.127.0: a stalled signal is not a sign-in that ended
    }
    return s.access;
  },
};

/* ---------- friendly messages ---------- */
const SORRY = 'Something went wrong on our side. Please try again in a moment. If it keeps happening, tell an admin.';
/** Turn a server answer into plain words for the person using the page. Messages we wrote ourselves pass through. */
export function friendly(code, message, status) {
  const m = String(message || '');
  if (code === 'unauthenticated') return 'Your sign-in has ended. Please sign in again.';
  if (code === 'permission-denied' && /insufficient permissions/i.test(m)) return 'You do not have access to that. If this is a mistake, sign in again or ask an admin.';
  if (code === 'not-found' && /unknown action/i.test(m)) return 'This page is out of date. Please close it and open it again.';
  if (code === 'internal' || status >= 500 || /TypeError|undefined|Cannot read|SQL|Exception|ECONN|fetch failed|\bat \w+[.(]/i.test(m)) return SORRY;
  return m || SORRY;
}

/**
 * Tell the server something went wrong on this page, for the admins' Errors and slow calls page (2.64.0; before, Problems). Sent:
 * what kind of problem (type: server, script, chunk, promise, offline, timeout, network), the action name, the reply status and
 * code, the request id of the server's reply (rid), for a read the record asked for, the screen, this page load's id, the version,
 * the kind of phone in a few words and whether it was online. For the page's own errors: the error's type, a short message and where
 * in our code it happened. Never anything the person typed. The same problem at most once a minute; a few a minute at most
 * (issues.js limiter). When the phone is offline the report waits on the phone until it is back online.
 */
const PID = newPid();
let lastScreen = '';
const screenNow = () => (globalThis.__screen && globalThis.__screen()) || lastScreen || '';
let lastSid = '';
const sidNow = (data) => (data && data.sid) || (globalThis.__sid && globalThis.__sid()) || lastSid || '';
const LIMIT = limiter();
const WAITING = [];
function reportIssue(r) {
  if (r.action === 'clientIssue') return;
  const screen = screenNow();
  if (!LIMIT.ok(`${r.type}|${r.action}|${r.code || ''}|${String(r.detail || '').slice(0, 60)}|${screen}`)) return;
  const online = typeof navigator === 'undefined' ? null : navigator.onLine !== false;
  const body = { action: r.action, type: r.type, status: r.status || 0, code: r.code || '', what: r.what || '', detail: r.detail || '', rid: r.rid || '', ms: r.ms || 0,
    screen, pid: PID, version: VERSION, phone: typeof navigator === 'undefined' ? '' : phoneKind(navigator.userAgent), online,
    ...(['offline', 'timeout', 'network'].includes(r.type) ? { level: 'network' } : {}) };
  WAITING.push({ sid: sidNow(r.data), ...body });
  if (online) sendWaiting(); else if (WAITING.length > 5) WAITING.shift(); // offline: the last 5 wait for the phone to be online
}
function sendWaiting() {
  for (const data of WAITING.splice(0, 5)) {
    if (!data.sid) continue;
    (async () => {
      try { await fetch(API, { method: 'POST', headers: await callHeaders(), keepalive: true, body: JSON.stringify({ fn: 'clientIssue', data }) }); }
      catch { /* never get in the way of the real message */ }
    })();
  }
}
const whatOf = (fn, data) => (fn === 'read' ? String((data && (data.path || data.parent)) || '').replace(/^societies\/[^/]+\//, '') : '');
/** What an error looked like, without anything personal: its type, a short message and the first place in our code it came from. */
export function describe(r) {
  const msg = String((r && r.message) || r || '').slice(0, 100);
  const at = String((r && r.stack) || '').match(/at (?:async )?([\w.$]+)?[^\n]*?(\w+\.js):(\d+):(\d+)/);
  return `${(r && r.name) || 'Error'}: ${msg}${at ? ` [${at[1] || 'anonymous'} ${at[2]}:${at[3]}:${at[4]}]` : ''}`;
}
async function callHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (member.token) headers['x-member-token'] = member.token;
  else if (admin.pinToken) headers['x-admin-token'] = admin.pinToken;
  else { const t = await admin.accessToken(); if (t) headers.Authorization = `Bearer ${t}`; }
  return headers;
}

/* ---------- calling the server ---------- */
/**
 * 2.127.0: one request and the whole of its answer, in at most ms. A stalled one ends with an error (late: true) instead of never, also on a phone
 * too old to stop it. began: an answer had started to come. b: the answer, {} when it is not one of ours (a gateway's page).
 */
async function fetchAll(url, opts, ms) {
  const stop = typeof AbortController === 'undefined' ? null : new AbortController();
  let timer, began = false;
  const late = new Promise((_, no) => { timer = setTimeout(() => { no(Object.assign(new Error('timeout'), { late: true })); if (stop) stop.abort(); }, ms); });
  const all = async () => {
    const r = await fetch(url, stop ? { ...opts, signal: stop.signal } : opts); began = true;
    return { r, b: await r.json().catch((e) => { if (e instanceof SyntaxError) return {}; throw e; }) };
  };
  try { return await Promise.race([all(), late]); } catch (e) { throw Object.assign(new Error('no answer'), { late: !!e.late, began }); } finally { clearTimeout(timer); }
}
const UNREACHED = 'We could not reach the system. Please check your internet connection and try again.';
/** A call that may have been saved and has no number of its own (rid), so the server cannot tell that it was sent twice: never "try again". */
const UNSURE = 'No answer came back, so we do not know if it was saved. Please look first before you do it again.';
const noAnswer = (words) => Object.assign(new Error(words), { network: true });
/** 2.127.0: which of this site's calls only read. The admin site has its own list (popup.js savesNothing, set in its shell.js). */
let readsOnly = (fn, data) => mayView(fn, data);
export const useReads = (f) => { readsOnly = f; };
/**
 * 2.122.1: the admin site's calls take turns (web/admin/callgate.js, set in its shell.js): a few reads at a time, and a call that may save
 * always at once. The member site sets none: its calls go at once, as before.
 */
let gate = null;
export const useGate = (g) => { gate = g; };
/** Run a server action. Throws an Error with a message meant for the person using the page. */
export async function call(fn, data = {}) {
  if (member.viewing && !mayView(fn, data)) { const e = new Error(VIEW_ONLY); e.code = 'permission-denied'; throw e; }
  if (data && data.sid) lastSid = data.sid;
  const screen = screenNow(), go = () => send(fn, data, screen);
  // revive makes a new copy each time, so two parts of a page that share one answer can never change each other's.
  return revive(await (gate ? gate(fn, data, go, member.token || admin.pinToken || (get('local', 'adminSession') || {}).access || '') : go()));
}
/** The call itself: sent now, its answer as it came. screen: the one it was asked on. */
async function send(fn, data, screen) {
  const headers = await callHeaders();
  const t0 = Date.now(), saves = !(asksOnly(fn) || readsOnly(fn, data || {}));
  // ctx (2.64.0): the screen, this page load's id and the version, so a server error says where it came from (body, not headers:
  // an older server ignores it).
  const body = JSON.stringify({ fn, data, ctx: { s: screen, p: PID, v: VERSION } });
  let r, b;
  try { ({ r, b } = await fetchAll(API, { method: 'POST', headers, body }, callLimit(fn, data, { saves, size: body.length }))); }
  catch (x) {
    const ms = Date.now() - t0, type = x.late ? 'timeout' : netKind(typeof navigator === 'undefined' ? null : navigator.onLine, ms);
    reportIssue({ action: fn, data, type, ms, what: whatOf(fn, data) }); // 2.64.0: offline at send, a timeout or a dropped connection
    const e = noAnswer(saves && !(data && data.rid) && (type === 'timeout' || x.began) ? UNSURE : UNREACHED); e.read = fn === 'read'; if (type === 'timeout') e.timeout = true; throw e;
  }
  if (!b.error && r.status >= 500) { reportIssue({ action: fn, data, type: 'server', status: r.status, what: whatOf(fn, data), ms: Date.now() - t0 }); const e = new Error(SORRY); e.read = fn === 'read'; e.network = true; e.status = r.status; throw e; }
  if (b.error) {
    if (b.error.code === 'unauthenticated' && member.token && !member.viewing) member.signOut();
    if (b.error.code === 'unauthenticated' && admin.pinToken) clearPin();
    const msg = friendly(b.error.code, b.error.message, r.status);
    if (msg === SORRY) reportIssue({ action: fn, data, type: 'server', status: r.status, code: b.error.code, rid: b.error.rid, what: whatOf(fn, data), ms: Date.now() - t0 });
    const e = new Error(msg); e.code = b.error.code; e.read = fn === 'read'; if (b.error.rid) e.rid = b.error.rid; throw e;
  }
  return b.result;
}

/* ---------- which screens are opened (anonymous counts) ---------- */
// One small note per screen opened ("m" member pages, "a" admin pages): which screen, nothing else (no BP number, no email, no device id).
// Notes are sent together at most every 30 seconds, and when the page is closed or hidden.
const VIEWS = { m: [], a: [] };
let viewTimer = null, viewSid = '';
function flushViews() {
  clearTimeout(viewTimer); viewTimer = null;
  for (const side of ['m', 'a']) {
    const screens = VIEWS[side].splice(0, 60);
    if (!screens.length || !viewSid) continue;
    try { fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true, body: JSON.stringify({ fn: 'trackView', data: { sid: viewSid, side, screens } }) }).catch(() => {}); } catch { /* counting never gets in the way */ }
  }
}
export function trackView(sid, side, screen) {
  if (screen) lastScreen = String(screen); // 2.64.0: the screen a problem report names, on the member site too
  if (sid) lastSid = sid;
  if (!sid || !screen || !VIEWS[side] || member.viewing) return; // an admin viewing as a member is not a member visit
  viewSid = sid; if (VIEWS[side].length < 200) VIEWS[side].push(String(screen));
  if (!viewTimer) viewTimer = setTimeout(flushViews, 30000);
}
try {
  addEventListener('pagehide', flushViews);
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushViews(); });
} catch { /* not in a page */ }

/* ---------- reads, in the familiar shape ---------- */
export const db = {};
export const doc = (_db, path) => ({ path });
export const collection = (_db, path) => ({ parent: path, where: [], orderBy: null, limit: null });
export const where = (f, op, v) => ({ where: [f, op, v] });
export const orderBy = (f, dir = 'asc') => ({ orderBy: [f, dir] });
export const limit = (n) => ({ limit: n });
export const query = (c, ...parts) => parts.reduce((q, p) => ({ ...q, where: p.where ? q.where.concat([p.where]) : q.where,
  orderBy: p.orderBy || q.orderBy, limit: p.limit || q.limit }), c);

/** Reading is safe to repeat, so one quick second try hides a network blip or a slow start on the server. */
async function readCall(data) {
  try { return await call('read', data); }
  catch (e) { if (!e.network || e.timeout) throw e; await new Promise((ok) => setTimeout(ok, 700)); return call('read', data); } // 2.127.0: after a full wait the page says so, with Try again
}
export async function getDoc(ref) {
  const r = await readCall({ path: ref.path });
  return { exists: () => r.exists, data: () => r.data || undefined };
}
export async function getDocs(q) {
  const r = await readCall({ parent: q.parent, where: q.where, orderBy: q.orderBy, limit: q.limit });
  const docs = r.docs.map((d) => ({ id: d.id, data: () => d.data }));
  return { docs, size: docs.length, empty: !docs.length, forEach: (f) => docs.forEach(f) };
}

/* ---------- a gentle notice when the phone is offline, and a safety net for anything unexpected ---------- */
(function installSafetyNet() {
  if (typeof window === 'undefined' || window.__safetyNet) return;
  window.__safetyNet = true;
  const el = (cls, text) => { const d = document.createElement('div'); d.setAttribute('role', 'status'); d.className = cls; d.textContent = text; return d; };
  const bar = el('offbar', 'You are offline. Please check your internet connection.');
  const note = el('errnote', '');
  const sync = () => { bar.style.display = navigator.onLine ? 'none' : 'block'; };
  const mount = () => { document.body.append(bar, note); sync(); };
  document.body ? mount() : document.addEventListener('DOMContentLoaded', mount);
  window.addEventListener('online', () => { sync(); sendWaiting(); }); window.addEventListener('offline', sync); // 2.64.0: reports kept offline go now
  let t;
  window.addEventListener('unhandledrejection', (ev) => {
    ev.preventDefault();
    const r = ev.reason;
    // our own messages were already reported where they happened; 2.64.0: a page file that did not load is a "chunk" problem
    if (!(r && (r.code || r.network))) reportIssue({ action: 'page', type: isChunkError(r) ? 'chunk' : 'promise', detail: describe(r) });
    note.textContent = r && (r.code || r.network) ? r.message : SORRY; // our own messages are already plain; anything else gets the general one
    note.style.display = 'block'; clearTimeout(t); t = setTimeout(() => { note.style.display = 'none'; }, 6000);
  });
  // 2.64.0: script errors (window.onerror) and page files that did not load (a script, style or picture of ours: the capture phase
  // sees those). Only reported: the page goes on as before.
  window.addEventListener('error', (ev) => {
    const el = ev.target;
    if (el && el !== window && el.tagName) {
      const src = String(el.src || el.href || '').split('?')[0];
      if (src && src.startsWith(location.origin)) reportIssue({ action: 'page', type: 'chunk', detail: `${el.tagName.toLowerCase()} ${src.split('/').pop()} did not load` });
      return;
    }
    const where = ev.filename ? ` [${String(ev.filename).split('/').pop().split('?')[0]}:${ev.lineno}:${ev.colno}]` : '';
    reportIssue({ action: 'page', type: isChunkError(ev.error || ev.message) ? 'chunk' : 'script', detail: ev.error ? describe(ev.error) : `${String(ev.message || 'Script error').slice(0, 100)}${where}` });
  }, true);
  // 2.64.0: the page's files did not load last time (index.html notes it on the phone, because then this file never ran): tell us now.
  try {
    const f = JSON.parse(localStorage.getItem('loadFail') || 'null');
    if (f) { localStorage.removeItem('loadFail'); setTimeout(() => reportIssue({ action: 'load', type: 'chunk', detail: `The page did not load at ${new Date(f.at).toISOString().slice(0, 16)}${f.on === false ? ', phone offline' : ''}` }), 4000); }
  } catch { /* private window */ }
})();

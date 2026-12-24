// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.64.0: the problems list (societies/{sid}/errors), with a level on every record, so a real fault is never lost among the normal
// "no" answers members are shown. Levels:
//   fault    the server or the page broke: a 5xx reply, an unexpected error, a database error or timeout, a nightly step that failed.
//   refusal  a normal "no" shown to the person (a 4xx reply: wrong code, slip already sent, a rule).
//   slow     a call that worked but took more than SLOW_MS, so timeouts are seen coming.
//   network  the phone was offline or the network gave up (the page tells us once it is back online).
// Each record says when, which call (op), how long it took, a short request id (the page gets the same id in the error reply, so a
// page's report and the server's record are one row), the page load it came from, the kind of caller and the screen, and the
// version. Never kept: names (taken out of messages), cellphone, ID or account numbers, emails, codes, PINs, keys, tokens, slips or
// anything the person typed. A member is named by BP number and an admin by first name, as the activity log does.
import { ApiError, HttpsError, onCall, env } from './core.js';
import { asAdmin } from './adminauth.js';
import { VERSION } from './version.js';
import { WORDS } from './logwords.js';

const DAY = 864e5;
export const SLOW_MS = 3000;
/** How long each level is kept (trimIssues, every night). */
export const KEEP_DAYS = { refusal: 30, slow: 30, network: 30, fault: 180 };
/** At most this many records of each level an hour for a society, so a flood cannot fill the database. */
export const PER_HOUR = { fault: 150, refusal: 150, slow: 60, network: 60 };
export const LEVELS = ['fault', 'refusal', 'slow', 'network'];

/** A normal "no" (an ApiError we threw on purpose) is a refusal; anything else, or an error we called internal, is a fault. */
export const levelOf = (e) => (e instanceof ApiError && e.code !== 'internal' ? 'refusal' : 'fault');

/** The Postgres error code of a database error (store.js keeps it), e.g. '57014' for a statement timeout; '' when there is none. */
export function pgCode(e) {
  if (e && /^[0-9A-Z]{5}$/.test(String(e.pg || ''))) return e.pg;
  return (String((e && e.message) || '').match(/"code"\s*:\s*"([0-9A-Z]{5})"/) || [])[1] || '';
}

/** What kind of fault, in a word the admin page turns into plain English. */
export function causeOf(e, pg = pgCode(e)) {
  const m = String((e && e.message) || e || '');
  if (pg === '57014' || /statement timeout|canceling statement|timed out/i.test(m)) return 'timeout';
  if (/system is busy/i.test(m)) return 'busy';
  if (/^Too many rows/.test(m)) return 'too-many';
  if (pg || /^Database error/.test(m)) return 'database';
  return 'code';
}

/** The kind of caller: member, admin, robot or none (not signed in). */
export const callerKind = (token) => (!token ? 'none' : token.robot ? 'robot' : token.role === 'member' ? 'member' : 'admin');

/** A short id for one request (8 letters and digits). The reply carries it, so a page's report joins the server's record. */
export function newRid() {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => a[x % a.length]).join('');
}

/** What the page says about itself with every call (body.ctx): the screen, the page load's own id and the page's version. */
export function cleanCtx(ctx) {
  const c = ctx && typeof ctx === 'object' ? ctx : {};
  const ok = (v, re) => (re.test(String(v == null ? '' : v)) ? String(v) : '');
  return { screen: ok(c.s, /^[a-z0-9-]{1,30}$/i), pid: ok(c.p, /^[a-z0-9]{4,12}$/), pv: ok(c.v, /^\d{1,3}\.\d{1,3}\.\d{1,3}$/) };
}

/**
 * Take personal details out of a message: emails, cellphone, ID and account numbers (6 digits or more; BP-0001, P-0001 and amounts
 * stay), and any capitalised word our own code never uses, which may be a person's name. Words of 1 or 2 letters and words in capitals
 * (BP, ID, POPIA) stay. n: the most characters kept.
 */
export function scrub(text, n = 300, names = true) {
  const t = String(text == null ? '' : text)
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email]')
    .replace(/(\+?27|0)\d{2}[ -]?\d{3}[ -]?\d{4}\b/g, '…')
    .replace(/\d{6,}/g, '…');
  // names: false for the page's own script errors ("TypeError: Cannot read …"), which are our code's words, not a message to a person.
  return (names ? t.replace(/\b[A-Z][a-z]{2,}(?:[-'][A-Za-z]+)*\b/g, (w) => (WORDS.has(w) ? w : '…')) : t).slice(0, n);
}

/** The BP number a call was about, only when it looks like one (a sign-in box may hold a cellphone number typed in the wrong box). */
const bpOf = (data) => { const b = String((data && data.bp) || '').trim().slice(0, 12); return /^(BP-?)?\d{1,5}$/i.test(b) ? b : b ? '(not a BP number)' : ''; };

/** Who called, in the words the page shows: a member by BP number, an admin by first name, never an email. */
export function whoText(token, adminName = '') {
  if (!token) return 'not signed in';
  if (token.robot) return 'Claude (robot)';
  if (token.role === 'member') return `member ${token.bp}${token.viewAs ? ' (viewed by a super admin)' : ''}`;
  const first = String(adminName || '').trim().split(/\s+/)[0];
  return `admin${first && !first.includes('@') ? ' ' + first : ''}${token.via === 'pin' ? ' (PIN)' : ''}`;
}

/**
 * One record of the problems list (pure). level: fault | refusal | slow | network. kind: the older field the Insights page and
 * More numbers still read (refused, error, browser, slow). e: the error (none for a slow call). extra: { rid, ms, ctx, message, op }.
 */
export function issueRecord({ fn, level, kind, e, token, data, who, rid = '', ms = null, ctx = {}, message, now = Date.now() }) {
  const pg = e ? pgCode(e) : '';
  const what = fn === 'read' ? String((data && (data.path || data.parent)) || '').replace(/^societies\/[^/]+\//, '').slice(0, 80) : bpOf(data);
  const text = message != null ? message : e ? String((e && e.message) || e) : '';
  return {
    at: new Date(now), fn, op: fn, kind, level,
    code: e ? (e.code || 'internal') : level,
    ...(pg ? { pg } : {}),
    ...(level === 'fault' && e && !String(fn).startsWith('browser:') ? { cause: causeOf(e, pg) } : {}),
    ...(Number.isFinite(ms) ? { ms: Math.round(ms) } : {}),
    ...(rid ? { rid } : {}), ...(ctx.pid ? { pid: ctx.pid } : {}),
    caller: callerKind(token), who: who || whoText(token), what,
    ...(ctx.screen ? { screen: ctx.screen } : {}),
    version: VERSION, ...(ctx.pv && ctx.pv !== VERSION ? { pageVersion: ctx.pv } : {}),
    message: scrub(text, 300, !String(fn).startsWith('browser:')),
  };
}

const SID_RE = /^[a-z0-9-]{3,40}$/;
/** The admin's first name for whoText (one read, only when something went wrong). */
/**
 * Whose problems list a record goes to: data.sid, the caller's society, or (2.64.0) for a read the society in its path, since an
 * admin's read has no sid of its own (before 2.64.0 an admin's failed read, such as a To do timeout, was never kept).
 */
export function sidOf(data, token) {
  const d = data || {};
  if (d.sid) return String(d.sid);
  if (token && token.sid) return String(token.sid);
  const m = String(d.path || d.parent || '').match(/^societies\/([a-z0-9-]{3,40})(\/|$)/);
  return m ? m[1] : '';
}

async function adminName(sid, token) {
  if (!token || token.robot || token.role === 'member' || !token.email) return '';
  try { return ((await env.db.doc(`societies/${sid}/admins/${String(token.email).toLowerCase()}`).get()).data() || {}).name || ''; } catch { return ''; }
}

/**
 * Save one record, at most PER_HOUR of each level an hour for the society (the count is kept in private/errlog). Never throws:
 * keeping a record must never hide the real answer. opts: { level, kind, rid, ms, ctx, message, who }.
 */
export async function recordIssue(token, fn, data, e, opts = {}) {
  try {
    const sid = sidOf(data, token);
    if (!SID_RE.test(sid)) return;
    const level = opts.level || levelOf(e);
    const hourKey = Math.floor(Date.now() / 36e5);
    const ref = env.db.doc(`societies/${sid}/private/errlog`);
    const cur = (await ref.get()).data() || {};
    const counts = cur.hourKey === hourKey ? { ...(cur.counts || {}) } : {};
    if ((counts[level] || 0) >= (PER_HOUR[level] || 60)) return;
    counts[level] = (counts[level] || 0) + 1;
    await ref.set({ hourKey, counts, count: Object.values(counts).reduce((t, n) => t + n, 0) });
    const kind = opts.kind || (level === 'refusal' ? 'refused' : level === 'slow' ? 'slow' : 'error');
    const who = opts.who || whoText(token, await adminName(sid, token));
    await env.db.collection(`societies/${sid}/errors`).add(issueRecord({ fn, level, kind, e, token, data, who, rid: opts.rid, ms: opts.ms, ctx: opts.ctx || {}, message: opts.message }));
  } catch { /* never let error logging hide the original error */ }
}

/** A nightly step (or another job with no caller) that failed: a fault named night:<step>, with the database code when there is one. */
export const recordFault = (sid, op, e, ms) => recordIssue(null, op, { sid }, e, { level: 'fault', ms });

/** The level of a record, also for records written before 2.64.0 (kind: refused, error or browser). */
export function levelOfRow(r) {
  if (r && LEVELS.includes(r.level)) return r.level;
  return r && r.kind === 'refused' ? 'refusal' : 'fault';
}

const msOf = (v) => (v == null ? 0 : typeof v === 'number' ? v : typeof v.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : Date.parse(v.$date || v) || 0);
/** Which records are past their time (pure): refusals, slow calls and network ones after 30 days, faults after 180. */
export const isStale = (r, now = Date.now()) => now - msOf(r && r.at) > KEEP_DAYS[levelOfRow(r)] * DAY;

/**
 * Every night (daily.js): delete what is past its time, at most `most` records a night. Returns { refusals, faults } removed
 * (refusals counts the slow and network ones too), for the nightly money check's log line.
 */
export async function trimIssues(sid, now = Date.now(), most = 1000) {
  const out = { refusals: 0, faults: 0 };
  const snap = await env.db.collection(`societies/${sid}/errors`).where('at', '<', new Date(now - KEEP_DAYS.refusal * DAY)).orderBy('at').limit(most).get();
  const gone = snap.docs.map((d) => ({ ref: d.ref, row: d.data() })).filter((x) => isStale(x.row, now));
  for (let i = 0; i < gone.length; i += 200) {
    const part = gone.slice(i, i + 200);
    if (env.db.batch) { const b = env.db.batch(); part.forEach((x) => b.delete(x.ref)); await b.commit(); } else for (const x of part) await env.db.doc(x.ref.path).delete();
    for (const x of part) out[levelOfRow(x.row) === 'fault' ? 'faults' : 'refusals'] += 1;
  }
  return out;
}

/* ---------------- the admins' page: Errors and slow calls ---------------- */

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const uniq = (a) => [...new Set(a.filter(Boolean))];
/** The call a record is about: a page's report of a server reply is filed under the server's call (browser:read under read). */
export const opOf = (r) => String((r && (r.op || r.fn)) || '?').replace(/^browser:/, '') || '?';

/**
 * The page's figures (pure), from the records of the last 7 days: counts for 24 hours and 7 days of each level; faults grouped by
 * call (the busiest first) and inside each call by request (a server record and the page's report of the same reply are one); page
 * loads that saw more than one fault; slow calls by call (the slowest first); network trouble by kind; and refusals by call and message
 * (the page hides them until asked).
 */
export function groupIssues(rows, now = Date.now()) {
  const d1 = now - DAY, d7 = now - 7 * DAY;
  const list = (rows || []).map((r) => ({ ...r, ms_at: msOf(r.at), lvl: levelOfRow(r) })).filter((r) => r.ms_at >= d7).sort((a, b) => b.ms_at - a.ms_at);
  const counts = Object.fromEntries(LEVELS.map((l) => [l, { d1: 0, d7: 0 }]));
  for (const r of list) { counts[r.lvl].d7 += 1; if (r.ms_at >= d1) counts[r.lvl].d1 += 1; }
  const byOp = (lvl) => { const m = new Map(); for (const r of list.filter((x) => x.lvl === lvl)) { const k = opOf(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };

  const faults = [...byOp('fault')].map(([op, rs]) => {
    const reqs = new Map();
    for (const r of rs) { const k = r.rid || `${r.pid || ''}|${r.ms_at}`; if (!reqs.has(k)) reqs.set(k, []); reqs.get(k).push(r); }
    const requests = [...reqs.values()].map((g) => ({
      rid: g[0].rid || '', at: g[0].ms_at, n: g.length, pid: uniq(g.map((x) => x.pid))[0] || '',
      screen: uniq(g.map((x) => x.screen))[0] || '', caller: uniq(g.map((x) => x.caller))[0] || '', ms: Math.max(0, ...g.map((x) => Number(x.ms) || 0)) || null,
      from: uniq(g.map((x) => (String(x.fn).startsWith('browser:') ? 'page' : 'server'))), pg: uniq(g.map((x) => x.pg))[0] || '',
      cause: uniq(g.map((x) => x.cause))[0] || '', version: uniq(g.map((x) => x.pageVersion || x.version))[0] || '', messages: uniq(g.map((x) => x.message)).slice(0, 3),
    }));
    return { op, n1: requests.filter((q) => q.at >= d1).length, n7: requests.length, last: rs[0].ms_at, loads: uniq(rs.map((x) => x.pid)).length,
      causes: uniq(rs.map((x) => x.cause)), pg: uniq(rs.map((x) => x.pg)), screens: uniq(rs.map((x) => x.screen)).slice(0, 5),
      versions: uniq(rs.map((x) => x.pageVersion || x.version)).slice(0, 4), message: rs[0].message || '', requests: requests.slice(0, 8) };
  }).sort((a, b) => b.n1 - a.n1 || b.n7 - a.n7 || b.last - a.last);

  const pl = new Map();
  for (const r of list.filter((x) => x.lvl === 'fault' && x.pid)) { if (!pl.has(r.pid)) pl.set(r.pid, []); pl.get(r.pid).push(r); }
  const loads = [...pl].map(([pid, rs]) => ({ pid, at: rs[rs.length - 1].ms_at, n: rs.length, screen: uniq(rs.map((x) => x.screen))[0] || '', ops: uniq(rs.map(opOf)) }))
    .filter((x) => x.n > 1).sort((a, b) => b.at - a.at).slice(0, 10);

  const slow = [...byOp('slow')].map(([op, rs]) => {
    const ms = rs.map((x) => Number(x.ms) || 0);
    return { op, n1: rs.filter((x) => x.ms_at >= d1).length, n7: rs.length, worst: Math.max(...ms), median: median(ms), last: rs[0].ms_at, screens: uniq(rs.map((x) => x.screen)).slice(0, 5) };
  }).sort((a, b) => b.worst - a.worst);

  const network = [...byOp('network')].map(([op, rs]) => ({ op, n1: rs.filter((x) => x.ms_at >= d1).length, n7: rs.length, last: rs[0].ms_at, kinds: uniq(rs.map((x) => x.code)), screens: uniq(rs.map((x) => x.screen)).slice(0, 5) }))
    .sort((a, b) => b.n7 - a.n7);

  const rf = new Map();
  for (const r of list.filter((x) => x.lvl === 'refusal')) { const k = `${opOf(r)}|${r.message || ''}`; if (!rf.has(k)) rf.set(k, { op: opOf(r), message: r.message || '', code: r.code || '', n1: 0, n7: 0, last: r.ms_at }); const g = rf.get(k); g.n7 += 1; if (r.ms_at >= d1) g.n1 += 1; }
  const refusals = [...rf.values()].sort((a, b) => b.n7 - a.n7 || b.last - a.last).slice(0, 40);

  return { counts, faults: faults.slice(0, 40), loads, slow: slow.slice(0, 30), network: network.slice(0, 20), refusals, slowMs: SLOW_MS, keep: KEEP_DAYS };
}

/**
 * Super admins (and the owner): the problems of the last 7 days, worked out on the server (groupIssues), so the phone downloads a
 * small summary and never the raw records.
 */
export const adminProblems = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!admin.super && !(society.owners || []).includes(admin.email)) throw new HttpsError('permission-denied', 'Only a super admin can see this.');
  const now = Date.now();
  const snap = await env.db.collection(`societies/${sid}/errors`).where('at', '>=', new Date(now - 7 * DAY)).orderBy('at', 'desc').limit(3000).get();
  return { version: VERSION, at: now, ...groupIssues(snap.docs.map((d) => d.data()), now), full: snap.docs.length >= 3000 };
});

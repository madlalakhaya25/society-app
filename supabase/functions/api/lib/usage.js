// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// How much the app is used, and whether it is working for people. Counts only: no page views, no cellphone numbers,
// no names. For sign-ins we keep the BP number, so that "different members today" can be counted.
import * as rules from './rules.js';
import { onCall, db, HttpsError } from './core.js';
import { asAdmin } from './adminauth.js';
import { VERSION } from './version.js';
import { digestHex } from './codes.js';
import * as ledger from './ledger.js';
import { levelOfRow } from './errlog.js';

const DAY = 864e5;
const dayKey = (ms) => new Date(ms + 2 * 3600e3).toISOString().slice(0, 10); // South African date

/** Count one thing that happened (best effort: counting must never get in the way of the real action). */
export async function track(sid, event, bp) {
  try {
    const now = Date.now();
    const ref = db().doc(`societies/${sid}/usage/${dayKey(now)}`);
    const cur = (await ref.get()).data() || {};
    const next = { ...cur, [event]: (cur[event] || 0) + 1 };
    if (event === 'signIn' && bp) next.bps = [...new Set([...(cur.bps || []), bp])];
    await ref.set(next);
    if (event === 'signIn' && bp) {
      const seen = db().doc(`societies/${sid}/seen/${bp}`);
      await seen.set({ at: new Date(now), first: ((await seen.get()).data() || {}).first || new Date(now) });
    }
  } catch { /* ignore */ }
}

/** Screens that may be counted (anything else is ignored). Member pages are "m", admin pages are "a". */
// 2.9.0: the admin screens send, week, errors, ideas and bank were taken away (their names open another screen, which is
// what gets counted); More is a screen of its own, and the member Help screen (with the how-to videos) is counted.
// 2.10.0: admin Home, the Registration fees, No family list and paused lists, Listed twice, Bank deposits and the Monthly
// report are not screens any more (To do, Find, the bank statement check and the ledger are counted instead); the ledger is counted.
export const VIEW_SCREENS = {
  m: ['home', 'signin', 'link', 'newcode', 'popia', 'privacy', 'family', 'pay', 'report', 'status', 'find', 'join', 'help'],
  a: ['todo', 'find', 'member', 'calls', 'log', 'add', 'admins', 'usage', 'pin', 'popiastats', 'notice', 'tools', 'helpcell', 'quick',
    'reconcile', 'ledger', 'more', 'problems'], // 2.64.0: Errors and slow calls
};
const SID_RE = /^[a-z0-9-]{3,40}$/;

/**
 * Count screens opened, anonymously: which screen and on which side (member or admin), nothing else. No BP number, no email, no device id.
 * Each caller (by a one-hour fingerprint of its address, kept only as a hash that cannot be reversed or linked to a person) may send 120 batches an hour.
 */
export async function recordViews({ sid, side, screens }, ip) {
  try {
    sid = String(sid || ''); side = side === 'a' ? 'a' : side === 'm' ? 'm' : '';
    if (!SID_RE.test(sid) || !side) return;
    const list = (Array.isArray(screens) ? screens : []).slice(0, 60).map(String).filter((n) => VIEW_SCREENS[side].includes(n));
    if (!list.length) return;
    const now = Date.now(), hour = Math.floor(now / 36e5);
    const key = await digestHex('SHA-256', `views|${ip || 'unknown'}|${hour}`);
    const lim = db().doc(`societies/${sid}/private/limits/views/${key.slice(0, 24)}`);
    const used = ((await lim.get()).data() || {}).n || 0;
    if (used >= 120) return;
    await lim.set({ n: used + 1, hour });
    if (!(await db().doc(`societies/${sid}`).get()).exists) return;
    const ref = db().doc(`societies/${sid}/usage/${dayKey(now)}`);
    const cur = (await ref.get()).data() || {};
    const views = { ...(cur.views || {}) };
    views[side] = { ...(views[side] || {}) };
    for (const n of list) views[side][n] = (views[side][n] || 0) + 1;
    await ref.set({ ...cur, views });
  } catch { /* counting must never get in the way */ }
}

const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** 2.68.0: the fields of a payment the two usage pages count with (when it came, who sent it, its status and when it was decided). */
const USAGE_FIELDS = ['no', 'receivedAt', 'recordedBy', 'status', 'decidedAt'];

/** Numbers for the admins' "How the app is doing" page. No money amounts and no names. */
export const adminUsage = onCall(async (req) => {
  const { sid } = req.data || {};
  const { society } = await asAdmin(req, sid);
  const now = Date.now(), d24 = now - DAY, d7 = now - 7 * DAY;
  const col = async (c) => (await db().collection(`societies/${sid}/${c}`).limit(ledger.LEDGER_MAX).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const pays = async () => (await ledger.readAll(ledger.only(db().collection(`societies/${sid}/payments`), USAGE_FIELDS), 'no', 'payments')).map((d) => ({ id: d.id, ...d.data() })); // 2.30.0: page by page; 2.68.0: these fields only
  const [members, seen, usage, payments, errors] = await Promise.all([col('members'), col('seen'), col('usage'), pays(), col('errors')]);

  const active = members.filter((m) => m.status === 'active');
  const paused = active.filter((m) => rules.isPaused(society, m, now));
  const activeSet = new Set(active.map((m) => m.bp));
  const seenAt = (s) => rules.toMs(s.at);
  const seenActive = seen.filter((s) => activeSet.has(s.id));
  const day = (d) => usage.find((u) => u.id === d) || {};
  const sum = (from, f) => usage.filter((u) => u.id >= dayKey(from)).reduce((n, u) => n + (u[f] || 0), 0);
  const days = [...Array(7)].map((_, i) => { const k = dayKey(now - (6 - i) * DAY), u = day(k); return { day: k, signIns: u.signIn || 0, members: (u.bps || []).length, slips: u.slip || 0, cash: u.cash || 0 }; });

  const recent = payments.filter((p) => p.status !== 'withdrawn' && rules.toMs(p.receivedAt) >= d7); // 2.82.0: a withdrawn recording is gone
  const slips = recent.filter((p) => p.recordedBy == null || p.recordedBy === '').length;
  const byAdmin = recent.length - slips;
  const hours = recent.filter((p) => p.status === 'confirmed' && p.decidedAt && p.receivedAt)
    .map((p) => (rules.toMs(p.decidedAt) - rules.toMs(p.receivedAt)) / 36e5).filter((h) => h >= 0);
  const med = median(hours);

  return {
    version: VERSION,
    at: now,
    members: {
      active: active.length, paused: paused.length, paid: active.filter((m) => rules.regPaid(m)).length,
      withFamily: active.filter((m) => (m.family || []).length).length,
      seenEver: seenActive.length, seen24h: seenActive.filter((s) => seenAt(s) >= d24).length, seen7d: seenActive.filter((s) => seenAt(s) >= d7).length,
    },
    signIns: { ok24h: sum(now - DAY, 'signIn'), fail24h: sum(now - DAY, 'signInFail'), ok7d: sum(d7, 'signIn'), fail7d: sum(d7, 'signInFail') },
    payments: { week: recent.length, slips, byAdmin, waiting: payments.filter((p) => p.status === 'to-check').length, medianHoursToConfirm: med == null ? null : Math.round(med * 10) / 10 },
    family: { saves7d: sum(d7, 'family') },
    // 2.64.0: by level (errlog.js): faults are errors (the page's own too, which were counted as refused before); slow calls are neither.
    problems: { refused24h: errors.filter((e) => rules.toMs(e.at) >= d24 && levelOfRow(e) === 'refusal').length, errors24h: errors.filter((e) => rules.toMs(e.at) >= d24 && levelOfRow(e) === 'fault').length },
    days,
    rates: { signInSuccess7d: pct(sum(d7, 'signIn'), sum(d7, 'signIn') + sum(d7, 'signInFail')), selfService7d: pct(slips, recent.length) },
  };
});

/* ---------------- Insights: the owner's page ---------------- */

const mondayKey = (dayStr) => { const ms = Date.parse(dayStr + 'T12:00:00Z'); const dow = (new Date(ms).getUTCDay() + 6) % 7; return dayKey(ms - dow * DAY); };
const sum = (arr) => arr.reduce((n, x) => n + x, 0);
/** A refusal message with numbers taken out, so the same kind of refusal groups together and no BP number or cellphone is shown. */
const generic = (m) => String(m || '').replace(/BP-?\d+/gi, 'BP-…').replace(/\d{3,}/g, '…').replace(/\s+/g, ' ').trim().slice(0, 120);

/** What the owner needs to see: is the app used, can members sign in, do they help themselves, where do they get stuck, how is the admin team doing. Counts only. */
export const adminInsights = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin, society } = await asAdmin(req, sid);
  if (!(society.owners || []).includes(admin.email)) throw new HttpsError('permission-denied', 'Only the society owner can see this.');
  const now = Date.now(), d7 = now - 7 * DAY, today = dayKey(now);
  const col = async (c) => (await db().collection(`societies/${sid}/${c}`).limit(ledger.LEDGER_MAX).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const pays = async () => (await ledger.readAll(ledger.only(db().collection(`societies/${sid}/payments`), USAGE_FIELDS), 'no', 'payments')).map((d) => ({ id: d.id, ...d.data() })); // 2.30.0: page by page; 2.68.0: these fields only
  const [members, seen, usage, payments, errors, approvals, requests, logAll] = await Promise.all([
    col('members'), col('seen'), col('usage'), pays(), col('errors'), col('approvals'), col('requests'),
    db().collection(`societies/${sid}/log`).orderBy('at', 'desc').limit(3000).get().then((r) => r.docs.map((d) => d.data())),
  ]);
  const active = members.filter((m) => m.status === 'active');
  const activeSet = new Set(active.map((m) => m.bp));
  const seenActive = seen.filter((x) => activeSet.has(x.id));
  const share = (n) => pct(n, active.length);
  const inDays = (from, f) => usage.filter((u) => u.id >= dayKey(from)).map((u) => f(u));

  // 1. Members using the app
  const weeks = [3, 2, 1, 0].map((i) => mondayKey(dayKey(now - i * 7 * DAY)));
  const weekOf = (u) => mondayKey(u.id);
  const weekMembers = weeks.map((w) => new Set(usage.filter((u) => weekOf(u) === w).flatMap((u) => u.bps || [])).size);
  const used = {
    ever: share(seenActive.length), last7: share(seenActive.filter((x) => rules.toMs(x.at) >= d7).length),
    today: share(((usage.find((u) => u.id === today) || {}).bps || []).length),
    everN: seenActive.length, last7N: seenActive.filter((x) => rules.toMs(x.at) >= d7).length, active: active.length,
    trend: weeks.map((w, i) => ({ week: w, share: share(weekMembers[i]) })),
  };

  // 2. Sign-in health
  const ok = sum(inDays(d7, (u) => u.signIn || 0)), bad = sum(inDays(d7, (u) => u.signInFail || 0));
  const signIn = { ok, fail: bad, ratePct: pct(ok, ok + bad),
    reasons: { noMember: sum(inDays(d7, (u) => u.failNoMember || 0)), cell: sum(inDays(d7, (u) => u.failCell || 0)), code: sum(inDays(d7, (u) => u.failCode || 0)), blocked: sum(inDays(d7, (u) => u.failBlocked || 0)) } };

  // 3. Self-service, per week
  const bySender = weeks.map((w) => { const inW = payments.filter((p) => p.status !== 'withdrawn' && mondayKey(dayKey(rules.toMs(p.receivedAt) || 0)) === w); const m = inW.filter((p) => !p.recordedBy).length; return { week: w, members: m, admins: inW.length - m }; });
  const claims = weeks.map((w) => sum(usage.filter((u) => weekOf(u) === w).map((u) => u.claim || 0)));
  const selfService = { weeks: bySender, deathReports: weeks.map((w, i) => ({ week: w, n: claims[i] })) };

  // 4. Funnels this week
  const views = (side, screen) => sum(inDays(d7, (u) => ((u.views || {})[side] || {})[screen] || 0));
  const funnels = { pay: { opened: views('m', 'pay'), sent: sum(inDays(d7, (u) => u.slip || 0)) }, report: { opened: views('m', 'report'), sent: sum(inDays(d7, (u) => u.claim || 0)) } };

  // 5. Most used screens
  const top = (side) => { const t = {}; for (const u of usage.filter((x) => x.id >= dayKey(d7))) for (const [k, n] of Object.entries((u.views || {})[side] || {})) t[k] = (t[k] || 0) + n; return Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([screen, n]) => ({ screen, n })); };
  const screens = { m: top('m'), a: top('a') };

  // 6. Admin workload (from the activity log), and how long things wait
  const KINDS = { approvals: /^Approved family change/, confirmed: /^Payment confirmed/, cash: /^Recorded cash/, keyed: /^Keyed in family change/ };
  const recentLog = logAll.filter((l) => rules.toMs(l.at) >= d7 - DAY);
  const dayList = [...Array(7)].map((_, i) => dayKey(now - (6 - i) * DAY));
  const names = [...new Set(recentLog.filter((l) => l.admin && l.admin !== 'System').map((l) => l.admin))].sort();
  const workload = names.map((name) => ({ name, days: dayList.map((d) => {
    const mine = recentLog.filter((l) => l.admin === name && dayKey(rules.toMs(l.at)) === d);
    return { day: d, approvals: mine.filter((l) => KINDS.approvals.test(l.action || '')).length, confirmed: mine.filter((l) => KINDS.confirmed.test(l.action || '')).length,
      cash: mine.filter((l) => KINDS.cash.test(l.action || '')).length, keyed: mine.filter((l) => KINDS.keyed.test(l.action || '')).length };
  }) }));
  const hours = payments.filter((p) => p.status === 'confirmed' && p.decidedAt && p.receivedAt && rules.toMs(p.receivedAt) >= d7).map((p) => (rules.toMs(p.decidedAt) - rules.toMs(p.receivedAt)) / 36e5).filter((h) => h >= 0);
  const med = median(hours);
  const waitingSince = [...payments.filter((p) => p.status === 'to-check').map((p) => rules.toMs(p.receivedAt)), ...approvals.filter((a) => a.status === 'waiting').map((a) => rules.toMs(a.submittedAt)),
    ...requests.filter((r) => ['pending', 'approved', 'disputed'].includes(r.status)).map((r) => rules.toMs(r.receivedAt))].filter(Boolean);
  const admins = { workload, medianHoursToConfirm: med == null ? null : Math.round(med * 10) / 10, oldestWaitingHours: waitingSince.length ? Math.round((now - Math.min(...waitingSince)) / 36e5) : null };

  // 7. Busy hours (South African time), the last 14 days of admin actions
  const busy = Array(24).fill(0);
  for (const l of logAll) { const t = rules.toMs(l.at); if (t >= now - 14 * DAY && l.admin && l.admin !== 'System') busy[new Date(t + 2 * 3600e3).getUTCHours()] += 1; }

  // 8. Top refusals this week
  const counts = {};
  for (const e of errors) if (e.kind === 'refused' && rules.toMs(e.at) >= d7) { const m = generic(e.message); if (m) counts[m] = (counts[m] || 0) + 1; }
  const refusals = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([message, n]) => ({ message, n }));

  return { version: VERSION, at: now, used, signIn, selfService, funnels, screens, admins, busy, refusals };
});

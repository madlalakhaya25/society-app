// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// How much the app is used, and whether it is working for people. Counts only: no page views, no cellphone numbers,
// no names. For sign-ins we keep the BP number, so that "different members today" can be counted.
import * as rules from './rules.js';
import { onCall, db } from './core.js';
import { asAdmin } from './admin.js';
import { VERSION } from './version.js';
import { digestHex } from './codes.js';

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
export const VIEW_SCREENS = {
  m: ['home', 'signin', 'popia', 'privacy', 'family', 'pay', 'report', 'status', 'find', 'join'],
  a: ['home', 'todo', 'find', 'member', 'reg', 'nofam', 'calls', 'report', 'log', 'add', 'admins', 'send', 'week', 'dups', 'deposits', 'errors', 'usage', 'ideas', 'pin',
    'popiastats', 'bank', 'notice', 'tools', 'paused', 'helpcell'],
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

/** Numbers for the admins' "How the app is doing" page. No money amounts and no names. */
export const adminUsage = onCall(async (req) => {
  const { sid } = req.data || {};
  const { society } = await asAdmin(req, sid);
  const now = Date.now(), d24 = now - DAY, d7 = now - 7 * DAY;
  const col = async (c) => (await db().collection(`societies/${sid}/${c}`).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const [members, seen, usage, payments, errors] = await Promise.all([col('members'), col('seen'), col('usage'), col('payments'), col('errors')]);

  const active = members.filter((m) => m.status === 'active');
  const paused = active.filter((m) => rules.isPaused(society, m, now));
  const activeSet = new Set(active.map((m) => m.bp));
  const seenAt = (s) => rules.toMs(s.at);
  const seenActive = seen.filter((s) => activeSet.has(s.id));
  const day = (d) => usage.find((u) => u.id === d) || {};
  const sum = (from, f) => usage.filter((u) => u.id >= dayKey(from)).reduce((n, u) => n + (u[f] || 0), 0);
  const days = [...Array(7)].map((_, i) => { const k = dayKey(now - (6 - i) * DAY), u = day(k); return { day: k, signIns: u.signIn || 0, members: (u.bps || []).length, slips: u.slip || 0, cash: u.cash || 0 }; });

  const recent = payments.filter((p) => rules.toMs(p.receivedAt) >= d7);
  const slips = recent.filter((p) => p.recordedBy == null || p.recordedBy === '').length;
  const byAdmin = recent.length - slips;
  const hours = recent.filter((p) => p.status === 'confirmed' && p.decidedAt && p.receivedAt)
    .map((p) => (rules.toMs(p.decidedAt) - rules.toMs(p.receivedAt)) / 36e5).filter((h) => h >= 0);
  const med = median(hours);

  return {
    version: VERSION,
    at: now,
    members: {
      active: active.length, paused: paused.length, paid: active.filter((m) => (m.regFee || {}).status === 'paid').length,
      withFamily: active.filter((m) => (m.family || []).length).length,
      seenEver: seenActive.length, seen24h: seenActive.filter((s) => seenAt(s) >= d24).length, seen7d: seenActive.filter((s) => seenAt(s) >= d7).length,
    },
    signIns: { ok24h: sum(now - DAY, 'signIn'), fail24h: sum(now - DAY, 'signInFail'), ok7d: sum(d7, 'signIn'), fail7d: sum(d7, 'signInFail') },
    payments: { week: recent.length, slips, byAdmin, waiting: payments.filter((p) => p.status === 'to-check').length, medianHoursToConfirm: med == null ? null : Math.round(med * 10) / 10 },
    family: { saves7d: sum(d7, 'family') },
    problems: { refused24h: errors.filter((e) => rules.toMs(e.at) >= d24 && e.kind !== 'error').length, errors24h: errors.filter((e) => rules.toMs(e.at) >= d24 && e.kind === 'error').length },
    days,
    rates: { signInSuccess7d: pct(sum(d7, 'signIn'), sum(d7, 'signIn') + sum(d7, 'signInFail')), selfService7d: pct(slips, recent.length) },
  };
});

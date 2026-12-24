// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin WhatsApp work lists (invites with a sign-in link, family-list reminders), the weekly summary,
// the "people listed twice" worklist and contribution reminder ticks, as in the old app.
import * as codes from './codes.js';
import * as rules from './rules.js';
import * as roster from './roster.js';
import { onCall, fail, db, HttpsError } from './core.js';
import { asAdmin, log } from './adminauth.js';
import { signInLink } from './adminmembers.js';
import * as ledger from './ledger.js';
import { personKey } from './names.js';
import { listedTwice, mergeBlock } from './twice.js';
import { recheckAlsoListed } from './adminfamily.js';
import { todoReads } from './todoreads.js';

const first = (n) => String(n || '').split(' ')[0];
const { groupOf } = roster;

/**
 * Who still needs a message. kind: 'invite' (no sign-in link sent yet) or 'family' (no family list, not reminded this week).
 * 2.29.0: full admins only (it is a list of members' cellphone numbers).
 */
export const adminSendList = onCall(async (req) => {
  const { sid, kind, group } = req.data || {};
  await asAdmin(req, sid, { full: true });
  const now = Date.now();
  const ms = (await db().collection(`societies/${sid}/members`).where('status', '==', 'active').limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data())
    .sort((a, b) => (a.bp < b.bp ? -1 : 1));
  const list = ms.filter((m) => (!group || groupOf(m) === group) && m.cell && !m.mainDeceasedAt && (kind === 'family'
    ? !(m.family || []).some((p) => !p.deceasedAt) && !(rules.toMs(m.familyRemindedAt) > now - 7 * 864e5)
    : !(m.invite && m.invite.sentAt)))
    .map((m) => ({ bp: m.bp, name: `${m.name} ${m.surname}`.trim(), first: first(m.name), cell: m.cell, group: groupOf(m) }));
  return { list };
});

/**
 * Send an invite (2.29.0, full admins): a one-time sign-in link with which the member chooses their own secret code, and the
 * WhatsApp message. No code is made, so nobody but the member ever sees it (adminmembers.signInLink).
 */
export const adminSendInvite = onCall(async (req) => {
  const { sid, bp } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const B = codes.normBp(bp);
  const m = (await db().doc(`societies/${sid}/members/${B}`).get()).data();
  if (!m || m.status === 'left') fail('Member not found.');
  const r = await signInLink(sid, society, m, admin, 'invite');
  return { wa: r.wa, link: r.url, text: r.text };
});

/** Tick a family-list reminder as sent. */
export const adminMarkSent = onCall(async (req) => {
  const { sid, bp } = req.data || {};
  const { admin } = await asAdmin(req, sid);
  const B = codes.normBp(bp);
  await db().doc(`societies/${sid}/members/${B}`).update({ familyRemindedAt: new Date(), familyRemindedBy: admin.name });
  await log(sid, admin, 'Sent family list reminder', B);
  return { ok: true };
});

/**
 * Tick a contribution reminder as sent (shown on the Contributions screen). reminded[bp] is the latest one { at, by }; 2.27.2: the
 * earlier ones for the same member are kept in before: [{ at, by }] (the last 12), so This week counts every reminder sent.
 * 2.77.0 (the review of 24 Dec): a second tap on the same South African day only moves the time: it is not another reminder, so it
 * does not count towards the three (week.js REMIND_MOST).
 */
export const adminMarkReminded = onCall(async (req) => {
  const { sid, callId, bp } = req.data || {};
  const { admin } = await asAdmin(req, sid);
  const ref = db().doc(`societies/${sid}/calls/${String(callId || '').replace(/[^A-Z0-9-]/gi, '')}`);
  await db().runTransaction(async (tx) => {
    const c = (await tx.get(ref)).data();
    if (!c) fail('Contribution not found.');
    const B = codes.normBp(bp), was = (c.reminded || {})[B], kept = was && Array.isArray(was.before) ? was.before : [];
    const atMs = was && rules.toMs(was.at), sameDay = atMs > 0 && rules.saDay(atMs) === rules.saDay(Date.now());
    const before = !atMs ? [] : sameDay ? kept : [...kept, { at: was.at, by: was.by || '' }].slice(-12);
    tx.update(ref, { reminded: { ...(c.reminded || {}), [B]: { at: new Date(), by: admin.name, ...(before.length ? { before } : {}) } } });
    log(sid, admin, 'Reminded a member', `${B} for ${ref.id}${before.length ? ` (reminder ${before.length + 1})` : ''}`, tx); // 2.64.0
  });
  return { ok: true };
});

/** The weekly admin summary, ready to paste into the admin WhatsApp group. */
export const adminWeekly = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin, society } = await asAdmin(req, sid);
  const full = admin.role === 'full';
  const since = Date.now() - 7 * 864e5;
  const list = ((await db().doc(`societies/${sid}/stats/roster`).get()).data() || {}).list || [];
  const s = roster.summary(list, society);
  const ms = (await db().collection(`societies/${sid}/members`).where('status', '==', 'active').limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  const count = async (coll, f, op, v) => (await db().collection(`societies/${sid}/${coll}`).where(f, op, v).count().get()).data().count;
  const lines = [`*${society.name || 'Society'} admin summary · ${new Date().toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Johannesburg' })}*`, '',
    `Active members: ${s.active} of ${s.max}${s.waiting ? ` (${s.waiting} on the waiting list)` : ''}`,
    `Joined in the last 7 days: ${list.filter((e) => e.j > since).length}`,
    `Invites not sent yet: ${ms.filter((m) => !(m.invite && m.invite.sentAt)).length}`,
    `Family lists not registered: ${s.noFamily}`,
    `Registration fee paid: ${s.feePaid} of ${s.active}`,
    `Family changes waiting: ${await count('approvals', 'status', '==', 'waiting')}`,
    `Support requests being worked on: ${await count('requests', 'status', 'in', ['pending', 'approved', 'disputed'])}`];
  // How the app is being used this week (counts only).
  const dayKey = (t) => new Date(t + 2 * 3600e3).toISOString().slice(0, 10);
  const usage = (await db().collection(`societies/${sid}/usage`).get()).docs.filter((d) => d.id >= dayKey(since)).map((d) => d.data());
  const okIn = usage.reduce((n, u) => n + (u.signIn || 0), 0), badIn = usage.reduce((n, u) => n + (u.signInFail || 0), 0);
  const waiting = (await count('approvals', 'status', '==', 'waiting')) + (await count('requests', 'status', 'in', ['pending', 'approved', 'disputed'])) + (full ? await count('payments', 'status', '==', 'to-check') : 0);
  lines.push('', `Members who signed in this week: ${new Set(usage.flatMap((u) => u.bps || [])).size}`,
    `Sign-in success this week: ${okIn + badIn ? Math.round((100 * okIn) / (okIn + badIn)) + '%' : 'no sign-ins yet'}`);
  if (full) {
    const recent = (await ledger.allData(db().collection(`societies/${sid}/payments`), 'no', 'payments')).filter((p) => p.status !== 'withdrawn' && rules.toMs(p.receivedAt) >= since); // 2.82.0: a withdrawn recording is gone
    lines.push(`Payments sent by members themselves: ${recent.length ? Math.round((100 * recent.filter((p) => !p.recordedBy).length) / recent.length) + '%' : 'no payments yet'}`);
  }
  lines.push(`Items still waiting: ${waiting}`);
  if (full) {
    lines.push('', `Payments to check: ${await count('payments', 'status', '==', 'to-check')}`);
    lines.push(`Support on hold (contribution not paid): ${s.onHold}`);
  }
  if (society.adminUrl) lines.push('', `Admin page: ${society.adminUrl}`);
  return { text: lines.join('\n') };
});

/* ---------------- notice to members ---------------- */

/** A short notice shown on every member's home page (empty text removes it). */
export const adminSetNotice = onCall(async (req) => {
  const { sid, text } = req.data || {};
  const { admin } = await asAdmin(req, sid);
  const t = String(text || '').replace(/\s+\n/g, '\n').trim();
  if (t.length > 400) fail('Please keep the notice under 400 characters.');
  await db().doc(`societies/${sid}`).set({ notice: t ? { text: t, at: new Date(), by: admin.name } : null }, { merge: true });
  await log(sid, admin, t ? 'Notice to members' : 'Removed the notice to members', t.slice(0, 120));
  return { ok: true };
});

/* ---------------- help number (shown to members who cannot sign in) ---------------- */

/** The society's WhatsApp help number. Public (it is asked for before anyone is signed in): nothing else is returned. */
export const helpInfo = onCall(async (req) => {
  const sid = String(req.data?.sid || '');
  if (!/^[a-z0-9-]{3,40}$/.test(sid)) throw new HttpsError('invalid-argument', 'Unknown society.');
  const s = (await db().doc(`societies/${sid}`).get()).data() || {};
  return { helpCell: codes.normCell(s.helpCell) || '' };
});

/** What joining costs and gives, for the page people see before they join. Public: only these figures are returned. */
export const joinInfo = onCall(async (req) => {
  const sid = String(req.data?.sid || '');
  if (!/^[a-z0-9-]{3,40}$/.test(sid)) throw new HttpsError('invalid-argument', 'Unknown society.');
  const [s, r] = await Promise.all([db().doc(`societies/${sid}`).get(), db().doc(`societies/${sid}/stats/roster`).get()]).then((x) => x.map((d) => d.data() || {}));
  // Only counts (never names): whether the main list is full, and how many people are already waiting.
  const list = r.list || [], max = Number(s.maxMembers || 400);
  const full = list.filter((e) => e.st === 'active').length >= max;
  return { regFee: rules.feeInUse(s) ? Number(s.regFee) : 0, levy: Number(s.levy || 0), payout: Number(s.payout || 15000), family: 14, open: s.joinOpen !== false,
    max, full, ...(full ? { waiting: list.filter((e) => e.st === 'waiting').length } : {}) };
});

/** Full admins set (or clear) the help number. */
export const adminSetHelpCell = onCall(async (req) => {
  const { sid, cell } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const raw = String(cell || '').trim();
  const n = codes.normCell(raw);
  if (raw && !n) fail('Please enter a valid cellphone number, for example 082 123 4567.');
  await db().doc(`societies/${sid}`).set({ helpCell: n || null }, { merge: true });
  await log(sid, admin, n ? 'Set the help number' : 'Removed the help number', '');
  return { ok: true, helpCell: n };
});

/** The society's default look (members can still pick their own on their phone). */
export const adminSetLook = onCall(async (req) => {
  const { sid, look } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!rules.LOOKS.includes(look)) fail('Choose one of the looks on the screen.');
  await db().doc(`societies/${sid}`).set({ look }, { merge: true });
  await log(sid, admin, 'Set the look of the app', look);
  return { ok: true, look };
});

/* ---------------- people listed twice ---------------- */

/**
 * Pairs of people with the same full name on two lists (or twice on one), not yet marked "not the same". 2.19.0: names are
 * compared as everywhere else (names.js personKey), and the next of kin listed again as a dependant on the same list is its own
 * part, twice (twice.js listedTwice): [{ key, bp, member, nok, dep, sameRel, block, waiting }], where block says why it cannot be
 * merged now and waiting is who asked for a merge that a different full admin has not yet approved.
 */
export const adminDuplicates = onCall(async (req) => {
  const { sid } = req.data || {};
  await asAdmin(req, sid);
  return duplicatesOf(sid, todoReads(sid));
});

/** What adminDuplicates answers, from the request's shared reads (todoreads.js, 2.63.1: the member list is read once per request). */
export async function duplicatesOf(sid, reads) {
  const [notSameKeys, ms, waiting] = await Promise.all([
    db().doc(`societies/${sid}/private/notdup`).get().then((d) => (d.data() || {}).keys || []),
    reads.members().then((list) => list.filter((m) => m.status !== 'left')),
    db().collection(`societies/${sid}/approvals`).where('status', '==', 'waiting').get().then((q) => q.docs.map((d) => d.data()).filter((a) => a.kind === 'merge')),
  ]);
  const notSame = new Set(notSameKeys);
  const twice = [], inTwice = new Set();
  for (const m of ms) {
    for (const t of listedTwice(m)) {
      inTwice.add(t.key);
      if (notSame.has(t.key)) continue;
      const w = waiting.find((a) => a.bp === m.bp && a.personId === t.dep.id && a.keepId === t.nok.id);
      twice.push({ ...t, bp: m.bp, member: `${m.name} ${m.surname}`.trim(), block: mergeBlock(m, t.nok.id, t.dep.id), waiting: w ? String(w.keyedBy || '').replace(/^Admin: /, '') : '' });
    }
  }
  const byKey = {};
  for (const m of ms) {
    const people = [{ id: 'main', name: `${m.name} ${m.surname}`, role: 'Main member' }].concat((m.family || []).filter((p) => !p.deceasedAt));
    for (const p of people) {
      const k = personKey(p.name);
      if (!k) continue;
      (byKey[k] = byKey[k] || []).push({ bp: m.bp, member: `${m.name} ${m.surname}`.trim(), personId: p.id, name: p.name, role: p.role, relationship: p.relationship || '' });
    }
  }
  const pairs = [];
  for (const [k, list] of Object.entries(byKey)) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], pk = [a.bp + ':' + a.personId, b.bp + ':' + b.personId].sort().join('~');
      if (!notSame.has(pk) && !inTwice.has(pk)) pairs.push({ key: pk, name: k, a, b });
    }
  }
  twice.sort((x, y) => (x.bp < y.bp ? -1 : 1));
  return { pairs: pairs.slice(0, 200), total: pairs.length, twice: twice.slice(0, 200) };
}

/** "These are different people": hides the pair from the worklist. */
export const adminNotDuplicate = onCall(async (req) => {
  const { sid, key } = req.data || {};
  const { admin } = await asAdmin(req, sid);
  if (!/^BP-\d{4}:[\w-]+~BP-\d{4}:[\w-]+$/.test(String(key || ''))) fail('Unknown pair.');
  const ref = db().doc(`societies/${sid}/private/notdup`);
  await db().runTransaction(async (tx) => {
    const keys = (((await tx.get(ref)).data()) || {}).keys || [];
    if (!keys.includes(key)) tx.set(ref, { keys: keys.concat([key]) });
  });
  await log(sid, admin, 'Marked as not the same person', key);
  await recheckAlsoListed(sid, key); // 2.21.0: a listing marked "also on another member's list" only because of this pair loses the mark
  return { ok: true };
});

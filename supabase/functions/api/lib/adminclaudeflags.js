// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.84.2, "Claude flags for admins" (the owner's decision of 24 Dec 2026: Claude only suggests and flags; people decide). The rules are
// in claudeflags.js.
//   adminFlagAdd       Claude (the robot) only: leave flags ({ items: [{ kind, why, no | bp | personId | lineKey | pair | part }] }, at most
//                      50 in one call). Each is checked against the records now (the rule of its kind); one that the records do not show
//                      is refused with why. Kept as claudeFlags/F-…, open. At most 50 made a South African day; never a second open
//                      flag for the same thing, nor one an admin dismissed in the last 30 days (all checked in the save,
//                      private/claudeFlags); at most 200 refused a day (refusals read records too). One call reads all members, or
//                      all statement lines, at most once.
//   adminClaudeFlags   full admins and Claude: the open flags (for one member, bp, or one request, no; dismissed: the last 30 days too),
//                      or, with op 'month', Claude's month in numbers (claudeflags.monthNumbers: This week's month view). Only reads.
//   adminFlagDismiss   full admins (people): dismiss an open flag with a reason. Never Claude, never an admin whose own membership is
//                      any of the flag's (bps: both payments of a doubles pair, every member with the same ID number).
// A flag never stops, changes or decides anything: nothing else in the app reads claudeFlags. Browsers can never read it (reads.js):
// only these calls serve it, to full admins and Claude, and members never see Claude or a flag. Every step writes a line to the
// activity log (the flag, its kind and its numbers only: never the reason or why it was dismissed), and every Claude call is kept in robotCalls (app.js).
import { onCall, fail, db } from './core.js';
import { asAdmin, log, notOwnBp, takeNo } from './adminauth.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as F from './claudeflags.js';
import { depositKeys, depositIds } from './banklines.js';

const S = (sid) => `societies/${sid}`;
const col = (sid, c) => db().collection(`${S(sid)}/${c}`);
const doc = (sid, p) => db().doc(`${S(sid)}/${p}`);
const indexRef = (sid) => doc(sid, 'private/claudeFlags');
const flagRef = (sid, id) => doc(sid, `claudeFlags/${id}`);
const rows = (q) => q.limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data()));
const data = (ref) => ref.get().then((d) => d.data() || null);
const DAY = 864e5;
/** At most this many flags in one call (the tool sends more in several calls; the day's cap still holds). */
export const ADD_MAX = 50;
/** Dismissed flags shown for this many days. */
export const DISMISSED_DAYS = 30;

/* ---------------- the records each kind's rule needs ---------------- */

async function certFacts(sid, t) {
  const r = await data(doc(sid, `requests/${t.target.no}`));
  if (!r) return { r };
  const m = r.bp ? await data(doc(sid, `members/${r.bp}`)) : null;
  const person = m ? (r.personId === 'main' ? rules.mainAsPerson(m) : (m.family || []).find((p) => p && p.id === r.personId) || null) : null;
  const same = t.why === 'sameFile' && r.certHash ? (await rows(col(sid, 'requests').where('certHash', '==', r.certHash))).map((x) => x.no) : [];
  return { r, person, same };
}

/**
 * 2.85.0: every deposit, statement line record and saved bank line, with which line each deposit is (banklines.depositKeys, as
 * topup.js and Bank vs app read them), read once per call: a deposit recorded before 2.56.0 (no lineKey) is the line it was recorded
 * from, never a second line.
 */
const bankAll = (sid, cache = {}) => once(cache, 'bank', async () => {
  const withId = (c, k) => ledger.readAll(col(sid, c), k, c).then((d) => d.map((x) => ({ ...x.data(), id: x.id })));
  const [deposits, stLines, saved] = await Promise.all([withId('deposits', 'id'), withId('statementLines', 'key'), withId('bankLines', 'key')]);
  const lines = saved.map((l) => ({ ...l, key: l.key || l.id }));
  return { deposits, stLines, bank: { lines, depKey: depositKeys(deposits, lines, await depositIds(lines)) } };
});
/** What a saved bank line already is, or '': tied to payments, dealt with (a note), or the line an old or new deposit was recorded from. */
async function lineTie(sid, line, cache = {}) {
  const st = await data(doc(sid, `statementLines/${line.key}`));
  if (st && (st.payNos || []).length) return `tied to ${st.payNos.join(', ')}`;
  if (st) return 'dealt with in Bank vs app';
  const live = (d) => d && ['assigned', 'set aside'].includes(d.status);
  // 2.85.0: a deposit is the line depositKeys gives it (its lineKey, its old id, or the one line of its date and amount).
  const { deposits, bank } = await bankAll(sid, cache);
  return deposits.some((d) => live(d) && (d.lineKey === line.key || bank.depKey.get(d.id) === line.key)) ? 'recorded as a deposit' : '';
}
async function paidFacts(sid, t, society, cache = {}) {
  const { bp, lineKey } = t.target;
  const [m, line, calls, mine, roster] = await Promise.all([data(doc(sid, `members/${bp}`)), data(doc(sid, `bankLines/${lineKey}`)), rows(col(sid, 'calls').where('open', '==', true)),
    rows(col(sid, 'payments').where('bp', '==', bp)), data(doc(sid, 'stats/roster'))]);
  const owing = m ? rules.owedItems(society, m, calls, []).filter((i) => Number(i.amount) > 0).map((i) => i.no) : [];
  const tie = line ? await lineTie(sid, { ...line, key: line.key || lineKey }, cache) : '';
  const people = ((roster && roster.list) || []).map((e) => ({ bp: e.bp, n: e.n || '', s: e.s || '', c: e.c || '' }));
  return { m, owing, line, tie, people, waiting: mine.filter((p) => p.status === 'to-check'), recent: mine.filter((p) => p.status === 'confirmed') };
}
/** Read once per adminFlagAdd call (cache.members, cache.lines): a call of 50 flags never reads every member 50 times. */
const once = (cache, k, read) => (cache[k] ||= read());
async function familyFacts(sid, t, cache = {}) {
  const { bp, personId, no } = t.target;
  const m = await data(doc(sid, `members/${bp}`));
  const r = no ? await data(doc(sid, `requests/${no}`)) : null;
  let sameId = [];
  const p = m && (m.family || []).find((x) => x && x.id === personId);
  if (t.why === 'sameId' && p && p.idHash) {
    // The stored hashes only (never an ID number): another member's own record, or a living person on another member's list.
    const all = await once(cache, 'members', () => rows(col(sid, 'members')));
    sameId = all.filter((x) => x && x.bp !== bp && x.status !== 'left' && (x.idHash === p.idHash || (x.family || []).some((y) => y && !y.deceasedAt && y.idHash === p.idHash))).map((x) => x.bp);
  }
  return { m, r, sameId };
}
async function payoutFacts(sid, t) { return { r: await data(doc(sid, `requests/${t.target.no}`)) }; }
async function doublesFacts(sid, t, cache = {}) {
  const [a, b] = t.target.pair.split('+');
  const check = await data(doc(sid, `doubleChecks/${rules.pairKey(a, b)}`));
  if (!check || check.decision !== 'both-real') return { check };
  const pays = (await Promise.all([a, b].map((n) => data(doc(sid, `payments/${n}`))))).filter(Boolean).map((p) => ({ no: p.no, bp: p.bp || '' }));
  // 2.85.0: each saved bank line once (claudeflags.linesOf): an old deposit and the statement line record of one line are one line.
  const { deposits, stLines, bank } = await bankAll(sid, cache);
  return { check, pays, lines: F.linesOf({ stLines, deposits, bank, nos: [a, b] }) };
}
/** The records for one flag, as its rule wants them. cache: shared by the flags of one call (members, statement lines). */
export function factsFor(sid, t, society, now = Date.now(), cache = {}) {
  if (t.kind === 'cert') return certFacts(sid, t);
  if (t.kind === 'paid') return paidFacts(sid, t, society, cache);
  if (t.kind === 'family') return familyFacts(sid, t, cache).then((x) => ({ ...x, now }));
  if (t.kind === 'payout') return payoutFacts(sid, t).then((x) => ({ ...x, now }));
  return doublesFacts(sid, t, cache);
}

/* ---------------- Claude leaves a flag ---------------- */

/**
 * private/claudeFlags: { open: { key: F-… }, dismissed: { key: ms, the last 30 days }, days: { day: flags made }, refused: { day: n } }.
 * Only the last 7 days of counts are kept.
 */
const recent = (m, now) => Object.fromEntries(Object.entries(m || {}).filter(([d]) => d >= rules.saDay(now - 7 * DAY)));
const quiet = (m, now) => Object.fromEntries(Object.entries(m || {}).filter(([, at]) => now - Number(at) < F.DISMISSED_QUIET_DAYS * DAY));
/**
 * Keep one flag, in a save that checks the duplicate, a recent dismissal and the day's cap against private/claudeFlags, so two calls at
 * once never make two flags for one thing or 51 in a day. Returns the record.
 */
async function keepFlag(sid, admin, t, out, now = Date.now()) {
  const key = F.flagKey(t), today = rules.saDay(now);
  return db().runTransaction(async (tx) => {
    const ix = (await tx.get(indexRef(sid))).data() || {};
    const open = ix.open || {}, days = ix.days || {};
    const block = F.addBlock(key, { open, dismissed: ix.dismissed || {}, made: Number(days[today] || 0), now });
    if (block) fail(block);
    const n = await takeNo(tx, sid, 'claudeFlag', 'F-', (id) => flagRef(sid, id));
    const bps = [...new Set([out.bp, ...(out.bps || [])].filter(Boolean))];
    const rec = { id: n.no, kind: t.kind, why: t.why, key, bp: out.bp || '', bps, target: { ...t.target, ...(out.no && !t.target.no ? { no: out.no } : {}) }, reason: out.reason,
      status: 'open', createdAt: new Date(now), by: admin.name, robot: true };
    tx.set(flagRef(sid, n.no), rec);
    tx.set(indexRef(sid), { ...ix, open: { ...open, [key]: n.no }, dismissed: quiet(ix.dismissed, now), days: { ...recent(days, now), [today]: Number(days[today] || 0) + 1 } });
    n.save();
    log(sid, admin, 'Flagged by Claude', `${F.flagWords(rec)}. A warning only: a full admin looks at it on its card`.slice(0, 500), tx);
    return rec;
  });
}

/** Claude (the robot) only: leave flags. { items: [ … ] } (or one flag's fields). Returns { saved: [{ id, kind, why, reason }], refused: [{ i, why }] }. */
export const adminFlagAdd = onCall(async (req) => {
  const { sid, items, ...one } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true, robot: true });
  if (!admin.robot) fail('Only Claude leaves flags. An admin who sees something wrong deals with it on its card.');
  const list = Array.isArray(items) ? items : [one];
  if (!list.length) fail('Nothing to flag.');
  if (list.length > ADD_MAX) fail(`At most ${ADD_MAX} flags in one call.`);
  const now = Date.now(), today = rules.saDay(now), cache = {};
  const ix = (await indexRef(sid).get()).data() || {};
  const before = Number((ix.refused || {})[today] || 0);
  const saved = [], refused = [];
  let counted = 0; // refusals that read records (or could have), counted against REFUSED_DAY
  for (let i = 0; i < list.length; i++) {
    try {
      if (before + counted >= F.REFUSED_DAY) { refused.push({ i, why: `${F.REFUSED_DAY} flags were already refused today: try again tomorrow.` }); continue; }
      const t = F.cleanFlag(list[i]);
      if (t.error) throw new Error(t.error);
      // Cheap checks first, before any record is read (keepFlag checks them again in its save).
      const block = F.addBlock(F.flagKey(t), { open: ix.open || {}, dismissed: ix.dismissed || {}, made: 0, now });
      if (block) throw new Error(block);
      const out = F.RULES[t.kind](t, await factsFor(sid, t, society, now, cache));
      if (out.stop) throw new Error(`Not flagged: ${out.stop}`);
      const rec = await keepFlag(sid, admin, t, out, now);
      saved.push({ id: rec.id, kind: rec.kind, why: rec.why, reason: rec.reason });
    } catch (e) { counted += 1; refused.push({ i, why: String((e && e.message) || e).slice(0, 300) }); }
  }
  if (counted) {
    await db().runTransaction(async (tx) => {
      const cur = (await tx.get(indexRef(sid))).data() || {};
      const r = cur.refused || {};
      tx.set(indexRef(sid), { ...cur, refused: { ...recent(r, now), [today]: Number(r[today] || 0) + counted } });
    });
  }
  return { saved, refused };
});

/* ---------------- the list, and the month ---------------- */

/** A flag as the page (or Claude) gets it: Claude never reads an admin's reason for dismissing (a person's own words). */
const shown = (f, robot) => ({ id: f.id, kind: f.kind, label: F.kindLabel(f.kind), why: f.why, bp: f.bp || '', bps: f.bps || (f.bp ? [f.bp] : []), target: f.target || {}, reason: f.reason || '', status: f.status,
  createdAt: rules.toMs(f.createdAt) || null, by: f.by || '',
  ...(f.dismissed ? { dismissed: { by: f.dismissed.by || '', at: rules.toMs(f.dismissed.at) || null, ...(robot ? {} : { why: f.dismissed.why || '' }) } } : {}) });

/**
 * Full admins and Claude. { bp } one member's, { no } one request's (its target, or the request it is about), { dismissed: true } with
 * the dismissed ones of the last 30 days; { op: 'month', month: 'YYYY-MM' } Claude's month in numbers (counts and rands only).
 */
export const adminClaudeFlags = onCall(async (req) => {
  const { sid, op, bp, no, dismissed, month } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  const now = Date.now();
  if (op === 'month') {
    const m = F.monthOf(month, now);
    if (!m) fail('Choose a month as YYYY-MM.');
    const [flags, payments, proposals] = await Promise.all([rows(col(sid, 'claudeFlags')), ledger.allData(col(sid, 'payments'), 'no', 'payments'), rows(col(sid, 'proposals'))]);
    return F.monthNumbers({ flags, payments, proposals, month: m, now });
  }
  const all = await rows(col(sid, 'claudeFlags').where('status', 'in', dismissed ? ['open', 'dismissed'] : ['open']));
  const since = now - DISMISSED_DAYS * DAY;
  const B = String(bp || '').toUpperCase(), N = String(no || '').toUpperCase();
  const list = all.filter((f) => f.status === 'open' || rules.toMs((f.dismissed || {}).at) >= since)
    .filter((f) => (!B || f.bp === B || (f.bps || []).includes(B)) && (!N || (f.target || {}).no === N))
    .sort((a, b) => (a.status === b.status ? (a.id < b.id ? 1 : -1) : a.status === 'open' ? -1 : 1));
  const ix = (await indexRef(sid).get()).data() || {};
  const day = rules.saDay(now);
  return { flags: list.map((f) => shown(f, !!admin.robot)), today: { made: Number((ix.days || {})[day] || 0), cap: F.CAP_DAY, refused: Number((ix.refused || {})[day] || 0), refusedCap: F.REFUSED_DAY } };
});

/* ---------------- a person dismisses one ---------------- */

/** Full admins (people): { id: 'F-…', why }. Never Claude (asAdmin refuses the robot here), never about the admin's own membership. */
export const adminFlagDismiss = onCall(async (req) => {
  const { sid, id, why } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^F-\d{4,6}$/.test(String(id || ''))) fail('Flag not found.');
  const w = F.dismissWhy(why);
  if (w.error) fail(w.error);
  const ref = flagRef(sid, id);
  const f = await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    const block = F.dismissBlock(cur);
    if (block) fail(block);
    // Every membership the flag is about (both payments of a doubles pair, every member with the same ID number), not only the first.
    for (const b of new Set([cur.bp, ...(cur.bps || [])].filter(Boolean))) notOwnBp(admin, b, 'a flag about it', 'dismiss');
    const ix = (await tx.get(indexRef(sid))).data() || {};
    const open = { ...(ix.open || {}) };
    if (open[cur.key] === cur.id) delete open[cur.key];
    const at = new Date();
    tx.update(ref, { status: 'dismissed', dismissed: { by: admin.name, byEmail: admin.email, at, why: w.why } });
    // The same thing is not flagged again for 30 days (addBlock).
    tx.set(indexRef(sid), { ...ix, open, dismissed: { ...quiet(ix.dismissed, at.getTime()), [cur.key]: at.getTime() } });
    log(sid, admin, 'Claude\'s flag dismissed', `${F.flagWords(cur)}. Why it was dismissed is on the flag`.slice(0, 500), tx);
    return cur;
  });
  return { ok: true, id: f.id };
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The member list stays on the server. Admin screens ask for what they show (a search, a list, counts, who owes a
// contribution) instead of downloading every member to the phone. One action, adminRoster, with an op for each need.
// Browsers cannot read the roster document itself (reads.js).
import * as rules from './rules.js';
import * as roster from './roster.js';
import * as ledger from './ledger.js';
import { onCall, HttpsError, db } from './core.js';
import { asAdmin } from './adminauth.js';
import { reconcile } from './reconcile.js';
import { membersOn } from './slipfacts.js';
import { moneyFigures } from './money.js';
import { savedParsed } from './stmthints.js';
import { STATEMENT_ID } from './banklines.js';

const MAX = 60, QUICK = 8, BRIEF = 200, CALLS = 30;

/** Registration fee overdue: the member is paused (the same rule as the admin screens). */
const paused = (e, now) => e.st === 'active' && e.fee !== 'paid' && e.fd > 0 && e.fd < now;
/** What a screen gets for one member: never the list of paid contributions, the credit or the join date. */
const pub = (e) => ({ bp: e.bp, g: e.g, n: e.n, s: e.s, c: e.c, st: e.st, fee: e.fee, fam: e.fam, nok: e.nok, hold: e.hold, fa: e.fa, fd: e.fd, ...(e.dm ? { dm: true } : {}) });
const paidCall = (e, id) => (e.pc || []).includes(id);

/** Find a member: the filters on the Find screen. */
const FILTERS = {
  fee: (e) => e.st === 'active' && e.fee !== 'paid',
  nofam: (e, now) => e.st === 'active' && !e.fam && !paused(e, now),
  paused,
  hold: (e, now) => !!e.hold && !paused(e, now),
  waiting: (e) => e.st === 'waiting',
  gA: (e) => e.g === 'A', gB: (e) => e.g === 'B', gC: (e) => e.g === 'C', gD: (e) => e.g === 'D',
};

/**
 * 2.124.0: the part of a search a member is in: 0 something is wrong (main member died, waiting list, joining fee not paid, on hold, no
 * family list), 1 all in order, 2 left. The same as the Find screen's groupOf (web/admin/memberstate.js; a unit test compares).
 */
export const partOf = (e) => (e.st === 'left' ? 2 : e.dm || e.st === 'waiting' || e.hold || (e.st === 'active' && (e.fee !== 'paid' || !e.fam)) ? 0 : 1);

async function load(sid) {
  const s = await db().doc(`societies/${sid}/stats/roster`).get();
  if (!s.exists) { await roster.rebuild(sid); return load(sid); } // first use after a migration
  return (s.data() || {}).list || [];
}
const text = (v, max = 100) => String(v == null ? '' : v).slice(0, max);

/**
 * The words typed match a member when every word starts one of the member's names, in any order: "Thandi Mokoena", "Mokoena Thandi", "T Mokoena" or a
 * bank reference such as "Zikizela N". Two words or more, and one of them longer than an initial. One rule for Find (2.127.0) and the quick search.
 */
function byWords(raw) {
  const words = raw.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (words.length < 2 || !words.some((w) => w.length > 2)) return () => false;
  return (e) => { const names = `${e.n} ${e.s}`.toLowerCase().split(/[^a-z]+/).filter(Boolean); return words.every((w) => names.some((t) => t.startsWith(w))); };
}

/**
 * Find: the words typed (BP number, names in any order, or 4+ digits of a cellphone) within a filter. all: every match by BP number (Excel).
 * 2.124.0: those who need something first, then all in order, then left, put in that order before the list is cut at 60, so nobody who needs
 * something is cut off behind someone who does not. parts: how many there are in each, only numbers.
 */
export function find(list, { q, filter, all }, now = Date.now()) {
  if (filter && !FILTERS[filter]) throw new HttpsError('invalid-argument', 'Unknown filter.');
  const s = text(q).trim().toLowerCase(), d = s.replace(/\D/g, ''), f = filter && FILTERS[filter], named = byWords(s);
  if (s.length < 2 && !f && !all) return { total: 0, list: [] };
  const pool = f ? list.filter((e) => f(e, now)) : list;
  const hits = s.length < 2 ? pool : pool.filter((e) => `${e.bp} ${e.n} ${e.s}`.toLowerCase().includes(s) || (d.length >= 4 && String(e.c || '').includes(d)) || named(e));
  if (all) return { total: hits.length, list: hits.map(pub) };
  const parts = [0, 1, 2].map((n) => hits.filter((e) => partOf(e) === n));
  return { total: hits.length, parts: parts.map((p) => p.length), list: parts.flat().slice(0, MAX).map(pub) };
}

/** Record proofs: active members by BP number (also "252"), name or surname either way round, or 6+ digits of a cellphone. */
export function quick(list, { q }) {
  const raw = text(q).trim(), norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, ''), n = norm(raw), digits = raw.replace(/\D/g, ''), named = byWords(raw);
  if (n.length < 2) return { list: [] };
  const hits = list.filter((e) => e.st === 'active' && (norm(e.bp).includes(n) || (digits.length >= 2 && e.bp.endsWith(digits.padStart(4, '0').slice(-4)))
    || norm(e.n + e.s).includes(n) || norm(e.s + e.n).includes(n) || (digits.length >= 6 && String(e.c || '').includes(digits)) || named(e)));
  return { list: hits.slice(0, QUICK).map(pub) };
}

/** The lists that were on Home (Find filters since 2.10.0): registration fee not paid, and no family list (paused members are counted under the fee). */
export function lists(list, { kind }, now = Date.now()) {
  const act = list.filter((e) => e.st === 'active');
  if (kind === 'reg') return { active: act.length, list: act.filter((e) => e.fee !== 'paid').map(pub) };
  if (kind === 'nofam') return { active: act.length, list: act.filter((e) => !e.fam && !paused(e, now)).map(pub) };
  throw new HttpsError('invalid-argument', 'Unknown list.');
}

/** A few members by BP number (names for a list of numbers, family list sizes, BP numbers on a statement). */
export function brief(list, { bps }) {
  const want = new Set((Array.isArray(bps) ? bps : []).slice(0, BRIEF).map((b) => text(b, 12)));
  return { list: list.filter((e) => want.has(e.bp)).map(pub) };
}

/** The numbers on Find (the filter counts; on Home before 2.10.0). Paused members are left out of "active" (they are in "all", which counts places taken). */
export function summary(list, society, now = Date.now()) {
  const all = list.filter((e) => e.st === 'active'), act = all.filter((e) => !paused(e, now));
  return { max: Number(society.maxMembers || 400), all: all.length, paused: all.length - act.length, active: act.length, waiting: list.filter((e) => e.st === 'waiting').length,
    fully: act.filter((e) => e.fa).length, fee: all.filter((e) => e.fee === 'paid').length, nofam: act.filter((e) => !e.fam).length, hold: act.filter((e) => e.hold).length };
}

/**
 * Who owes each contribution: active members who have paid the registration fee (while it is in use) and joined before it
 * was due. For each call: how many owe it, how many paid, how many members have paid it at all (money collected), and with
 * owing, who still has to pay (each with the open contributions asked about that they owe, oldest first). For a closed
 * call, who was kept owing at closing and still has not paid.
 */
export function calls(list, callDocs, society, { owing }) {
  const owesCall = (e, c) => !c.stopped && e.st === 'active' && (!rules.feeInUse(society) || e.fee === 'paid') && !(rules.joinBy(c) && e.j && e.j >= rules.joinBy(c));
  const openOldest = callDocs.filter((c) => c.open).sort((a, b) => rules.toMs(a.openedAt) - rules.toMs(b.openedAt));
  const liable = Object.fromEntries(callDocs.map((c) => [c.id, list.filter((e) => owesCall(e, c))]));
  const out = {};
  for (const c of callDocs) {
    const owe = liable[c.id].filter((e) => !paidCall(e, c.id));
    // open and openedMs (2.20.0): when collection ends for paying a family in parts (7 days after it opened, or closed).
    const r = { liable: liable[c.id].length, done: liable[c.id].length - owe.length, oweN: owe.length, collected: list.filter((e) => paidCall(e, c.id)).length,
      open: c.open !== false, openedMs: rules.toMs(c.openedAt), ...(c.stopped ? { stopped: true } : {}) }; // stopped (2.76.0): owed by nobody
    if (owing) {
      r.owe = owe.map((e) => ({ ...pub(e), owes: openOldest.filter((x) => !paidCall(e, x.id) && liable[x.id].some((y) => y.bp === e.bp)).map((x) => x.id) }));
      if (!c.open) {
        const byBp = new Map(list.map((e) => [e.bp, e]));
        r.kept = (c.keptOwing || []).map((bp) => byBp.get(bp) || { bp, n: '', s: '' }).filter((e) => !paidCall(e, c.id) && e.st !== 'left').map((e) => (e.st ? pub(e) : e));
      }
    }
    out[c.id] = r;
  }
  return { calls: out };
}

/** 2.78.0: To do's lines ("R75 · L-0123 · 12 still owe"): the contributions open now, each with its amount, in one call. */
async function openCalls(sid, list, society) {
  const docs = (await db().collection(`societies/${sid}/calls`).where('open', '==', true).get()).docs.map((s) => s.data());
  const out = calls(list, docs, society, {});
  for (const c of docs) out.calls[c.id].amount = c.amount;
  return out;
}

/** The records of these members and their payments waiting for a check: Map bp -> { m, waiting } (money is not in the roster). */
async function withPayments(sid, rows) {
  const bps = [...new Set(rows.map((e) => e.bp))];
  if (!bps.length) return new Map();
  const [snaps, pays] = await Promise.all([db().getAll(...bps.map((bp) => db().doc(`societies/${sid}/members/${bp}`))),
    db().collection(`societies/${sid}/payments`).where('status', '==', 'to-check').limit(ledger.LEDGER_MAX).get()]);
  const waiting = pays.docs.map((d) => d.data());
  return new Map(snaps.filter((s) => s.exists).map((s) => s.data()).map((m) => [m.bp, { m, waiting: waiting.filter((p) => p.bp === m.bp) }]));
}
/**
 * For the members who still have to pay an open contribution (Still to pay), what a reminder needs: owesCalls, everything they still
 * owe with the amounts (rules.owedCalls; 2.55.2: also what was kept owing from closed contributions), and sent (2.55.6): payments
 * waiting for a check pay this one, so nobody is asked to pay it again.
 */
async function addOwed(sid, society, out, callDocs) {
  const rows = Object.entries(out.calls).filter(([, r]) => r.open).flatMap(([id, r]) => (r.owe || []).map((e) => ({ id, e })));
  const by = await withPayments(sid, rows.map((x) => x.e)), open = callDocs.filter((c) => c.open);
  for (const { id, e } of rows) {
    const x = by.get(e.bp);
    if (!x) continue;
    e.owesCalls = rules.owedCalls(society, x.m, open, x.waiting);
    if (x.waiting.length && !e.owesCalls.some((c) => c.id === id)) e.sent = true;
  }
  return out;
}
/** 2.55.6: the same for the joining fee lists: left (still to pay) and sent (all of it waits for a check). */
async function addFee(sid, society, out) {
  if (!rules.feeInUse(society)) return out;
  const by = await withPayments(sid, out.list);
  for (const e of out.list) {
    const x = by.get(e.bp);
    if (!x) continue;
    e.left = (rules.owedItems(society, x.m, [], x.waiting).find((o) => o.no === 'REG') || { amount: 0 }).amount;
    if (x.waiting.length && !e.left) e.sent = true;
  }
  return out;
}

/** Record proofs: which member a slip is from, from the words read on the admin's phone (BP number, cellphone, names). */
export function slip(list, society, { text: words }) {
  const r = membersOn(text(words, 20000), list, society.name || '');
  const byBp = new Map(list.map((e) => [e.bp, e]));
  return { sure: r.sure, list: r.list.map((x) => { const e = byBp.get(x.bp) || {}; return { ...x, n: e.n || '', s: e.s || '', st: e.st || '' }; }) };
}

/** The statement as the phone read it (parseStatement), with only the fields the comparison uses. */
export function statement(p) {
  if (!p || !Array.isArray(p.lines) || p.lines.length > 5000) throw new HttpsError('invalid-argument', 'Could not read that statement.');
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0), orNull = (v) => (v == null ? null : num(v));
  return { opening: orNull(p.opening), closing: orNull(p.closing), from: text(p.from, 10), to: text(p.to, 10),
    issues: (Array.isArray(p.issues) ? p.issues : []).slice(0, 200).map((x) => text(x, 80)),
    lines: p.lines.map((l) => ({ d: text(l && l.d, 10), desc: text(l && l.desc, 200), in: num(l && l.in), out: num(l && l.out), fee: num(l && l.fee), bal: num(l && l.bal) })) };
}

/** 2.92.4: a saved statement's lines, in its order (stmthints.js savedParsed). Refused when its lines were not kept. */
async function saved(sid, id) {
  if (!STATEMENT_ID.test(String(id))) throw new HttpsError('invalid-argument', 'Unknown statement.');
  const rec = (await db().doc(`societies/${sid}/bankStatements/${id}`).get()).data();
  const keys = (rec && Array.isArray(rec.keys) ? rec.keys : []).slice(0, 5000), byKey = new Map();
  for (let i = 0; i < keys.length; i += 300) {
    const snaps = await db().getAll(...keys.slice(i, i + 300).map((k) => db().doc(`societies/${sid}/bankLines/${k}`)));
    snaps.forEach((s, j) => { if (s.exists) byKey.set(keys[i + j], s.data()); });
  }
  const parsed = savedParsed(rec, byKey);
  if (!parsed) throw new HttpsError('failed-precondition', 'The lines of this statement are not kept. Upload it again.');
  return parsed;
}

export const adminRoster = onCall(async (req) => {
  const { sid, op } = req.data || {};
  const d = req.data || {};
  const { society } = await asAdmin(req, sid, { full: op === 'reconcile', robot: true }); // every op only reads
  const list = await load(sid);
  switch (op) {
    case 'find': { const out = find(list, d); return d.filter === 'fee' || d.filter === 'paused' ? addFee(sid, society, out) : out; }
    case 'quick': return quick(list, d);
    case 'list': return lists(list, d);
    case 'brief': return brief(list, d);
    case 'summary': return summary(list, society);
    case 'calls': {
      if (d.open === true) return openCalls(sid, list, society);
      const ids = [...new Set((Array.isArray(d.ids) ? d.ids : []).map((x) => text(x, 20)))].slice(0, CALLS);
      const snaps = ids.length ? await db().getAll(...ids.map((id) => db().doc(`societies/${sid}/calls/${id}`))) : [];
      const docs = snaps.filter((s) => s.exists).map((s) => s.data()), out = calls(list, docs, society, d);
      return d.owing ? addOwed(sid, society, out, docs) : out;
    }
    case 'slip': return slip(list, society, d); // the words read from a slip on the admin's phone; not kept
    case 'reconcile': { // the statement's lines, read on the admin's phone; compared here and not kept
      // 2.92.4 (one statement, one list): or a saved statement (id), for This statement's Totals and Excel at any time.
      const parsed = d.id ? await saved(sid, d.id) : statement(d.parsed);
      const figures = await moneyFigures(sid, society);
      return { figures, result: reconcile({ parsed, figures, roster: list, coverFrom: figures.coverFrom || parsed.from }) };
    }
    default: throw new HttpsError('invalid-argument', 'Unknown request.');
  }
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.107.0 (WO-13), "Close a month": the lock of a closed statement. A statement whose two sides are R50 or less can be closed by two
// admins (adminclosemonth.js). From then on nothing that would change its pairing or either side is saved, until two admins re-open it:
// "This month is closed. Re-open it first (two admins)."
//
// One guard, for every write. It is not called by each action (one would be forgotten): the store itself calls it (store.js; index.ts gives
// it to the store), inside the same transaction as the write and on every try, with everything that is about to be saved. So a tie made at
// night by the app, a fix asked before the close and an action written next year all meet the same rule. The unit tests' store calls it too
// (tests/unit/memdb.mjs), and tests/unit/closewrites.test.mjs keeps the list of the files that write these records.
//
// What is kept for a closed statement:
//   bankStatements/{id}.closed   { by, byEmail, askedBy, askedByEmail, at, sides: { bankMore, appMore } (cents), fix }, or null
//   bankStatements/{id}.closes   every close and re-open, oldest first
//   stats/closedMonths           { list: [{ id, from, to, at, lock }] }: the statements closed now. Every guarded save reads it (one small read), so a
//                                save and a close at the same moment can never both go through: the later one is tried again.
//   monthLocks/{lock}            what the close holds, never changed after it is made: { id, from, to, keys, deps, sums, nos, waits, dated }
//     keys   its bank lines        deps   the deposits that are one of those lines (or would be: the id a deposit of that line has)
//     sums   the day and cents of its money in: a deposit typed by hand has no line key and is known by them (banklines.depositKeys)
//     nos    the payments, other money and joining fees groups on its lines, those on a row still to fix, and other money dated in it
//     waits  payments that wait for a check and only look like one of its lines (nothing ties them to it): they may be turned down or withdrawn,
//            never confirmed
//     dated  payments and money added by hand dated in it whose bank line is in another statement: they may not lose that line
//
// Statements overlap (3 Nov to 27 Dec, later 3 Nov to 31 Dec): a line is locked while any closed statement holds its key. A longer statement
// is saved and worked as always; only its lines that a closed one holds are locked.
//
// Never in the way of a family or of a member's support: paying a family (ledger payout), paying back credit (refund), deaths, holds, credit
// paying a contribution, and a new payment are not looked at. Confirming a waiting payment is refused only when it stands on a closed line.
// A payment confirmed later whose paid date is in a closed month is allowed; the nightly check then says that the month's numbers moved.
import * as ledger from './ledger.js';
import { db, ApiError } from './core.js';
import { same } from './same.js';
import { rands } from './banklines.js';
import { HAND_ID } from './pairwords.js';

export const CLOSED = 'This month is closed. Re-open it first (two admins).';
/** What to do, when a waiting payment cannot be confirmed because it stands on a line of a closed statement. */
export const CONFIRM_DO = 'Its bank line is in the closed month. Ask a super admin to re-open the month (Money, Bank and app); once a different admin approved that, confirm this payment.';
/** Statements kept in stats/statements (adminbankgap.js STATEMENTS): past it the oldest is left out of that list, closed or not. */
const LIST_MAX = 60;

export const indexPath = (sid) => `societies/${sid}/stats/closedMonths`;
export const lockPath = (sid, lock) => `societies/${sid}/monthLocks/${lock}`;
const PATH = /^societies\/([^/]+)\/(statementLines|bankLines|deposits|payments|ledger|others|bankOut|bankStatements|stats)\/([^/]+)$/;
/** The collections the guard looks at (tests/unit/closewrites.test.mjs keeps the files that write them). */
export const WATCHED = Object.freeze(['statementLines', 'bankLines', 'deposits', 'payments', 'ledger', 'others', 'bankOut', 'bankStatements']);

/** The fields of a payment that decide what it is on its line. Its slip, notes, checks, help and what it paid may always change. */
const PAY = ['status', 'amount', 'paidOn', 'method', 'topUpOf', 'joinGroup'];
const OTHER = ['status', 'amount', 'amountNow', 'day', 'dir', 'corrects', 'bankLine', 'reversedBy'];
const DEPOSIT = ['status', 'payNo', 'alsoPays', 'amount', 'date', 'lineKey', 'sameAs'];
/** All that may change on a closed bank line: a suggestion taken off it (it moves nothing, and an old one must be able to go). */
const LINE_FREE = ['suggest', 'suggestDismissed'];
/** Ledger entries that are never stopped: money to a family (and its bank fee), and credit paid back to a member who left. */
const FREE_KINDS = ['payout', 'refund'];

const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const list = (v) => (Array.isArray(v) ? v : []);

/* ---------------- which writes are looked at ---------------- */

/** The record a write is about, when the guard must look at it: { sid, coll, id, w }, or null. Before anything is read. */
function watched(w) {
  const m = PATH.exec(String((w && w.path) || ''));
  if (!m) return null;
  const [, sid, coll, id] = m, d = w.data || {}, x = { sid, coll, id, w };
  if (coll === 'stats') return id === 'statements' ? x : null;
  // A new payment waits for a check: it moves nothing yet. A change that touches none of these fields is a slip, a note, a hold, help.
  if (coll === 'payments') return w.op !== 'create' && (w.op === 'delete' || w.op === 'set' || PAY.some((k) => has(d, k))) ? x : null;
  if (coll === 'ledger') return FREE_KINDS.includes(d.kind) ? null : x;
  return x;
}
/** Does the guard have to look at any of these writes? (The store then saves them in a transaction.) */
export const touches = (writes) => (writes || []).some((w) => !!watched(w));

/** What a record will be after a write. */
function afterOf(before, w) {
  if (w.op === 'delete') return null;
  if (w.op === 'create' || w.op === 'set') return w.data || {};
  return { ...(before || {}), ...(w.data || {}) };
}

/* ---------------- the locks ---------------- */

/** The locks read by this server, by their id: a lock is never changed, so it is read once. */
const LOCKS = new Map();
const LOCKS_MAX = 100;
/** A lock with sets, to look things up in (pure). */
export const setsOf = (l) => ({ id: l.id, from: l.from, to: l.to, keys: new Set(list(l.keys)), deps: new Set(list(l.deps)), sums: new Set(list(l.sums)), nos: new Set(list(l.nos)), waits: new Set(list(l.waits)), dated: new Set(list(l.dated)) });
/** The locks of the closed statements in the index. read(paths): the records as saved, or null. */
async function locksOf(sid, closed, read) {
  const paths = closed.map((c) => lockPath(sid, c.lock)), need = paths.filter((p) => !LOCKS.has(p));
  const docs = need.length ? await read(need) : [];
  docs.forEach((d, i) => {
    // Never: the index and the lock are saved and taken away together. If it ever were, nothing is changed rather than let through.
    if (!d) throw new ApiError('failed-precondition', 'What a closed month holds could not be read, so nothing was changed. Ask a developer.');
    if (LOCKS.size >= LOCKS_MAX) LOCKS.delete(LOCKS.keys().next().value);
    LOCKS.set(need[i], setsOf(d));
  });
  return paths.map((p) => LOCKS.get(p));
}

/* ---------------- the rules ---------------- */

/** What was added or taken away between two lists. */
const moved = (a, b) => { const A = new Set(a), B = new Set(b); return { gone: a.filter((x) => !B.has(x)), come: b.filter((x) => !A.has(x)) }; };
const tieNos = (t) => (t ? [...list(t.payNos), t.pendingTopUp, t.joinGroup, t.other].filter(Boolean) : []);
const depNos = (d) => (d && d.status === 'assigned' ? [d.payNo, ...list(d.alsoPays)].filter(Boolean) : []);
const handOf = (l) => [l && l.handTie && l.handTie.entry].filter(Boolean).map((e) => String(e).replace(/^oth-(?=M-)/, '')); // 2.117.0: other money in by its M- number, as everywhere here
/** What a correction is paired with (paircorrection.js): payments, and since 2.108.0 the ledger entries of money added by hand. */
const pairOf = (o) => { const c = (o && o.corrects) || {}; return [...list(c.payNos), ...list(c.entries)]; };
const sumOf = (day, amount) => `${day}|${Math.round(Number(amount || 0) * 100)}`;

/**
 * Would these writes change a closed statement? Pure but for read(paths). locks: locksOf. Returns true at the first that would.
 * Which record it is decides first; what it was before is read only when that is not enough.
 */
async function changes(xs, writes, locks, read) {
  const key = (k) => !!k && locks.some((l) => l.keys.has(k)), dep = (id) => locks.some((l) => l.deps.has(id)), byDay = (d) => !!d && !d.lineKey && locks.some((l) => l.sums.has(sumOf(d.date, d.amount)));
  const no = (n) => !!n && locks.some((l) => l.nos.has(n)), dated = (n) => locks.some((l) => l.dated.has(n)), month = (d) => !!d && locks.some((l) => d >= l.from && d <= l.to);
  const S = `societies/${xs[0].sid}`;
  // A payment dated in the closed month whose line is in another statement may not lose that line, unless it is undone in the same save.
  const stays = async (n) => {
    const p = `${S}/payments/${n}`, w = writes.find((x) => x.path === p && has(x.data, 'status'));
    if (w) return w.data.status === 'confirmed';
    const [d] = await read([p]);
    return !!d && d.status === 'confirmed';
  };
  const pairing = async ({ gone, come }) => {
    if ([...gone, ...come].some(no)) return true;
    if ([...gone, ...come].some((n) => !/^P-/.test(n) && dated(n))) return true; // money added by hand, dated in it
    for (const n of gone.filter(dated)) if (await stays(n)) return true;
    return false;
  };
  for (const { coll, id, w } of xs) {
    const d = w.data || {}, before = async () => (await read([w.path]))[0], differs = (b, a, fields) => fields.some((k) => !same((b || {})[k] ?? null, (a || {})[k] ?? null));
    if (coll === 'statementLines') {
      const note = /^pay-(P-\d+)/.exec(id);
      if (key(id) || (note && (no(note[1]) || dated(note[1])))) return true;
      const b = await before();
      if (await pairing(moved(tieNos(b), tieNos(afterOf(b, w))))) return true;
    } else if (coll === 'bankLines') {
      const b = await before(), a = afterOf(b, w);
      if (key(id)) {
        if (!b || !a || a.suggest) { if (!same(b, a)) return true; }
        else if (differs(b, a, [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => !LINE_FREE.includes(k)))) return true;
      } else if (await pairing(moved(handOf(b), handOf(a)))) return true;
    } else if (coll === 'deposits') {
      const b = await before(), a = afterOf(b, w);
      // Its line's key, added to an old deposit that had none (adminBankKeys), says nothing new.
      const same1 = b && a && !b.lineKey ? { ...b, lineKey: a.lineKey } : b;
      if (dep(id) || key((b || {}).lineKey) || key((a || {}).lineKey) || (byDay(a) && [b, a].some((x) => x && ['assigned', 'set aside'].includes(x.status)))) { if (differs(same1, a, DEPOSIT)) return true; }
      else if (await pairing(moved(depNos(b), depNos(a)))) return true;
    } else if (coll === 'payments') {
      const b = await before(), a = afterOf(b, w);
      if (no(id) && differs(b, a, PAY)) return true;
      if (locks.some((l) => l.waits.has(id)) && (a || {}).status === 'confirmed' && (b || {}).status !== 'confirmed') return true;
      const g = [(b || {}).joinGroup, (a || {}).joinGroup];
      if ((g[0] || '') !== (g[1] || '') && (dated(id) || g.some(no))) return true;
    } else if (coll === 'ledger') {
      const lines = [d.line, ...list(d.lines)].filter(Boolean);
      if (no(d.ref) || lines.some(key) || no(String(d.reverses || '').replace(/^oth-/, ''))) return true;
      // A paid date moved into the closed month. Other money dated in it, with no bank line of its own to say that it is not this month's.
      if (d.kind === 'correction' ? month(d.day) : !['payment', 'cashFee', 'credit'].includes(d.kind) && !lines.length && month(d.day)) return true;
    } else if (coll === 'others') {
      if (w.op === 'create') { if (d.status === 'to-check' && month(d.day)) return true; continue; } // typed by hand; one booked from a line is told by its entry
      const b = await before(), a = afterOf(b, w), c = moved(pairOf(b), pairOf(a));
      if ((no(id) && differs(b, a, OTHER)) || [...c.gone, ...c.come].some((n) => no(n) || (HAND_ID.test(n) && dated(n)))) return true;
    } else if (coll === 'bankOut') {
      if (key(id)) { const b = await before(); if (differs(b, afterOf(b, w), ['booked'])) return true; }
    } else if (coll === 'bankStatements') {
      if (locks.some((l) => l.id === id)) return true;
    } else { // stats/statements: the balances of a closed statement
      const at = (x) => new Map(list((x || {}).list).map((s) => [`${s.from}_${s.to}`, s])), b = at(await before()), a = afterOf(null, w), now = at(a);
      if (locks.some((l) => b.has(l.id) && (now.has(l.id) ? !same(b.get(l.id), now.get(l.id)) : list(a.list).length < LIST_MAX))) return true;
    }
  }
  return false;
}

/**
 * The guard, called by the store with everything a save is about to write, as it will be stored: [{ op, path, data }]. read(paths) gives
 * records as saved (null when there is none) and is part of the save: if one of them changes meanwhile, the save is tried again. Throws
 * when a closed month would change. The close and the re-open themselves write stats/closedMonths: only they do (closewrites.test.mjs).
 */
export async function guard(writes, read) {
  const bySid = new Map();
  for (const w of writes) { const x = watched(w); if (x) bySid.set(x.sid, (bySid.get(x.sid) || []).concat([x])); }
  for (const [sid, xs] of bySid) {
    if (writes.some((w) => w.path === indexPath(sid))) continue;
    const [ix] = await read([indexPath(sid)]), closed = list(ix && ix.list);
    if (!closed.length) continue;
    if (!await changes(xs, writes, await locksOf(sid, closed, read), read)) continue;
    const now = await read(xs.filter((x) => x.coll === 'payments' && (x.w.data || {}).status === 'confirmed').map((x) => x.w.path));
    throw new ApiError('failed-precondition', now.some((p) => p && p.status === 'to-check') ? `${CLOSED} ${CONFIRM_DO}` : CLOSED);
  }
}
/** What the store is given (index.ts, tests/unit/memdb.mjs). */
export const closedGuard = Object.freeze({ touches, check: guard });

/* ---------------- the words, and did it move ---------------- */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (d) => `${Number(String(d).slice(8, 10))} ${MONTHS[Number(String(d).slice(5, 7)) - 1] || ''}`;
/** "3 Nov to 30 Nov" (pure); year: with the year at the end. */
export const span = (s, year = false) => `${short(s.from)} to ${short(s.to)}${year ? ` ${String(s.to).slice(0, 4)}` : ''}`;
export const sidesText = (x) => `the bank has ${rands(x.bankMore)} more, the app has ${rands(x.appMore)} more`;

/** Are the two sides 2 cents or more from what they were at the close (pure)? */
export const movedSides = (was, now) => ['bankMore', 'appMore'].some((k) => Math.abs(Number(was[k] || 0) - Number(now[k] || 0)) >= 2);

/* ---------------- what a close holds ---------------- */

/**
 * What the lock of a statement holds (pure), from the same records as Bank and app (adminbankgap.js bankNow). rec: bankStatements/{id};
 * gap: bankGap's answer for it (gap.linked: every number that stands with one of its lines, or on a row still to fix); depIds: the id a
 * deposit of each of its lines has (banklines.depositIds: Map(id => key)).
 */
export function lockOf({ rec, gap, data, depIds = new Map() }) {
  const keys = new Set(list(rec.keys)), nos = new Set(), waits = new Set(), deps = new Set(), dated = new Set(), sums = new Set();
  const inP = (d) => !!d && d >= rec.from && d <= rec.to;
  for (const [id, k] of depIds) if (keys.has(k)) deps.add(id);
  for (const l of data.lines) if (keys.has(l.key) && Number(l.in) > 0) sums.add(sumOf(l.d, l.in));
  for (const t of data.ties) if (keys.has(t.key)) tieNos(t).forEach((n) => nos.add(n));
  for (const d of data.deposits) if (keys.has(data.depKey.get(d.id))) { deps.add(d.id); depNos(d).forEach((n) => nos.add(n)); }
  for (const l of data.lines) if (keys.has(l.key)) handOf(l).forEach((n) => nos.add(n)); // 2.108.0: money added by hand, wherever it is dated
  const waiting = new Set(data.payments.filter((p) => p.status === 'to-check').map((p) => p.no));
  for (const n of list(gap && gap.linked)) if (!nos.has(n)) (waiting.has(n) ? waits : nos).add(n);
  for (const p of data.payments) if (p.joinGroup && nos.has(p.joinGroup)) nos.add(p.no);
  const all = ledger.withCorrections(data.entries || []).filter((e) => e && inP(e.day));
  for (const e of all) if (/^M-/.test(String(e.ref || ''))) nos.add(e.ref);
  for (const e of all) { const n = e.kind === 'payment' ? e.ref : e.kind === 'credit' ? e.id : ''; if (n && !nos.has(n)) dated.add(n); }
  return { id: rec.id, from: rec.from, to: rec.to, keys: [...keys], deps: [...deps], sums: [...sums], nos: [...nos].sort(), waits: [...waits].sort(), dated: [...dated].sort() };
}

/* ---------------- asked for a closed month ---------------- */

/** The kinds of fixes (fixes.js) that change a bank line, a payment on one or other money. Those for families and members' records are not here. */
export const LINE_FIXES = Object.freeze(['undoPayment', 'undoClosedPayment', 'undoCopies', 'reversePayment', 'restorePayment', 'paidDate', 'moveLine', 'bankRepair', 'bookOut', 'tieLines', 'tieBatch', 'joinFees', 'untieHand', 'joinHand', 'otherCorrect', 'undoOther']);
/** What a fix or a proposal says besides what it changes: a reason, and the payment an undone one is a copy of. */
const ASIDE = ['reason', 'why', 'note', 'noLineWhy', 'summary', 'pair', 'memberWhy', 'partBefore', 'before'];
/** The bank lines, payments, other money and (2.108.0) money added by hand a fix's data or a proposal's slots are about (pure). */
export function namedIn(v) {
  if (typeof v === 'string') {
    const row = v.split('|'), s = row[1] === 'undo' ? row.slice(0, 3).join('|') : v; // bankrepair.js rowKey: the last part is what it is a copy of
    return s.match(/(?<![A-Za-z0-9])(?:L[0-9a-f]{16}|(?:P|M|JF)-\d{4,6}|crd-BP-\d{3,6}-\d{10,14})/g) || [];
  }
  if (Array.isArray(v)) return [...new Set(v.flatMap(namedIn))];
  return v && typeof v === 'object' ? [...new Set(Object.entries(v).filter(([k]) => !ASIDE.includes(k)).flatMap(([, x]) => namedIn(x)))] : [];
}
/** Is one of these in this lock (setsOf)? Money added by hand is, also when it is only dated in it: the guard refuses that too. */
export const holdsAny = (lock, names) => names.some((x) => lock.keys.has(x) || lock.nos.has(x) || (HAND_ID.test(x) && lock.dated.has(x)));

/** The locks of the statements closed now, with sets (outside a save: for what is shown and asked). */
export async function closedLocks(sid) {
  const read = async (paths) => (await db().getAll(...paths.map((p) => db().doc(p)))).map((s) => (s.exists ? s.data() : null));
  const [ix] = await read([indexPath(sid)]), closed = list(ix && ix.list);
  return closed.length ? locksOf(sid, closed, read) : [];
}
/** Every bank line a closed statement holds: what the app does by itself (its ties, the cash deposit fees) leaves them alone. */
export const closedKeys = async (sid) => new Set((await closedLocks(sid)).flatMap((l) => [...l.keys]));
/** Fail when what is asked is in a closed month. A courtesy, so nothing is asked that cannot be made: the guard above is the rule. */
export async function askedClosed(sid, v) {
  const names = namedIn(v);
  if (names.length && (await closedLocks(sid)).some((l) => holdsAny(l, names))) throw new ApiError('failed-precondition', CLOSED);
}

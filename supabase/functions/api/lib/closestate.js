// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.107.0 (WO-13), "Close a month": may this statement be closed now, and what the page says about it (Money > Bank and app). The two sides
// come from the function the page itself uses (adminbankgap.js gapOn), never from a second sum. The lock is closemonth.js; the two calls and
// the two fixes are in adminclosemonth.js.
import { db } from './core.js';
import * as ledger from './ledger.js';
import { depositIds, rands } from './banklines.js';
import { today } from './waiting.js';
import { STATEMENT_GAP } from './nightcheck.js';
import { WAITING, isExpired } from './proposals.js';
import { approveBlock } from './fixes.js';
import { aloneOn } from './alone.js';
import { LINE_FIXES, closedLocks, holdsAny, lockOf, movedSides, namedIn, setsOf, span } from './closemonth.js';

export const CLOSE = 'closeMonth', REOPEN = 'reopenMonth';
/** The most each side may be, in cents: the nightly check's own figure. */
export const MOST = STATEMENT_GAP * 100;
const S = (sid) => `societies/${sid}`;

/**
 * What stops a close, in plain words, or '' (pure). gap: gapOn's answer; rec: bankStatements/{id}; lines: every saved bank line; waits: how
 * many changes to this statement wait for approval (null: not looked at yet); day: today in South Africa. The statement's last day must be over: money
 * can still come in on it, and would move the closed month.
 */
export function closeBlock({ gap, rec, lines, waits = null, day = today() }) {
  if (!gap) return 'That statement is not saved.';
  if (rec && rec.closed) return 'This month is closed already.';
  const saved = new Set(lines.map((l) => l.key));
  if (!rec || !(rec.keys || []).length || rec.keys.some((k) => !saved.has(k))) return 'It cannot be closed yet: the lines of this statement were not kept. Upload it again first.';
  if (gap.groups.some((g) => g.id === 'notSaved')) return 'It cannot be closed yet: the opening balance and the lines of this statement do not add up to its closing balance. Upload it again first.';
  const { bankMore, appMore } = gap.sides;
  if (bankMore > MOST || appMore > MOST) return `It cannot be closed yet: ${rands(bankMore)} and ${rands(appMore)} must each be R${STATEMENT_GAP} or less.`;
  if (rec.to >= day) return 'It cannot be closed yet: its last day is not over, so more money can still come in. Close it from tomorrow.';
  if (waits) return `It cannot be closed yet: ${waits} ${waits === 1 ? 'change to this month still waits' : 'changes to this month still wait'} for approval. Approve ${waits === 1 ? 'it' : 'them'} or turn ${waits === 1 ? 'it' : 'them'} down first (To do, Approvals).`;
  return '';
}

/** What a close of this statement would hold now (closemonth.js lockOf). data: adminbankgap.js bankNow. */
export async function lockNow({ rec, gap, data }) {
  const keys = new Set(rec.keys || []);
  return lockOf({ rec, gap, data, depIds: await depositIds(data.lines.filter((l) => keys.has(l.key))) });
}
/** How many fixes and proposals that change a line, a payment or other money of this statement still wait for an admin. */
export async function waitingOn(sid, lock) {
  const l = setsOf(lock), col = (c) => db().collection(`${S(sid)}/${c}`);
  const [fixes, props] = await Promise.all([col('fixes').where('status', 'in', ['to-check', 'running']).limit(ledger.LEDGER_MAX).get(), col('proposals').where('status', 'in', [...WAITING, 'running']).limit(ledger.LEDGER_MAX).get()]);
  return fixes.docs.map((d) => d.data()).filter((f) => LINE_FIXES.includes(f.kind) && holdsAny(l, namedIn(f.data))).length
    + props.docs.map((d) => d.data()).filter((p) => !isExpired(p) && holdsAny(l, namedIn((p.slots || []).length ? p.slots : [p.payNo || '']))).length;
}
/** Everything about closing one statement now: { block, gap, rec, lock }. now: bankNow; gapOn: adminbankgap.js; had: its answer, when the page just worked it out from the same records. */
export async function closeFacts(sid, now, gapOn, id, had = null) {
  const s = now.list.find((x) => `${x.from}_${x.to}` === id), rec = now.recs.find((r) => r.id === id) || null, gap = had || (s ? gapOn(now.data, s, rec) : null);
  let block = closeBlock({ gap, rec, lines: now.data.lines }), lock = null;
  if (!block) { lock = await lockNow({ rec, gap, data: now.data }); block = closeBlock({ gap, rec, lines: now.data.lines, waits: await waitingOn(sid, lock) }); }
  return { block, gap, rec, lock };
}

/**
 * What the page says about closing the statement it shows: { state: 'open' | 'closed', why (what stops it, '' when nothing does), may (this admin
 * may ask to close it, or to re-open it), wait: { no, kind, by, at, mine, may } (an ask that waits, and may this admin approve it), closed: { at, by,
 * askedBy, sides }, moved (the sides are not what they were at the close), alone (suggest switching "Super admin confirms alone" off) }.
 * Claude is told only whether the statement is closed: it never closes or re-opens one.
 */
export async function closeState(sid, admin, society, now, gapOn, id, gap) {
  const rec = now.recs.find((r) => r.id === id) || null, c = rec && rec.closed;
  if (admin.robot) return { state: c ? 'closed' : 'open' };
  const kind = c ? REOPEN : CLOSE;
  const f = (await db().collection(`${S(sid)}/fixes`).where('key', '==', `${kind}:${id}`).limit(50).get()).docs.map((d) => d.data()).find((x) => ['to-check', 'running'].includes(x.status));
  const wait = f ? { no: f.no, kind, by: f.askedBy || '', at: f.at || null, mine: f.askedByEmail === admin.email, may: !approveBlock(f, admin), reason: f.reason || '' } : null;
  if (!c) { const why = (await closeFacts(sid, now, gapOn, id, gap)).block; return { state: 'open', why, may: !!admin.super && !why && !wait, wait }; }
  // Two closes in a row: the two newest statements are both closed. While one super admin can still confirm alone, say that it may be time to switch
  // that off. The app never switches it itself (adminsuper.js adminSetSuperAlone: only a super admin does).
  const two = now.list.slice(0, 2).map((s) => now.recs.find((r) => r.id === `${s.from}_${s.to}`));
  return { state: 'closed', why: '', may: !!admin.super && !wait, wait, closed: { at: c.at, by: c.by || '', askedBy: c.askedBy || '', sides: c.sides }, moved: !!gap && movedSides(c.sides, gap.sides),
    alone: !!admin.super && aloneOn(society) && two.length === 2 && two.every((r) => r && r.closed) };
}
/** The rows and matches that a closed statement holds are marked (shut: its dates), so the page shows no buttons on them. g: forScreen's answer, changed in place. */
export async function markShut(sid, g) {
  const locks = await closedLocks(sid);
  if (!locks.length) return g;
  // On the closed statement itself also the payments dated in it whose bank line is in another one.
  const mark = (x, names) => { const l = locks.find((y) => holdsAny(y, names) || (y.id === g.id && names.some((n) => y.dated.has(n)))); return l ? { ...x, shut: span(l, true) } : x; };
  g.groups = g.groups.map((y) => ({ ...y, rows: y.rows.map((r) => mark(r, [...r.keys, ...(r.refs || [])])) }));
  if (g.byApp) g.byApp = { ...g.byApp, rows: g.byApp.rows.map((r) => mark(r, [...r.keys, ...(r.refs || [])])) };
  g.ties = g.ties.map((t) => mark(t, [...t.keys, ...t.payNos]));
  return g;
}

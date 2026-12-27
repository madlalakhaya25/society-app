// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-14), "Check first" for a member on hold: before an admin asks them for money, does the app perhaps have it already? Two
// signs, both facts the app already works out elsewhere:
//   a bank line in a saved statement names this member and is not recorded (Bank and app, "In the bank, member known, not recorded");
//   a payment of theirs was undone in the last 30 days, and a contribution it had paid is still owed.
// For full admins only: members never see it, and it changes nothing (no hold is lifted by it: recording the money does that, as always).
// One answer for everyone on hold, from the records Bank and app keeps in memory while nothing changed (adminbankgap.js bankNow), so no
// member page reads whole collections of its own. Numbers only: no name and no words of a bank line.
import { onCall } from './core.js';
import { asAdmin } from './adminauth.js';
import { bankNow, gapOn } from './adminbankgap.js';
import { isOwnBp } from './alone.js';
import { saDay, toMs } from './rules.js';

/** An undone payment counts for this many days, and the lines of this many of the newest statements are looked at. */
export const UNDONE_DAYS = 30, STATEMENTS = 3;
const DAY = 864e5;

/** Is this contribution (or the joining fee, REG) still owed by the member? One that was stopped is not. */
const stillOwed = (m, id) => (id === 'REG' ? (m.regFee || {}).status !== 'paid' : !(m.calls || {})[id] && !(m.callStops || []).some((x) => x && x.callId === id));

/**
 * The signs for each member on hold (pure): Map(bp => { lines: [{ d, amount (cents) }], undone: [{ no, amount (rand), day }] }), newest first.
 * gaps: bankgap.js's answers for the statements. A line in two overlapping statements is counted once.
 */
export function cluesOf({ members, payments }, gaps, now = Date.now()) {
  const held = new Map((members || []).filter((m) => m && m.onHold && !m.mainDeceasedAt && m.status === 'active').map((m) => [m.bp, m])), out = new Map(), seen = new Set();
  const at = (bp) => { if (!out.has(bp)) out.set(bp, { lines: [], undone: [] }); return out.get(bp); };
  for (const g of gaps || []) for (const x of ((g.groups || []).find((y) => y.id === 'unrecorded') || { rows: [] }).rows) {
    const key = x.keys.join('+');
    if (!held.has(x.bp) || seen.has(key) || !(x.amount > 0)) continue;
    seen.add(key); at(x.bp).lines.push({ d: x.d, amount: x.amount });
  }
  for (const p of payments || []) {
    const m = held.get(p.bp), ms = toMs(p.undoneAt);
    if (!m || p.status !== 'undone' || !ms || now - ms > UNDONE_DAYS * DAY || !(p.undoOwes || []).some((id) => stillOwed(m, id))) continue;
    at(p.bp).undone.push({ no: p.no, amount: Number(p.amount || 0), day: saDay(ms) });
  }
  for (const c of out.values()) { c.lines.sort((a, b) => (a.d < b.d ? 1 : -1)); c.undone.sort((a, b) => (a.day < b.day ? 1 : -1)); }
  return out;
}

/** Full admins: { list: [{ bp, lines, undone }] }, only members on hold with a sign, never the admin's own membership. */
export const adminHoldClues = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const bank = await bankNow(sid, society), now = Date.now(), day = saDay(now);
  if (!bank.clues || bank.clues.day !== day) {
    const gaps = bank.list.slice(0, STATEMENTS).map((s) => gapOn(bank.data, s, bank.recs.find((x) => x.id === `${s.from}_${s.to}`)));
    bank.clues = { day, of: cluesOf(bank.data, gaps, now) };
  }
  return { list: [...bank.clues.of].filter(([bp]) => !isOwnBp(admin, bp)).map(([bp, c]) => ({ bp, ...c })) };
});

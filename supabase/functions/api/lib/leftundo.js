// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// "Marked as left by mistake" (the owner, 23 December 2026): two full admins undo our own mistake, and it counts as if the member never
// left. No new 30 days, a death in between is treated as any other, and what they owed stays owed. A member who really left and came
// back still waits 30 days ("Bring back", adminmembers.js).
//   adminLeftUndo { bp, reason }   ask a different full admin (nothing changes yet); fixes.js makes it when that admin approves
// It works while the member is marked as left, and after "Bring back" was used for the same mistake (the last time they left).
// What changes on the member (withMember, so the roster follows):
//   status, leftAt, leftReason     active again, or the last entry of pastLeaving goes, with the 30 days it started (rejoinedAt, backAt)
//   leftByMistake                  [{ leftAt, reason, backAt?, undoneAt, by, why }]: the record, for admins only
//   what they could not pay        a contribution whose time to pay ended after the wrong mark, or had not ended: they could not see it,
//                                  so they get the normal days to pay from the day they are back (this undo, or "Bring back"); a hold
//                                  for it before those days ended does not count (kept, marked void)
// A contribution that was already late before the mark stays late, and a hold from before the mark stays.
import * as codes from './codes.js';
import * as rules from './rules.js';
import * as waiting from './waiting.js';
import * as ledger from './ledger.js';
import { personKey } from './names.js';
import { onCall, fail, db } from './core.js';
import { asAdmin, log, withMember, notOwnBp } from './adminauth.js';
import { registerFix, askFix, fixOnce } from './fixes.js';

const ms = rules.toMs, full = (m) => `${m.name || ''} ${m.surname || ''}`.trim();
const rowsOf = async (q) => (await q.limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());

/** The wrong mark that can be undone: { leftAt, reason, backAt } (backAt: null while they are still marked as left), or null. */
export function lastLeft(m) {
  if (m.status === 'left') return { leftAt: m.leftAt || null, reason: m.leftReason || '', backAt: null };
  const x = (m.pastLeaving || []).slice(-1)[0];
  return m.status === 'active' && x && x.backAt ? { leftAt: x.leftAt || null, reason: x.reason || '', backAt: x.backAt } : null;
}
/** What stops it, in plain words, or ''. members: every member (nobody ends up with two BP numbers). */
export function leftBlock(m, members = []) {
  const x = lastLeft(m);
  if (!x) return 'This member was not marked as left.';
  if (!ms(x.leftAt)) return 'The day they were marked as left was not kept, so this cannot be undone here. Use Bring back.';
  if (m.refund && !m.refund.paidAt) return 'A refund of their credit is filled in but not paid. Pay it, or ask a developer to cancel it, first.';
  const cell = codes.normCell(m.cell), twin = x.backAt ? null : members.find((o) => o.bp !== m.bp && o.status !== 'left'
    && ((m.idHash && o.idHash === m.idHash) || personKey(full(o)) === personKey(full(m)) || (cell && codes.normCell(o.cell) === cell && waiting.samePerson(full(o), full(m)))));
  return twin ? `${full(m)} is on ${twin.bp} now, and nobody can have two BP numbers.` : '';
}

/**
 * Make it as if they never left. Changes m. calls: all contributions. Returns { missed: [ids they have new days to pay], until }.
 */
export function undoLeft(m, calls, society, by, why, now = new Date()) {
  const x = lastLeft(m), left = ms(x.leftAt), end = ms(x.backAt) || now.getTime(), until = new Date(end + rules.PAY_MS);
  const byId = Object.fromEntries((calls || []).map((c) => [c.id, c]));
  // Closed while they were marked as left: owed, as "Bring back" does it (worked out before anything changes).
  if (!x.backAt) for (const c of rules.missedWhileAway(m, calls, society)) {
    m.arrears = { ...(m.arrears || {}), [c.id]: { amount: Number(c.amount || society.levy || 0), person: c.person || '', openedAt: c.openedAt || null, due: c.due || null, closedAt: c.closedAt || null, whileAway: true } };
  }
  m.leftByMistake = (m.leftByMistake || []).concat([{ leftAt: x.leftAt, reason: x.reason, ...(x.backAt ? { backAt: x.backAt } : {}), undoneAt: now, by, why }]).slice(-10);
  if (x.backAt) {
    const same = (v) => ms(v) === ms(x.backAt);
    m.pastLeaving = m.pastLeaving.slice(0, -1);
    const before = m.pastLeaving.slice(-1)[0];
    if (!m.pastLeaving.length) delete m.pastLeaving;
    if (before && before.backAt) m.rejoinedAt = before.backAt; else delete m.rejoinedAt;
    // The 30 days this return started go; an earlier real return keeps its own.
    const noBack = (p) => {
      if (!p || !same(p.backAt)) return p;
      const { backAt, backWas, ...y } = p, [prev, ...older] = backWas || [];
      return prev ? { ...y, backAt: prev, ...(older.length ? { backWas: older } : {}) } : y;
    };
    for (const k of ['family', 'removed']) if (Array.isArray(m[k])) m[k] = m[k].map(noBack);
    if (Array.isArray(m.pastMain)) m.pastMain = m.pastMain.map((p) => (p && p.kin ? { ...p, kin: noBack(p.kin) } : p));
  } else { delete m.leftAt; delete m.leftReason; m.status = 'active'; }

  // Not theirs to pay in time: open for payment at some moment while they were marked as left.
  const could = (id) => { const c = byId[id]; return !!c && rules.memberDue(m, c) >= left && ms(c.openedAt) <= end; };
  const ours = (h) => ms(h && h.since) >= left && rules.holdIds(h).length > 0 && rules.holdIds(h).every(could);
  // Paid later than those days: on hold from their end, not from the day the app put it on.
  const fair = (h) => (ms(h.until) > until.getTime() ? { ...h, since: until, leftMistake: true } : { ...h, void: true, leftMistake: true });
  if (Array.isArray(m.holds)) m.holds = m.holds.map((h) => (h && !h.void && ours(h) && ms(h.since) < until.getTime() ? fair(h) : h));
  if (m.onHold && ours(m.onHold)) rules.endHold(m, 'left-mistake', now);
  const missed = [], paid = m.calls || {};
  for (const [id, a] of Object.entries(m.arrears || {})) {
    if (paid[id] || !byId[id] || ms(a.extraUntil) > until.getTime()) continue;
    if (could(id)) { m.arrears[id] = { ...a, extraUntil: until }; missed.push(id); }
    // Late before the mark already: the normal hold, from its own due time (rules.arrearsHold), as if they never left.
    else if (a.whileAway && !a.extraUntil && rules.callDue(byId[id])) m.arrears[id] = { ...a, extraUntil: new Date(rules.callDue(byId[id])) };
  }
  const owes = !(rules.feeInUse(society) && !rules.regPaid(m));
  for (const c of calls || []) {
    if (!c.open || !owes || paid[c.id] || !could(c.id) || !rules.joinedInTime(m, c) || rules.memberDue(m, c) >= until.getTime()) continue;
    m.extra = { ...(m.extra || {}), [c.id]: { until, days: rules.PAY_DAYS, reason: 'Marked as left by mistake', askedBy: by, givenBy: by, at: now } };
    missed.push(c.id);
  }
  return { missed: missed.sort(), until };
}

async function run(sid, admin, { bp, leftAt, backAt, why }) {
  const [members, calls, soc] = await Promise.all([rowsOf(db().collection(`societies/${sid}/members`)), rowsOf(db().collection(`societies/${sid}/calls`)), db().doc(`societies/${sid}`).get()]);
  const society = soc.data() || {}, now = new Date();
  const out = await withMember(sid, bp, async (m, tx) => {
    const x = lastLeft(m);
    if (!x || ms(x.leftAt) !== leftAt || ms(x.backAt) !== backAt) fail('This member changed after this was asked. Turn this down, and ask again if it is still needed.');
    const block = leftBlock(m, members); if (block) fail(block);
    if (m.status === 'left') {
      const r = (await tx.get(db().doc(`societies/${sid}/stats/roster`))).data();
      if (((r && r.list) || []).filter((e) => e.st === 'active').length >= Number(society.maxMembers || 400)) fail('The main list is full.');
    }
    const r = undoLeft(m, calls, society, admin.name, why, now);
    // The hold check looks at a contribution closed long ago only while this says so (adminmembers.js holdWorkToDo).
    tx.set(db().doc(`societies/${sid}/private/leftundo`), { until: new Date(Math.max(r.until.getTime(), now.getTime()) + rules.PAY_MS) });
    fixOnce(tx, sid, admin);
    log(sid, admin, 'Undid a wrong "Mark as left"', `${bp}: marked as left on ${rules.saDay(ms(x.leftAt))} by mistake (${why}). Counts as if they never left${r.missed.length ? `; ${r.missed.join(', ')} to pay by ${rules.saDay(r.until.getTime())}` : ''}`, tx);
    return r;
  });
  return { ok: true, bp, missed: out.missed };
}
registerFix('leftUndo', { label: 'Marked as left by mistake', run: (sid, admin, society, d) => run(sid, admin, d) });

export const adminLeftUndo = onCall(async (req) => {
  const { sid, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const bp = codes.normBp((req.data || {}).bp);
  const m = (await db().doc(`societies/${sid}/members/${bp}`).get()).data();
  if (!m) fail('Member not found.');
  notOwnBp(admin, bp, 'this');
  const block = leftBlock(m, await rowsOf(db().collection(`societies/${sid}/members`)));
  if (block) fail(block);
  const x = lastLeft(m), why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  return askFix(sid, admin, { kind: 'leftUndo', bp, key: bp, reason: why, summary: `${bp}: marked as left on ${rules.saDay(ms(x.leftAt))} by mistake, so it counts as if they never left`,
    data: { bp, leftAt: ms(x.leftAt), backAt: ms(x.backAt), why, name: full(m), was: x.reason } });
});

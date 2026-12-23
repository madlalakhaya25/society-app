// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The roster: one small document per society listing every member's key facts.
// Admin screens read it once (1 read) instead of reading 400 member documents.
import * as rules from './rules.js';
import { db } from './core.js';
import * as ledger from './ledger.js';

/** Messaging group: set by the old app (A to D), otherwise worked out from the BP number as the old app did. */
const groupOf = (m) => (m.invite && m.invite.group) || (Number(String(m.bp).slice(3)) <= 92 ? 'A' : Number(String(m.bp).slice(3)) <= 184 ? 'B' : 'C');

/** Compact roster entry for one member. */
function entry(m) {
  const fam = (m.family || []).filter((p) => !p.deceasedAt);
  return {
    bp: m.bp, g: groupOf(m), n: m.name || '', s: m.surname || '', c: m.cell || '', st: m.status || 'active',
    fee: rules.regPaid(m) ? 'paid' : 'unpaid',
    fam: fam.length, nok: fam.some((p) => p.role === 'next-of-kin'),
    hold: !!(m.onHold && m.onHold.since), pc: Object.keys(m.calls || {}), cr: Number(m.credit || 0),
    fa: rules.fullyActive(m), j: rules.toMs(m.joinedAt) || 0,
    fd: rules.regPaid(m) ? 0 : rules.toMs((m.regFee || {}).due) || 0,
    ...(m.mainDeceasedAt ? { dm: true } : {}), // the main member died and nobody took over yet: no reminder in their name
  };
}

/** Put one member's entry into the roster inside a transaction (call after writing the member). */
function put(tx, sid, rosterData, member) {
  const ref = db().doc(`societies/${sid}/stats/roster`);
  const list = ((rosterData && rosterData.list) || []).filter((e) => e.bp !== member.bp);
  list.push(entry(member));
  list.sort((a, b) => (a.bp < b.bp ? -1 : 1));
  tx.set(ref, { list, updatedAt: new Date() });
  tx.set(db().doc(`societies/${sid}`), { counts: counts(list) }, { merge: true });
}
/** Totals members may see on their home page (no names, no money). */
function counts(list) {
  const act = list.filter((e) => e.st === 'active');
  return { active: act.length, fullyActive: act.filter((e) => e.fa).length, waiting: list.filter((e) => e.st === 'waiting').length, at: new Date() };
}

/** Rebuild the whole roster from member documents (repair tool; about one read per member). */
async function rebuild(sid) {
  const snap = await db().collection(`societies/${sid}/members`).limit(ledger.LEDGER_MAX).get();
  const list = snap.docs.map((d) => entry(d.data())).sort((a, b) => (a.bp < b.bp ? -1 : 1));
  await db().doc(`societies/${sid}/stats/roster`).set({ list, updatedAt: new Date() });
  await db().doc(`societies/${sid}`).set({ counts: counts(list) }, { merge: true });
  return list.length;
}

/** Home-screen figures from the roster. */
function summary(list, society) {
  const active = list.filter((e) => e.st === 'active');
  return {
    max: Number(society.maxMembers || 400),
    active: active.length,
    waiting: list.filter((e) => e.st === 'waiting').length,
    left: list.filter((e) => e.st === 'left').length,
    fullyActive: active.filter((e) => e.fa).length,
    feePaid: active.filter((e) => e.fee === 'paid').length,
    feeUnpaid: active.filter((e) => e.fee !== 'paid').length,
    noFamily: active.filter((e) => !e.fam).length,
    onHold: active.filter((e) => e.hold).length,
  };
}

export { entry, put, rebuild, summary, groupOf };

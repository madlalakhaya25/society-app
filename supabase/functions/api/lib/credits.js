// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.30.0, the money safety release: every change to a member's credit (money paid ahead) is kept for good.
// Before 2.30.0 only the last 20 lines were kept on the member (member.creditLog), so the money figures lost older ones.
// Now each line is also its own document, saved in the same transaction as the member (adminauth withMember):
//   societies/{sid}/credits/{id}   { id, bp, amount, reason, ref, by, at, balance, callId?, payNo? }
// The member keeps the last 20 lines for the pages. The money figures read the full history (fullCredit): the documents, and any
// line on the member that is not a document yet (lines from before 2.30.0), so nothing needs to be run first.
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { db } from './core.js';
import { rand } from './fmt.js'; // amounts as on every page ("R1,500")

const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
/** Lines are written 100 at a time (the repair). */
export const BATCH = 100;
export const creditsCol = (sid) => db().collection(`societies/${sid}/credits`);
export const creditRef = (sid, id) => db().doc(`societies/${sid}/credits/${id}`);

/** The same line, wherever it is kept: when, how much, why (a line on the member and its document give the same key). */
export const lineKey = (e) => `${rules.whenMs(e && e.at) || 0}|${r2(e && e.amount)}|${String((e && e.reason) || '')}`;
/** A short, stable fingerprint of a line (FNV-1a), so a line from before 2.30.0 copied twice is the same document. */
function fnv(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
/** The document id of a line: the member, the time, and the line's fingerprint (n: a second line in the same moment). */
export const lineId = (bp, e, n = 0) => `${bp}-${rules.whenMs(e.at) || 0}-${fnv(lineKey(e))}${n ? '-' + n : ''}`;

/** The contribution and payment a line is about, when its words say (for finding them later). */
function about(e) {
  const why = String(e.reason || ''), ref = String(e.ref || '');
  const call = /^Used for (L-\d+)$/.exec(why) || /^(L-\d+) (?:owed again|was stopped)/.exec(why);
  const pay = /^P-\d+$/.test(ref) ? ref : (/\((?:more than due on )?(P-\d+)\)/.exec(why) || [])[1] || '';
  return { ...(call ? { callId: call[1] } : {}), ...(pay ? { payNo: pay } : {}) };
}
/**
 * 2.38.0: a line added by a repair says so on its document too (usedline.js: which repair, who asked, who approved, when), and
 * approx when its time is the contribution's opening time.
 */
function repaired(e) {
  if (!e.repair) return {};
  const when = rules.whenMs(e.repairedAt);
  return { repair: String(e.repair).slice(0, 60), repairedBy: String(e.repairedBy || '').slice(0, 80), approvedBy: String(e.approvedBy || '').slice(0, 80),
    ...(when ? { repairedAt: new Date(when) } : {}), ...(e.approx ? { approx: true } : {}) };
}
/** The document for a line. */
export function lineDoc(bp, e, id, more = {}) {
  const at = rules.whenMs(e.at) ? new Date(rules.whenMs(e.at)) : new Date();
  return { id, bp, amount: r2(e.amount), reason: String(e.reason || '').slice(0, 160), ref: String(e.ref || ''), by: String(e.by || ''), at,
    ...(e.balance != null ? { balance: r2(e.balance) } : {}), ...about(e), ...repaired(e), ...more };
}

/**
 * In the member's transaction, after the change (adminauth withMember): every line creditNote added becomes its own document
 * (created: never written twice). The first time a member's credit changes after 2.30.0, the lines already on the member are
 * copied too (the same id for the same line, so copying again changes nothing), also any the new lines pushed off the 20;
 * member.creditKept says it was done. Changes member.
 */
export function saveCreditMoves(tx, sid, member) {
  const moves = rules.creditMoves(member);
  if (!moves.length) return 0;
  const fresh = new Set(moves.map(lineKey));
  if (!member.creditKept) {
    for (const e of rules.creditBefore(member)) {
      if (fresh.has(lineKey(e))) continue;
      const id = lineId(member.bp, e);
      tx.set(creditRef(sid, id), lineDoc(member.bp, e, id, { copied: true }));
    }
    member.creditKept = true;
  }
  const seen = {};
  moves.forEach((e) => {
    const k = lineKey(e), n = seen[k] || 0;
    seen[k] = n + 1;
    const id = lineId(member.bp, e, n);
    tx.create(creditRef(sid, id), lineDoc(member.bp, e, id));
  });
  return moves.length;
}

/**
 * A member's whole credit history, oldest first: the documents, and the lines on the member that are not documents yet (from
 * before 2.30.0). docs: this member's documents.
 */
export function mergeHistory(log, docs) {
  const have = new Set((docs || []).map(lineKey));
  const all = (docs || []).concat((log || []).filter((e) => !have.has(lineKey(e))));
  return all.sort((a, b) => (rules.whenMs(a.at) || 0) - (rules.whenMs(b.at) || 0));
}

/** Every credit document of the society (all of them, page by page: a money read never stops short). */
export const readCredits = (sid) => ledger.allData(creditsCol(sid), 'id', 'credit lines');

/**
 * The members, each with creditLog as their whole credit history (mergeHistory), for the money figures and the ledger's credit
 * check. Only those figures use it; nothing is saved.
 */
export function withFullCredit(members, creditDocs) {
  const by = {};
  for (const d of creditDocs || []) (by[d.bp] = by[d.bp] || []).push(d);
  return (members || []).map((m) => (by[m.bp] || (m.creditLog || []).length ? { ...m, creditLog: mergeHistory(m.creditLog, by[m.bp]) } : m));
}

/* ---------------- the one-off repair: lines lost before 2.30.0 ---------------- */

/** The words adminDecidePayment gives a payment's credit, so a rebuilt line reads like the real one. */
function paidAheadReason(p, levy) {
  const credit = r2(p.applied.credit), n = rules.advanceCount(p.items);
  return n && credit === n * levy ? `Paid ${n} contribution${n > 1 ? 's' : ''} in advance (${p.no})` : `Paid ${rand(credit)} in advance (${n ? '' : 'more than due on '}${p.no})`;
}

/**
 * What the repair would add for one member (pure: tested with made-up data). Only a member whose 20 kept lines are full can have
 * lost lines before 2.30.0; for them, a line is rebuilt for:
 *   - a confirmed payment that gave credit (applied.credit) and has no line with its number: at the time it was confirmed;
 *   - a contribution paid from credit (calls[id] 'credit') with no "Used for" line: its amount less any part paid first
 *     (partBeforeCredit), dated when the contribution opened (marked approx: the real time was not kept);
 *   - a confirmed credit change (K-…) with no line of the same amount and words: when it was confirmed.
 * Lines on the member that are not documents yet are copied. Balances never change: member.credit is not touched.
 *   docs: the member's credit documents   pays: her payments   calls: every contribution   changes: her credit changes
 * Returns { copy: [lines], rebuild: [lines] }.
 */
export function repairPlan(member, { docs = [], pays = [], calls = [], changes = [], levy = 0 } = {}) {
  const have = new Set(docs.map(lineKey));
  const copy = (member.creditLog || []).filter((e) => !have.has(lineKey(e)));
  const rebuild = [];
  if ((member.creditLog || []).length < 20) return { copy, rebuild };
  const known = mergeHistory(member.creditLog, docs);
  for (const p of pays) {
    if (!p || p.status !== 'confirmed' || !p.applied || !(Number(p.applied.credit) > 0)) continue;
    if (known.some((e) => Number(e.amount) > 0 && (String(e.ref || '') === p.no || String(e.reason || '').includes(`${p.no})`)))) continue;
    rebuild.push({ amount: r2(p.applied.credit), reason: paidAheadReason(p, Number(levy || 0)), ref: p.no, by: p.decidedBy || '', at: p.decidedAt || p.receivedAt || null, rebuilt: true });
  }
  const byId = Object.fromEntries((calls || []).map((c) => [c.id, c]));
  for (const [id, how] of Object.entries(member.calls || {})) {
    if (how !== 'credit' || !byId[id]) continue;
    if (known.some((e) => String(e.reason || '') === `Used for ${id}`)) continue;
    const amount = r2(Number(byId[id].amount || levy || 0) - Math.max(0, Number((member.partBeforeCredit || {})[id] || 0)));
    if (amount > 0) rebuild.push({ amount: -amount, reason: `Used for ${id}`, by: 'The app', at: byId[id].openedAt || null, rebuilt: true, approx: true });
  }
  for (const k of changes) {
    if (!k || k.status !== 'confirmed' || !Number(k.amount)) continue;
    if (known.some((e) => r2(e.amount) === r2(k.amount) && String(e.reason || '') === String(k.reason || ''))) continue;
    rebuild.push({ amount: r2(k.amount), reason: String(k.reason || ''), ref: k.ref || '', by: `${k.recordedBy || ''}, confirmed by ${k.decidedBy || ''}`, at: k.decidedAt || null, rebuilt: true });
  }
  return { copy, rebuild: rebuild.filter((e) => rules.whenMs(e.at)) };
}

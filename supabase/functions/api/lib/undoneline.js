// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.99.2: the bank line of an undone copy. A payment was recorded from a bank line, and two admins then undid (or rejected) it as the
// same money as another payment, X. The line's records still name the copy, so the line looked used: X could not be tied to it, and could
// not be topped up from it ("Tie its bank line first", then "a bank line was recorded as another payment"). Its money is X's (2.82.0,
// "A bank line is free again"), so X, and only X, may take it: two admins tie it (Bank and fixes, Match), or X is topped up from it.
//   copyOf    (pure) whose money such a line is, from its records, or null
//   copyLines (pure) every such line: Map(line key => copyOf)
//   takeOver  what the line's deposit becomes when X takes it, and handBack what it becomes when the tie is put back
// Nothing here ties a line by itself, and no money moves: the copy stays undone.
import { db } from './core.js';
import { ON_LINE } from './banklines.js';

/** A payment that no longer counts. */
export const GONE = Object.freeze(['rejected', 'undone', 'withdrawn']);
const PAY = /^P-\d{4,6}$/;
const keep = (list, entry) => (Array.isArray(list) ? list : []).concat([entry]).slice(-20);

/**
 * What payment p was undone or rejected as the same money as: a payment number, "hand credit …", or '' (pure). d: a deposit naming it (a
 * payment rejected as a copy keeps it there, sameAs). A bank line repair says it in the reason ("Same money as …").
 */
export const sameMoneyAs = (p, d = null) => (d && d.sameAs) || (p && p.undonePair) || (/^Same money as (P-\d{4,6}|hand credit [^(]+?)(?: \(|$)/.exec((p && p.undoneReason) || '') || [])[1] || '';

/** The payments a deposit names. */
const depNos = (d) => [d.payNo, ...(Array.isArray(d.alsoPays) ? d.alsoPays : [])].filter(Boolean).map(String);

/**
 * Whose money a bank line is when all its records name only payments that no longer count, one of them a copy of X (pure), or null.
 *   tie: its statementLines record or null; deps: the deposits recorded from it (one typed by hand and closed into it says nothing); payOf: (no) => the payment (any status) or null
 * Null when: nothing names it; a note, a deposit set aside or still open, a cash batch, or a top-up waiting on it; a payment it names
 * counts, waits or is not found; the copies are of two different payments or of money added by hand; or X is a top-up, another member's,
 * or not found. X's own status is not a reason (owner.status: the caller says what to do when X does not count either).
 * Returns { no: the copy, nos: every payment named, to: X's number, owner: X }.
 */
export function copyOf({ tie = null, deps: all = [], payOf = () => null } = {}) {
  const deps = (all || []).filter((d) => d && d.status !== ON_LINE);
  if (tie && (!(tie.payNos || []).length || tie.batch || tie.pendingTopUp)) return null;
  if (deps.some((d) => d.status !== 'assigned' || !d.payNo)) return null;
  const nos = [...new Set([...((tie && tie.payNos) || []).map(String), ...deps.flatMap(depNos)])];
  if (!nos.length) return null;
  const pays = nos.map((n) => payOf(n));
  if (pays.some((p) => !p || !GONE.includes(p.status))) return null;
  const pairs = new Map();
  nos.forEach((n, i) => {
    const same = String(sameMoneyAs(pays[i], deps.find((d) => d.sameAs && depNos(d)[0] === n)) || '').trim();
    if (same && !nos.includes(same)) pairs.set(same, pays[i]);
  });
  if (pairs.size !== 1) return null;
  const [[to, copy]] = pairs, owner = PAY.test(to) ? payOf(to) : null;
  if (!owner || owner.topUpOf || owner.bp !== copy.bp) return null;
  return { no: copy.no, nos, to, owner };
}

/** May these payments take the line (pure)? Only X, with top-ups of X that count already (topup.js: one money with X). topUpOf: (no) => what it tops up. */
export const mayTake = (c, nos, topUpOf = () => '') => nos.includes(c.to) && nos.every((n) => n === c.to || topUpOf(n) === c.to);

/** Every bank line that is an undone copy's (pure): Map(line key => copyOf). depKey: Map(deposit id => line key) (banklines.depositKeys). */
export function copyLines({ ties = [], deposits = [], depKey = new Map(), payOf = () => null } = {}) {
  const by = new Map(), at = (k) => by.get(k) || by.set(k, { tie: null, deps: [] }).get(k);
  for (const t of ties || []) if (t && /^L/.test(String(t.key || ''))) at(t.key).tie = t;
  for (const d of deposits || []) { const k = d && depKey.get(d.id); if (k) at(k).deps.push(d); }
  const out = new Map();
  for (const [k, r] of by) { const c = copyOf({ ...r, payOf }); if (c) out.set(k, c); }
  return out;
}

/**
 * copyLines with the payments the server's lists leave out (they read only the ones that count or wait): the few named by a tie or a
 * deposit are read by number. payments: the ones read already.
 */
export async function copyLinesOf(sid, { ties = [], deposits = [], depKey, payments = [] }) {
  const have = new Map(payments.map((p) => [p.no, p]));
  const named = [...(ties || []).filter((t) => /^L/.test(String(t.key || ''))).flatMap((t) => t.payNos || []), ...(deposits || []).filter((d) => d.status === 'assigned').flatMap(depNos)];
  const read = async (nos) => {
    const want = [...new Set(nos.map(String))].filter((n) => PAY.test(n) && !have.has(n));
    for (let i = 0; i < want.length; i += 300) {
      for (const s of await db().getAll(...want.slice(i, i + 300).map((n) => db().doc(`societies/${sid}/payments/${n}`)))) if (s.exists) have.set(s.data().no, s.data());
    }
  };
  await read(named);
  // The payments they are copies of: X may not count any more either, then it was not in the list.
  await read([...have.values()].filter((p) => GONE.includes(p.status)).map((p) => sameMoneyAs(p)).concat((deposits || []).map((d) => d.sameAs || '')));
  return copyLines({ ties, deposits, depKey, payOf: (n) => have.get(n) || null });
}

/**
 * The change to a deposit of the copy when X takes its line: it is X's now, as when a super admin moves a line (adminsuper.js), with its
 * history kept. sameAs goes (it says what the copy was, not X). fromOf is what the tie keeps, to give the deposit back (handBack).
 */
export const takeOver = (d, c, { reason, by, byEmail = '', at }) => ({ payNo: c.to, bp: c.owner.bp || '', ...(d.sameAs ? { sameAs: null } : {}), moved: keep(d.moved, { from: d.payNo, to: c.to, reason, by, byEmail, at }) });
export const fromOf = (id, d) => ({ id, no: d.payNo, bp: d.bp || '', ...(d.sameAs ? { sameAs: d.sameAs } : {}) });
/** The change that gives a deposit back to the copy (the tie put back), or null when it was moved on meanwhile. nos: the tie's payments. */
export const handBack = (d, from, nos, { by, byEmail = '', at }) => (d && d.status === 'assigned' && nos.includes(d.payNo)
  ? { payNo: from.no, bp: from.bp || '', ...(from.sameAs ? { sameAs: from.sameAs } : {}), moved: keep(d.moved, { from: d.payNo, to: from.no, reason: 'The bank line was put back', by, byEmail, at }) } : null);

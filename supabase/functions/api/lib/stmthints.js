// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.92.4, one statement, one list (the owner's order of 26 Dec 2026, release 4): This statement (lib/bankgap.js, web/admin/bankgap.js)
// is the one list of a bank statement. The old line by line check (reconcile.js, run on an upload only) had two hints of its own; they
// are worked out here for every saved statement, on the rows of "Say who paid" whose member is known:
//   twice  the line is the joining fee (or the fee and R5 for a cash deposit) and the member's joining fee is paid already: it may be a
//          second joining fee (the old group B, "Paid twice (an extra joining fee)").
//   odd    the line is not a usual amount: not contributions (with or without the R5 cash deposit fee), and not the joining fee (with
//          contributions) for a member who has not paid it yet (the old group D, "Odd amounts").
// A hint is words on a row only: it never moves money, ties a line or changes a group, so the statement's total is the same, to the
// cent. And savedParsed: a saved statement as the totals need it (reconcile.js reconcile), so This statement's "Totals and Excel"
// works for any saved statement, not only right after an upload on this phone. Pure functions only.
import { cents } from './banklines.js';

/** The R5 a member adds on a cash or ATM deposit (the cash deposit fee, kept by the society). */
const CASH_FEE = 500;

/** Which hint a money-in line of a known member gets (pure): 'twice', 'odd' or '' (its words: web/admin/bankplaces.js HINTS). c: the line's money in (cents); feePaid: the member's joining fee is paid. */
export function lineHint(c, { regFee = 0, levy = 0, feePaid = false } = {}) {
  const fee = cents(regFee), lev = cents(levy);
  if (!(c > 0) || !(lev > 0)) return '';
  const isFee = fee > 0 && (c === fee || c === fee + CASH_FEE);
  if (isFee) return feePaid ? 'twice' : '';
  const levies = (a) => a > 0 && (a % lev === 0 || (a > CASH_FEE && (a - CASH_FEE) % lev === 0));
  if (levies(c)) return '';
  if (fee > 0 && !feePaid && levies(c - fee)) return ''; // the joining fee and contributions in one line
  return 'odd';
}

/**
 * The statement's groups with the hints on "Say who paid" rows (pure; the groups are copied, never changed in place). members: [{ bp,
 * regFee: { status } }]; society: { regFee, levy } (rand). Only rows of one money-in line with a member.
 */
export function withHints(groups, members = [], society = {}) {
  const paid = new Set((members || []).filter((m) => m && (m.regFee || {}).status === 'paid').map((m) => m.bp));
  return (groups || []).map((g) => (g.id !== 'unrecorded' ? g : { ...g, rows: g.rows.map((r) => {
    const c = r.line ? cents(r.line.in) : 0, hint = r.bp && r.keys.length === 1 ? lineHint(c, { regFee: society.regFee, levy: society.levy, feePaid: paid.has(r.bp) }) : '';
    return hint ? { ...r, hint } : r;
  }) }));
}

/**
 * A saved statement as reconcile.js reads a statement (pure): { from, to, opening, closing, issues: [], lines } in the statement's
 * order (rec.keys), or null when its lines were not kept. rec: the bankStatements record; byKey: Map(line key => saved line).
 */
export function savedParsed(rec, byKey) {
  if (!rec || !Array.isArray(rec.keys) || !rec.keys.length) return null;
  const lines = rec.keys.map((k) => byKey.get(k)).filter(Boolean)
    .map((l) => ({ d: l.d, desc: String(l.desc || ''), in: Number(l.in || 0), out: Number(l.out || 0), fee: Number(l.fee || 0), bal: Number(l.bal || 0) }));
  if (lines.length !== rec.keys.length) return null;
  return { from: rec.from, to: rec.to, opening: Number(rec.opening), closing: Number(rec.closing), issues: [], lines };
}

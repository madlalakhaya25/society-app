// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.56.0, Bank vs app: which money-in bank line is which confirmed payment, for many lines at once (the owner, 23 December 2026: no
// more tying lines one by one). Used by the screen, the night run and Claude, so all three find the same pairs. Pure functions only:
// a tie is a note that a bank line holds a payment's money; it never moves money (as adminSettleLines). Two tiers:
//   certain  the app ties it by itself (when a statement is saved and every night), logged "by the app", and "Put back" undoes it:
//            the same amount (or exactly R5 more on a cash deposit, the bank's fee), dates at most 3 days apart, the payment's BP
//            number is the only one in the reference (or no BP number, and the payer register says this payer pays for that member),
//            and it is the only possible pair on both sides: no other line could be this payment, and no other payment (confirmed or
//            waiting for a check) could be this line.
//   likely   one admin ticks "Tie all N" and a different full admin approves them in one tap (fix kind tieLines): a BP number that
//            is not unique, a family member's BP number with a payer who pays for both, the member's name, the name or reference on
//            the slip, or only the same amount on the same day (shown, never ticked by itself); within R5 and 7 days. Also one line
//            split across members (a line that names several BP numbers) and up to 4 lines of one member for one payment.
// One BP reader for the whole app (payers.js refBps: "Bpoo42" is BP-0042), and the payer register.
import { refBps, last4Of, lineFacts, matchPayers } from './payers.js';

const c = (v) => Math.round(Number(v || 0) * 100);
const DAY = 864e5;
const apart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
/** Certain: at most this many days between the paid date and the bank date. */
export const CERTAIN_DAYS = 3;
/** Likely: at most this many days, and this many rand either way. */
export const LIKELY_DAYS = 7;
export const NEAR_CENTS = 500;
/** A cash deposit may be exactly this much more than the payment (the bank's fee the member added). */
export const CASH_EXTRA = 500;
/** The most lines grouped into one payment, and payments one line is split across. */
export const MAX_GROUP = 4;
const isCashLine = (desc) => /\b(?:cash|atm)\b/i.test(String(desc || ''));
const words = (s) => String(s || '').toLowerCase().match(/[a-z]+/g) || [];
const refWords = (s) => (String(s || '').toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length > 1 || /[a-z]/.test(w));
/** Does the bank line contain every word of this reference (typed by the admin, or read from the slip)? */
const refIn = (ref, desc) => { const r = refWords(ref), d = new Set(refWords(desc)); return r.length > 0 && r.some((w) => w.length > 2) && r.every((w) => d.has(w)); };

/** What a line says about who paid (pure): { bps, pays (register), names (members whose surname and first name or initial are in it) }. */
export function whoOf(desc, { payers = [], people = [] } = {}) {
  const bps = refBps(desc, last4Of(desc));
  const pays = [...new Set(matchPayers(lineFacts(desc), payers).flatMap((p) => p.pays || []))];
  const ref = new Set(words(String(desc).replace(/^(payshap payment received|immediate payment received|payment received|atm cash deposit|cash deposit)\s*:?/i, '')));
  const names = [];
  for (const p of people || []) {
    const sn = String(p.s || '').toLowerCase().split(/[ /-]+/).filter((x) => x.length > 1);
    if (!sn.length || !sn.every((x) => ref.has(x))) continue;
    const fn = String(p.n || '').toLowerCase().split(/[ -]+/).filter(Boolean);
    if (fn.some((x) => x.length > 1 && ref.has(x)) || [...ref].some((x) => x.length === 1 && fn.some((f) => f[0] === x))) names.push(p.bp);
  }
  return { bps, pays, names };
}

/** How strongly a line points at a payment's member: [kind, weight], or ['', 0]. */
function evidence(who, line, p) {
  if (who.bps.length === 1 && who.bps[0] === p.bp) return ['bp', 8];
  if (!who.bps.length && who.pays.includes(p.bp)) return ['payer', 7];
  if (refIn(p.bankRef, line.desc) || refIn(p.proofRef, line.desc)) return ['ref', 6];
  if (who.names.length === 1 && who.names[0] === p.bp) return ['name', 5];
  if (who.bps.length > 1 && who.bps.includes(p.bp)) return ['bps', 3];
  if (who.bps.length && !who.bps.includes(p.bp) && who.pays.includes(p.bp)) return ['family', 3];
  return ['', 0];
}
/** How the amounts fit: 'exact', 'cash' (R5 more on a cash deposit), 'near' (within R5) or ''. */
function amountFit(line, p) {
  const d = c(line.in) - c(p.amount);
  if (d === 0) return 'exact';
  if (d === CASH_EXTRA && isCashLine(line.desc)) return 'cash';
  return Math.abs(d) <= NEAR_CENTS ? 'near' : '';
}
const WHY = { bp: 'the BP number in the reference', payer: 'a payer the admins linked to this member', ref: 'the name or reference on the slip', name: "the member's name", bps: 'one of the BP numbers in the reference', family: 'a BP number the same payer also pays for', amount: 'only the same amount on the same day' };

/**
 * Pair money-in bank lines with confirmed payments (pure).
 *   lines:   money-in lines with no tie yet [{ key, d, desc, in }]
 *   pays:    confirmed payments with no bank line yet [{ no, bp, amount, paidOn, method, bankRef, proofRef }]
 *   waiting: payments still waiting for a check (same shape): a line that could be one of them is not certain, and is listed as waiting
 *   payers:  the payer register (payers/{PY-…}: { pays, names, bank, last4 }); people: [{ bp, n (first names), s (surname) }]
 * Returns { certain: [tie], likely: [tie], waiting: [{ key, nos, bp, why }], who: Map(line key => whoOf) }, each tie
 * { keys, payNos, bps, bank (cents), app (cents), days, why, strong }. A line and a payment are in one tie at most.
 */
export function tieMatch({ lines = [], pays = [], waiting = [], payers = [], people = [] } = {}) {
  const ins = lines.filter((l) => l && l.key && c(l.in) > 0);
  const who = new Map(ins.map((l) => [l.key, whoOf(l.desc, { payers, people })]));
  const fits = (l, p) => {
    const [ev, w] = evidence(who.get(l.key), l, p), a = amountFit(l, p), days = apart(l.d, p.paidOn);
    return { ev, w, a, days, possible: !!ev && !!a && days <= LIKELY_DAYS, certain: (ev === 'bp' || ev === 'payer') && (a === 'exact' || a === 'cash') && days <= CERTAIN_DAYS };
  };
  const all = [...pays.map((p) => ({ ...p, wait: false })), ...waiting.map((p) => ({ ...p, wait: true }))];
  const grid = new Map(); // line key => [{ p, f }]
  for (const l of ins) grid.set(l.key, all.map((p) => ({ p, f: fits(l, p) })).filter((x) => x.f.possible));
  const forPay = new Map();
  for (const l of ins) for (const x of grid.get(l.key)) forPay.set(x.p.no, (forPay.get(x.p.no) || []).concat([l]));
  const tie = (ls, ps, why, strong, days) => ({ keys: ls.map((l) => l.key), payNos: ps.map((p) => p.no), bps: [...new Set(ps.map((p) => p.bp))],
    bank: ls.reduce((t, l) => t + c(l.in), 0), app: ps.reduce((t, p) => t + c(p.amount), 0), days: Math.round(days), why, strong });
  const certain = [], likely = [], waits = [], lineUsed = new Set(), payUsed = new Set();
  // Certain: the only possible pair on both sides.
  for (const l of ins) {
    const g = grid.get(l.key);
    if (g.length !== 1 || g[0].p.wait || !g[0].f.certain) continue;
    const p = g[0].p;
    if ((forPay.get(p.no) || []).length !== 1) continue;
    certain.push(tie([l], [p], `Same amount${g[0].f.a === 'cash' ? ' (and R5 for the cash deposit)' : ''}, ${Math.round(g[0].f.days)} ${Math.round(g[0].f.days) === 1 ? 'day' : 'days'} apart, ${WHY[g[0].f.ev]}`, true, g[0].f.days));
    lineUsed.add(l.key); payUsed.add(p.no);
  }
  // Likely, one to one: best first (the strongest link, the exact amount, the closest date).
  const pairs = [];
  for (const l of ins) {
    if (lineUsed.has(l.key)) continue;
    for (const { p, f } of grid.get(l.key)) pairs.push({ l, p, f, score: f.w * 10 + (f.a === 'exact' ? 4 : f.a === 'cash' ? 3 : 0) + Math.max(0, 3 - f.days) });
    // Only the same amount on the same day, for a line that names nobody: shown, never ticked by itself.
    const w = who.get(l.key);
    if (!w.bps.length && !w.pays.length && !w.names.length) {
      for (const p of all) if (!p.wait && c(p.amount) === c(l.in) && apart(p.paidOn, l.d) <= 1) pairs.push({ l, p, f: { ev: 'amount', a: 'exact', days: apart(p.paidOn, l.d) }, score: 1 });
    }
  }
  pairs.sort((a, b) => b.score - a.score || a.f.days - b.f.days || (a.l.key < b.l.key ? -1 : 1) || (a.p.no < b.p.no ? -1 : 1));
  for (const x of pairs) {
    if (lineUsed.has(x.l.key) || payUsed.has(x.p.no)) continue;
    lineUsed.add(x.l.key); payUsed.add(x.p.no);
    if (x.p.wait) waits.push({ key: x.l.key, nos: [x.p.no], bp: x.p.bp, why: `In the bank: ${x.p.no} can be confirmed (${WHY[x.f.ev]})` });
    else likely.push(tie([x.l], [x.p], `${x.f.a === 'exact' ? 'Same amount' : x.f.a === 'cash' ? 'R5 more (cash deposit)' : 'Within R5'}, ${Math.round(x.f.days)} ${Math.round(x.f.days) === 1 ? 'day' : 'days'} apart, ${WHY[x.f.ev]}`, x.f.ev !== 'amount', x.f.days));
  }
  // One line split across members: the line names several BP numbers, and their payments add up to it exactly.
  const free = (p) => !payUsed.has(p.no) && !p.wait;
  for (const l of ins) {
    if (lineUsed.has(l.key)) continue;
    const w = who.get(l.key);
    if (w.bps.length < 2) continue;
    const pool = pays.filter((p) => free(p) && w.bps.includes(p.bp) && apart(p.paidOn, l.d) <= LIKELY_DAYS).slice(0, 12);
    const pick = combo(pool.map((p) => c(p.amount)), [c(l.in), isCashLine(l.desc) ? c(l.in) - CASH_EXTRA : null].filter((v) => v != null));
    if (!pick) continue;
    const ps = pick.map((i) => pool[i]);
    if (new Set(ps.map((p) => p.bp)).size < 2) continue;
    lineUsed.add(l.key); ps.forEach((p) => payUsed.add(p.no));
    likely.push(tie([l], ps, `One bank line for ${ps.length} members (${[...new Set(ps.map((p) => p.bp))].join(', ')}), the amounts add up exactly`, true, Math.max(...ps.map((p) => apart(p.paidOn, l.d)))));
  }
  // Up to 4 lines of one member for one payment: the lines add up to it exactly.
  for (const p of pays) {
    if (!free(p)) continue;
    const pool = ins.filter((l) => !lineUsed.has(l.key) && apart(l.d, p.paidOn) <= LIKELY_DAYS && ['bp', 'payer', 'name'].includes(evidence(who.get(l.key), l, p)[0])).slice(0, 12);
    if (pool.length < 2) continue;
    const pick = combo(pool.map((l) => c(l.in)), [c(p.amount)], 2);
    if (!pick) continue;
    const ls = pick.map((i) => pool[i]);
    ls.forEach((l) => lineUsed.add(l.key)); payUsed.add(p.no);
    likely.push(tie(ls, [p], `${ls.length} bank lines of ${p.bp} add up to ${p.no} exactly`, true, Math.max(...ls.map((l) => apart(l.d, p.paidOn)))));
  }
  return { certain, likely, waiting: waits, who };
}

/** The first 2 to MAX_GROUP of these amounts (cents) that add up exactly to one of the targets, as their indexes; or null. Bounded. */
function combo(amounts, targets, min = 2) {
  let found = null, steps = 0;
  const walk = (start, picked, sum) => {
    if (found || ++steps > 20000) return;
    if (picked.length >= min && targets.includes(sum)) { found = picked.slice(); return; }
    if (picked.length === MAX_GROUP) return;
    for (let k = start; k < amounts.length; k++) { picked.push(k); walk(k + 1, picked, sum + amounts[k]); picked.pop(); }
  };
  walk(0, [], 0);
  return found;
}

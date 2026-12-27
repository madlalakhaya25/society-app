// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-12a), Bank and app says how sure it is of each line, and who else it could be. The matching (tiematch.js) always knew: how
// strongly a line points at a payment, and which other payments could be that line. Only its first choice was shown, so an admin could not
// see that a second one fits too. Here that is put in a few plain words on the rows the admin works through:
//   fit   { bps, sure: 'sure' or 'likely', text }   who it is most likely, and what agrees
//   also  [{ bp, no, text }]                         other payments (or members) it could be, at most ALSO of them
// Words only. Nothing here ties, records or confirms anything, and no line's words, name or cellphone number is in it: BP and payment
// numbers only, as the rest of the page. Pure (tests/unit/rowfit.test.mjs). Never sent to Claude (adminbankgap.js).
import { cents } from './banklines.js';

/** At most this many others on one row: the strongest come first. */
export const ALSO = 3;
/** What points at the member, as the start of a sentence (tiematch.js evidence). */
const WHAT = Object.freeze({ bp: 'The reference', payer: 'A payer you linked to them', memref: 'The payer and the slip', cell: 'Their cellphone number', ref: 'The slip', slip: 'The slip', name: 'Their name', memory: 'A payer who paid for them before',
  bps: 'One of the BP numbers in the reference', cells: 'A cellphone number several members have', family: 'A payer who also pays for them' });
/** Only these are sure: a BP number that is the only one, or a payer the admins linked (with the slip's own reference, one the app learned). */
const SURE = Object.freeze(['bp', 'payer', 'memref']);
const PLURAL = /^The payer and/;

/** What agrees, in one short sentence (pure). ev: tiematch's evidence; fit: 'exact', 'cash' or 'near' ('' when no amount is compared). */
export function agrees(ev, fit) {
  const w = WHAT[ev];
  if (!w) return fit === 'near' ? 'Only the amount is close.' : 'Only the amount agrees.';
  if (fit === 'exact' || fit === 'cash') return PLURAL.test(w) ? `${w} agree, and the amount.` : `${w} and the amount agree.`;
  return `${w} ${PLURAL.test(w) ? 'agree' : 'agrees'}, the amount ${fit === 'near' ? 'is up to R5 different' : 'is not a usual one'}.`;
}
const sureOf = (ev, fit) => (SURE.includes(ev) && (fit === 'exact' || fit === 'cash') ? 'sure' : 'likely');

/** Who a line names by itself, the strongest first: [{ bp, ev }] (who: tiematch.whoOf), as bankgap.js knownOf reads it. */
function named(who) {
  const w = who || {}, out = [], add = (list, ev) => (list || []).forEach((bp) => { if (bp && !out.some((x) => x.bp === bp)) out.push({ bp, ev }); });
  add(w.bps, (w.bps || []).length === 1 ? 'bp' : 'bps');
  add(w.pays, (w.bps || []).length ? 'family' : 'payer');
  add(w.cells, (w.cells || []).length === 1 ? 'cell' : 'cells');
  add((w.mem || []).map((m) => m.bp), 'memory');
  add(w.names, 'name');
  return out;
}

/**
 * The others a line could be (pure): the payments that fit it too, then members it names. mine: the BP and payment numbers already chosen.
 * Never a payment that surely belongs to another line.
 */
function alsoOf(key, match, mine) {
  const sure = new Set((match.certain || []).flatMap((t) => t.payNos)), out = [], put = (x) => { if (out.length < ALSO && !mine.has(x.no || x.bp) && !out.some((y) => y.bp === x.bp && y.no === x.no)) out.push(x); };
  for (const r of (match.rivals && match.rivals.get(key)) || []) if (!mine.has(r.no) && !sure.has(r.no)) put({ bp: r.bp, no: r.no, text: agrees(r.ev, r.fit) });
  for (const n of named(match.who && match.who.get(key))) if (!mine.has(n.bp) && !out.some((x) => x.bp === n.bp)) put({ bp: n.bp, no: '', text: `${WHAT[n.ev]} ${PLURAL.test(WHAT[n.ev]) ? 'agree' : 'agrees'}.` });
  return out;
}
const candidate = (match, key, no) => ((match.rivals && match.rivals.get(key)) || []).find((r) => r.no === no) || null;

/**
 * One tie of the matching with its fit and also (pure). tier: 'certain' ties are always sure; a likely one never is, whatever points at
 * it: something else was in the way, or its dates are too far apart, so a person decides.
 */
export function tieFit(t, match) {
  const mine = new Set([...t.payNos, ...t.bps]), one = t.keys.length === 1 && t.payNos.length === 1 ? candidate(match, t.keys[0], t.payNos[0]) : null;
  const also = t.keys.flatMap((k) => alsoOf(k, match, mine)).filter((x, i, l) => l.findIndex((y) => y.bp === x.bp && y.no === x.no) === i).slice(0, ALSO);
  return { ...t, fit: { bps: t.bps, sure: t.tier === 'certain' ? 'sure' : 'likely', text: one ? agrees(one.ev, one.fit) : '' }, ...(also.length ? { also } : {}) };
}

/** One row of the groups that are about who paid, with its fit and also (pure); any other row as it was. */
export function rowFit(gid, r, match) {
  const key = r.keys.length === 1 ? r.keys[0] : '', who = key && match.who ? match.who.get(key) : null;
  if (gid === 'unrecorded' && key && r.bp) {
    // The line itself names the member, and nothing is recorded yet: the amount agrees when it is a usual one (stmthints.js gave no hint).
    const own = named(who).find((x) => x.bp === r.bp) || { ev: '' }, fit = r.hint || !(r.line && cents(r.line.in) > 0) ? '' : 'exact';
    const also = alsoOf(key, match, new Set([r.bp]));
    return { ...r, fit: { bps: [r.bp], sure: sureOf(own.ev, fit), text: WHAT[own.ev] ? agrees(own.ev, fit) : '' }, ...(also.length ? { also } : {}) };
  }
  if (gid === 'unknown' && key) { const also = alsoOf(key, match, new Set()); return also.length ? { ...r, also } : r; }
  if (gid === 'waiting' && r.bp) {
    // A payment already recorded from this line is that line's; one the matching found is as sure as what points at it.
    const no = r.refs.length === 1 ? r.refs[0] : '', w = (match.waiting || []).find((x) => x.key === key), c = w && no ? candidate(match, key, no) : null;
    const also = w ? alsoOf(key, match, new Set([r.bp, ...r.refs])) : [];
    return { ...r, fit: w ? { bps: [r.bp], sure: c ? sureOf(c.ev, c.fit) : 'likely', text: c ? agrees(c.ev, c.fit) : '' } : { bps: [r.bp], sure: /said this line is/.test(r.why || '') ? 'likely' : 'sure', text: '' }, ...(also.length ? { also } : {}) };
  }
  return r;
}

/** The page's gap (adminbankgap.js forScreen, after stmthints.js) with the fits on its rows and ties (pure; copies, nothing in place). */
export function withFits(gap, match) {
  if (!gap || !match) return gap;
  return { ...gap, groups: gap.groups.map((g) => (['waiting', 'unrecorded', 'unknown'].includes(g.id) ? { ...g, rows: g.rows.map((r) => rowFit(g.id, r, match)) } : g)), ties: gap.ties.map((t) => tieFit(t, match)) };
}

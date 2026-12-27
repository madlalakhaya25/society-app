// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0 (WO-09), "Pair a correction with its payments": the kind pairCorrection of Claude's proposals. Before 2.84.0 a payment counted
// too high (R150 recorded, R75 in the bank) was put right by recording "money out" for the difference. The books add up, but the same
// mistake shows twice in Bank vs app: the payments are more than their bank lines, and the money out is not in the bank. Neither side can
// ever get to R0 that way. A pair says which payments one such record (M-…) corrects. Records only: nothing is counted, no ledger entry is
// made or changed; the mark is on the other money record (corrects), and Bank vs app counts the two together, as explained.
//   exact     what the payments (and any cash deposit fee kept on their lines) are more than their bank lines, over every statement, is the
//             money out to the cent. bankgap.js works that out itself each time (pairsOf) and ignores a mark that is not exact any more, so
//             a pair can never hide a difference.
//   back      put back within 30 days: the mark goes, and both sides show again.
// Pure rules, no store access; adminpaircorrection.js reads the records and makes the mark.
import { cleanReason } from './proposals.js';
import { undoOtherBlock } from './otherundo.js';
import { otherEntryId } from './ledger.js';
import { GONE } from './undoneline.js';
import { cents, rands } from './banklines.js';

const OTHER_NO = /^M-\d{4,6}$/, PAY_NO = /^P-\d{4,6}$/;
/** At most this many payments with one correction (the admin who confirms opens each one's bank line). */
export const PAIR_MAX = 6;
const uniq = (xs) => [...new Set(xs)];
const hand = (why) => ({ state: 'hand', why }), stale = (why) => ({ state: 'stale', why });
const list = (nos) => (nos.length > 1 ? `${nos.slice(0, -1).join(', ')} and ${nos[nos.length - 1]}` : nos[0] || '');

/** pairCorrection: { no: 'M-0004', payNos: ['P-0101', …], reason }. */
export function cleanPairing(x) {
  const r = x || {}, no = String(r.no || ''), sent = Array.isArray(r.payNos) ? r.payNos.map(String) : [];
  if (!OTHER_NO.test(no)) return { error: 'no must be the other money record that corrects them, like M-0004.' };
  if (!sent.length || !sent.every((n) => PAY_NO.test(n)) || uniq(sent).length !== sent.length) return { error: `${no}: payNos must be the payments it corrects, each once (P-0101).` };
  if (sent.length > PAIR_MAX) return { error: `${no}: at most ${PAIR_MAX} payments with one correction.` };
  const why = cleanReason(r.reason);
  return why.error ? { error: `${no}: ${why.error}` } : { no, payNos: sent.sort(), reason: why.reason };
}

/**
 * What the app counts of these payments and what their bank lines hold, in cents, over every statement: { why } or { over, keys, each }.
 * over: how much the payments and the fees kept are more than the lines; each: { [no]: its own, for a payment alone on its lines }.
 *   x: { payNos, payOf: (no) => payment, entriesOf: (no) => its ledger entries, backing (lineBacking), feeOf: (key) => cents kept as a fee }
 */
export function overOf({ payNos, payOf, entriesOf, backing, feeOf = () => 0 }) {
  const keys = new Set(), each = {};
  let over = 0;
  for (const no of payNos) {
    const p = payOf(no);
    if (!p || p.status !== 'confirmed') return { why: `${no} is not a confirmed payment` };
    if (p.joinGroup) return { why: `${no} is in the joining fees group ${p.joinGroup}` };
    if (backing.loose.has(no)) return { why: `${no} has a bank record that is not a line of a saved bank statement` };
    const on = backing.keysOf(no);
    if (!on.length) return { why: `${no} has no bank line, so it is not known what it should have been` };
    const paid = entriesOf(no).reduce((t, e) => t + cents(e.amount), 0);
    each[no] = on.every((k) => backing.at(k).nos.length === 1) ? paid - on.reduce((t, k) => t + backing.at(k).amt - feeOf(k), 0) : null;
    over += paid;
    for (const k of on) keys.add(k);
  }
  for (const k of keys) {
    const b = backing.at(k), more = b.nos.filter((n) => !payNos.includes(n));
    if (more.length) return { why: `bank line ${k.slice(0, 7)} is also ${list(more)}'s` };
    if (!(b.amt > 0)) return { why: `the amount of bank line ${k.slice(0, 7)} is not kept` };
    over += feeOf(k) - b.amt;
  }
  return { over, keys: [...keys].sort(), each };
}

/** Which payments that count (or wait) each bank line is, and its amount in cents, from the tie and deposit records. */
export function lineBacking({ ties = [], deposits = [], depositKey = new Map(), payOf = () => null }) {
  const by = new Map(), loose = new Set(), of = new Map();
  const put = (key, amount, nos) => {
    const live = nos.filter(Boolean).map(String).filter((n) => { const p = payOf(n); return !p || !GONE.includes(p.status); });
    if (!key) { live.forEach((n) => loose.add(n)); return; }
    const b = by.get(key) || { amt: cents(amount), nos: [] };
    b.nos = uniq([...b.nos, ...live]);
    by.set(key, b);
    for (const n of live) of.set(n, uniq([...(of.get(n) || []), key]));
  };
  for (const t of ties || []) { const k = String((t && (t.key || t.id)) || ''); if (/^L/.test(k)) put(k, t.amount, t.payNos || []); }
  for (const d of deposits || []) if (d && d.status === 'assigned') put(depositKey.get(d.id) || '', d.amount, [d.payNo, ...(Array.isArray(d.alsoPays) ? d.alsoPays : [])]);
  return { loose, at: (k) => by.get(k) || { amt: 0, nos: [] }, keysOf: (n) => of.get(n) || [] };
}

/** May this other money record be a correction of payments? '' or why not (a plain, confirmed money out, not explained in another way). */
export function correctionBlock(o, entry) {
  const no = (o && o.no) || 'It';
  if (o && o.dir !== 'out') return `${no} is money in: only money out corrects payments counted too high`;
  if (o && o.corrects) return `${no} is already paired with ${list(o.corrects.payNos || [])}`;
  return undoOtherBlock(o, entry).replace(/\.$/, '');
}

/**
 * pairCorrection, checked (pure). facts: { o (the M record), entry (its ledger entry), bankLines (the saved money-out lines it explains),
 * others (every other money record), pays: Map(no => payment), entriesOf, backing, feeOf, saved: Map(key => saved line), boss }.
 * Returns { state: 'ok', diff: 0, amount (rands), keys } or { state: 'stale' | 'hand', why }.
 */
export function pairPlan(prop, f = {}) {
  const ch = (prop && prop.change) || {}, { o, pays = new Map() } = f, payNos = ch.payNos || [];
  if (!o) return stale(`${ch.no} was not found`);
  const held = correctionBlock(o, f.entry);
  if (held) return (ch.amount != null ? stale : hand)(held);
  if (ch.amount != null && cents(o.amount) !== cents(ch.amount)) return stale(`${o.no} is ${rands(cents(o.amount))} now`);
  if ((f.bankLines || []).length) return hand(`${o.no} is money out in the bank (bank line ${String(f.bankLines[0]).slice(0, 7)}), so it is not a correction`);
  for (const no of payNos) {
    const p = pays.get(no), two = (f.others || []).find((x) => x && x.corrects && (x.corrects.payNos || []).includes(no));
    if (!p) return stale(`${no} was not found`);
    if (f.boss && String(p.bp).toUpperCase() === String(f.boss).toUpperCase()) return hand(`${no} is the membership of the admin Claude works for`);
    if (two) return hand(`${no} is already paired with ${two.no}`);
  }
  const x = overOf({ payNos, payOf: (n) => pays.get(n) || null, entriesOf: f.entriesOf, backing: f.backing, feeOf: f.feeOf });
  if (x.why) return hand(x.why);
  for (const k of x.keys) { const l = (f.saved || new Map()).get(k); if (!l || cents(l.in) !== f.backing.at(k).amt) return hand(`bank line ${k.slice(0, 7)} is not saved, or not for the amount on its record`); }
  const right = payNos.find((n) => x.each[n] != null && x.each[n] <= 0);
  if (right) return hand(`${right} is not counted too high: leave it out`);
  if (x.over !== cents(o.amount)) return hand(`${list(payNos)} ${payNos.length > 1 ? 'are' : 'is'} ${rands(x.over)} more than the bank, and ${o.no} is ${rands(cents(o.amount))}: a pair must be exact`);
  if (ch.lineKeys && JSON.stringify(ch.lineKeys) !== JSON.stringify(x.keys)) return stale('the bank lines of these payments changed since Claude proposed this');
  return { state: 'ok', diff: 0, amount: cents(o.amount) / 100, keys: x.keys };
}

/** Put back: the mark this proposal made is still there. */
export function pairBackPlan(orig, { o } = {}) {
  if (!o) return stale(`${((orig || {}).change || {}).no} was not found`);
  if (!o.corrects || o.corrects.prop !== orig.no) return hand(`${o.no} is not paired by ${orig.no} any more`);
  return { state: 'ok', diff: 0 };
}

/**
 * The pairs Bank vs app counts together (pure): [{ no, payNos, keys, ids (their ledger entries) }]. Each is worked out from the records as
 * they are now; one that is not exact any more (a payment undone or set to its real amount, a line moved, the money out undone) is left
 * out, so both sides show. A payment is only ever in one pair.
 */
export function pairsOf({ others = [], entries = [], payOf = () => null, ties = [], deposits = [], depositKey = new Map() }) {
  const marked = (others || []).filter((o) => o && o.corrects && o.status === 'confirmed' && o.dir === 'out').sort((a, b) => (a.no < b.no ? -1 : 1));
  if (!marked.length) return [];
  const by = new Map(), fees = new Map(), used = new Set(), out = [];
  for (const e of entries) {
    if (e.kind === 'cashFee') fees.set(e.line, (fees.get(e.line) || 0) + cents(e.amount));
    else if (['payment', 'other', 'otherFix'].includes(e.kind)) by.set(e.ref, (by.get(e.ref) || []).concat([e]));
  }
  const entriesOf = (no) => by.get(no) || [], backing = lineBacking({ ties, deposits, depositKey, payOf });
  for (const o of marked) {
    const { payNos = [] } = o.corrects, mine = entriesOf(o.no);
    if (!payNos.length || payNos.some((n) => used.has(n)) || mine.length !== 1 || mine[0].id !== otherEntryId(o.no) || mine[0].dir !== 'out') continue;
    const x = overOf({ payNos, payOf, entriesOf, backing, feeOf: (k) => fees.get(k) || 0 });
    if (x.why || x.over !== cents(mine[0].amount)) continue;
    payNos.forEach((n) => used.add(n));
    out.push({ no: o.no, payNos, keys: x.keys, ids: [mine[0].id, ...payNos.flatMap((n) => entriesOf(n).map((e) => e.id))] });
  }
  return out;
}

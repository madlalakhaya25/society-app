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
// 2.108.0: two more shapes of the same mistake, still exact to the cent.
//   by hand   money paid ahead that an admin added by hand (entries, "crd-BP-…") and that was the same money as a payment. With a bank line tied to
//             it, it counts against that line; with none, it counts whole: it is money the app has and the bank does not.
//   inside    a payment with no bank line whose money is inside a payment of the SAME member that has one (R75 inside R300).
//   certain   a pair hides a difference, so when a free bank line of the same amount names that member near that day, it is refused: the money may
//             have come by itself. The admin who confirms sees every entry and every payment with its bank line, or that it has none (pairShows).
// Pure rules, no store access; adminpaircorrection.js reads the records and makes the mark.
import { cleanReason } from './proposals.js';
import { undoOtherBlock, dayText } from './otherundo.js';
import { saDay, whenMs } from './rules.js';
import { otherEntryId } from './ledger.js';
import { GONE } from './undoneline.js';
import { cents, rands } from './banklines.js';
import { byHand } from './payhistory.js';
import { useBackOf } from './advance.js';
import { rand } from './fmt.js';
import { HAND_ID, handBp, handName, pairedWords } from './pairwords.js';
import { handHints, namesOnly, payDays, NEAR_DAYS, takenOff, offWords } from './banktools.js';

const OTHER_NO = /^M-\d{4,6}$/, PAY_NO = /^P-\d{4,6}$/, DAY = 864e5;
/** At most this many payments and money added by hand with one correction (the admin who confirms looks at each one). */
export const PAIR_MAX = 6;
const uniq = (xs) => [...new Set(xs)];
const hand = (why) => ({ state: 'hand', why }), stale = (why) => ({ state: 'stale', why });
const list = (ids) => { const nos = ids.map((n) => (HAND_ID.test(n) ? handName(n) : n)); return nos.length > 1 ? `${nos.slice(0, -1).join(', ')} and ${nos[nos.length - 1]}` : nos[0] || ''; };
const short = (k) => String(k || '').slice(0, 7);

/** pairCorrection: { no: 'M-0004', payNos: ['P-0101', …], entries: ['crd-BP-0042-…', …], reason }; payNos or entries, or both. */
export function cleanPairing(x) {
  const r = x || {}, no = String(r.no || ''), sent = Array.isArray(r.payNos) ? r.payNos.map(String) : [], added = Array.isArray(r.entries) ? r.entries.map(String) : [];
  if (!OTHER_NO.test(no)) return { error: 'no must be the other money record that corrects them, like M-0004.' };
  if (!sent.every((n) => PAY_NO.test(n)) || uniq(sent).length !== sent.length || !(sent.length || added.length)) return { error: `${no}: payNos must be the payments it corrects, each once (P-0101).` };
  if (!added.every((n) => HAND_ID.test(n)) || uniq(added).length !== added.length) return { error: `${no}: entries must be the money added by hand it corrects, each once, as the ledger names it (crd-BP-0042-…).` };
  if (sent.length + added.length > PAIR_MAX) return { error: `${no}: at most ${PAIR_MAX} payments and money added by hand with one correction.` };
  const why = cleanReason(r.reason);
  return why.error ? { error: `${no}: ${why.error}` } : { no, payNos: sent.sort(), entries: added.sort(), reason: why.reason };
}

/** Why this ledger entry is not money added by hand that still counts, or ''. gone: the entries another entry took back. */
function handBlock(id, e, gone) {
  if (!e) return `${handName(id)} is not in the money ledger`;
  if (e.id !== id || !HAND_ID.test(id) || e.kind !== 'credit' || e.dir !== 'in' || !(cents(e.amount) > 0)) return `${id} is not money paid ahead an admin added by hand`;
  return gone.has(id) ? `${handName(id)} was taken back` : '';
}
/**
 * What the app counts of these payments and this money added by hand, and what their bank lines hold, in cents, over every statement: { why } or
 * { over, keys, each, bare }. over: how much they and the fees kept are more than the lines; each: { [no or entry]: its own, for one alone on its
 * lines (or with none) }; bare: the ones with no bank line.
 *   x: { payNos, entries, payOf: (no) => payment, handOf: (id) => the ledger entry of money added by hand, gone: Set of entries taken back,
 *        entriesOf: (no) => its ledger entries, backing (lineBacking), feeOf: (key) => cents kept as a fee }
 */
export function overOf({ payNos, entries = [], payOf, handOf = () => null, gone = new Set(), entriesOf, backing, feeOf = () => 0 }) {
  const keys = new Set(), each = {}, bare = [], all = [...payNos, ...entries];
  let over = 0;
  const count = (id, amt) => {
    const on = backing.keysOf(id);
    each[id] = on.every((k) => backing.at(k).nos.length === 1) ? amt - on.reduce((t, k) => t + backing.at(k).amt - feeOf(k), 0) : null;
    over += amt;
    on.forEach((k) => keys.add(k));
    if (!on.length) bare.push(id);
  };
  // 2.108.0: money inside another payment: one of the same member, not smaller, that has a bank line (its own line decides what is too high).
  const holds = (p) => payNos.some((n) => { const q = payOf(n); return n !== p.no && !!q && q.bp === p.bp && cents(q.amount) >= cents(p.amount) && backing.keysOf(n).length > 0; });
  for (const no of payNos) {
    const p = payOf(no);
    if (!p || p.status !== 'confirmed') return { why: `${no} is not a confirmed payment` };
    if (p.joinGroup) return { why: `${no} is in the joining fees group ${p.joinGroup}` };
    if (backing.loose.has(no)) return { why: `${no} has a bank record that is not a line of a saved bank statement` };
    if (!backing.keysOf(no).length && !holds(p)) return { why: `${no} has no bank line, so it is not known what it should have been (only a payment inside a payment of ${p.bp} that has one, in the same pair, can be paired)` };
    count(no, entriesOf(no).reduce((t, e) => t + cents(e.amount), 0));
  }
  for (const id of entries) {
    const e = handOf(id), why = handBlock(id, e, gone);
    if (why) return { why };
    count(id, cents(e.amount));
  }
  for (const k of keys) {
    const b = backing.at(k), more = b.nos.filter((n) => !all.includes(n));
    if (more.length) return { why: `bank line ${k.slice(0, 7)} is also ${list(more)}'s` };
    if (!(b.amt > 0)) return { why: `the amount of bank line ${k.slice(0, 7)} is not kept` };
    over += feeOf(k) - b.amt;
  }
  return { over, keys: [...keys].sort(), each, bare };
}

/**
 * Which payments that count (or wait) each bank line is, and its amount in cents, from the tie and deposit records. hands (2.108.0): the money
 * added by hand that is a bank line's, Map(entry => { key, amount }): it is on that line as a payment is.
 */
export function lineBacking({ ties = [], deposits = [], depositKey = new Map(), payOf = () => null, hands = new Map() }) {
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
  for (const [id, l] of hands) put(l.key, l.amount, [id]);
  return { loose, at: (k) => by.get(k) || { amt: 0, nos: [] }, keysOf: (n) => of.get(n) || [] };
}

/** May this other money record be a correction of payments? '' or why not (a plain, confirmed money out, not explained in another way). */
export function correctionBlock(o, entry) {
  const no = (o && o.no) || 'It';
  if (o && o.dir !== 'out') return `${no} is money in: only money out corrects payments counted too high`;
  if (o && o.corrects) return `${no} is already paired with ${pairedWords(o.corrects)}`;
  return undoOtherBlock(o, entry).replace(/\.$/, '');
}

/**
 * pairCorrection, checked (pure). facts: { o (the M record), entry (its ledger entry), bankLines (the saved money-out lines it explains),
 * others (every other money record), pays: Map(no => payment), entriesOf, backing, feeOf, saved: Map(key => saved line), boss, and (2.108.0) hands:
 * Map(entry id => { entry (its ledger entry), credit (its line in the member's credit log) }), gone, free (the free money-in lines), people }.
 * Returns { state: 'ok', diff: 0, amount (rands), keys } or { state: 'stale' | 'hand', why }.
 */
export function pairPlan(prop, f = {}) {
  const ch = (prop && prop.change) || {}, { o, pays = new Map(), hands = new Map(), others = [], free = [], people = [] } = f, payNos = ch.payNos || [], entries = ch.entries || [];
  const boss = (bp) => !!f.boss && String(bp).toUpperCase() === String(f.boss).toUpperCase();
  if (!o) return stale(`${ch.no} was not found`);
  const held = correctionBlock(o, f.entry);
  if (held) return (ch.amount != null ? stale : hand)(held);
  if (ch.amount != null && cents(o.amount) !== cents(ch.amount)) return stale(`${o.no} is ${rands(cents(o.amount))} now`);
  if ((f.bankLines || []).length) return hand(`${o.no} is money out in the bank (bank line ${String(f.bankLines[0]).slice(0, 7)}), so it is not a correction`);
  for (const no of payNos) {
    const p = pays.get(no), two = others.find((x) => x && x.corrects && (x.corrects.payNos || []).includes(no));
    if (!p) return stale(`${no} was not found`);
    if (boss(p.bp)) return hand(`${no} is the membership of the admin Claude works for`);
    if (two) return hand(`${no} is already paired with ${two.no}`);
  }
  const handOf = (id) => (hands.get(id) || {}).entry || null;
  for (const id of entries) {
    const two = others.find((x) => x && x.corrects && (x.corrects.entries || []).includes(id)), c = (hands.get(id) || {}).credit;
    if (boss(handBp(id))) return hand(`${handName(id)} is the membership of the admin Claude works for`);
    if (two) return hand(`${handName(id)} is already paired with ${two.no}`);
    if (!handOf(id)) return stale(`${handName(id)} was not found`);
    if (!byHand(c) || useBackOf(String(c.reason || '')) || cents(c.amount) !== cents(handOf(id).amount)) return hand(`${handName(id)} is not in the credit log as money an admin added for money paid in`);
  }
  const x = overOf({ payNos, entries, payOf: (n) => pays.get(n) || null, handOf, gone: f.gone, entriesOf: f.entriesOf, backing: f.backing, feeOf: f.feeOf });
  if (x.why) return hand(x.why);
  for (const k of x.keys) { const l = (f.saved || new Map()).get(k); if (!l || cents(l.in) !== f.backing.at(k).amt) return hand(`bank line ${k.slice(0, 7)} is not saved, or not for the amount on its record`); }
  // One counted right by itself is left out, unless it is there to show whose money the same member's one with no bank line is.
  const all = [...payNos, ...entries], bpOf = (n) => handBp(n) || (pays.get(n) || {}).bp, right = all.find((n) => x.each[n] != null && x.each[n] <= 0 && !x.bare.some((b) => bpOf(b) === bpOf(n)));
  if (right) return hand(`${list([right])} is not counted too high: leave it out`);
  if (x.over !== cents(o.amount)) return hand(`${list(all)} ${all.length > 1 ? 'are' : 'is'} ${rands(x.over)} more than the bank, and ${o.no} is ${rands(cents(o.amount))}: a pair must be exact`);
  if (ch.lineKeys && JSON.stringify(ch.lineKeys) !== JSON.stringify(x.keys)) return stale('the bank lines of these payments changed since Claude proposed this');
  for (const id of x.bare) { const why = ownLine(id, { p: pays.get(id), e: handOf(id), free, people }); if (why) return hand(why); }
  return { state: 'ok', diff: 0, amount: cents(o.amount) / 100, keys: x.keys };
}

/**
 * 2.108.0: could a free bank line be the money of this one, which has none? Why, or ''. Money added by hand: the rule Claude's ties to it use
 * (banktools.handHints: the same amount, from 7 days before to 1 day after it, naming that member alone). A payment: the same amount, naming that
 * member alone, within NEAR_DAYS of its paid date or a date on its slip; with no date at all, on any day.
 */
function ownLine(id, { p, e, free, people }) {
  let key = '';
  if (e) { const r = handHints({ entries: [{ id, bp: handBp(id), amount: e.amount, day: e.day }], lines: free, people }); key = [...r.hints.map((h) => h.lineKey), ...r.several.flatMap((s) => s.lines)][0] || ''; } else {
    const days = payDays(p), near = (d) => !days.length || days.some((x) => Math.abs(Date.parse(x) - Date.parse(d)) <= NEAR_DAYS * DAY);
    key = (free.find((l) => cents(l.in) === cents(p.amount) && near(l.d) && namesOnly(l.desc, p.bp, people)) || {}).key || '';
  }
  return key ? `${list([id])} has no bank line, but free bank line ${short(key)} is ${rands(cents((e || p).amount))} and names ${handBp(id) || p.bp}: it may be that money, so look at that line first` : '';
}

/** What the money added by hand is, kept on the proposal so every page can say it: [{ id, bp, amount, day }]. */
export const handsOf = (entries, handOf) => (entries || []).map((id) => { const e = handOf(id) || {}; return { id, bp: handBp(id), amount: cents(e.amount) / 100, day: e.day || '' }; });

/** 2.108.0: what the admin who confirms sees next to the bank lines (pure): [[what, words]], one for each entry and payment. No names. */
export function pairShows({ payNos = [], entries = [] }, { pays, hands, backing, saved }) {
  const lines = (id) => backing.keysOf(id).map((k) => `bank line ${short(k)}, ${rands(backing.at(k).amt)} on ${dayText((saved.get(k) || {}).d)}`).join(' and ');
  const pay = (n) => { const p = pays.get(n) || {}; return `${p.bp || ''}, ${rand(p.amount)}, paid ${dayText(p.paidOn) || 'with no date'}. ${lines(n) ? `Its ${lines(n)}` : `No bank line: its money is inside another payment of ${p.bp} here`}`; };
  return [...entries.map((id) => { const e = (hands.get(id) || {}).entry || {}; return ['Money paid ahead', `${handBp(id)}, ${dayText(e.day)}, ${rand(e.amount)}. Added by hand, ${lines(id) || 'no bank line'}`]; }),
    ...payNos.map((n) => [n, pay(n)])];
}

/**
 * 2.108.0: was the money added by hand taken off the member again (pure)? One line a member, from their credit log: a pair is not refused for it,
 * because the money may have been used for a contribution first, but the admins should know. credit: { [bp]: { credits, changes } }.
 */
export function offNotes(entries, hands, credit) {
  return uniq((entries || []).map(handBp)).map((bp) => {
    const mine = entries.filter((id) => handBp(id) === bp).map((id) => (hands.get(id) || {}).credit).filter(Boolean).sort((a, b) => whenMs(a.at) - whenMs(b.at)), left = mine.length ? takenOff(mine[0], credit[bp] || {}) : [];
    return `${bp}: ${rand(mine.reduce((t, c) => t + cents(c.amount), 0) / 100)} added by hand. ${left.length ? `Money paid ahead an admin took off after that: ${offWords(left, (t) => dayText(saDay(t)))}.` : 'The credit log shows no admin taking money paid ahead off after that: check that it was.'}`;
  });
}

/** Put back: the mark this proposal made is still there. */
export function pairBackPlan(orig, { o } = {}) {
  if (!o) return stale(`${((orig || {}).change || {}).no} was not found`);
  if (!o.corrects || o.corrects.prop !== orig.no) return hand(`${o.no} is not paired by ${orig.no} any more`);
  return { state: 'ok', diff: 0 };
}

/**
 * The pairs Bank vs app counts together (pure): [{ no, payNos, entries, hands (handsOf), keys, ids (their ledger entries) }]. Each is worked out from the records as
 * they are now; one that is not exact any more (a payment undone or set to its real amount, a line moved, the money out undone) is left
 * out, so both sides show. A payment, and money added by hand, is only ever in one pair. handLines (2.108.0): the money added by hand that is a bank
 * line's, Map(entry => { key, amount }). A pair made before 2.108.0 (no entries on it) is read as it was then: its payments and their lines.
 */
export function pairsOf({ others = [], entries = [], payOf = () => null, ties = [], deposits = [], depositKey = new Map(), handLines = new Map() }) {
  const marked = (others || []).filter((o) => o && o.corrects && o.status === 'confirmed' && o.dir === 'out').sort((a, b) => (a.no < b.no ? -1 : 1));
  if (!marked.length) return [];
  const by = new Map(), fees = new Map(), hand = new Map(), gone = new Set(), used = new Set(), out = [];
  for (const e of entries) {
    if (e.reverses) gone.add(e.reverses);
    if (e.kind === 'credit') hand.set(e.id, e);
    else if (e.kind === 'cashFee') fees.set(e.line, (fees.get(e.line) || 0) + cents(e.amount));
    else if (['payment', 'other', 'otherFix'].includes(e.kind)) by.set(e.ref, (by.get(e.ref) || []).concat([e]));
  }
  const entriesOf = (no) => by.get(no) || [], handOf = (id) => hand.get(id) || null, records = { ties, deposits, depositKey, payOf };
  const backing = lineBacking({ ...records, hands: handLines }), before = lineBacking(records);
  for (const o of marked) {
    const { payNos = [], entries: added = [] } = o.corrects, all = [...payNos, ...added], mine = entriesOf(o.no);
    if (!all.length || all.some((n) => used.has(n)) || mine.length !== 1 || mine[0].id !== otherEntryId(o.no) || mine[0].dir !== 'out') continue;
    const x = overOf({ payNos, entries: added, payOf, handOf, gone, entriesOf, backing: o.corrects.entries ? backing : before, feeOf: (k) => fees.get(k) || 0 });
    if (x.why || x.over !== cents(mine[0].amount)) continue;
    all.forEach((n) => used.add(n));
    out.push({ no: o.no, payNos, entries: added, hands: handsOf(added, handOf), keys: x.keys, ids: [mine[0].id, ...payNos.flatMap((n) => entriesOf(n).map((e) => e.id)), ...added] });
  }
  return out;
}

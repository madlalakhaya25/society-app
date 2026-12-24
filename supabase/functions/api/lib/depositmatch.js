// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.73.0, cash deposit slips and their bank lines (the owner, 24 Dec 2026: "some [cash deposits] on the bank statements do have reference
// number somewhere, or the name somewhere… the most important is the time, cash deposit slips do have the time and dates, and we can
// almost figure out from the statements"). Pure functions, used by tiematch.js (the screen, the save and the night run find the same
// pairs). A cash deposit (method "Cash deposit" only) is looked for only on its own rules:
//   candidates  money-in lines of exactly its amount, on the slip's date (or the paid date when the slip has none) or one day either side;
//               never a line that names another member (their BP number, name or cellphone number and not this member's).
//   automatic   (rule cd-ref) the member's BP number, or every word of the reference typed on the slip (at least 2 real words), is in the
//               line, it is the only candidate with it, and no other payment (any method, confirmed or waiting) points at that line.
//               tiematch.js then accepts it only when its own grid agrees nothing else could be that line or that payment (the t0 test),
//               before t0 and t1; else it is shown likely, not ticked.
//   likely      two admins, as every likely tie: (cd-name) the depositor's name or the payer's name read from the slip (at least 2 real
//               words), or the member's own name, in one line and nothing else fits either side; (cd-time) several payments of the same
//               amount on the same day, each with a slip time, and as many free lines of that amount that day: paired in order, the
//               earliest slip time with the earliest line (the running balance gives the order of a day's lines; the statement has no
//               times). The time only ever breaks a tie between lines of the same amount and day; it never ties one line by itself.
// Words common to many lines or to the slips of several members (the society's name, "cash deposit") never count. A line "names
// someone else" by a BP number, a name, a cellphone number, the payer register or the payer memory. A tie keeps its rule, the rules
// version (tiematch.js RULE_VERSION, 3 from 2.73.0) and its facts as numbers and yes/no only (never a name or a line's words); Put
// back (noAuto, never tied by the app again), the super admin's off switch and the night run work as for t0 and t1 (adminbankgap.js).
// A tie is a note: it never moves money and never confirms a payment. Cash batches (CB-…, cash handed to an admin) are not deposits
// and are never matched here.

const c = (v) => Math.round(Number(v || 0) * 100);
const DAY = 864e5;
const apart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;

/**
 * The ways of paying that are cash paid in at a bank branch or an ATM. Never "Bank deposit": the app saves every payment recorded from
 * a bank statement line with that word (Record for BP, Record all, split, group), and most of those are EFTs with a BP number.
 */
export const DEPOSIT_METHODS = ['Cash deposit'];
export const isDepositMethod = (m) => DEPOSIT_METHODS.includes(m);
/** The rules' names, kept on each tie (their version is tiematch.js RULE_VERSION, set there). */
export const RULES = { ref: 'cd-ref', name: 'cd-name', time: 'cd-time' };
/** Another payment within this much of a line's amount (tiematch NEAR_CENTS) can be that line: it stops a deposit tie. */
const RIVAL_CENTS = 500;
/** A deposit's bank line is on the slip's day or one day either side. */
export const DEPOSIT_DAYS = 1;
/** A word in this many free lines or more is common (a surname many members share, the society's name): it never counts alone. */
export const COMMON_LINES = 4;
/** Words that say nothing about who paid. */
const STOP = new Set(['cash', 'deposit', 'deposits', 'deposited', 'depositor', 'atm', 'branch', 'teller', 'payment', 'payments', 'received', 'receive', 'ref',
  'reference', 'capitec', 'bank', 'the', 'and', 'for', 'from', 'immediate', 'payshap', 'transfer', 'society', 'burial', 'funeral', 'contribution',
  'contributions', 'money', 'pay', 'paid', 'levy', 'notes', 'coins', 'mrs', 'miss', 'mr', 'ms']);
const wordsOf = (s) => (String(s || '').toLowerCase().match(/[a-z]{3,}/g) || []);

/** What a deposit's slip adds to tiematch.payRow: its time ("14:32") and the depositor's name as printed (phone's or Claude's read). */
export function depositRow(p) {
  const pr = (p && p.proofRead) || {}, rr = p && p.robotRead && p.robotRead.confidence !== 'low' ? p.robotRead : {};
  const t = [pr.time, ...(pr.times || []), rr.time].find((x) => /^\d\d:\d\d$/.test(String(x || ''))) || '';
  return { slipTime: t, slipName: String(pr.depositor || '') };
}

/**
 * The order of each day's lines from the running balance (pure): Map(line key => position in its day, 0 first). A line's balance
 * before it is its balance after it less what came in, plus what went out and the fee; the line before it ends on that balance. A
 * day whose lines do not make one chain (two lines with the same balance before them, a line missing) gets no positions: no order.
 */
export function lineOrder(lines) {
  const byDay = new Map();
  for (const l of lines || []) if (l && l.key && l.d && l.bal != null) (byDay.get(l.d) || byDay.set(l.d, []).get(l.d)).push(l);
  const pos = new Map();
  for (const day of byDay.values()) {
    const before = (l) => c(l.bal) - c(l.in) + c(l.out) + c(l.fee);
    const byBefore = new Map();
    let clash = false;
    for (const l of day) { const b = before(l); if (byBefore.has(b)) clash = true; byBefore.set(b, l); }
    if (clash) continue;
    const afters = new Set(day.map((l) => c(l.bal)));
    const starts = day.filter((l) => !afters.has(before(l)));
    if (starts.length !== 1) continue;
    const chain = [];
    for (let cur = starts[0]; cur && chain.length <= day.length; cur = byBefore.get(c(cur.bal))) chain.push(cur);
    if (chain.length !== day.length) continue;
    chain.forEach((l, i) => pos.set(l.key, i));
  }
  return pos;
}

/** The day a deposit's line is looked for on: the slip's own date when it has one, else the paid date. */
const baseDay = (p) => ((p.slipDates || [])[0] || p.paidOn || '');

/**
 * Pair cash deposit payments with money-in lines (pure).
 *   lines:   free money-in lines [{ key, d, desc, in, bal }]   pays: free confirmed payments (tiematch.payRow with depositRow)
 *   waiting: payments waiting for a check (they compete for a line; never tied here)   who: Map(line key => tiematch.whoOf)
 *   order:   lineOrder of the statement's lines (all of them, for the chain)
 * Returns { auto: [tie], likely: [tie], used: { keys: Set, nos: Set } }, each tie in tiematch's shape with rule, facts (numbers and
 * yes/no only), cash: true, and for cd-time the set it belongs to (set: dropped together). tiematch adds ruleV.
 */
export function depositMatch({ lines = [], pays = [], waiting = [], who = new Map(), order = new Map() } = {}) {
  const ins = lines.filter((l) => l && l.key && c(l.in) > 0);
  const deps = pays.filter((p) => isDepositMethod(p.method));
  const all = [...pays, ...waiting];
  // Common words: in COMMON_LINES lines or more, or on the slips of two or more members.
  const lineCount = new Map();
  for (const l of ins) for (const w of new Set(wordsOf(l.desc))) lineCount.set(w, (lineCount.get(w) || 0) + 1);
  const byWord = new Map();
  for (const p of all) for (const w of new Set([p.proofRef, p.slipRef, p.slipName, p.slipPayer, p.bankRef].flatMap(wordsOf))) (byWord.get(w) || byWord.set(w, new Set()).get(w)).add(p.bp);
  const real = (w) => !STOP.has(w) && (lineCount.get(w) || 0) < COMMON_LINES && (byWord.get(w) || new Set()).size < 2;
  const lineWords = new Map(ins.map((l) => [l.key, new Set(wordsOf(l.desc))]));
  // Every real word of the text is in the line, and there are at least 2 of them.
  const allIn = (text, l) => { const ws = [...new Set(wordsOf(text))].filter(real); return ws.length >= 2 && ws.every((w) => lineWords.get(l.key).has(w)); };
  const whoOf = (l) => who.get(l.key) || { bps: [], pays: [], names: [], cells: [], mem: [] };

  /** How a line points at a payment: 'other' (it names someone else), 'bp', 'ref', 'name' or ''. */
  const ev = (l, p) => {
    const w = whoOf(l);
    if (w.bps.length) return w.bps.length === 1 && w.bps[0] === p.bp ? 'bp' : w.bps.includes(p.bp) ? '' : 'other';
    const named = [...new Set([...(w.names || []), ...(w.cells || []), ...(w.pays || []), ...(w.mem || []).map((m) => m.bp)])];
    if (named.length && !named.includes(p.bp)) return 'other';
    if (allIn(p.proofRef, l) || allIn(p.slipRef, l)) return 'ref';
    if (allIn(p.slipName, l) || allIn(p.slipPayer, l) || allIn(p.bankRef, l) || (named.length === 1 && named[0] === p.bp)) return 'name';
    return '';
  };
  const near = (l, p, days = DEPOSIT_DAYS) => c(l.in) === c(p.amount) && apart(l.d, baseDay(p)) <= days;
  const usedL = new Set(), usedP = new Set(), auto = [], likely = [];
  const tie = (ls, ps, rule, why, facts, extra = {}) => ({ keys: ls.map((l) => l.key), payNos: ps.map((p) => p.no), bps: [...new Set(ps.map((p) => p.bp))],
    bank: ls.reduce((t, l) => t + c(l.in), 0), app: ps.reduce((t, p) => t + c(p.amount), 0), days: Math.round(Math.max(...ls.map((l, i) => apart(l.d, ps[i] ? ps[i].paidOn : ps[0].paidOn)))),
    why, strong: true, rule, facts: { bank: c(ls[0].in), app: c(ps[0].amount), deposit: true, ...facts }, cash: true, ...extra });
  const dayWord = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

  // One line for one deposit, by its BP number, its slip's reference or a name: the only one both ways.
  const pairs = [];
  for (const p of deps) {
    const cand = ins.filter((l) => near(l, p)).map((l) => ({ l, e: ev(l, p) })).filter((x) => x.e && x.e !== 'other');
    if (cand.length !== 1) continue;
    const { l, e } = cand[0];
    // Another payment (any method, confirmed or waiting) that this line could be: then a person decides.
    const rivals = all.filter((q) => q.no !== p.no && Math.abs(c(q.amount) - c(l.in)) <= RIVAL_CENTS && apart(l.d, isDepositMethod(q.method) ? baseDay(q) : q.paidOn) <= 3 && ['bp', 'ref', 'name'].includes(ev(l, q)));
    if (rivals.length) continue;
    pairs.push({ l, p, e });
  }
  // A line claimed by two deposits is left to a person.
  const claims = new Map();
  for (const x of pairs) claims.set(x.l.key, (claims.get(x.l.key) || 0) + 1);
  for (const { l, p, e } of pairs) {
    if (claims.get(l.key) !== 1) continue;
    const days = Math.round(apart(l.d, baseDay(p)));
    const evs = { days, ev: e, bpInRef: e === 'bp', ref: e === 'ref', name: e === 'name', slipDate: !!(p.slipDates || []).length };
    usedL.add(l.key); usedP.add(p.no);
    if (e === 'bp' || e === 'ref') auto.push(tie([l], [p], RULES.ref, `Cash deposit: same amount, ${dayWord(days)} from the slip, ${e === 'bp' ? 'the BP number in the reference' : 'the reference typed on the slip is in the line'}, and nothing else fits`, evs));
    else likely.push(tie([l], [p], RULES.name, `Cash deposit: same amount, ${dayWord(days)} from the slip, the name on the slip is in the line, and nothing else fits`, evs));
  }

  // The time on the slips puts same-amount deposits of one day in the bank's order.
  const groups = new Map();
  for (const p of deps) {
    if (usedP.has(p.no)) continue;
    const k = `${c(p.amount)}|${baseDay(p)}`;
    (groups.get(k) || groups.set(k, []).get(k)).push(p);
  }
  for (const ps of groups.values()) {
    if (ps.length < 2 || ps.some((p) => !p.slipTime) || new Set(ps.map((p) => p.slipTime)).size !== ps.length) continue;
    const bps = new Set(ps.map((p) => p.bp)), day = baseDay(ps[0]);
    const ls = ins.filter((l) => !usedL.has(l.key) && l.d === day && c(l.in) === c(ps[0].amount));
    if (ls.length !== ps.length || ls.some((l) => !order.has(l.key))) continue;
    // Never a line that names someone outside the group, nor another payment (not in the group) that could be one of these lines.
    if (ls.some((l) => ps.every((p) => ev(l, p) === 'other'))) continue;
    if (all.some((q) => !ps.includes(q) && !usedP.has(q.no) && ls.some((l) => c(q.amount) === c(l.in) && apart(l.d, isDepositMethod(q.method) ? baseDay(q) : q.paidOn) <= DEPOSIT_DAYS))) continue;
    const byTime = [...ps].sort((a, b) => (a.slipTime < b.slipTime ? -1 : 1)), byLine = [...ls].sort((a, b) => order.get(a.key) - order.get(b.key));
    // Each pair must agree with what its line says (a BP number or a name in a line is never overruled by a time).
    if (byLine.some((l, i) => ev(l, byTime[i]) === 'other' || (whoOf(l).bps.length && !whoOf(l).bps.includes(byTime[i].bp)))) continue;
    byLine.forEach((l, i) => {
      const p = byTime[i];
      usedL.add(l.key); usedP.add(p.no);
      likely.push(tie([l], [p], RULES.time, `Cash deposit: same amount on the same day as ${ps.length - 1} more; the slip times are in the bank's order (${i + 1} of ${ps.length})`,
        { days: 0, ev: 'time', time: true, pairs: ps.length, place: i + 1, members: bps.size }, { set: `time:${byLine[0].key}` }));
    });
  }
  return { auto, likely, used: { keys: usedL, nos: usedP } };
}

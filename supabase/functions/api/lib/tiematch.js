// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.56.0, Bank vs app: which money-in bank line is which confirmed payment, for many lines at once (the owner, 23 December 2026: no
// more tying lines one by one). Used by the screen, the night run and Claude, so all three find the same pairs. Pure functions only:
// a tie is a note that a bank line holds a payment's money; it never moves money (as adminSettleLines). Two tiers:
//   certain  the app ties it by itself (when a statement is saved and every night), logged "by the app", and "Put back" undoes it:
//            the same amount (or exactly R5 more on a cash deposit, the cash deposit fee kept by the society), dates at most 3 days apart, the payment's BP
//            number is the only one in the reference (or no BP number, and the payer register says this payer pays for that member),
//            and it is the only possible pair on both sides: no other line could be this payment, and no other payment (confirmed or
//            waiting for a check) could be this line.
//   likely   one admin ticks "Tie all N" and a different full admin approves them in one tap (fix kind tieLines): a BP number that
//            is not unique, a family member's BP number with a payer who pays for both, the member's name, the name or reference on
//            the slip, or only the same amount on the same day (shown, never ticked by itself); within R5 and 7 days. Also one line
//            split across members (a line that names several BP numbers) and up to 4 lines of one member for one payment.
// One BP reader for the whole app (payers.js refBps: "Bpoo42" is BP-0042), and the payer register.
// 2.59.0 (R3): three more ways to know a line's member, each only ever "likely" (two admins): the payer memory (payers.js memoryMap:
// this payer's name was tied to this member before, by approved ties), the member's own cellphone number in the reference (0821234567,
// 082 123 4567, 27821234567, +27 82 123 4567), and what was read from the payment's slip (the phone's or Claude's read: the same
// amount, a date at most 3 days from the bank's, and nothing else that fits either side). The payer memory makes a tie certain only
// together with the payment's own reference in the line (the amount, the dates and uniqueness as always). A cellphone number is only
// compared here: it is never put in a tie, a reason or a log.
// 2.72.0 (auto-linking, option 1; the owner said "build it" on 24 Dec 2026): a second certain rule, and every certain tie says which
// rule made it (rule, RULE_VERSION) with its facts in numbers only (days, amounts, "BP in the reference"):
//   t0  the rule above: one bank line and one payment, the only possible pair on both sides.
//   t1  same member, same amount, in date order: lines that name one member's BP number (and no other) and that member's confirmed
//       payments of exactly the same amount, at most 3 days apart, as many lines as payments. They are paired oldest with oldest. Never
//       when any of those lines could be another member's payment (or a payment still waiting for a check), or any of those payments
//       could be another line: then they stay likely, for two admins. A swap inside one member and one amount moves no money.
// 2.75.0 (cash deposit slips, depositmatch.js): cd-ref, a cash deposit whose BP number or typed slip reference is in its one line (the
//       exact amount, a day either side of the slip), accepted only when nothing else could be that line or that payment here either
//       (the same test as t0). It is decided before t0 and t1. cd-name and cd-time are only likely; one of them is dropped when t0 or t1
//       ties any of its lines or payments, so one rule decides each line. RULE_VERSION 3.
// 2.106.0: rivals, every payment that could be a line, with how strongly it points there, also when another one was chosen: "Also possible"
//       on Bank and app (rowfit.js). It decides nothing: which line is tied to which payment is as before.
import { refBps, last4Of, lineFacts, matchPayers, payerText, samePerson, cleanName, memoryKey } from './payers.js';
import { depositMatch, depositRow, lineOrder } from './depositmatch.js';
import { rand } from './fmt.js';

const c = (v) => Math.round(Number(v || 0) * 100);
const DAY = 864e5;
const apart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
/** Certain: at most this many days between the paid date and the bank date. */
export const CERTAIN_DAYS = 3;
/** Likely: at most this many days, and this many rand either way. */
export const LIKELY_DAYS = 7;
export const NEAR_CENTS = 500;
/** A cash deposit may be exactly this much more than the payment: the cash deposit fee (R5) the member added, kept by the society (the owner, 24 Dec 2026). */
export const CASH_EXTRA = 500;
/** The most lines grouped into one payment, and payments one line is split across. */
export const MAX_GROUP = 4;
/** 2.72.0: the version of the certain rules, kept on every tie the app makes (1: t0 alone, 2.56.0; 2: t0 and t1; 3: and cd-ref, 2.75.0). */
export const RULE_VERSION = 3;
/** The certain rules in plain words (for the log and the screen; never a name). */
export const RULES = Object.freeze({ t0: 'BP number (or a linked payer), the only pair', t1: 'Same member, same amount, in date order',
  'cd-ref': 'Cash deposit: BP number or the slip reference, the only pair', 'cd-name': 'Cash deposit: the name on the slip', 'cd-time': 'Cash deposit: slip times in the bank order' });
const isCashLine = (desc) => /\b(?:cash|atm)\b/i.test(String(desc || ''));
const words = (s) => String(s || '').toLowerCase().match(/[a-z]+/g) || [];
const refWords = (s) => (String(s || '').toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length > 1 || /[a-z]/.test(w));
/** Does the bank line contain every word of this reference (typed by the admin, or read from the slip)? */
const refIn = (ref, desc) => { const r = refWords(ref), d = new Set(refWords(desc)); return r.length > 0 && r.some((w) => w.length > 2) && r.every((w) => d.has(w)); };

/** A cellphone number as 10 digits ("0821234567") from digits typed with 0, 27 or +27 in front; '' when it is not one. */
const asCell = (d) => (/^0[1-9]\d{8}$/.test(d) ? d : /^27[1-9]\d{8}$/.test(d) ? `0${d.slice(2)}` : '');
/**
 * Where the South African cellphone numbers are in a text, as [{ cell (10 digits), from, to }]: 0821234567, 082 123 4567,
 * 0821 234 567, 082-123-4567, 27821234567 and +27 82 123 4567 (groups of digits with one space or dash between). Never part of a
 * longer number (an account number). Pure; nothing is kept.
 */
function cellSpots(text) {
  const t = String(text || ''), out = [];
  for (const run of t.matchAll(/\+?\d+(?:[ -]\d+)*/g)) {
    const groups = [...run[0].matchAll(/\d+/g)].map((g) => ({ d: g[0], at: run.index + g.index }));
    for (let i = 0; i < groups.length; i++) {
      let d = '';
      for (let j = i; j < groups.length && d.length < 11; j++) {
        d += groups[j].d;
        const cell = asCell(d);
        if (cell && (j === groups.length - 1 || d.length === 11 || !asCell(d + groups[j + 1].d))) {
          const from = groups[i].at - (i === 0 && run[0].startsWith('+') ? 1 : 0);
          out.push({ cell, from, to: groups[j].at + groups[j].d.length });
          i = j;
          break;
        }
      }
    }
  }
  return out;
}
/** The South African cellphone numbers in a text, as 10 digits, each once. */
export const cellsIn = (text) => [...new Set(cellSpots(text).map((x) => x.cell))];
/** The text with its cellphone numbers taken out (so "0821 234 567" is never read as BP-0821). */
const noCells = (text) => { let t = String(text || ''); for (const x of cellSpots(t).reverse()) t = `${t.slice(0, x.from)} ${t.slice(x.to)}`; return t; };

/**
 * What a line says about who paid (pure): { bps, pays (register), names (members whose surname and first name or initial are in it),
 * mem (2.59.0: [{ bp, n }] the payer memory says this name paid for), cells (2.59.0: members whose own cellphone number is in it) }.
 * people: [{ bp, n, s, c (cellphone) }]; memory: payers.memoryMap.
 */
export function whoOf(desc, { payers = [], people = [], memory = new Map() } = {}) {
  const cellNos = cellsIn(desc);
  // A cellphone number is never read as a BP number ("0821 234 567" would be BP-0821).
  const plain = cellNos.length ? noCells(desc) : String(desc);
  const bps = refBps(plain, last4Of(plain));
  const pays = [...new Set(matchPayers(lineFacts(plain), payers).flatMap((p) => p.pays || []))];
  const ref = new Set(words(plain.replace(/^(payshap payment received|immediate payment received|payment received|atm cash deposit|cash deposit)\s*:?/i, '')));
  const names = [], cells = [];
  for (const p of people || []) {
    if (cellNos.length && p.c && cellNos.includes(String(p.c)) && !cells.includes(p.bp)) cells.push(p.bp);
    const sn = String(p.s || '').toLowerCase().split(/[ /-]+/).filter((x) => x.length > 1);
    if (!sn.length || !sn.every((x) => ref.has(x))) continue;
    const fn = String(p.n || '').toLowerCase().split(/[ -]+/).filter(Boolean);
    if (fn.some((x) => x.length > 1 && ref.has(x)) || [...ref].some((x) => x.length === 1 && fn.some((f) => f[0] === x))) names.push(p.bp);
  }
  const text = memory && memory.size ? payerText(plain) : '';
  const mem = text ? (memory.get(text) || []).map((x) => ({ bp: x.bp, n: x.n })) : [];
  return { bps, pays, names, mem, cells, ...(text && mem.length ? { text } : {}) };
}

/** Did the slip's payer name (Claude's read) name the same person as the bank line? */
const slipNameIn = (p, desc) => { const a = cleanName(p.slipPayer || ''); return !!a && samePerson(a, desc); };

/**
 * How strongly a line points at a payment's member: [kind, weight], or ['', 0]. 2.59.0: the member's cellphone number, the payer
 * memory and the slip's payer name; with several members for one cellphone number or one remembered payer, a lower weight.
 */
function evidence(who, line, p) {
  if (who.bps.length === 1 && who.bps[0] === p.bp) return ['bp', 8];
  if (!who.bps.length && who.pays.includes(p.bp)) return ['payer', 7];
  if (who.cells.length === 1 && who.cells[0] === p.bp) return ['cell', 7];
  if (refIn(p.bankRef, line.desc) || refIn(p.proofRef, line.desc) || refIn(p.slipRef, line.desc) || slipNameIn(p, line.desc)) return ['ref', 6];
  if (who.mem.length === 1 && who.mem[0].bp === p.bp) return ['memory', 6];
  if (who.names.length === 1 && who.names[0] === p.bp) return ['name', 5];
  if (who.cells.length > 1 && who.cells.includes(p.bp)) return ['cells', 4];
  if (who.mem.length > 1 && who.mem.some((m) => m.bp === p.bp)) return ['memory', 4];
  if (who.bps.length > 1 && who.bps.includes(p.bp)) return ['bps', 3];
  if (who.bps.length && !who.bps.includes(p.bp) && who.pays.includes(p.bp)) return ['family', 3];
  return ['', 0];
}
/** The payer memory and the payment's own reference both point at this payment (memory alone is never certain). */
const memAndRef = (who, line, p) => who.mem.some((m) => m.bp === p.bp) && (refIn(p.bankRef, line.desc) || refIn(p.proofRef, line.desc) || refIn(p.slipRef, line.desc));
/** The slip read on the payment shows the line's amount, on a date at most CERTAIN_DAYS from the bank's (2.59.0). */
const slipFits = (line, p) => (p.slipAmounts || []).some((a) => c(a) === c(line.in)) && (p.slipDates || []).some((d) => apart(d, line.d) <= CERTAIN_DAYS);

/** How the amounts fit: 'exact', 'cash' (R5 more on a cash deposit), 'near' (within R5) or ''. */
function amountFit(line, p) {
  const d = c(line.in) - c(p.amount);
  if (d === 0) return 'exact';
  if (d === CASH_EXTRA && isCashLine(line.desc)) return 'cash';
  return Math.abs(d) <= NEAR_CENTS ? 'near' : '';
}
const WHY = { bp: 'the BP number in the reference', payer: 'a payer the admins linked to this member', ref: 'the name or reference on the slip', name: "the member's name", bps: 'one of the BP numbers in the reference', family: 'a BP number the same payer also pays for', amount: 'only the same amount on the same day',
  cell: "the member's cellphone number in the reference", cells: 'a cellphone number in the reference that several members have', memory: 'this payer paid for this member before',
  memref: 'this payer paid for this member before, and the reference on the slip is in the line', slip: 'the amount and date read from the slip, and nothing else fits' };
/** What a payment needs for the matching (the same everywhere: the screen, the night run and the gap). Slip reads stay on the server. */
export function payRow(p) {
  const pr = p.proofRead || {}, rr = p.robotRead && p.robotRead.confidence !== 'low' ? p.robotRead : {};
  return { no: p.no, bp: p.bp, amount: Number(p.amount || 0), paidOn: String(p.paidOn || ''), method: p.method || '', bankRef: p.bankRef || '', proofRef: pr.ref || '',
    slipRef: rr.reference || '', slipPayer: rr.payer || '',
    slipAmounts: [...(pr.amounts || []), ...(rr.amount != null ? [rr.amount] : [])].map(Number).filter((v) => v > 0),
    slipDates: [...(pr.dates || []), ...(rr.date ? [rr.date] : [])].filter((d) => /^20\d\d-\d\d-\d\d$/.test(String(d))), ...depositRow(p) };
}

/**
 * Pair money-in bank lines with confirmed payments (pure).
 *   lines:   money-in lines with no tie yet [{ key, d, desc, in }]
 *   pays:    confirmed payments with no bank line yet [{ no, bp, amount, paidOn, method, bankRef, proofRef }]
 *   waiting: payments still waiting for a check (same shape): a line that could be one of them is not certain, and is listed as waiting
 *   payers:  the payer register (payers/{PY-…}: { pays, names, bank, last4 }); people: [{ bp, n (first names), s (surname), c (cellphone) }]
 *   memory:  the payer memory (payers.memoryMap), 2.59.0
 * Pays may carry slip reads (payRow: slipRef, slipPayer, slipAmounts, slipDates). Returns { certain: [tie], likely: [tie], waiting: [{ key, nos, bp, why }], who: Map(line key => whoOf) }, each tie
 * { keys, payNos, bps, bank (cents), app (cents), days, why, strong, mem? ({ key, bp }: the payer memory record that made it, for Forget; never its words) }.
 * A line and a payment are in one tie at most. 2.106.0: and rivals: Map(line key => [{ no, bp, ev, fit, days }], the strongest first).
 */
export function tieMatch({ lines = [], pays = [], waiting = [], payers = [], people = [], memory = new Map(), allLines = [] } = {}) {
  const open = lines.filter((l) => l && l.key && c(l.in) > 0);
  const who = new Map(open.map((l) => [l.key, whoOf(l.desc, { payers, people, memory })]));
  // 2.75.0: cash deposits on their own rules (depositmatch.js; allLines: the statement's lines, for the order of a day's lines). Their
  // pairs are checked against everything below before they count (see the certain stage).
  const dep = depositMatch({ lines: open, pays, waiting, who, order: lineOrder(allLines.length ? allLines : open) });
  const ins = open;
  const fits = (l, p) => {
    const wh = who.get(l.key);
    let [ev, w] = evidence(wh, l, p);
    const a = amountFit(l, p), days = apart(l.d, p.paidOn), exact = a === 'exact' || a === 'cash';
    // 2.59.0: the payer memory with the payment's own reference in the line may be certain; the memory alone never is.
    const mr = memAndRef(wh, l, p);
    if (mr && ev !== 'bp' && ev !== 'payer') [ev, w] = ['memref', 7];
    // 2.59.0: only the slip's amount and date (counted below: strong only when nothing else fits either side).
    if (!ev && a === 'exact' && slipFits(l, p)) [ev, w] = ['slip', 4];
    return { ev, w, a, days, possible: !!ev && !!a && days <= LIKELY_DAYS, certain: (ev === 'bp' || ev === 'payer' || ev === 'memref') && exact && days <= CERTAIN_DAYS };
  };
  const all = [...pays.map((p) => ({ ...p, wait: false })), ...waiting.map((p) => ({ ...p, wait: true }))];
  const grid = new Map(); // line key => [{ p, f }]
  for (const l of ins) grid.set(l.key, all.map((p) => ({ p, f: fits(l, p) })).filter((x) => x.f.possible));
  const forPay = new Map();
  for (const l of ins) for (const x of grid.get(l.key)) forPay.set(x.p.no, (forPay.get(x.p.no) || []).concat([l]));
  // A slip-only pair is ticked by itself only when it is the only slip pair of its line and of its payment.
  const slipLine = new Map(), slipPay = new Map();
  for (const l of ins) for (const x of grid.get(l.key)) if (x.f.ev === 'slip') { slipLine.set(l.key, (slipLine.get(l.key) || 0) + 1); slipPay.set(x.p.no, (slipPay.get(x.p.no) || 0) + 1); }
  const slipOnly = (l, p) => slipLine.get(l.key) === 1 && slipPay.get(p.no) === 1;
  const memOf = (l, ev, ps) => (['memory', 'memref'].includes(ev) && who.get(l.key).text ? { mem: { key: memoryKey(who.get(l.key).text), bp: ps[0].bp } } : {});
  const tie = (ls, ps, why, strong, days, ev = '') => ({ keys: ls.map((l) => l.key), payNos: ps.map((p) => p.no), bps: [...new Set(ps.map((p) => p.bp))],
    bank: ls.reduce((t, l) => t + c(l.in), 0), app: ps.reduce((t, p) => t + c(p.amount), 0), days: Math.round(days), why, strong, ...(ls.length === 1 && ps.length === 1 ? memOf(ls[0], ev, ps) : {}) });
  // 2.72.0: what the app keeps on a certain tie: the rule, its version and its facts (numbers only, never a line's words).
  const certainTie = (l, p, f, rule, n = 1) => ({ ...tie([l], [p], `${rule === 't1' ? `Same member and amount, ${n} lines and ${n} payments paired in date order` : 'Same amount'}${f.a === 'cash' ? ' (and R5 for the cash deposit)' : ''}, ${Math.round(f.days)} ${Math.round(f.days) === 1 ? 'day' : 'days'} apart, ${WHY[f.ev]}`, true, f.days, f.ev),
    rule, ruleV: RULE_VERSION, facts: { days: Math.round(f.days), bank: c(l.in), app: c(p.amount), bpInRef: f.ev === 'bp', ev: f.ev, cash: f.a === 'cash', ...(rule === 't1' ? { pairs: n } : {}) } });
  const certain = [], likely = [], waits = [], lineUsed = new Set(), payUsed = new Set();
  // 2.75.0, cd-ref: a cash deposit tied by its BP number or slip reference, only when no other payment (waiting ones too) could be its
  // line and no other line could be its payment (tiematch's own grid, the test t0 uses). Otherwise a person decides: it is shown likely.
  const only = (t) => (grid.get(t.keys[0]) || []).every((x) => x.p.no === t.payNos[0]) && (forPay.get(t.payNos[0]) || []).every((l) => l.key === t.keys[0]);
  const depLikely = [];
  for (const t of dep.auto) {
    if (!only(t)) { depLikely.push({ ...t, ruleV: RULE_VERSION, strong: false, why: t.why.replace(/, and nothing else fits$/, '; another payment or line could fit too') }); continue; }
    certain.push({ ...t, ruleV: RULE_VERSION });
    lineUsed.add(t.keys[0]); payUsed.add(t.payNos[0]);
  }
  // Certain: the only possible pair on both sides.
  for (const l of ins) {
    if (lineUsed.has(l.key)) continue;
    const g = grid.get(l.key);
    if (g.length !== 1 || g[0].p.wait || !g[0].f.certain) continue;
    const p = g[0].p;
    if ((forPay.get(p.no) || []).length !== 1) continue;
    certain.push(certainTie(l, p, g[0].f, 't0'));
    lineUsed.add(l.key); payUsed.add(p.no);
  }
  // 2.72.0, t1: same member, same amount, in date order (sameMember below).
  for (const set of sameMember({ ins, pays, who, grid, forPay, lineUsed, payUsed })) {
    for (const [l, p] of set) {
      certain.push(certainTie(l, p, { ev: 'bp', a: 'exact', days: apart(l.d, p.paidOn) }, 't1', set.length));
      lineUsed.add(l.key); payUsed.add(p.no);
    }
  }
  // 2.75.0: the likely cash deposit ties (cd-name, cd-time, and a cd-ref that was not the only pair). One is dropped (a cd-time set as a
  // whole) when t0 or t1 tied any of its lines or payments: one rule decides each line. The rest keep their lines and payments from
  // the likely pairs below.
  const taken = (t) => t.keys.some((k) => lineUsed.has(k)) || t.payNos.some((n) => payUsed.has(n));
  const depAll = [...depLikely, ...dep.likely.map((t) => ({ ...t, ruleV: RULE_VERSION }))];
  const lost = new Set(depAll.filter(taken).map((t) => t.set || t.keys[0]));
  const depKept = depAll.filter((t) => !lost.has(t.set || t.keys[0]));
  for (const t of depKept) { t.keys.forEach((k) => lineUsed.add(k)); t.payNos.forEach((n) => payUsed.add(n)); }
  // Likely, one to one: best first (the strongest link, the exact amount, the closest date).
  const pairs = [];
  for (const l of ins) {
    if (lineUsed.has(l.key)) continue;
    for (const { p, f } of grid.get(l.key)) pairs.push({ l, p, f, score: f.w * 10 + (f.a === 'exact' ? 4 : f.a === 'cash' ? 3 : 0) + Math.max(0, 3 - f.days) });
    // Only the same amount on the same day, for a line that names nobody: shown, never ticked by itself.
    const w = who.get(l.key);
    if (!w.bps.length && !w.pays.length && !w.names.length && !w.cells.length && !w.mem.length) {
      for (const p of all) if (!p.wait && c(p.amount) === c(l.in) && apart(p.paidOn, l.d) <= 1) pairs.push({ l, p, f: { ev: 'amount', a: 'exact', days: apart(p.paidOn, l.d) }, score: 1 });
    }
  }
  pairs.sort((a, b) => b.score - a.score || a.f.days - b.f.days || (a.l.key < b.l.key ? -1 : 1) || (a.p.no < b.p.no ? -1 : 1));
  for (const x of pairs) {
    if (lineUsed.has(x.l.key) || payUsed.has(x.p.no)) continue;
    lineUsed.add(x.l.key); payUsed.add(x.p.no);
    if (x.p.wait) waits.push({ key: x.l.key, nos: [x.p.no], bp: x.p.bp, why: `In the bank: ${x.p.no} can be confirmed (${WHY[x.f.ev]})` });
    else {
      const memN = x.f.ev === 'memory' || x.f.ev === 'memref' ? ((who.get(x.l.key).mem.find((m) => m.bp === x.p.bp) || {}).n || 0) : 0;
      // 2.99.2: the slip alone never beats a line that names another member (their BP number or cellphone number): shown, not ticked.
      const w = who.get(x.l.key), named = x.f.ev === 'slip' && w.bps.length + w.cells.length > 0;
      const why = named ? 'the amount and date read from the slip, but the line names another member: look at the slip and the line'
        : x.f.ev === 'slip' && !slipOnly(x.l, x.p) ? 'the amount and date read from the slip (another slip or line fits too)' : `${WHY[x.f.ev]}${memN ? ` (${memN} ${memN === 1 ? 'tie' : 'ties'})` : ''}`;
      likely.push(tie([x.l], [x.p], `${x.f.a === 'exact' ? 'Same amount' : x.f.a === 'cash' ? 'R5 more (the cash deposit fee, kept by the society)' : 'Within R5'}, ${Math.round(x.f.days)} ${Math.round(x.f.days) === 1 ? 'day' : 'days'} apart, ${why}`,
        x.f.ev !== 'amount' && !named && (x.f.ev !== 'slip' || slipOnly(x.l, x.p)), x.f.days, x.f.ev));
    }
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
    const pool = ins.filter((l) => !lineUsed.has(l.key) && apart(l.d, p.paidOn) <= LIKELY_DAYS && ['bp', 'payer', 'name', 'cell', 'memory'].includes(evidence(who.get(l.key), l, p)[0])).slice(0, 12);
    if (pool.length < 2) continue;
    const pick = combo(pool.map((l) => c(l.in)), [c(p.amount)], 2);
    if (!pick) continue;
    const ls = pick.map((i) => pool[i]);
    ls.forEach((l) => lineUsed.add(l.key)); payUsed.add(p.no);
    likely.push(tie(ls, [p], `${ls.length} bank lines of ${p.bp} add up to ${p.no} exactly`, true, Math.max(...ls.map((l) => apart(l.d, p.paidOn)))));
  }
  // 2.106.0: for the admins to read only. The payments of the grid, then (one line) those with only the same amount, at most a day apart.
  const rivals = new Map();
  for (const l of ins) {
    const g = grid.get(l.key), had = new Set(g.map((x) => x.p.no)), score = (x) => x.f.w * 10 + (x.f.a === 'near' ? 0 : 4) - x.f.days / 10;
    const same = all.filter((p) => !had.has(p.no) && c(p.amount) === c(l.in) && apart(p.paidOn, l.d) <= 1).map((p) => ({ p, f: { ev: 'amount', w: 0, a: 'exact', days: apart(p.paidOn, l.d) } }));
    rivals.set(l.key, [...g, ...same].sort((a, b) => score(b) - score(a) || (a.p.no < b.p.no ? -1 : 1)).map(({ p, f }) => ({ no: p.no, bp: p.bp, ev: f.ev, fit: f.a, days: Math.round(f.days) })));
  }
  return { certain, likely: [...depKept, ...likely], waiting: waits, who, rivals };
}

/**
 * 2.72.0, t1 (pure): the sets of [line, payment] pairs that are certain because they stay inside one member and one amount. For each
 * member and exact amount, the free lines that name that member's BP number and no other, and the member's free confirmed payments of
 * that amount, joined when at most CERTAIN_DAYS apart. A joined set is certain only when it has as many lines as payments (2 or more),
 * no line of it could be any other payment (another member's, or one waiting for a check: tiematch's grid), no payment of it could be
 * any other line, and pairing them oldest with oldest leaves every pair at most CERTAIN_DAYS apart. Anything else stays likely.
 */
export function sameMember({ ins, pays, who, grid, forPay, lineUsed = new Set(), payUsed = new Set() }) {
  const groups = new Map(); // "BP-0042|7500" => { ls, ps }
  const g = (k) => { if (!groups.has(k)) groups.set(k, { ls: [], ps: [] }); return groups.get(k); };
  for (const l of ins) { const w = who.get(l.key); if (!lineUsed.has(l.key) && w && w.bps.length === 1) g(`${w.bps[0]}|${c(l.in)}`).ls.push(l); }
  for (const p of pays) if (!payUsed.has(p.no) && p.bp && groups.has(`${p.bp}|${c(p.amount)}`)) g(`${p.bp}|${c(p.amount)}`).ps.push(p);
  const out = [];
  for (const { ls, ps } of groups.values()) {
    if (ls.length < 2 || ps.length < 2) continue;
    // The joined sets inside the group (a line and a payment at most CERTAIN_DAYS apart are joined).
    const up = new Map(), find = (x) => { while (up.get(x) !== x) x = up.get(x); return x; };
    for (const x of [...ls.map((l) => `l:${l.key}`), ...ps.map((p) => `p:${p.no}`)]) up.set(x, x);
    for (const l of ls) for (const p of ps) if (apart(l.d, p.paidOn) <= CERTAIN_DAYS) up.set(find(`l:${l.key}`), find(`p:${p.no}`));
    const sets = new Map();
    for (const l of ls) { const r = find(`l:${l.key}`); if (!sets.has(r)) sets.set(r, { ls: [], ps: [] }); sets.get(r).ls.push(l); }
    for (const p of ps) { const r = find(`p:${p.no}`); if (!sets.has(r)) sets.set(r, { ls: [], ps: [] }); sets.get(r).ps.push(p); }
    for (const s of sets.values()) {
      if (s.ls.length < 2 || s.ls.length !== s.ps.length) continue;
      const nos = new Set(s.ps.map((p) => p.no)), keys = new Set(s.ls.map((l) => l.key));
      // Nothing outside the set could be one of its lines or payments (another member, a waiting payment, a line further away).
      if (!s.ls.every((l) => (grid.get(l.key) || []).every((x) => nos.has(x.p.no) && !x.p.wait))) continue;
      if (!s.ps.every((p) => (forPay.get(p.no) || []).every((l) => keys.has(l.key)))) continue;
      const L = s.ls.slice().sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.key < b.key ? -1 : 1));
      const P = s.ps.slice().sort((a, b) => (a.paidOn < b.paidOn ? -1 : a.paidOn > b.paidOn ? 1 : a.no < b.no ? -1 : 1));
      const pairs = L.map((l, i) => [l, P[i]]);
      if (pairs.every(([l, p]) => apart(l.d, p.paidOn) <= CERTAIN_DAYS)) out.push(pairs);
    }
  }
  return out;
}

/**
 * 2.104.0: whether one bank line may be this payment's when an admin chooses it at the confirm (pure). who: whoOf(line.desc, ...). Returns
 * { why: why not, or '', ev: what points at the member (evidence, '' when only the amount and the date do), fit: 'exact' | 'cash' | 'near',
 * days }. Never a line that names another member (their BP number or cellphone number), nor a line of less than the payment.
 */
export function lineFor(p, line, who) {
  const row = payRow(p), days = apart(line.d, row.paidOn), fit = amountFit(line, row), [ev] = evidence(who, line, row);
  const R = (v) => rand(c(v) / 100), others = who.bps.filter((b) => b !== p.bp), cells = who.cells.filter((b) => b !== p.bp);
  const why = !(c(line.in) > 0) ? 'That bank line is not money in.'
    : others.length ? `That bank line names ${others.join(' and ')}, another member, not only ${p.bp}. Choose another line, or say why there is none.`
      : cells.length && !who.cells.includes(p.bp) ? `That bank line has the cellphone number of ${cells.join(' and ')}, another member. Choose another line, or say why there is none.`
        : !fit ? `That bank line is ${R(line.in)}, but ${p.no} is ${R(p.amount)}. A payment and its bank line are at most R5 apart.`
          : c(line.in) < c(p.amount) ? `That bank line is ${R(line.in)}, less than ${p.no} (${R(p.amount)}). Correct the amount first.`
            : !(days <= LIKELY_DAYS) ? `That bank line is of ${line.d}, more than ${LIKELY_DAYS} days from the paid date of ${p.no}. Correct the paid date first, or say why there is no line.` : '';
  return { why, ev, fit, days };
}
/** The lines to offer for payment p, best first (pure): lineFor says yes, at most CERTAIN_DAYS apart. Returns [{ line, ev, fit, days }]. */
export function linesFor(p, lines, ctx = {}) {
  const w = { bp: 8, payer: 7, cell: 7, ref: 6, memory: 6, name: 5, cells: 4, family: 3 }, f = { exact: 4, cash: 3 };
  const score = (x) => (w[x.ev] || 0) * 10 + (f[x.fit] || 0) + (CERTAIN_DAYS - x.days);
  return (lines || []).filter((l) => l && l.key && c(l.in) >= c(p.amount) && apart(l.d, p.paidOn) <= CERTAIN_DAYS)
    .map((line) => ({ line, ...lineFor(p, line, whoOf(line.desc, ctx)) })).filter((x) => !x.why).map(({ why, ...x }) => x)
    .sort((a, b) => score(b) - score(a) || (a.line.key < b.line.key ? -1 : 1));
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

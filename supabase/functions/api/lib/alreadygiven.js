// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.109.0: was the difference of a payment smaller than its bank line already given? "Payments smaller than their bank line" offered a
// top-up on every one of them, but for most an admin had added the difference by hand, as money paid ahead, before top-ups existed. A
// top-up would then give the member the same money twice. This file says for each row what the member's credit history shows (pure;
// admintopup.js and adminbankgap.js read the records):
//   given   money was added by hand on the bank line's or the paid date's day, a day either side, or the day the payment was recorded or
//           confirmed, and it is the difference (R25), the difference with the cash deposit fee still in it (R75 for a top-up of R70), or
//           the whole line (R100) with the rest taken off again, so the difference stays. What an admin took off after it is counted as
//           taken from it whenever it could be (banktools.takenOff): only what surely stays was given.
//   ties    the payment is tied to two bank lines or more: one may be another payment's, or money added by hand, so the ties come first.
//   check   something fits but it is not sure: a few days later, taken off again, counted for another payment here, tied to a line of its
//           own, or a free bank line of the same amount names the member. The row stays as it was, with one line that says so.
// One entry added by hand explains one payment only. No mark: the difference is still the member's (a top-up). Only ever a warning on an
// ask, never a stop (admintopup.js handOk). Amounts and days only: never a name, never what an admin typed.
import * as rules from './rules.js';
import { takenOff, offWords, entryOf, tieWindow, handTied } from './banktools.js';
import { isCreditMoneyIn } from './ledger.js';
import { memberCreditLine } from './reads.js';
import { mergeHistory } from './credits.js';
import { useBackOf } from './advance.js';
import { bankRecords } from './topup.js';
import { refBps } from './payers.js';
import { rand } from './fmt.js';

const DAY = 864e5, CENT = 0.005;
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const same = (a, b) => Math.abs(a - b) < CENT;
const dayOf = (v) => { const t = rules.whenMs(v); return t ? rules.saDay(t) : ''; };
const apart = (a, b) => (a && b ? Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / DAY) : Infinity);
const says = (ms) => rules.saShort(ms);

/** The money an admin added by hand in a member's credit history: [{ c, amount, day, at }], oldest first. */
const handsOf = (history) => history.filter((c) => c && Number(c.amount) > 0 && memberCreditLine(c).reason === 'Added by an admin')
  .map((c) => ({ c, amount: c2(c.amount), at: rules.whenMs(c.at) || 0, day: dayOf(c.at) }));
/** Its own money in, that an admin added: not a correction, not the credit of another payment, not a contribution given back. */
const ownMoney = (c, no) => (isCreditMoneyIn(c) && !useBackOf(String(c.reason || ''))) || (String(c.by || '') !== 'The app' && String(c.ref || '') === no);
/** The take-offs after h that could be part of it: no larger than it, unless no other money added by hand before them could hold them. */
const offOf = (h, hands, history, changes) => takenOff(h.c, { credits: history, changes })
  .filter((t) => -t.amount <= h.amount + CENT || !hands.some((x) => x !== h && x.at < t.at && x.amount + CENT >= -t.amount));

/** What of a row an entry of this amount could be: 0 the difference, 1 the difference and the deposit fee, 2 the whole bank line, or null. */
const kindOf = (amount, r) => (same(amount, r.diff) ? 0 : Number(r.fee) > 0 && same(amount, c2(r.diff + r.fee)) ? 1 : r.line != null && same(amount, r.line) ? 2 : null);

const TWICE = 'If that was this money, do not top up: it would be counted twice.';
const added = (h) => `${rand(h.amount)} was added by hand`;
const offPart = (h) => (h.off.length ? `, and an admin took ${offWords(h.off, says)} off after that` : '');
/** The words of a mark: say, for a list; ask, for the warning before a top-up is asked (kept on the top-up, for the admin who confirms). */
function words(state, h, r, more = '') {
  if (state === 'ties') {
    const amts = r.lines.map((l) => rand(l.amount)), n = amts.length === 2 ? 'two' : amts.length;
    return { state, say: `Tied to ${n} bank lines. Look at the ties first.`, ask: `${r.no} is tied to ${n} bank lines (${amts.slice(0, -1).join(', ')} and ${amts[amts.length - 1]}): one may be another payment's, or money added by hand. Look at the ties first. If one is, do not top up: it would be counted twice.` };
  }
  const when = says(h.at), ask = `${added(h)} as money paid ahead on ${when}${offPart(h)}${more}. ${TWICE}`;
  if (state === 'given') return { state, amount: h.amount, d: h.day, say: `${added(h)} on ${when}${same(h.left, h.amount) ? '' : `, and ${rand(h.left)} of it stays`}. Do not top up.`, ask };
  return { state, amount: h.amount, d: h.day, say: `Check first: ${added(h)} on ${when}${offPart(h)}${more}. It may be this money.`, ask };
}

/**
 * The mark of each row (pure): Map(payment => { state: 'given' | 'ties' | 'check', say, ask, amount, d }); a row with none is not in it.
 *   rows: topup.smallerThanLine's rows ({ no, bp, diff, fee, line, lines: [{ d, amount }], d }), every row of the members in them, so one
 *         entry is never counted for two payments
 *   payOf: (no) => the payment (paidOn, decidedAt, receivedAt)
 *   creditOf: (bp) => { log: member.creditLog, docs: the member's credit documents, changes: their credit changes }
 *   bank: { lines: the saved bank lines, depKey }, with deposits and lines (the statement line records), to know which lines are free
 */
export function givenMarks(rows, { payOf = () => null, creditOf = () => ({}), bank = {}, deposits = [], lines = [] } = {}) {
  const out = new Map(), fits = [], of = new Map(), saved = bank.lines || [];
  const held = new Set(saved.filter(handTied).map((l) => l.handTie.entry));
  let used = null;
  // A free bank line of the same amount that names this member alone may be the money of the entry, so it is not surely this difference.
  const freeLine = (h, bp) => saved.some((l) => same(c2(l.in), h.amount) && tieWindow(h.day, l.d) && !handTied(l) && !(used ||= bankRecords(deposits, lines, bank).byKey).has(l.key)
    && ((b) => b.length === 1 && b[0] === bp)(refBps(String(l.desc || ''))));
  for (const r of rows) {
    if ((r.lines || []).length > 1) { out.set(r.no, words('ties', null, r)); continue; }
    if (!of.has(r.bp)) {
      const { log = [], docs = [], changes = [] } = creditOf(r.bp) || {}, history = mergeHistory(log, docs), hands = handsOf(history);
      of.set(r.bp, hands.map((h) => { const off = offOf(h, hands, history, changes); return { ...h, off, left: Math.max(0, c2(h.amount + off.reduce((t, x) => t + x.amount, 0))) }; }));
    }
    const p = payOf(r.no) || {}, days = [...(r.lines || []).map((l) => l.d), p.paidOn].filter(Boolean), just = [dayOf(p.decidedAt), dayOf(p.receivedAt)];
    for (const h of of.get(r.bp)) {
      const kind = kindOf(h.amount, r);
      if (kind == null) continue;
      const dist = Math.min(...days.map((d) => apart(d, h.day))), near = dist <= 1 || just.includes(h.day);
      if (!near && (kind === 2 || !days.some((d) => tieWindow(h.day, d)))) continue;
      // The whole line added by hand counts only once the rest was taken off again; untouched, it could be other money.
      const stays = h.left + CENT >= r.diff && (kind !== 2 || h.left <= c2(r.diff + Number(r.fee || 0)) + CENT);
      fits.push({ r, h, kind, dist, near, sure: near && stays && ownMoney(h.c, r.no) && !held.has(entryOf(r.bp, h.c)) && !freeLine(h, r.bp) });
    }
  }
  // The best fit first: the exact difference, then the closest day, then the oldest row.
  fits.sort((a, b) => a.kind - b.kind || a.dist - b.dist || (a.r.d < b.r.d ? -1 : a.r.d > b.r.d ? 1 : a.r.no < b.r.no ? -1 : 1));
  const taken = new Map();
  for (const f of fits) if (f.sure && !out.has(f.r.no) && !taken.has(f.h)) { taken.set(f.h, f.r.no); out.set(f.r.no, words('given', f.h, f.r)); }
  for (const f of fits.sort((a, b) => taken.has(a.h) - taken.has(b.h))) if (!out.has(f.r.no)) out.set(f.r.no, words('check', f.h, f.r, taken.has(f.h) ? `, counted for ${taken.get(f.h)} here` : ''));
  return out;
}

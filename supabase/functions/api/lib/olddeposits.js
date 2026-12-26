// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.92.8, the old deposits list: close and retire (the owner, 26 Dec 2026). Before every statement upload kept every line (2.56.0),
// admins typed bank deposits in by hand ("Add a deposit"). The ones still open (38 on 26 Dec, typed 15 to 23 Nov) are the same money as
// lines of the saved statement, which "Say who paid" on This statement already shows: two lists of one money. Here, for each open deposit
// typed by hand, the saved line(s) it can be (pure, so the unit tests and the read-only count of the live data use the same rules):
//   certain   one line: the same amount to the cent, within NEAR_DAYS days, the same day or the same BP number or name in both, no
//             other open deposit points at it the same way, and no used line fits as well (that money may be recorded already)
//   possible  a few lines of that amount near that day: an admin picks one
//   none      no free line fits: the deposit is set aside with a reason, as before
// A line already used (tied to a payment, recorded as a deposit, set aside, a note, money added by hand, a payment moved off it) is never
// suggested. A line that names another member's BP number than the deposit is never suggested either. Linking a deposit to its line
// (adminolddeposits.js) closes the deposit ("on statement") and leaves the line where it is, in Say who paid: no money moves.
import { cents, ON_LINE } from './banklines.js';

/** The status of a deposit typed by hand that two lists showed, closed into its saved bank line. Never a claim on the line. */
export { ON_LINE };
/** A saved line this many days or fewer from the typed date can be the deposit. */
export const NEAR_DAYS = 3;
/** The most lines offered for one deposit. */
export const MAX_PICKS = 5;
/** Words that say nothing about who paid (as depositmatch.js). */
const STOP = new Set(['cash', 'deposit', 'deposits', 'deposited', 'depositor', 'atm', 'branch', 'teller', 'payment', 'payments', 'received', 'receive', 'ref',
  'reference', 'capitec', 'bank', 'the', 'and', 'for', 'from', 'immediate', 'payshap', 'transfer', 'society', 'burial', 'funeral', 'contribution',
  'contributions', 'money', 'pay', 'paid', 'levy', 'notes', 'coins', 'mrs', 'miss', 'mr', 'ms', 'eft', 'credit', 'online', 'app', 'busizwe', 'phuthuma']);

/** The BP numbers a text names in the form "BP 12", "BP-0012", "bp0012" (as numbers, each once). Bare numbers are never read. */
export const bpsIn = (text) => [...new Set([...String(text || '').matchAll(/\bbp[\s\-.:#]*0*(\d{1,5})(?!\d)/gi)].map((m) => Number(m[1])).filter((n) => n > 0))];
/** The words of 3 letters or more that may say who paid (a name), each once. */
export const wordsIn = (text) => [...new Set((String(text || '').toLowerCase().match(/[a-z]{3,}/g) || []).filter((w) => !STOP.has(w)))];
const apart = (a, b) => Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / 864e5);

/** What the typed words and the line's words share (pure): { bp, word, clash (both name BP numbers, none the same) }. */
export function agree(typed, desc) {
  const a = bpsIn(typed), b = bpsIn(desc), w = new Set(wordsIn(desc));
  const bp = a.some((n) => b.includes(n));
  return { bp, word: wordsIn(typed).some((x) => w.has(x)), clash: !!a.length && !!b.length && !bp };
}

/** Which of two fits is better (a sort order): the same BP number, then the same name, then the same day, then the nearer day. */
const rank = (x, y) => (y.bp - x.bp) || (y.word - x.word) || (y.same - x.same) || (x.days - y.days);
/** The lines that can be this deposit, best first: [{ line, same, bp, word, days }]. */
function nearOf(d, lines) {
  const c = cents(d.amount);
  return lines.filter((l) => cents(l.in) === c && apart(l.d, d.date) <= NEAR_DAYS)
    .map((l) => ({ line: l, same: l.d === d.date, days: apart(l.d, d.date), ...agree(d.desc, l.desc) })).filter((x) => !x.clash)
    .sort((x, y) => rank(x, y) || String(x.line.key).localeCompare(String(y.line.key)));
}
/** The one line a deposit points at, or null: those with the same BP number, else the same name, else the same day; one left, and it agrees on one. */
function bestOf(near) {
  let pool = near;
  if (pool.some((x) => x.bp)) pool = pool.filter((x) => x.bp);
  else if (pool.some((x) => x.word)) pool = pool.filter((x) => x.word);
  if (pool.length > 1 && pool.some((x) => x.same)) pool = pool.filter((x) => x.same);
  return pool.length === 1 && (pool[0].same || pool[0].bp || pool[0].word) ? pool[0] : null;
}
const whyOf = (x) => [x.bp ? 'the same BP number' : '', x.word ? 'the same name' : '', x.same ? 'the same day' : `${x.days} ${x.days === 1 ? 'day' : 'days'} apart`].filter(Boolean).join(', ');

/**
 * The saved line(s) for each open deposit typed by hand (pure).
 *   deposits: the open deposits typed by hand ({ id, date, desc, amount })
 *   lines:    every saved bank line ({ key, d, desc, in, out, bal })
 *   used:     Map(line key => what uses it, in a few words: "P-0123", "a note"): never suggested
 *   depKey:   banklines.depositKeys (read only: the one line of a deposit's exact date and amount). A deposit it gives a free line can
 *             only be linked: set aside, that line would count as dealt with on This statement (bankgap.js), and its money is not.
 * Returns Map(deposit id => { answer: 'certain' | 'possible' | 'none', lines: [{ key, d, desc, in, bal, why }], taken (the used lines that
 * fit, when not certain): [{ key, d, what, why }], aside (true: Set aside is offered) }). Never certain when a used line fits as well.
 */
export function findLines({ deposits = [], lines = [], used = new Map(), depKey = new Map() } = {}) {
  const money = (lines || []).filter((l) => l && l.key && cents(l.in) > 0 && !(cents(l.out) > 0));
  const free = money.filter((l) => !used.has(l.key)), freeKeys = new Set(free.map((l) => l.key));
  const taken = money.filter((l) => used.has(l.key));
  const near = new Map(), best = new Map(), count = new Map(), gone = new Map();
  for (const d of deposits || []) {
    if (!d || !d.id) continue;
    const n = nearOf(d, free), u = nearOf(d, taken);
    // A used line that fits as well as the best free one (34 of the 38 on 26 Dec had a recorded line of their day and amount): the deposit
    // may be that money, recorded already, so no free line is certain; the admin sees both and picks, or sets it aside.
    const b0 = bestOf(n), b = b0 && !(u.length && rank(u[0], b0) <= 0) ? b0 : null;
    near.set(d.id, n); best.set(d.id, b); gone.set(d.id, u);
    if (b) count.set(b.line.key, (count.get(b.line.key) || 0) + 1);
  }
  const pub = (x) => ({ key: x.line.key, d: x.line.d, desc: x.line.desc || '', in: Number(x.line.in), bal: Number(x.line.bal || 0), why: whyOf(x) });
  const out = new Map();
  for (const d of deposits || []) {
    if (!d || !d.id) continue;
    const n = near.get(d.id), b = best.get(d.id), sure = !!b && count.get(b.line.key) === 1;
    const answer = sure ? 'certain' : n.length ? 'possible' : 'none';
    // The used lines that fit, best first, on every row that is not certain: "recorded already as P-0123" is often the answer.
    const took = sure ? [] : gone.get(d.id).slice(0, 3).map((x) => ({ key: x.line.key, d: x.line.d, what: used.get(x.line.key), why: whyOf(x) }));
    out.set(d.id, { answer, lines: sure ? [pub(b)] : n.slice(0, MAX_PICKS).map(pub), taken: took, aside: answer !== 'certain' && !freeKeys.has(depKey.get(d.id)) });
  }
  return out;
}

/** The answers counted (pure): { certain, possible, none }. */
export const countAnswers = (found) => [...found.values()].reduce((t, x) => ({ ...t, [x.answer]: t[x.answer] + 1 }), { certain: 0, possible: 0, none: 0 });

/**
 * Why this deposit cannot be linked to this line now, or '' (pure; checked again in the save). x: the deposit as read in the save; found:
 * findLines' answer for it, worked out on the server just before.
 */
export function linkBlock(x, key, found) {
  if (!x || !found) return 'That deposit is not an open deposit typed by hand (it may have been dealt with already). Open the list again.';
  if (!found.lines.some((l) => l.key === key)) return 'That bank line is not one of the lines this deposit can be (it may be used now). Open the list again.';
  if (found.answer === 'certain' && found.lines[0].key !== key) return 'Link it to the line found for it.';
  return '';
}

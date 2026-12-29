// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.117.0, "Match it to its bank line" (Bank and app): other money IN that an admin recorded by hand (M-…) and the bank line it came from are one
// thing shown twice, once on each side. Other money OUT is matched to its line by the app or with "Correct it to the bank line" (moneyout.js);
// money in had nothing. The match is the one of "Join to money added by hand" (joinHand, adminhandjoin.js): the line keeps which entry it is
// (bankLines handTie, private/handTies), here the ledger entry of the M- number, so Bank vs app, the nightly check and everything that asks whether
// a line is free read it already. No money moves. These are the pure rules; adminothermatch.js reads the records and saves.
import { handTied } from './banklines.js';
import { rand } from './fmt.js';

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100, short = (k) => String(k || '').slice(0, 7);
const apart = (a, b) => (a && b ? Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / 864e5) : Infinity);
/** The line is this many days or less from the day of the entry, either side. */
export const MATCH_DAYS = 3;
/** The ledger entry of other money (ledger.otherEntryId), and its M- number, or ''. */
export const OTHER_ENTRY = /^oth-(M-\d{4,6})$/;
export const otherNoOf = (entry) => (OTHER_ENTRY.exec(String(entry || '')) || [])[1] || '';
/** What a line's tie is to, in words: money added by hand of a member, or other money in. */
export const tiedTo = (t) => (otherNoOf(t && t.entry) ? `other money in ${otherNoOf(t.entry)}, ${rand(t.amount)} on ${t.day}` : `${t.bp}'s ${rand(t.amount)} added by hand on ${t.day}`);

/** Why this other money cannot be matched to a line, or ''. o: the others record; e: its ledger entry. */
export function otherStop(o, e) {
  if (!o) return 'that other money was not found';
  if (o.dir !== 'in') return `${o.no} is money out`;
  if (o.status !== 'confirmed') return `${o.no} is ${o.status === 'undone' ? 'undone' : 'not confirmed'}`;
  if (o.line || o.booking) return `${o.no} was booked from its bank line`;
  if (o.corrects) return `${o.no} is paired with what it corrects`;
  if (o.reverses || o.reversedBy) return `${o.no} puts other money back, or was put back`;
  if ((o.fixes || []).length || o.amountNow != null || o.bankLine) return `${o.no} was corrected`;
  if (!e || e.dir !== 'in' || c2(e.amount) !== c2(o.amount)) return `the ledger entry of ${o.no} is missing or not ${rand(o.amount)}`;
  return '';
}

/** The free money-in lines that fit an entry on the amount to the cent and the days: [{ key, entry }], nearest day first. entry: { id, amount, day }. */
export const matchFits = (entry, lines, handTies = {}) => (handTies[entry.id] || !(c2(entry.amount) > 0) ? [] : (lines || [])
  .filter((l) => l && !handTied(l) && !l.park && !Number(l.out) && c2(l.in) === c2(entry.amount) && apart(l.d, entry.day) <= MATCH_DAYS)
  .sort((a, b) => apart(a.d, entry.day) - apart(b.d, entry.day) || (a.d < b.d ? -1 : 1)).map((l) => ({ key: l.key, entry: entry.id })));

/**
 * The match, checked (pure), when it is asked and again in the save. f: { other, ledgerEntry, line (saved), lineTie (its statementLines record),
 * lineDeps (deposits from it), fitDeps (deposits typed by hand of its day and money), handTies }. change: { lineKey, entry }.
 * Returns { state: 'ok', amount, day } or { state: 'hand', why }.
 */
export function matchPlan(change, { other = null, ledgerEntry = null, line = null, lineTie = null, lineDeps = [], fitDeps = [], handTies = {} } = {}) {
  const hand = (why) => ({ state: 'hand', why }), k = `bank line ${short(change.lineKey)}`, stop = otherStop(other, ledgerEntry);
  if (stop) return hand(stop);
  if (handTies[change.entry]) return hand(`${other.no} is matched to bank line ${short(handTies[change.entry].key)} already`);
  if (!line) return hand(`${k} is not saved`);
  if (handTied(line)) return hand(`${k} is tied to other money already`);
  if (!(c2(line.in) > 0) || c2(line.out) > 0) return hand(`${k} is not money in`);
  if (line.park) return hand(`${k} is parked in Bank vs app`);
  if (lineTie) return hand(`${k} is already ${(lineTie.payNos || []).length ? `tied to ${lineTie.payNos.join(', ')}` : 'dealt with (a note, a group or a booking)'}`);
  if (lineDeps.some((d) => d && ['assigned', 'set aside', 'open'].includes(d.status))) return hand(`${k} was recorded as a deposit`);
  if (((line.suggest || {}).payNos || []).length) return hand(`${k} is suggested for ${line.suggest.payNos.join(', ')}`);
  if (line.movedOff) return hand(`${k} had a payment moved off it`);
  if (c2(line.in) !== c2(other.amount)) return hand(`${k} is ${rand(line.in)}, ${other.no} is ${rand(other.amount)}: not the same amount`);
  if (!(apart(line.d, other.day) <= MATCH_DAYS)) return hand(`${other.no} is of ${other.day}, the bank line of ${line.d}: more than ${MATCH_DAYS} days apart`);
  const dep = fitDeps.find(Boolean);
  if (dep) return hand(`a deposit added by hand (${String(dep.id || '').slice(0, 10)}) of ${rand(dep.amount)} on ${dep.date} may be this bank line`);
  return { state: 'ok', amount: c2(other.amount), day: other.day };
}

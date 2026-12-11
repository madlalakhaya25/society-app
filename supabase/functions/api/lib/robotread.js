// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Robot suggestions (2.8.0): what Claude (the robot) may send back after it looked at a proof of payment, a death certificate or a
// pair of possible doubles. Only these few fields, checked here, are kept, in their own place on the record (robotRead,
// robotNote): never the status, amount, items or anything an admin typed. A suggestion is a help for the admin who checks; the
// robot never confirms, approves or decides anything. No outside service is called: the robot session itself looks at the
// pictures and sends back what it read.
import { fail } from './core.js';
import * as rules from './rules.js';

/** How sure the robot is of what it read. */
export const CONFIDENCE = ['high', 'medium', 'low'];
/** The robot's word on a pair of possible doubles (advice only: an admin still decides on the Doubles page). */
export const VERDICTS = ['same-money', 'both-real', 'unsure'];
/** The fields the robot may suggest, for each kind of record. Anything else it sends is left out (and named back to it). */
// bankletter (2.20.0): a family's bank confirmation letter, read for the account holder, the bank and the last 4 digits of the
// account only (never the whole account number).
export const SUGGEST_FIELDS = { payment: ['amount', 'date', 'reference', 'payer'], request: ['idNumber', 'names', 'surname', 'certNo', 'dateOfDeath'], bankletter: ['holder', 'bank', 'last4'] };
export const NOTE_MAX = 400;
export const NOTES_MAX = 300;

/** One line of plain text: control characters and runs of spaces become one space. */
const plain = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
/** A text field: at most max characters (longer is refused, so the robot knows), or '' when empty. */
function textField(v, max, label) {
  const t = plain(v);
  if (t.length > max) fail(`${label} is longer than ${max} characters.`);
  return t;
}

/**
 * Check what the robot read and keep only the allowed fields.
 * kind: 'payment' | 'request'. fields: what it read. Returns { fields, id, dropped }: fields to keep (cleaned), id: the full
 * 13-digit ID number read from a certificate (never kept as it is: the caller keeps only its last 4 digits and a hash, as the
 * app does when approving), dropped: the names of fields that are not allowed and were left out.
 */
export function cleanSuggest(kind, fields) {
  const allowed = SUGGEST_FIELDS[kind];
  if (!allowed) fail('Say what was read: a payment or a request.');
  const f = fields && typeof fields === 'object' && !Array.isArray(fields) ? fields : {};
  const given = (k) => f[k] != null && f[k] !== '';
  const out = {};
  let id = '';
  if (kind === 'payment') {
    if (given('amount')) {
      const a = typeof f.amount === 'number' ? f.amount : NaN;
      if (!(a > 0 && a < 100000)) fail('The amount must be a number from R0.01 to R99 999.');
      out.amount = Math.round(a * 100) / 100;
    }
    if (given('date')) {
      if (!rules.validPastDate(String(f.date), 2020)) fail('The date must be YYYY-MM-DD, not in the future.');
      out.date = String(f.date);
    }
    if (given('reference')) { const t = textField(f.reference, 60, 'The reference'); if (t) out.reference = t; }
    if (given('payer')) { const t = textField(f.payer, 60, 'The payer'); if (t) out.payer = t; }
  } else if (kind === 'bankletter') {
    if (given('holder')) { const t = textField(f.holder, 80, 'The account holder'); if (t) out.holder = t; }
    if (given('bank')) { const t = textField(f.bank, 40, 'The bank'); if (t) out.bank = t; }
    if (given('last4')) {
      const d = String(f.last4).replace(/\s/g, '');
      if (!/^\d{4}$/.test(d)) fail('last4 must be the last 4 digits of the account number (never the whole number).');
      out.last4 = d;
    }
  } else {
    if (given('idNumber')) {
      id = String(f.idNumber).replace(/[\s-]/g, '');
      if (!/^\d{13}$/.test(id) || !rules.saIdOk(id)) fail('The ID number must be a valid 13-digit South African ID number.');
    }
    if (given('names')) { const t = textField(f.names, 80, 'The names'); if (t) out.names = t; }
    if (given('surname')) { const t = textField(f.surname, 60, 'The surname'); if (t) out.surname = t; }
    if (given('certNo')) {
      // The same form the approve form keeps (admincalls.js): capitals and digits only, 5 to 20 of them.
      const c = String(f.certNo).toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (c.length < 5 || c.length > 20) fail('The certificate number must be 5 to 20 letters and digits.');
      out.certNo = c;
    }
    if (given('dateOfDeath')) {
      if (!rules.validPastDate(String(f.dateOfDeath), 2000)) fail('The date of death must be YYYY-MM-DD, not in the future.');
      out.dateOfDeath = String(f.dateOfDeath);
    }
  }
  if (!Object.keys(out).length && !id) fail('Nothing was read: send at least one field.');
  const dropped = Object.keys(f).filter((k) => !allowed.includes(k));
  return { fields: out, id, dropped };
}

/** How sure the robot is: high, medium or low (low when it does not say). */
export function cleanConfidence(c) {
  if (c == null || c === '') return 'low';
  const v = String(c).toLowerCase();
  if (!CONFIDENCE.includes(v)) fail('Confidence must be high, medium or low.');
  return v;
}

/** A short note from the robot for the admin (what it could not read, what looks odd), at most NOTES_MAX characters. */
export const cleanNotes = (n) => textField(n, NOTES_MAX, 'The notes');

/** The robot's note on a pair: { text, verdict }, checked. */
export function cleanNote({ text, verdict } = {}) {
  const t = textField(text, NOTE_MAX, 'The note');
  if (t.length < 3) fail('Write the note (at least 3 characters).');
  if (!VERDICTS.includes(verdict)) fail('The verdict must be same-money, both-real or unsure.');
  return { text: t, verdict };
}

/** The two payment numbers of a pair, from "P-0101+P-0102" or ["P-0101", "P-0102"], sorted; null when it is not a pair. */
export function pairOf(pair) {
  const list = Array.isArray(pair) ? pair.map(String) : String(pair || '').split('+');
  if (list.length !== 2 || !list.every((n) => /^P-\d{4,6}$/.test(n)) || list[0] === list[1]) return null;
  return list.sort();
}

/**
 * A reference or bank description with only what the robot needs to compare two payments: the BP numbers in it (as BP-0042),
 * and whether there was other text. Names never go to the robot in the queue's facts (it sees the pictures themselves).
 */
export function refFacts(s) {
  const t = String(s || '');
  const bps = [...new Set([...t.matchAll(/\bBP[\s-]*0*(\d{1,6})\b/gi)].map((m) => 'BP-' + m[1].padStart(4, '0')))];
  const rest = t.replace(/\bBP[\s-]*\d{1,6}\b/gi, '').replace(/[^A-Za-z]/g, '');
  return { bps, other: rest.length > 0 };
}

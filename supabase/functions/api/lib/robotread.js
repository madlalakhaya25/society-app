// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Robot suggestions (2.8.0): what Claude (the robot) may send back after it looked at a proof of payment, a death certificate or a
// pair of possible doubles. Only these few fields, checked here, are kept, in their own place on the record (robotRead,
// robotNote, and since 2.22.0 robotUndo: a confirmed payment that is a copy): never the status, amount, items or anything an
// admin typed. A suggestion is a help for the admin who checks; the robot never confirms, approves, undoes or decides anything. No outside service is called: the robot session itself looks at the
// pictures and sends back what it read.
import { fail } from './core.js';
import * as rules from './rules.js';
import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")

/** How sure the robot is of what it read. */
export const CONFIDENCE = ['high', 'medium', 'low'];
/** The robot's word on a pair of possible doubles (advice only: an admin still decides on the Doubles page). */
export const VERDICTS = ['same-money', 'both-real', 'unsure'];
/** The fields the robot may suggest, for each kind of record. Anything else it sends is left out (and named back to it). */
// bankletter (2.20.0): a family's bank confirmation letter, read for the account holder, the bank and the last 4 digits of the
// account only (never the whole account number).
// 2.73.0: on a payment also the time on the slip (24-hour "14:32"), its kind ("deposit" for a cash deposit slip or an ATM receipt, "eft")
// and where a cash deposit was made ("ATM 51234", "Branch Maponya Mall"): the time orders a day's bank lines (depositmatch.js).
export const SUGGEST_FIELDS = { payment: ['amount', 'date', 'reference', 'payer', 'time', 'kind', 'where'], request: ['idNumber', 'names', 'surname', 'certNo', 'dateOfDeath'], bankletter: ['holder', 'bank', 'last4'] };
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
    if (given('time')) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(f.time))) fail('The time must be HH:MM, 24-hour (2:32 PM is 14:32).');
      out.time = String(f.time);
    }
    if (given('kind')) {
      if (!['deposit', 'eft'].includes(f.kind)) fail('The kind must be "deposit" (a cash deposit slip or ATM receipt) or "eft".');
      out.kind = f.kind;
    }
    if (given('where')) { const t = plain(f.where).replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); if (t.length > 40) fail('Where is longer than 40 characters.'); if (t) out.where = t; }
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

/* ---------------- 2.22.0: "the robot prepares, a person approves in one tap" ---------------- */
// Claude may say that a CONFIRMED payment is a copy of another confirmed payment of the same member (the same bank line recorded
// twice). It is kept on the payment as robotUndo, a suggestion only: the status, the money and the member stay as they are. A full
// admin sees it under To do > Undo the robot's copies, and undoing it is the normal adminUndoPayment, done by that admin
// (admindoubles.js adminUndoRobotCopies). The robot can never undo anything itself.

/** The reason is kept as the undo reason, so it has the same limit adminUndoPayment keeps (160 characters). */
export const UNDO_REASON_MAX = 160;
/** A bank line amount from R0.01 to R99 999 (as cleanSuggest), and a balance up to R99 999 999 either way. */
const BAL_MAX = 1e8;
const cents = (n) => Math.round(n * 100) / 100;

/**
 * Check the robot's undo suggestion: { no, copyOf, line: { date, amount, bal }, reason }. no: the confirmed payment that is the
 * copy; copyOf: the confirmed payment it copies; line: the bank statement line both were recorded from (date, amount, balance
 * after the line); reason: why, in plain words. Returns the cleaned suggestion, or fails with what is wrong.
 */
export function cleanUndo({ no, copyOf, line, reason } = {}) {
  if (!/^P-\d{4,6}$/.test(String(no || ''))) fail('Payment not found. Give the payment number of the copy, for example P-0102.');
  if (!/^P-\d{4,6}$/.test(String(copyOf || ''))) fail('Say which payment it copies, for example P-0101.');
  if (no === copyOf) fail('A payment cannot be a copy of itself.');
  const l = line && typeof line === 'object' && !Array.isArray(line) ? line : null;
  if (!l) fail('Give the bank line: { date, amount, bal }.');
  if (!rules.validPastDate(String(l.date || ''), 2020)) fail('The bank line date must be YYYY-MM-DD, not in the future.');
  if (!(typeof l.amount === 'number' && l.amount > 0 && l.amount < 100000)) fail('The bank line amount must be a number from R0.01 to R99 999.');
  if (!(typeof l.bal === 'number' && Number.isFinite(l.bal) && Math.abs(l.bal) < BAL_MAX)) fail('The balance after the bank line must be a number.');
  const why = textField(reason, UNDO_REASON_MAX, 'The reason');
  if (why.length < 3) fail('Say why it is a copy (at least 3 characters), for example "same bank line as P-0101".');
  return { no, copyOf, line: { date: String(l.date), amount: cents(l.amount), bal: cents(l.bal) }, reason: why };
}

/**
 * Why a copy may not be undone (or suggested), '' when it may. p: the payment, o: the payment it copies, s: the suggestion
 * (cleanUndo's, or p.robotUndo). Both must be confirmed and for the same member, and the bank line must be the copy's money
 * (R5 either way, as everywhere: rules.ROUND). Checked when the robot suggests it and again, in the same transaction, when an
 * admin undoes it, so a copy is never undone after the payment it copies was undone (that would take the real money out too).
 * Never a payment two admins restored, nor (kept) one of a pair an admin decided "Both are real": that money was already looked at.
 */
export function copyBlock(p, o, s, kept = false) {
  const no = (p && p.no) || (s && s.no) || 'This payment';
  if (!p) return 'Payment not found.';
  if (!s || !s.copyOf) return `${no} has no suggestion to undo it.`;
  if (p.status === 'undone') return `${no} is already undone.`;
  if (p.status !== 'confirmed') return `${no} is ${String(p.status || 'not decided').replace(/-/g, ' ')}: only a confirmed payment can be undone as a copy. A payment waiting for a check is rejected in Payments.`;
  if (p.restored) return `${no} was restored by two admins as real money, so it is not a copy.`;
  if (kept) return `An admin decided that ${no} and ${s.copyOf} are both real, so ${no} is not a copy.`;
  if (!o) return `${s.copyOf}, the payment it copies, was not found.`;
  if (o.status !== 'confirmed') return `${s.copyOf}, the payment it copies, is ${String(o.status || 'not decided').replace(/-/g, ' ')}, not confirmed. Undo a copy only while the payment it copies is confirmed.`;
  if (o.bp !== p.bp) return `${no} (${p.bp}) and ${s.copyOf} (${o.bp}) are for different members: not a copy.`;
  const line = s.line || {};
  if (!(Math.abs(Number(line.amount) - Number(p.amount)) <= rules.ROUND)) return `The bank line is ${rand(Number(line.amount))} but ${no} is ${rand(Number(p.amount))}: a copy is the same money.`;
  return '';
}

/** The suggestions full admins see under To do > Undo the robot's copies: confirmed payments with one not dismissed, oldest first.
 * kept: the pairs decided "Both are real" (rules.pairKey); those, and payments two admins restored, are left out. */
export function copyRows(pays, kept = new Set()) {
  const byNo = Object.fromEntries((pays || []).map((p) => [p.no, p]));
  return (pays || []).filter((p) => p && p.status === 'confirmed' && p.robotUndo && !p.robotUndo.dismissed && !p.restored && !kept.has(rules.pairKey(p.no, p.robotUndo.copyOf))).map((p) => {
    const s = p.robotUndo, o = byNo[s.copyOf] || null;
    return {
      no: p.no, bp: p.bp, member: p.member || '', amount: Number(p.amount), paidOn: p.paidOn || '', items: p.items || [],
      copyOf: s.copyOf, copy: o ? { no: o.no, amount: Number(o.amount), paidOn: o.paidOn || '', status: o.status || '' } : null,
      line: { date: (s.line && s.line.date) || '', amount: Number(s.line && s.line.amount), bal: Number(s.line && s.line.bal) },
      reason: s.reason || '', by: s.by || '', at: rules.toMs(s.at) || null, block: copyBlock(p, o, s),
    };
  }).sort((x, y) => (x.no < y.no ? -1 : 1));
}

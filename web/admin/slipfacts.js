// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// What a proof of payment says (amounts, BP references, dates, the reference) and which member it is from.
// Pure functions only (no screen, no network). The same file is in supabase/functions/api/lib/slipfacts.js, so the
// server finds the member from the words read on the admin's phone (a unit test keeps the two copies the same).
import { rand } from './fmt.js';

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => (y > 2000 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : '');

/** Amounts (in rand), BP references and dates found in the text of a proof. */
export function factsFrom(text) {
  const t = String(text || '').replace(/[   ]/g, ' ');
  const amounts = new Set();
  const num = (s) => { const v = Number(s.replace(/[ ,](?=\d{3}\b)/g, '').replace(',', '.')); return isFinite(v) && v > 0 && v < 100000 ? Math.round(v * 100) / 100 : null; };
  // "R150", "R 1 050.00", "ZAR150,00", and numbers after the word "amount".
  for (const m of t.matchAll(/(?:\bR|\bZAR)\s?(\d{1,3}(?:[ ,]\d{3})*(?:[.,]\d{2})?|\d+(?:[.,]\d{2})?)(?![\d])/gi)) { const v = num(m[1]); if (v) amounts.add(v); }
  for (const m of t.matchAll(/amount[^\d\n]{0,20}(\d{1,3}(?:[ ,]\d{3})*(?:[.,]\d{2})|\d+(?:[.,]\d{2})?)/gi)) { const v = num(m[1]); if (v) amounts.add(v); }
  const refs = new Set();
  for (const m of t.matchAll(/\bB\s?P\s?[-–.]?\s?(\d{1,4})\b/gi)) refs.add('BP-' + m[1].padStart(4, '0'));
  const dates = new Set();
  for (const m of t.matchAll(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) { const d = iso(+m[1], +m[2], +m[3]); if (d) dates.add(d); }
  for (const m of t.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/g)) { const d = iso(+m[3], +m[2], +m[1]); if (d) dates.add(d); }
  for (const m of t.matchAll(/\b(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(20\d{2})\b/g)) { const mo = MONTHS[m[2].slice(0, 4).toLowerCase()] || MONTHS[m[2].slice(0, 3).toLowerCase()]; const d = mo && iso(+m[3], mo, +m[1]); if (d) dates.add(d); }
  // Times ("09:12", "14:32:05"): the statement has no times, but the order of payments in a day helps tell two R75s apart.
  // 2.75.0: "2:32 PM", "2.32pm" and "14h32" too (a cash deposit slip or an ATM receipt), always kept as 24-hour "14:32".
  const times = new Set();
  for (const m of t.matchAll(/\b([01]?\d|2[0-3])([:h.])([0-5]\d)(?::[0-5]\d)?(?!\d)(?:\s?([ap])\.?\s?m\b\.?)?/gi)) {
    const h = +m[1], ap = (m[4] || '').toLowerCase();
    if (m[2] === '.' && !ap) continue; // "2.32" alone is an amount, not a time
    if (ap && (h < 1 || h > 12)) continue;
    times.add(`${pad(ap ? (h % 12) + (ap === 'p' ? 12 : 0) : h)}:${m[3]}`);
  }
  // The reference the payer typed is what the bank statement shows (for example "X Zikizela"), so it links the two.
  let ref = '';
  const rm = t.match(/(?:beneficiary|recipient|their|payment|statement)?\s*ref(?:erence)?(?:\s*\(?(?:on|for)?\s*(?:recipient|beneficiary)?\)?)?\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9 .\-]{1,28}?)\s*(?:\n|$|  |\s(?:amount|date|from|to)\b)/i);
  if (rm) ref = rm[1].replace(/\s+/g, ' ').trim();
  // The account paid into: the last 4 digits of account numbers on the slip ("Account 62812345678", "Acc no ****5678", "...5678").
  // Cellphone numbers and amounts are left out. Used to warn when a slip was paid to an account that is not the society's.
  const accounts = new Set();
  for (const m of t.matchAll(/\b(?:acc(?:oun)?t?\.?\s*(?:no\.?|number|nr)?|to\s+account)\s*[:#\-]?\s*(?:[*xX.•]{2,}\s*)?(\d[\d -]{3,16}\d)\b/gi)) {
    const d = m[1].replace(/\D/g, ''); if (d.length >= 4 && d.length <= 16 && !/^0[6-8]\d{8}$/.test(d)) accounts.add(d.slice(-4));
  }
  for (const m of t.matchAll(/(?:[*xX•]{3,}|\.{3})\s?(\d{4})\b/g)) accounts.add(m[1]);
  const kind = slipKind(t);
  return { amounts: [...amounts], refs: [...refs], dates: [...dates], times: [...times].slice(0, 5), ref, accounts: [...accounts].slice(0, 4),
    kind, time: [...times][0] || '', ...(kind === 'deposit' ? { where: depositWhere(t), depositor: depositorOf(t) } : {}) };
}

/*
 * 2.75.0, cash deposit slips (the owner, 24 Dec 2026: "cash deposit slips do have the time and dates, and we can almost figure out
 * from the statements"). A slip from a bank branch or an ATM says so in its words; an EFT proof from a banking app talks about a
 * beneficiary or a transfer. "Branch code" is on EFT proofs too (the society's bank details), so it never counts.
 */
const DEPOSIT_STRONG = /\bcash\s*deposit|\bdeposit\s*slip|\bdepositor\b|\bdeposited\s+by\b|\bteller\b|\batm\b|\bnotes?\s+deposited\b|\bcash\s+accepted\b/i;
const DEPOSIT_WEAK = /\bdeposit(?:ed)?\b|\bbranch\b|\bcash\b/i;
const EFT_WORDS = /\bbeneficiary\b|\brecipient\b|\bpayshap\b|\bimmediate\s+payment\b|\beft\b|\btransfer(?:red)?\b|\bpayment\s+notification\b|\bpaid\s+to\b|\binstant\s+payment\b/i;
/**
 * 2.75.0: money sent to a cellphone (Send Cash, Cash Send, an eWallet, "Cash sent R75"): it says "cash" but is never a deposit slip
 * (the hands-on test of 24 Dec 2026). Such proof is never asked about.
 */
const CASH_SEND = /\be-?\s?wallet\b|\bsend\s*cash\b|\bcash\s*send\b|\bcash\s+sent\b|\bsent\s+cash\b|\binstant\s*money\b|\bcash\s*to\s*(?:a\s+)?(?:cell|phone|mobile)\b/i;
/** 'deposit' when the words read are a cash deposit slip or an ATM deposit receipt, else ''. Only ever a question for a person. */
export function slipKind(text) {
  const t = String(text || '').replace(/\bbranch\s*(?:code|no\.?|number)\b/gi, ' ');
  if (CASH_SEND.test(t)) return '';
  if (DEPOSIT_STRONG.test(t)) return 'deposit';
  return DEPOSIT_WEAK.test(t) && !EFT_WORDS.test(t) ? 'deposit' : '';
}
/** Letters, digits and spaces only, at most n characters (what a slip says about a place or a payer; never other signs). */
const plainWords = (s, n) => String(s || '').replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n).trim();
/** Where a cash deposit was made: "ATM 51234" (the ATM's number) or "Branch Maponya Mall" (the branch's name), or ''. */
export function depositWhere(text) {
  const t = String(text || '');
  const atm = t.match(/\batm\s*(?:id|no\.?|number|nr|#)?\s*[:#\-]?\s*([A-Z]{0,3}\d[A-Z0-9]{2,9})\b/i);
  if (atm) return `ATM ${plainWords(atm[1], 12).toUpperCase()}`;
  const br = t.match(/\bbranch(?!\s*(?:code|no\.?|number)\b)\s*(?:name)?\s*[:\-]?\s*([A-Za-z][A-Za-z ]{2,30}?)\s*(?:\n|$|\s{2,}|\s(?:date|time|amount|teller|ref|reference|depositor)\b)/i);
  return br ? `Branch ${plainWords(br[1], 30)}` : '';
}
/** The depositor's name as the slip prints it ("Depositor: N Madeup"), or ''. The bank line often shows the same words. */
export function depositorOf(text) {
  const m = String(text || '').match(/\b(?:depositor(?:'s)?(?:\s*name)?|deposited\s+by|name\s+of\s+depositor)\s*[:\-]?\s*([A-Za-z][A-Za-z .\-]{1,28}?)\s*(?:\n|$|\s{2,}|\s(?:amount|date|ref|reference|time|cell|tel|branch|atm)\b)/i);
  return m ? plainWords(m[1], 40) : '';
}

/** What matches the payment: each of amount, reference and date is 'ok', 'differs' (found, but not the same) or 'none' (not found). */
export function compare(f, pay) {
  const amt = Number(pay.amount) || 0, bp = String(pay.bp || '').toUpperCase(), day = String(pay.paidOn || '').slice(0, 10);
  const one = (list, want) => (!list.length ? 'none' : list.some(want) ? 'ok' : 'differs');
  return {
    amount: one(f.amounts, (v) => Math.abs(v - amt) < 0.01),
    ref: one(f.refs, (r) => r === bp),
    date: !day ? 'none' : one(f.dates, (d) => d === day),
  };
}

/**
 * A warning for the admin when the amount on the slip is not the payment's (empty when it matches or nothing was read).
 * A larger amount that the payment divides into is probably one slip split into several payments: "(part of it?)".
 */
export function slipNote(f, pay) {
  const amts = (f && Array.isArray(f.amounts) ? f.amounts : []).map(Number).filter((v) => v > 0), amt = Number(pay && pay.amount) || 0;
  if (!amts.length || !amt || amts.some((v) => Math.abs(v - amt) < 0.01)) return '';
  const big = amts.find((v) => v > amt && Math.abs(v / amt - Math.round(v / amt)) < 0.001);
  const show = big || amts[0];
  return `Slip shows ${rand(show)}, payment is ${rand(amt)}${big ? ' (part of it?)' : ''}.`;
}

/**
 * Which member a proof is from, for "Record proofs": the BP number on it first, then a cellphone number, then the name.
 *   text: the proof's text   roster: [{ bp, n, s, c, st }]   skip: words that are not the payer (the society's own name)
 * Returns up to 5 { bp, why } with the best first; sure is true when one member is found by BP number, cellphone,
 * or first name and surname together. Only members on the main list or waiting are suggested (not those who left).
 */
export function membersOn(text, roster, skip = '') {
  const t = String(text || ''), facts = factsFrom(t), live = (roster || []).filter((e) => e.st !== 'left');
  const words = new Set((t.toLowerCase().match(/[a-z]{3,}/g) || []));
  for (const w of String(skip).toLowerCase().match(/[a-z]{3,}/g) || []) words.delete(w);
  const out = [], seen = new Set(), add = (e, why, sure) => { if (!seen.has(e.bp)) { seen.add(e.bp); out.push({ bp: e.bp, why, sure }); } };
  for (const bp of facts.refs) { const e = live.find((x) => x.bp === bp); if (e) add(e, 'BP number on the slip', true); }
  // "0821230000", "082 123 0000", "+27 82 123 0000", "27821230000".
  const digits = [...t.matchAll(/(?:\+?27|\b0)[\d -]{8,14}\d/g)].map((m) => m[0].replace(/\D/g, '').replace(/^27/, '0')).filter((d) => /^0\d{9}$/.test(d));
  for (const d of digits) for (const e of live) if (String(e.c || '').replace(/\D/g, '') === d) add(e, 'cellphone number on the slip', true);
  const has = (name) => { const parts = String(name || '').toLowerCase().match(/[a-z]{3,}/g) || []; return parts.length > 0 && parts.some((w) => words.has(w)); };
  // An initial and the surname, either way round: "E Tsotetsi", "E. TSOTETSI", "Tsotetsi E".
  const initial = (e) => {
    const f = (String(e.n || '').match(/[a-z]/i) || [''])[0].toLowerCase(), sur = (String(e.s || '').toLowerCase().match(/[a-z]{3,}/g) || []);
    if (!f || !sur.length) return false;
    return sur.some((w) => new RegExp(`(?:^|[^a-z])${f}\\.?\\s+(?:[a-z]\\.?\\s+)?${w}(?![a-z])|(?:^|[^a-z])${w},?\\s+${f}(?:\\.|\\s|$)`).test(t.toLowerCase()));
  };
  const both = live.filter((e) => has(e.s) && has(e.n));
  for (const e of both) add(e, 'name and surname on the slip', both.length === 1);
  const ini = live.filter((e) => !seen.has(e.bp) && has(e.s) && initial(e));
  for (const e of ini) add(e, 'initial and surname on the slip', ini.length === 1 && !both.length);
  for (const e of live.filter((x) => has(x.s) && !has(x.n))) add(e, 'surname on the slip', false);
  const list = out.slice(0, 5);
  return { list, sure: list.length > 0 && list[0].sure && list.filter((x) => x.sure).length === 1 };
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The payer register (2.26.0, the owner's decision of 19 Dec 2026): who pays for which member. On 16 Dec one account paid
// with a reference naming one member for money that belonged to another, and one payment was counted twice. A payer is how the bank or the slip
// shows the person who paid (the bank, the last digits of their account when known, the name, the reference they type), and pays
// lists the BP numbers that payer pays for. Pure functions only (no store, no network): the actions are in adminpayers.js.
//
// The robot only SUGGESTS. These rules say what a bank line or a slip tells about the payer, which register payer it fits, and what
// to warn about. They never choose a member, never confirm or reject a payment and never change a member: an admin confirms each
// link (adminpayers.js), and the admin who checks a payment decides as always.

/** Banks as a statement or a slip names them. The name is kept; the words are taken out of the payer's name. */
export const BANKS = [
  ['ABSA', /\babsa\b/i], ['FNB', /\b(?:fnb|first national)\b/i], ['Capitec', /\bcapitec\b/i], ['Nedbank', /\bnedbank\b/i],
  ['Standard Bank', /\b(?:standard\s?bank|sbsa)\b/i], ['TymeBank', /\btyme(?:\s?bank)?\b/i], ['Discovery', /\bdiscovery\b/i],
  ['African Bank', /\bafrican\s?bank\b/i], ['Investec', /\binvestec\b/i], ['Old Mutual', /\bold\s?mutual\b/i], ['Postbank', /\bpost\s?bank\b/i],
  ['Bidvest', /\bbidvest\b/i],
];
/** Words on a statement line that say how money came in, not who sent it. */
const GENERIC = new Set(('payment payments received receive recv rec immediate imm instant transfer trf trfr tfr deposit dep credit cr from to ref reference '
  + 'internet banking online app eft inward inwards real time rtc payshap send money cash atm branch bank ib pmt pymt acb debit order fee fees service '
  + 'charge transaction cellphone cell mobile notific notification the and for via int ltd pty account acc acct no nr capitec mr mrs ms miss dr prof').split(' '));
/** A reference that names a BP number: "BP0907", "Bp 7", "bp-0939", "Bpoo42" (letter o, as members type it). */
const BP_RE = /\bb\s?p[\s\-.:#]*([0-9oO]{1,4})(?![0-9a-z])/gi;
/** A 4-digit number starting with 0 is usually a BP number when there is no "BP" (the bank-statement-check skill). */
const BARE_RE = /(?:^|[^\d.,/])(0\d{3})(?![\d.,/])/g;
const DATES_RE = /\b\d{1,4}[/-]\d{1,2}[/-]\d{2,4}\b/g;
const AMOUNTS_RE = /\b\d{1,3}(?:[ ,]\d{3})*[.,]\d{2}\b|\bR\s?\d+(?:[.,]\d{2})?\b/gi;

const bpOf = (digits) => 'BP-' + String(digits).replace(/[oO]/g, '0').replace(/^0+(?=\d)/, '').padStart(4, '0');
const up = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();

/**
 * The payer's account digits as a line shows them ("acc 0456", "a/c no: 1234", "****0123", "...0123"). 2.27.2: they are taken out
 * before the line is read for BP numbers, so "ABSA ****0123" is never read as BP-0123 (a 4-digit number starting with 0 is read as a
 * BP number when there is no "BP").
 */
const ACCOUNT_RE = /(?:\b(?:acc(?:oun)?t?|a\/c)\.?\s*(?:no\.?)?\s*[:#-]?\s*\d+|[*xX•]{2,}\s?\d+|\.{3}\s?\d+|…\s?\d+)/gi;
const noAccount = (text) => String(text || '').replace(ACCOUNT_RE, ' ');

/**
 * The BP numbers a reference names, as BP-0907, in the order written (no repeats). skip: the last digits of the payer's account
 * (last4Of), never read as a bare BP number even where they stand on their own.
 */
export function refBps(text, skip = '') {
  const t = noAccount(text).replace(DATES_RE, ' ').replace(AMOUNTS_RE, ' ');
  const out = [];
  for (const m of t.matchAll(BP_RE)) { const b = bpOf(m[1]); if (b !== 'BP-0000' && !out.includes(b)) out.push(b); }
  if (!out.length) for (const m of t.matchAll(BARE_RE)) { const b = bpOf(m[1]); if (b !== 'BP-0000' && m[1] !== skip && !out.includes(b)) out.push(b); }
  return out;
}

/** The bank a text names ('' when none). */
export function bankOf(text) {
  const hit = BANKS.find(([, re]) => re.test(String(text || '')));
  return hit ? hit[0] : '';
}

/** Last 3 or 4 digits of the payer's account when the line shows them ("acc ...1234", "****123"); '' when not. */
export function last4Of(text) {
  const m = String(text || '').match(/(?:\b(?:acc(?:oun)?t?|a\/c)\.?\s*(?:no\.?)?\s*[:#-]?\s*|[*xX•]{2,}\s?|\.{3}\s?)(\d{3,4})\b/i);
  return m ? m[1] : '';
}

/**
 * What a bank statement line says about the payer: { bank, last4, name, ref, bps }. name: the words left when the dates, amounts,
 * BP numbers, bank names and words like "Payment Received" are taken out ("N PRETEND"); ref: the reference as the register keeps
 * it, the BP numbers and the name together ("BP0907 N PRETEND"); bps: the BP numbers the reference names.
 */
export function lineFacts(desc) {
  const raw = String(desc || '');
  // The account and masked digits come out first (refBps does the same), so they are never read as a BP number (2.27.2).
  const bank = bankOf(raw), last4 = last4Of(raw), bps = refBps(raw, last4);
  let t = noAccount(raw).replace(DATES_RE, ' ').replace(AMOUNTS_RE, ' ');
  for (const [, re] of BANKS) t = t.replace(new RegExp(re.source, 'gi'), ' ');
  t = t.replace(BP_RE, ' ');
  const words = (t.match(/[A-Za-z][A-Za-z'-]*/g) || []).map((w) => w.toUpperCase()).filter((w) => !GENERIC.has(w.toLowerCase()));
  const name = words.join(' ').slice(0, 60);
  const ref = [...bps.map((b) => 'BP' + b.slice(3)), name].filter(Boolean).join(' ').slice(0, 60);
  // A cash or ATM deposit says where the money was paid in (often a town), not who paid it.
  const cash = /\b(?:atm|cash)\b/i.test(raw);
  return { bank, last4, name, ref, bps, ...(cash ? { cash: true } : {}) };
}

/** What a slip read by the robot (robotRead { payer, reference }) says about the payer: the same shape as lineFacts. */
export function slipFacts(read) {
  const r = read || {};
  const payer = String(r.payer || ''), refText = String(r.reference || '');
  const f = lineFacts(payer);
  const bps = refBps(refText, f.last4);
  return { bank: bankOf(payer) || bankOf(refText), last4: f.last4, name: f.name, ref: [...bps.map((b) => 'BP' + b.slice(3)), f.name].filter(Boolean).join(' ').slice(0, 60), bps };
}

/** A name or reference as the register compares them: capitals, single spaces. */
export const norm = (s) => up(s).replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Enough to know the payer again: a name with a word of 3 letters or more, or the bank with the last digits of the account, or the
 * bank with a reference. A line with only "BP0001" says who the money is for, not who sent it, and a cash or ATM deposit says where
 * the money was paid in.
 */
export function canRecognise(f) {
  const x = f || {};
  if (x.cash && !x.last4) return false;
  return /[A-Z]{3,}/.test(norm(x.name)) || !!(x.bank && x.last4) || !!(x.bank && norm(x.ref));
}

/** One key for "the same payer": the bank, then the last digits when known, else the name, else the reference. */
export function identity(f) {
  const x = f || {};
  if (x.bank && x.last4) return `${x.bank}|#${x.last4}`;
  if (/[A-Z]{3,}/.test(norm(x.name))) return `${x.bank || ''}|n:${norm(x.name)}`;
  return `${x.bank || ''}|r:${norm(x.ref)}`;
}

/**
 * Does a register payer fit what a line or slip says? The bank must not differ (either may be unknown); then the same last digits
 * of the account, or a name it is known by, or a reference it uses. payer: { bank, last4, names: [], refs: [] }.
 */
export function fits(payer, f) {
  const p = payer || {}, x = f || {};
  if (p.bank && x.bank && p.bank !== x.bank) return false;
  if (p.last4 && x.last4) return p.last4 === x.last4;
  const name = norm(x.name), ref = norm(x.ref);
  if (name && /[A-Z]{3,}/.test(name) && (p.names || []).map(norm).includes(name)) return true;
  return !!(ref && (p.refs || []).map(norm).includes(ref) && (p.bank || x.bank));
}

/** The register payers that fit (usually one). */
export const matchPayers = (f, payers) => (payers || []).filter((p) => p && !p.removed && fits(p, f));

/** "ABSA N PRETEND ...1234": how a payer is shown to the admins. */
export function payerLabel(p) {
  const x = p || {};
  return [x.bank, (x.names || [])[0] || x.name || '', x.last4 ? `…${x.last4}` : '', !(x.names || []).length && !x.name ? (x.refs || [])[0] || x.ref || '' : ''].filter(Boolean).join(' ') || 'Payer';
}

/**
 * What the register says about a line or a slip (2.26.0). f: lineFacts or slipFacts; bp: the member the payment is recorded for, when
 * known. Returns:
 *   { known: true, payers: [{ id, label }], pays, suggest, warn }  a register payer fits: suggest its BP numbers; warn when the
 *       reference names a BP number this payer does not pay for ("Reference says BP-0907 but this account pays for BP-0939"), or the
 *       payment is recorded for a member this payer does not pay for. No automatic choice: the admin who checks decides.
 *   { known: false, suggest, newPayer, warn: '' }  no payer fits: suggest a new register entry (newPayer) when it can be recognised.
 */
export function payerCheck(f, payers, bp = '') {
  const found = matchPayers(f, payers);
  const bps = (f && f.bps) || [];
  if (!found.length) return { known: false, suggest: bps.slice(0, 3), newPayer: canRecognise(f) ? { bank: f.bank || '', last4: f.last4 || '', name: f.name || '', ref: f.ref || '' } : null, warn: '' };
  const pays = [...new Set(found.flatMap((p) => p.pays || []))].sort();
  const list = pays.join(', ');
  let warn = '';
  const odd = bps.find((b) => !pays.includes(b));
  if (odd && pays.length) warn = `Reference says ${odd} but this account pays for ${list}`;
  else if (bp && pays.length && !pays.includes(bp)) warn = `Recorded for ${bp} but this account pays for ${list}`;
  return { known: true, payers: found.map((p) => ({ id: p.id, label: payerLabel(p) })), pays, suggest: pays.slice(0, 5), warn };
}

/** A short, fixed key for a suggestion "this payer pays for this BP number" (FNV-1a, twice, as hex): the same pair, the same key. */
export function linkKey(ident, bp) {
  const s = `${ident}|${bp}`;
  const h = (seed) => { let x = seed >>> 0; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } return x.toString(16).padStart(8, '0'); };
  return 'pl' + h(2166136261) + h(3141592653);
}

const dayOf = (v) => {
  const t = typeof v === 'number' ? v : v && typeof v.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : Date.parse(v && v.$date ? v.$date : v || '');
  return t ? new Date(t + 2 * 36e5).toISOString().slice(0, 10) : '';
};

/**
 * The robot's backfill (2.26.0): from the money already in the app, which payer pays for which member. Reads the statement lines
 * that were recorded (deposits, with the payment they became), the lines saved as dealt with (statementLines, with their payments),
 * the bank line kept on payments recorded from the statement (from: "Bank statement: …"), and what the robot read on slips
 * (robotRead). Only CONFIRMED payments count, and the member is the one the payment was confirmed for, never the BP number in the
 * reference: an ABSA line "Bp0907" whose money was confirmed for BP-0939 suggests "this ABSA payer pays for BP-0939" (refSays
 * BP-0907 is kept, so the admin sees it). Nothing is saved here.
 *   data: { payments, deposits, statementLines, payers, links }  links: the suggestions already made (any status)
 * Returns { suggestions: [{ key, ident, payer: { bank, last4, name, ref }, payerId, bp, from: [{ kind, ref, day, amount }], refSays }],
 *   counts: { payments, lines, slips, unclear, payers, links, already, rejected, waiting, refDiffers } }.
 */
export function backfillPlan({ payments = [], deposits = [], statementLines = [], payers = [], links = [] } = {}) {
  const pays = Object.fromEntries(payments.filter((p) => p && p.status === 'confirmed').map((p) => [p.no, p]));
  const seen = new Map(); // ident|bp -> suggestion
  const counts = { payments: Object.keys(pays).length, lines: 0, slips: 0, unclear: 0, payers: 0, links: 0, already: 0, rejected: 0, waiting: 0, refDiffers: 0 };
  const byKey = Object.fromEntries((links || []).map((l) => [l.key, l]));
  const add = (f, p, src) => {
    if (!canRecognise(f)) { counts.unclear += 1; return; }
    const ident = identity(f), k = `${ident}|${p.bp}`;
    let s = seen.get(k);
    if (!s) {
      const fit = matchPayers(f, payers)[0] || null;
      s = { key: linkKey(ident, p.bp), ident, payer: { bank: f.bank || '', last4: f.last4 || '', name: f.name || '', ref: f.ref || '' }, payerId: fit ? fit.id : '', bp: p.bp, from: [], refSays: [], known: !!(fit && (fit.pays || []).includes(p.bp)) };
      seen.set(k, s);
    }
    if (s.from.length < 5 && !s.from.some((x) => x.ref === src.ref)) s.from.push(src);
    for (const b of f.bps || []) if (b !== p.bp && !s.refSays.includes(b)) s.refSays.push(b);
  };
  const used = new Set();
  for (const d of deposits || []) {
    const p = d && pays[d.payNo];
    if (!p || !d.desc) continue;
    counts.lines += 1; used.add(p.no);
    add(lineFacts(d.desc), p, { kind: 'statement', ref: String(d.desc).slice(0, 120), pay: p.no, day: d.date || p.paidOn || '', amount: Number(d.amount || p.amount || 0) });
  }
  for (const l of statementLines || []) {
    if (!l || !l.desc) continue;
    for (const no of l.payNos || []) {
      const p = pays[no];
      if (!p) continue;
      counts.lines += 1; used.add(p.no);
      add(lineFacts(l.desc), p, { kind: 'statement', ref: String(l.desc).slice(0, 120), pay: p.no, day: l.d || p.paidOn || '', amount: Number(l.amount || p.amount || 0) });
    }
  }
  for (const p of Object.values(pays)) {
    const from = String(p.from || '');
    if (!used.has(p.no) && /^Bank statement: /.test(from)) {
      counts.lines += 1;
      add(lineFacts(from.replace(/^Bank statement: /, '')), p, { kind: 'statement', ref: from.slice(16, 136), pay: p.no, day: p.paidOn || '', amount: Number(p.amount || 0) });
    }
    if (p.robotRead && p.robotRead.payer) {
      counts.slips += 1;
      add(slipFacts(p.robotRead), p, { kind: 'slip', ref: p.no, pay: p.no, day: p.paidOn || dayOf(p.receivedAt), amount: Number(p.amount || 0) });
    }
  }
  const out = [], idents = new Set();
  for (const s of seen.values()) {
    if (s.known) { counts.already += 1; continue; }
    const before = byKey[s.key];
    if (before && before.status === 'rejected') { counts.rejected += 1; continue; }
    if (before && before.status === 'suggested') { counts.waiting += 1; continue; }
    if (before && before.status === 'confirmed') { counts.already += 1; continue; }
    if (s.refSays.length) counts.refDiffers += 1;
    if (!s.payerId) idents.add(s.ident);
    const { known, ...keep } = s;
    out.push(keep);
  }
  counts.links = out.length;
  counts.payers = idents.size;
  return { suggestions: out.sort((a, b) => (a.bp < b.bp ? -1 : a.bp > b.bp ? 1 : a.key < b.key ? -1 : 1)), counts };
}

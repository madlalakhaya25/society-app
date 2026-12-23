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
/** A reference that names a BP number: "BP0907", "Bp 7", "bp-0939", "Bpoo42" (letter o, as members type it), "BP Number 0104" (2.36.0). */
const BP_RE = /\bb\s?p[\s\-.:#]*(?:(?:no|nr|number)\b\.?[\s\-.:#]*)?([0-9oO]{1,4})(?![0-9a-z])/gi;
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

/* ---------- 2.36.0: a payer's name, and the same person written another way ---------- */
// The owner, 19 Dec 2026: the payer list was far too long. It took a reference ("BP0907", "Ref payment"), a bank ("Capitec",
// "Immediate payment") or one person written two ways ("T Mokoena", "Mokoena Thandi") for new payers. A payer's name is now only what
// is left of a person's name, and two ways of writing one person are one payer.

/**
 * Words that are never part of a person's name on a statement line or a slip: how the money came (payment, transfer, PayShap, ATM),
 * banks and money-transfer shops, the society's own words, titles (Mr, Mrs, Ms) and family words (Mama, Gogo). Lower case.
 */
const NOT_NAME = new Set((
  'bp pp ref refs reference payment payments paymnt pmt pymt pay paid payer payee received receive recv rec rcvd immediate imm instant '
  + 'transfer transfers trf trfr tfr xfer deposit deposits dep credit cr debit dr order from to by of for the and via own int ltd pty '
  + 'internet banking online app digital eft inward inwards real time rtc rpp payshap shapid shap send sent money cash atm branch bank '
  + 'banks ib acb magtape fee fees service charge charges transaction txn cellphone cell mobile notific notification notify account '
  + 'acc acct accnt no nr num number id savings saving cheque current '
  + 'capitec fnb first national absa nedbank standard sbsa tyme tymebank discovery african zero investec old mutual postbank post '
  + 'bidvest ubank sasfin mercantile grindrod finbond access albaraka hbz shoprite checkers usave pnp pick boxer spar market momo mtn '
  + 'vodacom vodapay ewallet wallet mukuru paisa hello easypay kazang flash voucher ott retail store '
  + 'contribution contributions contr levy joining join membership member members subs subscription monthly month burial funeral '
  + 'society stokvel busizwe phuthuma claim late death '
  + 'mr mrs ms miss mx dr prof rev pastor mnr mev me sir madam '
  + 'mama mom mother mme gogo granny ma baba tata papa dad father sis bro brother sister aunt uncle malume son daughter wife husband family'
).split(' '));
/** Phrases taken out before the words are read (so the "n" in "Pick n Pay" is never read as an initial). */
const NOT_NAME_PHRASES = [/\bpick\s?['’]?n['’]?\s?pay\b/gi, /\bp\s?n\s?p\b/gi, /\bbank\s?zero\b/gi, /\bmoney\s?(?:market|transfer|send)\b/gi,
  /\bcash\s?send\b/gi, /\binstant\s?money\b/gi, /\bmama\s?money\b/gi, /\bhello\s?paisa\b/gi, /\bimmediate\s?payment\b/gi, /\breal[\s-]?time\b/gi,
  /\bshop\s?rite\b/gi, /\bpick\s?n\b/gi];
/** Other numbers a reference carries: P-0958 (a payment), L-0001 (a contribution), C-0001 (a request), "PP0907" (BP typed as PP). */
const OTHER_REFS = [/\b[PLC]\s?-?\s?\d{3,6}(?!\d)/gi, /\bp\s?p[\s\-.:#]*[0-9oO]{1,4}(?![0-9a-z])/gi];
/** Initials: one letter, or two or three letters with no vowel ("NP", "TMK"). */
const isInitials = (w) => w.length === 1 || (w.length <= 3 && !/[AEIOUY]/.test(w));

/**
 * What is left of a person's name in a statement line, a slip's payer or a name an admin typed, in capitals ("T MOKOENA",
 * "MOKOENA THANDI"), or '' when nothing real is left. Taken out: account and masked digits, dates, amounts, BP and payment numbers,
 * any other digits, banks, money-transfer shops and words like "Payment", "Ref" or "Transfer", titles and family words. What is left
 * must be at least two parts, one a word of 3 letters or more (a surname alone, or initials alone, is not enough to know a person).
 */
export function cleanName(text) {
  let t = noAccount(text).replace(DATES_RE, ' ').replace(AMOUNTS_RE, ' ');
  for (const [, re] of BANKS) t = t.replace(new RegExp(re.source, 'gi'), ' ');
  for (const re of NOT_NAME_PHRASES) t = t.replace(re, ' ');
  t = t.replace(BP_RE, ' ');
  for (const re of OTHER_REFS) t = t.replace(re, ' ');
  const words = (t.replace(/\d+/g, ' ').toUpperCase().replace(/['’`]/g, '').match(/[A-Z]+/g) || [])
    .map((w) => (w.length >= 5 && w.startsWith('BP') ? w.slice(2) : w)) // "BP0907MOKOENA": the digits went, "BP" is not the name
    .filter((w) => !NOT_NAME.has(w.toLowerCase()) && !/^X{2,}$/.test(w) && !(w.length >= 4 && !/[AEIOUY]/.test(w)));
  if (words.length < 2 || !words.some((w) => w.length >= 3 && !isInitials(w))) return '';
  return words.join(' ').slice(0, 60).trim();
}

/** The parts of a payer's name, cleaned ([] when it is not a person's name). */
const toks = (name) => { const c = cleanName(name); return c ? c.split(' ') : []; };
/** The name without one copy of the surname S. */
const givenOf = (T, S) => { const i = T.indexOf(S); return T.slice(0, i).concat(T.slice(i + 1)); };

/** samePerson on names already split by toks. */
function sameToks(A, B) {
  if (!A.length || !B.length) return false;
  for (const S of new Set(A.filter((w) => w.length >= 3 && !isInitials(w)))) {
    if (!B.includes(S)) continue;
    const ga = givenOf(A, S), gb = givenOf(B, S);
    if (!ga.length || !gb.length) continue; // a surname alone is not enough
    const wa = ga.filter((w) => !isInitials(w)), wb = gb.filter((w) => !isInitials(w));
    // Both give a first name: one must be the same ("THABO MOKOENA" is not "THANDI MOKOENA").
    if (wa.length && wb.length) { if (wa.some((w) => wb.includes(w))) return true; continue; }
    // An initial on one side: the first letters must be the same ("T MOKOENA" is "THANDI MOKOENA", not "N MOKOENA").
    if (ga[0][0] === gb[0][0]) return true;
  }
  return false;
}

/**
 * Are two payer names one person (2.36.0)? Case, dots, commas, extra spaces, titles and the order do not matter: "T Mokoena",
 * "T. Mokoena", "MR T MOKOENA", "MOKOENA T", "Thandi Mokoena" and "Mokoena Thandi" are one person. Careful on purpose: the surname
 * must be the same and something more must agree (the same first name, or the first letter of the first name or initial):
 * "T Mokoena" and "N Mokoena" are two people, "Thabo Mokoena" and "Thandi Mokoena" are two people, and a surname alone is never enough.
 */
export const samePerson = (a, b) => sameToks(toks(a), toks(b));

/** Surname parts that are not enough on their own ("van der Merwe": Merwe must be there). */
const PARTICLES = new Set(['VAN', 'DER', 'DEN', 'DE', 'DU', 'LE', 'LA', 'VON', 'DA', 'DOS', 'TER']);
const letters = (s) => String(s || '').toUpperCase().replace(/['’`]/g, '').match(/[A-Z]+/g) || [];

/**
 * Is the payer's name the member's own (2.36.0)? member: { name, surname } as on the member record. A surname of the member must
 * be in the payer's name, and what is left must agree with one of the member's first names: the same name (a short form of 4 letters
 * or more counts: "Thandi" for "Thandiwe"), or, with only initials, the same first letter. A surname alone is not a match.
 */
export function nameIsMember(name, member) {
  const P = toks(name), m = member || {};
  const sur = letters(m.surname).filter((w) => w.length >= 3 && !PARTICLES.has(w)), first = letters(m.name).filter((w) => w.length >= 2);
  if (!P.length || !sur.length || !first.length || !sur.some((w) => P.includes(w))) return false;
  const given = P.filter((w) => !sur.includes(w) && !PARTICLES.has(w));
  if (!given.length) return false;
  const words = given.filter((w) => !isInitials(w));
  const close = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));
  if (words.length) return words.some((w) => first.some((f) => close(w, f)));
  return first.some((f) => f[0] === given[0][0]);
}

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
  // 2.36.0: the name is what is left of a person's name (cleanName): never a reference, a bank or a word like "Payment".
  const name = cleanName(raw);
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
 * Enough to know the payer again (2.36.0, tighter): a person's name (cleanName: an initial or first name with a surname), or the
 * bank with the last digits of the account. A reference ("BP0001", "Capitec BP0907") says who the money is for, not who sent it, a
 * bank or "Immediate payment" says how it came, and a cash or ATM deposit says where it was paid in: none of them is a payer.
 */
export function canRecognise(f) {
  const x = f || {};
  if (x.cash && !x.last4) return false;
  return !!cleanName(x.name) || !!(x.bank && x.last4);
}

/** One key for "the same payer": the bank, then the last digits when known, else the name (2.36.0: never the reference). */
export function identity(f) {
  const x = f || {};
  if (x.bank && x.last4) return `${x.bank}|#${x.last4}`;
  const name = cleanName(x.name);
  if (name) return `${x.bank || ''}|n:${name}`;
  return `${x.bank || ''}|r:${norm(x.ref)}`;
}

/**
 * Does a register payer fit what a line or slip says? The bank must not differ (either may be unknown); then the same last digits
 * of the account, or (2.36.0) a name that is the same person as one it is known by (samePerson: "T MOKOENA" is "THANDI MOKOENA").
 * A reference alone never fits: it names the member, not the payer. payer: { bank, last4, names: [], refs: [] }.
 */
export function fits(payer, f) {
  const p = payer || {}, x = f || {};
  if (p.bank && x.bank && p.bank !== x.bank) return false;
  if (p.last4 && x.last4) return p.last4 === x.last4;
  const name = toks(x.name);
  return !!name.length && (p.names || []).some((n) => sameToks(toks(n), name));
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
 * A buddy's payment (p.buddy, buddy.js) is left out: someone who helped once is not the member's payer.
 *   data: { payments, deposits, statementLines, payers, links }  links: the suggestions already made (any status)
 * Returns { suggestions: [{ key, ident, payer: { bank, last4, name, ref }, payerId, bp, from: [{ kind, ref, day, amount }], refSays }],
 *   counts: { payments, lines, slips, unclear, payers, links, already, rejected, waiting, refDiffers } }.
 */
export function backfillPlan({ payments = [], deposits = [], statementLines = [], payers = [], links = [] } = {}) {
  const pays = Object.fromEntries(payments.filter((p) => p && p.status === 'confirmed' && !p.buddy).map((p) => [p.no, p]));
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

/**
 * What the admins are asked to check (2.36.0, the owner's words of 19 Dec 2026: "able to identify a certain payer that has paid into
 * different BP numbers, instead of checking one person [at a time]"). From the suggestions waiting, the register and the members:
 *   - a suggestion with no payer in it (only a reference, a bank, a word like "Payment", or one word) is junk: never a new payer;
 *   - the suggestions of one person (samePerson, or the same bank and account digits) are one payer, with the register payers that
 *     are that person;
 *   - that payer pays for two or more different BP numbers: ONE item ('many') with each BP number, its member and the payments;
 *   - it pays for one BP number and its name is not that member's: one item ('other');
 *   - it pays for one BP number and its name is that member's (or the register already links it to that member): quiet, no item.
 *     The admins can link those all at once (adminPayerTidy) and new ones are linked as their payment is confirmed (payerLearn).
 * Careful matching: a name that could be either of two different full names (an initial "T MOKOENA" with "THABO MOKOENA" and
 * "THANDI MOKOENA") stays on its own. Nothing is saved here.
 *   suggestions: payerLinks (status suggested)   payers: the register   members: { [bp]: { name, surname } }
 * Returns { items: [{ id, kind: 'many' | 'other', label, names, bank, last4, keys, payerIds, bps: [{ bp, who, linked, keys, pays:
 *   [{ pay, day, amount }], refSays }] }], quiet: [{ keys, bp, payerId }], junk: [key], counts }. Items: most BP numbers first.
 */
export function payerReview({ suggestions = [], payers = [], members = {} } = {}) {
  const ents = [], junk = [];
  for (const s of suggestions || []) {
    if (!s || !s.key || (s.status && s.status !== 'suggested')) continue;
    const p = s.payer || {}, name = cleanName(p.name), f = { bank: p.bank || '', last4: p.last4 || '', name };
    if (!canRecognise(f)) { junk.push(s.key); continue; }
    ents.push({ s, name, T: name ? name.split(' ') : [], bank: f.bank, last4: f.last4 });
  }
  const full = (e) => e.T.filter((w) => !isInitials(w)).length >= 2;
  const acct = (a, b) => !!(a.bank && a.last4 && a.bank === b.bank && a.last4 === b.last4);
  const same = (a, b) => acct(a, b) || sameToks(a.T, b.T);
  // One person: union-find. First the pairs that cannot be unclear (two full names, or two names with only an initial).
  const up = ents.map((_, i) => i);
  const root = (i) => (up[i] === i ? i : (up[i] = root(up[i])));
  const join = (i, j) => { up[root(i)] = root(j); };
  for (let i = 0; i < ents.length; i++) for (let j = i + 1; j < ents.length; j++) {
    if ((acct(ents[i], ents[j]) || full(ents[i]) === full(ents[j])) && same(ents[i], ents[j])) join(i, j);
  }
  // Then a name with only an initial joins a full name only when exactly one person (group) fits it.
  const groupsOf = () => { const g = new Map(); ents.forEach((_, i) => { const r = root(i); g.set(r, (g.get(r) || []).concat([i])); }); return g; };
  for (const [r, idx] of groupsOf()) {
    if (idx.some((i) => full(ents[i]))) continue;
    const hits = new Set();
    ents.forEach((e, k) => { if (full(e) && idx.some((i) => same(ents[i], e))) hits.add(root(k)); });
    if (hits.size === 1) join(r, [...hits][0]);
  }
  const reg = (payers || []).filter((p) => p && !p.removed).map((p) => ({ p, N: (p.names || []).map(toks).filter((x) => x.length) }));
  const items = [], quiet = [];
  for (const idx of groupsOf().values()) {
    const G = idx.map((i) => ents[i]);
    const mine = reg.filter(({ p, N }) => G.some((e) => (e.s.payerId && e.s.payerId === p.id) || acct(e, p) || N.some((n) => sameToks(n, e.T))));
    const rows = new Map();
    const row = (bp) => { if (!rows.has(bp)) rows.set(bp, { bp, who: '', linked: false, keys: [], pays: [], refSays: [] }); return rows.get(bp); };
    for (const { p } of mine) for (const bp of p.pays || []) row(bp).linked = true;
    for (const e of G) {
      const r = row(e.s.bp);
      r.keys.push(e.s.key);
      for (const f of e.s.from || []) if (f && f.pay && r.pays.length < 5 && !r.pays.some((x) => x.pay === f.pay)) r.pays.push({ pay: f.pay, day: f.day || '', amount: Number(f.amount || 0) });
      for (const b of e.s.refSays || []) if (!r.refSays.includes(b)) r.refSays.push(b);
    }
    for (const r of rows.values()) { const m = members[r.bp]; r.who = m ? [m.name, m.surname].filter(Boolean).join(' ') : ''; }
    const keys = G.map((e) => e.s.key), payerIds = mine.map(({ p }) => p.id);
    const names = [...new Set(G.map((e) => e.name).filter(Boolean))];
    if (rows.size === 1) {
      const [r] = rows.values();
      // Quiet: the register already links this person to the member, or every way the name is written is the member's own.
      if (r.linked || G.every((e) => e.name && nameIsMember(e.name, members[r.bp]))) { quiet.push({ keys, bp: r.bp, payerId: payerIds[0] || '' }); continue; }
    }
    const label = names.slice().sort((a, b) => b.split(' ').filter((w) => !isInitials(w)).length - a.split(' ').filter((w) => !isInitials(w)).length || b.length - a.length)[0]
      || payerLabel({ bank: G[0].bank, last4: G[0].last4 });
    items.push({ id: keys[0], kind: rows.size >= 2 ? 'many' : 'other', label, names, bank: G[0].bank, last4: G[0].last4, keys, payerIds,
      bps: [...rows.values()].sort((a, b) => (a.linked === b.linked ? (a.bp < b.bp ? -1 : 1) : a.linked ? -1 : 1)) });
  }
  items.sort((a, b) => b.bps.length - a.bps.length || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
  const counts = { waiting: (suggestions || []).length, items: items.length, many: items.filter((x) => x.kind === 'many').length,
    other: items.filter((x) => x.kind === 'other').length, quiet: quiet.reduce((n, q) => n + q.keys.length, 0), quietPayers: quiet.length, junk: junk.length };
  return { items, quiet, junk, counts };
}

/* ---------- 2.59.0 (Bank vs app R3): payer memory, learned from approved ties ---------- */
// The register above is what admins confirmed, one payer at a time. The memory is smaller and learns by itself, only from money two
// people (or the app's certain rule) already agreed on: a tie the app made itself, ties a second full admin approved (tieLines), and
// a payment confirmed by a different admin that was recorded from a bank line (one line, a split or a group of lines). It remembers
// the payer's name on the bank line (payerText: cleanName, so case, spaces, banks, "Immediate payment", reference and other numbers
// are left out, and the order of the words does not matter) and the BP numbers that name paid for, how many different bank lines
// showed it and when it was last seen. It only ever makes a tie "likely" for two admins (tiematch.js); on its own it is never
// "certain". It is kept for full admins only (payerMemory/{pm…}: no browser and no robot can read it, reads.js), its words are never
// logged, and an admin can forget a BP number it learned wrongly (then the lines it came from never teach it again).

/** How many bank line keys are kept per BP number (to count each line once); the count itself goes on. */
export const MEMORY_LINES = 20;
/**
 * The payer's text of a bank line as the memory knows it: the person's name left after cleanName (banks, "Immediate payment",
 * references, BP and other numbers taken out), in capitals, the words in alphabetical order ("MOKOENA T" and "T Mokoena" are one
 * text). '' when no person's name is left: then nothing is learned or looked up.
 */
export function payerText(desc) {
  const n = cleanName(desc);
  return n ? n.split(' ').sort().join(' ') : '';
}
/** The memory's key for a payer text (FNV-1a, twice): the same text, the same key. */
export function memoryKey(text) {
  const s = `mem|${text}`;
  const h = (seed) => { let x = seed >>> 0; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } return x.toString(16).padStart(8, '0'); };
  return 'pm' + h(2166136261) + h(3141592653);
}
export const MEMORY_KEY = /^pm[0-9a-f]{16}$/;

/**
 * One approved tie learned (pure): entry is the memory's record for this text (or null), { text, bp, line (its key), day }. A line
 * is counted once per BP number; a line an admin made the memory forget for that BP number is never learned again. Returns the new
 * record, or null when there is nothing to learn (no text, no BP number, or nothing new).
 */
export function memoryLearn(entry, { text, bp, line, day }) {
  if (!text || !/^BP-\d{4,6}$/.test(String(bp || '')) || !line) return null;
  const e = entry ? { ...entry, bps: { ...(entry.bps || {}) }, forgot: { ...(entry.forgot || {}) } } : { key: memoryKey(text), text, bps: {}, forgot: {} };
  if (((e.forgot[bp] || {}).lines || []).includes(line)) return null;
  const cur = e.bps[bp] || { n: 0, first: day || '', last: '', lines: [] };
  if ((cur.lines || []).includes(line)) return null;
  e.bps[bp] = { n: (cur.n || 0) + 1, first: cur.first || day || '', last: day && day > (cur.last || '') ? day : cur.last || day || '', lines: [...(cur.lines || []), line].slice(-MEMORY_LINES) };
  return e;
}
/** A tie put back (pure): that line no longer counts for these BP numbers. Returns the new record, or null when nothing changed. */
export function memoryUnlearn(entry, line, bps) {
  if (!entry || !line) return null;
  const e = { ...entry, bps: { ...(entry.bps || {}) } };
  let changed = false;
  for (const bp of bps || []) {
    const cur = e.bps[bp];
    if (!cur || !(cur.lines || []).includes(line)) continue;
    const lines = cur.lines.filter((k) => k !== line);
    if (!lines.length && (cur.n || 0) <= 1) delete e.bps[bp]; else e.bps[bp] = { ...cur, n: Math.max(0, (cur.n || 1) - 1), lines };
    changed = true;
  }
  return changed ? e : null;
}
/** An admin says a BP number was learned wrongly (pure): it is taken off, and its lines never teach it again. Null: not there. */
export function memoryForget(entry, bp, by = '') {
  if (!entry || !(entry.bps || {})[bp]) return null;
  const { [bp]: gone, ...rest } = entry.bps;
  const was = (entry.forgot || {})[bp] || {};
  return { ...entry, bps: rest, forgot: { ...(entry.forgot || {}), [bp]: { lines: [...new Set([...(was.lines || []), ...(gone.lines || [])])].slice(-50), n: gone.n || 0, by, at: new Date() } } };
}
/** What the memory says now: Map(text => [{ bp, n, last }]), most lines first (entries with nothing left are skipped). */
export function memoryMap(entries) {
  const out = new Map();
  for (const e of entries || []) {
    if (!e || !e.text) continue;
    const list = Object.entries(e.bps || {}).filter(([bp, x]) => /^BP-\d{4,6}$/.test(bp) && x && x.n > 0).map(([bp, x]) => ({ bp, n: x.n, last: x.last || '' }))
      .sort((a, b) => b.n - a.n || (a.bp < b.bp ? -1 : 1));
    if (list.length) out.set(e.text, list);
  }
  return out;
}

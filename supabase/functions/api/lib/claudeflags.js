// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.84.2, "Claude flags for admins" (the owner's decision of 24 Dec 2026: Claude only suggests and flags; people decide). The rules,
// as pure functions; the reads and saves are in adminclaudeflags.js.
// A flag is a warning Claude leaves for the admins, shown "Flagged by Claude" on the card it is about, with a reason in numbers only
// (BP, P, L and C numbers, dates and rands: never a name, a cellphone or an ID number). It never stops, changes or decides anything:
// nothing in the app reads a flag before it acts. A full admin (a person) dismisses it with a reason; Claude can never dismiss one.
// These are not the fraud flags of 2.26.0 (flags.js, worked out by the server every night): those are "Warnings from Claude" on the
// member page. Claude leaves these one by one, and the server checks each against the records before it is kept, so a flag is only
// ever kept when the records show what it says. Five kinds:
//   cert     a reported death's certificate that looks wrong for the case: the date of death read is not the report's, the ID number
//            read is not the one on the member or the family list, Claude could not read it well, or the same file is on another case
//   paid     "may have paid": a member on hold or owing, a bank line that names them (the owner's rule: their BP number alone, or a
//            name that fits only them) and nothing recorded from it
//   family   a family member added shortly before the death report about them, the same ID number on two members' lists, or a
//            person listed as a parent or older relative who is a child by their date of birth
//   payout   a family payment (or a part) recorded as paid with no proof from the bank after 2 days
//   doubles  a pair on Possible doubles kept as "both real" while the bank shows one line for the two
// Names on a certificate that do not match are not a flag: they already put the request on a name hold (rules.robotNameCheck).
import * as rules from './rules.js';
import { whoOf } from './tiematch.js';
import { rand } from './fmt.js';

const DAY = 864e5;
const ms = (v) => rules.toMs(v) || 0;
const day = (v) => (ms(v) ? rules.saDay(ms(v)) : '');

/** At most this many flags Claude makes in one South African day (the owner's cap). */
export const CAP_DAY = 50;
/** A family member added this many days or fewer before the death report about them is flagged. */
export const SOON_DAYS = 60;
/** A family payment with no proof this many days after it was recorded as paid is flagged. */
export const PROOF_DAYS = 2;
/** Someone listed as a parent or older relative but younger than this (by the date of birth on the list) is flagged. */
export const YOUNG_YEARS = 12;
/** A payment of the member within this many rand and days of the bank line counts as recorded from it (tiematch.js LIKELY_DAYS, NEAR). */
export const NEAR_RAND = 5;
export const NEAR_DAYS = 7;
/** Relationships that mean an older person (the list's words are free text, in English or the members' languages). */
export const ELDER = /\b(mother|father|parent|mom|mum|ma|dad|papa|grand ?(mother|father|parent|ma|pa)|granny|gogo|mkhulu|khulu|uncle|aunt|aunty|auntie|in-law|malume|mamncane|babomkhulu|ugogo|umama|ubaba|mme|ntate|rre)\b/i;

/** The kinds, what each is called on the card, and its reasons. */
export const KINDS = Object.freeze({
  cert: Object.freeze({ label: 'Death certificate', whys: ['date', 'id', 'unreadable', 'sameFile'] }),
  paid: Object.freeze({ label: 'May have paid', whys: ['line'] }),
  family: Object.freeze({ label: 'Family addition', whys: ['soon', 'sameId', 'age'] }),
  payout: Object.freeze({ label: 'Family payment proof', whys: ['noProof'] }),
  doubles: Object.freeze({ label: 'Possible doubles', whys: ['oneLine'] }),
});
export const kindLabel = (k) => (KINDS[k] ? KINDS[k].label : 'Flag');

const C_NO = /^C-\d{4,6}$/, P_NO = /^P-\d{4,6}$/, BP_NO = /^BP-\d{4}$/, LINE_KEY = /^L[0-9a-f]{16}$/, PERSON = /^[A-Za-z0-9_-]{1,40}$/;
const pairKey = (a, b) => [a, b].sort().join('+');

/**
 * What Claude sent, checked: { kind, why, target: { no?, bp?, personId?, lineKey?, pair?, part? } } or { error }. Only these fields are
 * kept; Claude sends no words of its own (the reason is made here, from the records).
 */
export function cleanFlag(x) {
  const f = x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  const kind = String(f.kind || '');
  const k = KINDS[kind];
  if (!k) return { error: `Unknown kind of flag. Use one of: ${Object.keys(KINDS).join(', ')}.` };
  const why = String(f.why || (k.whys.length === 1 ? k.whys[0] : ''));
  if (!k.whys.includes(why)) return { error: `A ${kind} flag needs "why": one of ${k.whys.join(', ')}.` };
  const no = String(f.no || '').toUpperCase(), bp = String(f.bp || '').toUpperCase();
  if (kind === 'cert') return C_NO.test(no) ? { kind, why, target: { no } } : { error: 'A cert flag needs "no": the support request (C-…).' };
  if (kind === 'paid') {
    if (!BP_NO.test(bp)) return { error: 'A paid flag needs "bp": the member (BP-…).' };
    const lineKey = String(f.lineKey || '');
    return LINE_KEY.test(lineKey) ? { kind, why, target: { bp, lineKey } } : { error: 'A paid flag needs "lineKey": the key of a saved bank line (L and 16 letters or digits).' };
  }
  if (kind === 'family') {
    if (!BP_NO.test(bp)) return { error: 'A family flag needs "bp": the member whose list it is (BP-…).' };
    const personId = String(f.personId || '');
    if (!PERSON.test(personId)) return { error: 'A family flag needs "personId": the person on the family list.' };
    if (why === 'soon' && !C_NO.test(no)) return { error: 'A "soon" family flag needs "no": the death report about that person (C-…).' };
    return { kind, why, target: { bp, personId, ...(why === 'soon' ? { no } : {}) } };
  }
  if (kind === 'payout') {
    if (!C_NO.test(no)) return { error: 'A payout flag needs "no": the support request (C-…).' };
    const part = f.part == null || f.part === '' ? 0 : Number(f.part);
    if (!Number.isInteger(part) || part < 0 || part > 9) return { error: 'A payout flag\'s "part" is the part number (0 or none: paid in one go).' };
    return { kind, why, target: { no, part } };
  }
  const two = String(f.pair || '').toUpperCase().split('+');
  if (two.length !== 2 || !two.every((n) => P_NO.test(n)) || two[0] === two[1]) return { error: 'A doubles flag needs "pair": two payment numbers, for example P-0101+P-0102.' };
  return { kind, why, target: { pair: pairKey(two[0], two[1]) } };
}

/** One open flag for the same thing: the kind, its reason and what it is about. */
export function flagKey(f) {
  const t = f.target || {};
  const what = { cert: t.no, paid: `${t.bp}:${t.lineKey}`, family: `${t.bp}:${t.personId}`, payout: `${t.no}:${t.part || 0}`, doubles: t.pair }[f.kind];
  return `${f.kind}:${f.why}:${what}`;
}

/* ---------------- each kind's rule: { stop } (nothing to flag, and why) or { bp, no?, reason } ---------------- */

const OPEN = ['pending', 'disputed'];
/** What Claude read from the certificate that the app keeps (the fields of robotread.js SUGGEST_FIELDS.request). */
const CERT_READ = [['names', 'the first names'], ['surname', 'the surname'], ['dateOfDeath', 'the date of death'], ['certNo', 'the certificate number'], ['idLast4', 'the ID number']];

/**
 * cert: r the request; person the family-list entry it is about (or the main member as a person); member the member record (for a main
 * member's own ID on file); same: other requests with the same certificate file (their C-numbers).
 */
export function certRule(t, { r, person = null, same = [] } = {}) {
  const no = t.target.no;
  if (!r) return { stop: `${no} was not found.` };
  if (!OPEN.includes(r.status)) return { stop: `${no} is ${r.status || 'not open'}: a certificate flag is for a death report the admins are still checking.` };
  if (t.why === 'sameFile') {
    const others = [...new Set(same.filter((n) => n && n !== no))].sort();
    return others.length ? { bp: r.bp, no, reason: `The same certificate file is on ${others.join(', ')}.` } : { stop: `No other request has the same certificate file as ${no}.` };
  }
  const rr = r.robotRead;
  if (!rr) return { stop: `Claude has not read ${no}'s certificate yet: send what you read (suggest) first.` };
  if (t.why === 'date') {
    if (!rr.dateOfDeath || !r.dateOfDeath) return { stop: `There is no date of death to compare on ${no} (the read or the report has none).` };
    if (rr.dateOfDeath === r.dateOfDeath) return { stop: `The dates of death agree on ${no}.` };
    return { bp: r.bp, no, reason: `The date of death read on the certificate (${rr.dateOfDeath}) is not the date on the report (${r.dateOfDeath}).` };
  }
  if (t.why === 'id') {
    const main = r.personId === 'main';
    const onList = !!(person && person.idHash && rr.idPep);
    const differs = rr.idOnMember === 'different' || (onList && person.idHash !== rr.idPep);
    if (!rr.idLast4) return { stop: `Claude read no ID number on ${no}'s certificate.` };
    if (!differs) return { stop: rr.idOnMember === 'same' || onList ? `The ID number on ${no}'s certificate is the one on file.` : `There is no ID number on ${r.bp}'s ${main ? 'member record' : 'family list'} to compare with.` };
    // 2.84.2 review: no digits of the ID number in the reason (it is kept, and shown, away from the certificate).
    return { bp: r.bp, no, reason: `The ID number read on the certificate does not match the one on file (${r.bp}'s ${main ? 'member record' : 'family list'}).` };
  }
  // unreadable
  const missing = CERT_READ.filter(([k]) => !rr[k]).map(([, w]) => w);
  if (rr.confidence !== 'low' && missing.length < CERT_READ.length) return { stop: `Claude read ${no}'s certificate (${rr.confidence || 'no'} confidence): send "low" with the read when it is hard to read.` };
  return { bp: r.bp, no, reason: `Claude could not read the certificate well (${rr.confidence || 'no'} confidence${missing.length ? `; not read: ${missing.join(', ')}` : ''}). Check it by eye.` };
}

/**
 * paid: m the member; owing: what they still owe (item numbers: L-…, REG); line the saved bank line (bankLines: { key, d, desc, in,
 * park }); tie: '' or what the line already is ("tied to P-0101", "dealt with", "recorded as a deposit"); waiting: their payments waiting
 * for a check; recent: their confirmed payments; people: the roster ({ bp, n, s, c }) for the name rule.
 */
export function paidRule(t, { m = null, owing = [], line = null, tie = '', waiting = [], recent = [], people = [] } = {}) {
  const { bp, lineKey } = t.target;
  if (!m || m.status === 'left') return { stop: `${bp} is not an active member.` };
  if (!m.onHold && !owing.length) return { stop: `${bp} is not on hold and owes nothing now.` };
  if (!line) return { stop: `${lineKey} is not a line of a saved bank statement. An admin saves the statement in Bank vs app first.` };
  if (!(Number(line.in) > 0)) return { stop: `${lineKey} is not money in.` };
  if (line.park) return { stop: `${lineKey} is parked in Bank vs app: an admin already looked at it.` };
  if (line.handTie && line.handTie.entry) return { stop: `${lineKey} is tied to money paid ahead added by hand: its money is recorded.` }; // 2.85.0
  if (tie) return { stop: `${lineKey} is already ${tie}: its money is recorded.` };
  if (waiting.length) return { stop: `${bp} has a payment waiting for a check (${waiting.map((p) => p.no).join(', ')}): that may be this money.` };
  const near = recent.filter((p) => Math.abs(Number(p.amount) - Number(line.in)) <= NEAR_RAND && p.paidOn && Math.abs(Date.parse(p.paidOn) - Date.parse(line.d)) / DAY <= NEAR_DAYS);
  if (near.length) return { stop: `${bp} has ${near.map((p) => p.no).join(', ')} for about the same amount near that day: that may be this money.` };
  const who = whoOf(line.desc || '', { people });
  const by = who.bps.length === 1 && who.bps[0] === bp ? 'bp' : !who.bps.length && who.names.length === 1 && who.names[0] === bp ? 'name' : '';
  if (!by) return { stop: `${lineKey} does not point at ${bp} alone (the owner's rule: their BP number and no other, or a name that fits only them).` };
  const state = m.onHold ? 'is on hold' : `owes ${owing.join(', ')}`;
  return { bp, reason: `Bank line ${line.d} ${rand(Number(line.in))} has ${by === 'bp' ? 'their BP number in the reference' : 'a name that fits only this member'}, but nothing is recorded from it. ${bp} ${state}.` };
}

/** A real day as YYYY-MM-DD (not 2020-02-30, not a time, not in the future), or ''. */
export const bornDay = (v, now = Date.now()) => {
  const s = String(v == null ? '' : v).trim();
  if (!/^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)) return '';
  const b = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(b.getTime()) && b.toISOString().slice(0, 10) === s && b.getTime() <= now + DAY ? s : '';
};
/** Whole years old on now (South African day). born: a day bornDay accepted. */
export const ageOn = (born, now) => {
  const b = new Date(`${born}T00:00:00Z`), n = new Date(now + 2 * 36e5);
  let y = n.getUTCFullYear() - b.getUTCFullYear();
  if (n.getUTCMonth() < b.getUTCMonth() || (n.getUTCMonth() === b.getUTCMonth() && n.getUTCDate() < b.getUTCDate())) y -= 1;
  return y;
};
/**
 * family: m the member; r the death report (for 'soon'); sameId: the other BP numbers whose record or family list has the same ID
 * number (worked out by the caller from the stored hashes, never the number itself); now: ms.
 */
export function familyRule(t, { m = null, r = null, sameId = [], now = Date.now() } = {}) {
  const { bp, personId } = t.target;
  if (!m) return { stop: `${bp} was not found.` };
  const p = (m.family || []).find((x) => x && x.id === personId);
  if (!p) return { stop: `That person is not on ${bp}'s family list.` };
  if (t.why === 'soon') {
    const no = t.target.no;
    if (!r || r.bp !== bp || r.personId !== personId) return { stop: `${no} is not a death report about that person on ${bp}'s list.` };
    if (r.status === 'rejected') return { stop: `${no} was rejected.` };
    const added = ms(p.addedAt), sent = ms(r.receivedAt);
    if (!added || !sent) return { stop: `The day that person was added, or the day ${no} was sent, is not known.` };
    const days = Math.floor((sent - added) / DAY);
    if (days > SOON_DAYS) return { stop: `Added ${days} days before ${no} was sent (more than ${SOON_DAYS}).` };
    return { bp, no, reason: `Added to ${bp}'s family list on ${rules.saDay(added)}, ${Math.max(0, days)} ${days === 1 ? 'day' : 'days'} before death report ${no} was sent.` };
  }
  if (t.why === 'sameId') {
    if (!p.idHash) return { stop: `There is no ID number for that person on ${bp}'s list.` };
    const others = [...new Set(sameId.filter((b) => b && b !== bp))].sort();
    if (!others.length) return { stop: 'No other member has the same ID number.' };
    // bps: every membership involved, so no admin on any of them can dismiss it (adminFlagDismiss).
    return { bp, bps: [bp, ...others], reason: `The same ID number is on ${others.join(', ')} too (a person on ${bp}'s family list).` };
  }
  // age
  if (!ELDER.test(String(p.relationship || ''))) return { stop: 'That person is not listed as a parent or an older relative.' };
  if (!p.born) return { stop: `There is no date of birth for that person on ${bp}'s list: the app cannot check the age.` };
  const born = bornDay(p.born, now);
  if (!born) return { stop: `The date of birth for that person on ${bp}'s list is not a day the app can read (YYYY-MM-DD): no age flag.` };
  const age = ageOn(born, now);
  if (age >= YOUNG_YEARS) return { stop: `${age} years old fits the relationship.` };
  // 2.84.2 review: no date of birth in the reason.
  return { bp, reason: `Listed as a parent or an older relative on ${bp}'s family list, but under ${YOUNG_YEARS} (age from the family list).` };
}

/** payout: r the request; now: ms. part 0 is a family payment made in one go (before 2.20.0, or all at once). */
export function payoutRule(t, { r = null, now = Date.now() } = {}) {
  const { no, part } = t.target;
  if (!r) return { stop: `${no} was not found.` };
  const one = part ? (r.parts || []).find((x) => x && Number(x.n) === part) : r.status === 'paid' && !(r.parts || []).length ? { amount: r.paidAmount, paidAt: r.paidAt, proof: r.payoutProof } : null;
  const what = part ? `Part ${part} of ${no}` : no;
  if (!one || !ms(one.paidAt)) return { stop: `${what} is not recorded as paid.` };
  if (one.proof) return { stop: `${what} has its proof from the bank.` };
  const days = Math.floor((now - ms(one.paidAt)) / DAY);
  if (days < PROOF_DAYS) return { stop: `${what} was paid less than ${PROOF_DAYS} days ago: the proof may still come.` };
  return { bp: r.bp, no, reason: `${what}: ${rand(Number(one.amount || 0))} paid to the family on ${day(one.paidAt)}, with no proof from the bank after ${days} days.` };
}

/**
 * 2.85.0 (a bug of 2.84.2: P-0904 and P-0916, one bank line, were refused as "The bank shows 2 lines"): the bank lines tied to these
 * payments, each saved bank line once (pure), as topup.js bankRecords reads them (2.84.1). A deposit recorded before 2.56.0 has no
 * lineKey; it is the line banklines.depositKeys gives it (its old id, or the one line of its date and amount), so it and the statement
 * line record of the same line are one line. A record that is no saved line stays a line of its own (it may be other money).
 *   stLines: statement line records ({ key or id, d, amount, payNos }); deposits: ({ id, status, payNo, alsoPays, lineKey, date, amount });
 *   bank: { lines: the saved bank lines, depKey: banklines.depositKeys }; nos: the payment numbers.
 * Returns [{ key, d, amount }], one a line. Deposits assigned or set aside count, as before.
 */
export function linesOf({ stLines = [], deposits = [], bank = {}, nos = [] } = {}) {
  const saved = new Map(((bank && bank.lines) || []).filter((l) => l && l.key).map((l) => [String(l.key), l]));
  const depKey = (bank && bank.depKey) || new Map(), want = new Set(nos.map(String)), out = new Map();
  const put = (key, d, amount) => {
    const l = saved.get(key);
    if (!out.has(key)) out.set(key, l ? { key, d: String(l.d || d || ''), amount: Number(l.in || amount || 0) } : { key, d: d || '', amount: Number(amount || 0) });
  };
  for (const l of stLines || []) {
    const key = String((l && (l.key || l.id)) || '');
    if (key && (l.payNos || []).some((n) => want.has(String(n)))) put(key, l.d, l.amount);
  }
  for (const d of deposits || []) {
    if (!d || !['assigned', 'set aside'].includes(d.status)) continue;
    if (![d.payNo, ...(Array.isArray(d.alsoPays) ? d.alsoPays : [])].some((n) => n && want.has(String(n)))) continue;
    const k = depKey.get(d.id) || (d.lineKey && saved.has(d.lineKey) ? d.lineKey : '');
    put(k || `deposit:${d.id}`, d.date, d.amount);
  }
  return [...out.values()];
}

/**
 * doubles: check the doubleChecks record of the pair; lines: the bank lines tied to either payment ([{ key, d, amount }], one per line);
 * pays: the two payments ({ no, bp }), so the flag knows every membership involved.
 */
export function doublesRule(t, { check = null, lines = [], pays = [] } = {}) {
  const [a, b] = t.target.pair.split('+');
  if (!check || check.decision !== 'both-real') return { stop: `${a} and ${b} were not kept as both real on Possible doubles.` };
  const bps = [...new Set([check.bp, ...pays.map((p) => p && p.bp)].filter(Boolean))].sort();
  if (!bps.length) return { stop: `There is no BP number on ${a} or ${b}: an admin could not tell whose it is.` };
  const keys = [...new Map(lines.filter((l) => l && l.key).map((l) => [l.key, l])).values()];
  if (!keys.length) return { stop: `No bank line is tied to ${a} or ${b} yet: nothing to compare.` };
  if (keys.length > 1) return { stop: `The bank shows ${keys.length} lines for ${a} and ${b}.` };
  const l = keys[0];
  return { bp: check.bp || bps[0], bps, reason: `${a} and ${b} were kept as two real payments, but the bank shows one line for them (${l.d || 'no date'} ${rand(Number(l.amount || 0))}). A second look, please.` };
}

export const RULES = { cert: certRule, paid: paidRule, family: familyRule, payout: payoutRule, doubles: doublesRule };

/* ---------------- caps, duplicates and dismissing ---------------- */

/** A dismissed flag's thing is not flagged again for this many days (2.84.2 review: no nagging an admin who already looked). */
export const DISMISSED_QUIET_DAYS = 30;
/** At most this many refused items a South African day: each refusal can read records, so refusals cannot drive endless scans. */
export const REFUSED_DAY = 200;
/**
 * Before a flag is kept: no open flag for the same thing, none dismissed in the last 30 days, and at most CAP_DAY made today.
 * open: { key: F-… }; dismissed: { key: ms }; made: today's count.
 */
export function addBlock(key, { open = {}, dismissed = {}, made = 0, now = Date.now() } = {}) {
  if (open[key]) return `${open[key]} is already open for the same thing.`;
  const was = Number(dismissed[key] || 0);
  if (was && now - was < DISMISSED_QUIET_DAYS * DAY) return `An admin dismissed a flag for the same thing on ${rules.saDay(was)}: not flagged again for ${DISMISSED_QUIET_DAYS} days.`;
  if (made >= CAP_DAY) return `Claude already made ${CAP_DAY} flags today, the most in one day. Try again tomorrow.`;
  return '';
}

/** An admin's reason for dismissing: one line, 3 to 160 characters, or { error }. */
export function dismissWhy(v) {
  const w = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (w.length < 3) return { error: 'Say why it is dismissed (a few words, kept in the activity log).' };
  return { why: w.slice(0, 160) };
}
/** Can this flag be dismissed now? '' or why not. */
export function dismissBlock(f) {
  if (!f) return 'Flag not found.';
  if (f.status !== 'open') return `${f.id} was already dismissed${f.dismissed && f.dismissed.by ? ` by ${f.dismissed.by}` : ''}.`;
  return '';
}

/**
 * How a flag reads in the activity log: "F-0003 Death certificate C-0004 BP-0001". The flag number, its kind and the numbers it is
 * about only: never the reason or an admin's words for dismissing (limited admins and Claude read the log; 2.84.2 review). Those stay
 * on the flag, which only full admins and Claude read.
 */
export function flagWords(f) {
  const t = f.target || {};
  const on = [...new Set([t.no, t.pair, t.part ? `part ${t.part}` : '', t.bp, ...(f.bps || []), f.bp].filter(Boolean).map(String))];
  return `${f.id} ${kindLabel(f.kind)}${on.length ? ` ${on.join(' ')}` : ''}`;
}

/* ---------------- the month in numbers (This week, and Claude's own read) ---------------- */

const inMonth = (month) => (v) => !!ms(v) && rules.saDay(ms(v)).slice(0, 7) === month;
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
/** 'YYYY-MM' (South African time), or '' for a month that is not one. */
export const monthOf = (v, now = Date.now()) => (v == null || v === '' ? rules.saDay(now).slice(0, 7) : /^20\d\d-(0[1-9]|1[0-2])$/.test(String(v)) ? String(v) : '');

/**
 * Claude in one month, counts and rands only (never a member, a payment or an admin):
 *   flags: raised, dismissed, open now, and each kind's raised and dismissed
 *   suggestions: top-ups (adminTopUpSuggest: sent, asked by an admin, dismissed, the rands asked) and undos of copies (robotUndo: sent,
 *     undone by an admin, dismissed, the rands undone)
 *   proposals (2.84.0): made, confirmed (and the rands they changed), asked as top-ups, turned down, put back, expired
 * flags: claudeFlags records; payments: every payment; proposals: every proposal; month: 'YYYY-MM'.
 */
export function monthNumbers({ flags = [], payments = [], proposals = [], month, now = Date.now() } = {}) {
  const m = monthOf(month, now), inM = inMonth(m);
  const byKind = Object.fromEntries(Object.keys(KINDS).map((k) => [k, { raised: 0, dismissed: 0 }]));
  const fl = { raised: 0, dismissed: 0, open: 0, byKind };
  for (const f of flags) {
    if (!f || !KINDS[f.kind]) continue;
    if (f.status === 'open') fl.open += 1;
    if (inM(f.createdAt)) { fl.raised += 1; byKind[f.kind].raised += 1; }
    if (f.status === 'dismissed' && f.dismissed && inM(f.dismissed.at)) { fl.dismissed += 1; byKind[f.kind].dismissed += 1; }
  }
  const tu = { sent: 0, accepted: 0, dismissed: 0, amount: 0 }, un = { sent: 0, accepted: 0, dismissed: 0, amount: 0 };
  for (const p of payments) {
    if (!p) continue;
    const s = p.topUpSuggest, d = p.topUpSuggestDone;
    if (s && inM(s.at)) tu.sent += 1;
    if (d && d.asked) { if (inM(d.at)) tu.sent += 1; if (inM(d.askedAt)) { tu.accepted += 1; tu.amount = c2(tu.amount + Number(d.diff || 0)); } }
    if (d && d.dismissed && inM(d.at)) { tu.sent += 1; tu.dismissed += 1; } // a dismissed one keeps only the day it was dismissed
    const u = p.robotUndo;
    if (u && u.robot) {
      if (inM(u.at)) un.sent += 1;
      if (u.dismissed && inM(u.dismissed.at)) un.dismissed += 1;
      else if (p.status === 'undone' && inM(p.undoneAt)) { un.accepted += 1; un.amount = c2(un.amount + Number(p.amount || 0)); }
    }
  }
  const claude = proposals.filter((p) => p && p.kind !== 'putBack');
  const conf = claude.filter((p) => p.status === 'confirmed' && inM((p.confirmed || {}).at));
  const pr = {
    made: claude.filter((p) => inM(p.createdAt)).length, confirmed: conf.length,
    amount: c2(conf.reduce((t, p) => t + Math.abs(Number((p.change || {}).diff || 0)), 0)),
    asked: claude.filter((p) => p.status === 'asked' && inM((p.asked || {}).at)).length,
    rejected: claude.filter((p) => p.status === 'rejected' && inM((p.rejected || {}).at)).length,
    putBack: proposals.filter((p) => p && p.kind === 'putBack' && p.status === 'confirmed' && inM((p.confirmed || {}).at)).length,
    expired: claude.filter((p) => p.status === 'expired' && inM(p.expiredAt)).length,
  };
  return { month: m, flags: fl, suggestions: { topUps: tu, undos: un }, proposals: pr };
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Fraud and mistake checks (2.2). Pure functions only: each gives the admin a warning to look at; none of them
// refuses or changes anything by itself. Unit tests: tests/unit/checks.test.mjs.
import { similarName, toMs, listedOn } from './rules.js';
import { personKey } from './names.js';
import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")

const DAY = 864e5;
const saDay = (ms) => new Date(ms + 2 * 3600e3).toISOString().slice(0, 10); // South African date
const words = (s) => String(s || '').toLowerCase().replace(/[^a-z' -]/g, ' ').split(/[\s-]+/).filter((w) => w.length > 1);

/* ---------------- slips ---------------- */

/** A slip dated before the contribution it pays was opened: an old slip used again? Only for payments of contributions alone. */
export function slipBeforeCall(dates, items, calls) {
  const ids = (items || []).map(String);
  if (!ids.length || !ids.every((x) => /^L-\d+$/.test(x))) return '';
  const opened = ids.map((id) => (calls || []).find((c) => c.id === id)).filter(Boolean).map((c) => ({ id: c.id, day: toMs(c.openedAt) ? saDay(toMs(c.openedAt)) : '' })).filter((c) => c.day);
  if (!opened.length) return '';
  const first = opened.sort((a, b) => (a.day < b.day ? -1 : 1))[0];
  const ds = (dates || []).map(String).filter((d) => /^20\d\d-\d\d-\d\d$/.test(d));
  if (!ds.length || !ds.every((d) => d < first.day)) return '';
  return `Slip date ${ds.sort()[ds.length - 1]} is before ${first.id} opened (${first.day})`;
}

/** The account a slip was paid into is not the society's: compares the last 4 digits read on the slip. */
export function accountNote(accounts, societyAccount) {
  const mine = String(societyAccount || '').replace(/\D/g, '').slice(-4);
  const seen = [...new Set((accounts || []).map(String).filter((a) => /^\d{4}$/.test(a)))];
  if (mine.length !== 4 || !seen.length || seen.includes(mine)) return '';
  return `Paid to account …${seen[0]}, not the society’s (…${mine})`;
}

/** How many bits differ between two 64-bit picture fingerprints (16 hex characters). */
export function hamming(a, b) {
  if (!/^[0-9a-f]{16}$/.test(a || '') || !/^[0-9a-f]{16}$/.test(b || '')) return 64;
  let n = 0;
  for (let i = 0; i < 16; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } }
  return n;
}
/** Other payments whose slip picture looks the same (cropped, resized or screenshotted again), not the same file. */
export function nearCopies(no, phash, fileHash, others, most = 6) {
  if (!/^[0-9a-f]{16}$/.test(phash || '') || /^0+$|^f+$/.test(phash)) return [];
  return (others || []).filter((x) => x.no !== no && x.phash && x.fileHash !== fileHash && !['rejected', 'undone', 'withdrawn'].includes(x.status) && hamming(phash, x.phash) <= most);
}

/* ---------------- payouts ---------------- */

/** The digits of a bank account, for comparing payouts without keeping the number in the open. */
export const accountDigits = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 6 ? d : ''; };

/**
 * 2.55.6: an account number is never written in the activity log in full: "the account ending 4321" (all admins read the log, and it
 * cannot be edited).
 */
export const accountEnd = (s) => { const d = accountDigits(s); return d ? `the account ending ${d.slice(-4)}` : 'the account on file'; };
/**
 * Text with every long number (7 digits or more, also typed in groups) cut to its last 4 digits, for old log lines and for what an
 * admin typed in another box. Dates and request, payment and BP numbers are left as they are.
 */
const DATE = /^(?:19|20)\d\d-[01]\d-[0-3]\d$/;
export const maskAccounts = (s) => String(s || '').replace(/(?:19|20)\d\d-[01]\d-[0-3]\d(?!\d)|(?<!\d)\d{7,}|(?<!\d|(?:^|[^A-Za-z])(?:BP|[A-Z])-)\d(?:[ -]?\d){6,}/g,
  (x) => (DATE.test(x) ? x : `••••${x.replace(/\D/g, '').slice(-4)}`));

/**
 * Red flags on a payout, shown to every approver:
 *   payee is not the claimant, the member or the next of kin; payee is an admin; the account was used on another request.
 * request: { no, claimant, member }   member: { name, surname, family }   admins: [{ name }]   reused: [{ no }]
 */
export function payeeFlags({ payee, request, member, admins, reused }) {
  const out = [];
  const fam = (member && member.family) || [];
  const known = [request && request.claimant, member && `${member.name} ${member.surname}`, ...fam.filter((p) => p.role === 'next-of-kin').map((p) => p.name)].filter(Boolean);
  // Two words in common (a first name and a surname) count as the same person; a surname alone does not.
  const hits = (n) => { const a = words(payee).filter((w) => w.length > 2); return words(n).filter((w) => w.length > 2 && a.some((x) => x === w || similarName(x, w))).length; };
  const strong = (n) => hits(n) >= Math.min(2, words(n).filter((w) => w.length > 2).length || 2);
  if (!known.some(strong)) out.push(`Payee “${payee}” is not the claimant, the member or the next of kin`);
  const admin = (admins || []).find((a) => strong(a.name));
  if (admin) out.push(`Payee has the same name as admin ${admin.name}`);
  for (const r of reused || []) out.push(`This bank account was also used on ${r.no}${r.person ? ` (for the late ${r.person})` : ''}`);
  return out;
}

/**
 * Paid through an admin, and the proof that the family was paid is still missing after this many days. 2.20.0: every part paid
 * to a family counts (approved requests while parts are paid, and paid ones), each with its own proof; a request paid in one go
 * before 2.20.0 is checked as before. part: the part number (0 for a request paid in one go).
 */
export const ONWARD_DAYS = 7;
export function onwardLate(requests, now = Date.now()) {
  const late = (at) => toMs(at) && now - toMs(at) > ONWARD_DAYS * DAY;
  const out = [];
  for (const r of requests || []) {
    const list = Array.isArray(r.parts) ? r.parts.filter((p) => p && Number(p.amount) > 0) : [];
    if (list.length) {
      if (r.status !== 'paid' && r.status !== 'approved') continue;
      for (const p of list) if (p.via && !(p.proof && p.proof.file) && late(p.paidAt)) out.push({ no: r.no, part: p.n, final: !!p.final, via: p.via.name, paidAt: saDay(toMs(p.paidAt)), amount: Number(p.amount || 0) });
    } else if (r.status === 'paid' && r.paidVia && !r.payoutProof && late(r.paidAt)) out.push({ no: r.no, part: 0, via: r.paidVia.name, paidAt: saDay(toMs(r.paidAt)), amount: Number(r.paidAmount || 0) });
  }
  return out;
}

/* ---------------- claims ---------------- */

/** Age in whole years from a South African ID number (YYMMDD…), on a date. Null when the date part is not a real date. */
export function idAge(id, onDay) {
  const d = String(id || '').replace(/\D/g, '');
  if (d.length !== 13) return null;
  const yy = +d.slice(0, 2), mm = +d.slice(2, 4), dd = +d.slice(4, 6);
  const on = new Date(String(onDay) + 'T12:00:00Z');
  if (isNaN(on)) return null;
  const year = 2000 + yy > on.getUTCFullYear() ? 1900 + yy : 2000 + yy;
  const born = new Date(Date.UTC(year, mm - 1, dd));
  if (born.getUTCMonth() !== mm - 1 || born.getUTCDate() !== dd) return null;
  let age = on.getUTCFullYear() - year;
  if (on.getUTCMonth() < mm - 1 || (on.getUTCMonth() === mm - 1 && on.getUTCDate() < dd)) age -= 1;
  return age;
}

/**
 * The date of birth in a South African ID number (YYMMDD…), as yyyy-mm-dd, for someone alive on onDay (the century is the one
 * that does not put the birth after that day). '' when it is not a real date. 2.21.0: a baby with no waiting period was listed
 * with a date of birth; at the death it is compared with the ID number on the certificate (admincalls.js).
 */
export function idBorn(id, onDay) {
  const d = String(id || '').replace(/\D/g, '');
  if (d.length !== 13) return '';
  const on = new Date(String(onDay) + 'T12:00:00Z');
  if (isNaN(on)) return '';
  const yy = +d.slice(0, 2), mm = +d.slice(2, 4), dd = +d.slice(4, 6);
  let year = 2000 + yy > on.getUTCFullYear() ? 1900 + yy : 2000 + yy;
  let born = new Date(Date.UTC(year, mm - 1, dd));
  if (born > on) { year -= 100; born = new Date(Date.UTC(year, mm - 1, dd)); } // born later this year: the century before
  if (born.getUTCMonth() !== mm - 1 || born.getUTCDate() !== dd) return '';
  return born.toISOString().slice(0, 10);
}

/** The age on the ID does not fit how the person is related to the member ("child" aged 80, "mother" aged 20). */
export function ageNote(age, relationship) {
  if (age == null) return '';
  const r = String(relationship || '').toLowerCase();
  const young = /grand ?(child|son|daughter)|child|son|daughter|umntwana|ingane|mzukulu|ngwana|setlogolo/.test(r) && !/grand ?(mother|father|parent)/.test(r);
  const old = /mother|father|parent|gogo|granny|mkhulu|umama|ubaba|aunt|uncle|malome|rakgadi/.test(r);
  if (young && age >= 60) return `ID says age ${age}, listed as ${relationship}`;
  if (old && age < 25) return `ID says age ${age}, listed as ${relationship}`;
  if (/spouse|wife|husband|partner|umfazi|umyeni/.test(r) && age < 16) return `ID says age ${age}, listed as ${relationship}`;
  return '';
}

/**
 * Added to the family list shortly before the death. 2.20.3: counted in calendar days in South African time, the same as the
 * stop in rules.requestReview (rules.listedOn). A death on an earlier day than the person was listed is that stop, so no warning
 * here; a death on the same day gets this warning ("on the day of the death"), never "-1 days". Up to and including 90 calendar
 * days: never fewer days than the old count in hours from noon on the date of death (which could be one day less).
 */
export const RECENT_DAYS = 90;
export function addedShortlyBefore(addedAt, dod) {
  const listed = listedOn(addedAt), died = String(dod);
  if (!listed || !/^\d{4}-\d\d-\d\d$/.test(died) || died < listed) return '';
  const days = Math.round((Date.parse(died) - Date.parse(listed)) / DAY);
  if (days > RECENT_DAYS) return '';
  return days === 0 ? 'Added to the family list on the day of the death' : `Added to the family list ${days} day${days === 1 ? '' : 's'} before the death`;
}

/** A person whose name was changed on the family list ("Fix spelling") shortly before the death: maybe someone else put in their place. */
export function renamedShortlyBefore(person, dod) {
  const at = toMs((person || {}).fixedAt), died = Date.parse(String(dod) + 'T12:00:00+02:00');
  if (!at || isNaN(died)) return '';
  const what = person.id === 'main' ? "The main member's name was changed" : 'Name changed on the family list';
  const first = person.originalName && person.originalName !== person.previousName ? `, first listed as ${person.originalName}` : '';
  const was = person.previousName ? ` (was ${person.previousName}${first})` : '';
  // 2.17.0: a name changed after the death is always shown (the certificate must match the name as it was on the list).
  if (at > died + DAY) { const after = Math.floor((at - died) / DAY); return `${what} ${after} day${after === 1 ? '' : 's'} after the death${was}`; }
  const days = Math.floor((died - at) / DAY);
  return days < RECENT_DAYS ? `${what} ${days} day${days === 1 ? '' : 's'} before the death${was}` : '';
}

/** The words of a name, for comparing (lower case, sorted). 2.19.0: the same key as one family list uses (names.js personKey). */
const nameKey = (n) => personKey(n);
/**
 * The same person on another membership: the same names and surname on another member's family list, or as another main member.
 * Members who left are skipped. Returns the warnings (✗).
 */
export function listedElsewhere(name, bp, members) {
  const k = nameKey(name), out = [];
  if (!k || k.split(' ').length < 2) return out;
  for (const m of members || []) {
    if (!m || m.bp === bp || m.status === 'left') continue;
    if (nameKey(`${m.name} ${m.surname}`) === k) out.push(`Same name as main member ${m.bp}: maybe one person on two memberships`);
    else if ((m.family || []).some((p) => p && !p.deceasedAt && nameKey(p.name) === k)) out.push(`Same name on ${m.bp}'s family list: maybe one person on two memberships`);
  }
  return out.slice(0, 5);
}

/* ---------------- people listed twice ---------------- */

/**
 * Main members who may be the same person: the same ID number (hash), or the same names and surname.
 * members: [{ bp, name, surname, status, idHash }]. Returns [{ a, b, why }] with a < b.
 */
export function samePeople(members, notSame = []) {
  const live = (members || []).filter((m) => m.status === 'active' || m.status === 'waiting');
  const skip = new Set((notSame || []).map((k) => String(k)));
  const out = [], seen = new Set();
  const add = (x, y, why) => {
    const [a, b] = x.bp < y.bp ? [x.bp, y.bp] : [y.bp, x.bp], k = `${a}|${b}`;
    if (a === b || seen.has(k) || skip.has(k)) return; seen.add(k); out.push({ a, b, why });
  };
  const byId = new Map(), byName = new Map();
  for (const m of live) {
    if (m.idHash) { if (byId.has(m.idHash)) add(byId.get(m.idHash), m, 'same ID number'); else byId.set(m.idHash, m); }
    const k = words(`${m.name} ${m.surname}`).sort().join(' ');
    if (k.split(' ').length >= 2) { if (byName.has(k)) add(byName.get(k), m, 'same names and surname'); else byName.set(k, m); }
  }
  return out;
}

/* ---------------- money in the bank ---------------- */

/**
 * Does this statement carry on from the ones saved before? Warns when the opening balance is not the closing balance of
 * the statement that ended the day before, and when days are missing between the last saved statement and this one.
 * saved: [{ from, to, opening, closing }]   cur: { from, to, opening, closing }
 */
export function continuity(saved, cur) {
  const out = [];
  if (!cur || !cur.from || !cur.to) return out;
  const prev = (saved || []).filter((s) => s.to < cur.from).sort((a, b) => (a.to < b.to ? 1 : -1))[0];
  if (!prev) return out;
  const next = new Date(Date.parse(prev.to + 'T12:00:00Z') + DAY).toISOString().slice(0, 10);
  if (next < cur.from) {
    const end = new Date(Date.parse(cur.from + 'T12:00:00Z') - DAY).toISOString().slice(0, 10);
    out.push(`No statement saved for ${next}${next === end ? '' : ` to ${end}`}`);
  } else if (prev.closing != null && cur.opening != null && Math.abs(Number(prev.closing) - Number(cur.opening)) > 0.009) {
    out.push(`Opening balance ${rand(cur.opening)} does not match the closing balance ${rand(prev.closing)} of the statement to ${prev.to}`);
  }
  return out;
}

/* ---------------- keeping certificates ---------------- */

/**
 * Every stored death certificate file of a request: the one on it and the ones an admin replaced (certFiles, 2.17.2), which are
 * kept until the certificate is due to be deleted and then deleted with it (POPIA: the owner's certMonths).
 */
export function certFilePaths(r) {
  return [...new Set([r && r.file, ...((r && r.certFiles) || []).map((c) => c && c.file)].filter((p) => typeof p === 'string' && p))];
}
/** The certificate history once its files are deleted: who replaced what, when and why stay; the file paths go. */
export const certFilesDeleted = (list, at) => (Array.isArray(list) ? list.map((c) => (c && c.file ? { ...c, file: null, fileDeletedAt: at } : c)) : list);

/**
 * When a request was finished: the day the family was paid, or the day it was not accepted (2.76.0; older ones have no such day, so
 * the last day known on the record). 0 while it is open: its certificate is never deleted.
 */
export function finishedAt(r) {
  if (r.status === 'paid') return toMs(r.paidAt) || 0;
  if (r.status !== 'rejected') return 0;
  return toMs(r.rejectedAt) || Math.max(0, ...[r.updatedAt, r.migratedAt, r.receivedAt].map((d) => toMs(d) || 0));
}
/** Finished requests whose death certificate should now be deleted: finished more than `months` ago, a file still kept. */
export function certsDue(requests, months, now = Date.now()) {
  const m = Number(months);
  if (!(m >= 1)) return [];
  return (requests || []).filter((r) => certFilePaths(r).length && !r.fileDeletedAt && finishedAt(r) && now - finishedAt(r) > m * 30.44 * DAY);
}

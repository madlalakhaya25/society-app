// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The name check on a death certificate (2.17.0), in one file kept the same in three places (2.18.0): the server
// (supabase/functions/api/lib/names.js), the admin site and the member site (web/admin/names.js, web/member/names.js). A test
// (tests/unit/copies.test.mjs) keeps the three copies the same, so a word the admin page marks green is a word the server counts.
// Plain functions only: no database, no page.

/**
 * Loose name match: ignores case, spaces and one typing mistake (one letter added, left out or different). Names shorter than 4
 * letters must be exactly the same.
 */
export function similarName(a, b) {
  const x = String(a || '').toLowerCase().replace(/[^a-z]/g, ''), y = String(b || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!x || !y) return false;
  if (x === y) return true;
  if (Math.abs(x.length - y.length) > 1 || Math.min(x.length, y.length) < 4) return false;
  let i = 0, j = 0, edits = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (x.length > y.length) i++; else if (y.length > x.length) j++; else { i++; j++; }
  }
  return edits + (x.length - i) + (y.length - j) <= 1;
}

const foldName = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’‘`]/g, '');
/** The letters of one word ("Ndlovu-Khumalo" -> "ndlovukhumalo"), and its parts (["ndlovu", "khumalo"]). */
const joinedName = (s) => foldName(s).replace(/[^a-z]/g, '');
const nameParts = (s) => foldName(s).split(/[^a-z]+/).filter(Boolean);
/** Small words that belong to the surname that follows them (van der Merwe, du Plessis, de Bruyn). */
const PARTICLES = new Set(['van', 'der', 'den', 'de', 'du', 'le', 'la', 'von', 'ten', 'ter', 'da', 'dos']);
const plainName = (s) => String(s || '').replace(/\s+/g, ' ').trim();
/** The certificate as { surname, names }: one typed line is split at its last word. */
function certParts(cert) {
  if (cert && typeof cert === 'object') return { surname: plainName(cert.surname), names: plainName(cert.names) };
  const words = plainName(cert).split(' ').filter(Boolean);
  return { surname: words.length > 1 ? words[words.length - 1] : '', names: words.slice(0, -1).join(' ') };
}
/** Two first names are the same: exactly, or with one typing slip when both have more than 3 letters ("Florence" is not "Florra"). */
const slipOk = (a, b) => a === b || (a.length > 3 && b.length > 3 && similarName(a, b));
/** A short form: one first name is the start of the other, at least 3 letters (Thandi, Thandiwe). */
const shortForm = (a, b) => a !== b && Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a));
/** The list's words up to `at` are first names, the rest the surname; initials (one letter) are not first names. */
const firstOf = (words, at) => [...new Set(nameParts(words.slice(0, at).join(' ')).filter((w) => w.length > 1))];

/**
 * The work of certNameCheck, with where the list's surname starts (at) and the words it compared, so nameWords can mark each word
 * with exactly the same rule.
 */
function compare(listName, cert) {
  const list = plainName(listName), c = certParts(cert);
  const words = list.split(' ').filter((w) => joinedName(w));
  const cs = joinedName(c.surname), cn = nameParts(c.names).filter((w) => w.length > 1);
  const out = { fits: false, result: 'mismatch', why: '', surname: false, first: 0, list, certSurname: c.surname, certNames: c.names };
  // Where the list's surname starts: as many words from the end as make up the certificate's surname exactly, else the last word
  // with the small words before it (van der Merwe).
  let at = -1;
  for (let k = 1; k < words.length && at < 0; k++) if (words.slice(-k).map(joinedName).join('') === cs) at = words.length - k;
  // "van der" before it on the list belongs to the surname: then the certificate has only part of it.
  out.surname = at > 0 && !PARTICLES.has(joinedName(words[at - 1]));
  if (!out.surname) { at = at > 0 ? at : words.length - 1; while (at > 1 && PARTICLES.has(joinedName(words[at - 1]))) at--; }
  const listFirst = firstOf(words, at);
  const parts = { words, at, listFirst, cn };
  const listSurname = nameParts(words.slice(at).join(' '));
  if (!listFirst.length || !listSurname.length) return { out: { ...out, result: 'incomplete', why: 'list' }, parts };
  if (!cs || !cn.length) return { out: { ...out, result: 'incomplete', why: 'certificate' }, parts };
  out.first = listFirst.filter((w) => cn.some((x) => slipOk(x, w))).length;
  const short = listFirst.some((w) => cn.some((x) => shortForm(x, w)));
  if (out.surname && out.first) return { out: { ...out, fits: true, result: 'match' }, parts };
  if (out.surname && short) return { out: { ...out, result: 'soft', why: 'a first name may be a short form of the other' }, parts };
  // One part of a double surname on one side only (Dlamini-Zulu and Zulu).
  const certSurnameParts = nameParts(c.surname);
  const shared = listSurname.filter((w) => certSurnameParts.includes(w)).length;
  if (shared && shared < Math.max(listSurname.length, certSurnameParts.length) && (out.first || short)) return { out: { ...out, result: 'soft', why: 'one part of a double surname is on one side only' }, parts };
  // The list in swapped order: its first word is the certificate's surname, and another word is one of its first names.
  if (joinedName(words[0]) === cs && words.slice(1).some((w) => cn.includes(joinedName(w)))) return { out: { ...out, result: 'soft', why: 'the names may be in a different order on the list' }, parts };
  return { out, parts };
}

/**
 * The name check on a death certificate (2.17.0, the owner's decision of 9 December 2026). The members agreed at the start to be
 * strict on names, because the name is the only thing the society can check (no date of birth).
 *   list: the name on the family list ("Thandi Grace Mokoena"). cert: { surname, names } as printed on the certificate, or one
 *   typed line ("Grace Nomsa Mokoena": the last word is the surname).
 * It matches when the certificate's surname is exactly the end of the list name (one word, or more: "Dlamini Zulu", "van der
 * Merwe"; spaces and hyphens are the same) AND at least one of the list's first names is among the certificate's first names. A
 * first name of more than 3 letters may have one typing slip (similarName); a surname may not. Case, accents and apostrophes
 * do not count; an initial is not a first name.
 * Some differences are close (result 'soft', never a reason to suggest a rejection), so the admins look at the certificate
 * carefully in case it was misread. They are held like any other: only the certificate counts, never what the family says on the
 * phone (2.17.1, the owner). Close means: the list in swapped order (its first word is the certificate's surname), one part of a
 * double surname on one side only, or a first name that is the start of the other (Thandi and Thandiwe).
 * Returns { fits, result: 'match' | 'soft' | 'mismatch' | 'incomplete', why, surname, first, list, certSurname, certNames }:
 * surname: the surname is exactly the same; first: how many of the list's first names match; why: the soft reason, or for
 * 'incomplete' which side is missing ('list': no first name and surname on the list; 'certificate').
 */
export function certNameCheck(listName, cert) { return compare(listName, cert).out; }

/**
 * Each word of the two names, marked by the same rule as certNameCheck (2.18.0), for the admins' "Names do not match" box and
 * "Phone the family": a word is green when it counts as the same, red when it does not.
 *   { list: [{ w, part, ok }], cert: [{ w, part, ok }] }
 * list: the words as written on the family list, in order. cert: the certificate's first names, then its surname, as printed or
 * read. part: 'first' or 'surname'. ok: true (the same), false (not the same), or null for an initial, which is never compared.
 * A first name is the same when it is a first name on the other side, exactly or with one typing slip (more than 3 letters). The
 * surname is the same only when the whole surname is exactly the same ("van der Merwe" is not "Merwe"), so each of its words is
 * marked alike. Nothing here changes what can be approved: the certificate decides, and two admins reject.
 */
export function nameWords(listName, cert) {
  const { out, parts } = compare(listName, cert);
  const c = certParts(cert);
  const firstOk = (w, others) => { const p = nameParts(w).filter((x) => x.length > 1); return p.length ? p.some((x) => others.some((o) => slipOk(o, x))) : null; };
  const list = parts.words.map((w, i) => (i < parts.at ? { w, part: 'first', ok: firstOk(w, parts.cn) } : { w, part: 'surname', ok: out.surname }));
  const certList = c.names.split(' ').filter((w) => joinedName(w)).map((w) => ({ w, part: 'first', ok: firstOk(w, parts.listFirst) }))
    .concat(c.surname.split(' ').filter((w) => joinedName(w)).map((w) => ({ w, part: 'surname', ok: out.surname })));
  return { list, cert: certList };
}

/**
 * The name on the family list as { first, surname }, split where the name check splits it when it has no certificate to go by:
 * the last word is the surname, with "van", "der", "du" and the like before it ("Pieter van der Merwe" -> "Pieter", "van der
 * Merwe"). The member's "Check the certificate before you upload" shows the surname in capitals (2.18.0).
 */
export function listNameParts(listName) {
  const words = plainName(listName).split(' ').filter((w) => joinedName(w));
  if (words.length < 2) return { first: '', surname: words.join(' ') };
  let at = words.length - 1;
  while (at > 1 && PARTICLES.has(joinedName(words[at - 1]))) at--;
  return { first: words.slice(0, at).join(' '), surname: words.slice(at).join(' ') };
}

/**
 * One person on a family list (2.19.0): the words of a name and surname without capital letters, accents, apostrophes or
 * hyphens, one-letter initials left out, in any order. "Thandi Mokoena", "MOKOENA Thandi" and "Thandi-Mokoena" give the same key.
 * '' when fewer than two words are left: a name and a surname are needed to compare. Used to refuse a person already on the same
 * list (or waiting for approval), to find the next of kin listed again as a dependant, and by checks.js for the same name on
 * another member's list.
 */
export function personKey(name) {
  const w = nameParts(name).filter((x) => x.length > 1);
  return w.length < 2 ? '' : w.sort().join(' ');
}

/** Small words shown without a capital after the first word of a name: the surname's van, der, du (above), and ka ("child of"). */
const SMALL = new Set([...PARTICLES, 'ka']);
/** Separators inside one word, kept as typed: hyphen, apostrophes and the dot of an initial. */
const SEPS = /([-'’‘`.])/;
/** One part of a word with its first letter big and the rest small ("SIPHO" -> "Sipho"). */
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
/** Initials typed together, like "SM" or "tg": 2 or 3 letters and no vowel. No name looks like that, so they stay big. */
const isInitials = (w) => /^[^\s\-'’‘`.aeiouy]{2,3}$/i.test(w) && /^\p{L}+$/u.test(w);
/** One word of a name, cased (see nameCase). i: its place in the name, last: the place of the last word. */
function caseWord(w, i, last) {
  const low = w.toLowerCase();
  if (i > 0 && i < last && SMALL.has(low)) return low; // Pieter van der Merwe, Mantombi ka Dinuzulu
  if (isInitials(w) && !TITLES.has(low)) return w.toUpperCase();
  // "kaZodwa" and "ka-Zodwa" (child of Zodwa) keep "ka" small when it was typed that way; all capitals cannot tell.
  const ka = /^ka(?=\p{Lu})/u.test(w) ? 'ka' : /^ka-./i.test(w) ? 'ka-' : '';
  const parts = w.slice(ka.length).split(SEPS);
  return ka + parts.map((p, k) => {
    if (!p || SEPS.test(p)) return p;
    // After an apostrophe, a capital only after O' or D' (O'Neil, D'Arcy); "N'wamitwa" keeps its small letter.
    if (k > 1 && /^['’‘`]$/.test(parts[k - 1]) && !/^[od]$/i.test(parts[k - 2])) return p.toLowerCase();
    // "McDonald" and "MacGregor" keep the capital inside when it was typed that way; never guessed (Mcebisi is one name).
    const mc = /^(Mc|Mac)(?=\p{Lu}\p{Ll})/u.exec(p);
    return mc ? mc[1] + cap(p.slice(mc[1].length)) : cap(p);
  }).join('');
}
/**
 * A person's name as it is shown (2.20.2, the owner: "capitals per word for all names"). "SIPHO DAVID MFEKAYI" and "sipho david
 * mfekayi" both show "Sipho David Mfekayi". Display only: what is stored never changes, and the name check above ignores
 * capitals anyway (a test keeps its results the same). Each part after a hyphen gets a capital (Mary-Jane, Dlamini-Zulu), so does
 * the letter after O' or D' (O'Neil); van, der, du, le and ka stay small after the first word (Pieter van der Merwe, but "Van der
 * Merwe" alone); "kaZodwa", "ka-Zodwa", "McDonald" and "MacGregor" stay as typed; initials stay big ("S Mtshazo", "S.M.
 * Mtshazo", "TG Mokoena"). Extra spaces go. Used for the deceased, the member, the claimant and family-list names on claim
 * headings, support cards, Money, posts and pictures, never for a certificate's names as read (those are shown as printed).
 */
export function nameCase(name) {
  const words = plainName(name).split(' ').filter(Boolean);
  return words.map((w, i) => caseWord(w, i, words.length - 1)).join(' ');
}

/** Words on a bank letter that are not part of a name. */
const TITLES = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'mnr', 'me', 'mev', 'prof', 'rev', 'adv']);
/**
 * The account holder on a family's bank confirmation letter (2.20.0) is one of these people (the person who reported the death,
 * the member): by the name check's own rule (the whole surname exactly, and one first name the same, one typing slip allowed in a
 * first name of more than 3 letters), or, as banks often print it, the surname and an initial that is the first letter of one of
 * the person's first names ("T G MOKOENA" for Thandi Grace Mokoena). Titles (Mr, Mrs, Ms, Dr …) are left out, and the surname may
 * come first ("MOKOENA THANDI"). Only a warning for the admins when it does not fit: they look at the letter and decide.
 */
export function holderFits(holder, people) {
  const ws = plainName(holder).split(' ').filter((w) => joinedName(w) && !TITLES.has(joinedName(w)));
  if (ws.length < 2) return false;
  const orders = [ws, [...ws.slice(1), ws[0]]];
  return (people || []).filter(Boolean).some((p) => orders.some((o) => {
    const h = listNameParts(o.join(' '));
    const c = certNameCheck(p, { surname: h.surname, names: h.first });
    if (c.fits) return true;
    if (!c.surname) return false;
    const initials = nameParts(h.first).filter((w) => w.length === 1);
    const firsts = nameParts(listNameParts(p).first).filter((w) => w.length > 1);
    return initials.some((i) => firsts.some((f) => f[0] === i));
  }));
}

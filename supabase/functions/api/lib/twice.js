// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// One person, one entry on a family list (2.19.0). The owner's decision of 10 December 2026: a next of kin is supported the same
// as a dependant, so a person who is the next of kin is not listed again as a dependant. New people with the same name and
// surname as someone already on the list (or waiting for approval) are refused; a person already listed twice is merged by two
// full admins (adminfamily.js), keeping the next of kin entry. Plain functions only: no database.
// The member sentences here are translated in web/member/lang (tests/unit/i18n.test.mjs reads this file).
import { personKey } from './names.js';
import { toMs } from './rules.js';
import { fail } from './core.js';

const ms = (v) => (typeof v === 'number' ? v : toMs(v));

/**
 * Someone with the same name and surname (names.js personKey) as `name`: a living person on the family list, else a person waiting
 * for approval to be added. exceptId: a person on the list not to compare with (the one whose name is being fixed).
 * Returns { where: 'list' | 'waiting', name, role, id } or null.
 */
export function sameOnList(name, family, waiting = [], exceptId = '') {
  const k = personKey(name);
  if (!k) return null;
  const p = (family || []).find((x) => x && !x.deceasedAt && x.id !== exceptId && personKey(x.name) === k);
  if (p) return { where: 'list', name: p.name, role: p.role, id: p.id };
  // 2.21.0: a person waiting to replace someone (a name change that is not a spelling fix) is waiting to be added too.
  const a = (waiting || []).find((x) => x && ['add', 'replace'].includes(x.kind) && x.person && personKey(x.person.name) === k);
  if (a) return { where: 'waiting', name: a.person.name, role: a.person.role, id: a.id };
  return null;
}

/**
 * The first of `people` (full names) that is already on the list, waiting for approval, or twice among `people` themselves.
 * Returns { name, found: { where: 'list' | 'waiting' | 'form', ... } } or null.
 */
export function firstTwice(people, family, waiting = []) {
  const seen = new Set();
  for (const name of people || []) {
    const found = sameOnList(name, family, waiting);
    if (found) return { name, found };
    const k = personKey(name);
    if (k && seen.has(k)) return { name, found: { where: 'form' } };
    if (k) seen.add(k);
  }
  return null;
}

/** Refuse a person a member tried to add, kindly and in words they read in their own language. */
export function refuseMember(name, found) {
  if (found.where === 'form') fail(`${name} is on this form twice. Please add each person once.`);
  if (found.where === 'waiting') fail(`${name} is already waiting for approval, so there is no need to add them again.`);
  if (found.role === 'next-of-kin') fail(`${name} is already on your family list. Your next of kin is supported too, so there is no need to add them again.`);
  fail(`${name} is already on your family list, so there is no need to add them again.`);
}

/**
 * 2.21.0: a member may add at most 2 new people in 12 months (waiting.js MAX_NEW) without two full admins and a written reason,
 * which only admins can give. Members are told kindly to speak to an admin.
 */
export function refuseMemberLimit() {
  fail('You have already added 2 new people in the last 12 months. To add more, please speak to an admin.');
}

/** The same, for an admin (English only). bp: the member. */
export function adminTwiceText(name, bp, found) {
  if (found.where === 'form') return `${name} is in this list twice. Add each person once.`;
  if (found.where === 'waiting') return `${name} is already waiting for approval for ${bp}.`;
  if (found.role === 'next-of-kin') return `${found.name} is already on ${bp}'s family list as the next of kin. The next of kin is covered too, so they are not added again as a dependant.`;
  return `${found.name} is already on ${bp}'s family list. One entry per person.`;
}

/** A family-list entry as the admins' "Listed twice on one family list" shows it. */
const entry = (p) => ({ id: p.id, name: p.name, role: p.role, relationship: p.relationship || '', addedAt: ms(p.addedAt) || 0, requestNo: p.requestNo || '', deceased: !!p.deceasedAt });

/**
 * The next of kin listed again as a dependant on the same family list: [{ key, nok, dep, sameRel }], one for each dependant entry
 * with the next of kin's name and surname. key: the pair as "Not the same person" saves it (messages.js adminNotDuplicate).
 * Entries of people who passed away are left out here as elsewhere; mergeBlock says why a pair cannot be merged.
 */
export function listedTwice(member) {
  const fam = ((member && member.family) || []).filter((p) => p && p.id);
  const out = [];
  for (const nok of fam.filter((p) => p.role === 'next-of-kin' && !p.deceasedAt)) {
    const k = personKey(nok.name);
    if (!k) continue;
    for (const dep of fam.filter((p) => p.role !== 'next-of-kin' && !p.deceasedAt && personKey(p.name) === k)) {
      out.push({ key: [`${member.bp}:${nok.id}`, `${member.bp}:${dep.id}`].sort().join('~'), nok: entry(nok), dep: entry(dep),
        sameRel: String(nok.relationship || '').trim().toLowerCase() === String(dep.relationship || '').trim().toLowerCase() });
    }
  }
  return out;
}

/**
 * Why the dependant entry depId cannot be merged into the next of kin entry nokId now, or ''. Asked when a full admin asks to
 * merge and again when a different full admin approves (the list may have changed in between). Never merged: an entry with a
 * support request, of a person who passed away, or whose request was not accepted because the names did not match (the name on
 * those is what a certificate is checked against); two names that no longer match; or a date added on only one of the two
 * entries (keeping one date could then make support start later, or a check go away: the owner decides).
 */
export function mergeBlock(member, nokId, depId) {
  const fam = (member && member.family) || [];
  const nok = fam.find((p) => p && p.id === nokId), dep = fam.find((p) => p && p.id === depId);
  if (!nok || !dep || nokId === depId) return 'One of the two entries is no longer on the family list. Nothing was merged.';
  if (nok.role !== 'next-of-kin') return `${nok.name} is no longer the next of kin. Nothing was merged.`;
  if (dep.role === 'next-of-kin') return `${dep.name} is the next of kin. Nothing was merged.`;
  for (const [p, as] of [[nok, 'next of kin'], [dep, 'dependant']]) {
    if (p.deceasedAt) return `${p.name} (${as}) has passed away, so the two entries are not merged.`;
    if (p.requestNo) return `${p.name} (${as}) has a support request (${p.requestNo}), so the two entries are not merged.`;
    if (p.nameRejectedNo) return `${p.name} (${as}) had a support request not accepted because the names did not match (${p.nameRejectedNo}), so the two entries are not merged.`;
  }
  if (!personKey(nok.name) || personKey(nok.name) !== personKey(dep.name)) return `The two names no longer match (${nok.name} and ${dep.name}). Nothing was merged.`;
  if (!ms(nok.addedAt) !== !ms(dep.addedAt)) return 'Only one of the two entries has the date it was added, so merging could change when support starts. Nothing was merged: ask the owner.';
  return '';
}

/**
 * Merge (the second full admin's yes): the next of kin entry stays, with its id, cellphone and name; the dependant entry leaves the
 * list and is kept under "Removed from the list" with the reason. Check mergeBlock first.
 *   Date added: the earlier of the two is kept. Support for a person starts from the day they were first on the list
 *   (rules.requestReview: a death before that day can never be approved; a death less than 90 days after it gets a ✗,
 *   checks.addedShortlyBefore), so a merge never makes it later. The next of kin's own date is kept as addedAtWas.
 *   A name change: the latest one of either entry is kept (checks.renamedShortlyBefore shows a name changed shortly before a
 *   death), so no ✗ is lost.
 *   relationship: the one the admins chose (the next of kin's when both are the same).
 * Changes member in place. Returns { kept, removed, earlier } (earlier: the dependant's date was kept).
 */
export function applyMerge(member, nokId, depId, { by, at = new Date(), relationship } = {}) {
  const nok = member.family.find((p) => p.id === nokId), dep = member.family.find((p) => p.id === depId);
  const earlier = !!ms(dep.addedAt) && ms(dep.addedAt) < ms(nok.addedAt);
  if (earlier) Object.assign(nok, { addedAtWas: nok.addedAt, addedAt: dep.addedAt });
  // The 30 days after the member came back (waiting.js) go with the earlier date.
  if (earlier && dep.backAt && !nok.backAt) Object.assign(nok, { backAt: dep.backAt, ...(dep.backWas ? { backWas: dep.backWas } : {}) });
  if (ms(dep.fixedAt) > ms(nok.fixedAt)) {
    nok.fixedAt = dep.fixedAt;
    for (const f of ['previousName', 'fixedBy']) if (dep[f] != null) nok[f] = dep[f];
  }
  if (dep.originalName && !nok.originalName) nok.originalName = dep.originalName;
  const relWas = nok.relationship || '';
  if (relationship && relationship !== relWas) nok.relationship = relationship;
  nok.merged = (nok.merged || []).concat([{ id: dep.id, relationship: dep.relationship || '', addedAt: dep.addedAt || null, ...(relationship && relationship !== relWas ? { relationshipWas: relWas } : {}), at, by }]);
  member.family = member.family.filter((p) => p.id !== depId);
  member.removed = (member.removed || []).concat([{ ...dep, removedAt: at, removedBy: by, reason: `Merged a person listed twice: kept as the next of kin (${nok.id})` }]).slice(-50);
  return { kept: nok, removed: dep, earlier };
}

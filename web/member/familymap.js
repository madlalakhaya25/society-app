// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.125.0, My Family as beaded circles (the owner's choice from drawings, 31 December 2026): which group a person stands in, the name under
// the circle and what the circle may say. Pure rules, so the unit tests can check them (tests/unit/familymap.test.mjs). Nobody ever drops off
// the page: a word this file does not know, or no word at all, is in the last group. Nothing is guessed: the group comes only from the
// relation as it is written on the list. The dates come from waiting.js, the hold from wayback.js; app.js puts the words in.
import { nameCase } from './names.js';

/** The groups in the order they are shown. 'you': the main member with their husband or wife. */
export const GROUPS = ['you', 'children', 'parents', 'siblings', 'grandchildren', 'grandparents', 'other'];

// The words of the form (app.js RELS) and older ones on real lists. Compared in small letters, without spaces, dots or dashes.
const WORDS = {
  you: ['spouse', 'husband', 'wife', 'partner', 'lifepartner'],
  children: ['child', 'son', 'daughter', 'stepchild', 'stepson', 'stepdaughter', 'adoptedchild', 'adoptedson', 'adopteddaughter', 'fosterchild', 'fosterson', 'fosterdaughter'],
  parents: ['parent', 'mother', 'father', 'stepparent', 'stepmother', 'stepfather', 'parentinlaw', 'motherinlaw', 'fatherinlaw'],
  siblings: ['sibling', 'brother', 'sister', 'halfbrother', 'halfsister', 'stepbrother', 'stepsister'],
  grandchildren: ['grandchild', 'grandson', 'granddaughter', 'greatgrandchild', 'greatgrandson', 'greatgranddaughter'],
  grandparents: ['grandparent', 'grandmother', 'grandfather', 'greatgrandparent', 'greatgrandmother', 'greatgrandfather'],
};
const plain = (word) => String(word ?? '').toLowerCase().replace(/[^a-z]/g, '');
/** The group of a relation as it is written on the list; 'other' for every word not known here (an aunt, a cousin, a blank). */
export function groupOf(relationship) {
  const w = plain(relationship);
  return GROUPS.find((g) => (WORDS[g] || []).includes(w)) || 'other';
}
/**
 * Everybody on the page, in groups: [{ group, people }], only groups with somebody in them. people: the main member first ({ id: 'main' }), then
 * the list as it is stored. In a group: the main member, then those still living, then those who passed away, each in the list's own order.
 * one: everybody in one group, 'all'. After the next of kin took over, the list still says how people are related to the member who died.
 */
export function familyGroups(people, one = false) {
  const by = new Map(GROUPS.map((g) => [g, []]));
  if (one) by.set('all', []);
  for (const p of people) by.get(one ? 'all' : p.id === 'main' ? 'you' : groupOf(p.relationship)).push(p);
  const place = (p) => (p.id === 'main' ? 0 : p.deceasedAt ? 2 : 1);
  return [...by.keys()].map((group) => ({ group, people: by.get(group).map((p, i) => [p, i]).sort((a, b) => place(a[0]) - place(b[0]) || a[1] - b[1]).map(([p]) => p) })).filter((g) => g.people.length);
}
/** Is there a husband or wife in the first group, beside the main member? (The heading says it only then.) */
export const withSpouse = (people) => people.some((p) => p.id !== 'main');

const words = (name) => nameCase(name).split(' ').filter(Boolean), first = (w) => [...w][0] || '';
/** "SD" for Sipho Dlamini, "N" for one name only. */
export function initials(name) { const w = words(name); return (first(w[0] || '') + (w.length > 1 ? first(w[w.length - 1]) : '')).toUpperCase(); }
/**
 * The name under each circle: the first name; with the surname's first letter when two people on the page share it ("Nomsa S."), and with the
 * second name too when that is still the same ("Nomsa Grace S."). As short as the list showed before, never more of a surname (a glance over the
 * shoulder). Returns one name for each person, in the same order.
 */
export function shortNames(people) {
  const all = people.map((p) => words(p.name)), one = (w) => w[0] || '';
  const two = (w) => (w.length > 1 ? `${w[0]} ${first(w[w.length - 1])}.` : one(w));
  const three = (w) => (w.length > 2 ? `${w[0]} ${w[1]} ${first(w[w.length - 1])}.` : two(w));
  const shared = (f, w) => all.filter((x) => f(x).toLowerCase() === f(w).toLowerCase()).length > 1;
  return all.map((w) => (!shared(one, w) ? one(w) : !shared(two, w) ? two(w) : three(w)));
}
/** The number of the last death request for this person that was not approved ('' when there is none): the server keeps it when it clears requestNo. */
export const toldNo = (p) => [p.rejectedNo, p.nameRejectedNo].filter(Boolean).map(String).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop() || '';
/**
 * What one circle says, never "supported" for somebody who is not supported today: 'died'; 'asked' (a death request was made for them);
 * 'told' (a death was reported for them and the request was not approved: neither supported nor passed away is said, because the page cannot
 * know which is true); 'load' (house.known false: the account is not here yet, so only their own wait is known);
 * 'off' (nobody on this membership is supported today: a hold, a pause, the joining fee, something late); 'wait' (their own wait, or the 72 hours after a hold, is not over)
 * or 'on'. house: { off: that, from: the day support is back after a hold or '' }; from: the day this person's own wait ends, or ''.
 * Returns { say, from }: with 'wait', the day they are supported from: the later of the two.
 */
export function personSays(p, house, from) {
  if (p.deceasedAt) return { say: 'died', from: '' };
  if (p.requestNo) return { say: 'asked', from: '' };
  if (toldNo(p)) return { say: 'told', from: '' };
  if (house.known === false) return { say: 'load', from: from || '' };
  if (house.off) return { say: 'off', from: from || '' };
  const day = [from, house.from].filter(Boolean).sort().pop() || '';
  return day ? { say: 'wait', from: day } : { say: 'on', from: '' };
}

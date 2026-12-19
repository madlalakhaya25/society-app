// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Fraud flags (2.26.0, the owner's list of 19 Dec 2026). Pure functions only: the robot works them out from the records, and an admin
// looks at each one ("Looked at: fine" with a short note, or keep it). A flag never stops, changes or decides anything, and members
// never see flags (admins only, adminflags.js). Three kinds:
//   linked  two members linked by a payer they share (the payer register), the same slip file, the same cellphone (the member's or
//           a family member's), the same ID number or the same exact name on their family lists, or joining within 30 minutes
//   late    on hold 2 times or more in the last 60 days (member.holds and the current hold, not counting void holds): "Watch"
//   soon    a death reported within 14 days after the member's last hold ended, past the 72-hour stop (rules.deathSoonAfterHold;
//           also a warning in the request's review, so two full admins approve it)
import * as rules from './rules.js';

const DAY = 864e5;
/** Joining within this many minutes of each other links two members. */
export const JOIN_MINUTES = 30;
/** A group of more members than this joining within 30 minutes is an import or a joining day, not two people working together. */
export const JOIN_GROUP_MAX = 4;
/** On hold this many times or more ... */
export const LATE_HOLDS = 2;
/** ... in this many days: "Watch". */
export const LATE_DAYS = 60;

const ms = (v) => rules.whenMs(v) || 0;
const cell = (c) => { const d = String(c || '').replace(/\D/g, '').replace(/^27/, '0'); return /^0\d{9}$/.test(d) ? d : ''; };
const nameKey = (p) => `${String((p && p.name) || '').trim().toLowerCase().replace(/\s+/g, ' ')}|${String((p && p.surname) || '').trim().toLowerCase().replace(/\s+/g, ' ')}`;
const pair = (a, b) => (a < b ? [a, b] : [b, a]);

/**
 * Linked members: [{ key: 'linked:BP-a+BP-b', kind: 'linked', bps: [a, b], why: ['same payer PY-0001 (ABSA N PRETEND)', …] }].
 * Members who left are left out. Each reason once per pair, the reasons in a fixed order.
 *   members: member records   payers: the register (payers.js)   payments: payments (any status, for the slip file hash)
 */
export function linkedPairs({ members = [], payers = [], payments = [] } = {}) {
  const live = members.filter((m) => m && m.bp && m.status !== 'left');
  const liveBp = new Set(live.map((m) => m.bp));
  const out = new Map();
  const add = (a, b, why) => {
    if (!a || !b || a === b || !liveBp.has(a) || !liveBp.has(b)) return;
    const [x, y] = pair(a, b), k = `linked:${x}+${y}`;
    const f = out.get(k) || out.set(k, { key: k, kind: 'linked', bps: [x, y], why: [] }).get(k);
    if (!f.why.includes(why)) f.why.push(why);
  };
  const groups = (map, why) => { for (const [k, set] of map) { const list = [...set].sort(); for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) add(list[i], list[j], why(k, list)); } };
  // A payer in the register that pays for more than one member.
  for (const p of payers) if (p && !p.removed && (p.pays || []).length > 1) groups(new Map([[p.id, new Set(p.pays)]]), () => `same payer ${p.id}`);
  // The same slip file (the hash of the file) on payments for different members.
  const files = new Map();
  for (const p of payments) if (p && p.fileHash && p.bp) (files.get(p.fileHash) || files.set(p.fileHash, new Set()).get(p.fileHash)).add(p.bp);
  groups(new Map([...files].filter(([, s]) => s.size > 1)), () => 'same slip file');
  // The same cellphone: the member's own, or one on a family list.
  const cells = new Map(), ids = new Map(), names = new Map();
  const put = (map, k, bp) => { if (k) (map.get(k) || map.set(k, new Set()).get(k)).add(bp); };
  for (const m of live) {
    put(cells, cell(m.cell), m.bp);
    put(ids, m.idHash || '', m.bp);
    for (const p of m.family || []) {
      if (!p || p.deceasedAt) continue;
      put(cells, cell(p.cell), m.bp);
      put(ids, p.idHash || '', m.bp);
      if (String(p.name || '').trim() && String(p.surname || '').trim()) put(names, nameKey(p), m.bp);
    }
  }
  groups(new Map([...cells].filter(([, s]) => s.size > 1)), (k) => `same cellphone (ending ${k.slice(-4)})`);
  groups(new Map([...ids].filter(([, s]) => s.size > 1)), () => 'same ID number');
  groups(new Map([...names].filter(([, s]) => s.size > 1)), (k) => `same name on both family lists (${k.split('|').map((w) => w.replace(/\b\w/g, (c) => c.toUpperCase())).join(' ')})`);
  // Joined within 30 minutes of each other. Imported members (a date with no time) and big groups are left out.
  const joins = live.map((m) => ({ bp: m.bp, at: ms(m.rejoinedAt) || ms(m.joinedAt) })).filter((x) => x.at && x.at % DAY !== 0).sort((a, b) => a.at - b.at);
  for (let i = 0; i < joins.length; i++) {
    const near = joins.filter((y) => Math.abs(y.at - joins[i].at) <= JOIN_MINUTES * 60e3);
    if (near.length > JOIN_GROUP_MAX) continue; // near holds this member too
    for (const y of near) if (y.bp !== joins[i].bp) add(joins[i].bp, y.bp, `joined within ${JOIN_MINUTES} minutes of each other`);
  }
  return [...out.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** The holds that count for "Watch": real holds (not void) that began in the last LATE_DAYS days, and the current hold. */
export function lateHolds(member, now = Date.now()) {
  const from = now - LATE_DAYS * DAY;
  const past = (Array.isArray(member && member.holds) ? member.holds : []).filter((h) => h && !h.void && ms(h.since) >= from);
  const cur = member && member.onHold && ms(member.onHold.since) >= from ? [member.onHold] : [];
  return past.concat(cur);
}

/** "Watch": on hold LATE_HOLDS times or more in the last LATE_DAYS days. [{ key: 'late:BP-…', kind: 'late', bps, why }] */
export function latePayers(members = [], now = Date.now()) {
  return members.filter((m) => m && m.bp && m.status === 'active').map((m) => ({ m, n: lateHolds(m, now).length })).filter((x) => x.n >= LATE_HOLDS)
    .map(({ m, n }) => ({ key: `late:${m.bp}`, kind: 'late', bps: [m.bp], why: [`on hold ${n} times in the last ${LATE_DAYS} days`] }))
    .sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** Open support requests whose death came soon after a hold ended (rules.deathSoonAfterHold). [{ key: 'soon:C-…', kind, bps, no, why }] */
export function deathsSoon(requests = [], membersByBp = {}) {
  return requests.filter((r) => r && r.no && ['pending', 'disputed'].includes(r.status)).map((r) => {
    const w = rules.deathSoonAfterHold(membersByBp[r.bp], r.dateOfDeath);
    return w ? { key: `soon:${r.no}`, kind: 'soon', bps: [r.bp], no: r.no, why: [`${r.no}: ${w}`] } : null;
  }).filter(Boolean).sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** Every flag now: linked, then late, then soon. */
export function allFlags({ members = [], payers = [], payments = [], requests = [], now = Date.now() } = {}) {
  const byBp = Object.fromEntries(members.filter((m) => m && m.bp).map((m) => [m.bp, m]));
  return [...linkedPairs({ members, payers, payments }), ...latePayers(members, now), ...deathsSoon(requests, byBp)];
}

/**
 * The reasons as one text, for knowing whether a flag an admin looked at has new reasons since. 2.27.2: without the count of holds
 * ("on hold 3 times" and "on hold 2 times" are the same reason), so a "Watch" flag an admin said is fine does not come back when an
 * old hold drops out of the 60 days. Stored keys from 2.26.0 (with the count) compare the same way (keyNoCount).
 */
const keyNoCount = (s) => String(s || '').replace(/\bon hold \d+ times\b/g, 'on hold more than once');
export const whyKey = (why) => keyNoCount((why || []).slice().sort().join(' · '));

/**
 * A flag with what admins said about it (flags/{key}): status 'open' (not looked at yet, or new reasons since an admin said fine),
 * 'kept' (looked at, kept to watch) or 'fine' (looked at: fine). review: the stored record, or none.
 */
export function withReview(f, review) {
  const r = review || {};
  const same = r.whySeen && keyNoCount(r.whySeen) === whyKey(f.why);
  const status = r.status === 'fine' && same ? 'fine' : r.status === 'kept' ? 'kept' : 'open';
  return { ...f, status, note: status === 'open' ? '' : r.note || '', by: status === 'open' ? '' : r.by || '', at: status === 'open' ? null : ms(r.at) || null, firstSeen: ms(r.firstSeen) || null, again: r.status === 'fine' && !same };
}

/** How a flag reads on the member page: "linked to BP-0002, because same cellphone (ending 1234)", "Watch: on hold 2 times …". */
export function flagText(f, bp) {
  if (f.kind === 'linked') return `linked to ${f.bps.find((b) => b !== bp) || f.bps[1]}, because ${f.why.join('; ')}`;
  if (f.kind === 'late') return `Watch: ${f.why.join('; ')}`;
  return f.why.join('; ');
}

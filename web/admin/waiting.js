// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The waiting period for people added to family lists (2.21.0, the owner's decisions of 12 December 2026), in one file kept the
// same in three places: the server (supabase/functions/api/lib/waiting.js), the admin site and the member site
// (web/admin/waiting.js, web/member/waiting.js). tests/unit/copies.test.mjs keeps the three copies the same, so the "Supported
// from" date a phone shows is the date the server checks. Plain functions only: no database, no page.
//   - The start date (society.waitFrom, yyyy-mm-dd) is set by a super admin (the owner's date is 30 November 2026, when the rule
//     was agreed; it may be in the past). While it is not set, nothing waits and nothing is counted: the app works as before.
//   - A person added on or after the start date is supported 30 days after the South African day they were added, whatever
//     the cause of death (no exemptions). A death before that day is a stop: it cannot be sent or approved.
//   - People added before the start date are supported from the day they were added, as before (2.20.3).
//   - A parent or step-parent (the member) who adds their own baby within 60 days of birth, with the birth certificate seen:
//     no wait. Anyone else adding a baby (a grandparent, an aunt) waits like everyone.
//   - A baby moved from another list (a grandparent's) to a parent's list keeps the earlier of the two dates: a move never
//     makes support start later.
//   - At most 2 new people per member in any 12 months, counted only from the start date. Not counted: a member's first family
//     list (people added in the first 7 days anybody was on it; it still waits), a baby with no wait, a person moved from another list, spelling fixes and merges. More needs two full admins and a
//     written reason.
//   - A name change that keeps none of the first names is a different person, not a spelling fix: a new person with a new date.
//   - The same person on a second member's list (the owner, 13 December 2026): allowed, but that listing waits 30 days from its own
//     date like any new person, even when the other listing is from before the start date, and a baby listed there gets no newborn
//     exemption (the move is the way to a parent's list). Support through the earlier listing does not change. Marked on the
//     entry as alsoOn: { since } (the day of the earlier listing; never which member, so members never see it).
//   - A baby moved to a parent's list gives the first member's place back: the moved entry is not counted in their limit.
//   - 2.21.1: the wait counts from when the member asked (askedOn), when that is earlier than the day the person was added and a
//     super admin verified it (askedVerified, with the proof). Until then it is recorded and shown, and the wait counts from the day
//     added. When that day is before the start date, there is no wait. The limit of 2 still counts the day added.
//   - A new main member waits too (the owner, 13 December 2026): their own death is supported 30 days after they joined (joinedAt),
//     or after they came back (rejoinedAt), when that is on or after the start date. Members who joined before it are not touched.
//   - Coming back after leaving (the owner, 23 December 2026): the whole family waits 30 days again, from the day the member came
//     back (backAt on each person, set by "Bring back"; members who came back before that have none and keep their dates). The day
//     added does not change, so the limit of 2 and a first list count as before. A death while the member had left is never
//     supported, also after they came back (awayOn).
//   - 2.115.0 (the owner, 28 December 2026): THREE CALENDAR MONTHS instead of 30 days, for everyone above who waits, from a second
//     start date (society.wait3From, set by a super admin; not set: nothing changes). Which rule a person has is decided by the day
//     their wait counts from (the day added, or asked and verified; joined; came back): before that date 30 days, on or after it
//     three months. Added 5 January: supported from 5 April; when the month has no such day, its last day. waitEnd is the one place
//     that works it out, so pass the society itself to supportedFrom, waitFor and waitStop, never waitOn(society) (a test checks).
import { personKey, listNameParts, similarName } from './names.js';

/** Days a new person waits before they are supported, when their wait counts from a day before the three months started. */
export const WAIT_DAYS = 30;
/** Calendar months they wait when it counts from that day or later (2.115.0). */
export const WAIT_MONTHS = 3;
/** A baby added by a parent this many days after birth, or fewer, does not wait. */
export const NEWBORN_DAYS = 60;
/** New people a member may add in any 12 months without two full admins and a reason. */
export const MAX_NEW = 2;
/** The 12 months of the limit, rolling: the days before today that count. */
export const YEAR_DAYS = 365;

const DAY = 864e5;
/** A real yyyy-mm-dd date. */
export const isDay = (s) => /^\d{4}-\d\d-\d\d$/.test(String(s || '')) && new Date(String(s) + 'T00:00:00Z').toISOString().slice(0, 10) === String(s);
/** Milliseconds from any stored form of a time ({ $date }, a Timestamp, a Date, an ISO text or a number); 0 when none. */
function msOf(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'object' && v.$date) return msOf(v.$date);
  const t = Date.parse(v);
  return isNaN(t) ? 0 : t;
}
/** A time as its South African date (UTC+2 all year), yyyy-mm-dd. */
export const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10);
/** The South African day a person was added (the same as rules.listedOn), or ''. */
export const dayOf = (v) => { const t = msOf(v); return t ? saDay(t) : ''; };
/** A yyyy-mm-dd date n days later (or earlier, for a negative n). */
export const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
/** The same day n calendar months later, or the last day of that month when it has no such day (30 November: 28 or 29 February). */
export function addMonths(day, n) {
  const [y, m, d] = day.split('-').map(Number), last = new Date(Date.UTC(y, m - 1 + n + 1, 0));
  last.setUTCDate(Math.min(d, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}
/** Whole days from one yyyy-mm-dd date to another. */
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
/** Today in South Africa. */
export const today = (now = Date.now()) => saDay(now);
/** The society's start date, or '' while it is not set (then nothing waits). */
export const waitOn = (society) => (society && isDay(society.waitFrom) ? society.waitFrom : '');
/** The day the three months start (2.115.0), or '' while it is not set or nobody waits. Never before the waiting period itself. */
export function threeOn(society) {
  const on = waitOn(society);
  if (!on || !isDay(society.wait3From)) return '';
  return society.wait3From > on ? society.wait3From : on;
}
/** Does a wait that counts from this day last three months (true) or 30 days (false)? */
export const isThree = (day, society) => { const three = threeOn(society); return !!three && isDay(day) && day >= three; };
/**
 * The first day of support for a wait that counts from this day (yyyy-mm-dd), or '' when it is before the waiting period started (or
 * that is not set). The only place the length of the wait is worked out. society: the society, or only its start date as text (then
 * always 30 days, as before 2.115.0).
 */
export function waitEnd(day, society) {
  const on = typeof society === 'string' ? (isDay(society) ? society : '') : waitOn(society);
  if (!on || !isDay(day) || day < on) return '';
  return isThree(day, society) ? addMonths(day, WAIT_MONTHS) : addDays(day, WAIT_DAYS);
}
/** How long a wait is, in the admins' words. */
export const waitLong = (three) => (three ? 'three months' : `${WAIT_DAYS} days`);
/** The rule for someone added today, in the admins' words: "30 days", "30 days (three months from …)" once the date is set, "three months" from it. */
export function waitSay(society, now = Date.now(), fmt = (d) => d) {
  const three = threeOn(society);
  return !three ? waitLong(false) : isThree(today(now), society) ? waitLong(true) : `${waitLong(false)} (three months from ${fmt(three)})`;
}

/* 2.115.0: the member page's rules box says both waits once the three months have a date: that text is the rules of this version. */
export const RULES_THREE = '2026-12-28';
/** The rules box without it (rules.RULES_VERSION). */
export const RULES_BEFORE_THREE = '2026-12-19';
/**
 * The version of the rules the society asks members to accept (society.rulesVersion), or null. When the date was taken back after
 * members were asked, the page shows the older rules again, so those are the ones asked for (nobody is locked out).
 */
export const rulesWant = (society) => { const v = (society && society.rulesVersion) || null; return v === RULES_THREE && !threeOn(society) ? RULES_BEFORE_THREE : v; };

/** How a member asked for a person to be added (2.21.1). */
export const ASKED_HOW = ['WhatsApp', 'phone call', 'in person', 'other'];
/**
 * The day the wait counts from (2.21.1): the day the member asked for the person (askedOn) when a super admin verified it and it is
 * earlier than the day the person was added; otherwise the day added. Never later than the day added. '' when there is no date.
 */
export function countedDay(p) {
  const listed = dayOf(p && p.addedAt);
  if (!listed) return '';
  return p.askedVerified && isDay(p.askedOn) && p.askedOn < listed ? p.askedOn : listed;
}

/** The latest of these times on or before a day (yyyy-mm-dd), or null. No day: the latest of all. */
const lastBy = (times, day) => (times || []).filter((v) => msOf(v) && (!isDay(day) || dayOf(v) <= day)).sort((a, b) => msOf(b) - msOf(a))[0] || null;
/**
 * The times this member had left: [{ left, back }] as South African days, oldest first; back is '' while they are still away, left is
 * '' where an old record did not keep the day. From pastLeaving (kept by "Bring back"), leftAt while they have left, and rejoinedAt.
 */
export function awayTimes(member) {
  const m = member || {}, out = (m.pastLeaving || []).map((x) => ({ left: dayOf(x && x.leftAt), back: dayOf(x && x.backAt) }));
  const back = dayOf(m.rejoinedAt);
  if (back && !out.some((x) => x.back === back)) out.push({ left: '', back });
  if (m.status === 'left') out.push({ left: dayOf(m.leftAt), back: '' });
  return out;
}
/**
 * Was this death while the member had left? { left, back, sure } or null. sure: after the day they left, up to and including the day
 * they came back (a stop). Not sure, so the admins check: the day they left itself, or an old record that did not keep that day.
 */
export function awayOn(member, dod) {
  if (!isDay(dod)) return null;
  const at = awayTimes(member).filter((x) => (!x.back || dod <= x.back) && (!x.left || dod >= x.left)).map((x) => ({ ...x, sure: !!x.left && dod > x.left }));
  return at.find((x) => x.sure) || at.find((x) => x.left) || at[0] || null;
}

/**
 * The main member as an entry for the waiting period (mainEntry(member).addedAt: the later of joining and coming back after leaving),
 * so the same supportedFrom, waitFor and waitStop work for them. rejoined: the date is when they came back. dod (a death): as it was
 * on that day, so a return after the death does not count. kin: they took over from a main member who died (mainSince, the server's
 * kin.js), so it is the date they were put on the family list, never the late member's.
 */
export function mainEntry(member, dod = '') {
  const m = member || {}, kin = msOf(m.mainSince), joined = kin || msOf(m.joinedAt), back = msOf(lastBy([m.rejoinedAt, ...(m.pastLeaving || []).map((x) => x && x.backAt)], dod));
  return { id: 'main', name: `${m.name || ''} ${m.surname || ''}`.trim(), role: 'Main member', relationship: '', addedAt: Math.max(joined, back) || null, ...(back > joined ? { rejoined: true } : kin ? { kin: true } : {}) };
}

/**
 * The member is this person's parent or step-parent: the relationship is the member's child, son, daughter or stepchild
 * (stepson, step-daughter). Not a grandchild, niece, nephew or "Other": those wait.
 */
export function parentRel(relationship) {
  return /^(step)?(child|son|daughter)$/.test(String(relationship || '').toLowerCase().replace(/[^a-z]/g, ''));
}

/**
 * A baby with no wait: the member is a parent or step-parent (parentRel), an admin saw the birth certificate (bornSeen), and the
 * baby was added on the day of birth or up to 60 days after it (South African days).
 */
export function newbornNoWait(p) {
  if (!p || p.alsoOn || p.bornSeen !== true || !isDay(p.born) || !parentRel(p.relationship)) return false;
  const listed = countedDay(p);
  if (!listed || p.born > listed) return false;
  return daysBetween(p.born, listed) <= NEWBORN_DAYS;
}

/**
 * The day this person is supported from (yyyy-mm-dd), or '' when the entry has no date added.
 *   Added before the start date, no start date, or a baby with no wait: the day they were added.
 *   Otherwise: 30 days after the day they were added, or three months from the second start date (waitEnd).
 *   Moved from another list (movedFrom, the entry as it was there): the earlier of the two.
 *   The member left and came back (backAt): not before the same wait after they came back.
 */
export function supportedFrom(p, society, depth = 0) {
  const listed = countedDay(p); // 2.21.1: the day asked, when verified and earlier
  if (!listed) return '';
  let from = (!newbornNoWait(p) && waitEnd(listed, society)) || listed;
  const was = p.movedFrom && depth < 5 ? supportedFrom(p.movedFrom, society, depth + 1) : '';
  if (was && was < from) from = was;
  const again = waitEnd(dayOf(p.backAt), society);
  return again > from ? again : from;
}
/** This entry as it was on the day of a death: the last time the member came back on or before it (backAt, backWas), if any. */
export function entryOn(p, dod) {
  return p && p.backAt && isDay(dod) ? { ...p, backAt: lastBy([p.backAt, ...(p.backWas || [])], dod) } : p;
}
/** Mark everyone living on the list when the member comes back: they wait again from that day. An earlier return is kept (backWas). */
export const markBack = (family, at) => (family || []).map((p) => (!p || p.deceasedAt ? p : { ...p, backAt: at, ...(p.backAt ? { backWas: [p.backAt, ...(p.backWas || [])] } : {}) }));

/**
 * Where a person is with the waiting period on a day: { listed (the day added), counted (the day the wait counts from: the day
 * added, or the day asked when verified), asked (counted from the day asked), from, waits (their support starts after the day it
 * counts from), waiting (not supported yet today), newborn (a baby with no wait), also (on another member's list), back (the day the
 * member came back, when the wait is because of that, else ''), three (the wait is three months, not 30 days) }.
 */
export function waitFor(p, society, now = Date.now()) {
  const listed = dayOf(p && p.addedAt), counted = countedDay(p), from = supportedFrom(p, society);
  const own = p && p.backAt ? supportedFrom({ ...p, backAt: null }, society) : from, back = from > own ? dayOf(p.backAt) : '';
  const moved = !back && p && p.movedFrom && from && from === supportedFrom(p.movedFrom, society) ? countedDay(p.movedFrom) : '';
  const three = !!from && from > counted && isThree(back || moved || counted, society);
  return { back, three, listed, counted, asked: !!counted && counted < listed, from, waits: !!from && from > counted, waiting: !!from && today(now) < from, newborn: newbornNoWait(p), also: !!(p && p.alsoOn) };
}

/**
 * A death in the waiting period: the day the person is supported from, or ''. A death before the day the person was added is
 * the other stop (rules.requestReview), so it is not counted here.
 */
export function waitStop(p, dod, society) {
  const listed = dayOf(p && p.addedAt), from = supportedFrom(entryOn(p, dod), society);
  if (!isDay(dod) || !listed || !from || dod < listed || dod >= from) return '';
  return from;
}

/* ---------------- the limit of 2 new people in 12 months ---------------- */

/**
 * Everybody who is or was on the member's list: listed, removed, and a next of kin who took over as the main member (pastMain, the
 * server's kin.js: taking over gives no place back, and an empty list after it is not a first list).
 */
const everListed = (member) => { const m = member || {}; return [...(m.family || []), ...(m.removed || []), ...(m.pastMain || []).map((x) => x && x.kin).filter(Boolean)]; };
/** A person who left the list because they were listed twice (2.19.0 merge): not a new person. */
const MERGED = /^Merged a person listed twice/;
/** A baby moved to a parent's list (p.moved, or the reason the move gives): the place is given back. */
const MOVED = /^Moved to (a parent's|\S+'s) family list/;
/** People added up to this many days after the first person ever on a member's list are that member's first family list. */
export const FIRST_DAYS = 7;
/**
 * The last day of the member's first family list: FIRST_DAYS after the first day anybody was on it (listed or removed since), or ''
 * when nobody ever was. Worked out from the dates, so a member who joined before 2.21.0 (after the start date) is counted the same
 * way as one who joins later.
 */
export function firstListEnd(member) {
  const days = everListed(member).map((p) => dayOf(p && p.addedAt)).filter(Boolean).sort();
  return days.length ? addDays(days[0], FIRST_DAYS) : '';
}
/**
 * Does this entry (on the list, or removed from it) count as a new person in the limit? Added on or after the start date, and not
 * part of the member's first family list (p.firstList, or added by firstEnd), a baby with no wait, a person moved from another
 * list, or the entry a merge removed.
 */
export function countsAsNew(p, waitFrom, firstEnd = '') {
  const listed = dayOf(p && p.addedAt);
  return !!listed && isDay(waitFrom) && listed >= waitFrom && !p.firstList && !(firstEnd && listed <= firstEnd) && !p.movedFrom && !p.moved && !MOVED.test(String(p.reason || '')) && !newbornNoWait(p) && !MERGED.test(String(p.reason || ''));
}
/**
 * New people this member added in the 12 months before today (rolling: the last 365 days), counted from the start date: the
 * people on the list and the people removed since (a removal never gives a place back, or swapping would be free), and the
 * additions still waiting for approval. 0 while there is no start date.
 *   waiting: the member's approvals still waiting ({ kind, person, firstList }).
 */
export function newThisYear(member, waitFrom, now = Date.now(), waiting = []) {
  if (!isDay(waitFrom)) return 0;
  const since = addDays(today(now), -YEAR_DAYS), end = firstListEnd(member);
  const listed = everListed(member).filter((p) => p && countsAsNew(p, waitFrom, end) && dayOf(p.addedAt) > since);
  return listed.length + (waiting || []).filter((a) => a && ['add', 'replace'].includes(a.kind) && a.status !== 'rejected' && pendingCounts(a, waitFrom, now, end)).length;
}
/** Would this addition, waiting for approval, count as a new person if it were approved today? firstEnd: firstListEnd(member). */
export function pendingCounts(a, waitFrom, now = Date.now(), firstEnd = '') {
  return countsAsNew({ ...(a.person || {}), addedAt: now, firstList: !!a.firstList }, waitFrom, firstEnd);
}
/** The member's first family list: nobody was ever on it (none listed, none removed, nobody took over). Not counted in the limit. */
export const firstListOf = (member) => !everListed(member).length;
/**
 * Are family lists locked (society.familyLockAt, 0 when not set)? 2.55.5 (the owner, 23 December 2026): once they are, a member
 * fills in their own first list (firstListOf), once; after that only an admin adds or changes people.
 */
export const listsLocked = (lockAt, now = Date.now()) => !!lockAt && now >= lockAt;

/* ---------------- the same person on another member's list ---------------- */

/**
 * Two entries for one person, matched as 2.19.0 matches people (names.js personKey: the same name and surname, in any order). When
 * both entries have a date of birth, it must be the same too. Family entries carry no ID number, so there is none to compare.
 */
export function sameListed(a, b) {
  const k = personKey(a && a.name);
  if (!k || k !== personKey(b && b.name)) return false;
  return !(isDay(a.born) && isDay(b.born) && a.born !== b.born);
}
/**
 * The day this person was first on ANOTHER member's list (or is that member), on or before the day this entry was added, or ''.
 *   p: the entry; bp: its member; members: every member ({ bp, name, surname, status, joinedAt, family });
 *   notSame: the 2.19.0 "not the same person" keys ("BP-0001:id~BP-0002:id"); skip: "bp:id" of an entry to leave out (a baby being
 *   moved away). Members who left and people who passed away are left out, as in 2.19.0.
 */
export function alsoListedSince(p, bp, members, notSame = [], skip = '') {
  const listed = dayOf(p && p.addedAt) || today();
  const no = new Set(notSame || []);
  let since = '';
  for (const m of members || []) {
    if (!m || m.bp === bp || m.status === 'left') continue;
    const people = [{ id: 'main', name: `${m.name || ''} ${m.surname || ''}`, addedAt: m.mainSince || m.joinedAt }].concat((m.family || []).filter((x) => x && !x.deceasedAt));
    for (const x of people) {
      if (`${m.bp}:${x.id}` === skip || !sameListed(p, x)) continue;
      if (no.has([`${bp}:${p.id}`, `${m.bp}:${x.id}`].sort().join('~'))) continue;
      const d = dayOf(x.addedAt) || listed;
      if (d <= listed && (!since || d < since)) since = d;
    }
  }
  return since;
}

/* ---------------- spelling fixes ---------------- */

const firstWords = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z]+/).filter((w) => w.length > 1);
/** Two first names that can be the same person's: the same, one typing slip (more than 3 letters), or a short form (Thandi, Thandiwe). */
const sameFirst = (a, b) => a === b || (a.length > 3 && b.length > 3 && similarName(a, b)) || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)));
/**
 * Is a name change a spelling fix of the same person? Yes when the words are the same in another order, or at least one first
 * name stays (exactly, with one typing slip, or as a short form); the surname may change (a marriage, a wrong surname). No when
 * every first name is different ("Thandi Mokoena" to "Sipho Mokoena", or to "Sipho Dlamini"): that is a different person, so a
 * new addition with a new date, not a fix that keeps the old date.
 */
export function samePerson(from, to) {
  if (personKey(from) && personKey(from) === personKey(to)) return true;
  const a = firstWords(listNameParts(from).first), b = firstWords(listNameParts(to).first);
  return a.some((x) => b.some((y) => sameFirst(x, y)));
}
/**
 * The first name this person was listed under: originalName, kept since the first fix. An older record has only the name before the
 * last fix (previousName), used when it is the same person.
 */
export const firstListed = (p) => (!p ? '' : p.originalName || (p.previousName && samePerson(p.previousName, p.name) ? p.previousName : p.name) || '');
/** Is this a fix of this entry's name? It must fit the name now and the first one, so small fixes in a row never swap a person. */
export const sameEntry = (p, to) => samePerson(p.name, to) && samePerson(firstListed(p), to);

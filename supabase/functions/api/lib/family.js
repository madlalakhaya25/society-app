// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Members fill in their own family list, as with the old family form: directly the first time, and again
// for 7 days whenever an admin allows changes. Otherwise additions go to admins for approval.
// 2.55.5 (the owner, 23 December 2026): once family lists are locked, only the first time, once.
import * as codes from './codes.js';
import * as rules from './rules.js';
import { onCall, HttpsError, fail, db } from './core.js';
import { asAdmin, log, withMember } from './adminauth.js';
import { LISTS_CLOSED, otherLists, alsoOnFor } from './adminfamily.js';
import { firstTwice, refuseMember, refuseMemberLimit } from './twice.js';
import * as waiting from './waiting.js';

const MAX = 14, ALLOW_DAYS = 7;
const clean = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Can this member add people directly right now? */
export function familyOpen(member, now = Date.now(), lockAt = 0) {
  // 2.55.5: locked: only a member who never had anybody on their list (also nobody who passed away or was removed); an admin's 7
  // days (familyOpenUntil) do not open it.
  if (waiting.listsLocked(lockAt, now)) return waiting.firstListOf(member);
  const live = (member.family || []).filter((p) => !p.deceasedAt);
  if (!live.length) return true; // first registration, as with the old form
  if (lockAt && now < lockAt && rules.regPaid(member)) return true; // until lists close, paid members can add
  return rules.toMs(member.familyOpenUntil) > now;
}

export const memberSaveFamily = onCall(async (req) => {
  const t = req.auth && req.auth.token;
  if (!t || t.role !== 'member') throw new HttpsError('unauthenticated', 'Please sign in again.');
  const { sid, bp } = t;
  const soc = (await db().doc(`societies/${sid}`).get()).data() || {}, lockAt = rules.toMs(soc.familyLockAt);
  const people = (Array.isArray(req.data?.people) ? req.data.people : []).map((p) => ({
    name: clean(p.name, 60), surname: clean(p.surname, 40), relationship: clean(p.relationship, 40),
    role: p.role === 'next-of-kin' ? 'next-of-kin' : 'dependent', cell: codes.normCell(p.cell) || '',
  })).filter((p) => p.name || p.surname);
  if (!people.length) fail('Please add at least one person.');
  for (const p of people) {
    if (p.name.length < 2 || p.surname.length < 2) fail('Please enter each person’s name and surname.');
    if (!p.relationship) fail(`Please say how ${p.name} is related to you.`);
  }
  if (people.filter((p) => p.role === 'next-of-kin').length > 1) fail('Choose only one next of kin.');
  if (req.data?.confirm !== true) fail('Please tick the box to confirm the information is true.');
  // 2.19.0: one entry per person. Someone already on the list or waiting for approval is refused (the next of kin is supported
  // too, so they are never added again as a dependant).
  const waitingList = (await db().collection(`societies/${sid}/approvals`).where('bp', '==', bp).where('status', '==', 'waiting').get()).docs.map((d) => d.data());
  // 2.21.0: the same person on another member's list waits 30 days from this date (read only while the waiting period is on).
  const others = await otherLists(sid, soc);
  let added = 0;
  await withMember(sid, bp, async (m, tx) => {
    if (m.status === 'left') fail('This membership has ended. Please speak to an admin.');
    // Judged on the record read in this transaction, so of two saves at the same moment only one is the first list.
    if (!familyOpen(m, Date.now(), lockAt) && waiting.listsLocked(lockAt)) fail(LISTS_CLOSED);
    if (!familyOpen(m, Date.now(), lockAt)) fail('Your family list is closed for changes. Ask an admin to allow changes, or send each person for approval.');
    const live = (m.family || []).filter((p) => !p.deceasedAt);
    if (live.length + people.length > MAX) fail(`A family list can have ${MAX} people. You can add ${Math.max(0, MAX - live.length)} more.`);
    const hasNok = live.some((p) => p.role === 'next-of-kin');
    if (hasNok && people.some((p) => p.role === 'next-of-kin')) fail('There is already a next of kin. Ask an admin to change it.');
    const twice = firstTwice(people.map((p) => `${p.name} ${p.surname}`), live, waitingList);
    if (twice) refuseMember(twice.name, twice.found);
    // 2.21.0: a member's first family list is not counted in the limit of 2 new people in 12 months (it still waits 30 days from
    // the start date); later additions are, and a member cannot go over it (only two full admins with a reason can).
    const first = waiting.firstListOf(m), start = waiting.waitOn(soc);
    if (start && !first) {
      const end = waiting.firstListEnd(m), counted = people.filter((p) => waiting.pendingCounts({ person: p }, start, Date.now(), end)).length;
      if (counted && waiting.newThisYear(m, start, Date.now(), waitingList) + counted > waiting.MAX_NEW) refuseMemberLimit();
    }
    const now = new Date();
    m.family = (m.family || []).concat(people.map((p) => {
      const e = { id: crypto.randomUUID().slice(0, 8), name: `${p.name} ${p.surname}`, relationship: p.relationship, role: p.role,
        ...(p.cell ? { cell: p.cell } : {}), addedAt: now, keyedBy: 'Member', ...(first ? { firstList: true } : {}) };
      return { ...e, ...alsoOnFor(others, e, bp) };
    }));
    added = people.length;
    log(sid, { name: 'Member', email: '' }, 'Family list filled in', `${bp}: ${people.map((p) => p.name + ' ' + p.surname).join(', ')}`, tx);
  });
  return { ok: true, added };
});

const ALLOW_CLOSED = 'Family lists are closed, so this would not let the member add people. A member enters their own first family list once; after that an admin adds people with "Add people". Nothing was saved.';
/** Full or limited admins: let a member add people themselves for the next 7 days (as in the old app). Not once lists are locked. */
export const adminAllowFamily = onCall(async (req) => {
  const { sid, bp } = req.data || {};
  const { admin, society } = await asAdmin(req, sid);
  // 2.55.5: once lists are locked these 7 days would not open anything, so nothing is saved and no WhatsApp is made.
  if (waiting.listsLocked(rules.toMs(society.familyLockAt))) fail(ALLOW_CLOSED);
  const B = codes.normBp(bp);
  let member = null;
  const until = new Date(Date.now() + ALLOW_DAYS * 864e5);
  await withMember(sid, B, async (m, tx) => {
    m.familyOpenUntil = until;
    member = m;
    log(sid, admin, 'Allowed family list additions', `${B} for ${ALLOW_DAYS} days`, tx);
  });
  const site = society.memberUrl || '';
  const when = until.toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', timeZone: 'Africa/Johannesburg' });
  const msg = `Sawubona ${String(member.name).split(' ')[0]}. ${society.name || 'The society'}: you can now add people to your family list until ${when}. ` +
    `Open${site ? ' ' + site : ' the member page'}, choose My family and sign in with your BP number ${B}, cellphone and secret code.`;
  return { ok: true, until, wa: member.cell ? 'https://wa.me/27' + member.cell.slice(1) + '?text=' + encodeURIComponent(msg) : '' };
});

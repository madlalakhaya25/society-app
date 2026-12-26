// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The quiet Home (2.79.0, docs/reviews/2026-12-ideas.md, the owner's yes of 24 Dec 2026): while a family is dealing with a death,
// Home shows one calm card and nothing cheerful. When it starts and ends, as pure rules so the unit tests can check them:
//   - a request that is open (being checked, approved, or being checked again): for as long as it is open;
//   - a death on the family list, or the main member's, in the last QUIET_DAYS (the server's "mourning", pledge.js), so also after
//     the family was paid;
//   - a request that was not accepted (no date of death is kept for it): QUIET_DAYS from the day it was reported, and not once a newer
//     request for the same person is there.
// No new server call: what memberRequests already sends, and the member's own record.

export const QUIET_DAYS = 30; // the same as pledge.js (a unit test checks)
const OPEN = ['pending', 'disputed', 'approved'];
const recent = (at, now, msOf) => !!at && msOf(at) > 0 && now - msOf(at) < QUIET_DAYS * 864e5;

/** The people on this membership who can have a request: { name, no (their open or approved request), was: [not accepted], died }. */
function folk(me) {
  const main = { name: [me.name, me.surname].filter(Boolean).join(' '), no: me.mainRequestNo || '', was: [me.mainRejectedNo, me.mainNameRejectedNo].filter(Boolean), died: me.mainDeceasedAt || '' };
  return [main].concat((me.family || []).map((p) => ({ name: p.name || '', no: p.requestNo || '', was: [p.rejectedNo, p.nameRejectedNo].filter(Boolean), died: p.deceasedAt || '' })));
}

/** What on the member's record could make Home quiet, as one line. '' : nothing, so the server is not asked. */
export function quietMarks(me) {
  const marks = folk(me || {}).flatMap((p) => [p.no, ...p.was, p.died ? String(p.died).slice(0, 10) : '']).filter(Boolean);
  if (((me || {}).pastMain || []).length) marks.push('past'); // the main member died and the next of kin took over
  return marks.join(',');
}

/**
 * The quiet Home for this member, or null for the usual one: { list: the requests to show (as the server sent them, each with the
 * full name of the person when the record has it), names: everyone it is for }.
 * requests: memberRequests' answer, newest first, or null when it could not be asked (no signal): then only what is certain from
 * the record: a recent death, or a request number on someone who is not recorded as died yet (still being checked).
 */
export function quietNow(me, requests, now, msOf) {
  if (!me) return null;
  const people = folk(me);
  if (!requests) {
    const names = people.filter((p) => recent(p.died, now, msOf) || (p.no && !p.died)).map((p) => p.name);
    return names.length ? { list: [], names } : null;
  }
  const own = (r) => people.find((p) => p.no === r.no) || people.find((p) => p.was.includes(r.no));
  const list = requests.filter((r, i) => {
    if (OPEN.includes(r.status)) return true;
    if (r.status === 'paid') { const p = own(r); return recent(p && p.died ? p.died : r.paid, now, msOf); }
    return r.status === 'rejected' && recent(r.received, now, msOf) && !requests.slice(0, i).some((n) => n.status !== 'rejected' && n.person === r.person);
  }).map((r) => ({ ...r, name: (own(r) || {}).name || r.person || '' }));
  // A death on the record with no request in the list (an admin recorded it, or the next of kin took over).
  const others = people.filter((p) => recent(p.died, now, msOf) && !requests.some((r) => r.no === p.no)).map((p) => p.name);
  const names = [...new Set(list.map((r) => r.name).concat(others).filter(Boolean))];
  return list.length || others.length ? { list, names } : null;
}

/** Which words a request gets on the quiet Home. */
export function quietState(r, now, msOf) {
  if (r.status === 'paid') return 'paid';
  if (r.status === 'rejected') return r.why === 'name' ? 'names-differ' : r.why === 'hold' && r.hold ? 'hold-stop' : 'rejected';
  if (r.status === 'disputed') return r.again ? 'again' : 'held';
  if (r.status !== 'approved') return r.why === 'name-hold' ? 'name-hold' : 'checking';
  if (r.sent > 0) return 'part';
  if (msOf(r.opens)) return 'waiting';
  return msOf(r.due) > now ? 'paying' : 'approved';
}

/** Has this request's contribution opened? Only then is the member told that their own one is paid, or that nothing is left to do. */
export const quietCalled = (state, r) => ['paying', 'part', 'paid'].includes(state) || (state === 'approved' && !!r.due);

/** The four steps (Received, Checked, Members paying, Family receives): 'done', 'now', 'held' or '' for each. null: no steps. */
export function quietSteps(state) {
  return {
    checking: ['done', 'now', '', ''], 'name-hold': ['done', 'held', '', ''],
    waiting: ['done', 'done', '', ''], paying: ['done', 'done', 'now', ''], approved: ['done', 'done', 'now', ''], part: ['done', 'done', 'now', ''],
    paid: ['done', 'done', 'done', 'done'],
  }[state] || null;
}

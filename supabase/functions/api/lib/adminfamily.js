// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin actions for family lists.
import * as codes from './codes.js';
import * as rules from './rules.js';
import { FieldValue } from './store.js';
import { onCall, HttpsError, fail, db } from './core.js';
import { asAdmin, log, memberBy, withMember, withTwoMembers, notOwnBp } from './adminauth.js';
import { firstTwice, sameOnList, refuseMember, refuseMemberLimit, adminTwiceText, mergeBlock, applyMerge } from './twice.js';
import * as waiting from './waiting.js';
import * as ledger from './ledger.js';
import { askCellChange } from './admincells.js';

/* ---------------- the same person on another member's list (2.21.0) ---------------- */

/**
 * The other members' lists and the 2.19.0 "not the same person" marks, to find the same person on a second member's list (the
 * owner, 13 December 2026: allowed, but that listing waits 30 days from its own date). Only while the waiting period is on: before
 * that nothing is read and nothing is marked. null when it is off.
 */
export async function otherLists(sid, society) {
  if (!waiting.waitOn(society)) return null;
  const [members, notSame] = await Promise.all([
    db().collection(`societies/${sid}/members`).limit(ledger.LEDGER_MAX).get().then((q) => q.docs.map((d) => d.data())),
    db().doc(`societies/${sid}/private/notdup`).get().then((d) => (d.data() || {}).keys || []),
  ]);
  return { members, notSame };
}
/**
 * { alsoOn: { since } } for an entry that is the same person as someone on another member's list since that day (or before), or {}.
 * Only the day is kept, never which member: members read their own list. Admins see the other list under To do, Possible doubles,
 * and on a support request ("Same name on BP-…'s family list"). skip: "bp:id" of an entry being moved away.
 */
export function alsoOnFor(others, entry, bp, skip = '') {
  if (!others) return {};
  const since = waiting.alsoListedSince(entry, bp, others.members, others.notSame, skip);
  return since ? { alsoOn: { since } } : {};
}
/**
 * The entries added on or after the start date (waitFrom) that are the same person as someone on another member's list, marked
 * when the date is saved (people added since 30 November, before this release). Entries are marked, never unmarked here. Returns
 * how many were marked.
 */
export async function markAlsoListed(sid, waitFrom) {
  const others = await otherLists(sid, { waitFrom });
  if (!others) return 0;
  const marks = {};
  for (const m of others.members) {
    if (!m || m.status === 'left') continue;
    for (const p of m.family || []) {
      if (!p || p.deceasedAt || p.alsoOn || waiting.dayOf(p.addedAt) < waitFrom) continue;
      const since = waiting.alsoListedSince(p, m.bp, others.members, others.notSame);
      if (since) (marks[m.bp] = marks[m.bp] || {})[p.id] = since;
    }
  }
  let n = 0;
  for (const [bp, ids] of Object.entries(marks)) {
    await withMember(sid, bp, async (m) => {
      for (const p of m.family || []) if (ids[p.id] && !p.alsoOn) { p.alsoOn = { since: ids[p.id] }; n += 1; }
    });
  }
  return n;
}
/**
 * After two entries were marked "not the same person" (2.19.0), work out again whether each is still the same person as someone on
 * another list: the mark is updated, or taken away when nobody is left.
 */
export async function recheckAlsoListed(sid, key) {
  const society = (await db().doc(`societies/${sid}`).get()).data() || {};
  const others = await otherLists(sid, society);
  if (!others) return;
  for (const side of String(key).split('~')) {
    const [bp, id] = side.split(':');
    const m = others.members.find((x) => x && x.bp === bp);
    const p = m && (m.family || []).find((x) => x.id === id);
    if (!p || !p.alsoOn) continue;
    const since = waiting.alsoListedSince(p, bp, others.members, others.notSame);
    await withMember(sid, bp, async (mm) => {
      const q = (mm.family || []).find((x) => x.id === id);
      if (!q) return;
      if (since) q.alsoOn = { since }; else delete q.alsoOn;
    });
  }
}

/* ---------------- family lists ---------------- */

/** Members or admins ask to add a person; a (different) admin approves. */
function cleanPerson(person) {
  const name = String(person.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const surname = String(person.surname || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const relationship = String(person.relationship || '').trim().slice(0, 40);
  const role = person.role === 'next-of-kin' ? 'next-of-kin' : 'dependent';
  if (name.length < 2 || surname.length < 2) fail('Please enter the person’s name and surname.');
  if (!relationship) fail('Please choose how this person is related.');
  const cell = codes.normCell(person.cell) || '';
  if (person.cell && String(person.cell).trim() && !cell) fail('That cellphone number does not look right. Use 10 digits, like 0821234567.');
  return { name, surname, relationship, role, cell };
}

/**
 * A baby's date of birth and whether an admin saw the birth certificate (2.21.0), for an addition an admin keys in. Members do not
 * send these: a baby added by a parent within 60 days of birth does not wait, so an admin checks the certificate first.
 */
function bornOf(person) {
  const born = String((person && person.born) || '').trim();
  if (!born) return {};
  if (!waiting.isDay(born) || born > waiting.today() || born < '1900-01-01') fail('Please check the date of birth.');
  return { born, ...(person.bornSeen === true ? { bornSeen: true } : {}) };
}

/**
 * When and how the member asked for this person (2.21.1), for an addition an admin keys in: askedOn (yyyy-mm-dd, South African
 * date, not after today and not before the member joined), askedHow (waiting.ASKED_HOW) and, when the day is before today, a proof
 * note of at least 10 letters. Recorded and shown to the approving admin; a day earlier than the day the person is added counts for
 * the waiting period only once a super admin verified it (adminFixAsked). {} when no day was given (as before 2.21.1).
 */
export function askedOf(person, member, now = Date.now()) {
  const day = String((person && person.askedOn) || '').trim();
  if (!day) return {};
  const today = waiting.today(now), joined = waiting.dayOf(member && member.joinedAt);
  if (!waiting.isDay(day) || day > today) fail('The day the member asked cannot be after today.');
  if (joined && day < joined) fail(`The day the member asked cannot be before they joined (${joined}).`);
  const how = String(person.askedHow || '').trim();
  if (!waiting.ASKED_HOW.includes(how)) fail(`Choose how the member asked: ${waiting.ASKED_HOW.join(', ')}.`);
  const note = String((person.askedProof && person.askedProof.note) || person.askedProof || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (day < today && note.length < 10) fail('The member asked before today: write the proof (at least 10 letters), for example "WhatsApp to Admin A on 25 Nov at 09:14".');
  return { askedOn: day, askedHow: how, ...(note ? { askedProof: { note } } : {}) };
}

/**
 * The limit of 2 new people in 12 months (2.21.0, waiting.js): for each person being sent, whether it is over the limit, and the
 * mark kept on the approval. Over the limit, only a full admin can send it, with a written reason, and a different full admin
 * approves it; a member is told to speak to an admin. Nothing is counted while the society has no start date.
 *   people: [{ relationship, born, bornSeen }]   first: the member's first family list
 */
export function limitMarks(society, m, waitingList, people, first, who) {
  const start = waiting.waitOn(society);
  if (!start || first) return people.map(() => null);
  const now = Date.now(), end = waiting.firstListEnd(m);
  let n = waiting.newThisYear(m, start, now, waitingList);
  const marks = people.map((p) => {
    if (!waiting.pendingCounts({ person: p }, start, now, end)) return null;
    n += 1;
    return n > waiting.MAX_NEW ? { n } : null;
  });
  if (!marks.some(Boolean)) return marks;
  const over = marks.filter(Boolean).map((x) => x.n);
  if (who.member) refuseMemberLimit();
  if (who.role !== 'full') fail(`This would be new person number ${over.join(' and ')} for ${m.bp} in 12 months (the limit is ${waiting.MAX_NEW}). Only a full admin can send it, with a written reason; a different full admin approves it. Nothing was sent.`);
  const reason = String(who.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (reason.length < 5) fail(`This would be new person number ${over.join(' and ')} for ${m.bp} in 12 months (the limit is ${waiting.MAX_NEW}). Write why they are needed (kept with the change). A different full admin approves it. Nothing was sent.`);
  return marks.map((x) => (x ? { n: x.n, reason, by: who.name } : null));
}

/**
 * The fields of one addition waiting for approval. The caller adds alsoOn (alsoOnFor) when the person is on another member's list
 * today, so the card says that a baby will wait there; it is worked out again when the change is approved.
 */
function addition(bp, m, p, extra, mark, first, keyedBy, keyedByEmail) {
  return { bp, member: `${m.name} ${m.surname}`.trim(), kind: 'add', person: { name: `${p.name} ${p.surname}`, relationship: p.relationship, role: p.role, ...(p.cell ? { cell: p.cell } : {}), ...extra },
    ...(first ? { firstList: true } : {}), ...(mark ? { overLimit: mark } : {}), keyedBy, keyedByEmail: keyedByEmail || '', status: 'waiting', submittedAt: FieldValue.serverTimestamp() };
}

/** who: { member: true } for a member, or { name, role, reason } for an admin. */
async function queueAddPerson(sid, bp, person, keyedBy, keyedByEmail, society = {}, who = {}) {
  const { name, surname, relationship, role, cell } = cleanPerson(person);
  const m = (await db().doc(`societies/${sid}/members/${bp}`).get()).data();
  if (!m || m.status === 'left') fail('Member not found.');
  const extra = who.member ? {} : { ...bornOf(person), ...askedOf(person, m) };
  const live = (m.family || []).filter((p) => !p.deceasedAt);
  if (live.length >= 14) fail('This family list is full (14 people).');
  if (role === 'next-of-kin' && live.some((p) => p.role === 'next-of-kin')) fail('There is already a next of kin. Ask an admin to change it.');
  // 2.19.0: one entry per person, also against the people waiting for approval (a member's words are translated).
  const waitingList = (await db().collection(`societies/${sid}/approvals`).where('bp', '==', bp).where('status', '==', 'waiting').get()).docs.map((d) => d.data());
  const twice = firstTwice([`${name} ${surname}`], live, waitingList);
  if (twice) { if (keyedBy === 'Member') refuseMember(twice.name, twice.found); fail(`${adminTwiceText(twice.name, bp, twice.found)} Nothing was sent.`); }
  const first = waiting.firstListOf(m);
  const [mark] = limitMarks(society, m, waitingList, [{ relationship, ...extra }], first, who);
  const also = alsoOnFor(await otherLists(sid, society), { name: `${name} ${surname}`, ...extra, addedAt: new Date() }, bp);
  const ref = db().collection(`societies/${sid}/approvals`).doc();
  await ref.set({ id: ref.id, ...addition(bp, m, { name, surname, relationship, role, cell }, extra, mark, first, keyedBy, keyedByEmail), ...also });
  return ref.id;
}

/** An admin keys in several people for one member at once. Everything is checked first, so either all are sent or none. */
async function queueAddMany(sid, bp, persons, keyedBy, keyedByEmail, society = {}, who = {}) {
  if (!Array.isArray(persons) || !persons.length) fail('Add at least one person.');
  if (persons.length > 14) fail('A family list holds at most 14 people.');
  const clean = persons.map(cleanPerson);
  const m = (await db().doc(`societies/${sid}/members/${bp}`).get()).data();
  if (!m || m.status === 'left') fail('Member not found.');
  const extras = persons.map((p) => ({ ...bornOf(p), ...askedOf(p, m) }));
  const live = (m.family || []).filter((p) => !p.deceasedAt);
  const all = (await db().collection(`societies/${sid}/approvals`).where('bp', '==', bp).where('status', '==', 'waiting').get()).docs.map((d) => d.data());
  const waitingAdds = all.filter((a) => a.kind === 'add');
  if (live.length + waitingAdds.length + clean.length > 14) fail(`The list holds ${live.length} people${waitingAdds.length ? ` with ${waitingAdds.length} more waiting for approval` : ''}, so only ${Math.max(0, 14 - live.length - waitingAdds.length)} more can be added. Nothing was sent.`);
  const noks = clean.filter((p) => p.role === 'next-of-kin').length;
  if (noks > 1) fail('Only one person can be the next of kin. Nothing was sent.');
  if (noks && (live.some((p) => p.role === 'next-of-kin') || waitingAdds.some((a) => (a.person || {}).role === 'next-of-kin'))) fail('There is already a next of kin. Nothing was sent.');
  const twice = firstTwice(clean.map((p) => `${p.name} ${p.surname}`), live, all);
  if (twice) fail(`${adminTwiceText(twice.name, bp, twice.found)} Nothing was sent.`);
  const first = waiting.firstListOf(m);
  const marks = limitMarks(society, m, all, clean.map((p, k) => ({ relationship: p.relationship, ...extras[k] })), first, who);
  const ids = [], others = await otherLists(sid, society);
  for (let k = 0; k < clean.length; k++) {
    const ref = db().collection(`societies/${sid}/approvals`).doc();
    const also = alsoOnFor(others, { name: `${clean[k].name} ${clean[k].surname}`, ...extras[k], addedAt: new Date() }, bp);
    await ref.set({ id: ref.id, ...addition(bp, m, clean[k], extras[k], marks[k], first, keyedBy, keyedByEmail), ...also });
    ids.push(ref.id);
  }
  return ids;
}

/**
 * After the society's lock time only admins can change family lists (members cannot add, swap or change next of kin). The one
 * exception is a member's own first list (2.55.5, family.js memberSaveFamily).
 */
export const LISTS_CLOSED = 'Family lists are now closed, so members can no longer add or change people. Please speak to an admin and they will do it for you.';

export const memberRequestAddPerson = onCall(async (req) => {
  const t = req.auth && req.auth.token;
  if (!t || t.role !== 'member') throw new HttpsError('unauthenticated', 'Please sign in again.');
  const soc = (await db().doc(`societies/${t.sid}`).get()).data() || {};
  if (waiting.listsLocked(rules.toMs(soc.familyLockAt))) fail(LISTS_CLOSED); // 2.55.5: also for a member with no list yet: they save a whole first list
  const id = await queueAddPerson(t.sid, t.bp, req.data || {}, 'Member', '', soc, { member: true });
  await log(t.sid, memberBy(t.bp), 'Member asked to add a person', `${t.bp}: waiting for an admin (Family changes)`); // 2.64.0: no names here
  return { ok: true, id };
});

export const adminFamily = onCall(async (req) => {
  const { sid, bp, op, personId, person, persons, reason } = req.data || {};
  const { admin, society } = await asAdmin(req, sid);
  const B = codes.normBp(bp);
  const who = { name: admin.name, role: admin.role, reason };
  if (op === 'addMany') {
    const ids = await queueAddMany(sid, B, persons, `Admin: ${admin.name}`, admin.email, society, who);
    await log(sid, admin, 'Keyed in family changes', `${B} add ${ids.length} people`);
    return { ok: true, count: ids.length, ids, note: `${ids.length} ${ids.length === 1 ? 'person' : 'people'} sent for approval by a different admin.` };
  }
  if (op === 'add') {
    const id = await queueAddPerson(sid, B, person || {}, `Admin: ${admin.name}`, admin.email, society, who);
    await log(sid, admin, 'Keyed in family change', `${B} add ${(person || {}).name || ''}`);
    return { ok: true, approvalId: id, note: 'Sent for approval by a different admin.' };
  }
  // An admin's own family list: they may ask to add people (a different admin approves), nothing else.
  notOwnBp(admin, B, 'its family list', 'change');
  if (op === 'fix') {
    const name = String((person || {}).name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (name.length < 3) fail('Please enter the full name.');
    // 2.17.0: the name of a person who died, who has a support request, or whose request was not accepted because the names did
    // not match, is what the certificate is checked against. It changes only with two full admins (protectedFix).
    const p0 = ((await db().doc(`societies/${sid}/members/${B}`).get()).data()?.family || []).find((x) => x.id === personId);
    if (p0 && nameLocked(p0)) return protectedFix(sid, B, admin, { personId, from: p0.name, name, relationship: p0.relationship, role: p0.role, why: nameLocked(p0) });
    // 2.21.0: with the waiting period on, a change that keeps none of the first names is a different person, not a spelling fix:
    // it goes for approval as a new person, with a new date (so the 30 days start again) and in the limit of 2.
    if (p0 && waiting.waitOn(society) && !waiting.sameEntry(p0, name)) return askReplace(sid, B, admin, society, p0, name, (person || {}).relationship, reason);
    // The relationship decides whether a baby waits, so it is never part of a spelling fix: askCorrect, with a second admin.
    const rel = String((person || {}).relationship || '').trim();
    if (p0 && rel && rel !== (p0.relationship || '')) fail('A relationship is not changed with the name. Use "Correct relationship or birth date": a different full admin approves it. Nothing was changed.');
    await withMember(sid, B, async (m, tx) => {
      const p = (m.family || []).find((x) => x.id === personId); if (!p) fail('Person not found.');
      if (nameLocked(p)) fail('This name can now only be changed by two full admins. Open To do again.');
      if (waiting.waitOn(society) && !waiting.sameEntry(p, name)) fail('The name was changed meanwhile, and this is now a different person. Open the member again.');
      const twice = sameOnList(name, m.family, [], p.id);
      if (twice) fail(`${adminTwiceText(name, B, twice)} The name was not changed.`);
      log(sid, admin, 'Fixed spelling', `${B}: ${p.name} -> ${name}`, tx);
      // Kept on the person: a name changed shortly before a death gets a ✗ on the support request (checks.renamedShortlyBefore).
      if (name !== p.name) Object.assign(p, { originalName: waiting.firstListed(p), previousName: p.name, fixedAt: new Date(), fixedBy: admin.name });
      p.name = name;
    });
    return { ok: true };
  }
  if (op === 'cell') {
    // The next of kin's cellphone. 2.29.0: it can be used to sign in as the member, so it changes only when a different full admin
    // confirms it (admincells.js, To do > Cellphone changes), like the member's own number.
    const m = (await db().doc(`societies/${sid}/members/${B}`).get()).data();
    const r = await askCellChange(sid, admin, m, { who: personId, to: (person || {}).cell });
    return { ok: true, second: true, note: r.note, cellChange: r.no };
  }
  if (op === 'remove') {
    if (admin.role !== 'full') throw new HttpsError('permission-denied', 'Only full admins can remove a person.');
    if (!String(reason || '').trim()) fail('Please give a reason.');
    await withMember(sid, B, async (m, tx) => {
      const p = (m.family || []).find((x) => x.id === personId); if (!p) fail('Person not found.');
      if (p.requestNo) fail('A person with a support request cannot be removed.');
      if (rules.deathReason(reason)) fail(`${p.name} has passed away, so please do not remove them. Use "Report a death" on this page instead, so the family can be helped.`);
      m.family = m.family.filter((x) => x.id !== personId);
      m.removed = (m.removed || []).concat([{ ...p, removedAt: new Date(), removedBy: admin.name, reason: String(reason).slice(0, 200) }]).slice(-50);
      log(sid, admin, 'Removed person', `${B}: ${p.name}. Reason: ${String(reason).slice(0, 200)}`, tx);
    });
    return { ok: true };
  }
  if (op === 'nok') {
    // A support request that was not approved (older records still have its number) does not hold the person.
    const p0 = ((await db().doc(`societies/${sid}/members/${B}`).get()).data()?.family || []).find((x) => x.id === personId);
    const rejected = p0 && p0.requestNo && ((await db().doc(`societies/${sid}/requests/${p0.requestNo}`).get()).data() || {}).status === 'rejected' ? p0.requestNo : '';
    await withMember(sid, B, async (m, tx) => {
      const p = (m.family || []).find((x) => x.id === personId); if (!p) fail('Person not found.');
      if (p.deceasedAt || (p.requestNo && p.requestNo !== rejected)) fail(`${p.name} ${nameLocked(p)}, so they cannot be made the next of kin.`);
      m.family.forEach((x) => { if (x.role === 'next-of-kin') x.role = 'dependent'; });
      p.role = 'next-of-kin';
      log(sid, admin, 'Changed next of kin', `${B}: ${p.name}`, tx);
    });
    return { ok: true };
  }
  if (op === 'merge') return askMerge(sid, B, admin, req.data || {});
  if (op === 'move') return askMove(sid, B, admin, society, req.data || {});
  if (op === 'correct') return askCorrect(sid, B, admin, personId, person || {});
  if (op === 'putback') return askPutBack(sid, B, admin, personId, reason);
  fail('Unknown change.');
});

/**
 * "Merge: keep the next of kin" (2.19.0): a full admin asks for a person listed twice on one family list (the next of kin, and
 * again as a dependant) to be one entry. It goes to To do, Family changes, for a different full admin, like a protected name fix;
 * nothing changes until then. keepId: the next of kin entry; personId: the dependant entry. When the two relationships differ the
 * admin must choose the right one (relationship), after looking.
 */
async function askMerge(sid, bp, admin, { keepId, personId, relationship }) {
  if (admin.role !== 'full') throw new HttpsError('permission-denied', 'Only full admins can merge a person listed twice. A different full admin then approves it.');
  const m = (await db().doc(`societies/${sid}/members/${bp}`).get()).data();
  if (!m || m.status === 'left') fail('Member not found.');
  const why = mergeBlock(m, keepId, personId);
  if (why) fail(why);
  const nok = m.family.find((p) => p.id === keepId), dep = m.family.find((p) => p.id === personId);
  const rels = [nok.relationship || '', dep.relationship || ''];
  let rel = rels[0];
  if (rels[0].trim().toLowerCase() !== rels[1].trim().toLowerCase()) {
    rel = String(relationship || '');
    if (!rels.includes(rel)) fail(`The relationships differ (${rels[0] || 'none'} as next of kin, ${rels[1] || 'none'} as dependant). Look at the list, then choose the right one.`);
  }
  const waiting = (await db().collection(`societies/${sid}/approvals`).where('bp', '==', bp).where('status', '==', 'waiting').get()).docs.map((d) => d.data());
  if (waiting.some((a) => a.kind === 'merge' && (a.personId === personId || a.keepId === keepId))) fail('This merge is already waiting for a different full admin (To do, Family changes).');
  const at = (p) => (p.addedAt && typeof p.addedAt.toMillis === 'function' ? new Date(p.addedAt.toMillis()) : p.addedAt || null);
  const ref = db().collection(`societies/${sid}/approvals`).doc();
  await ref.set({ id: ref.id, bp, member: `${m.name} ${m.surname}`.trim(), kind: 'merge', keepId, personId, from: dep.name,
    person: { name: nok.name, relationship: rel, role: 'next-of-kin' },
    keep: { relationship: rels[0], addedAt: at(nok) }, drop: { relationship: rels[1], addedAt: at(dep) },
    keyedBy: `Admin: ${admin.name}`, keyedByEmail: admin.email, status: 'waiting', submittedAt: FieldValue.serverTimestamp() });
  await log(sid, admin, 'Asked to merge a person listed twice', `${bp}: ${nok.name} (next of kin, ${rels[0] || 'no relationship'}) and the dependant entry (${rels[1] || 'no relationship'}). Keep: ${rel || 'no relationship'}. A different full admin must approve it.`);
  return { ok: true, approvalId: ref.id, second: true, note: 'Sent: a different full admin approves the merge in To do, Family changes.' };
}

/** The waiting approvals of a member (kind any). */
const waitingOf = async (sid, bp) => (await db().collection(`societies/${sid}/approvals`).where('bp', '==', bp).where('status', '==', 'waiting').get()).docs.map((d) => d.data());

/**
 * A name change that is not a spelling fix (2.21.0): every first name is different, so it is another person put in the place of
 * the one listed. It is a removal and an addition: a full admin sends it (as for a removal), a different admin approves it (as for
 * an addition), the new person gets a new date (the 30-day wait starts again) and counts in the limit of 2 (over it, a written
 * reason and two full admins). Nothing changes until it is approved. The person it replaces is kept under "Removed from the list".
 */
async function askReplace(sid, bp, admin, society, p, name, relationship, reason) {
  const orig = waiting.firstListed(p), was = orig === p.name ? p.name : `${p.name} (first on the list as ${orig})`;
  if (admin.role !== 'full') throw new HttpsError('permission-denied', `${name} is a different person, not a spelling fix of ${was}. Only a full admin can put a new person in someone's place; a different admin approves it.`);
  const m = (await db().doc(`societies/${sid}/members/${bp}`).get()).data();
  if (!m || m.status === 'left') fail('Member not found.');
  const all = await waitingOf(sid, bp);
  const twice = sameOnList(name, m.family, all, p.id);
  if (twice) fail(`${adminTwiceText(name, bp, twice)} The name was not changed.`);
  if (all.some((a) => a.kind === 'replace' && a.personId === p.id)) fail(`A change for ${p.name} is already waiting for a different admin (To do, Family changes).`);
  const rel = String(relationship || p.relationship || '').slice(0, 40);
  const [mark] = limitMarks(society, m, all, [{ relationship: rel }], false, { name: admin.name, role: admin.role, reason });
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const ref = db().collection(`societies/${sid}/approvals`).doc();
  await ref.set({ id: ref.id, bp, member: `${m.name} ${m.surname}`.trim(), kind: 'replace', personId: p.id, from: p.name, fromAddedAt: p.addedAt || null,
    person: { name, relationship: rel, role: p.role === 'next-of-kin' ? 'next-of-kin' : 'dependent' }, ...(why ? { reason: why } : {}), ...(mark ? { overLimit: mark } : {}),
    keyedBy: `Admin: ${admin.name}`, keyedByEmail: admin.email, status: 'waiting', submittedAt: FieldValue.serverTimestamp() });
  await log(sid, admin, 'Asked to put a new person in place of another', `${bp}: ${p.name} -> ${name} (not a spelling fix: a new person with a new date). A different admin must approve it.${why ? ' Why: ' + why : ''}`);
  return { ok: true, approvalId: ref.id, second: true, note: `${name} is a different person, not a spelling fix of ${was}. Sent for approval as a new person: a different admin approves it, and the ${waiting.threeOn(society) ? `waiting period, ${waiting.waitSay(society)},` : `${waiting.WAIT_DAYS}-day waiting period`} starts from that day.` };
}

/** A person's relationship, date of birth and certificate in words, for the log and the card. */
const detailsText = (p) => `${p.relationship || 'no relationship'}, ${p.born ? `born ${p.born}, birth certificate ${p.bornSeen === true ? 'seen' : 'not seen'}` : 'no date of birth'}`;
const detailsOf = (p) => ({ relationship: p.relationship || '', ...(p.born ? { born: p.born, ...(p.bornSeen === true ? { bornSeen: true } : {}) } : {}) });
/**
 * "Correct relationship or birth date": they decide whether a baby waits (waiting.newbornNoWait), so an admin asks and a different
 * full admin approves (To do, Family changes); nothing changes until then. The day the person was added stays. Not for a person who
 * passed away or has (or had) a support request (nameLocked): what a request was checked against stays as it was.
 *   person: { relationship, born ('' for none), bornSeen }
 */
async function askCorrect(sid, bp, admin, personId, person) {
  const m = (await db().doc(`societies/${sid}/members/${bp}`).get()).data();
  if (!m || m.status === 'left') fail('Member not found.');
  const p = (m.family || []).find((x) => x.id === personId);
  if (!p) fail('Person not found.');
  if (nameLocked(p)) fail(`${p.name} ${nameLocked(p)}, so their details cannot be corrected.`);
  const relationship = String(person.relationship || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!relationship) fail('Please choose how this person is related.');
  const was = detailsOf(p), to = { relationship, ...bornOf(person) };
  if (detailsText(was) === detailsText(to)) fail('Nothing is different, so nothing was sent.');
  if ((await waitingOf(sid, bp)).some((a) => a.kind === 'correct' && a.personId === personId)) fail(`A correction for ${p.name} is already waiting for a different full admin (To do, Family changes).`);
  const ref = db().collection(`societies/${sid}/approvals`).doc();
  await ref.set({ id: ref.id, bp, member: `${m.name} ${m.surname}`.trim(), kind: 'correct', personId, from: p.name, was, addedAt: p.addedAt || null, ...(p.alsoOn ? { alsoOn: p.alsoOn } : {}),
    person: { name: p.name, role: p.role || '', ...to }, keyedBy: `Admin: ${admin.name}`, keyedByEmail: admin.email, status: 'waiting', submittedAt: FieldValue.serverTimestamp() });
  await log(sid, admin, "Asked to correct a person's details", `${bp}: ${p.name}. Now: ${detailsText(was)}. Asked: ${detailsText(to)}. A different full admin must approve it.`);
  return { ok: true, approvalId: ref.id, second: true, note: 'Sent: a different full admin approves the correction in To do, Family changes.' };
}

/** Why an entry under "Removed from the list" cannot be put back, or ''. Only a plain removal can be undone. */
function putBackBlock(m, p) {
  if (!p) return 'That person is no longer under "Removed from the list".';
  if (p.moved || /^(Merged a person listed twice|Moved to |Replaced by )/.test(String(p.reason || ''))) return `${p.name} was merged, moved or replaced, not removed by mistake, so they cannot be put back.`;
  if (nameLocked(p)) return `${p.name} ${nameLocked(p)}, so they cannot be put back.`;
  if ((m.family || []).filter((x) => !x.deceasedAt).length >= 14) return `${m.bp}'s family list is full (14 people).`;
  const twice = sameOnList(p.name, m.family);
  return twice ? adminTwiceText(p.name, m.bp, twice) : '';
}
const lastRemoved = (m, id) => (m.removed || []).filter((x) => x && x.id === id).pop();
/**
 * "Put back" a person removed by mistake: a full admin asks with a reason, a different full admin approves. They keep the day they
 * were first added, so there is no new wait and no place of the 2 is used; the days they were off the list are kept (offList), and
 * a death in those days is still a stop (rules.offListReview).
 */
async function askPutBack(sid, bp, admin, personId, reason) {
  if (admin.role !== 'full') throw new HttpsError('permission-denied', 'Only full admins can put a person back. A different full admin then approves it.');
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (why.length < 3) fail('Say why they are put back on the list.');
  const m = (await db().doc(`societies/${sid}/members/${bp}`).get()).data();
  if (!m || m.status === 'left') fail('Member not found.');
  const p = lastRemoved(m, personId), all = await waitingOf(sid, bp);
  const no = putBackBlock(m, p);
  if (no) fail(`${no} Nothing was sent.`);
  if (all.some((a) => a.kind === 'putback' && a.personId === personId)) fail(`Putting ${p.name} back is already waiting for a different full admin (To do, Family changes).`);
  const twice = sameOnList(p.name, [], all);
  if (twice) fail(`${adminTwiceText(p.name, bp, twice)} Nothing was sent.`);
  const ref = db().collection(`societies/${sid}/approvals`).doc();
  await ref.set({ id: ref.id, bp, member: `${m.name} ${m.surname}`.trim(), kind: 'putback', personId, from: p.name, addedAt: p.addedAt || null, removedAt: p.removedAt || null, removedBy: p.removedBy || '', removedWhy: p.reason || '', reason: why,
    person: { name: p.name, relationship: p.relationship || '', role: p.role || '' }, keyedBy: `Admin: ${admin.name}`, keyedByEmail: admin.email, status: 'waiting', submittedAt: FieldValue.serverTimestamp() });
  await log(sid, admin, 'Asked to put a person back on the list', `${bp}: ${p.name}. Why: ${why}. A different full admin must approve it.`);
  return { ok: true, approvalId: ref.id, second: true, note: `Sent: a different full admin approves putting ${p.name} back in To do, Family changes.` };
}
/** The entry as it goes back on the list: its dates, the days it was off it, and the wait if the member came back meanwhile. */
function putBackEntry(m, p, by, at) {
  const { removedAt, removedBy, reason, cell, ...e } = p;
  const nok = p.role === 'next-of-kin' && !(m.family || []).some((x) => x.role === 'next-of-kin');
  let out = { ...e, role: nok ? 'next-of-kin' : 'dependent', ...(nok && cell ? { cell } : {}), offList: (p.offList || []).concat([{ removedAt: removedAt || null, backAt: at, by }]) };
  // The whole family waits again after the member came back: this person was not on the list then, so they are marked now.
  for (const x of m.pastLeaving || []) if (x && x.familyWaits && rules.toMs(x.backAt) > rules.toMs(removedAt)) [out] = waiting.markBack([out], x.backAt);
  return out;
}

/**
 * Move a baby to a parent's list (2.21.0). A grandparent (or anyone) may have listed a newborn grandchild, and that addition waits
 * 30 days; a parent or step-parent who is a member and adds their own baby within 60 days of birth does not wait. Since one person
 * is one entry, the baby is moved, not listed twice: a full admin asks (the parent's BP number, the date of birth, and that they saw
 * the birth certificate), a different full admin approves, and in one step the baby leaves the first list (kept under "Removed from
 * the list") and is added to the parent's list with the date of the move. Support never starts later than it would have on the
 * first list (waiting.supportedFrom keeps the earlier date). Not for a person who passed away, has a support request, or is the next
 * of kin.
 *   { personId, toBp, relationship (Child, Son, Daughter, Stepchild…: to the parent), born, bornSeen }
 */
async function askMove(sid, bp, admin, society, { personId, toBp, relationship, born, bornSeen }) {
  if (admin.role !== 'full') throw new HttpsError('permission-denied', 'Only full admins can move a person to another family list. A different full admin then approves it.');
  const T = codes.normBp(toBp);
  if (!T) fail("Type the parent's BP number.");
  if (T === bp) fail('Choose the parent: a different member from this one.');
  const [m, t] = (await db().getAll(db().doc(`societies/${sid}/members/${bp}`), db().doc(`societies/${sid}/members/${T}`))).map((x) => x.data());
  if (!m || m.status === 'left') fail('Member not found.');
  if (!t || t.status === 'left') fail(`${T} is not a member. The parent must be a member before the baby can be moved to their list.`);
  const p = (m.family || []).find((x) => x.id === personId);
  if (!p) fail('Person not found.');
  const why = moveBlock(p);
  if (why) fail(why);
  const rel = String(relationship || '').trim().slice(0, 40);
  if (!waiting.parentRel(rel)) fail(`Choose how ${p.name} is related to ${T}: child, son, daughter or stepchild. Only a parent's list takes a baby without the waiting period.`);
  const b = bornOf({ born, bornSeen });
  if (!b.born) fail('Type the date of birth from the birth certificate.');
  if (!b.bornSeen) fail(`Tick that you saw the birth certificate, and that it shows ${T} (or their spouse, for a stepchild) as a parent.`);
  const tLive = (t.family || []).filter((x) => !x.deceasedAt), tWaiting = await waitingOf(sid, T);
  if (tLive.length + tWaiting.filter((a) => a.kind === 'add').length >= 14) fail(`${T}'s family list is full (14 people). Nothing was sent.`);
  const twice = sameOnList(p.name, tLive, tWaiting);
  if (twice) fail(`${adminTwiceText(p.name, T, twice)} Nothing was sent.`);
  if ((await waitingOf(sid, bp)).some((a) => a.kind === 'move' && a.personId === personId)) fail(`Moving ${p.name} is already waiting for a different full admin (To do, Family changes).`);
  const ref = db().collection(`societies/${sid}/approvals`).doc();
  await ref.set({ id: ref.id, bp, member: `${m.name} ${m.surname}`.trim(), kind: 'move', personId, from: p.name, fromAddedAt: p.addedAt || null, fromRelationship: p.relationship || '',
    toBp: T, toMember: `${t.name} ${t.surname}`.trim(), person: { name: p.name, relationship: rel, role: 'dependent', ...b },
    keyedBy: `Admin: ${admin.name}`, keyedByEmail: admin.email, status: 'waiting', submittedAt: FieldValue.serverTimestamp() });
  const at = Date.now(), soon = waiting.newbornNoWait({ relationship: rel, ...b, addedAt: at });
  await log(sid, admin, 'Asked to move a person to a parent\'s family list', `${p.name}: ${bp} -> ${T} (${rel}, born ${b.born}, birth certificate seen). A different full admin must approve it.`);
  return { ok: true, approvalId: ref.id, second: true, note: `Sent: a different full admin approves the move in To do, Family changes. ${soon ? `Moved within ${waiting.NEWBORN_DAYS} days of birth, so ${p.name} is supported at once on ${T}'s list.` : `More than ${waiting.NEWBORN_DAYS} days after birth, so support starts on the earlier of the two lists' dates.`}` };
}
/** Why this entry cannot be moved to another list, or ''. */
function moveBlock(p) {
  if (nameLocked(p)) return `${p.name} ${nameLocked(p)}, so they cannot be moved.`;
  if (p.role === 'next-of-kin') return `${p.name} is the next of kin. Make someone else the next of kin first.`;
  return '';
}

/**
 * Why a name on a family list may no longer be changed by one admin (2.17.0), or '': the person died, has a support request, or
 * had one not accepted (because the names did not match, or since 2.55.6 for any other reason). Otherwise a family could change
 * the list to fit a certificate.
 * For the main member: { deceasedAt: mainDeceasedAt, requestNo: mainRequestNo, nameRejectedNo: mainNameRejectedNo, rejectedNo: mainRejectedNo }.
 */
export function nameLocked(p) {
  if (p.deceasedAt) return 'has passed away';
  if (p.requestNo) return `has a support request (${p.requestNo})`;
  if (p.nameRejectedNo) return `had a support request not accepted because the names did not match (${p.nameRejectedNo})`;
  if (p.rejectedNo) return `had a support request that was not approved (${p.rejectedNo})`;
  return '';
}
/**
 * A name fix that needs two full admins (2.17.0): the first full admin sends it as a family change (kind 'fix'); a different full
 * admin approves it in To do, Family changes (decideApproval). Both are logged, and the change is kept on the person
 * (previousName, fixedAt), so a support request shows it (checks.renamedShortlyBefore, also after the death).
 * fix: { personId ('main' for the main member), from, name, surname (main member only), relationship, role, why }.
 */
export async function protectedFix(sid, bp, admin, fix) {
  if (admin.role !== 'full') throw new HttpsError('permission-denied', `This name can only be changed by two full admins: the person ${fix.why}.`);
  const m = (await db().doc(`societies/${sid}/members/${bp}`).get()).data();
  if (!m) fail('Member not found.');
  const ref = db().collection(`societies/${sid}/approvals`).doc();
  const full = fix.surname != null ? `${fix.name} ${fix.surname}` : fix.name;
  await ref.set({ id: ref.id, bp, member: `${m.name} ${m.surname}`.trim(), kind: 'fix', personId: fix.personId, from: fix.from, why: fix.why,
    person: { name: full, ...(fix.surname != null ? { first: fix.name, surname: fix.surname } : {}), relationship: fix.relationship || '', role: fix.role || '' },
    keyedBy: `Admin: ${admin.name}`, keyedByEmail: admin.email, status: 'waiting', submittedAt: FieldValue.serverTimestamp() });
  await log(sid, admin, 'Asked to fix a protected name', `${bp}: ${fix.from} -> ${full} (the person ${fix.why}). A different full admin must approve it.`);
  return { ok: true, approvalId: ref.id, second: true, note: `The person ${fix.why}, so a different full admin must approve this name change (To do, Family changes).` };
}

/** What is kept when the main member's name changes: the name before, and the first one (waiting.firstListed). */
export function mainRenamed(m) {
  const name = `${m.name} ${m.surname}`;
  return { previousName: name, mainOriginalName: waiting.firstListed({ name, previousName: m.previousName, originalName: m.mainOriginalName }) };
}
/** Approve or reject a family change. Whoever keyed it in cannot approve it. */
export const adminDecideApproval = onCall(async (req) => {
  const { sid, id, ids, approve } = req.data || {};
  const { admin } = await asAdmin(req, sid);
  // 2.56.1 (item 9 of the admin review): one change is rejected with why (the page offers a short list). Kept on the change and in
  // the log, so the admin who keyed it in reads why. Approving is unchanged (and many at once is only for approving).
  const why = String((req.data || {}).reason || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!approve && !Array.isArray(ids) && why.length < 3) fail('Say why it is rejected (the admin who keyed it in sees it).');
  if (Array.isArray(ids)) {
    // Many at once: every item keeps all the single-item checks. Items that fail are skipped (with the reason); the rest are applied.
    const list = [...new Set(ids.map((x) => String(x || '')).filter(Boolean))];
    if (!list.length) fail('Nothing to approve.');
    if (list.length > 30) fail('Please do 30 or fewer at a time.');
    const results = [];
    for (const one of list) {
      try { await decideApproval(sid, admin, one, approve, why); results.push({ id: one, ok: true }); }
      catch (e) { results.push({ id: one, ok: false, reason: String((e && e.message) || 'Not saved.') }); }
    }
    const done = results.filter((r) => r.ok).length;
    return { ok: true, results, done, skipped: results.length - done };
  }
  await decideApproval(sid, admin, id, approve, why);
  return { ok: true };
});

/**
 * The limit of 2 again when an addition is approved (2.21.0): the list may have changed since it was sent. Over the limit without a
 * reason (sent while it was still within), it is not approved; with one, only a full admin approves it.
 */
export function limitAtApproval(society, m, a, admin) {
  const start = waiting.waitOn(society);
  if (!start || a.firstList || waiting.firstListOf(m)) return;
  if (!waiting.pendingCounts(a, start, Date.now(), waiting.firstListEnd(m))) return;
  const n = waiting.newThisYear(m, start) + 1;
  if (n <= waiting.MAX_NEW) return;
  if (!a.overLimit) fail(`${a.person.name} would now be new person number ${n} for ${m.bp} in 12 months (the limit is ${waiting.MAX_NEW}). Reject this one: a full admin can send it again with a written reason. Nothing was approved.`);
  if (admin.role !== 'full') fail(`${a.person.name} is over the limit of ${waiting.MAX_NEW} new people in 12 months, so only a full admin can approve it (the second of two full admins).`);
}
/** A new entry from an approved addition, with its trail: who keyed it in, who approved it, the approval, and a baby's date of birth. */
function newEntry(a, admin, extra = {}) {
  const p = a.person || {};
  return { id: crypto.randomUUID().slice(0, 8), name: p.name, relationship: p.relationship, role: 'dependent', ...(p.born ? { born: p.born } : {}), ...(p.bornSeen === true ? { bornSeen: true } : {}),
    // 2.21.1: when and how the member asked, as keyed in. Not verified: it counts only once a super admin verified it.
    ...(waiting.isDay(p.askedOn) ? { askedOn: p.askedOn, askedHow: p.askedHow || '', ...(p.askedProof ? { askedProof: p.askedProof } : {}) } : {}),
    ...(a.firstList ? { firstList: true } : {}), ...(a.overLimit ? { overLimit: a.overLimit } : {}), addedAt: new Date(), keyedBy: a.keyedBy || '', approvedBy: admin.name, approval: a.id, ...extra };
}

async function decideApproval(sid, admin, id, approve, why = '') {
  const aRef = db().doc(`societies/${sid}/approvals/${id}`);
  const a0 = await aRef.get();
  if (!a0.exists) fail('Not found. It may have been dealt with already.');
  const bp = a0.data().bp;
  if (approve) notOwnBp(admin, bp, 'a change to its family list'); // 2.29.0
  const society = (await db().doc(`societies/${sid}`).get()).data() || {};
  if (a0.data().kind === 'move' && approve) return decideMove(sid, admin, aRef, a0.data(), society);
  const others = approve && ['add', 'replace', 'correct', undefined].includes(a0.data().kind) ? await otherLists(sid, society) : null;
  await withMember(sid, bp, async (m, tx) => {
    const a = (await tx.get(aRef)).data();
    if (a.status !== 'waiting') fail('Another admin already dealt with this.');
    if (approve && a.keyedByEmail && rules.sameAdmin(admin.email, a.keyedByEmail)) fail('You keyed this in yourself. A different admin must approve it.');
    if (approve && a.kind === 'fix' && admin.role !== 'full') fail('Only a full admin can approve this name change (the second of two full admins).');
    if (approve && a.kind === 'merge' && admin.role !== 'full') fail('Only a full admin can approve a merge (the second of two full admins).');
    if (approve && ['correct', 'putback'].includes(a.kind) && admin.role !== 'full') fail(`Only a full admin can approve ${a.kind === 'correct' ? 'a correction' : 'putting a person back'} (a different one from who asked).`);
    // Nobody is added or changed while the member has left; a protected name still can be (a death from before may be reported).
    if (approve && m.status === 'left' && a.kind !== 'fix') fail(`${bp} has left, so their family list is not changed. Reject this one, or bring the member back first. Nothing was approved.`);
    tx.update(aRef, { status: approve ? 'approved' : 'rejected', decidedBy: admin.name, decidedAt: FieldValue.serverTimestamp(), ...(!approve && why ? { rejectedWhy: why } : {}) });
    if (approve && (a.kind === 'add' || !a.kind)) {
      const live = (m.family || []).filter((p) => !p.deceasedAt);
      if (live.length >= 14) fail(`${bp}'s family list is full (14 people), so ${a.person ? a.person.name : 'this person'} cannot be added. Remove someone from the list first (full admins: open the member, then Remove), then approve again. Nothing was approved.`);
      // 2.19.0: one entry per person. A change sent before it (or a second one for the same person) is not approved.
      const twice = sameOnList(a.person.name, live);
      if (twice) fail(`${adminTwiceText(a.person.name, bp, twice)} Reject this one. Nothing was approved.`);
      limitAtApproval(society, m, a, admin);
      const role = a.person.role === 'next-of-kin' && !live.some((p) => p.role === 'next-of-kin') ? 'next-of-kin' : 'dependent';
      const e = newEntry(a, admin, { role, ...(a.person.cell ? { cell: a.person.cell } : {}) });
      m.family = (m.family || []).concat([{ ...e, ...alsoOnFor(others, e, bp) }]);
    }
    if (approve && a.kind === 'replace') {
      // 2.21.0: a different person in the place of one listed (not a spelling fix): the old entry leaves the list, the new person is
      // added with today's date, so the waiting period starts again. The next of kin's role stays; their cellphone does not.
      const p = (m.family || []).find((x) => x.id === a.personId);
      if (!p) fail('That person is no longer on the list.');
      if (p.name !== a.from) fail(`The name was changed meanwhile (it is now ${p.name}). Reject this one and ask again.`);
      if (nameLocked(p)) fail(`${p.name} ${nameLocked(p)}, so they cannot be replaced. Nothing was approved.`);
      const twice = sameOnList(a.person.name, m.family, [], p.id);
      if (twice) fail(`${adminTwiceText(a.person.name, bp, twice)} Nothing was approved.`);
      limitAtApproval(society, m, a, admin);
      const at = new Date(), by = `${String(a.keyedBy || '').replace(/^Admin: /, '')} and ${admin.name}`;
      const role = p.role === 'next-of-kin' ? 'next-of-kin' : 'dependent';
      const e = newEntry(a, admin, { role, relationship: a.person.relationship || p.relationship || '', replaced: { id: p.id, name: p.name, addedAt: p.addedAt || null } });
      m.family = m.family.filter((x) => x.id !== p.id).concat([{ ...e, ...alsoOnFor(others, e, bp) }]);
      m.removed = (m.removed || []).concat([{ ...p, removedAt: at, removedBy: by, reason: `Replaced by ${a.person.name} (a different person, not a spelling fix)${a.reason ? ': ' + a.reason : ''}`.slice(0, 300) }]).slice(-50);
      log(sid, admin, 'Approved a new person in place of another', `${bp}: ${p.name} -> ${a.person.name}. On the list from today (new date). Asked by ${String(a.keyedBy || '').replace(/^Admin: /, '')}.`, tx);
      return;
    }
    if (approve && a.kind === 'fix') {
      // The second full admin's yes to a protected name fix (2.17.0). Kept on the person like any fix (checks.renamedShortlyBefore).
      const stamp = { fixedAt: new Date(), fixedBy: `${String(a.keyedBy || '').replace(/^Admin: /, '')} and ${admin.name}` };
      if (a.personId === 'main') {
        if (`${m.name} ${m.surname}` !== a.from) fail(`The name was changed meanwhile (it is now ${m.name} ${m.surname}). Ask again.`);
        Object.assign(m, mainRenamed(m), { name: a.person.first, surname: a.person.surname, mainFixedAt: stamp.fixedAt, mainFixedBy: stamp.fixedBy });
      } else {
        const p = (m.family || []).find((x) => x.id === a.personId);
        if (!p) fail('That person is no longer on the list.');
        if (p.name !== a.from) fail(`The name was changed meanwhile (it is now ${p.name}). Ask again.`);
        const twice = sameOnList(a.person.name, m.family, [], p.id);
        if (twice) fail(`${adminTwiceText(a.person.name, bp, twice)} Nothing was approved.`);
        Object.assign(p, { originalName: waiting.firstListed(p), previousName: p.name, name: a.person.name, ...stamp });
      }
    }
    if (approve && a.kind === 'correct') {
      const p = (m.family || []).find((x) => x.id === a.personId);
      if (!p) fail('That person is no longer on the list.');
      if (nameLocked(p)) fail(`${p.name} ${nameLocked(p)}, so their details cannot be corrected. Nothing was approved.`);
      if (p.name !== a.from || detailsText(p) !== detailsText(a.was || {})) fail('This person was changed meanwhile. Reject this one and ask again.');
      const { relationship, born, bornSeen } = a.person;
      delete p.born; delete p.bornSeen;
      Object.assign(p, { relationship, ...(born ? { born } : {}), ...(bornSeen ? { bornSeen } : {}), correctedAt: new Date(), correctedBy: `${String(a.keyedBy || '').replace(/^Admin: /, '')} and ${admin.name}`, correctedWas: a.was });
      // Another date of birth can make this the same person as someone on another list: marked, as when a person is added.
      if (others && !p.alsoOn && waiting.dayOf(p.addedAt) >= waiting.waitOn(society)) Object.assign(p, alsoOnFor(others, p, bp));
      log(sid, admin, "Corrected a person's details", `${bp}: ${p.name}. Was: ${detailsText(a.was)}. Now: ${detailsText(p)}. Asked by ${String(a.keyedBy || '').replace(/^Admin: /, '')}, approved by ${admin.name}.`, tx);
      return;
    }
    if (approve && a.kind === 'putback') {
      const p = lastRemoved(m, a.personId), no = putBackBlock(m, p);
      if (no) fail(`${no} Nothing was approved.`);
      const by = `${String(a.keyedBy || '').replace(/^Admin: /, '')} and ${admin.name}`, e = putBackEntry(m, p, by, new Date());
      m.family = (m.family || []).concat([e]);
      m.removed = m.removed.filter((x) => x !== p);
      log(sid, admin, 'Put a person back on the list', `${bp}: ${p.name}, on the list since ${waiting.dayOf(p.addedAt) || 'no date'}, taken off on ${waiting.dayOf(p.removedAt) || 'no date'} (${p.reason || 'no reason'}). Why: ${a.reason}. Asked by ${String(a.keyedBy || '').replace(/^Admin: /, '')}, approved by ${admin.name}.`, tx);
      return;
    }
    if (approve && a.kind === 'merge') {
      // The second full admin's yes (2.19.0). Everything is checked again: the list may have changed since the ask.
      const why = mergeBlock(m, a.keepId, a.personId);
      if (why) fail(why);
      const nok = m.family.find((p) => p.id === a.keepId), dep = m.family.find((p) => p.id === a.personId);
      if ((nok.relationship || '') !== ((a.keep || {}).relationship || '') || (dep.relationship || '') !== ((a.drop || {}).relationship || '')) fail('A relationship was changed meanwhile. Reject this one and ask again.');
      const by = `${String(a.keyedBy || '').replace(/^Admin: /, '')} and ${admin.name}`;
      const r = applyMerge(m, a.keepId, a.personId, { by, relationship: a.person.relationship });
      const day = (v) => { const t = rules.toMs(v); return t ? new Date(t + 2 * 36e5).toISOString().slice(0, 10) : 'no date'; };
      log(sid, admin, 'Merged a person listed twice', `${bp}: ${r.kept.name} is one entry now, the next of kin (${r.kept.relationship || 'no relationship'}, on the list since ${day(r.kept.addedAt)}${r.earlier ? ', the earlier date of the dependant entry' : ''}). The dependant entry was removed. Asked by ${String(a.keyedBy || '').replace(/^Admin: /, '')}, approved by ${admin.name}.`, tx);
      return;
    }
    log(sid, admin, approve ? 'Approved family change' : 'Rejected family change', `${bp}: ${a.person ? a.person.name : ''}${!approve && why ? `: ${why}` : ''}`, tx);
  });
}

/**
 * The second full admin's yes to moving a baby to a parent's list (2.21.0, askMove). Everything is checked again, both lists change
 * in one step, and the entry on the parent's list keeps where it came from (movedFrom), so support never starts later than it would
 * have on the first list.
 */
async function decideMove(sid, admin, aRef, a0, society = {}) {
  if (admin.role !== 'full') fail('Only a full admin can approve moving a person to another list (the second of two full admins).');
  if (a0.keyedByEmail && rules.sameAdmin(admin.email, a0.keyedByEmail)) fail('You keyed this in yourself. A different admin must approve it.');
  const others = await otherLists(sid, society);
  await withTwoMembers(sid, a0.bp, a0.toBp, async (m, t, tx) => {
    const a = (await tx.get(aRef)).data();
    if (a.status !== 'waiting') fail('Another admin already dealt with this.');
    if (m.status === 'left') fail(`${a.bp} has left, so their family list is not changed. Reject this one, or bring the member back first. Nothing was approved.`);
    if (t.status === 'left') fail(`${a.toBp} has left, so the baby cannot be moved to their list. Reject this one.`);
    const p = (m.family || []).find((x) => x.id === a.personId);
    if (!p) fail('That person is no longer on the list.');
    if (p.name !== a.from) fail(`The name was changed meanwhile (it is now ${p.name}). Reject this one and ask again.`);
    const why = moveBlock(p);
    if (why) fail(`${why} Nothing was approved.`);
    const tLive = (t.family || []).filter((x) => !x.deceasedAt);
    if (tLive.length >= 14) fail(`${a.toBp}'s family list is full (14 people). Nothing was approved.`);
    const twice = sameOnList(p.name, tLive);
    if (twice) fail(`${adminTwiceText(p.name, a.toBp, twice)} Nothing was approved.`);
    tx.update(aRef, { status: 'approved', decidedBy: admin.name, decidedAt: FieldValue.serverTimestamp() });
    const at = new Date(), by = `${String(a.keyedBy || '').replace(/^Admin: /, '')} and ${admin.name}`;
    const was = { bp: a.bp, id: p.id, addedAt: p.addedAt || null, relationship: p.relationship || '', ...(p.born ? { born: p.born } : {}), ...(p.bornSeen === true ? { bornSeen: true } : {}), ...(p.backAt ? { backAt: p.backAt } : {}), ...(p.movedFrom ? { movedFrom: p.movedFrom } : {}) };
    m.family = m.family.filter((x) => x.id !== p.id);
    // The owner (13 December): the move gives the first member's place back (moved: not counted in their limit of 2). The reason
    // does not name the parent's BP number: members read their own list (the log and the approval keep it).
    m.removed = (m.removed || []).concat([{ ...p, removedAt: at, removedBy: by, moved: true, reason: "Moved to a parent's family list" }]).slice(-50);
    const e = newEntry(a, admin, { movedFrom: was });
    t.family = (t.family || []).concat([{ ...e, ...alsoOnFor(others, e, a.toBp, `${a.bp}:${p.id}`) }]);
    log(sid, admin, "Moved a person to a parent's family list", `${p.name}: ${a.bp} -> ${a.toBp} (${a.person.relationship}, born ${a.person.born}). Asked by ${String(a.keyedBy || '').replace(/^Admin: /, '')}, approved by ${admin.name}.`, tx);
  });
}

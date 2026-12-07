// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin actions for family lists.
import * as codes from './codes.js';
import * as rules from './rules.js';
import { FieldValue } from './store.js';
import { onCall, HttpsError, fail, db } from './core.js';
import { asAdmin, log, withMember } from './adminauth.js';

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

async function queueAddPerson(sid, bp, person, keyedBy, keyedByEmail) {
  const { name, surname, relationship, role, cell } = cleanPerson(person);
  const m = (await db().doc(`societies/${sid}/members/${bp}`).get()).data();
  if (!m || m.status === 'left') fail('Member not found.');
  const live = (m.family || []).filter((p) => !p.deceasedAt);
  if (live.length >= 14) fail('This family list is full (14 people).');
  if (role === 'next-of-kin' && live.some((p) => p.role === 'next-of-kin')) fail('There is already a next of kin. Ask an admin to change it.');
  const ref = db().collection(`societies/${sid}/approvals`).doc();
  await ref.set({ id: ref.id, bp, member: `${m.name} ${m.surname}`.trim(), kind: 'add', person: { name: `${name} ${surname}`, relationship, role, ...(cell ? { cell } : {}) },
    keyedBy, keyedByEmail: keyedByEmail || '', status: 'waiting', submittedAt: FieldValue.serverTimestamp() });
  return ref.id;
}

/** An admin keys in several people for one member at once. Everything is checked first, so either all are sent or none. */
async function queueAddMany(sid, bp, persons, keyedBy, keyedByEmail) {
  if (!Array.isArray(persons) || !persons.length) fail('Add at least one person.');
  if (persons.length > 14) fail('A family list holds at most 14 people.');
  const clean = persons.map(cleanPerson);
  const m = (await db().doc(`societies/${sid}/members/${bp}`).get()).data();
  if (!m || m.status === 'left') fail('Member not found.');
  const live = (m.family || []).filter((p) => !p.deceasedAt);
  const waiting = (await db().collection(`societies/${sid}/approvals`).where('bp', '==', bp).where('status', '==', 'waiting').get()).docs.map((d) => d.data()).filter((a) => a.kind === 'add');
  if (live.length + waiting.length + clean.length > 14) fail(`The list holds ${live.length} people${waiting.length ? ` with ${waiting.length} more waiting for approval` : ''}, so only ${Math.max(0, 14 - live.length - waiting.length)} more can be added. Nothing was sent.`);
  const noks = clean.filter((p) => p.role === 'next-of-kin').length;
  if (noks > 1) fail('Only one person can be the next of kin. Nothing was sent.');
  if (noks && (live.some((p) => p.role === 'next-of-kin') || waiting.some((a) => (a.person || {}).role === 'next-of-kin'))) fail('There is already a next of kin. Nothing was sent.');
  const ids = [];
  for (const p of clean) {
    const ref = db().collection(`societies/${sid}/approvals`).doc();
    await ref.set({ id: ref.id, bp, member: `${m.name} ${m.surname}`.trim(), kind: 'add', person: { name: `${p.name} ${p.surname}`, relationship: p.relationship, role: p.role, ...(p.cell ? { cell: p.cell } : {}) },
      keyedBy, keyedByEmail: keyedByEmail || '', status: 'waiting', submittedAt: FieldValue.serverTimestamp() });
    ids.push(ref.id);
  }
  return ids;
}

/** After the society's lock time only admins can change family lists (members cannot add, swap or change next of kin). */
export async function assertNotLocked(sid, now = Date.now()) {
  const soc = (await db().doc(`societies/${sid}`).get()).data() || {};
  const at = rules.toMs(soc.familyLockAt);
  if (at && now >= at) fail('Family lists are now closed, so members can no longer add or change people. Please speak to an admin and they will do it for you.');
  return { soc, at };
}

export const memberRequestAddPerson = onCall(async (req) => {
  const t = req.auth && req.auth.token;
  if (!t || t.role !== 'member') throw new HttpsError('unauthenticated', 'Please sign in again.');
  await assertNotLocked(t.sid);
  const id = await queueAddPerson(t.sid, t.bp, req.data || {}, 'Member', '');
  return { ok: true, id };
});

export const adminFamily = onCall(async (req) => {
  const { sid, bp, op, personId, person, persons, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid);
  const B = codes.normBp(bp);
  if (op === 'addMany') {
    const ids = await queueAddMany(sid, B, persons, `Admin: ${admin.name}`, admin.email);
    await log(sid, admin, 'Keyed in family changes', `${B} add ${ids.length} people`);
    return { ok: true, count: ids.length, ids, note: `${ids.length} ${ids.length === 1 ? 'person' : 'people'} sent for approval by a different admin.` };
  }
  if (op === 'add') {
    const id = await queueAddPerson(sid, B, person || {}, `Admin: ${admin.name}`, admin.email);
    await log(sid, admin, 'Keyed in family change', `${B} add ${(person || {}).name || ''}`);
    return { ok: true, approvalId: id, note: 'Sent for approval by a different admin.' };
  }
  if (op === 'fix') {
    const name = String((person || {}).name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (name.length < 3) fail('Please enter the full name.');
    await withMember(sid, B, async (m, tx) => {
      const p = (m.family || []).find((x) => x.id === personId); if (!p) fail('Person not found.');
      log(sid, admin, 'Fixed spelling', `${B}: ${p.name} -> ${name}`, tx);
      // Kept on the person: a name changed shortly before a death gets a ✗ on the support request (checks.renamedShortlyBefore).
      if (name !== p.name) Object.assign(p, { previousName: p.name, fixedAt: new Date(), fixedBy: admin.name });
      p.name = name;
      if ((person || {}).relationship) p.relationship = String(person.relationship).slice(0, 40);
    });
    return { ok: true };
  }
  if (op === 'cell') {
    // The next of kin's cellphone, the same rule as "Fix spelling": a correction, so no second admin is needed.
    const cell = codes.normCell((person || {}).cell);
    if (!cell) fail('Please enter a valid cellphone number, for example 082 123 4567.');
    await withMember(sid, B, async (m, tx) => {
      const p = (m.family || []).find((x) => x.id === personId); if (!p) fail('Person not found.');
      if (p.role !== 'next-of-kin') fail('Only the next of kin has a cellphone number.');
      log(sid, admin, 'Changed next of kin cellphone', `${B}: ${p.name}`, tx);
      p.cell = cell;
    });
    return { ok: true };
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
    await withMember(sid, B, async (m, tx) => {
      const p = (m.family || []).find((x) => x.id === personId); if (!p) fail('Person not found.');
      m.family.forEach((x) => { if (x.role === 'next-of-kin') x.role = 'dependent'; });
      p.role = 'next-of-kin';
      log(sid, admin, 'Changed next of kin', `${B}: ${p.name}`, tx);
    });
    return { ok: true };
  }
  fail('Unknown change.');
});

/** Approve or reject a family change. Whoever keyed it in cannot approve it. */
export const adminDecideApproval = onCall(async (req) => {
  const { sid, id, ids, approve } = req.data || {};
  const { admin } = await asAdmin(req, sid);
  if (Array.isArray(ids)) {
    // Many at once: every item keeps all the single-item checks. Items that fail are skipped (with the reason); the rest are applied.
    const list = [...new Set(ids.map((x) => String(x || '')).filter(Boolean))];
    if (!list.length) fail('Nothing to approve.');
    if (list.length > 30) fail('Please do 30 or fewer at a time.');
    const results = [];
    for (const one of list) {
      try { await decideApproval(sid, admin, one, approve); results.push({ id: one, ok: true }); }
      catch (e) { results.push({ id: one, ok: false, reason: String((e && e.message) || 'Not saved.') }); }
    }
    const done = results.filter((r) => r.ok).length;
    return { ok: true, results, done, skipped: results.length - done };
  }
  await decideApproval(sid, admin, id, approve);
  return { ok: true };
});

async function decideApproval(sid, admin, id, approve) {
  const aRef = db().doc(`societies/${sid}/approvals/${id}`);
  const a0 = await aRef.get();
  if (!a0.exists) fail('Not found. It may have been dealt with already.');
  const bp = a0.data().bp;
  await withMember(sid, bp, async (m, tx) => {
    const a = (await tx.get(aRef)).data();
    if (a.status !== 'waiting') fail('Another admin already dealt with this.');
    if (approve && a.keyedByEmail && rules.sameAdmin(admin.email, a.keyedByEmail)) fail('You keyed this in yourself. A different admin must approve it.');
    tx.update(aRef, { status: approve ? 'approved' : 'rejected', decidedBy: admin.name, decidedAt: FieldValue.serverTimestamp() });
    if (approve && a.kind === 'add') {
      const live = (m.family || []).filter((p) => !p.deceasedAt);
      if (live.length >= 14) fail(`${bp}'s family list is full (14 people), so ${a.person ? a.person.name : 'this person'} cannot be added. Remove someone from the list first (full admins: open the member, then Remove), then approve again. Nothing was approved.`);
      const role = a.person.role === 'next-of-kin' && !live.some((p) => p.role === 'next-of-kin') ? 'next-of-kin' : 'dependent';
      m.family = (m.family || []).concat([{ id: crypto.randomUUID().slice(0, 8), name: a.person.name, relationship: a.person.relationship, role, ...(a.person.cell ? { cell: a.person.cell } : {}), addedAt: new Date() }]);
    }
    log(sid, admin, approve ? 'Approved family change' : 'Rejected family change', `${bp}: ${a.person ? a.person.name : ''}`, tx);
  });
}

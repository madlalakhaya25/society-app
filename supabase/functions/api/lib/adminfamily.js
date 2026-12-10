// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin actions for family lists.
import * as codes from './codes.js';
import * as rules from './rules.js';
import { FieldValue } from './store.js';
import { onCall, HttpsError, fail, db } from './core.js';
import { asAdmin, log, withMember } from './adminauth.js';
import { firstTwice, sameOnList, refuseMember, adminTwiceText, mergeBlock, applyMerge } from './twice.js';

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
  // 2.19.0: one entry per person, also against the people waiting for approval (a member's words are translated).
  const waiting = (await db().collection(`societies/${sid}/approvals`).where('bp', '==', bp).where('status', '==', 'waiting').get()).docs.map((d) => d.data());
  const twice = firstTwice([`${name} ${surname}`], live, waiting);
  if (twice) { if (keyedBy === 'Member') refuseMember(twice.name, twice.found); fail(`${adminTwiceText(twice.name, bp, twice.found)} Nothing was sent.`); }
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
  const twice = firstTwice(clean.map((p) => `${p.name} ${p.surname}`), live, waiting);
  if (twice) fail(`${adminTwiceText(twice.name, bp, twice.found)} Nothing was sent.`);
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
    // 2.17.0: the name of a person who died, who has a support request, or whose request was not accepted because the names did
    // not match, is what the certificate is checked against. It changes only with two full admins (protectedFix).
    const p0 = ((await db().doc(`societies/${sid}/members/${B}`).get()).data()?.family || []).find((x) => x.id === personId);
    if (p0 && nameLocked(p0)) return protectedFix(sid, B, admin, { personId, from: p0.name, name, relationship: p0.relationship, role: p0.role, why: nameLocked(p0) });
    await withMember(sid, B, async (m, tx) => {
      const p = (m.family || []).find((x) => x.id === personId); if (!p) fail('Person not found.');
      if (nameLocked(p)) fail('This name can now only be changed by two full admins. Open To do again.');
      const twice = sameOnList(name, m.family, [], p.id);
      if (twice) fail(`${adminTwiceText(name, B, twice)} The name was not changed.`);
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
  if (op === 'merge') return askMerge(sid, B, admin, req.data || {});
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

/**
 * Why a name on a family list may no longer be changed by one admin (2.17.0), or '': the person died, has a support request, or
 * had one not accepted because the names did not match. Otherwise a family could change the list to fit a certificate.
 * For the main member: { deceasedAt: mainDeceasedAt, requestNo: mainRequestNo, nameRejectedNo: mainNameRejectedNo }.
 */
export function nameLocked(p) {
  if (p.deceasedAt) return 'has passed away';
  if (p.requestNo) return `has a support request (${p.requestNo})`;
  if (p.nameRejectedNo) return `had a support request not accepted because the names did not match (${p.nameRejectedNo})`;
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
    if (approve && a.kind === 'fix' && admin.role !== 'full') fail('Only a full admin can approve this name change (the second of two full admins).');
    if (approve && a.kind === 'merge' && admin.role !== 'full') fail('Only a full admin can approve a merge (the second of two full admins).');
    tx.update(aRef, { status: approve ? 'approved' : 'rejected', decidedBy: admin.name, decidedAt: FieldValue.serverTimestamp() });
    if (approve && a.kind === 'add') {
      const live = (m.family || []).filter((p) => !p.deceasedAt);
      if (live.length >= 14) fail(`${bp}'s family list is full (14 people), so ${a.person ? a.person.name : 'this person'} cannot be added. Remove someone from the list first (full admins: open the member, then Remove), then approve again. Nothing was approved.`);
      // 2.19.0: one entry per person. A change sent before it (or a second one for the same person) is not approved.
      const twice = sameOnList(a.person.name, live);
      if (twice) fail(`${adminTwiceText(a.person.name, bp, twice)} Reject this one. Nothing was approved.`);
      const role = a.person.role === 'next-of-kin' && !live.some((p) => p.role === 'next-of-kin') ? 'next-of-kin' : 'dependent';
      m.family = (m.family || []).concat([{ id: crypto.randomUUID().slice(0, 8), name: a.person.name, relationship: a.person.relationship, role, ...(a.person.cell ? { cell: a.person.cell } : {}), addedAt: new Date() }]);
    }
    if (approve && a.kind === 'fix') {
      // The second full admin's yes to a protected name fix (2.17.0). Kept on the person like any fix (checks.renamedShortlyBefore).
      const stamp = { fixedAt: new Date(), fixedBy: `${String(a.keyedBy || '').replace(/^Admin: /, '')} and ${admin.name}` };
      if (a.personId === 'main') {
        if (`${m.name} ${m.surname}` !== a.from) fail(`The name was changed meanwhile (it is now ${m.name} ${m.surname}). Ask again.`);
        Object.assign(m, { previousName: a.from, name: a.person.first, surname: a.person.surname, mainFixedAt: stamp.fixedAt, mainFixedBy: stamp.fixedBy });
      } else {
        const p = (m.family || []).find((x) => x.id === a.personId);
        if (!p) fail('That person is no longer on the list.');
        if (p.name !== a.from) fail(`The name was changed meanwhile (it is now ${p.name}). Ask again.`);
        const twice = sameOnList(a.person.name, m.family, [], p.id);
        if (twice) fail(`${adminTwiceText(a.person.name, bp, twice)} Nothing was approved.`);
        Object.assign(p, { previousName: p.name, name: a.person.name, ...stamp });
      }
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
    log(sid, admin, approve ? 'Approved family change' : 'Rejected family change', `${bp}: ${a.person ? a.person.name : ''}`, tx);
  });
}

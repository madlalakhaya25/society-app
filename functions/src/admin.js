// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin actions. Every change is checked against the society's rules here, logged, and kept in step
// with the roster. Admins are identified by their Google account email.
'use strict';
const crypto = require('crypto');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { getStorage } = require('firebase-admin/storage');
const codes = require('./codes');
const rules = require('./rules');
const roster = require('./roster');

const CODE_PEPPER = defineSecret('CODE_PEPPER');
const db = () => getFirestore();
const fail = (msg) => { throw new HttpsError('failed-precondition', msg); };
const SID_RE = /^[a-z0-9-]{3,40}$/;
const REQUEST_STATUSES = ['pending', 'approved', 'paid', 'rejected', 'disputed'];
const HOUR = 36e5;

/* ---------------- who is calling ---------------- */

/** The calling admin for this society, checked against the admins list on every call. */
async function asAdmin(req, sid, { full = false, popia = true } = {}) {
  const t = req.auth && req.auth.token;
  if (!t || !t.email || t.email_verified === false) throw new HttpsError('unauthenticated', 'Please sign in with your Google account.');
  if (!SID_RE.test(String(sid || ''))) throw new HttpsError('invalid-argument', 'Unknown society.');
  const email = String(t.email).toLowerCase();
  const [a, s] = await db().getAll(db().doc(`societies/${sid}/admins/${email}`), db().doc(`societies/${sid}`));
  if (!a.exists || !['full', 'limited'].includes(a.data().role)) throw new HttpsError('permission-denied', 'You are not an admin for this society.');
  const admin = { email, name: a.data().name || email, role: a.data().role, popia: a.data().popia || null };
  const society = s.data() || {};
  if (full && admin.role !== 'full') throw new HttpsError('permission-denied', 'Only full admins can do this.');
  if (popia && !(admin.popia && admin.popia.version === (society.popiaVersion || '1'))) fail('POPIA');
  return { admin, society };
}

/** Write an entry to the activity log (inside a transaction when one is given). */
function log(sid, admin, action, details, tx) {
  const ref = db().collection(`societies/${sid}/log`).doc();
  const data = { at: FieldValue.serverTimestamp(), admin: admin.name, email: admin.email || '', action, details: String(details || '').slice(0, 500) };
  return tx ? tx.set(ref, data) : ref.set(data);
}

/** Read a member and the roster, let fn change the member, then save both together. */
async function withMember(sid, bp, fn) {
  let missingRoster = false;
  const mRef = db().doc(`societies/${sid}/members/${bp}`);
  const rRef = db().doc(`societies/${sid}/stats/roster`);
  return db().runTransaction(async (tx) => {
    const [m, r] = await Promise.all([tx.get(mRef), tx.get(rRef)]);
    if (!m.exists) fail('Member not found.');
    const member = m.data();
    const out = await fn(member, tx);
    tx.set(mRef, member);
    roster.put(tx, sid, r.data(), member);
    missingRoster = !r.exists;
    return out;
  }).then(async (out) => { if (missingRoster) await roster.rebuild(sid); return out; });
}

async function nextNo(sid, key, prefix) {
  const ref = db().doc(`societies/${sid}/private/counters`);
  return db().runTransaction(async (tx) => {
    const n = ((await tx.get(ref)).data()?.[key] || 0) + 1;
    tx.set(ref, { [key]: n }, { merge: true });
    return prefix + String(n).padStart(4, '0');
  });
}

/* ---------------- sign-in and admin management ---------------- */

/** After Google sign-in: which societies this person administers. Also sets their access token. */
exports.adminActivate = onCall(async (req) => {
  const t = req.auth && req.auth.token;
  if (!t || !t.email || t.email_verified === false) throw new HttpsError('unauthenticated', 'Please sign in with your Google account.');
  const email = String(t.email).toLowerCase();
  const snap = await db().collectionGroup('admins').where('email', '==', email).get();
  const list = [];
  const claims = {};
  for (const d of snap.docs) {
    const sid = d.ref.parent.parent.id, a = d.data();
    if (!['full', 'limited'].includes(a.role)) continue;
    const s = (await db().doc(`societies/${sid}`).get()).data() || {};
    claims[sid] = a.role;
    list.push({ sid, name: s.name || sid, role: a.role, adminName: a.name || '', popiaOk: !!(a.popia && a.popia.version === (s.popiaVersion || '1')), owner: (s.owners || []).includes(email) });
  }
  const user = await getAuth().getUser(req.auth.uid);
  await getAuth().setCustomUserClaims(req.auth.uid, { ...(user.customClaims || {}), admin: claims });
  return { societies: list };
});

exports.adminAcceptPopia = onCall(async (req) => {
  const sid = req.data?.sid;
  const { admin, society } = await asAdmin(req, sid, { popia: false });
  await db().doc(`societies/${sid}/admins/${admin.email}`).update({ popia: { version: society.popiaVersion || '1', acceptedAt: FieldValue.serverTimestamp() } });
  await log(sid, admin, 'Accepted admin privacy rules', '');
  return { ok: true };
});

/** Owners add, change or remove admins. Removing takes effect at once. */
exports.adminSetAdmin = onCall(async (req) => {
  const { sid, email, role, name } = req.data || {};
  const { admin, society } = await asAdmin(req, sid);
  if (!(society.owners || []).includes(admin.email)) throw new HttpsError('permission-denied', 'Only the society owner can manage admins.');
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) fail('Please enter a valid email address.');
  if (e === admin.email && role !== 'full') fail('You cannot remove or limit yourself.');
  const ref = db().doc(`societies/${sid}/admins/${e}`);
  if (!role) {
    await ref.delete();
    await syncClaims(sid, e, null);
    await log(sid, admin, 'Removed admin', e);
  } else {
    if (!['full', 'limited'].includes(role)) fail('Choose full or limited.');
    const clean = String(name || '').trim().slice(0, 40);
    if (!clean) fail('Please enter the admin’s name.');
    await ref.set({ email: e, name: clean, role }, { merge: true });
    await syncClaims(sid, e, role);
    await log(sid, admin, 'Set admin', `${clean} (${e}): ${role}`);
  }
  return { ok: true };
});

/** Keep a person's sign-in token in step with their admin role; removal signs them out everywhere. */
async function syncClaims(sid, email, role) {
  let user;
  try { user = await getAuth().getUserByEmail(email); } catch (e) { return; }
  const admin = { ...((user.customClaims && user.customClaims.admin) || {}) };
  if (role) admin[sid] = role; else delete admin[sid];
  await getAuth().setCustomUserClaims(user.uid, { ...(user.customClaims || {}), admin });
  if (!role) await getAuth().revokeRefreshTokens(user.uid);
}

/* ---------------- payments ---------------- */

/** Confirm or reject a proof of payment. Cash recorded by an admin must be confirmed by a different admin. */
exports.adminDecidePayment = onCall(async (req) => {
  const { sid, no, decision } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!['confirmed', 'rejected'].includes(decision)) fail('Choose Confirm or Reject.');
  const pRef = db().doc(`societies/${sid}/payments/${no}`);
  const p0 = await pRef.get();
  if (!p0.exists) fail('Payment not found.');
  const bp = p0.data().bp;
  let thanks = null;
  await withMember(sid, bp, async (member, tx) => {
    const p = (await tx.get(pRef)).data();
    if (p.status !== 'to-check') fail('Another admin already dealt with this payment.');
    if (decision === 'confirmed' && p.recordedBy === admin.email) fail('You recorded this cash yourself. A different admin must confirm it.');
    tx.update(pRef, { status: decision, decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: FieldValue.serverTimestamp() });
    if (decision === 'confirmed') {
      (p.items || []).forEach((it) => {
        if (it === 'REG') member.regFee = { status: 'paid', paymentNo: p.no, paidAt: new Date() };
        else member.calls = { ...(member.calls || {}), [it]: 'paid' };
      });
      if (member.onHold && (p.items || []).includes(member.onHold.callId)) delete member.onHold;
      thanks = rules.thanksLink(society.name || 'The society', member, p);
    }
    log(sid, admin, decision === 'confirmed' ? 'Payment confirmed' : 'Payment rejected', `${p.no} ${bp} R${p.amount}`, tx);
  });
  return { ok: true, thanks };
});

/** An admin records cash handed to them; another admin confirms it. */
exports.adminRecordCash = onCall(async (req) => {
  const { sid, bp, items, amount, paidOn } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const m = await db().doc(`societies/${sid}/members/${codes.normBp(bp)}`).get();
  if (!m.exists) fail('Member not found.');
  const member = m.data();
  const calls = await db().collection(`societies/${sid}/calls`).where('open', '==', true).get();
  const pend = await db().collection(`societies/${sid}/payments`).where('bp', '==', member.bp).where('status', '==', 'to-check').get();
  const owed = rules.owedItems(society, member, calls.docs.map((d) => ({ id: d.id, ...d.data() })), pend.docs.map((d) => d.data()));
  const open = new Set(owed.map((o) => o.no));
  const its = (items || []).map(String).filter((x) => open.has(x));
  if (!its.length) fail('Choose what the cash was for.');
  const amt = Number(amount);
  if (!(amt > 0 && amt < 100000)) fail('Please check the amount.');
  if (!rules.validPastDate(String(paidOn || ''), 2020)) fail('Please check the date.');
  const due = owed.filter((o) => its.includes(o.no)).reduce((t, o) => t + o.amount, 0);
  const no = await nextNo(sid, 'nextPay', 'P-');
  await db().doc(`societies/${sid}/payments/${no}`).set({
    no, bp: member.bp, member: `${member.name} ${member.surname}`.trim(), items: its, amount: amt, paidOn, method: 'Cash to an admin',
    from: `Admin: ${admin.name}`, recordedBy: admin.email, file: '', checks: amt !== due ? `Amount R${amt} does not match the R${due} due` : '',
    status: 'to-check', receivedAt: FieldValue.serverTimestamp(),
  });
  await log(sid, admin, 'Recorded cash', `${no} ${member.bp} R${amt}`);
  return { payNo: no };
});

/* ---------------- family lists ---------------- */

/** Members or admins ask to add a person; a (different) admin approves. */
async function queueAddPerson(sid, bp, person, keyedBy, keyedByEmail) {
  const name = String(person.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const surname = String(person.surname || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const relationship = String(person.relationship || '').trim().slice(0, 40);
  const role = person.role === 'next-of-kin' ? 'next-of-kin' : 'dependent';
  if (name.length < 2 || surname.length < 2) fail('Please enter the person’s name and surname.');
  if (!relationship) fail('Please choose how this person is related.');
  const m = (await db().doc(`societies/${sid}/members/${bp}`).get()).data();
  if (!m || m.status === 'left') fail('Member not found.');
  const live = (m.family || []).filter((p) => !p.deceasedAt);
  if (live.length >= 14) fail('This family list is full (14 people).');
  if (role === 'next-of-kin' && live.some((p) => p.role === 'next-of-kin')) fail('There is already a next of kin. Ask an admin to change it.');
  const ref = db().collection(`societies/${sid}/approvals`).doc();
  await ref.set({ id: ref.id, bp, member: `${m.name} ${m.surname}`.trim(), kind: 'add', person: { name: `${name} ${surname}`, relationship, role },
    keyedBy, keyedByEmail: keyedByEmail || '', status: 'waiting', submittedAt: FieldValue.serverTimestamp() });
  return ref.id;
}

exports.memberRequestAddPerson = onCall(async (req) => {
  const t = req.auth && req.auth.token;
  if (!t || t.role !== 'member') throw new HttpsError('unauthenticated', 'Please sign in again.');
  const id = await queueAddPerson(t.sid, t.bp, req.data || {}, 'Member', '');
  return { ok: true, id };
});

exports.adminFamily = onCall(async (req) => {
  const { sid, bp, op, personId, person, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid);
  const B = codes.normBp(bp);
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
      p.name = name;
      if ((person || {}).relationship) p.relationship = String(person.relationship).slice(0, 40);
    });
    return { ok: true };
  }
  if (op === 'remove') {
    if (admin.role !== 'full') throw new HttpsError('permission-denied', 'Only full admins can remove a person.');
    if (!String(reason || '').trim()) fail('Please give a reason.');
    await withMember(sid, B, async (m, tx) => {
      const p = (m.family || []).find((x) => x.id === personId); if (!p) fail('Person not found.');
      if (p.requestNo) fail('A person with a support request cannot be removed.');
      m.family = m.family.filter((x) => x.id !== personId);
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
exports.adminDecideApproval = onCall(async (req) => {
  const { sid, id, approve } = req.data || {};
  const { admin } = await asAdmin(req, sid);
  const aRef = db().doc(`societies/${sid}/approvals/${id}`);
  const a0 = await aRef.get();
  if (!a0.exists) fail('Not found. It may have been dealt with already.');
  const bp = a0.data().bp;
  await withMember(sid, bp, async (m, tx) => {
    const a = (await tx.get(aRef)).data();
    if (a.status !== 'waiting') fail('Another admin already dealt with this.');
    if (approve && a.keyedByEmail && a.keyedByEmail === admin.email) fail('You keyed this in yourself. A different admin must approve it.');
    tx.update(aRef, { status: approve ? 'approved' : 'rejected', decidedBy: admin.name, decidedAt: FieldValue.serverTimestamp() });
    if (approve && a.kind === 'add') {
      const live = (m.family || []).filter((p) => !p.deceasedAt);
      if (live.length >= 14) fail('This family list is full (14 people).');
      const role = a.person.role === 'next-of-kin' && !live.some((p) => p.role === 'next-of-kin') ? 'next-of-kin' : 'dependent';
      m.family = (m.family || []).concat([{ id: crypto.randomUUID().slice(0, 8), name: a.person.name, relationship: a.person.relationship, role, addedAt: new Date() }]);
    }
    log(sid, admin, approve ? 'Approved family change' : 'Rejected family change', `${bp}: ${a.person ? a.person.name : ''}`, tx);
  });
  return { ok: true };
});

/* ---------------- support requests and contribution calls ---------------- */

exports.adminUpdateRequest = onCall(async (req) => {
  const { sid, no, status, phoned, idNumber, bankRef, paidTo, note } = req.data || {};
  const { admin, society } = await asAdmin(req, sid);
  if (!REQUEST_STATUSES.includes(status)) fail('Choose a status.');
  const rRef = db().doc(`societies/${sid}/requests/${no}`);
  const r0 = await rRef.get();
  if (!r0.exists) fail('Request not found.');
  const old = r0.data();
  if (status !== old.status && ['approved', 'paid', 'rejected', 'disputed'].includes(status) && admin.role !== 'full') {
    throw new HttpsError('permission-denied', 'Only full admins can approve, pay, reject or dispute a request.');
  }
  const upd = { updatedAt: FieldValue.serverTimestamp() };
  if (note) upd.notes = FieldValue.arrayUnion(`${admin.name}: ${String(note).slice(0, 300)}`);
  if (phoned === true) upd.phoned = true;
  let callId = null;
  if (status === 'approved' && old.status !== 'approved') {
    if (society.supportOpen === false) fail('Support is not open yet.');
    if (!(phoned === true || old.phoned)) fail('Phone the member first, then tick "I phoned".');
    const id = String(idNumber || '').replace(/\D/g, '');
    if (!rules.saIdOk(id)) fail('Type the 13-digit ID number from the death certificate.');
    const idHash = crypto.createHash('sha256').update(`${sid}|${id}`).digest('hex');
    const dup = await db().collection(`societies/${sid}/requests`).where('idHash', '==', idHash).get();
    const clash = dup.docs.map((d) => d.data()).find((x) => x.no !== no && x.status !== 'rejected');
    if (clash) fail(`This ID number was already used on ${clash.no} (${clash.bp}). Check before approving.`);
    Object.assign(upd, { status: 'approved', idHash, idLast4: id.slice(-4), approvedBy: admin.name, approvedByEmail: admin.email, approvedAt: FieldValue.serverTimestamp() });
    callId = await nextNo(sid, 'nextCall', 'L-');
    const now = Date.now();
    await db().doc(`societies/${sid}/calls/${callId}`).set({ id: callId, open: true, person: old.person, requestNo: no, amount: Number(society.levy || 0),
      openedAt: new Date(now), due: new Date(now + 48 * HOUR), openedBy: admin.name });
    upd.callId = callId;
  } else if (status === 'paid' && old.status !== 'paid') {
    if (old.status !== 'approved') fail('Set the request to Approved first. A different admin then marks it Paid.');
    if (old.approvedByEmail === admin.email) fail('You approved this request. A different admin must mark it Paid.');
    if (!String(bankRef || '').trim()) fail('Type the bank payment reference before marking it Paid.');
    Object.assign(upd, { status: 'paid', bankRef: String(bankRef).slice(0, 60), paidTo: String(paidTo || '').slice(0, 80), paidBy: admin.name, paidAt: FieldValue.serverTimestamp() });
  } else if (status !== old.status) {
    upd.status = status;
  }
  await rRef.update(upd);
  if (status === 'approved' && old.status !== 'approved') {
    await withMember(sid, old.bp, async (m) => {
      if (old.personId === 'main') m.mainDeceasedAt = old.dateOfDeath;
      else (m.family || []).forEach((p) => { if (p.id === old.personId) p.deceasedAt = old.dateOfDeath; });
    });
  }
  await log(sid, admin, 'Support request ' + (upd.status || 'note'), `${no} ${old.bp} ${old.person}${callId ? ' · call ' + callId + ' opened' : ''}`);
  return { ok: true, callId };
});

exports.adminCloseCall = onCall(async (req) => {
  const { sid, callId } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const ref = db().doc(`societies/${sid}/calls/${callId}`);
  if (!(await ref.get()).exists) fail('Contribution not found.');
  await ref.update({ open: false, closedAt: FieldValue.serverTimestamp(), closedBy: admin.name });
  await log(sid, admin, 'Closed contribution', callId);
  return { ok: true };
});

/* ---------------- members ---------------- */

function newCode() { return String(crypto.randomInt(0, 10000)).padStart(4, '0'); }

exports.adminAddMember = onCall({ secrets: [CODE_PEPPER] }, async (req) => {
  const { sid, name, surname, cell } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60), s = String(surname || '').replace(/\s+/g, ' ').trim().slice(0, 40), c = codes.normCell(cell);
  if (n.length < 2 || s.length < 2) fail('Please enter the name and surname.');
  if (!c) fail('Please enter a 10-digit cellphone number.');
  const dupe = await db().collection(`societies/${sid}/members`).where('cell', '==', c).get();
  if (dupe.docs.some((d) => d.data().status !== 'left' && rules.similarName(d.data().surname, s))) fail('A member with this cellphone and surname already exists.');
  const code = newCode();
  const rRef = db().doc(`societies/${sid}/stats/roster`);
  const cRef = db().doc(`societies/${sid}/private/counters`);
  let status = 'active', bp = '';
  await db().runTransaction(async (tx) => {
    const r = (await tx.get(rRef)).data();
    // Next free BP number: never reuse or overwrite an existing member, even if the counter is behind.
    let n = ((await tx.get(cRef)).data()?.nextBp || 0) + 1;
    const taken = new Set(((r && r.list) || []).map((e) => e.bp));
    for (;;) {
      bp = 'BP-' + String(n).padStart(4, '0');
      if (!taken.has(bp) && !(await tx.get(db().doc(`societies/${sid}/members/${bp}`))).exists) break;
      n++;
    }
    tx.set(cRef, { nextBp: n }, { merge: true });
    const active = ((r && r.list) || []).filter((e) => e.st === 'active').length;
    status = active < Number(society.maxMembers || 400) ? 'active' : 'waiting';
    const member = { bp, name: n, surname: s, cell: c, status, joinedAt: new Date(), regFee: { status: 'unpaid' }, family: [], calls: {} };
    tx.set(db().doc(`societies/${sid}/members/${bp}`), member);
    tx.set(db().doc(`societies/${sid}/private/codes/members/${bp}`), { hash: codes.hashCode(CODE_PEPPER.value(), sid, bp, code), setAt: new Date() });
    roster.put(tx, sid, r, member);
    log(sid, admin, 'Added member', `${bp} ${n} ${s} (${status})`, tx);
  });
  return { bp, status, code, invite: inviteLink(society, { name: n, cell: c, bp }, code) };
});

function inviteLink(society, m, code) {
  const site = society.memberUrl || '';
  const msg = `Sawubona ${String(m.name).split(' ')[0]}. Welcome to ${society.name || 'the society'}. Your BP number is ${m.bp} and your secret code is ${code}. ` +
    `Use them with your cellphone number${site ? ' at ' + site : ''} to see your family, pay and ask for support. Please keep your code private.`;
  return 'https://wa.me/27' + m.cell.slice(1) + '?text=' + encodeURIComponent(msg);
}

exports.adminMember = onCall({ secrets: [CODE_PEPPER] }, async (req) => {
  const { sid, bp, op, data } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const B = codes.normBp(bp);
  if (op === 'details') {
    const d = data || {};
    const n = String(d.name || '').trim().slice(0, 60), s = String(d.surname || '').trim().slice(0, 40), c = codes.normCell(d.cell);
    if (n.length < 2 || s.length < 2 || !c) fail('Please check the name, surname and cellphone number.');
    await withMember(sid, B, async (m, tx) => {
      log(sid, admin, 'Edited member', `${B}: ${m.name} ${m.surname} ${m.cell} -> ${n} ${s} ${c}`, tx);
      Object.assign(m, { name: n, surname: s, cell: c });
    });
    return { ok: true };
  }
  if (op === 'left') {
    const reason = String((data || {}).reason || '').trim();
    if (!reason) fail('Please give a reason.');
    await withMember(sid, B, async (m, tx) => {
      if (m.status === 'left') fail('Already marked as left.');
      Object.assign(m, { status: 'left', leftAt: new Date(), leftReason: reason.slice(0, 200) });
      log(sid, admin, 'Marked as left', `${B}: ${reason}`, tx);
    });
    return { ok: true };
  }
  if (op === 'code') {
    const code = newCode();
    const m = (await db().doc(`societies/${sid}/members/${B}`).get()).data();
    if (!m) fail('Member not found.');
    await db().doc(`societies/${sid}/private/codes/members/${B}`).set({ hash: codes.hashCode(CODE_PEPPER.value(), sid, B, code), setAt: new Date() });
    await db().doc(`societies/${sid}/private/limits/members/${B}`).set({ fails: [] });
    await log(sid, admin, 'Gave a new secret code', B);
    return { code, invite: inviteLink(society, m, code) };
  }
  if (op === 'activate') {
    await withMember(sid, B, async (m, tx) => {
      if (m.status !== 'waiting') fail('Only waiting-list members can be moved onto the main list.');
      const r = (await tx.get(db().doc(`societies/${sid}/stats/roster`))).data();
      if (((r && r.list) || []).filter((e) => e.st === 'active').length >= Number(society.maxMembers || 400)) fail('The main list is full.');
      m.status = 'active';
      log(sid, admin, 'Moved from waiting list', B, tx);
    });
    return { ok: true };
  }
  fail('Unknown change.');
});

/** Short-lived link to open an uploaded document. Payment slips: full admins only. */
exports.adminFileLink = onCall(async (req) => {
  const { sid, path } = req.data || {};
  const p = String(path || '');
  if (!p.startsWith(`societies/${sid}/`) || p.includes('..')) fail('File not found.');
  const isPay = p.startsWith(`societies/${sid}/payments/`);
  const { admin } = await asAdmin(req, sid, { full: isPay });
  const [url] = await getStorage().bucket().file(p).getSignedUrl({ action: 'read', expires: Date.now() + 10 * 60e3 });
  await log(sid, admin, 'Opened document', p.split('/').slice(2, 4).join(' '));
  return { url };
});

exports.adminRebuildRoster = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const n = await roster.rebuild(sid);
  await log(sid, admin, 'Rebuilt roster', `${n} members`);
  return { ok: true, members: n };
});

/* ---------------- scheduled: 48-hour rule ---------------- */

/** Every 30 minutes: members who have not paid an open contribution after 48 hours go on hold. */
async function applyHolds(sid, now = Date.now()) {
  const calls = (await db().collection(`societies/${sid}/calls`).where('open', '==', true).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  if (!calls.length) return 0;
  const members = (await db().collection(`societies/${sid}/members`).where('status', '==', 'active').get()).docs.map((d) => d.data());
  const due = rules.holdsDue(members.filter((m) => !m.onHold), calls, now);
  let n = 0;
  for (const bp of Object.keys(due)) {
    await withMember(sid, bp, async (m, tx) => {
      if (m.onHold || (m.calls || {})[due[bp]]) return;
      m.onHold = { since: new Date(now), callId: due[bp] };
      log(sid, { name: 'System', email: '' }, 'Support on hold', `${bp}: ${due[bp]} not paid in 48 hours`, tx);
      n++;
    });
  }
  return n;
}
exports.holdCheck = onSchedule({ schedule: 'every 30 minutes', timeZone: 'Africa/Johannesburg' }, async () => {
  const socs = await db().collection('societies').get();
  for (const s of socs.docs) await applyHolds(s.id);
});
exports.adminRunHoldCheck = onCall(async (req) => {
  const { sid } = req.data || {};
  await asAdmin(req, sid, { full: true });
  return { onHold: await applyHolds(sid) };
});


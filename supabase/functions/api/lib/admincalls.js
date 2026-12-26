// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin actions for support requests and contribution calls, and paying open calls from credit.
import { fileDeathRequest, feePaidAt, takeFile, MAX_CERT_BYTES } from './member.js';
import * as codes from './codes.js';
import * as rules from './rules.js';
import { FieldValue } from './store.js';
import { onCall, HttpsError, fail, db, env } from './core.js';
import * as ledger from './ledger.js';
import { asAdmin, REQUEST_STATUSES, withMember, log, notOwnBp } from './adminauth.js';
import { canon, copy } from './same.js';
import { idAge, idBorn, ageNote, addedShortlyBefore, renamedShortlyBefore, listedElsewhere } from './checks.js';
import * as waiting from './waiting.js';
import { idKey, docKey } from './adminmembers.js';
import { callsInTx } from './admindoubles.js';
import { lineRef, readLine, runningUntil, writeCall, openNext, lineNow, leaveLine } from './callline.js';

const SYSTEM = { name: 'System', email: '' };

/* ---------------- support requests and contribution calls ---------------- */

/**
 * 2.21.0: the waiting period is never applied to a request that was approved before (approvedAt, or a contribution call): one set
 * back to Disputed and approved again is not blocked by a rule that started after it was approved (the owner: never reopen, block
 * or undo what was approved, paid or closed). A request never approved is checked like a new one, so a death in the wait is a stop.
 */
export const approvedBefore = (r) => !!(r && (r.approvedAt || r.callId));
/** The society as the checks see it for this request: without the start of the waiting period when it was approved before. */
export const reviewSociety = (society, r) => (approvedBefore(r) ? { ...society, waitFrom: null, approvedBefore: true } : society);

/**
 * 2.55.2: the ways one death certificate number may be stored: B1234567 also as 1234567 (the letter in front left out), and 1234567
 * also with any one letter in front. Two different letters are two certificates. Numbers already stored are not changed.
 */
export function sameCertNos(no) {
  const m = /^([A-Z]?)(\d{5,})$/.exec(String(no || ''));
  if (!m) return [String(no || '')];
  return m[1] ? [m[0], m[2]] : [m[2], ...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', (l) => l + m[2])];
}
/**
 * The same ID number or death certificate number on another claim that was not rejected: never approved twice.
 * 2.29.0: the ID number is kept as a hash with a server secret (idPep, the same as a member's own ID: adminmembers.idKey); requests
 * approved before keep their older hash (idHash, `${sid}|id`). Both are compared: oldHash is this ID's older hash, worked out only
 * to compare and never saved.
 */
async function claimClashes(sid, no, f, oldHash = '') {
  const col = db().collection(`societies/${sid}/requests`);
  const live = (q) => q.docs.map((d) => d.data()).find((x) => x.no !== no && x.status !== 'rejected');
  const byPep = f.idPep ? live(await col.where('idPep', '==', f.idPep).limit(ledger.LEDGER_MAX).get()) : null;
  const old = f.idHash || oldHash;
  const byId = byPep || (old ? live(await col.where('idHash', '==', old).limit(ledger.LEDGER_MAX).get()) : null);
  if (byId) fail(`This ID number was already used on ${byId.no} (${byId.bp}). Check before approving.`);
  const byCert = live(await col.where('certNo', 'in', sameCertNos(f.certNo)).limit(ledger.LEDGER_MAX).get());
  if (byCert) fail(`This death certificate number was already used on ${byCert.no} (${byCert.bp}). Check before approving.`);
}

/** "1 warning", "3 warnings": the admin pages show each warning with a drawn cross (2.14.0), so messages say it in words. */
const warnWords = (n) => `${n} ${n === 1 ? 'warning' : 'warnings'}`;
/** Every ✗ on a claim as things are now (2.7.0): rules.requestReview, the same certificate file, recent additions or name changes, same name elsewhere. */
async function claimWarnings(sid, r, person, review) {
  const w = [...review.warn];
  if (r.certHash) {
    const same = (await db().collection(`societies/${sid}/requests`).where('certHash', '==', r.certHash).limit(20).get()).docs.map((d) => d.data()).filter((x) => x.no !== r.no);
    for (const x of same) w.push(`Same certificate file as ${x.no} (${x.bp}, ${x.person})`);
  }
  if (person.id !== 'main' || person.tookOver) { const t = addedShortlyBefore(person.addedAt, r.dateOfDeath); if (t) w.push(t); }
  const t2 = renamedShortlyBefore(person, r.dateOfDeath); if (t2) w.push(t2);
  const all = (await db().collection(`societies/${sid}/members`).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  w.push(...listedElsewhere(person.name, r.bp, all));
  return [...new Set(w)];
}

/**
 * The names on the death certificate as the admin typed them (2.17.0): surname and first names in their own boxes, as printed. An
 * older page sends one line (certName): its last word is the surname. Returns { surname, names, line } (line: "names surname").
 */
function typedCert({ certSurname, certNames, certName }) {
  const clean = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const one = certSurname == null && certNames == null;
  const words = clean(certName, 100).split(' ').filter(Boolean);
  const surname = one ? (words.length > 1 ? words[words.length - 1] : '') : clean(certSurname, 60);
  const names = one ? words.slice(0, -1).join(' ') : clean(certNames, 80);
  return { surname, names, line: [names, surname].filter(Boolean).join(' ') };
}
/**
 * The number on the death certificate that says who it is (idKind, the owner's decision of 23 Dec 2026): a 13-digit ID number ('id',
 * also when an older page sends no kind), a passport or permit number ('other'), or none at all ('none'). Returns { kind, id, number,
 * why }: why is the warning that makes it always two different full admins, since the number cannot be checked as an ID number can.
 */
function certId(idKind, typed) {
  if (idKind === 'none') return { kind: 'none', id: '', number: '', why: 'No ID number on the death certificate' };
  const id = String(typed || '').replace(/\D/g, '');
  if (idKind !== 'other') {
    if (!rules.saIdOk(id)) fail('Type the 13-digit ID number from the death certificate.');
    return { kind: 'id', id, number: '', why: '' };
  }
  const number = String(typed || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (rules.saIdOk(number)) fail('That is a South African ID number. Choose "South African ID number" and type it again.');
  if (number.length < 5 || number.length > 20) fail('Type the passport or permit number exactly as on the death certificate.');
  return { kind: 'other', id: '', number, why: `Passport or permit number ending ${number.slice(-4)}, not a South African ID number` };
}
/** The names kept on a first approval, as { surname, names } (older first approvals kept one line). */
const firstCert = (f) => (f.certSurname != null ? { surname: f.certSurname, names: f.certNames } : f.certName);
/** What a held request says to an admin who tries to approve it or to reject it the ordinary way. */
const heldWords = (h) => `The names are on hold: ${h.why} It cannot be approved as it is. If the certificate was misread, use "Robot misread" with the names as printed; if it is somebody else, two full admins reject it ("Reject: names do not match").`;
/**
 * Put a request on a name hold (2.17.0) because the names an admin typed do not match the family list: it stays pending, can never
 * be approved as it is, and a "Phone the family" item opens in To do. Returns what the approve form shows (not an error, so the hold
 * is kept).
 */
async function holdForName(sid, no, old, admin, k) {
  const nameHold = rules.nameHoldFor(k, admin.name, admin.email);
  await db().doc(`societies/${sid}/requests/${no}`).update({ nameHold, phoneOpen: true, phoneFamily: { kind: 'hold', at: new Date() }, updatedAt: FieldValue.serverTimestamp() });
  await log(sid, admin, 'Support request on a name hold', `${no} ${old.bp}: ${nameHold.why}`);
  return { ok: true, held: true, text: `${nameHold.why} The request is now on a name hold: it cannot be approved. Phone the family.` };
}

/**
 * 2.29.0: the final approval, in one transaction. The request must still be as it was read (two admins approving at the same moment:
 * the second is told it was already approved), and one request opens one contribution, ever: a request that had one before (it was
 * set back to Disputed or Pending, then approved again) keeps it, and a record tied to the request (private/calls/requests/{no},
 * created only once) makes sure no second one is opened. 2.50.0: while members still have time to pay another contribution, or
 * others wait already, it joins the line instead (callline.js). Returns { callId, isNew, waiting }.
 */
export async function approveOnce(sid, no, old, upd, society, admin, now = Date.now()) {
  const rRef = db().doc(`societies/${sid}/requests/${no}`);
  const lockRef = db().doc(`societies/${sid}/private/calls/requests/${no}`);
  const ctrRef = db().doc(`societies/${sid}/private/counters`);
  const ids = (await openCallsOldestFirst(sid)).map((c) => c.id);
  return db().runTransaction(async (tx) => {
    const r = await tx.get(rRef), lock = await tx.get(lockRef), ctr = await tx.get(ctrRef);
    const line = await readLine(tx, sid, ids);
    const cur = r.data();
    if (!cur) fail('Request not found.');
    if (cur.status === 'approved') fail(`${no} was already approved by another admin. Open it again.`);
    if (cur.status !== old.status) fail(`${no} was changed by another admin meanwhile. Open it again.`);
    const had = cur.callId || (lock.exists && lock.data().callId) || '';
    if (had) { tx.update(rRef, { ...upd, callId: had }); return { callId: had, isNew: false }; }
    const others = line.waiting.filter((x) => x !== no); // set back and approved again: it goes to the end of the line
    if (others.length || runningUntil(line.calls, now)) {
      tx.set(lineRef(sid), { waiting: [...others, no] }, { merge: true });
      tx.update(rRef, { ...upd, inLine: { at: new Date(now) } });
      return { callId: null, isNew: false, waiting: true };
    }
    const callId = writeCall(tx, { sid, r: { no, certName: upd.certName, bp: old.bp, member: old.member, personId: old.personId, dateOfDeath: old.dateOfDeath }, society, counters: ctr.data(), openedBy: admin.name, now });
    tx.set(lineRef(sid), { waiting: [], callId }, { merge: true });
    tx.update(rRef, { ...upd, callId });
    return { callId, isNew: true };
  });
}

export const adminUpdateRequest = onCall(async (req) => {
  const { sid, no, status, phoned, idNumber, note, certNo, sameChecked, reason } = req.data || {};
  const { admin, society } = await asAdmin(req, sid);
  if (!REQUEST_STATUSES.includes(status)) fail('Choose a status.');
  const rRef = db().doc(`societies/${sid}/requests/${no}`);
  const r0 = await rRef.get();
  if (!r0.exists) fail('Request not found.');
  const old = r0.data();
  if (old.status === 'paid' && status !== 'paid') fail('The family has been paid, so this request can no longer be changed.');
  // 2.20.0: once part of the money was paid to the family, the request is never set back (pending), disputed or rejected as if no
  // money was sent: "Stop further payments" (two full admins, adminPartsStop) is the way to stop it.
  // 2.20.1: the same while an amount is held back after collection ended (heldBack), even when no part was paid.
  if (status !== old.status && ((Array.isArray(old.parts) && old.parts.length) || old.heldBack)) fail(`Part of the money was already paid to the family, so ${old.no || 'this request'} stays approved until the final part. To stop further payments, use "Stop further payments" (two full admins).`);
  // The name check (2.17.0): two full admins rejected it because the names do not match (the member may report again), or it is on
  // a name hold: never approved as it is, and rejected for the names only by two full admins (adminNameHold).
  if (old.status === 'rejected' && old.rejectedFor === rules.NAME_MISMATCH && status !== 'rejected') fail('Two full admins agreed the names do not match, so this request stays as it is. The member can report the death again with the right certificate.');
  if (old.nameHold && old.status !== 'rejected' && (status === 'approved' || status === 'rejected')) fail(heldWords(old.nameHold));
  // 2.29.0: a limited admin changes no status at all (before, they could set an approved request back to pending).
  if (status !== old.status && admin.role !== 'full') {
    throw new HttpsError('permission-denied', 'Only full admins can approve, pay, reject or dispute a request, or set it back.');
  }
  // 2.55.6: once its contribution was opened, members are paying it (or paid it): one admin can no longer set the request back or
  // reject it, because the contribution would stay open while the family could never be paid.
  if (status !== old.status) contributionStays(old, no, status);
  // 2.55.6: a rejection is final: the person was freed, so the death may already have been reported again under a new number.
  if (old.status === 'rejected' && status !== 'rejected') fail(`${no} was not approved, so it stays as it is. The death can be reported again, by the member or by an admin on the member's page.`);
  // 2.55.6: only full admins phone the family (a limited admin never gets the number, reads.js noAccounts).
  if (phoned === true && !old.phoned && admin.role !== 'full') throw new HttpsError('permission-denied', 'Only full admins phone the family and tick "I phoned the member".');
  const upd = { updatedAt: FieldValue.serverTimestamp() };
  if (note) upd.notes = FieldValue.arrayUnion(`${admin.name}: ${String(note).slice(0, 300)}`);
  if (phoned === true) upd.phoned = true;
  let callId = null, newCall = false, saved = false, inLine = false, forHold = false;
  // Never an own-family act: any change of status, not only an approval (2.29.0). Phoning and a note are still fine.
  if (status !== old.status) notOwnBp(admin, old.bp, 'its support request');
  if (status === 'approved' && old.status !== 'approved') {
    // The admin who reported the death for the member never approves it, first or final (the owner, 23 Dec 2026).
    if (rules.reportedByAdmin(old, admin)) fail('You reported this death for the member. A different full admin must approve it.');
    if (society.supportOpen === false) fail('Support is not open yet.');
    if (!(phoned === true || old.phoned)) fail('Phone the member first, then tick "I phoned".');
    // The checks again, as they are now (2.7.0): a hard stop is never approved; any other ✗ needs a second full admin.
    const member = (await db().doc(`societies/${sid}/members/${old.bp}`).get()).data();
    if (!member) fail('Member not found.');
    const person = old.personId === 'main' ? rules.mainAsPerson(member) : (member.family || []).find((p) => p.id === old.personId);
    if (!person) fail('The person is no longer on the family list. Check before approving.');
    const wasApproved = approvedBefore(old);
    const review = rules.requestReview({ member, person, dod: old.dateOfDeath, claimant: old.claimant, claimantCell: old.claimantCell, society: reviewSociety(society, old), feePaidAt: await feePaidAt(sid, member) });
    // 2.23.0: a hold stop found only now (for example a hold rebuilt from the log after the report) is marked on the request first,
    // so the card shows "Hold clash" from now on. One marked at reporting that no longer applies is cleared below on approval.
    if (review.hold.length && !old.holdClash) await rRef.update({ holdClash: { lines: review.hold, at: new Date(), by: 'approval' }, holds: rules.holdsShown(member) });
    if (review.stop.length) fail(`This claim cannot be approved: ${review.stop.join('; ')}. If this is wrong, fix the member's record first.`);
    if (old.holdClash) upd.holdClash = null;
    const first = old.firstApproval || null;
    let fields;
    if (first) {
      if (rules.sameAdmin(first.email, admin.email)) fail(`You approved it first. A different full admin must approve it too (${warnWords(first.warns.length)} to check).`);
      // The name check again on the names the first admin typed: a first approval from before 2.17.0 may hold names that differ.
      const k = rules.certNameCheck(old.person, firstCert(first));
      if (!k.fits) return holdForName(sid, no, old, admin, k);
      fields = { ...(first.idKind ? { idKind: first.idKind } : {}), ...(first.idPep ? { idPep: first.idPep } : {}), ...(first.idHash ? { idHash: first.idHash } : {}), idLast4: first.idLast4, certName: first.certName, certSurname: first.certSurname ?? k.certSurname, certNames: first.certNames ?? k.certNames, certNo: first.certNo, nameMatched: true, extra: first.extra || [] };
      await claimClashes(sid, no, fields); // requests from before 2.29.0 were compared at the first approval
    } else {
      const doc = certId((req.data || {}).idKind, idNumber), id = doc.id;
      // The name check (2.17.0): the list's surname and at least one of its first names must be on the certificate. No override:
      // "I checked with the member" is only for the other notes below (the age, an ID number on file).
      const cert = typedCert(req.data || {});
      if (cert.surname.length < 2 || cert.names.length < 2) fail('Type the surname and the first names exactly as on the death certificate.');
      const k = rules.certNameCheck(old.person, { surname: cert.surname, names: cert.names });
      if (!k.fits) return holdForName(sid, no, old, admin, k);
      const certNumber = String(certNo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (certNumber.length < 5 || certNumber.length > 20) fail('Type the death certificate number (printed on the certificate, usually at the top).');
      // The age on the ID against how the person is related ("child" aged 80), and the ID of a living main member (checks.js).
      const more = [ageNote(idAge(id, old.dateOfDeath), old.relationship || old.role)];
      // 2.21.0: a baby listed with a date of birth (no waiting period when a parent added them within 60 days of birth): the ID
      // number's date of birth must agree. When it does not, the wait is worked out again with the ID's date, and is a stop if the
      // death falls in it.
      const bornId = person.born && !wasApproved ? idBorn(id, old.dateOfDeath) : '';
      if (bornId && bornId !== person.born) {
        const stop = waiting.waitStop({ ...person, born: bornId }, old.dateOfDeath, waiting.waitOn(society));
        if (stop) fail(`This claim cannot be approved: by the date of birth in the ID number (${bornId}, not ${person.born} as on the family list), ${person.name} was not added within ${waiting.NEWBORN_DAYS} days of birth, so the waiting period applies: supported from ${stop}. If the ID number was typed wrong, type it again.`);
        more.push(`ID number says born ${bornId}; the family list says ${person.born}`);
      }
      const key = id ? await idKey(id) : await docKey(doc.number), byId = id ? key : '';
      const alive = byId ? (await db().collection(`societies/${sid}/members`).where('idHash', '==', key).limit(5).get()).docs.map((d) => d.data()).filter((m) => m.bp !== old.bp || old.personId !== 'main') : [];
      for (const m of alive) more.push(`This ID number is ${m.bp}'s own (main member ${m.name} ${m.surname})`);
      const extra = more.filter(Boolean);
      if (extra.length && sameChecked !== true) fail(`${extra.join('. ')}. Check with the member, then tick "I checked with the member" and approve again.`);
      // 2.29.0: kept only with a server secret (idPep); the older hash is worked out to compare with requests from before, not kept.
      fields = { ...(doc.kind === 'id' ? {} : { idKind: doc.kind }), ...(key ? { idPep: key } : {}), idLast4: (id || doc.number).slice(-4), certName: cert.line, certSurname: cert.surname, certNames: cert.names, certNo: certNumber, nameMatched: true, extra };
      await claimClashes(sid, no, fields, id ? await codes.digestHex('SHA-256', `${sid}|${id}`) : '');
      // Every ✗ as it is now: the report's own checks, the same certificate file on another claim, and the checks above.
      const warns = await claimWarnings(sid, old, person, review);
      warns.push(...extra.filter((x) => !warns.includes(x)));
      // No South African ID number to check: always a warning, so always two different full admins (the owner, 23 Dec 2026).
      if (doc.why) warns.push(`${doc.why}.${person.born ? ` The family list says born ${person.born}: check it on the certificate.` : ''}`);
      if (warns.length) {
        const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 200);
        if (why.length < 3) fail(`This claim has ${warnWords(warns.length)}. Write why you approve it anyway; then a different full admin approves it too.`);
        const firstApproval = { by: admin.name, email: admin.email, at: new Date(), reason: why, warns, ...fields };
        await rRef.update({ firstApproval, phoned: true, ...(old.holdClash ? { holdClash: null } : {}), updatedAt: FieldValue.serverTimestamp(), ...(note ? { notes: FieldValue.arrayUnion(`${admin.name}: ${String(note).slice(0, 300)}`) } : {}) });
        await log(sid, admin, 'Support request: first approval', `${no} ${old.bp} ${old.person} · ${warnWords(warns.length)}: ${why}`.slice(0, 500));
        return { ok: true, second: true, warns };
      }
    }
    // The admin who put a new death certificate on it (adminReplaceCert, 2.17.2), or who cleared a name hold ("Robot misread"),
    // never gives the final approval (the two-admin rule).
    if (rules.replacedCert(old, admin.email)) fail('You replaced the death certificate on this request. A different full admin must give the final approval.');
    if (old.nameCleared && rules.sameAdmin(old.nameCleared.byEmail, admin.email)) fail('You cleared the name hold on this request. A different full admin must give the final approval.');
    if (fields.extra.length) upd.checks = [old.checks || '', ...fields.extra].filter(Boolean).join('; ');
    Object.assign(upd, { status: 'approved', ...(fields.idKind ? { idKind: fields.idKind } : {}), ...(fields.idPep ? { idPep: fields.idPep } : {}), ...(fields.idHash ? { idHash: fields.idHash } : {}), idLast4: fields.idLast4, certName: fields.certName, certSurname: fields.certSurname, certNames: fields.certNames, certNo: fields.certNo, nameMatched: fields.nameMatched,
      approvedBy: admin.name, approvedByEmail: admin.email, approvedAt: FieldValue.serverTimestamp(), ...(first ? { secondApprovalBy: admin.name } : {}) });
    // 2.29.0: approved in one transaction, and one request opens one contribution, ever (approveOnce).
    ({ callId, isNew: newCall, waiting: inLine = false } = await approveOnce(sid, no, old, upd, society, admin));
    saved = true;
  } else if (status === 'paid' && old.status !== 'paid') {
    fail('Use "Pay the family" on this request: 2 of the approvers must approve the payout first.');
  } else if (status !== old.status) {
    upd.status = status;
    if (old.inLine) upd.inLine = null; // 2.50.0: no longer approved, so it leaves the line
    // 2.55.6: a rejection needs a reason (admins only), keeps who did it, opens "Phone the family" (the member reads "An admin will
    // contact you to explain") and frees the person, so the death can be reported again.
    const rejected = status === 'rejected', why = oneLine(reason);
    if (rejected && why.length < 3) fail('Write why it is not approved. Only admins see it. Then phone the family to explain.');
    if (rejected) Object.assign(upd, { rejectedBy: admin.name, rejectedByEmails: [admin.email], rejectedAt: new Date(), rejectedReason: why, phoneOpen: true, phoneFamily: { kind: 'rejected', at: new Date() } });
    // In one transaction: it must still be as it was read, and its contribution may have opened meanwhile (its turn in line).
    const change = async (m, tx) => {
      const cur = (await tx.get(rRef)).data();
      if (!cur || cur.status !== old.status) fail(`${no} was changed by another admin meanwhile. Open it again.`);
      contributionStays(cur, no, status);
      // 2.94.0: rejected because support was on hold, by the member's holds at this moment: from now on the family sees the dates.
      forHold = rejected && rules.rejectedForHold(m, cur.dateOfDeath, why);
      tx.update(rRef, forHold ? { ...upd, rejectedFor: rules.REJECTED_HOLD } : upd);
      if (m) freeRequestNo(m, cur, no, 'rejectedNo');
    };
    if (rejected) await withMember(sid, old.bp, change); else await db().runTransaction((tx) => change(null, tx));
    saved = true;
  }
  if (!saved) await rRef.update(upd);
  if (old.inLine && status !== old.status) await leaveLine(sid, no);
  if (status === 'approved' && old.status !== 'approved') {
    await withMember(sid, old.bp, async (m) => {
      if (old.personId === 'main') m.mainDeceasedAt = old.dateOfDeath;
      else (m.family || []).forEach((p) => {
        if (p.id !== old.personId) return;
        p.deceasedAt = old.dateOfDeath;
        if (upd.certName && upd.certName !== p.name) { p.previousName = p.name; p.name = upd.certName; } // the list now shows the names on the certificate
      });
    });
  }
  const usedCredit = newCall ? await applyCredit(sid, callId, Number(society.levy || 0), society) : 0;
  await log(sid, admin, 'Support request ' + (upd.status || 'note'), `${no} ${old.bp} ${old.person}${upd.rejectedReason ? `. Why: ${upd.rejectedReason}` : ''}${callId ? (newCall ? ' · call ' + callId + ' opened' : ' · its contribution ' + callId + ' (opened before) is kept; no new one') : ''}${inLine ? ' · waits in line: its contribution opens when the one before it has had its days to pay' : ''}${usedCredit ? ` · credit used for ${usedCredit} members` : ''}`);
  if (inLine) {
    // Others were in line but nothing is running any more (the regular check has not run yet): the first one opens now.
    await openNext(sid);
    const now = (await rRef.get()).data() || {};
    if (now.callId) return { ok: true, callId: now.callId };
    return { ok: true, callId: null, waiting: true, opens: (await lineNow(sid))[no] || null };
  }
  return { ok: true, callId, ...(forHold ? { forHold: true } : {}) };
});

/**
 * The request was rejected: the person's request number is cleared (only when it is this request), so the same person can be
 * reported again, and the person remembers it (mark: nameRejectedNo when it was for the names, rejectedNo for any other reason,
 * 2.55.6): their name on the list can then be fixed only by two full admins (adminfamily.js nameLocked), as before.
 * 2.55.6: a request that was approved and still waited in line had put the date of death on the person: it goes too.
 */
export function freeRequestNo(m, r, no, mark = 'nameRejectedNo') {
  const alive = (r.approvedAt || (r.stops || []).length) && r.dateOfDeath; // stops: approved before, then stopped (2.76.0, callstop.js)
  if (r.personId === 'main') {
    if (m.mainRequestNo === no) { delete m.mainRequestNo; if (alive && m.mainDeceasedAt === r.dateOfDeath) delete m.mainDeceasedAt; }
    m[mark === 'rejectedNo' ? 'mainRejectedNo' : 'mainNameRejectedNo'] = no;
    return;
  }
  m.family = (m.family || []).map((p) => {
    if (p.id !== r.personId) return p;
    const { requestNo, ...rest } = p;
    if (requestNo === no && alive && rest.deceasedAt === r.dateOfDeath) delete rest.deceasedAt;
    return { ...(requestNo === no ? rest : p), [mark]: no };
  });
}
/**
 * 2.55.6: an approved request whose contribution was opened (callId) is not set back or rejected by one admin, and one that was set
 * back before 2.55.6 is not rejected either: approve it again. Two full admins can stop further payments (payout.js adminPartsStop).
 */
function contributionStays(r, no, status) {
  if (!r.callId || status === 'paid' || !(r.status === 'approved' || status === 'rejected')) return; // paid: "Pay the family" (in the caller)
  fail(r.status === 'approved'
    ? `${no} stays approved: members are paying its contribution ${r.callId}, so it cannot be set back or rejected. If something is wrong, do not pay the family: before the first payment, two full admins can stop it ("Approved by mistake?" on the request). After part 1 is paid, they can use "Stop further payments".`
    : `${no} cannot be rejected: members are paying its contribution ${r.callId}. Speak to the owner.`);
}

/**
 * The name hold on a support request (2.17.0, the owner's decision "held with two admins confirming"). Logged at every step.
 *   'reject'   (full admin) "Reject: names do not match", with the surname and first names they read on the certificate, which
 *              must not match the list. Nothing changes for the member yet: a different full admin must confirm.
 *   'confirm'  (a different full admin) confirms. Only now is it rejected: rejectedFor 'name-mismatch', the member is told what
 *              differs, the person's request number is cleared so the member can report again, and "Phone the family" opens.
 *   'misread'  (any full admin, also instead of confirming) the certificate was misread: the names typed from it are checked again,
 *              and if they match the hold is cleared (that admin cannot give the final approval). If not, the hold stays.
 *   'phoned'   (any full admin since 2.55.6: a limited admin has no number to phone) the family was phoned: the "Phone the family" item leaves To do. Still used after a rejection, and by
 *              pages from before 2.18.0.
 *   'call'     (any full admin, 2.18.0) the family was phoned about a hold, with what they said (answer: rules.CALL_ANSWERS): "They
 *              will send a new certificate" and "The certificate is right: names differ" end the phone item; "No answer" keeps it,
 *              with the try and its time. Saved on the request (phoneFamily.calls: who, when, the answer) and in the log. The
 *              answer decides nothing: only the certificate counts.
 *              2.19.1: answer 'whatsapp' when an admin sent the person who reported it a WhatsApp message from the card. It keeps
 *              the item (the family still has to answer), is logged as "WhatsApp to the family", and is also allowed on a request
 *              not accepted for the names (there "Done: we spoke to the family" still ends the item).
 *   'disagree' (a full admin who did not ask, 2.18.0) "I don't agree: keep it on hold", with a reason: the ask to reject is taken
 *              off, the hold stays, and who did not agree and why is kept on the hold (nameHold.disagreements) and in the log.
 *   'reject' may carry a reason (2.18.0) for the second admin, for example what the family said; it is shown with the ask.
 * The robot can do none of these.
 */
const HOLD_ACTIONS = ['reject', 'confirm', 'misread', 'phoned', 'call', 'disagree'];
/** What the phone call to the family is about, for the activity log. */
const phoneAbout = (r) => ((r.phoneFamily || {}).kind !== 'rejected' ? 'name hold' : r.rejectedFor === rules.NAME_MISMATCH || !r.rejectedReason ? 'names did not match' : 'not approved');
/** A short reason typed by an admin, in one line. */
const oneLine = (v, n = 200) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
export const adminNameHold = onCall(async (req) => {
  const { sid, no, action } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^C-\d{4,6}$/.test(String(no || ''))) fail('Request not found.');
  if (!HOLD_ACTIONS.includes(action)) fail('Choose what to do.');
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  const r0 = (await ref.get()).data();
  if (!r0) fail('Request not found.');
  const held = (r) => r && ['pending', 'disputed'].includes(r.status) && r.nameHold;
  if (action === 'phoned') {
    await db().runTransaction(async (tx) => {
      const r = (await tx.get(ref)).data();
      if (!r.phoneOpen) fail(`${no} is not waiting for a phone call.`);
      tx.update(ref, { phoneOpen: false, phoneFamily: { ...(r.phoneFamily || {}), done: { by: admin.name, byEmail: admin.email, at: new Date() } } });
      log(sid, admin, 'Phoned the family', `${no} ${r.bp} (${phoneAbout(r)})`, tx);
    });
    return { ok: true };
  }
  if (action === 'call') {
    const answer = String((req.data || {}).answer || '');
    if (!Object.prototype.hasOwnProperty.call(rules.CALL_ANSWERS, answer)) fail('Choose what the family said.');
    await db().runTransaction(async (tx) => {
      const r = (await tx.get(ref)).data();
      if (!r.phoneOpen) fail(`${no} is not waiting for a phone call.`);
      const wa = answer === 'whatsapp';
      if (!wa && !held(r)) fail(`${no} is not on a name hold. Use "Done: we spoke to the family".`);
      tx.update(ref, { ...rules.phoneCallUpdate(r, admin, answer), updatedAt: FieldValue.serverTimestamp() });
      log(sid, admin, wa ? 'WhatsApp to the family' : 'Phoned the family', `${no} ${r.bp} (${phoneAbout(r)}): ${rules.CALL_ANSWERS[answer]}`, tx);
    });
    return { ok: true, answer, open: rules.KEEPS_OPEN.includes(answer) };
  }
  if (!held(r0)) fail(`${no} is not on a name hold.`);
  notOwnBp(admin, r0.bp, 'its support request'); // every step that decides the hold, not only the approval; phoning is fine
  if (action === 'disagree') {
    const reason = oneLine((req.data || {}).reason);
    const ask = r0.nameHold.rejectAsk;
    if (!ask) fail('Nobody has asked to reject it.');
    if (rules.sameAdmin(ask.byEmail, admin.email)) fail('You asked to reject it, so you cannot disagree with your own ask. A different full admin decides.');
    if (reason.length < 5) fail('Say why you do not agree, for example "The robot misread the first name".');
    await db().runTransaction(async (tx) => {
      const r = (await tx.get(ref)).data();
      if (!held(r) || !r.nameHold.rejectAsk || r.nameHold.rejectAsk.byEmail !== ask.byEmail) fail(`${no} was changed meanwhile. Open To do again.`);
      tx.update(ref, { nameHold: rules.disagreeHold(r.nameHold, admin, reason), updatedAt: FieldValue.serverTimestamp() });
      log(sid, admin, 'Name hold: did not agree to reject', `${no} ${r.bp}: ${admin.name} did not agree with ${ask.by}'s ask to reject. Why: ${reason}. The hold stays.`, tx);
    });
    return { ok: true, kept: true };
  }
  if (action === 'reject' || action === 'misread') {
    const cert = typedCert(req.data || {});
    if (cert.surname.length < 2 || cert.names.length < 2) fail('Type the surname and the first names exactly as printed on the death certificate.');
    const k = rules.certNameCheck(r0.person, { surname: cert.surname, names: cert.names });
    if (action === 'reject') {
      if (k.fits) fail(`The names you typed match the family list (${r0.person}). If the certificate was misread, use "Robot misread" instead.`);
      const reason = oneLine((req.data || {}).reason);
      await db().runTransaction(async (tx) => {
        const r = (await tx.get(ref)).data();
        if (!held(r)) fail(`${no} was changed meanwhile. Open To do again.`);
        if (r.nameHold.rejectAsk) fail(`${r.nameHold.rejectAsk.by} already asked to reject it. A different full admin confirms it.`);
        tx.update(ref, { nameHold: { ...r.nameHold, rejectAsk: { by: admin.name, byEmail: admin.email, at: new Date(), certSurname: cert.surname, certNames: cert.names, why: rules.nameCheckText(k), diff: rules.nameDiff(k), ...(reason ? { reason } : {}) } } });
        log(sid, admin, 'Name hold: asked to reject', `${no} ${r.bp}: ${rules.nameCheckText(k)}${reason ? ` Why: ${reason}.` : ''} A different full admin must confirm.`, tx);
      });
      return { ok: true, asked: true };
    }
    if (!k.fits) fail(`These names do not match either. ${rules.nameCheckText(k)} The hold stays.`);
    await db().runTransaction(async (tx) => {
      const r = (await tx.get(ref)).data();
      if (!held(r)) fail(`${no} was changed meanwhile. Open To do again.`);
      tx.update(ref, { nameHold: null, nameCleared: { by: admin.name, byEmail: admin.email, at: new Date(), certSurname: cert.surname, certNames: cert.names, was: r.nameHold }, updatedAt: FieldValue.serverTimestamp() });
      log(sid, admin, 'Name hold cleared: misread', `${no} ${r.bp}: certificate ${cert.surname}, ${cert.names} matches ${r.person}. A different full admin gives the final approval.`, tx);
    });
    return { ok: true, cleared: true };
  }
  // confirm: a different full admin, then the rejection, with the member's request number freed in the same transaction.
  const ask = r0.nameHold.rejectAsk;
  if (!ask) fail('Nobody has asked to reject it yet. First "Reject: names do not match", then a different full admin confirms.');
  if (rules.sameAdmin(ask.byEmail, admin.email)) fail('You asked to reject it. A different full admin must confirm.');
  await withMember(sid, r0.bp, async (m, tx) => {
    const r = (await tx.get(ref)).data();
    if (!held(r) || !r.nameHold.rejectAsk || r.nameHold.rejectAsk.byEmail !== ask.byEmail) fail(`${no} was changed meanwhile. Open To do again.`);
    tx.update(ref, { status: 'rejected', rejectedFor: rules.NAME_MISMATCH, rejectedBy: `${ask.by} and ${admin.name}`, rejectedByEmails: [ask.byEmail, admin.email], rejectedAt: new Date(),
      certSurnameRead: ask.certSurname, certNamesRead: ask.certNames, nameDiff: ask.diff, nameRejected: { ...r.nameHold, confirmedBy: admin.name, confirmedByEmail: admin.email },
      nameHold: null, phoneOpen: true, phoneFamily: { kind: 'rejected', at: new Date(), ...(r.phoneFamily && r.phoneFamily.calls ? { calls: r.phoneFamily.calls } : {}) }, updatedAt: FieldValue.serverTimestamp() });
    freeRequestNo(m, r, no);
    log(sid, admin, 'Support request rejected: names do not match', `${no} ${r.bp}: asked by ${ask.by}, confirmed by ${admin.name}. ${ask.why}`, tx);
  });
  return { ok: true, rejected: true };
});

/**
 * Replace the death certificate on an open support request (2.17.2, the owner's request of 9 December): the family sent a wrong or
 * unclear certificate, and an admin received the right one (usually on WhatsApp). Before this the only way was two admins
 * rejecting it and the member reporting the death again. Full admins only, never Claude (the robot); only while the request is
 * open (pending or disputed). Only the documents count, so nothing about the rule changes:
 *   - A file (a photo or PDF, the same types and size as the member's report) and a short reason are required.
 *   - The admin types the surname and first names exactly as printed on the NEW certificate. The same name check as everywhere
 *     (rules.certNameCheck): names that match end any name hold; names that do not keep (or put) the request on a name hold.
 *   - The old file is never deleted: it stays in the request's certificate history (certFiles) with who, when and why, and so do
 *     the robot's read, a first approval and an "ask to reject" about it (rules.certReplaceUpdate). The robot reads the new one.
 *   - The same file on another request is flagged on this one ("Same certificate file as …"), as for a member's report.
 *   - The admin who replaced it cannot give the final approval (adminUpdateRequest): a different full admin does.
 * Logged. The member is not told by the app: the admins phone. Returns { ok, fits, held, same, text }.
 */
export const adminReplaceCert = onCall(async (req) => {
  const { sid, no, file, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^C-\d{4,6}$/.test(String(no || ''))) fail('Request not found.');
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (why.length < 3) fail('Say why the certificate is replaced (for example "The family sent the right certificate on WhatsApp").');
  const cert = typedCert({ certSurname: (req.data || {}).certSurname ?? '', certNames: (req.data || {}).certNames ?? '' });
  if (cert.surname.length < 2 || cert.names.length < 2) fail('Type the surname and the first names exactly as printed on the new death certificate.');
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  const r0 = (await ref.get()).data();
  if (!r0) fail('Request not found.');
  notOwnBp(admin, r0.bp, 'its support request');
  const open = (r) => r && ['pending', 'disputed'].includes(r.status);
  if (!open(r0)) fail(`${no} is ${r0.status}. A certificate can be replaced only while the request is open (waiting or disputed).`);
  if ((r0.certFiles || []).length >= rules.MAX_CERT_FILES) fail(`The certificate on ${no} was already replaced ${rules.MAX_CERT_FILES} times. Please speak to the owner.`);
  const k = rules.certNameCheck(r0.person, { surname: cert.surname, names: cert.names });
  if (k.result === 'incomplete' && k.why === 'certificate') fail('Type the surname and the first names exactly as printed on the new death certificate.');
  const f = takeFile(file, MAX_CERT_BYTES, 'The file is too large. Please use a new photo of the certificate or a smaller PDF.');
  const certHash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', f.buf))).map((b) => b.toString(16).padStart(2, '0')).join('');
  if (certHash === r0.certHash) fail(`This is the same file as the certificate already on ${no}.`);
  // The same file on another request: flagged here, as for a member's report (never refused, never silent).
  const same = (await db().collection(`societies/${sid}/requests`).where('certHash', '==', certHash).limit(20).get()).docs.map((d) => d.data()).filter((x) => x.no !== no)
    .map((x) => `${rules.SAME_CERT}${x.no} (${x.bp}, ${x.person})`);
  const path = `societies/${sid}/requests/${no}/${no} ${r0.bp} cert-${Date.now()}${f.ext}`;
  await env.files.upload(path, f.buf, f.type);
  // Written only if the request is still open and still has the certificate the admin looked at (another admin may have acted).
  const up = await db().runTransaction(async (tx) => {
    const r = (await tx.get(ref)).data();
    if (!open(r)) fail(`${no} was changed meanwhile (it is ${r ? r.status : 'gone'}). Open To do again.`);
    if ((r.file || null) !== (r0.file || null)) fail(`The certificate on ${no} was replaced meanwhile. Open To do again.`);
    const u = rules.certReplaceUpdate(r, k, admin, { path, certHash, reason: why, same, at: new Date() });
    tx.update(ref, { ...u, updatedAt: FieldValue.serverTimestamp() });
    log(sid, admin, k.fits ? 'Replaced the death certificate: names match' : 'Replaced the death certificate: name hold', `${no} ${r.bp}: ${why}. ${rules.nameCheckText(k)}${r.nameHold && k.fits ? ' The name hold is cleared.' : ''}${same.length ? ` ${same.join('; ')}.` : ''} A different full admin gives the final approval.`.slice(0, 500), tx);
    return u;
  });
  const text = k.fits
    ? `New certificate saved on ${no}. The names match the family list${r0.nameHold ? ', so the name hold is cleared' : ''}. A different full admin gives the final approval.`
    : `New certificate saved on ${no}. ${up.nameHold.why} The request is on a name hold: it cannot be approved. Phone the family.`;
  return { ok: true, fits: k.fits, held: !k.fits, same, text };
});

/**
 * One admin, one decision (2.6.0): an admin opened a payment to decide it, so it is theirs while they check it. Saved in a
 * transaction, so of two admins opening it at the same moment exactly one gets it; adminDecidePayment refuses everyone else while
 * the claim lasts. Returns { mine: true, until, seen? } or, when another admin holds it, { by, at, until, seen, canTakeOver }.
 * How long a claim lasts is in claim.js (rules.claimEnd): 3 minutes after the last heartbeat, or 10 minutes for a claim with none
 * (LEGACY_CLAIM_MIN, an admin site from before 2.25.0).
 *   live: true      (2.25.0) this admin site sends heartbeats: the claim starts with `seen` now, so it is free 3 minutes after
 *                   the admin went away. An admin site from before 2.25.0 sends no live: its claim lasts 10 minutes, as before.
 *   beat: true      (2.25.0) "still checking", once a minute while the payment is open on a screen that is showing. Only the
 *                   claim holder's heartbeat counts: it saves seen (the server's time) and moves until to seen + 3 minutes. It
 *                   never takes a payment: when another admin has it now, it says so ({ by, …, lost: true, text }) and changes
 *                   nothing; when nobody has it, { free: true } (the admin site then opens it again). Never logged.
 *   release: true   gives back this admin's own claim ("let someone else check it", or moving to another payment).
 *   takeOver: true  the super admin (the owner) takes it from another admin at any time, with a reason; logged.
 * Once a claim has ended anyone may take it by opening it (logged when it was another admin's, with why it ended).
 */
export const adminChecking = onCall(async (req) => {
  const { sid, no, release, takeOver, reason, beat, live } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^P-\d{4,}$/.test(String(no || ''))) fail('Unknown payment.');
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (takeOver === true && !admin.super) fail('Only the owner (super admin) can take a payment over while another admin is still checking it.');
  if (takeOver === true && why.length < 3) fail('Say why you are taking it over.');
  const ref = db().doc(`societies/${sid}/payments/${no}`);
  return db().runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data();
    if (!p || p.status !== 'to-check') return {};
    const now = Date.now(), c = p.checking, state = rules.claimState(c, admin.email, now);
    // Who holds it, for an admin who does not: the times the cards show (seen only when that admin's site sends heartbeats).
    const holder = () => ({ by: c.by, at: new Date(rules.whenMs(c.at) || now), until: new Date(rules.claimEnd(c)), seen: rules.whenMs(c.seen) ? new Date(rules.whenMs(c.seen)) : null, canTakeOver: admin.super === true });
    if (release === true) {
      if (state === 'mine') { tx.update(ref, { checking: null }); return { released: true }; }
      return {};
    }
    if (beat === true) {
      if (state === 'mine') {
        const seen = new Date(now), until = new Date(now + rules.CLAIM_IDLE_MIN * 60e3);
        tx.update(ref, { checking: { by: c.by, email: c.email, at: c.at || seen, seen, until } });
        return { mine: true, seen, until };
      }
      if (state === 'free') return { free: true };
      // 2.27.2: the other admin's claim has ended too (lapsed): nobody holds it now, so the admin site opens it again (as free).
      if (state === 'lapsed') return { free: true };
      // Another admin took it (after this admin's claim ended, or the owner took it over) and is still checking: it stays theirs.
      return { ...holder(), lost: true, text: `${c.by} is checking this now.` };
    }
    if (state === 'other' && takeOver !== true) return holder();
    const at = new Date(now), until = new Date(now + (live === true ? rules.CLAIM_IDLE_MIN : rules.LEGACY_CLAIM_MIN) * 60e3);
    tx.update(ref, { checking: { by: admin.name, email: admin.email, at, until, ...(live === true ? { seen: at } : {}) } });
    if (state === 'other' || state === 'lapsed') {
      // A claim with heartbeats ends when they stop: the other admin was not active. One with none ran out after 10 minutes.
      const ended = rules.whenMs(c.seen) ? ' (the other admin was not active)' : ' (their 10 minutes had run out)';
      log(sid, admin, 'Took over a payment', `${no} ${p.bp} from ${c.by}${state === 'other' ? `, while they were still checking it: ${why}` : ended}`, tx);
    }
    return { mine: true, until, ...(live === true ? { seen: at } : {}), ...(state === 'other' ? { tookOver: true } : {}) };
  });
});

/** An admin reports a death for a member who cannot use the app (certificate sent on WhatsApp, for example). */
export const adminReportDeath = onCall(async (req) => {
  const d = req.data || {};
  const { admin } = await asAdmin(req, d.sid, { full: true });
  const bp = String(d.bp || '');
  if (d.consent !== true) fail('Tick the box to confirm the family gave you this information.');
  const r = await fileDeathRequest(d.sid, bp, { ...d, consent: true }, `Admin: ${admin.name}`, admin.email);
  await log(d.sid, admin, 'Reported a death for a member', `${r.requestNo} ${bp} ${r.person}`);
  return r;
});

/**
 * A new contribution call is paid straight away for members whose credit covers it (for example after paying twice).
 * call: the contribution (its due times decide who owes it, rules.joinedInTime), or null when it has just opened.
 * 2.22.4: credit pays what is still to pay (rules.creditNeed: the amount less any part payment towards it), so members with less
 * credit than the full amount are looked at too; those whose credit does not cover it are skipped before any write.
 * 2.55.1: credit pays what is owed oldest first: contributions kept owing from a closed contribution (payKeptFromCredit) before the
 * new one, and a hold ends once everything late is paid (endIfPaid), as when a payment is confirmed. 2.55.2: a member who owes another
 * open contribution that is late stays on hold, for that one (rules.holdAgain).
 * 2.65.0: the same step is tried first on a copy of each member (creditStep), and a transaction is opened only for members it changes.
 * Before, every member with money paid ahead and a contribution kept owing got a transaction on every hold check (4 times an hour,
 * for each open contribution), even when their money paid ahead was too little to pay anything. The transaction still does the step
 * again on the member as saved, so a change made in between is never lost.
 * facts (the hold check, adminmembers.js holdFacts): what it has read already ({ members: the active members, open: the open
 * contributions oldest first, waiting: payments waiting for a check }), so nothing is read again; the members changed here are put
 * back into facts.members.
 */
export async function applyCredit(sid, callId, amount, society = {}, call = null, facts = null) {
  if (!(amount > 0)) return 0;
  const c = { ...(call || {}), id: callId, amount };
  const ctx = { society, c, call };
  const withCredit = facts ? facts.members.filter((m) => Number(m.credit || 0) > 0)
    : (await db().collection(`societies/${sid}/members`).where('credit', '>', 0).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  // Only those the step would change: on a copy, so the member read stays as it is. Credit too small to pay anything changes nothing.
  const pays = withCredit.filter((m) => m.status === 'active' && (covers(m, c) || keptOwing(m).length) && creditStep(copy(m), ctx).changed);
  let n = 0;
  const open = !pays.length ? [] : facts ? facts.open : pays.some((m) => m.onHold) ? await openCallsOldestFirst(sid) : [];
  for (const m0 of pays) {
    const bp = m0.bp;
    const waiting = !m0.onHold ? [] : facts ? facts.waiting.filter((p) => p.bp === bp) : await waitingOf(sid, bp);
    let saved = null;
    const used = await withMember(sid, bp, async (m, tx) => {
      // 2.76.0: read again here: a contribution stopped or closed at the same moment (callstop.js) is not paid any more, and holds nobody.
      const now = await callsInTx(tx, sid, [{ id: callId, open: true }, ...open.filter((x) => x.id !== callId)]);
      const r = creditStep(m, { ...ctx, shut: !now.some((x) => x.id === callId && x.open), open: open.length ? now.filter((x) => x.open) : [], waiting });
      if (r.again) log(sid, SYSTEM, 'Support on hold', r.again, tx);
      saved = m;
      return r.used;
    });
    if (facts && saved) putFact(facts, saved);
    if (used) n++;
  }
  return n;
}

/** Does the member's credit cover what is still to pay of contribution c, which they have not paid? */
const covers = (m, c) => !(m.calls || {})[c.id] && Number(m.credit || 0) >= rules.creditNeed(m, c) - 0.005;

/**
 * 2.65.0: what applyCredit does to one member (changes m): pays what was kept owing, then the contribution, from money paid ahead,
 * ends a hold once everything late is paid, and puts them on hold again for another late contribution (open, waiting).
 * shut (2.76.0): the contribution was closed or stopped meanwhile, so it is not paid; what was kept owing still is.
 * Returns { used: something was paid, again: the log line when they stay on hold, or '', changed: m changed }.
 */
function creditStep(m, { society, c, call, open = [], waiting = [], shut = false }) {
  const before = canon(m), wasHeld = !!m.onHold;
  const done = (used, again = '') => ({ used, again, changed: canon(m) !== before });
  if (m.status !== 'active') return done(false);
  if (rules.feeInUse(society) && !rules.regPaid(m)) return done(false); // does not owe contributions until registration is paid
  const kept = payKeptFromCredit(m, society, null); // the oldest first: what was kept owing
  const now = !shut && covers(m, c) && rules.joinedInTime(m, call || {}) && rules.payFromCredit(m, c) > 0; // joined after it was due: does not owe it
  if (kept.length || now) endIfPaid(m, null);
  const again = wasHeld && rules.holdAgain(m, open, { society, waiting }) ? rules.holdAgainText(m) : '';
  return done(kept.length > 0 || now, again);
}

/** 2.65.0: put a member just saved back into the hold check's facts (adminmembers.js holdFacts), as the check would read it now. */
export function putFact(facts, m) {
  const had = facts.members.some((x) => x.bp === m.bp);
  const list = facts.members.map((x) => (x.bp === m.bp ? m : x)).concat(had ? [] : [m]); // in its place, so the order stays the same
  facts.members = list.filter((x) => x.status === 'active');
}

/**
 * 2.55.1: contributions this member was kept owing when they closed (member.arrears) and has not paid, oldest first, in the shape
 * rules.payFromCredit takes ({ id, amount, openedAt }).
 */
export function keptOwing(m) {
  return Object.entries((m && m.arrears) || {}).filter(([id]) => !((m.calls || {})[id]))
    .map(([id, a]) => ({ id, amount: Number((a || {}).amount || 0), openedAt: (a || {}).openedAt || null }))
    .sort((a, b) => (rules.toMs(a.openedAt) - rules.toMs(b.openedAt)) || String(a.id).localeCompare(String(b.id)));
}

/**
 * 2.55.1: pay contributions kept owing (keptOwing, oldest first) from the member's credit, as far as it covers each one, the same way
 * an open one is paid (rules.payFromCredit: "Used for L-…", marked 'credit'), and take them off member.arrears, as a confirmed
 * payment does (adminpay). They were owed when they closed, so who owes them is not checked again; only an active member with the
 * joining fee paid (when it is in use). Returns the ids paid. Changes m.
 */
export function payKeptFromCredit(m, society, end = null) {
  const paid = [];
  if (m.status !== 'active' || (rules.feeInUse(society) && !rules.regPaid(m))) return paid;
  for (const c of keptOwing(m)) {
    if (!(Number(m.credit || 0) > 0)) break;
    if (!(rules.payFromCredit(m, c, Number(society.levy || 0), new Date(), end) > 0)) continue;
    const { [c.id]: _done, ...rest } = m.arrears || {};
    if (Object.keys(rest).length) m.arrears = rest; else delete m.arrears;
    paid.push(c.id);
  }
  return paid;
}

/**
 * 2.55.1: end the member's hold once everything late is paid (rules.holdPaid), as a confirmed payment does. end: as payOpenFromCredit's
 * (a payment being confirmed: when it reached the app; otherwise credit, now). The 72-hour gap counts from there (rules.endHold).
 */
function endIfPaid(m, end) {
  if (!rules.holdPaid(m)) return;
  const e = end || {};
  rules.endHold(m, e.why || 'credit', e.at || new Date(), e.ref || '');
}

/**
 * Pay what a member owes from their credit, oldest first, inside a member transaction. Returns the call ids paid. 2.55.1: first the
 * contributions kept owing from a closed contribution (payKeptFromCredit), then the open ones (before, only open ones: credit sat
 * unused while the member stayed on hold for what was kept owing), and the hold ends once everything late is paid (endIfPaid).
 * end (2.23.0): how a hold this ends is kept (rules.endHold): { why: 'payment', at: the payment's receivedAt, ref: P-… } while a
 * payment is confirmed (its own money pays them), { why: 'credit', at: now, ref: K-… } for a credit change; none: credit, now.
 */
export function payOpenFromCredit(m, openCalls, society, end = null) {
  const paid = [];
  if (m.status !== 'active' || (rules.feeInUse(society) && !rules.regPaid(m))) return paid; // owes contributions only once registration is paid
  paid.push(...payKeptFromCredit(m, society, end));
  for (const c of openCalls) {
    if (!rules.joinedInTime(m, c)) continue;
    if ((m.arrears || {})[c.id]) continue; // kept owing (a closed contribution still listed as open here): paid above, or not covered
    if (rules.payFromCredit(m, c, Number(society.levy || 0), new Date(), end) > 0) paid.push(c.id); // what is still to pay, after any part payment
  }
  if (paid.length) endIfPaid(m, end);
  return paid;
}
/** One member's payments waiting for a check (rules.holdAgain: money that reached the app in time is never late). */
export const waitingOf = async (sid, bp) => (await db().collection(`societies/${sid}/payments`).where('bp', '==', bp).where('status', '==', 'to-check').limit(50).get()).docs.map((d) => d.data());
export const openCallsOldestFirst = async (sid) => (await db().collection(`societies/${sid}/calls`).where('open', '==', true).get()).docs
  .map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => rules.toMs(a.openedAt) - rules.toMs(b.openedAt));

/** Does this member owe this open contribution? The same rule as the hold check (rules.holdsDue) and the admin counts. */
export function owesOpen(m, c, society) {
  return c.open !== false && m.status === 'active' && rules.joinedInTime(m, c) && !(m.calls || {})[c.id] && !(rules.feeInUse(society) && !rules.regPaid(m));
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin actions for support requests and contribution calls, and paying open calls from credit.
import { fileDeathRequest, feePaidAt } from './member.js';
import * as codes from './codes.js';
import * as rules from './rules.js';
import { FieldValue } from './store.js';
import { onCall, HttpsError, fail, db } from './core.js';
import * as ledger from './ledger.js';
import { asAdmin, REQUEST_STATUSES, nextNo, withMember, log } from './adminauth.js';
import { idAge, ageNote, addedShortlyBefore, renamedShortlyBefore, listedElsewhere } from './checks.js';
import { idKey } from './adminmembers.js';

/* ---------------- support requests and contribution calls ---------------- */

/** The same ID number or death certificate number on another claim that was not rejected: never approved twice. */
async function claimClashes(sid, no, f) {
  const col = db().collection(`societies/${sid}/requests`);
  const live = (q) => q.docs.map((d) => d.data()).find((x) => x.no !== no && x.status !== 'rejected');
  const byId = live(await col.where('idHash', '==', f.idHash).limit(ledger.LEDGER_MAX).get());
  if (byId) fail(`This ID number was already used on ${byId.no} (${byId.bp}). Check before approving.`);
  const byCert = live(await col.where('certNo', '==', f.certNo).limit(ledger.LEDGER_MAX).get());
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
  if (person.id !== 'main') { const t = addedShortlyBefore(person.addedAt, r.dateOfDeath); if (t) w.push(t); }
  const t2 = renamedShortlyBefore(person, r.dateOfDeath); if (t2) w.push(t2);
  const all = (await db().collection(`societies/${sid}/members`).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  w.push(...listedElsewhere(person.name, r.bp, all));
  return [...new Set(w)];
}

export const adminUpdateRequest = onCall(async (req) => {
  const { sid, no, status, phoned, idNumber, note, certName, certNo, sameChecked, reason } = req.data || {};
  const { admin, society } = await asAdmin(req, sid);
  if (!REQUEST_STATUSES.includes(status)) fail('Choose a status.');
  const rRef = db().doc(`societies/${sid}/requests/${no}`);
  const r0 = await rRef.get();
  if (!r0.exists) fail('Request not found.');
  const old = r0.data();
  if (old.status === 'paid' && status !== 'paid') fail('The family has been paid, so this request can no longer be changed.');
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
    // The checks again, as they are now (2.7.0): a hard stop is never approved; any other ✗ needs a second full admin.
    const member = (await db().doc(`societies/${sid}/members/${old.bp}`).get()).data();
    if (!member) fail('Member not found.');
    const person = old.personId === 'main' ? rules.mainAsPerson(member) : (member.family || []).find((p) => p.id === old.personId);
    if (!person) fail('The person is no longer on the family list. Check before approving.');
    const review = rules.requestReview({ member, person, dod: old.dateOfDeath, claimantCell: old.claimantCell, society, feePaidAt: await feePaidAt(sid, member) });
    if (review.stop.length) fail(`This claim cannot be approved: ${review.stop.join('; ')}. If this is wrong, fix the member's record first.`);
    const first = old.firstApproval || null;
    let fields;
    if (first) {
      if (rules.sameAdmin(first.email, admin.email)) fail(`You approved it first. A different full admin must approve it too (${warnWords(first.warns.length)} to check).`);
      fields = { idHash: first.idHash, idLast4: first.idLast4, certName: first.certName, certNo: first.certNo, nameMatched: first.nameMatched, extra: first.extra || [] };
      await claimClashes(sid, no, fields);
    } else {
      const id = String(idNumber || '').replace(/\D/g, '');
      if (!rules.saIdOk(id)) fail('Type the 13-digit ID number from the death certificate.');
      const cert = String(certName || '').replace(/\s+/g, ' ').trim().slice(0, 100);
      if (cert.length < 3) fail('Type the full names and surname exactly as on the death certificate.');
      const fits = rules.certNameFits(old.person, cert);
      if (!fits && sameChecked !== true) fail(`The name on the certificate (${cert}) does not match the list (${old.person}). Check with the member that it is the same person, then tick "Same person".`);
      const certNumber = String(certNo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (certNumber.length < 5 || certNumber.length > 20) fail('Type the death certificate number (printed on the certificate, usually at the top).');
      // The age on the ID against how the person is related ("child" aged 80), and the ID of a living main member (checks.js).
      const more = [ageNote(idAge(id, old.dateOfDeath), old.relationship || old.role)];
      const key = await idKey(id);
      const alive = key ? (await db().collection(`societies/${sid}/members`).where('idHash', '==', key).limit(5).get()).docs.map((d) => d.data()).filter((m) => m.bp !== old.bp || old.personId !== 'main') : [];
      for (const m of alive) more.push(`This ID number is ${m.bp}'s own (main member ${m.name} ${m.surname})`);
      const extra = more.filter(Boolean);
      if (extra.length && sameChecked !== true) fail(`${extra.join('. ')}. Check with the member, then tick "I checked with the member" and approve again.`);
      if (!fits) extra.push(`Name on the certificate (${cert}) differs from the list (${old.person})`);
      fields = { idHash: await codes.digestHex('SHA-256', `${sid}|${id}`), idLast4: id.slice(-4), certName: cert, certNo: certNumber, nameMatched: fits, extra };
      await claimClashes(sid, no, fields);
      // Every ✗ as it is now: the report's own checks, the same certificate file on another claim, and the checks above.
      const warns = await claimWarnings(sid, old, person, review);
      warns.push(...extra.filter((x) => !warns.includes(x)));
      if (warns.length) {
        const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 200);
        if (why.length < 3) fail(`This claim has ${warnWords(warns.length)}. Write why you approve it anyway; then a different full admin approves it too.`);
        const firstApproval = { by: admin.name, email: admin.email, at: new Date(), reason: why, warns, ...fields };
        await rRef.update({ firstApproval, phoned: true, updatedAt: FieldValue.serverTimestamp(), ...(note ? { notes: FieldValue.arrayUnion(`${admin.name}: ${String(note).slice(0, 300)}`) } : {}) });
        await log(sid, admin, 'Support request: first approval', `${no} ${old.bp} ${old.person} · ${warnWords(warns.length)}: ${why}`.slice(0, 500));
        return { ok: true, second: true, warns };
      }
    }
    if (fields.extra.length) upd.checks = [old.checks || '', ...fields.extra].filter(Boolean).join('; ');
    Object.assign(upd, { status: 'approved', idHash: fields.idHash, idLast4: fields.idLast4, certName: fields.certName, certNo: fields.certNo, nameMatched: fields.nameMatched,
      approvedBy: admin.name, approvedByEmail: admin.email, approvedAt: FieldValue.serverTimestamp(), ...(first ? { secondApprovalBy: admin.name } : {}) });
    const cert = fields.certName;
    callId = await nextNo(sid, 'nextCall', 'L-');
    const now = Date.now();
    await db().doc(`societies/${sid}/calls/${callId}`).set({ id: callId, open: true, person: cert, requestNo: no, amount: Number(society.levy || 0),
      bp: old.bp, member: old.member, dateOfDeath: old.dateOfDeath, openedAt: new Date(now), due: new Date(now + rules.PAY_MS), openedBy: admin.name }); // members have rules.PAY_DAYS days to pay
    upd.callId = callId;
  } else if (status === 'paid' && old.status !== 'paid') {
    fail('Use "Pay the family" on this request: every approver must approve the payout first.');
  } else if (status !== old.status) {
    upd.status = status;
  }
  await rRef.update(upd);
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
  const usedCredit = callId ? await applyCredit(sid, callId, Number(society.levy || 0), society) : 0;
  await log(sid, admin, 'Support request ' + (upd.status || 'note'), `${no} ${old.bp} ${old.person}${callId ? ' · call ' + callId + ' opened' : ''}${usedCredit ? ` · credit used for ${usedCredit} members` : ''}`);
  return { ok: true, callId };
});

/**
 * One admin, one decision (2.6.0): an admin opened a payment to decide it, so it is theirs for 10 minutes (rules.CLAIM_MIN). Saved
 * in a transaction, so of two admins opening it at the same moment exactly one gets it; adminDecidePayment refuses everyone else
 * while the claim lasts. Returns { mine: true, until } or, when another admin holds it, { by, at, until, canTakeOver }.
 *   release: true   gives back this admin's own claim ("let someone else check it", or moving to another payment).
 *   takeOver: true  the super admin (the owner) takes it from another admin at any time, with a reason; logged.
 * After the 10 minutes anyone may take it by opening it (logged when it was another admin's).
 */
export const adminChecking = onCall(async (req) => {
  const { sid, no, release, takeOver, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^P-\d{4,}$/.test(String(no || ''))) fail('Unknown payment.');
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (takeOver === true && !admin.super) fail('Only the owner (super admin) can take a payment over before the 10 minutes are up.');
  if (takeOver === true && why.length < 3) fail('Say why you are taking it over.');
  const ref = db().doc(`societies/${sid}/payments/${no}`);
  return db().runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data();
    if (!p || p.status !== 'to-check') return {};
    const now = Date.now(), c = p.checking, state = rules.claimState(c, admin.email, now);
    if (release === true) {
      if (state === 'mine') { tx.update(ref, { checking: null }); return { released: true }; }
      return {};
    }
    if (state === 'other' && takeOver !== true) {
      return { by: c.by, at: new Date(rules.whenMs(c.at) || now), until: new Date(rules.claimEnd(c)), canTakeOver: admin.super === true };
    }
    const until = new Date(now + rules.CLAIM_MIN * 60e3);
    tx.update(ref, { checking: { by: admin.name, email: admin.email, at: new Date(now), until } });
    if (state === 'other' || state === 'lapsed') {
      log(sid, admin, 'Took over a payment', `${no} ${p.bp} from ${c.by}${state === 'other' ? `, before the 10 minutes were up: ${why}` : ' (their 10 minutes had run out)'}`, tx);
    }
    return { mine: true, until, ...(state === 'other' ? { tookOver: true } : {}) };
  });
});

/** An admin reports a death for a member who cannot use the app (certificate sent on WhatsApp, for example). */
export const adminReportDeath = onCall(async (req) => {
  const d = req.data || {};
  const { admin } = await asAdmin(req, d.sid, { full: true });
  const bp = String(d.bp || '');
  if (d.consent !== true) fail('Tick the box to confirm the family gave you this information.');
  const r = await fileDeathRequest(d.sid, bp, { ...d, consent: true }, `Admin: ${admin.name}`);
  await log(d.sid, admin, 'Reported a death for a member', `${r.requestNo} ${bp} ${r.person}`);
  return r;
});

/**
 * A new contribution call is paid straight away for members whose credit covers it (for example after paying twice).
 * call: the contribution (its due times decide who owes it, rules.joinedInTime), or null when it has just opened.
 */
export async function applyCredit(sid, callId, amount, society = {}, call = null) {
  if (!(amount > 0)) return 0;
  const snap = await db().collection(`societies/${sid}/members`).where('credit', '>=', amount).limit(ledger.LEDGER_MAX).get();
  let n = 0;
  for (const d of snap.docs) {
    const bp = d.data().bp;
    const used = await withMember(sid, bp, async (m) => {
      if (m.status !== 'active' || (m.calls || {})[callId] || !(Number(m.credit || 0) >= amount)) return false;
      if (rules.feeInUse(society) && !rules.regPaid(m)) return false; // does not owe contributions until registration is paid
      if (!rules.joinedInTime(m, call || {})) return false; // joined after it was due: does not owe it
      m.credit = Number(m.credit) - amount;
      m.creditLog = (m.creditLog || []).concat([{ amount: -amount, reason: `Used for ${callId}`, by: 'The app', at: new Date() }]).slice(-20);
      m.calls = { ...(m.calls || {}), [callId]: 'credit' };
      if (m.onHold && m.onHold.callId === callId) delete m.onHold; // paid now, so the hold for this call ends
      return true;
    });
    if (used) n++;
  }
  return n;
}

/** Pay a member's open contributions (oldest first) from their credit, inside a member transaction. Returns the call ids paid. */
export function payOpenFromCredit(m, openCalls, society) {
  const paid = [];
  if (m.status !== 'active' || (rules.feeInUse(society) && !rules.regPaid(m))) return paid; // owes contributions only once registration is paid
  for (const c of openCalls) {
    const amt = Number(c.amount || society.levy || 0);
    if ((m.calls || {})[c.id] || !rules.joinedInTime(m, c) || !(amt > 0) || Number(m.credit || 0) < amt) continue;
    m.credit = Number(m.credit) - amt;
    m.creditLog = (m.creditLog || []).concat([{ amount: -amt, reason: `Used for ${c.id}`, by: 'The app', at: new Date() }]).slice(-20);
    m.calls = { ...(m.calls || {}), [c.id]: 'credit' };
    if (m.onHold && m.onHold.callId === c.id) delete m.onHold;
    paid.push(c.id);
  }
  return paid;
}
export const openCallsOldestFirst = async (sid) => (await db().collection(`societies/${sid}/calls`).where('open', '==', true).get()).docs
  .map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => rules.toMs(a.openedAt) - rules.toMs(b.openedAt));

/** Does this member owe this open contribution? The same rule as the hold check (rules.holdsDue) and the admin counts. */
export function owesOpen(m, c, society) {
  return c.open !== false && m.status === 'active' && rules.joinedInTime(m, c) && !(m.calls || {})[c.id] && !(rules.feeInUse(society) && !rules.regPaid(m));
}

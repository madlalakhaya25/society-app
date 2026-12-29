// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin actions for members (add, change, join, invite codes), and the scheduled hold check (5 days to pay, rules.PAY_DAYS).
import * as codes from './codes.js';
import { createLoginLink, LINK_HOURS } from './loginlink.js';
import { dailyIpTry } from './throttle.js';
import { addReset } from './resets.js';
import * as rules from './rules.js';
import * as roster from './roster.js';
import * as waiting from './waiting.js';
import { onCall, HttpsError, fail, db, env } from './core.js';
import * as ledger from './ledger.js';
import { log, asAdmin, withMember, notOwnBp } from './adminauth.js';
import { nameLocked, protectedFix, mainRenamed } from './adminfamily.js';
import { applyCredit, putFact } from './admincalls.js';
import { callsInTx, paysInTx, putHoldRight } from './admindoubles.js';
import { recheckRequests } from './holdrecheck.js'; // 2.117.0
import { same } from './same.js';
import { openNext } from './callline.js';
import { finishStops } from './callstop.js';
import { recordFault } from './errlog.js';
import { askCellChange } from './admincells.js';
import { registerFix, noWaitingFix } from './fixes.js';
import { rand } from './fmt.js'; // amounts as on every page ("R1,500")

/**
 * The support requests this membership is waiting for (to check, or approved and not paid in full): their numbers. While one is open the
 * family must be able to sign in and follow it, so nobody marks them as left. pastMain: the late main member's own request (kin.js).
 */
async function openRequests(tx, sid, m) {
  const nos = [...new Set([m.mainRequestNo, ...(m.family || []).map((p) => p.requestNo), ...(m.pastMain || []).map((p) => p.mainRequestNo)].filter(Boolean))];
  const rs = nos.length ? (await tx.getAll(...nos.map((no) => db().doc(`societies/${sid}/requests/${no}`)))).map((d) => d.data()) : [];
  return rs.filter((r) => r && ['pending', 'disputed', 'approved'].includes(r.status)).map((r) => r.no);
}
/** Mark a member as left, with the reason (kept on the member and in the log). also(tx, m): the caller's own check, in the same save (pledge.js). */
export async function markLeft(sid, admin, bp, reason, also) {
  await withMember(sid, bp, async (m, tx) => {
    if (m.status === 'left') fail('Already marked as left.');
    if (also) await also(tx, m);
    const open = await openRequests(tx, sid, m);
    if (open.length) fail(`This family has a support request that is not finished (${open.join(', ')}). Marked as left, they could not sign in to follow it. Finish the request first.`);
    Object.assign(m, { status: 'left', leftAt: new Date(), leftReason: String(reason || '').slice(0, 200) });
    log(sid, admin, 'Marked as left', `${bp}: ${reason}`, tx);
  });
  return { ok: true };
}
/** 2.31.0: marking a member as left once a second full admin approved it. 2.34.0: only for asks from before 2.34.0 (fixes.js). */
registerFix('memberLeft', { label: 'Mark a member as left', run: (sid, admin, society, { bp, reason }) => markLeft(sid, admin, bp, reason) });

/* ---------------- members ---------------- */

/** A new secret code: 6 digits (2.29.0; it was 4). Only the public join page makes one, shown to the person joining. */
export function newCode() { return String(codes.randomInt(10 ** codes.NEW_CODE_DIGITS)).padStart(codes.NEW_CODE_DIGITS, '0'); }
export const pepper = () => env.secret('code_pepper');
/** A main member's or a deceased person's ID number, kept only as a peppered hash (and the last 4 digits), to notice the same person twice. */
export async function idKey(id) { const d = String(id || '').replace(/\D/g, ''); return d.length === 13 ? codes.digestHex('SHA-256', `${await pepper()}|id|${d}`) : ''; }
/** A passport or permit number on a death certificate, kept in the same way (its own hash, so it never looks like an ID number's). */
export async function docKey(no) { const d = String(no || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return d ? codes.digestHex('SHA-256', `${await pepper()}|doc|${d}`) : ''; }

/** Of these members, the ones who left owing money: [{ bp, name, amount }] (rules.owedWhenLeft). */
async function leftOwing(sid, society, members) {
  const left = members.filter((m) => m.status === 'left');
  if (!left.length) return [];
  const calls = (await db().collection(`societies/${sid}/calls`).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  return left.map((m) => ({ bp: m.bp, name: `${m.name} ${m.surname}`, amount: rules.owedWhenLeft(m, calls, society) })).filter((x) => x.amount);
}

/**
 * Create a member with the next free BP number (never reusing or overwriting one). Joins the main list,
 * or the waiting list when it is full. Used by admins (2.29.0: with a sign-in link to send, no code) and by the public join page
 * (withCode: the code is shown to the person joining).
 */
async function createMember(sid, society, { name, surname, cell }, { actor, action, withCode, extra = {} }) {
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60), s = String(surname || '').replace(/\s+/g, ' ').trim().slice(0, 40), c = codes.normCell(cell);
  if (n.length < 2 || s.length < 2) fail('Please enter the name and surname.');
  if (!c) fail('Please enter a 10-digit cellphone number.');
  const same = (await db().collection(`societies/${sid}/members`).where('cell', '==', c).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data())
    .filter((m) => rules.similarName(m.surname, s));
  const dupe = same.find((m) => m.status !== 'left');
  if (dupe) { const e = new HttpsError('already-exists', 'A member with this cellphone and surname already exists.'); e.bp = dupe.bp; throw e; }
  // Left owing money: they come back on the old BP number and pay it (the owner, 23 December 2026).
  const [gone] = await leftOwing(sid, society, same);
  if (gone) { const e = new HttpsError('already-exists', `${gone.bp} (${gone.name}) left owing ${rand(gone.amount)}, so nobody was added. The same person comes back on ${gone.bp}: open it, More, Bring back. A different person needs their own cellphone number.`); e.bp = gone.bp; e.left = true; throw e; }
  const code = withCode ? newCode() : null;
  const P = withCode ? await pepper() : null;
  const rRef = db().doc(`societies/${sid}/stats/roster`);
  const cRef = db().doc(`societies/${sid}/private/counters`);
  let status = 'active', bp = '', place = 0;
  await db().runTransaction(async (tx) => {
    const r = (await tx.get(rRef)).data();
    let num = ((await tx.get(cRef)).data()?.nextBp || 0) + 1;
    const taken = new Set(((r && r.list) || []).map((e) => e.bp));
    for (;;) {
      bp = 'BP-' + String(num).padStart(4, '0');
      if (!taken.has(bp) && !(await tx.get(db().doc(`societies/${sid}/members/${bp}`))).exists) break;
      num++;
    }
    tx.set(cRef, { nextBp: num }, { merge: true });
    const active = ((r && r.list) || []).filter((e) => e.st === 'active').length;
    status = active < Number(society.maxMembers || 400) ? 'active' : 'waiting';
    place = status === 'waiting' ? ((r && r.list) || []).filter((e) => e.st === 'waiting').length + 1 : 0; // their number on the waiting list
    const due = status === 'active' ? rules.regDueFrom(society) : null;
    const member = { bp, name: n, surname: s, cell: c, status, joinedAt: new Date(), regFee: due ? { status: 'unpaid', due } : { status: 'unpaid' }, family: [], calls: {}, ...extra };
    tx.set(db().doc(`societies/${sid}/members/${bp}`), member);
    if (withCode) tx.set(db().doc(`societies/${sid}/private/codes/members/${bp}`), { hash: await codes.hashCode(P, sid, bp, code), setAt: new Date() });
    roster.put(tx, sid, r, member);
    log(sid, actor, action, `${bp} ${n} ${s} (${status})`, tx);
  });
  return { bp, status, place, code, name: n, surname: s, cell: c };
}

/** 2.29.0: a new member gets a BP number and a sign-in link to send; they choose their own secret code with it. No code is made. */
export const adminAddMember = onCall(async (req) => {
  const { sid, name, surname, cell } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const m = await createMember(sid, society, { name, surname, cell }, { actor: admin, action: 'Added member', withCode: false });
  const link = society.memberUrl ? await signInLink(sid, society, m, admin, 'invite') : null;
  return { bp: m.bp, status: m.status, ...(link ? { invite: link.wa, link: link.url, text: link.text } : {}) };
});

/**
 * Public join page: name, surname and cellphone. The new member's secret code (6 digits since 2.29.0) is shown once on the screen,
 * to the person joining only, so they can sign in at once without waiting for an admin (decided 30 Nov). Nobody checks the phone
 * number here: cover still starts only when an admin confirms the joining fee and its proof of payment. When the cellphone and
 * surname match an existing member, no code is given (that member asks for a new code as usual), so joining can never be used to
 * take over someone's account. At most 5 joins a day from one cellphone number, and (2.29.0) 10 from one internet address.
 */
export const joinSociety = onCall(async (req) => {
  const sid = String(req.data?.sid || '');
  if (!/^[a-z0-9-]{3,40}$/.test(sid)) throw new HttpsError('invalid-argument', 'Unknown society.');
  const sRef = db().doc(`societies/${sid}`);
  const society = (await sRef.get()).data();
  if (!society) throw new HttpsError('not-found', 'Unknown society.');
  if (society.joinOpen === false) fail('Joining is closed at the moment. Please speak to an admin.');
  const c = codes.normCell(req.data?.cell);
  if (!c) fail('Please enter a 10-digit cellphone number, for example 072 123 4567.');
  // At most 5 joins a day from one cellphone number, so the list cannot be flooded.
  const limitRef = db().doc(`societies/${sid}/private/limits/join/${c}`);
  const now = Date.now(), tries = (((await limitRef.get()).data() || {}).at || []).filter((t) => now - t < 864e5);
  if (tries.length >= 5) fail('Too many tries with this cellphone number today. Please speak to an admin.');
  if (!(await dailyIpTry(sid, 'joinip', req.ip, now, JOIN_PER_IP))) fail('Too many people joined from this phone or network today. Please try again tomorrow, or speak to an admin.');
  await limitRef.set({ at: tries.concat([now]) });
  try {
    const m = await createMember(sid, society, req.data || {}, { actor: { name: 'Member', email: '' }, action: 'Joined online', withCode: true,
      extra: { invite: { group: 'D', sentAt: new Date(), by: 'Shown on the join page' }, joinedOnline: true } });
    return { bp: m.bp, status: m.status, code: m.code, ...(m.status === 'waiting' ? { place: m.place } : {}) };
  } catch (e) {
    // left: this person left owing money. The page asks them to WhatsApp an admin; the amount is never sent here (nobody signed in).
    if (e.bp) return { bp: e.bp, already: true, ...(e.left ? { left: true } : {}) };
    throw e;
  }
});
/** 2.29.0: joins a day from one internet address (a family may join together on one phone). */
export const JOIN_PER_IP = 10;

/**
 * 2.29.0 (the owner's decision of 19 Dec 2026: admins no longer see members' secret codes): the sign-in link an admin sends a
 * member on WhatsApp, as an invite or when they forgot their code. The member opens it, types the last 4 digits of their cellphone
 * number and chooses their own secret code (6 digits). It works once, for 48 hours, and a newer link replaces it. Their old code
 * keeps working until they choose the new one. Kept on the member (resets): the admin who sent it does not confirm payments sent
 * from that member's account for 30 days (resets.js). Returns { wa, url, text } for the admin to copy or share on WhatsApp.
 */
export async function signInLink(sid, society, m, admin, kind = 'link') {
  const site = codes.memberLink(society.memberUrl, m.bp);
  if (!site) fail('The member site address is not set up yet.');
  if (!codes.normCell(m.cell)) fail('This member has no valid cellphone number. Fix it on the member page first.');
  const token = await createLoginLink(sid, m.bp, Date.now(), { set: true, by: admin.name });
  await withMember(sid, m.bp, async (mm, tx) => {
    addReset(mm, 'link', admin);
    if (kind === 'invite') mm.invite = { ...(mm.invite || {}), sentAt: new Date(), by: admin.name };
    log(sid, admin, kind === 'invite' ? 'Sent invite (sign-in link)' : 'Sent a sign-in link', `${m.bp}: they choose their own secret code with it`, tx);
  });
  const req = await db().doc(`societies/${sid}/codeRequests/${m.bp}`).get();
  if (req.exists && req.data().status === 'waiting') await req.ref.set({ status: 'done', doneBy: admin.name, doneAt: new Date() }, { merge: true });
  const url = `${site}&k=${token}`, text = linkMessage(society, m, url, kind);
  return { url, text, wa: 'https://wa.me/27' + String(codes.normCell(m.cell)).slice(1) + '?text=' + encodeURIComponent(text) };
}
/** The WhatsApp message with a sign-in link. Never a secret code: the member chooses it. */
export function linkMessage(society, m, url, kind = 'link') {
  const how = `Open it, type the last 4 digits of your cellphone number and choose your own secret code (6 digits that only you know). The link works once, for ${LINK_HOURS} hours. Please do not share it, and never tell anyone your code, not even an admin.`;
  return kind === 'invite'
    ? `${rules.hello(m)}. Welcome to ${society.name || 'the society'}. Your BP number is ${m.bp}. To sign in the first time, use this link: ${url} ${how}`
    : `${rules.hello(m)}. Here is your sign-in link for ${society.name || 'our group'}: ${url} ${how}`;
}

export const adminMember = onCall(async (req) => {
  const { sid, bp, op, data } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const B = codes.normBp(bp);
  if (op === 'details') {
    notOwnBp(admin, B, 'its name or cellphone number', 'change');
    const d = data || {};
    const n = String(d.name || '').trim().slice(0, 60), s = String(d.surname || '').trim().slice(0, 40), c = codes.normCell(d.cell);
    if (n.length < 2 || s.length < 2 || !c) fail('Please check the name, surname and cellphone number.');
    // 2.17.0: the main member's own name, once they died, have a support request or had one not accepted for the names, changes
    // only with two full admins (adminfamily.protectedFix).
    // 2.29.0: a new cellphone number is how someone signs in as the member, so it changes only when a different full admin confirms
    // it (admincells.js, To do > Cellphone changes). The name is saved as before.
    const m0 = (await db().doc(`societies/${sid}/members/${B}`).get()).data() || {};
    const cellAsk = c !== codes.normCell(m0.cell) ? await askCellChange(sid, admin, m0, { who: 'main', to: c }) : null;
    const locked = nameLocked({ deceasedAt: m0.mainDeceasedAt, requestNo: m0.mainRequestNo, nameRejectedNo: m0.mainNameRejectedNo, rejectedNo: m0.mainRejectedNo });
    // A name that keeps no first name (of the name now, or of the first one) is another person: two full admins too, so one admin
    // can never put someone else in the main member's place.
    const swap = waiting.sameEntry({ name: `${m0.name} ${m0.surname}`, previousName: m0.previousName, originalName: m0.mainOriginalName }, `${n} ${s}`) ? '' : 'gets a different first name';
    if ((locked || swap) && (n !== m0.name || s !== m0.surname)) {
      const r = await protectedFix(sid, B, admin, { personId: 'main', from: `${m0.name} ${m0.surname}`, name: n, surname: s, why: locked || swap });
      return cellAsk ? { ...r, second: true, note: `${r.note || ''} ${cellAsk.note}`.trim(), cellChange: cellAsk.no } : r;
    }
    if (n !== m0.name || s !== m0.surname) {
      await withMember(sid, B, async (m, tx) => {
        log(sid, admin, 'Edited member', `${B}: ${m.name} ${m.surname} -> ${n} ${s}`, tx);
        // Kept, so a support request shows a name changed shortly before the death (rules.mainAsPerson).
        Object.assign(m, mainRenamed(m), { name: n, surname: s, mainFixedAt: new Date(), mainFixedBy: admin.name });
      });
    }
    return cellAsk ? { ok: true, second: true, note: cellAsk.note, cellChange: cellAsk.no } : { ok: true };
  }
  if (op === 'idnumber') {
    // The main member's ID number: kept only as a peppered hash and the last 4 digits, to notice one person with two
    // memberships (To do, Possible doubles: "Possible same person"). Empty removes it.
    const d = String((data || {}).idNumber || '').replace(/\D/g, '');
    if (d && !rules.saIdOk(d)) fail('That is not a valid 13-digit ID number. Please check it.');
    const key = d ? await idKey(d) : '';
    const all = key ? (await db().collection(`societies/${sid}/members`).where('idHash', '==', key).limit(5).get()).docs.map((x) => x.data()).filter((x) => x.bp !== B) : [];
    const same = all.filter((x) => x.status !== 'left'), gone = await leftOwing(sid, society, all);
    await withMember(sid, B, async (m, tx) => {
      if (key) Object.assign(m, { idHash: key, idLast4: d.slice(-4), idBy: admin.name }); else { delete m.idHash; delete m.idLast4; delete m.idBy; }
      log(sid, admin, key ? 'Saved ID number' : 'Removed ID number', `${B}${key ? ` (…${d.slice(-4)})` : ''}${same.length ? `; same ID as ${same.map((x) => x.bp).join(', ')}` : ''}${gone.map((x) => `; same ID as ${x.bp}, who left owing ${rand(x.amount)}`).join('')}`, tx);
    });
    return { ok: true, same: same.map((x) => x.bp), ...(gone.length ? { leftOwing: gone.map((x) => ({ bp: x.bp, amount: x.amount })) } : {}) };
  }
  if (op === 'left') {
    // 2.34.0 (the owner's trim of 19 Dec 2026): one full admin marks a member as left, with the reason (the page asks twice), as
    // before 2.31.0, when it needed a second full admin. Never their own membership, and not while an ask from before 2.34.0 waits.
    const reason = String((data || {}).reason || '').replace(/\s+/g, ' ').trim();
    if (reason.length < 3) fail('Please give a reason.');
    notOwnBp(admin, B, 'marking it as left');
    await noWaitingFix(sid, 'memberLeft', B);
    return markLeft(sid, admin, B, reason.slice(0, 200));
  }
  if (op === 'back') {
    // A member who left comes back with the same BP number, family list and history (decided 4 Dec). Every contribution
    // they missed is put on their account to pay, and support stays on hold until the newest one is paid.
    const reason = String((data || {}).reason || '').replace(/\s+/g, ' ').trim();
    notOwnBp(admin, B, 'it back', 'bring');
    if (reason.length < 3) fail('Say why they are coming back, for example "Explained why she could not be reached; pays what she missed".');
    const calls = (await db().collection(`societies/${sid}/calls`).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
    const now = new Date();
    return withMember(sid, B, async (m, tx) => {
      if (m.status !== 'left') fail('Only a member who left can be brought back.');
      if (m.refund && !m.refund.paidAt) fail('A refund of their credit is filled in but not paid. Pay it, or ask a developer to cancel it, first.');
      const r = (await tx.get(db().doc(`societies/${sid}/stats/roster`))).data();
      if (((r && r.list) || []).filter((e) => e.st === 'active').length >= Number(society.maxMembers || 400)) fail('The main list is full.');
      const missed = rules.missedWhileAway(m, calls, society);
      const levy = Number(society.levy || 0);
      missed.forEach((c) => { m.arrears = { ...(m.arrears || {}), [c.id]: { amount: Number(c.amount || levy), person: c.person || '', openedAt: c.openedAt || null, due: c.due || null, closedAt: c.closedAt || null, whileAway: true } }; });
      const owing = Object.keys(m.arrears || {}).filter((id) => !(m.calls || {})[id]);
      m.pastLeaving = (m.pastLeaving || []).concat([{ leftAt: m.leftAt || null, reason: m.leftReason || '', backAt: now, backBy: admin.name, backReason: reason.slice(0, 200), familyWaits: true }]).slice(-10);
      delete m.leftAt; delete m.leftReason;
      m.status = 'active';
      m.rejoinedAt = now;
      m.family = waiting.markBack(m.family, now); // the whole family waits again (the owner, 23 December 2026)
      // The hold names the newest contribution owed: money pays the oldest first, so it ends when everything is paid.
      const newest = missed.length ? missed[missed.length - 1].id : owing[owing.length - 1];
      if (newest && !m.onHold) m.onHold = { since: now, callId: newest };
      log(sid, admin, 'Brought back after leaving', `${B}: ${reason.slice(0, 160)}${missed.length ? `; owes ${missed.map((c) => c.id).join(', ')}` : ''}`, tx);
      const from = waiting.waitEnd(waiting.today(now.getTime()), society);
      return { ok: true, ...(from ? { from } : {}), owes: missed.map((c) => ({ id: c.id, amount: Number(c.amount || levy) })) };
    });
  }
  if (op === 'code' || op === 'link') {
    // 2.29.0 (the owner's decision: admins no longer see members' secret codes): "Send sign-in link". The member opens it, types
    // the last 4 digits of their cellphone number and chooses their own secret code. 'code' is the name older admin pages use.
    const m = (await db().doc(`societies/${sid}/members/${B}`).get()).data();
    if (!m || m.status === 'left') fail('Member not found.');
    const r = await signInLink(sid, society, m, admin, 'link');
    return { wa: r.wa, invite: r.wa, link: r.url, text: r.text };
  }
  if (op === 'accepted') {
    // An admin records that a member accepted the privacy notice and the rules outside the app (on WhatsApp, a call or in person).
    const HOW = ['WhatsApp message', 'WhatsApp voice note', 'Phone call', 'In person'];
    const d = data || {};
    const how = HOW.includes(d.how) ? d.how : '';
    if (!how) fail('Choose how the member accepted.');
    if (!rules.validPastDate(String(d.on || ''), 2026)) fail('Please check the date.');
    const on = new Date(Date.parse(String(d.on) + 'T12:00:00+02:00'));
    await withMember(sid, B, async (m, tx) => {
      if (m.status === 'left') fail('This member has left.');
      if (rules.popiaOk(m, society)) fail('This member has already accepted.');
      const rec = { acceptedAt: on, where: `Recorded by ${admin.name}: ${how}`, recordedAt: new Date(), by: admin.name };
      m.popia = { version: society.popiaVersion || '1', ...rec };
      if (society.rulesVersion) m.rules = { version: waiting.rulesWant(society), ...rec };
      log(sid, admin, 'Recorded rules and privacy acceptance', `${B}: ${how} on ${d.on}`, tx);
    });
    return { ok: true };
  }
  if (op === 'dismissCodeRequest') {
    await db().doc(`societies/${sid}/codeRequests/${B}`).set({ status: 'dismissed', doneBy: admin.name, doneAt: new Date() }, { merge: true });
    await log(sid, admin, 'Closed a secret code request', B);
    return { ok: true };
  }
  if (op === 'activate') {
    await withMember(sid, B, async (m, tx) => {
      if (m.status !== 'waiting') fail('Only waiting-list members can be moved onto the main list.');
      const r = (await tx.get(db().doc(`societies/${sid}/stats/roster`))).data();
      if (((r && r.list) || []).filter((e) => e.st === 'active').length >= Number(society.maxMembers || 400)) fail('The main list is full.');
      m.status = 'active';
      const due = rules.regDueFrom(society);
      if (due && !rules.regPaid(m)) m.regFee = { ...(m.regFee || {}), status: 'unpaid', due };
      log(sid, admin, 'Moved from waiting list', B, tx);
    });
    return { ok: true };
  }
  fail('Unknown change.');
});

/** The Google Drive link of a payment whose slip at this path was deleted from the app (2.66.0), or ''. */
async function slipInDrive(sid, path) {
  const no = (path.match(new RegExp(`^societies/${sid}/payments/(P-\\d{4,6})/`)) || [])[1];
  if (!no) return '';
  const pay = (await db().doc(`societies/${sid}/payments/${no}`).get()).data();
  const a = pay && pay.archived;
  return a && a.deletedAt && a.from === path && /^https:\/\/drive\.google\.com\//.test(String(pay.driveUrl || '')) ? pay.driveUrl : '';
}
/** Short-lived link to open an uploaded document. Payment slips: full admins only. */
export const adminFileLink = onCall(async (req) => {
  const { sid, path } = req.data || {};
  const p = String(path || '');
  if (!p.startsWith(`societies/${sid}/`) || p.includes('..')) fail('File not found.');
  // Proofs of payment, and (2.20.0) a family's bank confirmation letter and their written ask for part of the money: bank
  // details, so full admins only.
  const isPay = p.startsWith(`societies/${sid}/payments/`) || /\/(bank-letter-|part\d+-ask-)[^/]*$/.test(p);
  const { admin } = await asAdmin(req, sid, { full: isPay });
  let url;
  try { url = await env.files.signedUrl(p, 600); } catch (e) {
    // 2.66.0: a payment slip deleted from the app 4 months after the payment was settled (slipstore.js) is in the owner's Google
    // Drive: an old link to it (a possible double, a payment's history) gets the Drive link instead of an error.
    const drive = await slipInDrive(sid, p);
    if (drive) return { drive };
    throw e;
  }
  await log(sid, admin, 'Opened document', p.split('/').slice(2, 4).join(' '));
  return { url };
});

export const adminRebuildRoster = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const n = await roster.rebuild(sid);
  await log(sid, admin, 'Rebuilt roster', `${n} members`);
  return { ok: true, members: n };
});

/** Give every active member who has not paid the registration fee more days (full admins, 1 to 60). */
export const adminRegExtend = onCall(async (req) => {
  const { sid, days } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const d = Math.round(Number(days));
  if (!(d >= 1 && d <= 60)) fail('Choose 1 to 60 days.');
  const snap = await db().collection(`societies/${sid}/members`).where('status', '==', 'active').limit(ledger.LEDGER_MAX).get();
  // 2.55.6: a member who is already late gets the days from today (added to a due time long past, they stayed late and paused). Each
  // is read again when saved, so a fee confirmed at the same moment stays paid.
  const now = Date.now(), unpaid = (m) => !!m && m.status === 'active' && (m.regFee || {}).status !== 'paid' && !!(m.regFee || {}).due;
  let n = 0;
  for (const doc of snap.docs.filter((x) => unpaid(x.data()))) {
    const ref = db().doc(`societies/${sid}/members/${doc.id}`);
    if (await db().runTransaction(async (tx) => {
      const m = (await tx.get(ref)).data();
      if (!unpaid(m)) return false;
      tx.update(ref, { regFee: { ...m.regFee, due: new Date(Math.max(now, rules.toMs(m.regFee.due)) + d * 864e5) } });
      return true;
    })) n++;
  }
  await roster.rebuild(sid);
  await log(sid, admin, 'Extended the registration deadline', `${d} days for ${n} members who have not paid`);
  return { ok: true, n, days: d };
});

/* ---------------- scheduled: the hold check (5 days to pay) ---------------- */

const SYSTEM = { name: 'System', email: '' };
const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 16).replace('T', ' '); // South African time (UTC+2)

/**
 * An open contribution saved with less time to pay than members have now (2.16.0: 5 days, up from 48 hours) gets the later due
 * time (rules.callDue: only ever later). Its first due time is kept as firstDue: it still decides who owes it, so nobody starts
 * owing a contribution because of the extra time. In a transaction, so two checks at once change it once. Returns the calls as now.
 */
async function giveOpenCallsTheFullTime(sid, calls) {
  const out = [];
  for (const c0 of calls) {
    if (!(rules.callDue(c0) > rules.toMs(c0.due))) { out.push(c0); continue; }
    const ref = db().doc(`societies/${sid}/calls/${c0.id}`);
    out.push(await db().runTransaction(async (tx) => {
      const c = { id: c0.id, ...((await tx.get(ref)).data() || {}) };
      const to = rules.callDue(c), was = rules.toMs(c.due);
      if (c.open === false || !(to > was)) return c;
      const upd = { due: new Date(to), firstDue: c.firstDue || c.due || null };
      tx.update(ref, upd);
      log(sid, SYSTEM, 'Contribution given more time', `${c.id}: Payment time is now ${rules.PAY_DAYS} days. Due ${was ? saDay(was) + ' → ' : ''}${saDay(to)}`, tx);
      return { ...c, ...upd };
    }));
  }
  return out;
}

/**
 * 2.27.2: members kept owing a contribution that was closed during their extra time go on hold once the extra time is over and it is
 * still not paid (rules.extraArrearsDue). Returns how many were put on hold. facts: what the hold check read (holdFacts).
 */
async function extraArrearsHolds(sid, now, facts) {
  const owing = facts.members.filter((m) => m.arrears && !m.onHold);
  if (!owing.length) return 0;
  // 2.55.6: not while a payment that reached the app in time waits for a check (rules.arrearsLate).
  const ctx = { waiting: facts.waiting, openCalls: facts.open, society: facts.society }, due = rules.extraArrearsDue(owing, now, ctx);
  let n = 0;
  for (const bp of Object.keys(due)) {
    const ok = await holdWith(sid, facts, bp, async (m, tx) => {
      if (await owesStopped(tx, sid, m)) return false; // 2.76.0: stopped just now (callstop.js): the next run looks again
      const held = rules.arrearsHold(m, now, ctx); // 2.30.0: from their own due time, not from when this check ran
      if (!held) return false;
      log(sid, SYSTEM, 'Support on hold', held, tx);
      return true;
    });
    if (ok) n++;
  }
  return n;
}

/**
 * 2.117.0: a member whose hold was put together with an older one after a mistaken undo, and whose payment was brought back since (confirmed before
 * 2.117.0, or restored): their hold is put right (rules.holdSplit). The payments are read only for a member it can be: one with such a hold,
 * with everything the older one was for paid. Not certain: the hold stays as it is.
 */
async function putHoldsRight(sid, now, facts) {
  const back = (m) => rules.holdMerged(m) && !(m.calls || {})[m.onHold.callId] && m.onHold.also.every((id) => (m.calls || {})[id]);
  for (const { bp } of facts.members.filter(back)) {
    const right = await holdWith(sid, facts, bp, async (m, tx) => back(m) && putHoldRight(tx, sid, SYSTEM, m, { payments: await paysInTx(tx, sid, bp), calls: facts.calls, society: facts.society, now }));
    if (right) await recheckRequests(sid, SYSTEM, bp, 'hold date');
  }
}

/** 2.76.0: is this member still kept owing a contribution that was stopped at the same moment (callstop.js has not reached them yet)? */
async function owesStopped(tx, sid, m) {
  const ids = Object.keys(m.arrears || {});
  return ids.length > 0 && (await tx.getAll(...ids.map((id) => db().doc(`societies/${sid}/calls/${id}`)))).some((d) => d.exists && !!d.data().stopped);
}

/** 2.65.0: withMember for the hold check: the member as saved goes back into facts, so later steps see it as it is now. */
async function holdWith(sid, facts, bp, fn) {
  let saved = null;
  const out = await withMember(sid, bp, async (m, tx) => { saved = m; return fn(m, tx); });
  if (saved) putFact(facts, saved);
  return out;
}

/**
 * 2.30.0: is there anything the hold check could do? An open contribution, or one closed in the last 10 days (members kept owing it
 * inside extra time go on hold when that ends: at most 7 days after it was due). Otherwise the check reads nothing more, so running
 * it every 15 minutes costs almost nothing. calls: every contribution (holdFacts).
 */
const EXTRA_CLOSED_DAYS = 10;
async function holdWorkToDo(sid, now, calls) {
  if (calls.some((c) => c.open !== false || rules.toMs(c.closedAt) > now - EXTRA_CLOSED_DAYS * 864e5)) return true;
  // A member marked as left by mistake got new days to pay a contribution closed longer ago (leftundo.js).
  return rules.toMs(((await db().doc(`societies/${sid}/private/leftundo`).get()).data() || {}).until) > now;
}

/**
 * 2.65.0: what the hold check reads, each once a run (before, the members, the payments waiting for a check, the contributions and
 * the society were each read two or three times, and once more for each member with money paid ahead):
 *   calls: every contribution   open: the open ones, oldest first (as openCallsOldestFirst)   society
 *   members: the active members   waiting: payments waiting for a check (readPeople adds these two, only when there is work to do)
 * Members saved during the run are put back (putFact), so each step sees them as they are now.
 */
async function holdFacts(sid) {
  const [calls, society] = await Promise.all([
    db().collection(`societies/${sid}/calls`).get().then((x) => x.docs.map((d) => ({ id: d.id, ...d.data() }))),
    db().doc(`societies/${sid}`).get().then((x) => x.data() || {})]);
  const open = calls.filter((c) => c.open === true).sort((a, b) => rules.toMs(a.openedAt) - rules.toMs(b.openedAt));
  return { calls, open, society, members: [], waiting: [] };
}
async function readPeople(sid, facts) {
  const [members, waiting] = await Promise.all([
    db().collection(`societies/${sid}/members`).where('status', '==', 'active').limit(ledger.LEDGER_MAX).get().then((x) => x.docs.map((d) => d.data())),
    db().collection(`societies/${sid}/payments`).where('status', '==', 'to-check').limit(ledger.LEDGER_MAX).get().then((x) => x.docs.map((d) => d.data()))]);
  Object.assign(facts, { members, waiting });
}

/**
 * Every 30 minutes (2.30.0: also every 15 minutes from the database's own job, holdCheck): members who have not paid an open
 * contribution within 5 days (rules.PAY_DAYS) go on hold, from their own due time (rules.holdStart), not from when this ran.
 * A member whose payment for it reached the app before that time and waits for a check is not put on hold (rules.paidInTime).
 * 2.65.0: everything is read once (holdFacts) and a transaction is opened only for a member something will change for: each step
 * first asks the same rule on what was read, and asks it again inside the transaction on the member as saved.
 * Returns how many were put on hold.
 */
async function applyHolds(sid, now, facts) {
  if (!(await holdWorkToDo(sid, now, facts.calls))) return 0;
  await readPeople(sid, facts);
  await putHoldsRight(sid, now, facts);
  const late = await extraArrearsHolds(sid, now, facts);
  const calls = await giveOpenCallsTheFullTime(sid, facts.open);
  facts.open = calls;
  if (!calls.length) return late;
  // Members whose credit (money paid ahead) covers an open contribution are paid from it first, oldest contribution
  // first, so nobody with enough credit is put on hold (for example credit an admin added after the call opened).
  const society = facts.society;
  for (const c of calls) await applyCredit(sid, c.id, Number(c.amount || society.levy || 0), society, c, facts);
  const members = facts.members, waiting = facts.waiting;
  const due = rules.holdsDue(members.filter((m) => !m.onHold), calls, now, society, waiting);
  // A hold for a contribution that was due before the member joined is lifted: they do not owe it (decided 2 Dec).
  const byId = Object.fromEntries(calls.map((c) => [c.id, c]));
  for (const m0 of members.filter((m) => m.onHold && byId[m.onHold.callId] && !rules.joinedInTime(m, byId[m.onHold.callId]))) {
    await holdWith(sid, facts, m0.bp, async (m, tx) => {
      if (!m.onHold || !byId[m.onHold.callId] || rules.joinedInTime(m, byId[m.onHold.callId])) return;
      const live = (await callsInTx(tx, sid, calls)).filter((c) => c.open); // 2.76.0: as they are now, never one stopped at the same moment
      log(sid, SYSTEM, 'Support hold lifted', `${m.bp}: joined after ${m.onHold.callId} was due, so does not owe it`, tx);
      rules.endHold(m, 'joined-late', new Date(now)); // 2.23.0: kept, marked void (the app's own correction never stops a death)
      // 2.57.2 (finding G): another open contribution they do owe and is late keeps them on hold, in the same save, as when a payment
      // ends a hold (2.55.2). Before, support showed as back until the next check (they were not in `due`, read while still on hold).
      if (rules.holdAgain(m, live, { society, waiting, now })) log(sid, SYSTEM, 'Support on hold', rules.holdAgainText(m), tx);
    });
  }
  // A hold for an open contribution that is not due yet, now that members have 5 days (2.16.0), is lifted, unless something
  // else keeps the member on hold (rules.holdEndsEarly: another contribution past its due time, or one kept owing at closing).
  for (const m0 of members.filter((m) => rules.holdEndsEarly(m, calls, now, society))) {
    await holdWith(sid, facts, m0.bp, async (m, tx) => {
      if (!rules.holdEndsEarly(m, calls, now, society)) return;
      const c = byId[m.onHold.callId];
      log(sid, SYSTEM, 'Support hold lifted', `${m.bp}: Payment time is now ${rules.PAY_DAYS} days, so ${c.id} is not due until ${saDay(rules.callDue(c))}`, tx);
      rules.endHold(m, 'not-due', new Date(now)); // 2.23.0: kept, marked void (the app's own correction never stops a death)
    });
  }
  let n = 0;
  for (const bp of Object.keys(due)) {
    const ok = await holdWith(sid, facts, bp, async (m, tx) => {
      if (m.onHold || (m.calls || {})[due[bp]]) return false;
      if (((await tx.get(db().doc(`societies/${sid}/calls/${due[bp]}`))).data() || {}).stopped) return false; // 2.76.0: stopped at the same moment
      m.onHold = rules.holdStart(m, byId[due[bp]], now, society); // 2.30.0: from the member's own due time (2.55.2: never before the joining fee was paid)
      log(sid, SYSTEM, 'Support on hold', `${bp}: ${due[bp]} not paid in ${rules.PAY_DAYS} days (on hold from ${saDay(rules.toMs(m.onHold.since))})`, tx);
      return true;
    });
    if (ok) n++; // 2.30.0: counted after the save, so a retried transaction is not counted twice
  }
  return late + n;
}

/**
 * The whole check: a stopped contribution is finished (2.76.0, callstop.finishStops), the next contribution in line opens when its turn has come (2.50.0, callline.openNext), then applyHolds.
 * quiet: a problem opening the next contribution never stops the holds (it is logged, and the run is not complete).
 * Returns { onHold, facts, complete }.
 */
async function runHoldCheck(sid, now, { quiet = false } = {}) {
  let facts = await holdFacts(sid), complete = true;
  // 2.76.0: a stopped contribution whose money was not all given back yet (the server stopped part way): go on with it first
  // (callstop.js), and read again, so what this run goes on with is as it is after that. One still not finished means the next run is
  // in full too (never skipped, holdSkip); a finished one is looked at again on every full run for WATCH_MS (a change starts one).
  try {
    const s = await finishStops(sid, now, facts.calls);
    if (s.ran) facts = await holdFacts(sid);
    if (s.left) complete = false;
  } catch (e) {
    complete = false;
    console.error('finishStops', sid, e && e.message);
    await recordFault(sid, 'stopCall', e);
  }
  try {
    // A contribution opened just now changes the contributions and the members (money paid ahead pays it): read them again.
    if (await openNext(sid, now, facts)) facts = await holdFacts(sid);
  } catch (e) {
    if (!quiet) throw e;
    complete = false;
    console.error('openNext', sid, e && e.message);
  }
  return { onHold: await applyHolds(sid, now, facts), facts, complete };
}

/**
 * 2.65.0: the next time the hold check could change something by itself, with no record changed: a contribution's due time (members
 * go on hold, and the next one in line opens), the end of extra time an admin gave (member.extra), and of extra time on a
 * contribution kept owing (arrears extraUntil). Every such time is taken, also ones that may not matter, so none is missed. ms, or 0
 * for none. facts: as at the end of a run.
 */
export function nextHoldTime(facts, now) {
  const times = (facts.open || []).map((c) => rules.callDue(c));
  for (const m of facts.members || []) {
    Object.values(m.extra || {}).forEach((x) => times.push(rules.whenMs(x && x.until)));
    Object.values(m.arrears || {}).forEach((a) => times.push(rules.whenMs(a && a.extraUntil)));
  }
  const later = times.filter((t) => t > now);
  return later.length ? Math.min(...later) : 0;
}

/**
 * 2.65.0: the hold check runs in full at least this often, even when nothing changed and nothing falls due (a safety net: a rule
 * that depends on the time and is not in nextHoldTime is still applied within the hour).
 */
export const HOLD_FULL_EVERY = 60 * 60e3;
/** What the hold check reads (holdFacts, readPeople, openNext, holdWorkToDo): a change to any of them means the next run is in full. */
const STAMP_PARENTS = ['members', 'payments', 'calls', 'requests'], STAMP_PATHS = ['', '/private/line', '/private/leftundo'];

/**
 * 2.65.0: a short summary of what the hold check reads, from the database (doc_stamp, migration 20261224120000_doc_stamp.sql: how many
 * records, the sum of their versions and the latest change), so a run can see that nothing changed without reading it all. Any save
 * changes it. null when it cannot be had (an older database, or a problem): then the check runs in full.
 */
export async function holdStamp(sid) {
  const d = db();
  if (typeof d.rpc !== 'function') return null;
  try {
    const r = await d.rpc('doc_stamp', { parents: STAMP_PARENTS.map((p) => `societies/${sid}/${p}`), paths: STAMP_PATHS.map((p) => `societies/${sid}${p}`) });
    return r && typeof r === 'object' ? r : null;
  } catch (e) {
    console.error('holdStamp', sid, e && e.message);
    return null;
  }
}

/**
 * 2.65.0: may this run be skipped? Only when the last full run finished (last.stamp), less than HOLD_FULL_EVERY ago, nothing it reads
 * has changed since it started (the same stamp), and no time it found (last.next, nextHoldTime) has come. A hold is then never late:
 * a save changes the stamp, and a due time ends the skipping. last: private/holdcheck. now: ms.
 */
export function holdSkip(last, stamp, now) {
  if (!last || !last.stamp || !stamp) return false;
  const full = rules.toMs(last.full), next = rules.toMs(last.next);
  if (!(full > 0) || now < full || now - full >= HOLD_FULL_EVERY) return false;
  if (next && now >= next) return false;
  return same(last.stamp, stamp);
}

/**
 * The hold check is run before admin and member screens load (at most every 30 minutes per society), so nobody ever sees an
 * out-of-date hold. 2.30.0: also from the database's own job every 15 minutes and at midnight (daily.js holdCheck), so holds no
 * longer wait for someone to open the app. 2.65.0: a run with nothing changed and nothing due is skipped (holdSkip): one small read
 * of private/holdcheck, the stamp, and the note of when it ran. private/holdcheck: { at: the last run, full: the last full run that
 * finished, stamp: holdStamp when it started, next: nextHoldTime }.
 */
export async function maybeApplyHolds(sid, now = Date.now(), every = 30 * 60e3) {
  const ref = db().doc(`societies/${sid}/private/holdcheck`);
  const last = (await ref.get()).data();
  if (last && last.at && now - rules.toMs(last.at) < every) return 0;
  const stamp = await holdStamp(sid); // before anything is read, so a change made during this run is seen by the next one
  if (holdSkip(last, stamp, now)) {
    await ref.set({ at: new Date(now) }, { merge: true });
    return 0;
  }
  await ref.set({ at: new Date(now) }); // no stamp until this run finishes: if it stops halfway, the next one runs in full
  // 2.50.0: the next contribution in line opens once the one before it has had its days to pay. A problem there never stops the holds.
  const r = await runHoldCheck(sid, now, { quiet: true });
  if (stamp && r.complete) {
    const next = nextHoldTime(r.facts, now);
    await ref.set({ at: new Date(now), full: new Date(now), stamp, next: next ? new Date(next) : null });
  }
  return r.onHold;
}
export const adminRunHoldCheck = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const { onHold } = await runHoldCheck(sid, Date.now());
  // 2.64.0: the tap itself is logged too (the holds it puts on or lifts are logged one by one, as before).
  await log(sid, admin, 'Checked unpaid now', `${Number(onHold) || 0} on hold after the check`);
  return { onHold };
});

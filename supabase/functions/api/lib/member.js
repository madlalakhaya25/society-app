// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Member-side actions: everything that changes data or needs checks across members.
import { potOn, POT_ADD } from './pot.js';
import { askForSlip } from './boost.js';
import * as codes from './codes.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as checks_ from './checks.js';
import { stopContext, heldNote } from './confirmgate.js';
import * as waiting from './waiting.js';
import { fmtDay, rand } from './fmt.js';
import { FieldValue } from './store.js';
import { onCall, HttpsError, fail, db, env } from './core.js';
import { log, memberBy } from './adminauth.js';
import { lineNow } from './callline.js';
import { linkFromMember, notSameNote } from './linkslip.js'; // 2.102.0
export const MAX_PAY_BYTES = 3 * 1024 * 1024;
/** 2.68.0: what the "slip picture looks like" check reads of other payments (checks.nearCopies and the admin's note). */
export const NEAR_FIELDS = ['no', 'bp', 'amount', 'phash', 'fileHash', 'status'];
/**
 * Waiting and confirmed payments whose slip picture looks like this one (checks.nearCopies), for a slip being sent.
 * 2.68.0: reads only payments that have a fingerprint (phash > '': nearCopies needs one) and only NEAR_FIELDS, page by page. Before,
 * every waiting and confirmed payment was read whole (1.05 MB on 24 Dec 2026), and from 5,000 of them every slip would have failed.
 */
export async function nearSlips(sid, phash, fileHash) {
  const q = db().collection(`societies/${sid}/payments`).where('status', 'in', ['to-check', 'confirmed']).where('phash', '>', '');
  return checks_.nearCopies('', phash, fileHash, (await ledger.only(q, NEAR_FIELDS).limit(ledger.LEDGER_MAX).get()).docs.map((x) => x.data()));
}
/** What a super admin viewing as a member is told when something would change. */
export const VIEW_ONLY = 'Viewing as a member is read only. Nothing can be changed.';
export const MAX_CERT_BYTES = 8 * 1024 * 1024;
const FILE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'image/heif': '.heif', 'application/pdf': '.pdf' };

/** The signed-in member, from their token. A super admin viewing as the member (viewAs) changes nothing (app.js refuses it first). */
export function who(req) {
  const t = req.auth && req.auth.token;
  if (!t || t.role !== 'member' || !t.sid || !t.bp) throw new HttpsError('unauthenticated', 'Please sign in again.');
  if (t.viewAs) throw new HttpsError('permission-denied', VIEW_ONLY);
  return { sid: t.sid, bp: t.bp };
}

/** Read society settings + member, with the POPIA check most actions need. */
export async function load(sid, bp, { needPopia = true } = {}) {
  const [s, m] = await db().getAll(db().doc(`societies/${sid}`), db().doc(`societies/${sid}/members/${bp}`));
  if (!s.exists || !m.exists) throw new HttpsError('not-found', 'We could not find your membership. Please ask an admin for help.');
  const society = s.data(), member = m.data();
  if (member.status === 'left') fail('This membership has ended. Please speak to an admin.');
  // 2.28.0: say what is still to accept (it said "the privacy notice" when only the rules were missing).
  if (needPopia && !rules.popiaOk(member, society)) {
    if (!rules.rulesAccepted(member, society)) {
      if (rules.privacyOk(member, society)) fail('Please accept the updated rules first.');
      fail('Please accept the updated rules and the privacy notice first.');
    }
    fail('Please accept the privacy notice first.');
  }
  return { society, member };
}

/**
 * Next number in a series (P-0001, C-0001), safe when many people submit at once. 2.30.0: col, the collection the numbers are
 * for: a number that already has a record there (a counter behind the records) is skipped, so a record is never written over.
 */
async function nextNo(sid, key, prefix, col = '') {
  const ref = db().doc(`societies/${sid}/private/counters`);
  return db().runTransaction(async (tx) => {
    let n = ((await tx.get(ref)).data()?.[key] || 0) + 1;
    for (let k = 0; col && k < 50 && (await tx.get(db().doc(`societies/${sid}/${col}/${prefix}${String(n).padStart(4, '0')}`))).exists; k++) n += 1;
    tx.set(ref, { [key]: n }, { merge: true });
    return prefix + String(n).padStart(4, '0');
  });
}

/**
 * Check and decode an uploaded file (base64 from the page). 2.81.0 (the security review of 24 Dec 2026): what the file really is comes
 * from its first bytes (sniffType), not from the name or type the phone gave it: a WebP or PNG saved as ".jpg" is still accepted, and
 * kept with the extension and type it really has. Only a file that is none of the allowed kinds is refused.
 */
export function takeFile(file, maxBytes, tooBig) {
  if (!file || !file.data) fail('Please add a photo or PDF.');
  let buf;
  try { buf = Uint8Array.from(atob(String(file.data)), (c) => c.charCodeAt(0)); } catch { fail('The file could not be read. Please try again.'); }
  if (!buf.length) fail('The file is empty. Please try again.');
  if (buf.length > maxBytes) fail(tooBig);
  const type = sniffType(buf);
  if (!type) fail('Please use a photo or a PDF file.');
  return { buf, ext: FILE_TYPES[type], type };
}

// HEIF brands (ISO/IEC 23008-12) at bytes 8 to 11, after "ftyp": still pictures and sequences from phones.
const HEIC_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx'], HEIF_BRANDS = ['mif1', 'msf1'];
/**
 * What a file really is from its first bytes, one of FILE_TYPES, or '' when it is none of them. JPEG FF D8 FF; PNG 89 50 4E 47 0D 0A
 * 1A 0A; WebP RIFF....WEBP; HEIC/HEIF ....ftyp + a HEIF brand; PDF "%PDF" in the first 1024 bytes (the format allows a little before it).
 */
export function sniffType(buf) {
  const at = (i, ...b) => b.every((x, j) => buf[i + j] === x), txt = (i, t) => at(i, ...[...t].map((c) => c.charCodeAt(0)));
  const brand = () => String.fromCharCode(...buf.slice(8, 12));
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (txt(0, 'RIFF') && txt(8, 'WEBP')) return 'image/webp';
  if (txt(4, 'ftyp')) return HEIC_BRANDS.includes(brand()) ? 'image/heic' : HEIF_BRANDS.includes(brand()) ? 'image/heif' : '';
  for (let i = 0; i < Math.min(buf.length - 3, 1024); i++) if (txt(i, '%PDF')) return 'application/pdf';
  return '';
}

/** SHA-256 of a file's bytes, to notice the same file sent again. */
export const fileHashOf = async (buf) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf))).map((b) => b.toString(16).padStart(2, '0')).join('');

/**
 * 2.81.0: the checks of a proof that need nothing from the store (amount, date, the file), so a link is not claimed for a proof that
 * cannot be saved (paylink.js, buddy.js). saveSlip checks them again.
 */
export function checkSlip(d) {
  const amount = Math.round(Number(d.amount) * 100) / 100;
  if (!(amount > 0 && amount < 100000)) fail('Please check the amount.');
  if (!rules.validPastDate(String(d.paidOn || ''), 2020)) fail('Please check the date you paid.');
  takeFile(d.file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please send a photo of the slip instead.');
}

/**
 * Same request sent twice (weak signal, page retried) returns the first answer instead of saving twice. 2.30.0: the request's id
 * is taken first with create (only one of two copies sent at once can), so the second never runs fn while the first is still
 * saving; it is asked to wait and look. If fn fails, the id is let go, so trying again works.
 */
export async function once(sid, rid, fn) {
  const id = String(rid || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 40);
  if (!id) return fn();
  const ref = db().doc(`societies/${sid}/private/requests/ids/${id}`);
  const prev = await ref.get();
  if (prev.exists && prev.data().result !== undefined) return prev.data().result;
  try {
    await ref.create({ busy: true, at: FieldValue.serverTimestamp() });
  } catch (e) {
    if (!/already exists/i.test(String(e && e.message))) throw e;
    const now = (await ref.get()).data() || {};
    if (now.result !== undefined) return now.result;
    // A first copy that stopped half way (more than 2 minutes ago) does not block the request for ever.
    if (!(Date.now() - rules.toMs(now.at) > 120e3)) fail('This was already sent and is still being saved. Please wait a moment, then look under My payments or Your requests.');
  }
  let result;
  try { result = await fn(); } catch (e) { await ref.delete().catch(() => {}); throw e; }
  await ref.set({ result, at: FieldValue.serverTimestamp() });
  return result;
}

/**
 * The member accepts the privacy notice and, when the society asks for rules, the rules box. 2.28.0: the rules are recorded against
 * the version of the box the page showed (data.rulesVersion, checked by rules.rulesSeen), so a member who accepts before a super admin
 * asks everyone again is not recorded against older rules than the ones they read.
 */
export const acceptPopia = onCall(async (req) => {
  const { sid, bp } = who(req);
  const { society, member } = await load(sid, bp, { needPopia: false });
  if (req.data?.agree !== true) fail('Please tick the box to show you agree.');
  if (society.rulesVersion && req.data?.rules !== true) fail('Please tick the box to accept the updated rules.');
  const seen = rules.rulesSeen(req.data?.rulesVersion, society);
  if (seen === 'old') fail('The rules have been updated. Please close the app, open it again and read the new rules.');
  if (!rules.popiaOk(member, society)) {
    const at = FieldValue.serverTimestamp();
    await db().doc(`societies/${sid}/members/${bp}`).update({
      popia: { version: society.popiaVersion || '1', acceptedAt: at, where: 'Member page' },
      ...(seen ? { rules: { version: seen, acceptedAt: at, where: 'Member page' } } : {}),
    });
    await log(sid, memberBy(bp), 'Member accepted the privacy notice', `${bp}${seen ? ` and the rules (${seen})` : ''}`); // 2.64.0
  }
  return { ok: true, ...(seen ? { rulesVersion: seen } : {}) };
});

/**
 * Proof of payment for the registration fee and/or contribution calls. 2.102.0 (linkslip.js): sameAs, the payment recorded from the bank
 * that the member says this is: the slip is linked to it and no new payment is made. notSame: the ones they said it is not.
 */
export const submitPayment = onCall(async (req) => {
  const { sid, bp } = who(req);
  const d = req.data || {};
  return once(sid, d.rid, async () => {
    const { society, member } = await load(sid, bp);
    const link = d.sameAs ? await linkFromMember(sid, bp, d) : {};
    if (link.result) return link.result;
    return saveSlip(sid, bp, d, society, member, '', { note: link.note || await notSameNote(sid, bp, d) });
  });
});

/** Save a proof of payment for this member (submitPayment, and 2.52.0 buddyPay: buddy, the name of the person who paid for them). */
/**
 * payLink (2.81.0): { by, byEmail }, the admin who made the member's pay link the proof came with: kept on the payment (payLinkBy), so
 * that admin never confirms it (claim.js confirmBlock). note (2.102.0): what the member said about a payment recorded already, for the admins.
 */
export async function saveSlip(sid, bp, d, society, member, buddy = '', { payLink = null, note: said = '' } = {}) {
  const [callsSnap, pendingSnap] = await Promise.all([
    db().collection(`societies/${sid}/calls`).where('open', '==', true).get(),
    db().collection(`societies/${sid}/payments`).where('bp', '==', bp).where('status', '==', 'to-check').get(),
  ]);
  const owed = rules.owedItems(society, member, callsSnap.docs.map((x) => ({ id: x.id, ...x.data() })), pendingSnap.docs.map((x) => x.data()));
  const amount = Math.round(Number(d.amount) * 100) / 100; // 2.30.0: to the cent
  if (!(amount > 0 && amount < 100000)) fail('Please check the amount.');
  const pend = pendingSnap.docs.map((x) => x.data());
  // 2.55.0, help to finish (boost.js): what the member chose to give a family, on top of everything they owe. It counts only while it
  // is open to them and the rest of the payment covers all they owe; otherwise the money is theirs as always (what they owe, then
  // paid ahead). It becomes credit when the payment is confirmed, and the gift is taken from that credit then.
  // 2.62.0: one payment can help several families (d.helps: their request numbers; older pages send one, d.boost).
  const helpNos = helpChosen(d);
  // Not twice: while a payment with help for a family is being checked, the money of the next one is the member's own for that family.
  const wants = [];
  for (const no of helpNos) {
    if (pend.some((x) => rules.helpsOf(x).some((h) => h.no === no))) continue;
    const w = await askForSlip(sid, society, member, no);
    if (w > 0) wants.push({ no, amount: w });
  }
  const want = Math.round(wants.reduce((t, h) => t + h.amount, 0) * 100) / 100;
  // 2.55.10: the rule is rules.helpCounts, the same function the member's Pay screen uses (money.js), so Pay says what happens here.
  // 2.62.0: for all the families together: everything owed plus every help ticked, or none of the help counts.
  const give = rules.helpCounts(amount, want, owed);
  const gives = give ? wants : [], helpMap = Object.fromEntries(gives.map((h) => [h.no, h.amount]));
  const helpTxt = rules.helpWords(gives), nosTxt = helpNos.join(' and ');
  const rest = Math.round((amount - give) * 100) / 100;
  // What the member typed is the amount; with nothing chosen it is for everything owed (registration, then the oldest
  // contribution), or with nothing owed it is paid ahead. (Older pages still send ticked items.)
  let ask = (Array.isArray(d.items) ? d.items : []).map(String);
  const picked = ask.length > 0; // chosen by hand (older pages); otherwise the credit limit below decides
  if (!ask.length) {
    if (!owed.length && (member.status !== 'active' || !(Number(society.levy || 0) > 0)) && !give) fail('There is nothing to pay right now.');
    ask = rest > 0.004 ? rules.defaultItems(owed, rest, society.levy) : []; // only help to finish: nothing else
  }
  const items = owed.map((o) => o.no).filter((n) => ask.includes(n)); // oldest first, the order the money pays them
  const adv = rules.advanceCount(ask);
  if (adv) {
    if (picked && adv > rules.advanceRoom(society, member, pend)) fail(`You can pay at most ${rules.MAX_ADVANCE} contributions in advance, counting any credit you already have.`);
    items.push('ADV' + adv);
  }
  if (!items.length && !give) fail('Please tick what you paid for.');
  const paidOn = String(d.paidOn || '');
  if (!rules.validPastDate(paidOn, 2020)) fail('Please check the date you paid.');
  const method = ['EFT', 'Cash deposit', 'Cash to an admin'].includes(d.method) ? d.method : 'Other';
  const f = takeFile(d.file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please send a photo of the slip instead.');
  // The same file sent again: refused for this member (already sent), flagged when it is on someone else's payment.
  const fileHash = await fileHashOf(f.buf);
  const sameFile = (await db().collection(`societies/${sid}/payments`).where('fileHash', '==', fileHash).limit(ledger.LEDGER_MAX).get()).docs.map((x) => x.data())
    .filter((x) => !['rejected', 'undone', 'withdrawn'].includes(x.status)); // 2.82.0: a withdrawn recording is gone
  if (sameFile.some((x) => x.bp === bp)) fail('You already sent this slip. Look under My payments: it is waiting for a check or already counted.');

  const due = Math.round((owed.filter((o) => items.includes(o.no)).reduce((t, o) => t + o.amount, 0) + adv * Number(society.levy || 0)) * 100) / 100;
  const checks = said ? [said] : [];
  if (buddy) checks.push(`Paid by a buddy, ${buddy}, with the member's own link`);
  if (payLink) checks.push(`Sent with the member's own pay link (no sign-in), made by ${payLink.by || 'an admin'}`); // 2.81.0 (paylink.js)
  const toPot = d.pot === true && potOn(society), keep = rules.keepsRound({ method }), plans = (keepRound) => rules.planFor(rest, items, owed, society, { keepRound });
  let a = plans(toPot || keep); // 2.103.0: on a bank transfer R5 or less over is the member's own money, unless it is for the pot
  // 2.54.0: R5 the member chose to add for the boost pot. It counts only when it is left over after everything the payment pays.
  const pot = toPot && Math.abs(a.roundup - POT_ADD) < 0.005 ? POT_ADD : 0;
  if (toPot && !pot) a = plans(keep);
  if (pot) checks.push(`${rand(POT_ADD)} of this is for the boost pot (the member's choice)`);
  if (give) checks.push(gives.length > 1 ? `${rand(give)} of this is to help finish: ${helpTxt.replace(' to help finish', '')} (the member's choice)` : `${helpTxt.replace(/^(R[\d,.]+) to help finish/, '$1 of this is to help finish')} (the member's choice)`);
  // 2.55.10: asked for, but the payment did not cover everything owed plus the help: said for the admin, in case the member asks.
  else if (want > 0) checks.push(`Help to finish for ${nosTxt} not counted: ${rand(amount)} is less than ${rand(owed.reduce((t, o) => t + o.amount, 0) + want)} (everything owed plus the ${rand(want)} help), so it is all the member's own payment`);
  // 2.62.0: money paid ahead only (nothing owed) is never "short" (rules.amountNote ahead).
  const note = items.length ? rules.amountNote(rest - pot, due, { ahead: items.every((x) => /^ADV/.test(x)), keepRound: keep, cash: rules.cashPaid({ method }) }) : '';
  if (note) checks.push(note);
  // 2.62.0: help counted and money is left over: it may be meant for another family (Early help can keep that part, earlyrules.js).
  if (give && a.credit >= 5) checks.push(`${rand(a.credit)} more is money paid ahead. If the member meant it for another family, a super admin can mark it as early help`);

  const over = rules.overLimitNote(a.credit, rules.creditRoom(society, member, pend), society.levy); // already paid: kept, never refused
  if (over) checks.push(over);
  // A possible double (the same money also sent to an admin): never refused, only flagged for the admin who confirms it.
  const mine = (await db().collection(`societies/${sid}/payments`).where('bp', '==', bp).get()).docs.map((x) => x.data());
  const help = give ? { helps: Object.keys(helpMap), plan: { helps: helpMap } } : {}; // so one gift for each of two families is no possible double
  const doubles = rules.possibleDoubles({ bp, amount, paidOn, ...help }, mine).map(rules.doubleOf);
  if (doubles.length) checks.push(rules.doubleNote(doubles));
  for (const x of sameFile) { checks.push(`Same proof file as ${x.no} (${x.bp}, ${rand(x.amount)})`); if (!doubles.some((y) => y.no === x.no)) doubles.push(rules.doubleOf(x)); }
  // The same slip picture again, cropped, resized or screenshotted (a fingerprint made on the member's phone), and a slip
  // dated before the contribution it pays was opened: flagged for the admin, never refused (checks.js).
  const phash = /^[0-9a-f]{16}$/.test(String((d.file || {}).phash || '')) ? d.file.phash : '';
  if (phash) {
    const near = await nearSlips(sid, phash, fileHash);
    for (const x of near.slice(0, 3)) checks.push(`Slip picture looks like ${x.no} (${x.bp}, ${rand(x.amount)})`);
  }
  const early = checks_.slipBeforeCall([paidOn], items, callsSnap.docs.map((x) => ({ id: x.id, ...x.data() })));
  if (early) checks.push(early.replace('Slip date', 'Date paid'));
  const plan = { ...(pot ? { pot } : {}), ...(give ? { helps: helpMap } : {}), paid: a.paid, took: a.took, credit: a.credit, roundup: a.roundup, short: a.short, parts: a.parts };
  // Never refused, but held: when it may be the same money as an earlier payment (the same amount within 2 days, the same proof
  // file, or paid ahead within 3 days of about the same amount), nobody can confirm it until an admin decides on the Doubles
  // page (2.6.0). The member's page says it is being checked against their other payment.
  const draft = { bp, amount, paidOn, items, plan, ...(give ? { helps: Object.keys(helpMap) } : {}), fileHash, doubles, status: 'to-check', receivedAt: new Date() };
  const held = heldNote(rules.doubleStops(draft, { ...(await stopContext(sid, draft)), member }));
  if (held) checks.push(`Held: decide on the Doubles page before confirming (${held.pairs.join(', ')})`);
  const no = await nextNo(sid, 'nextPay', 'P-', 'payments');
  const path = `societies/${sid}/payments/${no}/${no} ${bp}${f.ext}`;
  await env.files.upload(path, f.buf, f.type);
  await db().doc(`societies/${sid}/payments/${no}`).set({
    no, bp, member: `${member.name} ${member.surname}`.trim(), items, amount, due, plan, paidOn, method,
    from: codes.normCell(member.cell), file: path, fileHash, ...(phash ? { phash } : {}), checks: checks.join('; '), doubles, ...(buddy ? { buddy } : {}), ...(payLink ? { payLinkBy: { by: String(payLink.by || ''), byEmail: String(payLink.byEmail || '').toLowerCase() } } : {}), ...(pot ? { pot } : {}), ...(give ? { helps: Object.keys(helpMap) } : {}), ...(held ? { held } : {}), status: 'to-check',
    receivedAt: FieldValue.serverTimestamp(),
  });
  // 2.64.0: in the activity log too (amounts and numbers only; never the buddy's name, which stays on the payment for the admins).
  await log(sid, buddy ? { name: `Buddy for ${bp}`, email: '' } : memberBy(bp), buddy ? 'A buddy sent a payment' : payLink ? 'Member sent a payment with their pay link' : 'Member sent a payment',
    `${no} ${bp}: ${rand(amount)}${give ? ` (${rand(give)} to help finish ${Object.keys(helpMap).join(', ')})` : ''}${pot ? ` (${rand(pot)} for the boost pot)` : ''}${held ? ' · held: may be a double' : ''}`);
  // boost (2.55.10): the help that counted (0: none), so the member's "Payment received" says help only when it counts.
  // 2.62.0: helps, what counted for each family ({ C-…: rands }).
  return { payNo: no, amount, items, boost: give, helps: helpMap, ...(held ? { held: true } : {}) };
}

/**
 * 2.62.0: the families a member chose to help with a payment: d.helps (request numbers, since 2.62.0) or d.boost (one, older pages).
 * Each once, at most 6.
 */
export function helpChosen(d) {
  const raw = Array.isArray(d && d.helps) ? d.helps : d && d.boost ? [d.boost] : [];
  return [...new Set(raw.map(String).filter((x) => /^C-\d{4,6}$/.test(x)))].slice(0, 6);
}

/** Report a death (support request), with the death certificate. */
export const submitRequest = onCall(async (req) => {
  const { sid, bp } = who(req);
  const d = req.data || {};
  return once(sid, d.rid, async () => {
    const r = await fileDeathRequest(sid, bp, d, 'Member');
    await log(sid, memberBy(bp), 'Member reported a death', `${r.requestNo} by ${bp}`); // 2.64.0: the number only (the name is on the request)
    return r;
  });
});

/** When the member's joining fee was confirmed (for the "fully active on the date of death" check). */
export async function feePaidAt(sid, member) {
  const no = (member.regFee || {}).paymentNo;
  if (!no) return 0;
  const p = (await db().doc(`societies/${sid}/payments/${no}`).get()).data();
  return p ? rules.toMs(p.decidedAt) || Date.parse(String(p.paidOn || '') + 'T12:00:00+02:00') || 0 : 0;
}

/**
 * 2.55.6: the request that still holds this person ('' when they can be reported). A number that points at a rejected request
 * counts as free: before 2.55.6 an ordinary rejection left it on the person, and nobody could report that death again.
 * get: reads a document (a transaction's own read when the request is saved).
 */
async function heldByRequest(sid, person, get = (ref) => ref.get()) {
  const no = String((person || {}).requestNo || '');
  if (!no) return '';
  const r = (await get(db().doc(`societies/${sid}/requests/${no}`))).data();
  return r && r.status === 'rejected' ? '' : no;
}
/** Who the activity log names for a hold stop found when a death is reported (2.23.0). */
const HOLD_CHECK_BY = { name: 'System (hold check)', email: '' };

/**
 * The shared death report, used by the member page and by admins reporting for a member.
 * 2.23.0: the hold check runs at once (rules.requestReview: on hold on the date of death, or less than 72 hours before the hold
 * ended). A request with a hold stop is still received as usual (the member is told nothing new) and carries holdClash from the
 * start: a red "Hold clash" for the admins, and a line in the activity log. The server checks again at approval, as always.
 * keyedByEmail: the admin who reported it for the member; they never approve it (rules.reportedByAdmin).
 */
export async function fileDeathRequest(sid, bp, d, keyedBy, keyedByEmail = '') {
  {
    const { society, member } = await load(sid, bp, { needPopia: keyedBy === 'Member' });
    if (society.supportOpen === false) fail('Support is not open yet. Please speak to an admin.');
    const block = rules.feeBlock(society, member); if (block) fail(block);
    const person = (member.family || []).find((p) => p.id === d.personId) || (d.personId === 'main' ? rules.mainAsPerson(member) : null);
    if (!person) fail('Please choose the person who passed away.');
    const already = (no) => { if (no) fail(`A support request for ${person.name} was already received (${no}). An admin will contact you.`); };
    already(await heldByRequest(sid, person));
    const dod = String(d.dateOfDeath || '');
    if (!rules.validPastDate(dod, 2000)) fail('Please check the date of death.');
    // 2.21.0: a death in the waiting period cannot be sent (and never approved, rules.requestReview). The member page says so before
    // anything is uploaded; this is the same sentence, for an older page or an admin reporting for the member.
    // 2.21.0: a new main member (joined or came back on or after the start date) waits 30 days too, from that date.
    const entry = person.id === 'main' ? waiting.mainEntry(member, dod) : waiting.entryOn(person, dod);
    const waitDay = waiting.waitStop(entry, dod, society), w = waiting.waitFor(entry, society);
    // The owner, 23 December 2026: never for a death while the member had left, and the whole family waits again after coming back.
    const away = waiting.awayOn(member, dod);
    if (away && away.sure) fail(`We are very sorry for your loss. ${person.name} passed away while this membership had ended, so this death cannot be supported. If you have questions, WhatsApp an admin.`);
    // 2.115.0: the same sentences with "three months", for a wait that counts from that rule's start date or later.
    if (waitDay && w.three && (entry.rejoined || w.back)) fail(`${person.name} is supported from ${fmtDay(waitDay)}. After a member comes back, the whole family waits three months. A death before that date cannot be supported. If you have questions, WhatsApp an admin.`);
    if (waitDay && (entry.rejoined || w.back)) fail(`${person.name} is supported from ${fmtDay(waitDay)}. After a member comes back, the whole family waits ${waiting.WAIT_DAYS} days. A death before that date cannot be supported. If you have questions, WhatsApp an admin.`);
    if (waitDay && w.three && person.id === 'main' && !entry.kin) fail(`${person.name} is supported from ${fmtDay(waitDay)}. New members are supported three months after they join. A death before that date cannot be supported. If you have questions, WhatsApp an admin.`);
    if (waitDay && person.id === 'main' && !entry.kin) fail(`${person.name} is supported from ${fmtDay(waitDay)}. New members are supported ${waiting.WAIT_DAYS} days after they join. A death before that date cannot be supported. If you have questions, WhatsApp an admin.`);
    if (waitDay && w.three) fail(`${person.name} is supported from ${fmtDay(waitDay)}. New people are supported three months after they are added to a family list. A death before that date cannot be supported. If you have questions, WhatsApp an admin.`);
    if (waitDay) fail(`${person.name} is supported from ${fmtDay(waitDay)}. New people are supported ${waiting.WAIT_DAYS} days after they are added to a family list. A death before that date cannot be supported. If you have questions, WhatsApp an admin.`);
    const claimant = String(d.claimant || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (claimant.length < 2) fail('Please enter your full name.');
    const claimantCell = codes.normCell(d.claimantCell || (person.id === 'main' ? '' : member.cell)); // never the number of the person who died
    if (!claimantCell) fail('Please enter your cellphone number.');
    if (d.consent !== true) fail('Please tick the box to confirm the information is true.');
    const f = takeFile(d.file, MAX_CERT_BYTES, 'The file is too large. Please take a new photo of the certificate.');
    // 2.20.0: the bank's account confirmation letter for the account the money should go to. Optional: a missing letter never
    // stops a report (the admins phone the family to confirm the account instead).
    const letter = d.bankLetter && d.bankLetter.data ? takeLetter(d.bankLetter) : null;

    const review = rules.requestReview({ member, person, dod, claimant, claimantCell, society, feePaidAt: await feePaidAt(sid, member) });
    // The same certificate file on another request, and a person added to the list shortly before the death (checks.js).
    const certHash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', f.buf))).map((b) => b.toString(16).padStart(2, '0')).join('');
    const sameCert = (await db().collection(`societies/${sid}/requests`).where('certHash', '==', certHash).limit(20).get()).docs.map((x) => x.data());
    for (const x of sameCert) review.warn.push(`Same certificate file as ${x.no} (${x.bp}, ${x.person})`);
    if (person.id !== 'main' || person.tookOver) { const recent = checks_.addedShortlyBefore(person.addedAt, dod); if (recent) review.warn.push(recent); }
    const renamed = checks_.renamedShortlyBefore(person, dod); if (renamed) review.warn.push(renamed);
    const all = (await db().collection(`societies/${sid}/members`).limit(ledger.LEDGER_MAX).get()).docs.map((x) => x.data());
    review.warn.push(...checks_.listedElsewhere(person.name, bp, all));
    const holds = rules.holdsShown(member);
    const no = await nextNo(sid, 'nextRequest', 'C-', 'requests');
    const path = `societies/${sid}/requests/${no}/${no} ${bp}${f.ext}`;
    await env.files.upload(path, f.buf, f.type);
    const bankLetter = letter ? await saveLetter(sid, no, bp, letter, keyedBy === 'Member' ? 'Member' : keyedBy, await letterHash(letter)) : null;
    const memberRef = db().doc(`societies/${sid}/members/${bp}`);
    await db().runTransaction(async (tx) => {
      const m = (await tx.get(memberRef)).data();
      // 2.55.6: looked at again here, so two reports for one person at the same moment never both succeed.
      if (person.id === 'main' && rules.mainAsPerson(m).name !== person.name) fail('The main member on this membership has changed. Please open the page again.');
      already(await heldByRequest(sid, person.id === 'main' ? rules.mainAsPerson(m) : (m.family || []).find((p) => p.id === person.id), (ref) => tx.get(ref)));
      const fam = (m.family || []).map((p) => (p.id === person.id ? { ...p, requestNo: no } : p));
      tx.update(memberRef, person.id === 'main' ? { mainRequestNo: no } : { family: fam });
      tx.set(db().doc(`societies/${sid}/requests/${no}`), {
        no, bp, member: `${member.name} ${member.surname}`.trim(), personId: person.id, person: person.name,
        role: person.role, relationship: person.relationship || '', dateOfDeath: dod, claimant, claimantCell,
        loginCell: codes.normCell(member.cell), file: path, certHash, checks: review.warn.join('; '), passed: review.ok.join('; '), status: 'pending',
        keyedBy, ...(keyedByEmail ? { keyedByEmail } : {}), receivedAt: FieldValue.serverTimestamp(), ...(bankLetter ? { bankLetter } : {}),
        // 2.23.0: the member's holds as they are now, for the admins' card, and a hold stop found at once (Hold clash). Admins only:
        // members never read requests directly, and memberRequests sends none of this, so the member sees the usual "Received".
        ...(holds.length ? { holds } : {}), ...(review.hold.length ? { holdClash: { lines: review.hold, at: new Date() } } : {}),
      });
      if (review.hold.length) log(sid, HOLD_CHECK_BY, 'Hold clash at reporting', `${no} ${bp} ${person.name} (died ${dod}): ${review.hold.join('; ')}`, tx);
    });
    return { requestNo: no, person: person.name };
  }
}

/**
 * The family's bank confirmation letter (2.20.0): the bank's letter for the account the money should go to, a photo or a PDF
 * (the same kinds as a certificate, at most 8 MB). Admins see it next to the bank details when they fill in a payment; the robot
 * may read the account holder, the bank and the last 4 digits of the account (adminrobot.js). Never shown to anyone but admins.
 */
const MAX_LETTERS = 5;
function takeLetter(file) {
  return takeFile(file, MAX_CERT_BYTES, 'The bank letter is too large. Please take a new photo of it, or use a smaller PDF.');
}
const letterHash = async (f) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', f.buf))).map((b) => b.toString(16).padStart(2, '0')).join('');
async function saveLetter(sid, no, bp, f, by, hash) {
  const file = `societies/${sid}/requests/${no}/bank-letter-${Date.now()}${f.ext}`;
  await env.files.upload(file, f.buf, f.type);
  const now = new Date();
  return { file, hash, at: now, by, changedAt: now };
}

/**
 * Report a death > Your requests (2.20.0): the member adds the family's bank confirmation letter to their own request, or replaces
 * it, while the request is not yet paid (waiting, approved or on hold). The letter it replaces is kept in the request's history
 * (the admins can still open it). A new letter while a payment waits for approval means that payment must be filled in again
 * (payout.js), so the approvers see the letter as it is now.
 */
export const memberBankLetter = onCall(async (req) => {
  const { sid, bp } = who(req);
  const d = req.data || {};
  return once(sid, d.rid, async () => {
    await load(sid, bp);
    const no = String(d.no || '');
    if (!/^C-\d{4,6}$/.test(no)) fail('We could not find that request.');
    const f = takeLetter(d.file);
    const ref = db().doc(`societies/${sid}/requests/${no}`);
    const r0 = (await ref.get()).data();
    if (!r0 || r0.bp !== bp) fail('We could not find that request.');
    if (!['pending', 'approved', 'disputed'].includes(r0.status)) fail('This request is closed, so the bank letter can no longer be changed.');
    if ((r0.bankLetterBefore || []).length >= MAX_LETTERS) fail('The bank letter was already changed many times. Please speak to an admin.');
    const hash = await letterHash(f);
    if (r0.bankLetter && r0.bankLetter.hash === hash) fail('This is the same bank letter as before.');
    const letter = await saveLetter(sid, no, bp, f, 'Member', hash);
    await db().runTransaction(async (tx) => {
      const r = (await tx.get(ref)).data();
      if (!r || r.bp !== bp || !['pending', 'approved', 'disputed'].includes(r.status)) fail('This request is closed, so the bank letter can no longer be changed.');
      tx.update(ref, { bankLetter: letter, ...(r.bankLetter ? { bankLetterBefore: (r.bankLetterBefore || []).concat([{ ...r.bankLetter, replacedAt: letter.at }]).slice(-MAX_LETTERS) } : {}) });
    });
    await log(sid, memberBy(bp), r0.bankLetter ? 'Member replaced a bank letter' : 'Member added a bank letter', `${no} ${bp}`); // 2.64.0
    return { ok: true, no, replaced: !!r0.bankLetter };
  });
});

/**
 * The member's own ID number (optional, My details): kept only as a peppered hash and the last 4 digits, so the admins can
 * notice one person with two memberships. Same scheme as adminMember 'idnumber' (adminmembers.js idKey).
 */
export const memberSetId = onCall(async (req) => {
  const { sid, bp } = who(req);
  await load(sid, bp);
  const d = String(req.data?.idNumber || '').replace(/\D/g, '');
  if (!rules.saIdOk(d)) fail('That is not a valid 13-digit ID number. Please check it.');
  const key = await codes.digestHex('SHA-256', `${await env.secret('code_pepper')}|id|${d}`);
  await db().doc(`societies/${sid}/members/${bp}`).update({ idHash: key, idLast4: d.slice(-4), idBy: 'Member', idAt: new Date() });
  await log(sid, memberBy(bp), 'Member saved their ID number', bp); // 2.64.0: that it was saved, never the number
  return { ok: true, last4: d.slice(-4) };
});

/** Check a support request without signing in: request number + the cellphone used on it. */
export const requestStatus = onCall(async (req) => {
  const sid = String(req.data?.sid || '');
  const m = String(req.data?.no || '').match(/(\d+)/);
  const cell = codes.normCell(req.data?.cell);
  if (!m) fail('Please enter your request number, for example C-0001.');
  if (!cell) fail('Please enter the cellphone number you used on the request.');
  const no = 'C-' + String(Number(m[1])).padStart(4, '0');
  const limitRef = db().doc(`societies/${sid}/private/limits/requests/${no}`);
  const [r, l] = await db().getAll(db().doc(`societies/${sid}/requests/${no}`), limitRef);
  const now = Date.now(), fails = codes.pruneFails((l.exists && l.data().fails) || [], now);
  if (codes.isBlocked(fails, now)) fail('Too many tries. Please wait an hour, or ask an admin for help.');
  if (!r.exists || (r.data().claimantCell !== cell && r.data().loginCell !== cell)) {
    fails.push(now); await limitRef.set({ fails }, { merge: true });
    fail('We could not match that request number and cellphone number.');
  }
  const x = r.data();
  // 2.55.6: whether members are paying its contribution now, so this says the same as Your requests.
  const c = x.status === 'approved' && x.callId ? (await db().doc(`societies/${sid}/calls/${x.callId}`).get()).data() : null;
  return { no, person: x.person, status: rules.requestStatusText(x.status, x, c), received: x.receivedAt?.toDate?.().toISOString() || '' };
});

/**
 * Report a death > Your requests (2.11.0): the signed-in member's own support requests, newest first, each with only the
 * safe fields of rules.memberRequestView. The BP number comes from the sign-in token, never from what the page sends, so a
 * member can never ask for someone else's requests. Read only, so a super admin viewing as the member sees the same list.
 */
const MAX_OWN_REQUESTS = 20;
export const memberRequests = onCall(async (req) => {
  const t = req.auth && req.auth.token;
  if (!t || t.role !== 'member' || !t.sid || !t.bp) throw new HttpsError('unauthenticated', 'Please sign in again.');
  const { sid, bp } = t;
  const { member } = await load(sid, bp, { needPopia: false });
  const snap = await db().collection(`societies/${sid}/requests`).where('bp', '==', bp).limit(MAX_OWN_REQUESTS).get();
  const mine = snap.docs.map((d) => d.data()).filter((x) => x && x.bp === bp); // checked again: only this member's
  // The contribution of each approved request, only for the date members must pay by.
  const ids = [...new Set(mine.map((x) => String(x.callId || '')).filter((id) => /^L-\d+$/.test(id)))];
  const calls = ids.length ? await db().getAll(...ids.map((id) => db().doc(`societies/${sid}/calls/${id}`))) : [];
  const callOf = Object.fromEntries(calls.filter((c) => c.exists).map((c) => [c.id, c.data()]));
  // 2.50.0: approved and waiting in line: the day members are expected to start paying (callline.js).
  const opens = mine.some((x) => x.status === 'approved' && x.inLine && !x.callId) ? await lineNow(sid) : {};
  const list = mine.sort((a, b) => rules.toMs(b.receivedAt) - rules.toMs(a.receivedAt))
    .map((x) => rules.memberRequestView(x, callOf[String(x.callId || '')] || null, opens[x.no], member)).filter((x) => x.no);
  return { requests: list };
});

/** Forgot your BP number: cellphone + surname. */
export const findMyNumber = onCall(async (req) => {
  const sid = String(req.data?.sid || '');
  const cell = codes.normCell(req.data?.cell);
  const surname = String(req.data?.surname || '').trim().toLowerCase();
  if (!cell) fail('Please enter a 10-digit cellphone number, for example 072 123 4567.');
  if (surname.length < 2) fail('Please enter your surname.');
  const limitRef = db().doc(`societies/${sid}/private/limits/find/${cell}`);
  const l = await limitRef.get(), now = Date.now(), fails = codes.pruneFails((l.exists && l.data().fails) || [], now);
  if (codes.isBlocked(fails, now)) fail('Too many tries. Please wait an hour, or ask an admin for help.');
  const snap = await db().collection(`societies/${sid}/members`).where('cell', '==', cell).get();
  const hits = snap.docs.map((x) => x.data()).filter((x) => x.status !== 'left' && rules.similarName(x.surname, surname));
  if (!hits.length) {
    fails.push(now); await limitRef.set({ fails }, { merge: true });
    fail('We could not find a member with that cellphone number and surname. Please ask an admin for help.');
  }
  return { found: hits.map((x) => ({ bp: x.bp, name: `${String(x.name).split(' ')[0]} ${x.surname}`.trim() })) };
});


// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Paying a family (an approved support request). 2 of the approvers the owners chose must agree before any money is sent (2.42.0;
// before, every approver on the list):
//   1. a full admin fills in the amount (what was collected, up to the limit) and who it is paid to;
//   2. 2 different approvers on the list approve that exact payout (changing it starts the approvals again; a changed bank account
//      stays marked; the admin who filled it in may be one of the 2);
//   3. once 2 have approved, a full admin other than the one who filled it in pays at the bank and types the reference: the request is paid and the
//      ledger entry for the money that went out is saved in the same transaction;
//   4. an admin uploads the proof that the family was paid.
// The money can go straight to the family, or through an admin (only admins are on the society's bank profile, so members
// never see its balance): the society pays the admin the amount plus their bank fees, the admin pays the family and sends proof.
//
// Paying in parts (2.20.0, parts.js has the rules): every payment made since 2.20.0 is a part and goes through exactly the four
// steps above. Up to two early parts (each at least R2,000, each asked for by the family in writing; nothing kept back since
// 2.20.1) while members are still contributing, then the final part when collection ends (R15,000 collected, 7 days, or the
// contribution closed). Only one part waits at a time, and the next can be filled in only once the last one's proof is in.
// 2.119.0 (the owner's decision of 29 December 2026): nothing is held back any more. The final part is everything collected up to
// R15,000 less what was already paid; the request is then paid with the total (paidAmount) and closed, so the final part waits while
// help to finish is open or a payment for it waits for a check, as the release did (boostBusy). If more came in than the final part
// pays, it is kept as one more part and the request stays open: the rest can be paid at once, in the next payment.
// From 2.20.1 to 2.118.0 R500 was held back from the final part (heldBack on the request and the contribution). A family whose
// amount was held then still gets it: one last payment (a part with release: true, not one of the 3, no minimum) once no payment for
// the contribution was undone or rejected for 7 days after collection ended, and the request is paid then.
// A payout filled in before 2.20.0 (no part number) is still paid the old way: one payment, out-C-…, the request paid.
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as parts from './parts.js';
import { holderFits } from './names.js';
import { onCall, fail, db, HttpsError, env } from './core.js';
import { asAdmin, log, notOwnBp } from './adminauth.js';
import { takeFile, MAX_PAY_BYTES } from './member.js';
import { approversChangeWait, propose, checkNoWaitingChange } from './guard.js';
import { payeeFlags, accountDigits, accountEnd, maskAccounts } from './checks.js';
import { pepper } from './adminmembers.js';
import * as codes from './codes.js';
import { bankEvidence, bankedWith, overBankedText } from './banked.js';
import { askFix, registerFix, fixReason } from './fixes.js';
import { potFor, potSeen } from './pot.js';
import { boostBusy, boostSeen } from './boost.js';
import { rand } from './fmt.js'; // 2.56.1: amounts in a fix's summary as on every page ("R2,500")

const MIN_APPROVERS = 2, MAX_APPROVERS = 5;
const approversOf = (society) => (Array.isArray(society.payoutApprovers) ? society.payoutApprovers : []).filter((a) => a && a.email);
/** 2.42.0: at least 2 different approvers on the list now approved this version of the payout (parts.enoughApproved; was: every approver). */
export const enoughApproved = (payout, approvers) => approvers.length >= MIN_APPROVERS && parts.enoughApproved(payout, approvers);
const cleanText = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
const sha256 = async (buf) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf))).map((b) => b.toString(16).padStart(2, '0')).join('');
/** "part 2", "the final part", "the release of the held amount", or "the payment" (a payout filled in before 2.20.0). */
const partWords = (p) => (!p || !p.part ? 'the payment' : p.release ? 'the release of the held amount' : p.final ? 'the final part' : `part ${p.part}`);
/** A date as it is in South Africa (UTC+2), for the messages admins read. */
const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10);
/** One small record per bank reference and per proof file used for a part (parts.refKey): it can be made only once. */
const usedRef = (sid, kind, key) => db().doc(`societies/${sid}/private/partrefs/${kind}/${key}`);

/**
 * What a contribution brought in so far: members who have paid it, times the amount; with the contribution itself. everyone (2.55.2,
 * with tx): every member is read again in the transaction, not only those who had paid, so one who pays meanwhile is counted too.
 * read (2.122.1): only the figures on a payout card pass ledger.wholeKept (bankedNow); filling in, approving and paying read the members now.
 */
export async function collectedFor(sid, callId, tx = null, everyone = false, read = ledger.wholeNow) {
  if (!callId) return { members: 0, collected: 0, call: null };
  const cRef = db().doc(`societies/${sid}/calls/${callId}`);
  const c = (tx ? await tx.get(cRef) : await cRef.get()).data() || {};
  const ms = await ledger.rowsOf(read(sid, 'members', 'bp'));
  let paid = tx && everyone ? ms : ms.filter((m) => (m.calls || {})[callId]);
  // 2.30.0: inside a transaction (the paid step's last check), every member counted is read again in it, so a payment undone
  // between this read and the save makes the transaction run again with the lower total, instead of paying on the old one.
  if (tx && paid.length) paid = (await tx.getAll(...paid.map((m) => db().doc(`societies/${sid}/members/${m.bp}`)))).map((d) => d.data()).filter((m) => m && (m.calls || {})[callId]);
  // 2.31.0: list, the members counted, for the money seen in the bank (banked.js).
  return { members: paid.length, collected: paid.length * Number(c.amount || 0), call: c, list: paid };
}
/**
 * 2.78.0: what several contributions brought in, only to show (adminPayoutHeld): { callId: { members, collected, call } }, the same
 * numbers as collectedFor. Counted from the roster, one document that lists what every member has paid (roster.js, saved with every
 * member), instead of reading every member once for each contribution. No roster yet: counted from the members, as before. Money is
 * never decided on this: filling in, approving and paying a payout still count the members themselves (collectedFor).
 */
export async function collectedSeen(sid, callIds) {
  const ids = [...new Set((callIds || []).filter(Boolean))], out = {};
  if (!ids.length) return out;
  const [ro, ...cs] = (await db().getAll(db().doc(`societies/${sid}/stats/roster`), ...ids.map((id) => db().doc(`societies/${sid}/calls/${id}`)))).map((d) => d.data());
  for (const [i, id] of ids.entries()) {
    if (!ro) { out[id] = await collectedFor(sid, id); continue; }
    const c = cs[i] || {}, n = (ro.list || []).filter((e) => (e.pc || []).includes(id)).length;
    out[id] = { members: n, collected: n * Number(c.amount || 0), call: c };
  }
  return out;
}
/** 2.31.0: the payment that is capped at money seen in the bank: the final part, the release of the held amount, or a payout in one go. */
const capped = (p) => !!p && (!p.part || !!p.final || !!p.release);
/** The bypass a second full admin approved for this version of the payout (adminPayoutBankedAsk), or null. */
const bypassFor = (p) => (p && p.bankedOk && Number(p.bankedOk.version) === Number(p.version) ? p.bankedOk : null);
/**
 * What the family can receive: what was collected, with help from the boost pot when it has any (2.54.0, parts.familyMoney), or what
 * members gave for help to finish (2.55.0, boost.js), never above the limit.
 */
const fundsOf = (r, t, limit) => parts.familyMoney({ collected: t.collected, limit, top: r.potTop, boost: (r.boost || {}).given });
/** Where the money stands for a request now: collected, whether collection has ended, and what can be paid (parts.partRoom). */
export function roomFor(r, t, society) {
  const limit = Number(society.payout || 15000);
  const end = parts.collectionEnded({ collected: t.collected, limit, open: t.call ? t.call.open !== false : true, openedAt: t.call && t.call.openedAt });
  return { limit, end, room: parts.partRoom({ collected: fundsOf(r, t, limit), limit, paid: parts.paidSoFar(r), count: parts.partsOf(r).length, ended: end.ended }) };
}
/**
 * The last payment for a contribution undone or rejected after fromMs (parts.lastUndoAt), for the held amount's 7 days. Read from
 * the undone, rejected and re-opened payments (a re-opened one keeps its undo in earlier; to check, it is not counted as money).
 */
async function lastUndoFor(sid, callId, fromMs) {
  if (!callId) return 0;
  const ps = await ledger.allData(db().collection(`societies/${sid}/payments`).where('status', 'in', ['undone', 'rejected', 'to-check']), 'no', 'payments');
  return parts.lastUndoAt(ps, callId, fromMs);
}
/**
 * Where the money stands, with the held amount (2.20.1): after the final part (heldBack on the request), what can be paid now is the
 * release (parts.releaseRoom); before it, the next part (roomFor).
 */
async function stageFor(sid, r, t, society) {
  const x = roomFor(r, t, society), h = r.heldBack;
  if (!h || h.released) return x;
  const fromMs = rules.toMs(h.from), lastUndoMs = await lastUndoFor(sid, r.callId, fromMs);
  return { ...x, room: parts.releaseRoom({ collected: fundsOf(r, t, x.limit), limit: x.limit, paid: parts.paidSoFar(r), held: h.amount, fromMs, lastUndoMs }) };
}
/** The held amount as stored on the request and the contribution when collection has ended (the final part, or a finish). */
const heldRec = (amount, fromMs, now, more = {}) => ({ amount, from: new Date(fromMs), at: now, ...more });
/** Paying is stopped on this request (two full admins: adminPartsStop). */
const stopped = (r) => !!(r.partsStop && r.partsStop.stopped);
/** The family's bank letter changed (a new letter, or its details read or typed) after this payout was filled in. */
const letterChanged = (r, p) => !!(r.bankLetter && rules.toMs(r.bankLetter.changedAt) > rules.toMs(p.preparedAt));
/** The checks every approval and the paid step make on a waiting payout, besides the approvers themselves. */
function waitingBlock(r) {
  const p = r.payout;
  if (stopped(r)) return 'Further payments to this family are stopped (two full admins). Two full admins can restart them.';
  if (p.part && parts.callLocked(p)) return 'Locked: the bank account is not the account on file. An admin who did not fill in this payment must first phone the claimant on the number on file and record that they confirmed the account.';
  if (p.part && letterChanged(r, p)) return 'The family\'s bank confirmation letter changed after this payment was filled in. Fill it in again, so the approvers see the letter as it is now.';
  return '';
}

/** Owners: choose who must approve every payout (full admins only, 2 to 5 people). */
export const adminSetPayoutApprovers = onCall(async (req) => {
  const { sid, emails } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!(society.owners || []).includes(admin.email)) throw new HttpsError('permission-denied', 'Only the society owner can choose who approves payouts.');
  const list = [...new Set((Array.isArray(emails) ? emails : []).map((e) => String(e).toLowerCase().trim()))];
  if (list.length < MIN_APPROVERS || list.length > MAX_APPROVERS) fail(`Choose ${MIN_APPROVERS} to ${MAX_APPROVERS} admins.`);
  const docs = await db().getAll(...list.map((e) => db().doc(`societies/${sid}/admins/${e}`)));
  const approvers = docs.map((d, i) => {
    if (!d.exists || d.data().role !== 'full') fail(`${list[i]} is not a full admin.`);
    return { email: list[i], name: d.data().name || list[i] };
  });
  // The first list is set at once; a later change waits 48 hours and is shown to every full admin (guard.js).
  if (approversChangeWait(approversOf(society))) {
    const c = await propose(sid, admin, { kind: 'approvers', approvers });
    return { ok: true, waiting: true, applyAtMs: c.applyAtMs, approvers: approversOf(society) };
  }
  await db().doc(`societies/${sid}`).update({ payoutApprovers: approvers, recentChange: { text: `Done: ${admin.name} chose who approves payouts: ${approvers.map((a) => a.name).join(', ')}`, atMs: Date.now() } });
  await log(sid, admin, 'Chose who approves payouts', approvers.map((a) => a.name).join(', '));
  return { ok: true, approvers };
});

/** Why nothing can be filled in now, in the admin's words (parts.partRoom's or parts.releaseRoom's why). */
function roomWords(x, end) {
  const { room } = x;
  const when = end.endsMs ? saDay(end.endsMs) : '';
  if (room.release && room.finish) return 'Nothing is left to release: payments were undone after collection ended. Use "Finish" (two full admins).';
  if (room.release) return parts.heldUntilText(room, saDay);
  if (room.why === 'held') return `Collection ended and ${rand(room.keep)} is left: all of it is held back for ${parts.HOLD_DAYS} days in case a payment is undone. Use "Finish the final part" (two full admins); the held amount is released after that.`;
  if (room.why === 'max') return `Two parts were already paid. The rest is paid in the final part, when collection ends (${rand(x.limit)} collected, the contribution closed${when ? `, or on ${when}` : ''}).`;
  if (room.why === 'small') return `${rand(room.room)} can be paid now. A part must be at least ${rand(parts.PART_MIN)}. Try again when more members have paid.`;
  if (room.why === 'nothing' && room.finish) return 'Everything collected was already paid in parts. Use "Finish: the family has received everything" (two full admins).';
  if (room.why === 'nothing' && room.paid > 0) return 'Everything collected so far was already paid to the family. The next part can be filled in when more members have paid.';
  return 'Nothing can be paid to the family yet: no contribution has been collected and confirmed.';
}

/**
 * 2.126.0: the page sends the payout version the admin saw (sawVersion, 0: nothing filled in) and the last one the request ever had
 * (sawLast: one filled in meanwhile and paid or taken back counts too). Another one now: nothing is saved over what another admin did.
 * Both are optional: a page opened before 2.126.0 sends none and works as before.
 */
function notAnotherPayout(r, sawVersion, sawLast) {
  const now = Number((r.payout || {}).version || 0), last = Math.max(now, Number(r.payoutVersion || 0));
  if ((sawVersion != null && Number(sawVersion) !== now) || (sawLast != null && Number(sawLast) !== last)) fail('Not saved: another admin changed this payment meanwhile. Open it again and check it.');
}

/**
 * A full admin fills in the next payment for an approved request: the next part, or the final part once collection has ended.
 * Any earlier approvals of it are cleared. ask (an early part): { file, how: 'whatsapp' | 'written', fromCell: true }, the
 * family's own written ask from the cellphone on file; kept when the same part is filled in again without a new file.
 */
export const adminPayoutPrepare = onCall(async (req) => {
  const { sid, no, amount, paidTo, account, via, fee, ask, sawVersion, sawLast } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (approversOf(society).length < MIN_APPROVERS) fail('The owner must first choose who approves payouts (Admins and PINs).');
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  const r = (await ref.get()).data();
  if (!r) fail('Request not found.');
  notOwnBp(admin, r.bp, 'a payment to its family'); // 2.29.0: never fill in the bank account for your own family's payment
  notAnotherPayout(r, sawVersion, sawLast);
  if (r.status !== 'approved') fail('Only an approved request can be paid.');
  if (r.nameHold) fail('Payments are possible only after the death is approved.');
  if (stopped(r)) fail('Further payments to this family are stopped (two full admins). Two full admins can restart them.');
  const done = parts.partsOf(r), last = parts.lastPart(r);
  if (last && !(last.proof && last.proof.file)) fail(`Part ${last.n}'s proof must be uploaded before the next payment is filled in.`);
  const t = await collectedFor(sid, r.callId);
  const x = await stageFor(sid, r, t, society);
  // 2.55.0: the family's last payment waits while help to finish is open (or a payment for it waits for a check), so it can include
  // what members gave: after it there is no payment to the family left. 2.119.0: the final part too, not only the release.
  const busy = x.room.release || x.room.final ? await boostBusy(sid, r) : '';
  if (busy) fail(busy);
  if (!x.room.can) fail(roomWords(x, x.end));
  const amt = Number(amount);
  const bad = parts.partAmountError(amt, x.room);
  if (bad) fail(bad);
  const to = cleanText(paidTo, 80), acc = cleanText(account, 80);
  if (to.length < 3) fail('Type the name of the person who receives the money.');
  if (acc.length < 6) fail('Type the bank and account number the money goes to.');
  // Through an admin: the society pays that admin (amount + their bank fees), and the admin pays the family.
  let through = null, feeAmt = 0;
  if (via) {
    const a = (await db().doc(`societies/${sid}/admins/${String(via).toLowerCase()}`).get()).data();
    if (!a || a.role !== 'full') fail('Choose a full admin to pay the family through.');
    through = { name: a.name || via, email: String(via).toLowerCase() };
    feeAmt = Math.round(Number(fee || 0));
    if (!(feeAmt >= 0 && feeAmt <= 500)) fail('Type the bank fees for the admin: R0 to R500.');
  }
  // kept: the payment being changed, or the one last taken back (adminPayoutWithdraw): its ask and its bank account still count.
  const prev = r.payout || null, kept = prev || r.payoutBack || null, release = !!x.room.release, n = release ? done.length + 1 : x.room.next, final = x.room.final;
  // The family's ask (rule 2): needed for an early part, kept from the same part when no new file is sent.
  let askRec = kept && kept.part === n && kept.ask ? kept.ask : null, askFile = null;
  if (ask && ask.file) {
    const how = ask.how === 'written' ? 'written' : ask.how === 'whatsapp' ? 'whatsapp' : '';
    if (!how) fail('Say how the family asked: on WhatsApp or in writing.');
    if (ask.fromCell !== true) fail('The family must ask from the cellphone on file (the reporter\'s or the member\'s). Tick the box once you checked the number.');
    askFile = takeFile(ask.file, MAX_PAY_BYTES, 'The picture of the family\'s ask is too large (3 MB at most). Please use a screenshot.');
    askRec = { how, by: admin.name, byEmail: admin.email, at: new Date() };
  }
  if (!final && !release && !askRec) fail('Add a screenshot of the family\'s ask (WhatsApp or a letter from the cellphone on file). An early part is paid only when the family asks.');
  // Red flags for every approver (checks.js): the payee is not the claimant, member or next of kin; the payee is an admin;
  // the same bank account was used on another request (compared by a peppered hash of its digits, not the number).
  const digits = accountDigits(acc);
  const accountKey = digits ? await codes.digestHex('SHA-256', `${await pepper()}|acc|${digits}`) : '';
  const [mem, admins, reusedSnap] = await Promise.all([
    db().doc(`societies/${sid}/members/${r.bp}`).get().then((d) => d.data() || {}),
    db().collection(`societies/${sid}/admins`).get().then((q) => q.docs.map((d) => d.data())),
    accountKey ? db().collection(`societies/${sid}/requests`).where('payAccountKey', '==', accountKey).limit(50).get() : null,
  ]);
  const reused = reusedSnap ? reusedSnap.docs.map((d) => d.data()).filter((y) => y.no !== no && y.status !== 'rejected') : [];
  const flags = payeeFlags({ payee: to, request: r, member: mem, admins, reused });
  // The account on file (rule 8 and the bank confirmation letter): another account is a red flag, and approval is locked until a
  // phone call to the claimant is recorded (adminPayoutCall).
  const change = parts.accountChangeFlag(r, acc, accountKey);
  if (change) flags.unshift(change);
  const facts = parts.letterFacts(r);
  if (facts && facts.holder && !holderFits(facts.holder, [r.claimant, `${mem.name || ''} ${mem.surname || ''}`])) flags.unshift(`Account holder on the bank letter (${facts.holder}) is not the claimant or the member`);
  // A bank account other than the first one filled in for this part stays marked on it (shown to every approver) until it is paid.
  const same = kept && kept.part === n ? kept : null;
  const accountWas = same ? same.accountWas || same.account : '';
  const version = Math.max(Number(r.payoutVersion || 0), Number((prev || {}).version || 0)) + 1;
  if (askFile) {
    askRec.file = `societies/${sid}/requests/${no}/part${n}-ask-${Date.now()}${askFile.ext}`;
    await env.files.upload(askRec.file, askFile.buf, askFile.type);
  }
  const payout = { version, part: n, final, keep: x.room.keep, ...(release ? { release: true, held: x.room.held } : {}), amount: amt, paidTo: to, account: acc, via: through, fee: feeAmt, collected: t.collected, contributors: t.members,
    preparedBy: admin.name, preparedByEmail: admin.email, preparedAt: new Date(), approvals: [], flags, ...(askRec ? { ask: askRec } : {}), ...(facts ? {} : { noLetter: true }),
    ...(change ? { accountChange: change } : {}),
    ...(accountWas && accountWas !== acc ? { accountWas, accountChangedBy: same.account !== acc ? admin.name : same.accountChangedBy || '' } : {}) };
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    if (cur.status !== 'approved') fail('Another admin already changed this request. Please open it again.');
    notAnotherPayout(cur, sawVersion, sawLast);
    if (Number((cur.payout || {}).version || 0) !== Number((prev || {}).version || 0) || parts.partsOf(cur).length !== done.length) fail('Another admin changed this payout. Please open it again.');
    if (stopped(cur)) fail('Further payments to this family are stopped (two full admins).');
    tx.update(ref, { payout, payoutVersion: version, payAccountKey: accountKey || null, ...(r.payoutBack ? { payoutBack: null } : {}) });
    log(sid, admin, prev && (same || !prev.part) ? 'Changed a payout (approvals start again)' : 'Filled in a payout', `${no} ${partWords(payout)} ${rand(amt)} to ${maskAccounts(to)}${same && same.account !== acc ? `; bank account changed from ${accountEnd(same.account)} to ${accountEnd(acc)}` : ''}${flags.length ? `; flags: ${flags.join('; ')}` : ''}`, tx);
  });
  return { ok: true, version, part: n, final, flags, locked: !!change };
});

/**
 * Take back a filled-in payment that nobody has approved yet (any full admin, not for their own family): nothing is waiting on the
 * request then, so for example help to finish can still start (boost.startBlock). No money moves and nothing is approved here. What
 * was filled in is logged, and the ask and the bank account stay on payoutBack until the payment is filled in again, so another
 * account is still marked as changed. An approved one stays: it can only be changed, which starts the approvals again.
 */
export const adminPayoutWithdraw = onCall(async (req) => {
  const { sid, no, version } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^C-\d{4,6}$/.test(String(no || ''))) fail('Request not found.');
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  return db().runTransaction(async (tx) => {
    const r = (await tx.get(ref)).data();
    if (!r) fail('Request not found.');
    notOwnBp(admin, r.bp, 'a payment to its family');
    const p = r.payout;
    if (r.status !== 'approved' || !p) fail('There is no payment to take back on this request.');
    if (Number(p.version) !== Number(version)) fail('The payout was changed. Please open it again.');
    if ((p.approvals || []).length) fail(`${p.approvals.map((a) => a.name).join(' and ')} already approved it, so it cannot be taken back.`);
    const last = parts.lastPart(r);
    const back = { part: p.part || 0, account: p.account, ...(p.accountWas ? { accountWas: p.accountWas, accountChangedBy: p.accountChangedBy || '' } : {}), ...(p.ask ? { ask: p.ask } : {}), by: admin.name, byEmail: admin.email, at: new Date() };
    tx.update(ref, { payout: null, payoutBack: back, payAccountKey: (last && last.accountKey) || null });
    log(sid, admin, 'Took back a payout nobody had approved', `${no} ${partWords(p)} ${rand(p.amount)} to ${maskAccounts(p.paidTo)}, filled in by ${p.preparedBy}`, tx);
    return { ok: true };
  });
});

/**
 * Rule 8: the account is not the account on file, so before anyone can approve, a full admin who did not fill in this payment
 * phones the claimant on the number on file and records what they said. Only "confirmed" unlocks approval; filling the payment
 * in again asks for a new call.
 */
export const adminPayoutCall = onCall(async (req) => {
  const { sid, no, version, answer, note } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!parts.CALL_ANSWERS[answer]) fail('Choose what the claimant said.');
  const said = cleanText(note, 200);
  if (answer === 'confirmed' && said.length < 3) fail('Write what the claimant said (for example the bank and the last 4 digits they gave).');
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  return db().runTransaction(async (tx) => {
    const r = (await tx.get(ref)).data();
    if (!r) fail('Request not found.');
    const p = r.payout;
    notOwnBp(admin, r.bp, 'a payment to its family');
    if (r.status !== 'approved' || !p || !p.accountChange) fail('There is no changed bank account to check on this request.');
    if (Number(p.version) !== Number(version)) fail('The payout was changed. Please open it again.');
    if (rules.sameAdmin(p.preparedByEmail, admin.email)) fail(`${p.preparedBy} filled in this payment, so a different full admin phones the claimant.`);
    tx.update(ref, { payout: { ...p, callCheck: { answer, note: said, by: admin.name, byEmail: admin.email, at: new Date() } } });
    log(sid, admin, 'Phoned the claimant about a changed bank account', `${no} ${partWords(p)}: ${parts.CALL_ANSWERS[answer]}${said ? ` (${maskAccounts(said)})` : ''}`, tx);
    return { ok: true, unlocked: answer === 'confirmed' };
  });
});

/** An approver agrees to the payout exactly as shown to them (version). */
export const adminPayoutApprove = onCall(async (req) => {
  const { sid, no, version, part } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const society = await checkNoWaitingChange(sid);
  const approvers = approversOf(society);
  if (!approvers.some((a) => rules.sameAdmin(a.email, admin.email))) fail('You are not one of the admins who approve payouts.');
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  return db().runTransaction(async (tx) => {
    const r = (await tx.get(ref)).data();
    if (!r) fail('Request not found.');
    // 2.55.1: never an approver of a payment to your own family (as filling it in and marking it paid, 2.29.0).
    notOwnBp(admin, r.bp, 'a payment to its family');
    if (r.status !== 'approved' || !r.payout) fail('There is no payout waiting for approval on this request.');
    if (Number(r.payout.version) !== Number(version) || (part != null && Number(r.payout.part || 0) !== Number(part))) fail('The payout was changed. Please open it again and check it before you approve.');
    const block = waitingBlock(r); if (block) fail(block);
    if ((r.payout.approvals || []).some((x) => rules.sameAdmin(x.email, admin.email))) fail('You already approved this payout.');
    // 2.42.0: each approval keeps the version it approved, so it can never count for another version (parts.approvalOf).
    const mine = { name: admin.name, email: admin.email, at: new Date(), ...(r.payout.version != null ? { version: Number(r.payout.version) } : {}) };
    const before = enoughApproved(r.payout, approvers);
    const payout = { ...r.payout, approvals: (r.payout.approvals || []).concat([mine]) };
    const done = enoughApproved(payout, approvers);
    if (done && !before) payout.agreedAt = new Date(); // the first time it had enough, kept if a third approver approves too
    tx.update(ref, { payout });
    log(sid, admin, 'Approved a payout', `${no} ${partWords(payout)} ${rand(payout.amount)} to ${payout.paidTo}${done ? ` · ${parts.approversWords(approvers)} agreed` : ''}`, tx);
    return { ok: true, agreed: done };
  });
});

/** After 2 approvers agreed (2.42.0), a full admin pays at the bank and records the reference: paid, and in the ledger. */
/**
 * 2.127.0: the part this same admin recorded as paid in the last 10 minutes with this same bank reference, part and amount (the answer was lost), or null.
 * part and amount: what stood on the page; a page that does not say them (before 2.127.0) is refused as before.
 */
function paidAlready(r, admin, { part, amount, key }) {
  if (!(Number(part) > 0) || !(Number(amount) > 0)) return null;
  const p = parts.partsOf(r).find((x) => Number(x.n) === Number(part));
  return p && parts.refKey(p.bankRef) === key && ledger.cents(p.amount) === ledger.cents(amount) && rules.sameAdmin(admin.email, p.paidByEmail) && rules.justNow(p.paidAt)
    ? { already: true, part: p.n, final: !!p.final, release: !!p.release, paidSoFar: parts.paidSoFar(r) } : null;
}
export const adminPayoutPaid = onCall(async (req) => {
  const { sid, no, bankRef, part: askPart, amount: askAmount } = req.data || {};
  const { admin, society: soc0 } = await asAdmin(req, sid, { full: true });
  const society = await checkNoWaitingChange(sid);
  const approvers = approversOf(society);
  const bref = cleanText(bankRef, 60);
  if (bref.length < 3) fail('Type the bank payment reference.');
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  const r0 = (await ref.get()).data();
  if (!r0) fail('Request not found.');
  notOwnBp(admin, r0.bp, 'a payment to its family'); // 2.29.0
  const callRef = r0.callId ? db().doc(`societies/${sid}/calls/${r0.callId}`) : null;
  const key = parts.refKey(bref), ask = { part: askPart, amount: askAmount, key };
  const before = paidAlready(r0, admin, ask); if (before) return { ok: true, ...before };
  // 2.31.0: the final part (and the release, and a payout in one go) is capped at the money seen in the bank (banked.js). What does
  // not change in the transaction is read first; the counted members are read in it.
  const ev = capped(r0.payout) ? await bankEvidence(sid) : null;
  // 2.54.0: help from the boost pot is paid only while the pot still has it, and counts in the bank check only as far as it was seen.
  if (r0.potTop && !r0.heldBack && (await potFor(sid, soc0)).balance < 0) fail('Payments were undone and the boost pot no longer has this money. Take off the help from the pot, then fill in the payment again.');
  const fromPot = ev ? await potSeen(sid, soc0, r0, ev) : 0;
  const fromHelp = ev ? await boostSeen(sid, r0, ev) : 0; // 2.55.0: what members gave, as far as it was seen in the bank
  // 2.55.1: the family's last payment (2.119.0: the final part too). Checked again now, not only when it was filled in: while help to
  // finish is open (or a payment for it waits), what members give would have no payment left to reach the family.
  const busy = capped(r0.payout) ? await boostBusy(sid, r0) : '';
  if (busy) fail(busy);
  const out = await db().runTransaction(async (tx) => {
    const r = (await tx.get(ref)).data();
    const again = paidAlready(r, admin, ask); if (again) return again; // two presses at the same moment
    if (r.status !== 'approved' || !r.payout) fail('There is no payout to record on this request.');
    if (!enoughApproved(r.payout, approvers)) fail(`Not enough approvers have approved this payout yet: ${parts.approversWords(approvers)} must approve it.`);
    // Separation of duties: the admin who filled in the payout does not also record it as paid.
    if (rules.sameAdmin(r.payout.preparedByEmail, admin.email)) fail(`${r.payout.preparedBy} filled in this payout, so a different full admin records that it was paid.`);
    const block = waitingBlock(r); if (block) fail(block);
    const p = r.payout, now = new Date();
    // 2.55.1: help to finish started after this last payment was filled in: its amount leaves out what members gave.
    if (capped(p) && r.boost && rules.toMs(r.boost.at) > rules.toMs(p.preparedAt)) fail('Help to finish started after this payment was filled in. Fill it in again, so it includes what members gave.');
    const fee = p.via ? Number(p.fee || 0) : 0;
    // The limit again, as it is now (inside the transaction): what was collected and confirmed may have gone down (a payment undone).
    // 2.30.0: read in the transaction (collectedFor with tx): the contribution and every member counted.
    const t = await collectedFor(sid, r.callId, tx);
    const x = await stageFor(sid, r, t, { ...soc0, ...society });
    // 2.31.0: never more in all than the money seen in the bank, unless a different full admin approved it for this version.
    let bankNote = null;
    if (capped(p)) {
      if (!ev) fail('The payout was changed. Please open the request again.');
      if (Number((r.potTop || {}).amount || 0) !== Number((r0.potTop || {}).amount || 0)) fail('The payout was changed. Please open the request again.');
      const b = withBoost(withPot(bankedWith(ev, { callId: r.callId, amount: Number((t.call || {}).amount || 0), members: t.list }), r, t, x.limit, fromPot), r, t, x.limit, fromHelp);
      const paidSoFar = p.part ? parts.paidSoFar(r) : 0, ok = bypassFor(p);
      if (paidSoFar + Number(p.amount) > b.banked + 0.004 && !ok) fail(overBankedText(b, { paidSoFar, amount: Number(p.amount) }));
      bankNote = { banked: b.banked, collected: b.collected, ...(ok && paidSoFar + Number(p.amount) > b.banked + 0.004 ? { over: true, approvedBy: ok.approvedBy, askedBy: ok.askedBy, reason: ok.reason } : {}) };
    }
    if (!p.part) {
      // A payout filled in before 2.20.0: paid the old way, in one go, with the limit checked again.
      if (p.amount > Math.min(x.limit, t.collected)) fail(`The family can receive at most ${rand(Math.min(x.limit, t.collected))} now: ${rand(t.collected)} was collected (limit ${rand(x.limit)}). Fill in the payout again.`);
      tx.update(ref, { status: 'paid', paidAmount: p.amount, paidTo: p.paidTo, bankRef: bref, collected: p.collected, contributors: p.contributors,
        paidBy: admin.name, paidByEmail: admin.email, paidAt: now, updatedAt: now, ...(p.via ? { paidVia: p.via, payoutFee: fee } : {}), ...(bankNote ? { banked: bankNote } : {}) });
      if (callRef) tx.update(callRef, { paidAmount: p.amount, collected: p.collected, contributors: p.contributors, paidAt: now, ...(p.via ? { paidVia: p.via } : {}) });
      tx.create(ledger.ledgerRef(sid, ledger.payoutEntryId(no)), ledger.payoutEntry({ ...r, no }, { amount: p.amount, bankRef: bref, by: admin.name, byEmail: admin.email, at: now }));
      if (fee > 0) tx.create(ledger.ledgerRef(sid, ledger.payoutFeeEntryId(no)), ledger.payoutFeeEntry({ ...r, no }, { amount: fee, via: p.via.name, by: admin.name, byEmail: admin.email, at: now }));
      log(sid, admin, 'Paid the family', `${no} ${rand(p.amount)} to ${p.paidTo}${p.via ? ` through ${p.via.name} (+ ${rand(fee)} bank fees)` : ''} (${bref}); approved by ${(p.approvals || []).map((a) => a.name).join(', ')}`, tx);
      return { part: 0, final: true };
    }
    // A part (2.20.0): the next number, the same kind (early, final or the release) as when it was filled in, and the limit again.
    const done = parts.partsOf(r), n = done.length + 1;
    if (Number(p.part) !== n) fail('Another admin already recorded this part. Please open the request again.');
    const holding = !!(r.heldBack && !r.heldBack.released);
    if (p.release) {
      // The release of the held amount (2.20.1): only after the final part, once the 7 days are up, at most what is held less undone.
      if (!holding) fail('There is no held amount to release on this request. Please open it again.');
      if (!x.room.ready) fail(`${parts.heldUntilText(x.room, saDay)} A payment was undone or rejected since this was filled in. Fill it in again after that date.`);
    } else {
      if (holding) fail('The final part was already paid: only the held amount can be released now. Fill in the payment again.');
      if (p.final && !x.end.ended) fail(`Collection has not ended any more (${rand(t.collected)} collected and confirmed). Fill in the payment again as a part.`);
      if (!p.final && n > parts.MAX_PAYMENTS - 1) fail('Two parts were already paid. The rest is the final part.');
    }
    const room = p.release ? x.room : parts.partRoom({ collected: fundsOf(r, t, x.limit), limit: x.limit, paid: parts.paidSoFar(r), count: done.length, ended: !!p.final });
    const bad = parts.partAmountError(p.amount, room);
    if (bad) fail(`${bad} Fill in the payment again.`);
    // The same bank reference is never used for two parts (here, or on any other request).
    if (done.some((y) => parts.refKey(y.bankRef) === key)) fail(`This bank reference was already used for part ${done.find((y) => parts.refKey(y.bankRef) === key).n}. Type the reference of this payment, as the bank shows it.`);
    const refDoc = usedRef(sid, 'refs', key), seen = (await tx.get(refDoc)).data();
    if (seen) fail(`This bank reference was already used for ${seen.no} part ${seen.part}. Type the reference of this payment, as the bank shows it.`);
    const total = parts.paidSoFar(r) + p.amount;
    // What is held back when the final part is paid (parts.KEEP_BACK: nothing since 2.119.0), and what is still to pay to the family: more
    // was confirmed since it was filled in, or it was filled in for less. Then it is one more part and the request stays open for the rest.
    const held = p.final ? Math.max(0, Math.min(parts.KEEP_BACK, room.cap - total)) : 0, rest = p.final && !held ? Math.max(0, room.cap - total) : 0;
    const last = !!p.final && !rest;
    const part = { n, final: last, ...(p.release ? { release: true, held: Number(p.held || 0) } : {}), amount: p.amount, keep: p.keep || 0, paidTo: p.paidTo, account: p.account, accountKey: r.payAccountKey || '', ...(p.via ? { via: p.via, fee } : {}),
      bankRef: bref, version: p.version, preparedBy: p.preparedBy, preparedByEmail: p.preparedByEmail, approvals: p.approvals || [], flags: p.flags || [],
      ...(p.ask ? { ask: p.ask } : {}), ...(p.accountChange ? { accountChange: p.accountChange, callCheck: p.callCheck } : {}),
      collected: t.collected, contributors: t.members, paidBy: admin.name, paidByEmail: admin.email, paidAt: now, ...(bankNote ? { banked: bankNote } : {}) };
    const list = done.concat([part]);
    tx.create(refDoc, { no, part: n, at: now });
    const kind = { n, final: last, release: !!p.release };
    tx.create(ledger.ledgerRef(sid, ledger.partEntryId(no, n)), ledger.payoutEntry({ ...r, no }, { amount: p.amount, bankRef: bref, by: admin.name, byEmail: admin.email, at: now, part: kind }));
    if (fee > 0) tx.create(ledger.ledgerRef(sid, ledger.partFeeEntryId(no, n)), ledger.payoutFeeEntry({ ...r, no }, { amount: fee, via: p.via.name, by: admin.name, byEmail: admin.email, at: now, part: kind }));
    // collected and contributors, here and wherever a payment is saved: a snapshot, what was confirmed when the family was paid. Late
    // contributions come after it and it is not worked out again, so nothing on screen may show it as "collected": the screens count
    // who has paid now (shell.js collectedNow, from adminroster.js calls).
    const paidAll = { status: 'paid', paidAmount: total, paidTo: p.paidTo, bankRef: bref, collected: t.collected, contributors: t.members,
      paidBy: admin.name, paidByEmail: admin.email, paidAt: now, updatedAt: now, ...(p.via ? { paidVia: p.via, payoutFee: fee } : {}) };
    const callAll = { paidSoFar: total, partsPaid: n, paidAmount: total, collected: t.collected, contributors: t.members, paidAt: now, ...(p.via ? { paidVia: p.via } : {}) };
    if (p.release) {
      // The release of the held amount: the request is paid with the total, and the contribution's total grows by the release.
      const rel = { amount: p.amount, part: n, at: now, by: admin.name, byEmail: admin.email };
      tx.update(ref, { parts: list, paidSoFar: total, payout: null, ...paidAll, heldBack: { ...r.heldBack, released: rel } });
      if (callRef) tx.update(callRef, { ...callAll, heldBack: { ...((t.call || {}).heldBack || {}), released: rel } });
    } else if (last && held > 0) {
      // The final part with an amount held back: the request stays approved until the release, but the contribution gets the
      // total so far (the thank-you unlocks now, as before 2.20.1; it does not wait for the release).
      const fromMs = parts.endedAt({ end: x.end, closedAt: t.call && t.call.closedAt, now: now.getTime() });
      const hb = heldRec(held, fromMs, now, { finalPart: n, cap: room.cap });
      tx.update(ref, { parts: list, paidSoFar: total, payout: null, heldBack: hb, updatedAt: now });
      if (callRef) tx.update(callRef, { ...callAll, heldBack: hb });
    } else if (last) {
      // The final part: the request is paid with the total, and the thank-you unlocks.
      tx.update(ref, { parts: list, paidSoFar: total, payout: null, ...paidAll });
      if (callRef) tx.update(callRef, callAll);
    } else {
      // An early part, or a final part with more still to pay (rest): the request stays approved, and only what was paid so far is
      // written (never paidAmount: no thank-you yet).
      tx.update(ref, { parts: list, paidSoFar: total, payout: null, updatedAt: now });
      if (callRef) tx.update(callRef, { paidSoFar: total, partsPaid: n, lastPartAt: now });
    }
    log(sid, admin, p.release ? 'Paid the family: the held amount released' : last ? 'Paid the family: final part' : `Paid the family: part ${n}`, `${no} ${rand(p.amount)} to ${p.paidTo}${p.via ? ` through ${p.via.name} (+ ${rand(fee)} bank fees)` : ''} (${bref}); paid so far ${rand(total)}${held > 0 ? `; ${rand(held)} held back for ${parts.HOLD_DAYS} days` : ''}${rest > 0 ? `; ${rand(rest)} still to pay` : ''}; approved by ${(p.approvals || []).map((a) => a.name).join(', ')}${bankNote ? `; ${rand(bankNote.banked)} of ${rand(bankNote.collected)} seen in the bank${bankNote.over ? ` (more than banked: approved by ${bankNote.approvedBy})` : ''}` : ''}`, tx);
    return { part: n, final: last, release: !!p.release, held, rest, paidSoFar: total };
  });
  return { ok: true, ...out };
});

/**
 * The proof that the family was paid (from the bank, or from the admin who paid them): kept with the part (2.20.0), and with the
 * request and the contribution, so the record shows the money reached the family. part: the part number (the last part when not
 * given). The same proof file is never used for two parts or two requests. Can be replaced; every upload is logged.
 */
export const adminPayoutProof = onCall(async (req) => {
  const { sid, no, file, part } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^C-\d{4,6}$/.test(String(no || ''))) fail('Request not found.');
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  const r = (await ref.get()).data();
  if (!r) fail('Request not found.');
  notOwnBp(admin, r.bp, 'the proof of a payment to its family', 'add');
  const list = parts.partsOf(r);
  if (r.status !== 'paid' && !(r.status === 'approved' && list.length)) fail('Record that the family has been paid first.');
  const n = list.length ? Number(part || list[list.length - 1].n) : 0;
  if (list.length && !list.some((y) => y.n === n)) fail(`There is no part ${n} on ${no}.`);
  const f = takeFile(file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please use a photo or a smaller PDF.');
  const hash = await sha256(f.buf);
  if (list.some((y) => y.proof && y.proof.hash === hash)) fail(`This proof is already on ${list.find((y) => y.proof && y.proof.hash === hash).n === n ? 'this part' : `part ${list.find((y) => y.proof && y.proof.hash === hash).n}`}. Each part needs its own proof from the bank.`);
  const path = `societies/${sid}/requests/${no}/payout-proof-${n ? `p${n}-` : ''}${Date.now()}${f.ext}`;
  await env.files.upload(path, f.buf, f.type);
  const proof = { file: path, hash, at: new Date(), by: admin.name, byEmail: admin.email };
  const callRef = r.callId ? db().doc(`societies/${sid}/calls/${r.callId}`) : null;
  const hashDoc = usedRef(sid, 'proofs', hash);
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    const seen = (await tx.get(hashDoc)).data();
    if (seen) fail(`This proof file was already used for ${seen.no}${seen.part ? ` part ${seen.part}` : ''}. Each payment needs its own proof from the bank.`);
    tx.create(hashDoc, { no, part: n, at: proof.at });
    const now = parts.partsOf(cur);
    if (now.length) {
      const was = now.find((y) => y.n === n);
      const next = now.map((y) => (y.n === n ? { ...y, proof, ...(y.proof ? { proofsBefore: (y.proofsBefore || []).concat([y.proof]).slice(-5) } : {}) } : y));
      const isLast = n === now[now.length - 1].n;
      tx.update(ref, { parts: next, ...(isLast ? { payoutProof: proof } : {}) });
      if (callRef && isLast) tx.update(callRef, { payoutProof: proof });
      log(sid, admin, was && was.proof ? `Replaced the proof for part ${n}` : `Added the proof for part ${n}`, `${no}${r.callId ? ' ' + r.callId : ''}`, tx);
    } else {
      tx.update(ref, { payoutProof: proof });
      if (callRef) tx.update(callRef, { payoutProof: proof });
      log(sid, admin, r.payoutProof ? 'Replaced the proof the family was paid' : 'Added the proof the family was paid', `${no}${r.callId ? ' ' + r.callId : ''}`, tx);
    }
  });
  return { ok: true, file: path, part: n };
});

/**
 * Finish with no bank payment, two full admins (the first asks, a different one confirms). Two cases:
 *   - collection ended and nothing is left for the final part (everything was paid in parts): the request is paid at what was paid in
 *     parts. (With an amount to hold back, parts.KEEP_BACK, none since 2.119.0: the hold starts instead, heldBack.)
 *   - the held amount is R0 (payments were undone after collection ended, 2.20.1): nothing is released and the request is paid.
 * No ledger entry (each part has its own).
 */
export const adminPayoutFinish = onCall(async (req) => {
  const { sid, no } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  const r0 = (await ref.get()).data();
  if (!r0) fail('Request not found.');
  notOwnBp(admin, r0.bp, 'finishing the payments to its family'); // 2.55.1: as filling in, approving and paying (2.29.0)
  const callRef = r0.callId ? db().doc(`societies/${sid}/calls/${r0.callId}`) : null;
  return db().runTransaction(async (tx) => {
    const r = (await tx.get(ref)).data();
    if (r.status !== 'approved' || parts.partsOf(r).length !== parts.partsOf(r0).length || !!r.heldBack !== !!r0.heldBack) fail('Another admin changed this request. Please open it again.');
    // 2.55.2: all of it worked out inside the transaction, as the paid step does: a payment confirmed or undone, or a part filled in,
    // while an admin finishes makes this run again on what is true now (before, money that came in then could be left unpaid).
    if (r.payout) fail('A payment is still waiting on this request.');
    const last = parts.lastPart(r);
    if (last && !(last.proof && last.proof.file)) fail(`Part ${last.n}'s proof must be uploaded first.`);
    const t = await collectedFor(sid, r.callId, tx, true);
    const x = await stageFor(sid, r, t, society);
    if (!x.room.finish) fail(x.room.release ? 'There is still a held amount to release: fill in the release instead.' : 'There is still money to pay to this family: fill in the final part instead.');
    const ask = r.finishAsk, total = parts.paidSoFar(r);
    const held = x.room.release ? 0 : x.room.keep;
    // With nothing held this is the family's end (the request is paid): not while members are asked to help finish, or a gift waits
    // for a check, as for the release. With an amount held, its release still comes and waits for it.
    const busy = held > 0 ? '' : await boostBusy(sid, r, Date.now(), { tx, finish: true });
    if (busy) fail(busy);
    if (!ask) {
      tx.update(ref, { finishAsk: { by: admin.name, byEmail: admin.email, at: new Date() } });
      log(sid, admin, 'Asked to finish paying the family', `${no}: ${x.room.release ? 'nothing is left to release (payments were undone)' : held > 0 ? `nothing to pay in the final part; ${rand(held)} is held back` : 'everything collected was paid in parts'} (${rand(total)} paid)`, tx);
      return { ok: true, asked: true };
    }
    if (rules.sameAdmin(ask.byEmail, admin.email)) fail('You asked for this. A different full admin must confirm it.');
    const now = new Date(), finished = { ...ask, confirmedBy: admin.name, confirmedByEmail: admin.email, at: now };
    if (held > 0) {
      // The hold starts: the request stays approved until the release; the thank-you unlocks if anything was paid.
      const fromMs = parts.endedAt({ end: x.end, closedAt: t.call && t.call.closedAt, now: now.getTime() });
      const hb = heldRec(held, fromMs, now, { finalPart: 0, cap: x.room.cap });
      tx.update(ref, { heldBack: hb, finishAsk: null, finished, updatedAt: now });
      if (callRef) tx.update(callRef, { heldBack: hb, paidSoFar: total, collected: t.collected, contributors: t.members, ...(total > 0 ? { paidAmount: total, paidAt: now } : {}) });
      log(sid, admin, 'Finished the final part: nothing to pay, an amount held back', `${no}: ${rand(total)} paid in ${parts.partsOf(r).length} parts; ${rand(held)} held until ${saDay(fromMs + parts.HOLD_DAYS * 864e5)} if no payment is undone; asked by ${ask.by}`, tx);
      return { ok: true, finished: true, held };
    }
    const rel = x.room.release ? { heldBack: { ...r.heldBack, released: { amount: 0, part: 0, at: now, by: admin.name, byEmail: admin.email } } } : {};
    tx.update(ref, { status: 'paid', paidAmount: total, paidAt: now, collected: t.collected, contributors: t.members, finishAsk: null, finished, updatedAt: now, ...rel });
    if (callRef) tx.update(callRef, { paidAmount: total, paidSoFar: total, collected: t.collected, contributors: t.members, paidAt: now, ...(x.room.release ? { heldBack: { ...((t.call || {}).heldBack || {}), released: rel.heldBack.released } } : {}) });
    log(sid, admin, 'Finished paying the family', `${no}: ${rand(total)} in ${parts.partsOf(r).length} parts${x.room.release ? `; nothing released (${rand(x.room.held)} was held, payments were undone)` : ''}; asked by ${ask.by}`, tx);
    return { ok: true, finished: true, held: 0 };
  });
});

/**
 * The held amount's dates for To do (2.20.1): for each approved request whose collection ended, when the 7 days start (fromMs: when
 * collection ended) and the last payment for its contribution undone or rejected since then (lastUndoMs). Reads only, any admin;
 * no names or amounts. The page works the release out with parts.releaseRoom, the rule the server checks again when it is paid.
 */
export const adminPayoutHeld = onCall(async (req) => {
  const { sid, nos } = req.data || {};
  const { society } = await asAdmin(req, sid);
  const list = [...new Set((Array.isArray(nos) ? nos : []).map(String).filter((n) => /^C-\d{4,6}$/.test(n)))].slice(0, 20);
  const out = {};
  if (!list.length) return { held: out };
  const docs = (await db().getAll(...list.map((n) => db().doc(`societies/${sid}/requests/${n}`)))).map((d) => d.data()).filter((r) => r && r.status === 'approved' && r.callId);
  const ps = docs.length ? await ledger.allData(db().collection(`societies/${sid}/payments`).where('status', 'in', ['undone', 'rejected', 'to-check']), 'no', 'payments') : [];
  const seen = await collectedSeen(sid, docs.filter((r) => !(r.heldBack && rules.toMs(r.heldBack.from))).map((r) => r.callId)); // 2.78.0
  for (const r of docs) {
    let fromMs = r.heldBack ? rules.toMs(r.heldBack.from) : 0;
    if (!fromMs) {
      const t = seen[r.callId], x = roomFor(r, t, society);
      if (!x.end.ended) continue;
      fromMs = parts.endedAt({ end: x.end, closedAt: t.call && t.call.closedAt });
    }
    out[r.no] = { fromMs, lastUndoMs: parts.lastUndoAt(ps, r.callId, fromMs) };
  }
  return { held: out };
});

/**
 * "Stop further payments" (after a part was paid, when the family disputes who should receive the money or a doubt is found): two
 * full admins stop them, and two full admins restart them. op: 'stop' (ask, or confirm a stop another admin asked for), 'restart'
 * (the same, to restart), 'cancel' (take back an ask). While stopped nothing can be filled in, approved or paid.
 */
export const adminPartsStop = onCall(async (req) => {
  const { sid, no, op, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!['stop', 'restart', 'cancel'].includes(op)) fail('Choose what to do.');
  const why = cleanText(reason, 200);
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  return db().runTransaction(async (tx) => {
    const r = (await tx.get(ref)).data();
    if (!r) fail('Request not found.');
    notOwnBp(admin, r.bp, 'payments to its family', 'stop or restart');
    if (r.status !== 'approved' || !parts.partsOf(r).length) fail('Payments can be stopped only after part 1 was paid, while the request is still open.');
    const s = r.partsStop || {}, ask = s.ask || null;
    if (op === 'cancel') {
      if (!ask) fail('Nothing was asked.');
      tx.update(ref, { partsStop: { ...s, ask: null } });
      log(sid, admin, 'Took back an ask to stop or restart payments', no, tx);
      return { ok: true };
    }
    const want = op === 'stop';
    if (want === !!s.stopped) fail(want ? 'Further payments are already stopped.' : 'Payments are not stopped.');
    if (!ask || ask.op !== op) {
      if (why.length < 3) fail(want ? 'Say why further payments should stop.' : 'Say why payments can start again.');
      tx.update(ref, { partsStop: { ...s, ask: { op, reason: why, by: admin.name, byEmail: admin.email, at: new Date() } } });
      log(sid, admin, want ? 'Asked to stop further payments' : 'Asked to restart payments', `${no}: ${why}`, tx);
      return { ok: true, asked: true };
    }
    if (rules.sameAdmin(ask.byEmail, admin.email)) fail('You asked for this. A different full admin must confirm it.');
    const done = { ...ask, confirmedBy: admin.name, confirmedByEmail: admin.email, confirmedAt: new Date() };
    tx.update(ref, { partsStop: { stopped: want, ask: null, last: done, history: (s.history || []).concat([done]).slice(-10) } });
    log(sid, admin, want ? 'Stopped further payments' : 'Restarted payments', `${no}: ${ask.reason}; asked by ${ask.by}`, tx);
    return { ok: true, stopped: want };
  });
});

/**
 * The family's bank confirmation letter (2.20.0): a full admin types what it says (the account holder, the bank, the last 4
 * digits of the account), when the robot has not read it or read it wrongly. Only the last 4 digits are kept. What an admin types
 * wins over the robot's read. The letter's account becomes the account on file for every part (parts.accountOnFile).
 */
export const adminBankLetterFacts = onCall(async (req) => {
  const { sid, no, holder, bank, last4 } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const h = cleanText(holder, 80), b = cleanText(bank, 40), d = String(last4 || '').replace(/\D/g, '');
  if (h.length < 3) fail('Type the account holder\'s name as it is on the letter.');
  if (b.length < 2) fail('Type the bank\'s name.');
  if (d.length !== 4) fail('Type the last 4 digits of the account number.');
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  return db().runTransaction(async (tx) => {
    const r = (await tx.get(ref)).data();
    if (!r) fail('Request not found.');
    notOwnBp(admin, r.bp, "its family's bank details", 'type');
    if (!r.bankLetter || !r.bankLetter.file) fail('There is no bank confirmation letter on this request.');
    if (!['pending', 'approved', 'disputed'].includes(r.status)) fail(`${no} is ${r.status}: the letter can no longer change.`);
    const now = new Date();
    tx.update(ref, { bankLetter: { ...r.bankLetter, facts: { holder: h, bank: b, last4: d, by: admin.name, byEmail: admin.email, at: now }, changedAt: now } });
    log(sid, admin, 'Typed the bank letter\'s details', `${no}: ${b} ••••${d}`, tx);
    return { ok: true };
  });
});

/* ---------------- 2.31.0: the payout is capped at money seen in the bank ---------------- */

/**
 * Full admins: how much of the money collected for this request's contribution has been seen in the bank (banked.js), for the
 * payout card: { collected, banked, notSeen, cash, unseen (payment numbers, at most 30), paidSoFar, capped (the payment waiting
 * is the final part, the release or a payout in one go), waiting (its amount), over (it would pay more than banked), bypass }.
 * Reads only.
 */
export const adminPayoutBanked = onCall(async (req) => {
  const { sid, no } = req.data || {};
  await asAdmin(req, sid, { full: true });
  if (!/^C-\d{4,6}$/.test(String(no || ''))) fail('Request not found.');
  const r = (await db().doc(`societies/${sid}/requests/${no}`).get()).data();
  if (!r) fail('Request not found.');
  return bankedNow(sid, r, ledger.wholeKept); // 2.122.1: only shown, so from the reads kept while nothing changed
});

/** 2.54.0: the bank figures with the help from the boost pot in them (seen: how much of it was seen in the bank, pot.potSeen). */
function withPot(b, r, t, limit, seen) {
  const pot = r.potTop ? Math.max(0, parts.familyMoney({ collected: t.collected, limit, top: r.potTop }) - Math.min(limit, t.collected)) : 0;
  if (!pot) return b;
  const collected = ledger.cents(b.collected + pot), banked = ledger.cents(b.banked + Math.min(pot, seen));
  return { ...b, collected, banked, notSeen: ledger.cents(collected - banked), pot };
}

/**
 * 2.55.0: the bank figures with what members gave for help to finish (boost.js): what it adds for the family (never above the limit)
 * counts as collected, and as banked only as far as it was seen in the bank (seen: boost.boostSeen).
 */
function withBoost(b, r, t, limit, seen) {
  const help = r.boost ? Math.max(0, fundsOf(r, t, limit) - parts.familyMoney({ collected: t.collected, limit, top: r.potTop })) : 0;
  if (!help) return b;
  const collected = ledger.cents(b.collected + help), banked = ledger.cents(b.banked + Math.min(help, seen));
  return { ...b, collected, banked, notSeen: ledger.cents(collected - banked), help };
}

/** The banked figures for a request as it is now (see adminPayoutBanked). read: ledger.wholeNow for the check that allows a payment (overCheck). */
async function bankedNow(sid, r, read = ledger.wholeNow) {
  const t = await collectedFor(sid, r.callId, null, false, read);
  const ev = await bankEvidence(sid, read), soc = (await db().doc(`societies/${sid}`).get()).data() || {};
  const lim = Number(soc.payout || 15000);
  const b = withBoost(withPot(bankedWith(ev, { callId: r.callId, amount: Number((t.call || {}).amount || 0), members: t.list || [] }), r, t, lim, await potSeen(sid, soc, r, ev)), r, t, lim, await boostSeen(sid, r, ev));
  const p = r.payout || null, paidSoFar = parts.paidSoFar(r), waiting = p ? Number(p.amount || 0) : 0;
  const isCapped = capped(p);
  return { ...b, unseen: b.unseen.slice(0, 30), paidSoFar, capped: isCapped, waiting, over: isCapped && paidSoFar + waiting > b.banked + 0.004,
    most: Math.max(0, ledger.cents(b.banked - paidSoFar)), bypass: p ? bypassFor(p) : null };
}

/**
 * Ask to pay a family's final part (or the release) although it is more than the money seen in the bank: a different full admin
 * must approve it, with the reason (fixes.js, To do > Needs your approval). The approval holds only for this version of the payout (filling
 * it in again needs a new one). Nothing else changes: 2 approvers still approve it, and a different admin pays it.
 */
export const adminPayoutBankedAsk = onCall(async (req) => {
  const { sid, no, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^C-\d{4,6}$/.test(String(no || ''))) fail('Request not found.');
  const r = (await db().doc(`societies/${sid}/requests/${no}`).get()).data();
  if (!r) fail('Request not found.');
  notOwnBp(admin, r.bp, 'to pay its family more than the bank has shown', 'ask');
  const why = fixReason(reason);
  const x = await overCheck(sid, r);
  return askFix(sid, admin, { kind: 'overBanked', data: { no, version: Number(r.payout.version), reason: why }, key: `${no}/${r.payout.version}`, bp: r.bp || '', reason: why,
    summary: `${no} ${partWords(r.payout)}: ${rand(ledger.cents(x.paidSoFar + x.waiting))} in all, ${rand(x.banked)} of ${rand(x.collected)} seen in the bank` });
});
registerFix('overBanked', {
  label: 'Pay a family more than the bank has shown',
  run: async (sid, admin, society, { no, version, reason }) => {
    const ref = db().doc(`societies/${sid}/requests/${no}`);
    const x = await overCheck(sid, (await ref.get()).data(), version);
    return db().runTransaction(async (tx) => {
      const r = (await tx.get(ref)).data();
      if (!r || r.status !== 'approved' || !r.payout || Number(r.payout.version) !== Number(version)) fail('The payout was changed since this was asked. Turn this down and ask again.');
      const ok = { version: Number(version), banked: x.banked, collected: x.collected, askedBy: admin.askedBy || '', approvedBy: admin.approvedBy || '', approvedByEmail: admin.approvedByEmail || '', reason: reason || '', at: new Date() };
      tx.update(ref, { payout: { ...r.payout, bankedOk: ok } });
      log(sid, admin, 'Allowed a payout above the money seen in the bank', `${no} ${partWords(r.payout)}: ${rand(x.paidSoFar + x.waiting)} in all, ${rand(x.banked)} of ${rand(x.collected)} seen in the bank`, tx);
      return { ok: true, banked: x.banked };
    });
  },
});

/** A waiting final part (or release) that is more than banked; fails with why there is nothing to allow. */
async function overCheck(sid, r, version = null) {
  if (!r) fail('Request not found.');
  const p = r.payout;
  if (r.status !== 'approved' || !p) fail('There is no payment waiting on this request.');
  if (version != null && Number(p.version) !== Number(version)) fail('The payout was changed since this was asked. Turn this down and ask again.');
  if (!capped(p)) fail('Only the final part (or the held amount) is checked against the bank. An earlier part is never stopped by it.');
  const x = await bankedNow(sid, r);
  if (!x.over) fail(`Nothing to allow: ${rand(x.paidSoFar + x.waiting)} in all is not more than the ${rand(x.banked)} seen in the bank.`);
  return x;
}

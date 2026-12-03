// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin actions. Every change is checked against the society's rules here, logged, and kept in step
// with the roster. Admins are identified by their Google account email, checked on every call.
import { takeFile, MAX_PAY_BYTES, fileDeathRequest } from './member.js';
import * as codes from './codes.js';
import { createLoginLink, LINK_HOURS } from './loginlink.js';
import * as rules from './rules.js';
import * as roster from './roster.js';
import { FieldValue } from './store.js';
import { onCall, HttpsError, fail, db, env } from './core.js';
import { newPin, changePin } from './adminpin.js';
import * as ledger from './ledger.js';
const SID_RE = /^[a-z0-9-]{3,40}$/;
const REQUEST_STATUSES = ['pending', 'approved', 'paid', 'rejected', 'disputed'];
const HOUR = 36e5;

/* ---------------- who is calling ---------------- */

/** The calling admin for this society, checked against the admins list on every call. */
async function asAdmin(req, sid, { full = false, popia = true } = {}) {
  const t = req.auth && req.auth.token;
  if (!t || !t.email || t.email_verified === false) throw new HttpsError('unauthenticated', 'Please sign in with your Google account.');
  if (!SID_RE.test(String(sid || ''))) throw new HttpsError('invalid-argument', 'Unknown society.');
  // A PIN sign-in counts only for the society it was made in.
  if (t.via === 'pin' && t.sid !== sid) throw new HttpsError('permission-denied', 'You are not an admin for this society.');
  const email = String(t.email).toLowerCase();
  const [a, s] = await db().getAll(db().doc(`societies/${sid}/admins/${email}`), db().doc(`societies/${sid}`));
  if (!a.exists || !['full', 'limited'].includes(a.data().role)) throw new HttpsError('permission-denied', 'You are not an admin for this society.');
  // A PIN session is only good while the admin's PIN version is the one it was signed with (a new PIN signs out every phone).
  if (t.via === 'pin' && (Number(t.pv) || 0) !== (Number(a.data().pv) || 0)) throw new HttpsError('unauthenticated', 'Your PIN was changed. Please sign in again.');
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

/** After Google sign-in: which societies this person administers. */
export const adminActivate = onCall(async (req) => {
  const t = req.auth && req.auth.token;
  if (!t || !t.email || t.email_verified === false) throw new HttpsError('unauthenticated', 'Please sign in with your Google account.');
  const email = String(t.email).toLowerCase();
  const snap = await db().collectionGroup('admins').where('email', '==', email).get();
  const list = [];
  for (const d of snap.docs) {
    const sid = d.ref.parent.parent.id, a = d.data();
    if (!['full', 'limited'].includes(a.role)) continue;
    if (t.via === 'pin' && (t.sid !== sid || (Number(t.pv) || 0) !== (Number(a.pv) || 0))) continue;
    const s = (await db().doc(`societies/${sid}`).get()).data() || {};
    list.push({ sid, name: s.name || sid, role: a.role, adminName: a.name || '', popiaOk: !!(a.popia && a.popia.version === (s.popiaVersion || '1')), owner: (s.owners || []).includes(email) });
  }
  for (const s of list) await maybeApplyHolds(s.sid);
  return { societies: list };
});

export const adminAcceptPopia = onCall(async (req) => {
  const sid = req.data?.sid;
  const { admin, society } = await asAdmin(req, sid, { popia: false });
  if (req.data?.agree !== true) fail('Please tick the box to show you agree.');
  await db().doc(`societies/${sid}/admins/${admin.email}`).update({ popia: { version: society.popiaVersion || '1', acceptedAt: FieldValue.serverTimestamp() } });
  await log(sid, admin, 'Accepted admin privacy rules', '');
  return { ok: true };
});

/** Owners add, change or remove admins. Removing takes effect at once. */
export const adminSetAdmin = onCall(async (req) => {
  const { sid, email, role, name } = req.data || {};
  const { admin, society } = await asAdmin(req, sid);
  if (!(society.owners || []).includes(admin.email)) throw new HttpsError('permission-denied', 'Only the society owner can manage admins.');
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) fail('Please enter a valid email address.');
  if (e === admin.email && role !== 'full') fail('You cannot remove or limit yourself.');
  const ref = db().doc(`societies/${sid}/admins/${e}`);
  if (!role) {
    await ref.delete();
    await log(sid, admin, 'Removed admin', e);
  } else {
    if (!['full', 'limited'].includes(role)) fail('Choose full or limited.');
    const clean = String(name || '').trim().slice(0, 40);
    if (!clean) fail('Please enter the admin’s name.');
    const same = await db().collection(`societies/${sid}/admins`).where('name', '==', clean).get();
    if (same.docs.some((d) => d.id !== e)) fail('Another admin already has this name. Add a surname or initial, so the sign-in list is clear.');
    await ref.set({ email: e, name: clean, role }, { merge: true });
    await log(sid, admin, 'Set admin', `${clean} (${e}): ${role}`);
  }
  return { ok: true };
});

/** Full admins give an admin (themselves included) a new sign-in PIN, shown once. */
export const adminNewPin = onCall(async (req) => {
  const { sid, email } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  return { pin: await newPin(sid, admin, email || admin.email) };
});

/** An admin sets or changes their own sign-in PIN. */
export const adminChangePin = onCall(async (req) => {
  const { sid, oldPin, newPin: next } = req.data || {};
  const { admin } = await asAdmin(req, sid);
  await changePin(sid, admin, oldPin, next);
  return { ok: true };
});

/** Owners: who has accepted the current privacy notice (members and admins). */
export const adminPopiaStats = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin, society } = await asAdmin(req, sid);
  if (!(society.owners || []).includes(admin.email)) throw new HttpsError('permission-denied', 'Only the society owner can see this.');
  const v = society.popiaVersion || '1';
  const ms = (await db().collection(`societies/${sid}/members`).where('status', 'in', ['active', 'waiting']).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  const act = ms.filter((m) => m.status === 'active');
  const rv = society.rulesVersion || null;
  const privOk = (m) => !!(m.popia && m.popia.version === v);
  const rulesOk = (m) => !rv || !!(m.rules && m.rules.version === rv);
  const missing = act.filter((m) => !(privOk(m) && rulesOk(m)))
    .map((m) => ({ bp: m.bp, name: `${m.name} ${m.surname}`.trim(), cell: m.cell || '', privacy: privOk(m), rules: rulesOk(m) }))
    .sort((a, b) => (a.bp < b.bp ? -1 : 1));
  const admins = (await db().collection(`societies/${sid}/admins`).get()).docs.map((d) => d.data())
    .map((a) => ({ name: a.name, ok: !!(a.popia && a.popia.version === v), when: a.popia && a.popia.acceptedAt ? a.popia.acceptedAt : null }));
  return { version: v, rulesVersion: rv, active: act.length, accepted: act.length - missing.length, rulesAccepted: rv ? act.filter(rulesOk).length : null, waiting: ms.length - act.length, missing, admins };
});

/* ---------------- payments ---------------- */

/** Confirm or reject a proof of payment. Cash recorded by an admin must be confirmed by a different admin. */
export const adminDecidePayment = onCall(async (req) => {
  const { sid, no, decision } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!['confirmed', 'rejected'].includes(decision)) fail('Choose Confirm or Reject.');
  const pRef = db().doc(`societies/${sid}/payments/${no}`);
  const p0 = await pRef.get();
  if (!p0.exists) fail('Payment not found.');
  const bp = p0.data().bp;
  const allCalls = (await db().collection(`societies/${sid}/calls`).get()).docs.map((d) => d.data());
  const openCalls = allCalls.filter((c) => c.open).sort((a, b) => rules.toMs(a.openedAt) - rules.toMs(b.openedAt));
  const callAmounts = Object.fromEntries(allCalls.map((c) => [c.id, Number(c.amount || society.levy || 0)]));
  let thanks = null;
  await withMember(sid, bp, async (member, tx) => {
    const p = (await tx.get(pRef)).data();
    if (p.status !== 'to-check') fail('Another admin already dealt with this payment.');
    if (decision === 'confirmed' && rules.sameAdmin(admin.email, p.recordedBy)) fail('You recorded this cash yourself. A different admin must confirm it.');
    const upd = { status: decision, decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: FieldValue.serverTimestamp() };
    if (decision === 'confirmed') {
      // Where the money goes: items paid in full (R5 either way counts), part payments kept towards an item, extra as credit.
      const already = [...(rules.regPaid(member) ? ['REG'] : []), ...Object.keys(member.calls || {})];
      const a = rules.allocate({ amount: p.amount, items: p.items, regFee: society.regFee, levy: society.levy, callAmounts, part: member.part || {}, paid: already });
      const applied = { paid: a.paid, credit: a.credit, roundup: a.roundup, short: a.short, parts: a.parts };
      upd.applied = applied;
      // The money is now in the fund: one ledger entry, made in this same transaction (it fails if the entry already exists).
      tx.create(ledger.ledgerRef(sid, ledger.payEntryId(p.no)), ledger.paymentEntry({ ...p, applied }, society, callAmounts, { by: admin.name, byEmail: admin.email, at: new Date() }));
      for (const it of a.paid) {
        if (it === 'REG') member.regFee = { ...(member.regFee || {}), status: 'paid', paymentNo: p.no, paidAt: new Date() };
        else {
          member.calls = { ...(member.calls || {}), [it]: 'paid' };
          if (member.arrears && member.arrears[it]) { const { [it]: _done, ...rest } = member.arrears; if (Object.keys(rest).length) member.arrears = rest; else delete member.arrears; }
        }
      }
      if (Object.keys(a.part).length) member.part = a.part; else delete member.part;
      if (a.credit > 0) {
        const n = rules.advanceCount(p.items), levy = Number(society.levy || 0);
        const reason = n && a.credit === n * levy ? `Paid ${n} contribution${n > 1 ? 's' : ''} in advance (${p.no})` : `Paid R${a.credit} in advance (${n ? '' : 'more than due on '}${p.no})`;
        member.credit = Number(member.credit || 0) + a.credit;
        member.creditLog = (member.creditLog || []).concat([{ amount: a.credit, reason, ref: p.no, by: admin.name, at: new Date() }]).slice(-20);
        // Money paid ahead pays any contribution that is already open (oldest first), as if it had been there when it opened.
        payOpenFromCredit(member, openCalls, society);
      }
      if (member.onHold && (member.calls || {})[member.onHold.callId]) delete member.onHold;
      thanks = rules.thanksLink(society.name || 'The society', member, { ...p, applied });
    }
    tx.update(pRef, upd);
    log(sid, admin, decision === 'confirmed' ? 'Payment confirmed' : 'Payment rejected', `${p.no} ${bp} R${p.amount}`, tx);
  });
  return { ok: true, thanks };
});

/** SHA-256 of a file's bytes, to notice the same proof used twice. */
export async function bytesHash(buf) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf))).map((b) => b.toString(16).padStart(2, '0')).join(''); }

/** The name or reference on the bank statement when it is not the member's (for example "X Zikizela"): helps the money check. */
const cleanRef = (s) => String(s || '').replace(/[^A-Za-z0-9 .\-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);

/** Where an admin-recorded payment came from, as shown on the confirm card. */
const SOURCES = ['cash', 'proof', 'statement', 'deposit'];

/** A member's owed list, credit and limits for recording a payment (adminOwed and filePayment use the same reads). */
async function owedNow(sid, society, bp) {
  const m = await db().doc(`societies/${sid}/members/${codes.normBp(bp)}`).get();
  if (!m.exists) fail('Member not found.');
  const member = m.data();
  const calls = await db().collection(`societies/${sid}/calls`).where('open', '==', true).get();
  const pend = (await db().collection(`societies/${sid}/payments`).where('bp', '==', member.bp).where('status', '==', 'to-check').get()).docs.map((d) => d.data());
  const owed = rules.owedItems(society, member, calls.docs.map((d) => ({ id: d.id, ...d.data() })), pend);
  return { member, pend, owed };
}

/**
 * Full admins: what a member owes right now, so the record form never works it out itself. Items already waiting for a check
 * are left out; part payments are taken off. room: rand of credit the member can still take on within the usual limit of 6
 * contributions (more is kept as credit all the same, with a note for the confirming admin).
 */
export const adminOwed = onCall(async (req) => {
  const { sid, bp } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true });
  const { member, pend, owed } = await owedNow(sid, society, bp);
  return {
    bp: member.bp, name: `${member.name || ''} ${member.surname || ''}`.trim(), status: member.status, owed,
    credit: Number(member.credit || 0), room: rules.creditRoom(society, member, pend), advanceRoom: rules.advanceRoom(society, member, pend),
    levy: Number(society.levy || 0), regFee: rules.feeInUse(society) ? Number(society.regFee || 0) : 0,
    waiting: pend.map((p) => ({ no: p.no, amount: p.amount, items: p.items || [] })),
  };
});

/**
 * Shared by every way an admin records money: checks the items and amount, then files a to-check payment for a different
 * admin to confirm. With no items chosen it is for everything owed (oldest first), or, with nothing owed, paid ahead.
 * Stores the plan (rules.allocate now) so the confirm card can show where the money goes.
 */
async function filePayment(sid, admin, society, { bp, items, amount, paidOn, method, from, source, file, note, allowDup, bankRef }) {
  const { member, pend, owed } = await owedNow(sid, society, bp);
  const amt = Number(amount);
  if (!(amt > 0 && amt < 100000)) fail('Please check the amount.');
  let asked = (items || []).map(String);
  const picked = asked.length > 0; // chosen by hand; otherwise the credit limit below decides
  const already = asked.filter((x) => /^L-\d+$/.test(x) && (member.calls || {})[x]);
  if (already.length) fail(`${member.bp} has already paid ${already.join(', ')}.`);
  if (!asked.length) {
    if (!owed.length && (member.status !== 'active' || !(Number(society.levy || 0) > 0))) fail(`${member.bp} owes nothing right now${member.status !== 'active' ? ' and is not on the main list' : ''}, so there is nothing to record this for.`);
    asked = rules.defaultItems(owed, amt, society.levy);
  }
  const its = owed.map((o) => o.no).filter((x) => asked.includes(x)); // oldest first, whatever order was sent
  const adv = rules.advanceCount(asked);
  if (adv) {
    if (picked && adv > rules.advanceRoom(society, member, pend)) fail(`At most ${rules.MAX_ADVANCE} contributions can be paid in advance, counting any credit the member already has.`);
    its.push('ADV' + adv);
  }
  if (!its.length) fail('Choose what the payment was for.');
  if (!rules.validPastDate(String(paidOn || ''), 2020)) fail('Please check the date.');
  const due = owed.filter((o) => its.includes(o.no)).reduce((t, o) => t + o.amount, 0) + adv * Number(society.levy || 0);
  const a = rules.planFor(amt, its, owed, society);
  const over = rules.overLimitNote(a.credit, rules.creditRoom(society, member, pend), society.levy); // money already paid: kept, never refused
  const f = file && file.data ? takeFile(file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please use a photo of the slip.') : null;
  const fileHash = f ? await bytesHash(f.buf) : '';
  // Possible doubles: the same member and amount within 2 days or paid on the same date (a member upload and an admin, or two
  // admins, entering the same money). Kept on the payment for the admin who confirms it; the admin recording it is asked first.
  const mine = (await db().collection(`societies/${sid}/payments`).where('bp', '==', member.bp).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  const doubles = rules.possibleDoubles({ bp: member.bp, amount: amt, paidOn }, mine).map(rules.doubleOf);
  // The same proof sent twice, or a possible double: ask before saving it again. Saved anyway after the warning: noted on
  // the payment for the admin who confirms it, and in the admin log.
  let warn = '';
  if (fileHash) {
    const same = (await db().collection(`societies/${sid}/payments`).where('fileHash', '==', fileHash).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data()).find((x) => x.status !== 'rejected' && x.status !== 'undone');
    if (same) warn = `this proof was already used for ${same.no} (${same.bp}, R${same.amount}).`;
  }
  if (!warn && doubles.length) {
    const d = doubles[0], h = d.at ? Math.max(0, Math.round((Date.now() - d.at) / 36e5)) : null;
    const when = h == null ? `paid on ${paidOn}` : h < 1 ? 'less than an hour ago' : h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
    warn = `${member.bp} already has ${d.no} for R${d.amount} (${d.by === 'the member' ? 'from the member' : 'recorded by ' + d.by}, ${when}). Same slip?`;
  }
  if (warn && !allowDup) fail(`Possible duplicate: ${warn}`);
  const anyway = warn ? `Saved anyway by ${admin.name} after the warning: ${warn}` : '';
  const no = await nextNo(sid, 'nextPay', 'P-');
  let path = '';
  if (f) { path = `societies/${sid}/payments/${no}/${no} ${member.bp}${f.ext}`; await env.files.upload(path, f.buf, f.type); }
  const checks = [anyway, rules.amountNote(amt, due), over, rules.doubleNote(doubles), note || ''].filter(Boolean).join('; ');
  const plan = { paid: a.paid, took: a.took, credit: a.credit, roundup: a.roundup, short: a.short, parts: a.parts };
  await db().doc(`societies/${sid}/payments/${no}`).set({
    no, bp: member.bp, member: `${member.name} ${member.surname}`.trim(), items: its, amount: amt, due, plan, paidOn, method, from,
    recordedBy: admin.email, recordedByName: admin.name, source: SOURCES.includes(source) ? source : 'cash', file: path, fileHash, checks, doubles,
    ...(cleanRef(bankRef) ? { bankRef: cleanRef(bankRef) } : {}),
    status: 'to-check', receivedAt: FieldValue.serverTimestamp(),
  });
  if (anyway) await log(sid, admin, 'Saved a possible duplicate', `${no} ${member.bp} R${amt}: ${warn}`.slice(0, 500));
  return { no, bp: member.bp, amt, items: its, plan };
}

/**
 * An admin records a payment for a member: cash handed to them, or an EFT / cash deposit the member paid at the bank
 * and sent proof of (for example on WhatsApp). The proof is optional for cash. Another admin confirms it.
 * No items: for everything owed (registration, then the oldest contribution), any extra kept as credit.
 */
export const adminRecordCash = onCall(async (req) => {
  const { sid, bp, items, amount, paidOn, method, file, allowDup, bankRef } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const how = ['EFT', 'Cash deposit'].includes(method) ? method : 'Cash to an admin';
  if (how !== 'Cash to an admin' && !(file && file.data)) fail('Add the proof of payment the member sent you.');
  const note = how === 'Cash to an admin' ? '' : `Recorded by ${admin.name} from proof the member sent. Check it on the bank statement.`;
  const r = await filePayment(sid, admin, society, { bp, items, amount, paidOn, method: how, from: `Admin: ${admin.name}`, source: how === 'Cash to an admin' ? 'cash' : 'proof', file, note, allowDup: allowDup === true, bankRef });
  await log(sid, admin, how === 'Cash to an admin' ? 'Recorded cash' : 'Recorded payment', `${r.no} ${r.bp} R${r.amt} (${how})`);
  return { payNo: r.no, items: r.items, plan: r.plan };
});

/**
 * What "Read the proof" found (amounts, dates, times, the reference the payer typed), kept on the payment so the money check can
 * use it: the reference links a bank line in someone else's name, and the time orders payments within a day. Only a help.
 */
export const adminSaveProofFacts = onCall(async (req) => {
  const { sid, no, facts } = req.data || {};
  await asAdmin(req, sid, { full: true });
  if (!/^P-\d{4,6}$/.test(String(no || ''))) fail('Unknown payment.');
  const f = facts || {};
  const list = (a, re) => (Array.isArray(a) ? a : []).map(String).filter((x) => re.test(x)).slice(0, 5);
  const proofRead = { amounts: (Array.isArray(f.amounts) ? f.amounts : []).map(Number).filter((v) => v > 0 && v < 100000).slice(0, 5),
    dates: list(f.dates, /^20\d\d-\d\d-\d\d$/), times: list(f.times, /^\d\d:\d\d$/), ref: cleanRef(f.ref), at: new Date() };
  const ref = db().doc(`societies/${sid}/payments/${no}`);
  const p = (await ref.get()).data();
  if (!p) fail('Unknown payment.');
  // The same slip on another payment (any member): flagged on this one for the admin who confirms it.
  const others = proofRead.amounts.length ? (await db().collection(`societies/${sid}/payments`).where('amount', 'in', proofRead.amounts).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data()) : [];
  const same = rules.sameSlip(no, proofRead, others);
  const up = { proofRead };
  const fresh = same.filter((x) => !(p.doubles || []).some((d) => d.no === x.no && d.slip));
  if (fresh.length) {
    up.doubles = (p.doubles || []).filter((d) => !fresh.some((x) => x.no === d.no)).concat(fresh.map((x) => ({ ...rules.doubleOf(x), slip: true })));
    up.checks = [p.checks || '', ...fresh.map((x) => `Same slip as ${x.no} (${x.bp}, R${x.amount}, ${x.status === 'confirmed' ? 'confirmed' : 'waiting for a check'})`)].filter(Boolean).join('; ');
  }
  await ref.update(up);
  return { ok: true, same: same.map((x) => ({ no: x.no, bp: x.bp, amount: Number(x.amount), status: x.status })) };
});

/**
 * Add the proof to a payment that is waiting for a check (for example a picture of the bank statement line, when it was
 * recorded from the statement or sent with no proof). Full admins; replacing a proof is allowed and logged. The same proof
 * already used on another payment is refused unless allowDup.
 */
export const adminPaymentProof = onCall(async (req) => {
  const { sid, no, file, allowDup } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^P-\d{4,6}$/.test(String(no || ''))) fail('Payment not found.');
  const ref = db().doc(`societies/${sid}/payments/${no}`);
  const p = (await ref.get()).data();
  if (!p) fail('Payment not found.');
  if (p.status !== 'to-check') fail('Proof can only be added while the payment is waiting for a check.');
  const f = takeFile(file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please use a photo or a smaller PDF.');
  const fileHash = await bytesHash(f.buf);
  if (allowDup !== true) {
    const same = (await db().collection(`societies/${sid}/payments`).where('fileHash', '==', fileHash).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data()).find((x) => x.no !== no && x.status !== 'rejected' && x.status !== 'undone');
    if (same) fail(`Possible duplicate: this proof was already used for ${same.no} (${same.bp}, R${same.amount}).`);
  }
  const path = `societies/${sid}/payments/${no}/${no} ${p.bp} proof-${Date.now()}${f.ext}`;
  await env.files.upload(path, f.buf, f.type);
  await ref.update({ file: path, fileHash, proofAddedBy: admin.name, proofAddedAt: new Date() });
  await log(sid, admin, p.file ? 'Replaced the proof of a payment' : 'Added the proof of a payment', `${no} ${p.bp}`);
  return { ok: true, file: path };
});

/* ---------------- bank deposits that are not linked to a member ---------------- */

const depPub = (d) => ({ id: d.id, date: d.date, desc: d.desc, amount: d.amount, group: d.group || '', hint: d.hint || '', status: d.status || 'open', bp: d.bp || '', payNo: d.payNo || '' });

export const adminDeposits = onCall(async (req) => {
  const { sid } = req.data || {};
  await asAdmin(req, sid);
  const all = (await db().collection(`societies/${sid}/deposits`).limit(ledger.LEDGER_MAX).get()).docs.map((d) => depPub({ id: d.id, ...d.data() }));
  const open = all.filter((d) => d.status === 'open').sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return { open, done: all.length - open.length, total: open.reduce((t, d) => t + Number(d.amount || 0), 0) };
});

export const adminDepositAdd = onCall(async (req) => {
  const { sid, date, desc, amount } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const amt = Number(amount);
  const d = String(desc || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (d.length < 3) fail('Copy the description from the bank statement.');
  if (!(amt > 0 && amt < 100000)) fail('Please check the amount.');
  if (!rules.validPastDate(String(date || ''), 2020)) fail('Please check the date.');
  const ref = db().collection(`societies/${sid}/deposits`).doc();
  await ref.set({ id: ref.id, date, desc: d, amount: amt, status: 'open', addedBy: admin.name || 'Admin', at: new Date() });
  await log(sid, admin, 'Added unlinked deposit', `R${amt} ${d}`);
  return { ok: true, id: ref.id };
});

/** Link a deposit to a member: files a to-check payment (a different admin confirms), or sets the deposit aside. */
export const adminDepositAssign = onCall(async (req) => {
  const { sid, id, bp, items, ignore, reason } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const ref = db().doc(`societies/${sid}/deposits/${String(id || '').replace(/[^A-Za-z0-9]/g, '')}`);
  const cur = await ref.get();
  if (!cur.exists) fail('That deposit was not found.');
  const d = cur.data();
  if (d.status && d.status !== 'open') fail('That deposit has already been dealt with.');
  if (ignore) {
    if (String(reason || '').trim().length < 3) fail('Say why it is being set aside (for example "not a member payment").');
    await ref.set({ ...d, status: 'set aside', note: String(reason).trim().slice(0, 120), by: admin.name || 'Admin', decidedAt: new Date() });
    await log(sid, admin, 'Set aside a deposit', `R${d.amount} ${d.desc}`);
    return { ok: true };
  }
  const r = await filePayment(sid, admin, society, { bp, items, amount: d.amount, paidOn: d.date, method: 'Bank deposit', from: `Bank statement: ${d.desc}`.slice(0, 120), source: 'deposit' });
  await ref.set({ ...d, status: 'assigned', bp: r.bp, payNo: r.no, by: admin.name || 'Admin', decidedAt: new Date() });
  await log(sid, admin, 'Linked a deposit', `${r.no} ${r.bp} R${r.amt}`);
  return { payNo: r.no, items: r.items, plan: r.plan };
});

/**
 * A member paid with their BP number as the reference but sent no proof: record it straight from the bank statement line.
 * Pays what they owe if the amount fits, otherwise counts as contributions in advance. The same line can only be used once.
 */
export const adminRecordFromStatement = onCall(async (req) => {
  const { sid, bp, amount, date, line, items, amounts, allowDup } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const text = String(line || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (text.length < 6) fail('The statement line is missing.');
  const amt = Math.round(Number(amount));
  const paidOn = rules.validPastDate(String(date || ''), 2020) ? String(date) : new Date().toISOString().slice(0, 10);
  // The line's key: its date and every amount on it (money in and the running balance after it), so the same line from
  // another download of the statement, where the description may be cut at a different place, is still caught. Lines
  // recorded before this key existed are found by their text.
  const nums = (Array.isArray(amounts) ? amounts : []).map(Number).filter((v) => Number.isFinite(v)).slice(0, 6);
  const textId = 'line' + (await bytesHash(new TextEncoder().encode(text))).slice(0, 24);
  const id = nums.length >= 2 ? 'line' + (await bytesHash(new TextEncoder().encode(`${paidOn}|${nums.map((v) => v.toFixed(2)).join('|')}`))).slice(0, 24) : textId;
  const ref = db().doc(`societies/${sid}/deposits/${id}`);
  for (const r of [ref, db().doc(`societies/${sid}/deposits/${textId}`)]) {
    const cur = await r.get();
    if (cur.exists) fail(`This statement line was already recorded${cur.data().payNo ? ` (${cur.data().payNo})` : ''}.`);
  }
  // No items: what they owe (oldest first, extra kept as credit), or with nothing owed, paid ahead.
  const r = await filePayment(sid, admin, society, { bp, items, amount: amt, paidOn, method: 'Bank deposit', from: `Bank statement: ${text}`.slice(0, 120), source: 'statement',
    note: `Recorded by ${admin.name} from the bank statement (BP number in the reference).`, allowDup: allowDup === true });
  await ref.set({ id, date: paidOn, desc: text, amount: amt, status: 'assigned', bp: r.bp, payNo: r.no, by: admin.name, at: new Date(), decidedAt: new Date() });
  await log(sid, admin, 'Recorded from the bank statement', `${r.no} ${r.bp} R${r.amt}`);
  return { payNo: r.no, items: r.items, plan: r.plan };
});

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

/* ---------------- support requests and contribution calls ---------------- */

export const adminUpdateRequest = onCall(async (req) => {
  const { sid, no, status, phoned, idNumber, note, certName, sameChecked } = req.data || {};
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
    const id = String(idNumber || '').replace(/\D/g, '');
    if (!rules.saIdOk(id)) fail('Type the 13-digit ID number from the death certificate.');
    const idHash = await codes.digestHex('SHA-256', `${sid}|${id}`);
    const dup = await db().collection(`societies/${sid}/requests`).where('idHash', '==', idHash).limit(ledger.LEDGER_MAX).get();
    const clash = dup.docs.map((d) => d.data()).find((x) => x.no !== no && x.status !== 'rejected');
    if (clash) fail(`This ID number was already used on ${clash.no} (${clash.bp}). Check before approving.`);
    const cert = String(certName || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    if (cert.length < 3) fail('Type the full names and surname exactly as on the death certificate.');
    const fits = rules.certNameFits(old.person, cert);
    if (!fits && sameChecked !== true) fail(`The name on the certificate (${cert}) does not match the list (${old.person}). Check with the member that it is the same person, then tick "Same person".`);
    Object.assign(upd, { status: 'approved', idHash, idLast4: id.slice(-4), certName: cert, nameMatched: fits, approvedBy: admin.name, approvedByEmail: admin.email, approvedAt: FieldValue.serverTimestamp() });
    callId = await nextNo(sid, 'nextCall', 'L-');
    const now = Date.now();
    await db().doc(`societies/${sid}/calls/${callId}`).set({ id: callId, open: true, person: cert, requestNo: no, amount: Number(society.levy || 0),
      bp: old.bp, member: old.member, dateOfDeath: old.dateOfDeath, openedAt: new Date(now), due: new Date(now + 48 * HOUR), openedBy: admin.name });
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
 * An admin opened a payment's proof: mark it "being checked" for 10 minutes so other admins pick a different one.
 * If another admin opened it in the last 10 minutes, say who (and keep their mark).
 */
export const adminChecking = onCall(async (req) => {
  const { sid, no } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^P-\d{4,}$/.test(String(no || ''))) fail('Unknown payment.');
  const ref = db().doc(`societies/${sid}/payments/${no}`);
  const p = (await ref.get()).data();
  if (!p || p.status !== 'to-check') return {};
  const c = p.checking, t = c ? rules.toMs(c.at) : 0;
  if (c && c.email !== admin.email && Date.now() - t < 10 * 60e3) return { by: c.by, at: new Date(t) };
  await ref.update({ checking: { by: admin.name, email: admin.email, at: new Date() } });
  return {};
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

/** A new contribution call is paid straight away for members whose credit covers it (for example after paying twice). */
async function applyCredit(sid, callId, amount, society = {}, due = null) {
  if (!(amount > 0)) return 0;
  const snap = await db().collection(`societies/${sid}/members`).where('credit', '>=', amount).limit(ledger.LEDGER_MAX).get();
  let n = 0;
  for (const d of snap.docs) {
    const bp = d.data().bp;
    const used = await withMember(sid, bp, async (m) => {
      if (m.status !== 'active' || (m.calls || {})[callId] || !(Number(m.credit || 0) >= amount)) return false;
      if (rules.feeInUse(society) && !rules.regPaid(m)) return false; // does not owe contributions until registration is paid
      if (!rules.joinedInTime(m, { due })) return false; // joined after it was due: does not owe it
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
function payOpenFromCredit(m, openCalls, society) {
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
const openCallsOldestFirst = async (sid) => (await db().collection(`societies/${sid}/calls`).where('open', '==', true).get()).docs
  .map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => rules.toMs(a.openedAt) - rules.toMs(b.openedAt));

/** Does this member owe this open contribution? The same rule as the 48-hour check and the admin counts. */
function owesOpen(m, c, society) {
  return c.open !== false && m.status === 'active' && rules.joinedInTime(m, c) && !(m.calls || {})[c.id] && !(rules.feeInUse(society) && !rules.regPaid(m));
}

/* ---------------- possible doubles: the list, "both are real", and undo ---------------- */
const pairKey = (a, b) => [a, b].sort().join('+');
const LIVE = ['confirmed', 'to-check'];
const dblRow = (x) => ({ no: x.no, amount: Number(x.amount), paidOn: x.paidOn || '', items: x.items || [], by: x.recordedByName || 'the member',
  status: x.status, at: rules.whenMs(x.receivedAt) || null, file: x.file || '' });

/**
 * Full admins: every pair of payments that may be the same money (rules.possibleDoubles: the same member and amount, within 2 days
 * or paid on the same date), worked out from all payments so older pairs show too. A pair an admin has dealt with ("both are
 * real", or one undone) is kept in doubleChecks and listed under done.
 */
export const adminDoubles = onCall(async (req) => {
  const { sid } = req.data || {};
  await asAdmin(req, sid, { full: true });
  const pays = (await db().collection(`societies/${sid}/payments`).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data()); // all of them, not the first 1000
  const checks = (await db().collection(`societies/${sid}/doubleChecks`).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  const seen = new Set(checks.map((c) => c.key));
  const byBp = {};
  for (const p of pays) (byBp[p.bp] = byBp[p.bp] || []).push(p);
  const open = [];
  for (const list of Object.values(byBp)) {
    for (const p of list) {
      if (!LIVE.includes(p.status)) continue;
      for (const q of rules.possibleDoubles(p, list)) {
        const key = pairKey(p.no, q.no);
        if (!(p.no < q.no) || !LIVE.includes(q.status) || seen.has(key)) continue;
        open.push({ key, bp: p.bp, member: p.member || q.member || '', sameFile: !!(p.fileHash && p.fileHash === q.fileHash), a: dblRow(p), b: dblRow(q) });
      }
    }
  }
  const last = (x) => Math.max(x.a.at || 0, x.b.at || 0);
  open.sort((x, y) => last(y) - last(x));
  const done = checks.sort((x, y) => rules.toMs(y.at) - rules.toMs(x.at)).slice(0, 60)
    .map((c) => ({ key: c.key, bp: c.bp, member: c.member || '', pair: c.pair || [], decision: c.decision, undone: c.undone || '', reason: c.reason || '', by: c.by || '', at: rules.toMs(c.at) || null, proof: c.proof || '' }));
  return { open, done, days: rules.DOUBLE_DAYS };
});

/** Full admins: a possible double is two real payments. The pair leaves the list, with who said so. */
export const adminDoubleKeep = onCall(async (req) => {
  const { sid, a, b, note } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (![a, b].every((x) => /^P-\d{4,6}$/.test(String(x || ''))) || a === b) fail('Choose two payments.');
  const [pa, pb] = await Promise.all([a, b].map(async (n) => (await db().doc(`societies/${sid}/payments/${n}`).get()).data()));
  if (!pa || !pb || pa.bp !== pb.bp) fail('These two payments are not for the same member.');
  const key = pairKey(a, b), why = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  await db().doc(`societies/${sid}/doubleChecks/${key}`).set({ key, pair: [a, b].sort(), bp: pa.bp, member: pa.member || '', decision: 'both-real', reason: why, by: admin.name, byEmail: admin.email, at: new Date() });
  await log(sid, admin, 'Both payments are real', `${a} and ${b} (${pa.bp} R${pa.amount})${why ? ': ' + why : ''}`);
  return { ok: true };
});

/**
 * Full admins: add (or replace) the proof on a pair already dealt with, for example the bank statement lines after the payment
 * was undone. Kept under the payments folder, so only full admins can open it. For an undone pair it is also the undone
 * payment's undo proof.
 */
export const adminDoubleProof = onCall(async (req) => {
  const { sid, key, file } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^P-\d{4,6}\+P-\d{4,6}$/.test(String(key || ''))) fail('Pair not found.');
  const cRef = db().doc(`societies/${sid}/doubleChecks/${key}`);
  const c = (await cRef.get()).data();
  if (!c) fail('Pair not found.');
  const f = takeFile(file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please use a screenshot.');
  const no = c.decision === 'undone' && c.undone ? c.undone : key.split('+')[0];
  const path = `societies/${sid}/payments/${no}/${no} ${c.decision === 'undone' ? 'undo' : 'pair'} proof-${Date.now()}${f.ext}`;
  await env.files.upload(path, f.buf, f.type);
  await cRef.update({ proof: path, proofBy: admin.name, proofAt: new Date() });
  if (c.decision === 'undone' && c.undone) await db().doc(`societies/${sid}/payments/${c.undone}`).update({ undoProof: path });
  await log(sid, admin, c.proof ? 'Replaced the proof of a double' : 'Added the proof of a double', `${key.replace('+', ' and ')} (${c.bp})`);
  return { ok: true, proof: path };
});

/**
 * Full admins: undo a confirmed payment that was the same money recorded twice. One admin is enough (the owner's choice, 3 Dec
 * 2026); the reason is required and a screenshot of the bank lines can be added. The member's credit goes down and anything that
 * money paid is owed again (rules.undoPlan); the ledger gets an entry taking the money back out (the payment's own entry stays).
 * dryRun: only says what would change, so the admin sees it before saying yes.
 */
export const adminUndoPayment = onCall(async (req) => {
  const { sid, no, reason, pair, file, dryRun } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!/^P-\d{4,6}$/.test(String(no || ''))) fail('Payment not found.');
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const pRef = db().doc(`societies/${sid}/payments/${no}`);
  const p0 = (await pRef.get()).data();
  if (!p0) fail('Payment not found.');
  const calls = (await db().collection(`societies/${sid}/calls`).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  if (dryRun) {
    const m = (await db().doc(`societies/${sid}/members/${p0.bp}`).get()).data();
    if (!m) fail('Member not found.');
    const u = rules.undoPlan(m, p0, calls, society.levy);
    if (u.error) fail(u.error);
    return { ok: true, no, bp: p0.bp, amount: Number(p0.amount), took: u.took, credit: u.credit, owes: u.unpay };
  }
  if (why.length < 3) fail('Say why, for example "same slip as P-0490".');
  const other = /^P-\d{4,6}$/.test(String(pair || '')) && pair !== no ? pair : '';
  let proof = '';
  if (file && file.data) {
    const f = takeFile(file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please use a screenshot.');
    proof = `societies/${sid}/payments/${no}/${no} undo proof${f.ext}`;
    await env.files.upload(proof, f.buf, f.type);
  }
  const lRef = ledger.ledgerRef(sid, ledger.payEntryId(no));
  const owes = await withMember(sid, p0.bp, async (m, tx) => {
    const [ps, ls] = await Promise.all([tx.get(pRef), tx.get(lRef)]);
    const p = ps.data();
    const u = rules.undoPlan(m, p, calls, society.levy);
    if (u.error) fail(p.status === 'undone' ? 'Another admin already undid this payment.' : u.error);
    const at = new Date(), amt = (id) => Number((calls.find((c) => c.id === id) || {}).amount || society.levy || 0);
    m.calls = u.calls; m.credit = u.credit;
    const notes = u.back.map((id) => ({ amount: amt(id), reason: `${id} owed again: it was paid from ${no}, now undone`, ref: no, by: admin.name, at }));
    if (u.took) notes.push({ amount: -u.took, reason: `Undone: ${no} (${why})`.slice(0, 120), ref: no, by: admin.name, at });
    m.creditLog = (m.creditLog || []).concat(notes).slice(-20);
    tx.update(pRef, { status: 'undone', undoneBy: admin.name, undoneByEmail: admin.email, undoneAt: at, undoneReason: why, undoProof: proof, undoOwes: u.unpay, ...(other ? { undonePair: other } : {}) });
    tx.create(ledger.ledgerRef(sid, ledger.undoEntryId(no)), ledger.undoEntry(p, ls.exists ? ls.data() : null, { reason: why, by: admin.name, byEmail: admin.email, at }));
    if (other) tx.set(db().doc(`societies/${sid}/doubleChecks/${pairKey(no, other)}`), { key: pairKey(no, other), pair: [no, other].sort(), bp: p.bp, member: p.member || '', decision: 'undone', undone: no, reason: why, proof, by: admin.name, byEmail: admin.email, at });
    log(sid, admin, 'Payment undone', `${no} ${p.bp} R${p.amount}: ${why}${u.unpay.length ? ' · owed again: ' + u.unpay.join(', ') : ''}`, tx);
    return u.unpay;
  });
  return { ok: true, owes };
});

/**
 * Full admins: ask to change a member's credit (money paid ahead). Nothing changes until a different full admin confirms it
 * (adminCreditDecide), as with other money. Adding credit needs the member's confirmed payment it comes from (for example
 * "paid twice"); money a member paid ahead is recorded with "Record a payment" (paid in advance), so it is checked and goes
 * into the ledger. Credit cannot be taken off to pay a contribution: credit pays open contributions by itself.
 */
export const adminAddCredit = onCall(async (req) => {
  const { sid, bp, amount, reason, ref } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const amt = Math.round(Number(amount));
  if (!(Math.abs(amt) >= 1 && Math.abs(amt) <= 1000)) fail('Type an amount from R1 to R1000.');
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (why.length < 3) fail('Say why, for example "paid twice on the bank statement".');
  const B = codes.normBp(bp);
  const m = (await db().doc(`societies/${sid}/members/${B}`).get()).data();
  if (!m) fail('Member not found.');
  const reference = String(ref || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  // Money a member paid (paid ahead, paid twice, more than recorded) is recorded as a payment with its proof, so a second
  // admin confirms it and it goes into the money ledger. Credit changes only take credit off that was added by mistake.
  if (amt > 0) fail('Money a member paid is recorded as a payment: use "Record a payment" on the member page with the proof (for example the bank statement line). A different admin confirms it, and any extra is kept as their credit. Credit changes are only for taking off credit added by mistake.');
  if (Number(m.credit || 0) + amt < 0) fail(`${B} only has R${Number(m.credit || 0)} credit, so R${-amt} cannot be taken off.`);
  const owed = (await openCallsOldestFirst(sid)).filter((c) => owesOpen(m, c, society));
  if (owed.length) fail(`Do not take credit off to pay ${owed.map((c) => c.id).join(', ')}: credit pays open contributions by itself. If ${B} has enough credit, it is paid at the next check (or tap "Check unpaid now" in Repair tools).`);
  const no = await nextNo(sid, 'nextCreditChange', 'K-');
  await db().doc(`societies/${sid}/creditChanges/${no}`).create({ no, bp: B, member: `${m.name || ''} ${m.surname || ''}`.trim(), amount: amt, reason: why, ref: reference || '',
    status: 'to-check', recordedBy: admin.name, recordedByEmail: admin.email, at: new Date() });
  await log(sid, admin, amt < 0 ? 'Asked to take credit off' : 'Asked to add credit', `${no} ${B} R${Math.abs(amt)}: ${why}${reference ? ' (' + reference + ')' : ''}, waiting for a second admin`);
  return { ok: true, no, waiting: true };
});

/** A different full admin confirms a credit change (it is then made, and added credit pays open contributions at once) or turns it down. */
export const adminCreditDecide = onCall(async (req) => {
  const { sid, no, decision, note } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!['confirmed', 'rejected'].includes(decision)) fail('Choose Confirm or Not accepted.');
  if (!/^K-\d{4,6}$/.test(String(no || ''))) fail('Unknown credit change.');
  const why = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (decision === 'rejected' && why.length < 3) fail('Say why it is not accepted.');
  const ref = db().doc(`societies/${sid}/creditChanges/${no}`);
  const first = (await ref.get()).data();
  if (!first) fail('Credit change not found.');
  const open = await openCallsOldestFirst(sid);
  const usedFor = await withMember(sid, first.bp, async (m, tx) => {
    const k = (await tx.get(ref)).data();
    if (k.status !== 'to-check') fail('Another admin already dealt with this credit change.');
    if (rules.sameAdmin(admin.email, k.recordedByEmail)) fail('You asked for this change yourself. A different admin must confirm it.');
    tx.update(ref, { status: decision, decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: new Date(), note: why });
    if (decision !== 'confirmed') { log(sid, admin, 'Did not accept a credit change', `${no} ${k.bp} R${k.amount}: ${why}`, tx); return []; }
    if (k.amount < 0 && Number(m.credit || 0) + k.amount < 0) fail(`${k.bp} only has R${Number(m.credit || 0)} credit now, so R${-k.amount} cannot be taken off.`);
    if (k.amount < 0 && open.some((c) => owesOpen(m, c, society))) fail('This member owes an open contribution: credit pays it by itself, so it cannot be taken off now.');
    m.credit = Number(m.credit || 0) + k.amount;
    m.creditLog = (m.creditLog || []).concat([{ amount: k.amount, reason: k.reason, ref: k.ref || undefined, by: `${k.recordedBy}, confirmed by ${admin.name}`, at: new Date() }]).slice(-20);
    const paid = k.amount > 0 ? payOpenFromCredit(m, open, society) : [];
    log(sid, admin, k.amount < 0 ? 'Took credit off' : 'Added credit', `${no} ${k.bp} R${Math.abs(k.amount)}: ${k.reason}${k.ref ? ' (' + k.ref + ')' : ''}, asked by ${k.recordedBy}${paid.length ? ' · used for ' + paid.join(', ') : ''}`, tx);
    return paid;
  });
  return { ok: true, usedFor };
});

/**
 * Close a contribution. Before closing, credit pays it for members who have enough (as the hold check does). Every member
 * who still owes it must then have a choice (decisions: { bp: 'keep' | 'remove' }, others: the choice for anyone not
 * listed): "keep" leaves it owing on their account (member.arrears) with their hold, until they pay it; "remove" marks the
 * member as left (rule 7.2), with the reason. A member with a payment for it still waiting for a check cannot be removed.
 */
export const adminCloseCall = onCall(async (req) => {
  const { sid, callId, decisions, others, reason } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!/^L-\d{4,6}$/.test(String(callId || ''))) fail('Contribution not found.');
  const ref = db().doc(`societies/${sid}/calls/${callId}`);
  const c = (await ref.get()).data();
  if (!c) fail('Contribution not found.');
  if (c.open === false) fail(`${callId} is already closed.`);
  const amount = Number(c.amount || society.levy || 0);
  await applyCredit(sid, callId, amount, society, c.due);
  const members = (await db().collection(`societies/${sid}/members`).where('status', '==', 'active').limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  const owing = members.filter((m) => rules.owesAtClose(m, { ...c, id: callId }, society));
  const dec = decisions && typeof decisions === 'object' ? decisions : {};
  const choice = (bp) => (['keep', 'remove'].includes(dec[bp]) ? dec[bp] : ['keep', 'remove'].includes(others) ? others : '');
  const missing = owing.filter((m) => !choice(m.bp));
  if (missing.length) fail(`Choose "keep owing" or "remove" for every member who has not paid ${callId}: ${missing.slice(0, 12).map((m) => m.bp).join(', ')}${missing.length > 12 ? ` and ${missing.length - 12} more` : ''}.`);
  const waiting = new Set((await db().collection(`societies/${sid}/payments`).where('status', '==', 'to-check').limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data())
    .filter((p) => (p.items || []).includes(callId)).map((p) => p.bp));
  const removing = owing.filter((m) => choice(m.bp) === 'remove');
  const blocked = removing.filter((m) => waiting.has(m.bp));
  if (blocked.length) fail(`${blocked.map((m) => m.bp).join(', ')} ${blocked.length === 1 ? 'has' : 'have'} a payment for ${callId} waiting for a check: confirm or reject it first, or keep ${blocked.length === 1 ? 'them' : 'them'} owing.`);
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (removing.length && why.length < 3) fail('Say why the members are removed, for example "Did not pay within 7 days (rule 7.2)".');
  const now = new Date(), duePassed = rules.toMs(c.due) && now.getTime() >= rules.toMs(c.due);
  const kept = [], removed = [];
  for (const m0 of owing) {
    const how = choice(m0.bp);
    await withMember(sid, m0.bp, async (m, tx) => {
      if (m.status !== 'active' || (m.calls || {})[callId]) return; // paid (or left) meanwhile: nothing to do
      if (how === 'remove') {
        Object.assign(m, { status: 'left', leftAt: now, leftReason: `${why} (${callId} not paid)`.slice(0, 200) });
        log(sid, admin, 'Marked as left', `${m.bp}: ${why} (${callId} not paid, at closing)`, tx);
        removed.push(m.bp);
      } else {
        m.arrears = { ...(m.arrears || {}), [callId]: { amount, person: c.person || '', openedAt: c.openedAt || null, due: c.due || null, closedAt: now } };
        if (!m.onHold && duePassed) m.onHold = { since: now, callId };
        kept.push(m.bp);
      }
    });
  }
  await ref.update({ open: false, closedAt: FieldValue.serverTimestamp(), closedBy: admin.name, keptOwing: kept, removedAtClose: removed });
  await log(sid, admin, 'Closed contribution', `${callId}${kept.length ? ` · ${kept.length} kept owing` : ''}${removed.length ? ` · ${removed.length} removed (${why})` : ''}`);
  return { ok: true, kept, removed };
});

/* ---------------- members ---------------- */

function newCode() { return String(codes.randomInt(10000)).padStart(4, '0'); }
const pepper = () => env.secret('code_pepper');

/**
 * Create a member with the next free BP number (never reusing or overwriting one). Joins the main list,
 * or the waiting list when it is full. Used by admins (with a code to send) and by the public join page.
 */
async function createMember(sid, society, { name, surname, cell }, { actor, action, withCode, extra = {} }) {
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60), s = String(surname || '').replace(/\s+/g, ' ').trim().slice(0, 40), c = codes.normCell(cell);
  if (n.length < 2 || s.length < 2) fail('Please enter the name and surname.');
  if (!c) fail('Please enter a 10-digit cellphone number.');
  const dupe = (await db().collection(`societies/${sid}/members`).where('cell', '==', c).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data())
    .find((m) => m.status !== 'left' && rules.similarName(m.surname, s));
  if (dupe) { const e = new HttpsError('already-exists', 'A member with this cellphone and surname already exists.'); e.bp = dupe.bp; throw e; }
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

export const adminAddMember = onCall(async (req) => {
  const { sid, name, surname, cell } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const m = await createMember(sid, society, { name, surname, cell }, { actor: admin, action: 'Added member', withCode: true,
    extra: { invite: { sentAt: new Date(), by: admin.name } } });
  return { bp: m.bp, status: m.status, code: m.code, invite: await inviteWithLink(sid, society, m, m.code) };
});

/**
 * Public join page: name, surname and cellphone. The new member's secret code is shown once on the screen, so they can sign in
 * at once without waiting for an admin (decided 30 Nov). Nobody checks the phone number here: cover still starts only when an admin
 * confirms the joining fee and its proof of payment. When the cellphone and surname match an existing member, no code is given
 * (that member asks for a new code as usual), so joining can never be used to take over someone's account.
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
  await limitRef.set({ at: tries.concat([now]) });
  try {
    const m = await createMember(sid, society, req.data || {}, { actor: { name: 'Member', email: '' }, action: 'Joined online', withCode: true,
      extra: { invite: { group: 'D', sentAt: new Date(), by: 'Shown on the join page' }, joinedOnline: true } });
    return { bp: m.bp, status: m.status, code: m.code, ...(m.status === 'waiting' ? { place: m.place } : {}) };
  } catch (e) {
    if (e.bp) return { bp: e.bp, already: true };
    throw e;
  }
});

function inviteLink(society, m, code, token) {
  const site = codes.memberLink(society.memberUrl, m.bp);
  const link = site && token ? `${site}&k=${token}` : '';
  const msg = `Sawubona ${String(m.name).split(' ')[0]}. Welcome to ${society.name || 'the society'}. Your BP number is ${m.bp} and your secret code is ${code}. ` +
    (link ? `The easy way: open ${link} and type the last 4 digits of your cellphone number (the link works once, for ${LINK_HOURS} hours). Or use your BP number, cellphone number and code${site ? ' at ' + site : ''}. `
      : `Use them with your cellphone number${site ? ' at ' + site : ''} to see your family, pay and ask for support. `) + 'Please keep your code private.';
  return 'https://wa.me/27' + m.cell.slice(1) + '?text=' + encodeURIComponent(msg);
}
/** The WhatsApp invite for a member: the code, plus a one-time sign-in link. */
async function inviteWithLink(sid, society, m, code) {
  const token = society.memberUrl ? await createLoginLink(sid, m.bp) : '';
  return inviteLink(society, m, code, token);
}

export const adminMember = onCall(async (req) => {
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
    await db().doc(`societies/${sid}/private/codes/members/${B}`).set({ hash: await codes.hashCode(await pepper(), sid, B, code), setAt: new Date() });
    await db().doc(`societies/${sid}/private/limits/members/${B}`).set({ fails: [] });
    await db().doc(`societies/${sid}/members/${B}`).set({ cv: (Number(m.cv) || 0) + 1 }, { merge: true }); // phones that stayed signed in with the old code are signed out
    await log(sid, admin, 'Gave a new secret code', B);
    await db().doc(`societies/${sid}/codeRequests/${B}`).set({ status: 'done', doneBy: admin.name, doneAt: new Date() }, { merge: true }).catch(() => {});
    return { code, invite: await inviteWithLink(sid, society, m, code) };
  }
  if (op === 'link') {
    // A one-time sign-in link on WhatsApp. The secret code stays the same.
    const m = (await db().doc(`societies/${sid}/members/${B}`).get()).data();
    if (!m || m.status === 'left') fail('Member not found.');
    const site = codes.memberLink(society.memberUrl, B);
    if (!site) fail('The member site address is not set up yet.');
    const token = await createLoginLink(sid, B);
    await log(sid, admin, 'Sent a sign-in link', B);
    const msg = `Sawubona ${String(m.name).split(' ')[0]}. Here is your sign-in link for ${society.name || 'our group'}: ${site}&k=${token} ` +
      `Open it and type the last 4 digits of your cellphone number. It works once, for ${LINK_HOURS} hours. Please do not share it.`;
    return { wa: 'https://wa.me/27' + String(m.cell).slice(1) + '?text=' + encodeURIComponent(msg) };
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
      if (society.rulesVersion) m.rules = { version: society.rulesVersion, ...rec };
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

/** Short-lived link to open an uploaded document. Payment slips: full admins only. */
export const adminFileLink = onCall(async (req) => {
  const { sid, path } = req.data || {};
  const p = String(path || '');
  if (!p.startsWith(`societies/${sid}/`) || p.includes('..')) fail('File not found.');
  const isPay = p.startsWith(`societies/${sid}/payments/`);
  const { admin } = await asAdmin(req, sid, { full: isPay });
  const url = await env.files.signedUrl(p, 600);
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
  const b = db().batch();
  let n = 0;
  for (const doc of snap.docs) {
    const m = doc.data(), f = m.regFee || {};
    if (f.status === 'paid' || !f.due) continue;
    b.update(doc.ref, { regFee: { ...f, due: new Date(rules.toMs(f.due) + d * 864e5) } });
    n++;
  }
  if (n) await b.commit();
  await roster.rebuild(sid);
  await log(sid, admin, 'Extended the registration deadline', `${d} days for ${n} members who have not paid`);
  return { ok: true, n, days: d };
});

/* ---------------- scheduled: 48-hour rule ---------------- */

/** Every 30 minutes: members who have not paid an open contribution after 48 hours go on hold. */
async function applyHolds(sid, now = Date.now()) {
  const calls = await openCallsOldestFirst(sid);
  if (!calls.length) return 0;
  // Members whose credit (money paid ahead) covers an open contribution are paid from it first, oldest contribution
  // first, so nobody with enough credit is put on hold (for example credit an admin added after the call opened).
  const soc = (await db().doc(`societies/${sid}`).get()).data() || {};
  for (const c of calls) await applyCredit(sid, c.id, Number(c.amount || soc.levy || 0), soc, c.due);
  const [mSnap, sSnap] = await Promise.all([db().collection(`societies/${sid}/members`).where('status', '==', 'active').limit(ledger.LEDGER_MAX).get(), db().doc(`societies/${sid}`).get()]);
  const members = mSnap.docs.map((d) => d.data());
  const due = rules.holdsDue(members.filter((m) => !m.onHold), calls, now, sSnap.data() || {});
  // A hold for a contribution that was due before the member joined is lifted: they do not owe it (decided 2 Dec).
  const byId = Object.fromEntries(calls.map((c) => [c.id, c]));
  for (const m0 of members.filter((m) => m.onHold && byId[m.onHold.callId] && !rules.joinedInTime(m, byId[m.onHold.callId]))) {
    await withMember(sid, m0.bp, async (m, tx) => {
      if (!m.onHold || !byId[m.onHold.callId] || rules.joinedInTime(m, byId[m.onHold.callId])) return;
      log(sid, { name: 'System', email: '' }, 'Support hold lifted', `${m.bp}: joined after ${m.onHold.callId} was due, so does not owe it`, tx);
      delete m.onHold;
    });
  }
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
/**
 * The 48-hour rule is checked before admin and member screens load (at most every 30 minutes per
 * society), so nobody ever sees an out-of-date hold, without a separate timer job.
 */
export async function maybeApplyHolds(sid, now = Date.now()) {
  const ref = db().doc(`societies/${sid}/private/holdcheck`);
  const last = (await ref.get()).data();
  if (last && last.at && now - rules.toMs(last.at) < 30 * 60e3) return 0;
  await ref.set({ at: new Date(now) });
  return applyHolds(sid, now);
}
export const adminRunHoldCheck = onCall(async (req) => {
  const { sid } = req.data || {};
  await asAdmin(req, sid, { full: true });
  return { onHold: await applyHolds(sid) };
});


export { asAdmin, log, withMember, nextNo, newCode, pepper, inviteLink, inviteWithLink };

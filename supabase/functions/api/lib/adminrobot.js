// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Robot suggestions (2.8.0). The owner asks Claude (the robot, robot.js) to "read today's slips" from a computer
// (tools/money/robot.mjs queue / suggest / note). There is no AI service inside the app: the robot session itself looks at each
// picture and sends back what it read.
//   adminRobotQueue        what still needs reading: proofs of payments waiting for a check, death certificates of open support
//                          requests, and open pairs on the Doubles page, with 10-minute links to the files. 2.39.0: slips an admin
//                          asked for with "Robot, read this" (payments.robotAsk, adminhistory.js) come first, marked asked
//   adminRobotSuggest      what it read from one proof or certificate, kept as robotRead on that record
//   adminRobotDoubleNote   its note on one pair of possible doubles, kept as robotNote on doubleChecks/<pair>
//   adminRobotSuggestUndo  (2.22.0) a CONFIRMED payment that is a copy of another confirmed payment (the same bank line recorded
//                          twice), kept as robotUndo on the copy. Two full admins undo it (To do > Payments recorded
//                          twice, admindoubles.js adminUndoRobotCopies; 2.89.0) or one dismisses it; the robot never undoes anything.
// Suggestions only. Nothing here changes an amount, the items, a hold or anything an admin typed, and a note never decides a
// pair (only a decision takes a pair off the Doubles page or frees a payment: admindoubles.js, confirmgate.js). The admin who
// checks sees the suggestion next to the record and decides as always. Full admins may call these too.
// The name check (2.17.0): a death certificate whose names do not match the family list puts that request on a name hold
// (rules.robotNameCheck). It stays pending and can never be approved as it is; only two full admins can turn it into a rejection,
// and an admin who finds it was misread clears it (adminNameHold, admincalls.js). The robot never rejects or approves anything.
import * as codes from './codes.js';
import * as rules from './rules.js';
import { onCall, fail, db, env } from './core.js';
import * as ledger from './ledger.js';
import { asAdmin, log } from './adminauth.js';
import { idKey } from './adminmembers.js';
import { openDoubles, pairRef, keptPair } from './admindoubles.js';
import { cleanSuggest, cleanConfidence, cleanNotes, cleanNote, pairOf, refFacts, cleanUndo, copyBlock } from './robotread.js';
import { payerNote } from './adminpayers.js';
import { robotQueueOrder, afterRead } from './payhistory.js';
import { notSeenInBank } from './nightcheck.js';
import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")

/** At most this many of each kind in one queue (the robot asks again when it has done them). */
export const QUEUE_MAX = 40;
/** How long the links to the files work (seconds). */
const LINK_SECONDS = 600;
/** Support requests the robot may read: still open (not approved, paid or rejected). */
const OPEN_REQUEST = ['pending', 'disputed'];
/** Bank confirmation letters the robot may read (2.20.0): on a request not yet paid or rejected. */
const LETTER_REQUEST = ['pending', 'approved', 'disputed'];

const iso = (v) => { const t = rules.toMs(v); return t ? new Date(t).toISOString() : ''; };
const ext = (path) => (String(path).match(/\.[a-z0-9]{2,5}$/i) || [''])[0].toLowerCase();
/** A short-lived link to a stored file, or '' when it cannot be made (the file is gone): the robot then skips it. */
async function link(path) {
  if (!path) return '';
  try { return await env.files.signedUrl(path, LINK_SECONDS); } catch { return ''; }
}
/**
 * 2.66.0: the app's copy of this payment's slip was deleted (4 months after it was settled; the copy is in the owner's Google Drive,
 * slipstore.js). Claude cannot open Drive: the side has no picture and says why, and Claude goes on with the other facts.
 */
const inDrive = (p) => !p.file && !!(p.archived && p.archived.deletedAt);
/** What the phone's "Read the proof" found, without the payer's words (only the BP numbers in the reference). */
// 2.75.0: also whether the phone read a cash deposit slip, and its time (never the depositor's name).
const phoneRead = (r) => (r ? { amounts: r.amounts || [], dates: r.dates || [], times: r.times || [], ref: refFacts(r.ref), ...(r.kind ? { kind: r.kind } : {}), ...(r.time ? { time: r.time } : {}) } : null);

/**
 * Full admins and the robot: what still needs reading, oldest first, up to QUEUE_MAX of each.
 * payments: waiting for a check (held ones too), with a proof file and no robotRead. requests: open, with a certificate file and
 * no robotRead (a certificate an admin replaced, 2.17.2, has none again, so the new file is read). pairs: open on the Doubles
 * page with no robotNote, with the facts to judge them and never a name, cellphone or ID number (BP numbers only). File links
 * work for 10 minutes. Opening the queue is logged once.
 */
export const adminRobotQueue = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  const col = (c) => db().collection(`societies/${sid}/${c}`);
  const [waiting, live] = await Promise.all([
    col('payments').where('status', '==', 'to-check').limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
    col('requests').where('status', 'in', LETTER_REQUEST).limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
  ]);
  const reqs = live.filter((r) => OPEN_REQUEST.includes(r.status));
  const byAge = (x, y) => (rules.toMs(x.receivedAt) || 0) - (rules.toMs(y.receivedAt) || 0);

  // 2.39.0: the slips an admin asked for with "Robot, read this" (robotAsk) come first, oldest ask first, then the oldest payment.
  const payTodo = robotQueueOrder(waiting.filter((p) => p.file && !p.robotRead));
  const payments = await Promise.all(payTodo.slice(0, QUEUE_MAX).map(async (p) => ({
    no: p.no, bp: p.bp, amount: Number(p.amount), paidOn: p.paidOn || '', receivedAt: iso(p.receivedAt), items: p.items || [], method: p.method || '',
    held: !!p.held, ...(p.robotAsk ? { asked: { by: p.robotAsk.by || '', at: iso(p.robotAsk.at) } } : {}),
    proofRead: phoneRead(p.proofRead), proofs: [{ url: await link(p.file), ext: ext(p.file) }],
  })));

  const reqTodo = reqs.filter((r) => r.file && !r.robotRead).sort(byAge);
  // Only what reading the certificate needs: the number, the date of death on the report (to compare) and the picture.
  const requests = await Promise.all(reqTodo.slice(0, QUEUE_MAX).map(async (r) => ({
    no: r.no, dateOfDeath: r.dateOfDeath || '', receivedAt: iso(r.receivedAt), certificate: { url: await link(r.file), ext: ext(r.file) },
  })));

  // 2.20.0: the families' bank confirmation letters not read yet (nor typed by an admin): only the number and the file.
  const letterTodo = live.filter((r) => r.bankLetter && r.bankLetter.file && !r.bankLetter.robotRead && !r.bankLetter.facts).sort(byAge);
  const letters = await Promise.all(letterTodo.slice(0, QUEUE_MAX).map(async (r) => ({ no: r.no, letter: { url: await link(r.bankLetter.file), ext: ext(r.bankLetter.file) } })));

  const { open } = await openDoubles(sid);
  const pairTodo = open.filter((x) => !x.robotNote);
  const lines = {};
  if (pairTodo.length) {
    for (const d of await ledger.readAll(col('statementLines'), 'key', 'statement lines')) {
      const l = d.data();
      for (const n of l.payNos || []) (lines[n] = lines[n] || []).push({ key: d.id, date: l.d || '', amount: Number(l.amount || 0), bps: refFacts(l.desc).bps, robot: !!l.robot });
    }
  }
  // 2.68.0: the whole payment, for the pairs sent only (openDoubles reads a few fields of every payment).
  const sideNos = [...new Set(pairTodo.slice(0, QUEUE_MAX).flatMap((x) => [x.a.no, x.b.no]))];
  const byNo = Object.fromEntries((sideNos.length ? await db().getAll(...sideNos.map((n) => col('payments').doc(n))) : [])
    .filter((s) => s.exists).map((s) => [s.data().no, s.data()]));
  const side = async (no) => {
    const p = byNo[no] || {};
    const rr = p.robotRead;
    return {
      no, bp: p.bp || '', amount: Number(p.amount), paidOn: p.paidOn || '', receivedAt: iso(p.receivedAt), status: p.status || '', items: p.items || [],
      method: p.method || '', from: p.recordedBy ? (p.source === 'statement' ? 'bank statement' : 'admin') : 'member',
      bankRef: p.bankRef ? refFacts(p.bankRef) : null, seenOnStatement: p.seenOnStatement ? { from: p.seenOnStatement.from || '', to: p.seenOnStatement.to || '' } : null,
      statementLines: lines[no] || [], proofRead: phoneRead(p.proofRead),
      robotRead: rr ? { amount: rr.amount ?? null, date: rr.date || '', reference: refFacts(rr.reference), confidence: rr.confidence || '' } : null,
      proof: p.file ? { url: await link(p.file), ext: ext(p.file) } : null, ...(inDrive(p) ? { slipInDrive: true } : {}),
    };
  };
  const pairs = await Promise.all(pairTodo.slice(0, QUEUE_MAX).map(async (x) => ({
    pair: x.key, kinds: x.kinds || [], stops: x.stops || [], needsBankLine: !!x.line, sameFile: !!x.sameFile, a: await side(x.a.no), b: await side(x.b.no),
  })));

  const asked = payments.filter((p) => p.asked).length;
  await log(sid, admin, 'Robot queue', `${payments.length} proofs${asked ? ` (${asked} asked for by an admin)` : ''}, ${requests.length} certificates, ${letters.length} bank letters, ${pairs.length} pairs to look at (links to the files)`);
  return {
    payments, requests, letters, pairs,
    more: { payments: Math.max(0, payTodo.length - QUEUE_MAX), requests: Math.max(0, reqTodo.length - QUEUE_MAX), letters: Math.max(0, letterTodo.length - QUEUE_MAX), pairs: Math.max(0, pairTodo.length - QUEUE_MAX) },
    linkMinutes: LINK_SECONDS / 60,
  };
});

/**
 * 2.40.0: the confirmed payments on the nightly "Confirmed payments seen in the bank" list right now (nightcheck.js notSeenInBank,
 * the same rule), as a Set of payment numbers, with the records it was worked out from. Reads every row it needs or fails.
 */
export async function bankListNow(sid, now = Date.now()) {
  const S = `societies/${sid}`;
  const all = (c, key) => ledger.allData(db().collection(`${S}/${c}`), key, c);
  const [payments, deposits, statementLines, statements] = await Promise.all([all('payments', 'no'), all('deposits', 'id'), all('statementLines', 'key'),
    db().doc(`${S}/stats/statements`).get().then((d) => (d.data() || {}).list || [])]);
  const r = notSeenInBank({ payments, deposits, statementLines, statements }, now);
  return { list: r.payments, nos: new Set(r.payments.map((p) => p.no)) };
}

/**
 * Full admins and the robot (2.40.0, the owner's addition of 20 December 2026): the slips of the confirmed payments on the nightly
 * "Confirmed payments seen in the bank" list (bankListNow), so Claude can tie their bank lines itself. Only those payments: no other
 * confirmed payment's file is served, and there is no general file access for the robot (adminFileLink stays out of ROBOT_ACTIONS).
 * Each: { no, bp, amount, paidOn, receivedAt, method, items, proofRead, robotRead (amount, date, the BP numbers in the reference,
 * confidence: never the payer's words), proofs: [{ url, ext }] } (a 10-minute link; none when the payment has no slip), the
 * unread ones first. Up to QUEUE_MAX; more says how many are left. Read only: it changes nothing. Opening it is logged once.
 */
export const adminRobotBankQueue = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  const { list } = await bankListNow(sid);
  const todo = [...list].sort((a, b) => (!!a.robotRead - !!b.robotRead) || (a.no < b.no ? -1 : 1));
  const payments = await Promise.all(todo.slice(0, QUEUE_MAX).map(async (p) => {
    const rr = p.robotRead;
    return { no: p.no, bp: p.bp, amount: Number(p.amount), paidOn: p.paidOn || '', receivedAt: iso(p.receivedAt), method: p.method || '', items: p.items || [],
      proofRead: phoneRead(p.proofRead), robotRead: rr ? { amount: rr.amount ?? null, date: rr.date || '', reference: refFacts(rr.reference), confidence: rr.confidence || '' } : null,
      proofs: p.file ? [{ url: await link(p.file), ext: ext(p.file) }] : [], ...(inDrive(p) ? { slipInDrive: true } : {}) };
  }));
  await log(sid, admin, 'Robot bank queue', `${payments.length} confirmed payments not seen in the bank (links to their slips)${todo.length > QUEUE_MAX ? `, ${todo.length - QUEUE_MAX} more` : ''}`);
  return { payments, more: Math.max(0, todo.length - QUEUE_MAX), linkMinutes: LINK_SECONDS / 60 };
});

/**
 * Full admins and the robot: what was read from a proof of payment (kind 'payment', P-number) or a death certificate (kind
 * 'request', C-number), kept as robotRead on that record. Only for a payment waiting for a check or an open request, with its
 * file. The fields are checked and only the allowed ones kept (robotread.js); the record's own fields never change.
 * 2.40.0: also a CONFIRMED payment while it is on the nightly "Confirmed payments seen in the bank" list (bankListNow): then only
 * robotRead is saved (no ask cleared, no payer check, nothing else on the payment changes).
 * A full ID number is never kept (the app never keeps one): only its last 4 digits and the same hash the approve form keeps on
 * a request (2.29.0: idPep, with a server secret; admincalls.js), so the page can say whether the request's ID is the one the robot
 * read (an ID the admin types is compared by its last 4 digits). For a
 * main member who has an ID on file, it is also compared with that (the peppered hash, adminmembers.idKey): idOnMember.
 */
export const adminRobotSuggest = onCall(async (req) => {
  const { sid, kind, no, fields, confidence, notes } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  if (kind === 'bankletter') return letterSuggest(sid, admin, { no, fields, confidence, notes });
  const isPay = kind === 'payment';
  if (!(isPay ? /^P-\d{4,6}$/ : /^C-\d{4,6}$/).test(String(no || ''))) fail(isPay ? 'Payment not found.' : kind === 'request' ? 'Request not found.' : 'Say what was read: a payment or a request.');
  const clean = cleanSuggest(kind, fields);
  const robotRead = { ...clean.fields, confidence: cleanConfidence(confidence), notes: cleanNotes(notes), at: new Date(), robot: admin.robot === true, by: admin.name };
  const ref = db().doc(`societies/${sid}/${isPay ? 'payments' : 'requests'}/${no}`);
  if (clean.id) {
    robotRead.idLast4 = clean.id.slice(-4);
    // 2.29.0: kept only as a hash with a server secret (idPep, as on the request and a member's own ID), never the easy older hash.
    robotRead.idPep = await idKey(clean.id);
    const r = (await ref.get()).data();
    if (r && r.personId === 'main') {
      const m = (await db().doc(`societies/${sid}/members/${r.bp}`).get()).data();
      // Not when the next of kin took over since: the ID number on the member is theirs, not the late member's (kin.js).
      if (m && m.idHash && !(m.pastMain || []).some((p) => p.mainRequestNo === no)) robotRead.idOnMember = m.idHash === robotRead.idPep ? 'same' : 'different';
    }
  }
  // 2.40.0: a confirmed payment's slip is read only while the payment is on the bank list (worked out before the save).
  const p0 = isPay ? (await ref.get()).data() : null;
  const onBankList = !!p0 && p0.status === 'confirmed' && (await bankListNow(sid)).nos.has(no);
  const { again, check, banked } = await db().runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    if (!d) fail(isPay ? 'Payment not found.' : 'Request not found.');
    if (isPay && d.status === 'confirmed') {
      if (!onBankList) fail(`${no} is confirmed and not on the "Confirmed payments seen in the bank" list: Claude reads a confirmed payment's slip only while it is on that list.`);
      if (!d.file) fail(inDrive(d) ? `${no}: the slip is in Google Drive only (the app's copy was deleted 4 months after the payment was settled). There is nothing to read here.` : `${no} has no proof file to read.`);
      tx.update(ref, { robotRead }); // only the read: the status, amount, items, holds, credit and any ask stay as they are
      return { again: !!d.robotRead, check: null, banked: true };
    }
    if (isPay && d.status !== 'to-check') fail(`${no} is no longer waiting for a check.`);
    if (!isPay && !OPEN_REQUEST.includes(d.status)) fail(`${no} is no longer open.`);
    if (!d.file) fail(`${no} has no ${isPay ? 'proof' : 'certificate'} file to read.`);
    // A certificate: the name check (2.17.0) on what was read, kept for the admins; names that do not match put the request on a
    // name hold (it stays pending and can never be approved as it is) with a "Phone the family" item in To do.
    const check = isPay ? null : rules.robotNameCheck(d, robotRead);
    // 2.39.0: a read of a slip an admin asked for clears the ask (it is kept on the read as asked { by, at }).
    tx.update(ref, { ...(isPay ? afterRead(d, robotRead) : { robotRead }), ...(check ? { nameCheck: { ...check.nameCheck, at: new Date() } } : {}),
      ...(check && check.hold ? { nameHold: check.hold, phoneOpen: true, phoneFamily: { kind: 'hold', at: new Date() } } : {}) });
    if (check && check.hold) log(sid, { name: rules.NAME_CHECK_BY, email: '' }, 'Support request on a name hold', `${no} ${d.bp}: ${check.hold.why}`, tx);
    return { again: !!d.robotRead, check, banked: false };
  });
  const what = [...Object.keys(clean.fields), ...(clean.id ? [`ID ending ${robotRead.idLast4}`] : [])].join(', ');
  await log(sid, admin, isPay ? 'Robot read a proof' : 'Robot read a death certificate', `${no}: ${what} (${robotRead.confidence})${again ? ', read again' : ''}${banked ? ' (confirmed, not seen in the bank: the read only)' : ''}`);
  // 2.26.0: the payer register. A payer it knows: the BP numbers it pays for; a reference that names another member: a warning
  // ("Reference says BP-0907 but this account pays for BP-0939"), never a choice. A payer it does not know is suggested for the
  // register only once an admin confirms the payment (2.27.2, adminpayers.payerLearn), never from a slip still waiting for a check.
  // Kept as payerCheck on the payment (admins only), for the admin who checks it.
  const payer = isPay && (clean.fields.payer || clean.fields.reference) ? await payerSlip(sid, admin, no, robotRead) : null;
  const { idPep, ...shown } = robotRead;
  return { ok: true, no, kind, robotRead: shown, ...(payer ? { payerCheck: payer } : {}), ...(check ? { nameCheck: check.nameCheck.result, held: !!check.hold } : {}), ...(clean.dropped.length ? { dropped: clean.dropped } : {}) };
});

/** The register's word on a slip the robot read (2.26.0), saved as payerCheck on the payment while it waits for a check. */
async function payerSlip(sid, admin, no, read) {
  const ref = db().doc(`societies/${sid}/payments/${no}`);
  const p = (await ref.get()).data();
  if (!p || p.status !== 'to-check') return null;
  const check = await payerNote(sid, admin, { kind: 'slip', read, bp: p.bp });
  if (!check) return null;
  const keep = { known: !!check.known, suggest: check.suggest || [], ...(check.payers ? { payers: check.payers } : {}), warn: check.warn || '', from: 'slip', at: new Date() };
  if (!keep.known && !keep.warn) return keep; // an unknown payer: nothing to say on the payment (suggested once it is confirmed)
  await ref.update({ payerCheck: keep });
  if (keep.warn) await log(sid, admin, 'Payer warning', `${no} ${p.bp}: ${keep.warn}. No automatic choice: the admin who checks decides`);
  return keep;
}

/**
 * What was read from a family's bank confirmation letter (2.20.0): the account holder, the bank and the last 4 digits, kept as
 * bankLetter.robotRead. A help for the admin who fills in the payment (they still open the letter): its account becomes the account
 * on file, and a holder who is not the claimant or the member is a red flag on the payment. What an admin typed is never replaced.
 */
async function letterSuggest(sid, admin, { no, fields, confidence, notes }) {
  if (!/^C-\d{4,6}$/.test(String(no || ''))) fail('Request not found.');
  const clean = cleanSuggest('bankletter', fields);
  const robotRead = { ...clean.fields, confidence: cleanConfidence(confidence), notes: cleanNotes(notes), at: new Date(), robot: admin.robot === true, by: admin.name };
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  const again = await db().runTransaction(async (tx) => {
    const r = (await tx.get(ref)).data();
    if (!r) fail('Request not found.');
    if (!LETTER_REQUEST.includes(r.status)) fail(`${no} is ${r.status}: its bank letter is no longer read.`);
    if (!r.bankLetter || !r.bankLetter.file) fail(`${no} has no bank letter to read.`);
    if (r.bankLetter.facts) fail(`An admin already typed what ${no}'s bank letter says.`);
    tx.update(ref, { bankLetter: { ...r.bankLetter, robotRead, changedAt: new Date() } });
    return !!r.bankLetter.robotRead;
  });
  await log(sid, admin, 'Robot read a bank letter', `${no}: ${Object.keys(clean.fields).join(', ')} (${robotRead.confidence})${again ? ', read again' : ''}`);
  return { ok: true, no, kind: 'bankletter', robotRead, ...(clean.dropped.length ? { dropped: clean.dropped } : {}) };
}

/**
 * Full admins and the robot: a note on a pair of possible doubles that is open on the Doubles page ({ pair, text, verdict }),
 * kept as robotNote on doubleChecks/<pair>. Advice only: the pair stays open and every payment it holds stays held until an
 * admin decides it. A pair already decided is refused.
 */
export const adminRobotDoubleNote = onCall(async (req) => {
  const { sid, pair, text, verdict } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  const two = pairOf(pair);
  if (!two) fail('Pair not found. Give the two payment numbers, for example P-0101+P-0102.');
  const note = cleanNote({ text, verdict });
  const key = rules.pairKey(two[0], two[1]);
  const x = (await openDoubles(sid)).open.find((o) => o.key === key);
  if (!x) fail(`${two.join(' and ')} is not an open pair on the Doubles page (already decided, or not a possible double).`);
  const ref = db().doc(`societies/${sid}/doubleChecks/${key}`);
  const robotNote = { ...note, at: new Date(), robot: admin.robot === true, by: admin.name };
  await db().runTransaction(async (tx) => {
    const c = (await tx.get(ref)).data();
    if (c && c.decision) fail(`${two.join(' and ')} was already decided by ${c.by || 'an admin'}.`);
    // No decision field: the pair stays open (admindoubles.openDoubles) and confirmgate.decided never counts it.
    tx.set(ref, { key, pair: two, bp: x.bp || '', robotNote }, { merge: true });
  });
  await log(sid, admin, 'Robot note on a possible double', `${two.join(' and ')}: ${note.verdict} (advice only)`);
  return { ok: true, pair: key, robotNote };
});

/**
 * Full admins and the robot (2.22.0): "P-0102 is a copy of P-0101" for a payment that is already CONFIRMED (a waiting one is rejected
 * in Payments by an admin, as always). { no, copyOf, line: { date, amount, bal }, reason }: the copy, the confirmed payment of the
 * same member it copies, the bank line both were recorded from, and why. Kept as robotUndo on the copy, with who and when. A
 * suggestion only: the status, the money, the ledger and the member do not change. A full admin sees it under To do > Undo the
 * robot's copies and undoes it with the normal undo, as themselves, or dismisses it; since 2.22.1 that may be the admin Claude
 * acts for (the owner), as for Undo on one payment. Refused: a payment that is not confirmed or
 * is already undone, a copy of a payment that is not confirmed or is another member's, a bank line that is not the copy's
 * money, a suggestion an admin already dismissed, and a copy of a payment that is itself suggested as a copy (so the two are
 * never both undone). Sending it again while it is open replaces it (the robot corrects itself).
 */
export const adminRobotSuggestUndo = onCall(async (req) => {
  const { sid, no, copyOf, line, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  const s = cleanUndo({ no, copyOf, line, reason });
  const ref = db().doc(`societies/${sid}/payments/${s.no}`), oRef = db().doc(`societies/${sid}/payments/${s.copyOf}`);
  // byEmail: the admin Claude acts for (asRobot), or the full admin who sent it. Kept for the record only (since 2.22.1 it does not
  // stop that admin approving the undo).
  const robotUndo = { copyOf: s.copyOf, line: s.line, reason: s.reason, at: new Date(), robot: admin.robot === true, by: admin.name, byEmail: admin.email };
  const { p, again } = await db().runTransaction(async (tx) => {
    const [p, o] = (await Promise.all([tx.get(ref), tx.get(oRef)])).map((x) => x.data());
    if (p && p.robotUndo && p.robotUndo.dismissed) fail(`${p.robotUndo.dismissed.by || 'An admin'} already said ${s.no} is not to be undone. Leave it; tell the owner if you are sure.`);
    const b = copyBlock(p, o, s, keptPair(await tx.get(pairRef(sid, s.no, s.copyOf))));
    if (b) fail(b);
    if (o.robotUndo && !o.robotUndo.dismissed) fail(`${s.copyOf} is itself suggested as a copy of ${o.robotUndo.copyOf}. Only one of two payments can be the copy: an admin decides that one first.`);
    // Only robotUndo is written: the status, amount, items and everything an admin typed stay as they are.
    tx.update(ref, { robotUndo });
    return { p, again: !!p.robotUndo };
  });
  await log(sid, admin, 'Robot suggested undoing a copy', `${s.no} ${p.bp} ${rand(p.amount)}: copy of ${s.copyOf} (bank line ${s.line.date} ${rand(s.line.amount)}, balance after ${rand(s.line.bal)})${again ? ', suggested again' : ''}. Advice only: a full admin decides`);
  return { ok: true, no: s.no, copyOf: s.copyOf, again };
});

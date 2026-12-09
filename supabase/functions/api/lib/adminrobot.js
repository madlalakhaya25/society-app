// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Robot suggestions (2.8.0). The owner asks Claude (the robot, robot.js) to "read today's slips" from a computer
// (tools/money/robot.mjs queue / suggest / note). There is no AI service inside the app: the robot session itself looks at each
// picture and sends back what it read.
//   adminRobotQueue        what still needs reading: proofs of payments waiting for a check, death certificates of open support
//                          requests, and open pairs on the Doubles page, with 10-minute links to the files
//   adminRobotSuggest      what it read from one proof or certificate, kept as robotRead on that record
//   adminRobotDoubleNote   its note on one pair of possible doubles, kept as robotNote on doubleChecks/<pair>
// Suggestions only. Nothing here changes an amount, the items, a hold or anything an admin typed, and a note never decides a
// pair (only a decision takes a pair off the Doubles page or frees a payment: admindoubles.js, confirmgate.js). The admin who
// checks sees the suggestion next to the record and decides as always. Full admins may call these too.
// One exception (2.17.0, the owner's decision): a death certificate whose names clearly do not match the family list, read with
// high confidence, makes the system reject that request while it still waits for its first check (rules.robotNameCheck,
// rejectForName). The robot never approves anything, and a full admin can re-open such a request (adminNameRejection).
import * as codes from './codes.js';
import * as rules from './rules.js';
import { onCall, fail, db, env } from './core.js';
import * as ledger from './ledger.js';
import { asAdmin, log, withMember } from './adminauth.js';
import { idKey } from './adminmembers.js';
import { openDoubles } from './admindoubles.js';
import { freeRequestNo } from './admincalls.js';
import { cleanSuggest, cleanConfidence, cleanNotes, cleanNote, pairOf, refFacts } from './robotread.js';

/** At most this many of each kind in one queue (the robot asks again when it has done them). */
export const QUEUE_MAX = 40;
/** How long the links to the files work (seconds). */
const LINK_SECONDS = 600;
/** Support requests the robot may read: still open (not approved, paid or rejected). */
const OPEN_REQUEST = ['pending', 'disputed'];

const iso = (v) => { const t = rules.toMs(v); return t ? new Date(t).toISOString() : ''; };
const ext = (path) => (String(path).match(/\.[a-z0-9]{2,5}$/i) || [''])[0].toLowerCase();
/** A short-lived link to a stored file, or '' when it cannot be made (the file is gone): the robot then skips it. */
async function link(path) {
  if (!path) return '';
  try { return await env.files.signedUrl(path, LINK_SECONDS); } catch { return ''; }
}
/** What the phone's "Read the proof" found, without the payer's words (only the BP numbers in the reference). */
const phoneRead = (r) => (r ? { amounts: r.amounts || [], dates: r.dates || [], times: r.times || [], ref: refFacts(r.ref) } : null);

/**
 * Full admins and the robot: what still needs reading, oldest first, up to QUEUE_MAX of each.
 * payments: waiting for a check (held ones too), with a proof file and no robotRead. requests: open, with a certificate file and
 * no robotRead. pairs: open on the Doubles page with no robotNote, with the facts to judge them and never a name, cellphone or ID
 * number (BP numbers only). File links work for 10 minutes. Opening the queue is logged once.
 */
export const adminRobotQueue = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  const col = (c) => db().collection(`societies/${sid}/${c}`);
  const [waiting, reqs] = await Promise.all([
    col('payments').where('status', '==', 'to-check').limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
    col('requests').where('status', 'in', OPEN_REQUEST).limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
  ]);
  const byAge = (x, y) => (rules.toMs(x.receivedAt) || 0) - (rules.toMs(y.receivedAt) || 0);

  const payTodo = waiting.filter((p) => p.file && !p.robotRead).sort(byAge);
  const payments = await Promise.all(payTodo.slice(0, QUEUE_MAX).map(async (p) => ({
    no: p.no, bp: p.bp, amount: Number(p.amount), paidOn: p.paidOn || '', receivedAt: iso(p.receivedAt), items: p.items || [], method: p.method || '',
    held: !!p.held, proofRead: phoneRead(p.proofRead), proofs: [{ url: await link(p.file), ext: ext(p.file) }],
  })));

  const reqTodo = reqs.filter((r) => r.file && !r.robotRead).sort(byAge);
  // Only what reading the certificate needs: the number, the date of death on the report (to compare) and the picture.
  const requests = await Promise.all(reqTodo.slice(0, QUEUE_MAX).map(async (r) => ({
    no: r.no, dateOfDeath: r.dateOfDeath || '', receivedAt: iso(r.receivedAt), certificate: { url: await link(r.file), ext: ext(r.file) },
  })));

  const { open, pays } = await openDoubles(sid);
  const pairTodo = open.filter((x) => !x.robotNote);
  const lines = {};
  if (pairTodo.length) {
    for (const d of (await col('statementLines').limit(ledger.LEDGER_MAX).get()).docs) {
      const l = d.data();
      for (const n of l.payNos || []) (lines[n] = lines[n] || []).push({ key: d.id, date: l.d || '', amount: Number(l.amount || 0), bps: refFacts(l.desc).bps, robot: !!l.robot });
    }
  }
  const byNo = Object.fromEntries(pays.map((p) => [p.no, p]));
  const side = async (no) => {
    const p = byNo[no] || {};
    const rr = p.robotRead;
    return {
      no, bp: p.bp || '', amount: Number(p.amount), paidOn: p.paidOn || '', receivedAt: iso(p.receivedAt), status: p.status || '', items: p.items || [],
      method: p.method || '', from: p.recordedBy ? (p.source === 'statement' ? 'bank statement' : 'admin') : 'member',
      bankRef: p.bankRef ? refFacts(p.bankRef) : null, seenOnStatement: p.seenOnStatement ? { from: p.seenOnStatement.from || '', to: p.seenOnStatement.to || '' } : null,
      statementLines: lines[no] || [], proofRead: phoneRead(p.proofRead),
      robotRead: rr ? { amount: rr.amount ?? null, date: rr.date || '', reference: refFacts(rr.reference), confidence: rr.confidence || '' } : null,
      proof: p.file ? { url: await link(p.file), ext: ext(p.file) } : null,
    };
  };
  const pairs = await Promise.all(pairTodo.slice(0, QUEUE_MAX).map(async (x) => ({
    pair: x.key, kinds: x.kinds || [], stops: x.stops || [], needsBankLine: !!x.line, sameFile: !!x.sameFile, a: await side(x.a.no), b: await side(x.b.no),
  })));

  await log(sid, admin, 'Robot queue', `${payments.length} proofs, ${requests.length} certificates, ${pairs.length} pairs to look at (links to the files)`);
  return {
    payments, requests, pairs,
    more: { payments: Math.max(0, payTodo.length - QUEUE_MAX), requests: Math.max(0, reqTodo.length - QUEUE_MAX), pairs: Math.max(0, pairTodo.length - QUEUE_MAX) },
    linkMinutes: LINK_SECONDS / 60,
  };
});

/**
 * Full admins and the robot: what was read from a proof of payment (kind 'payment', P-number) or a death certificate (kind
 * 'request', C-number), kept as robotRead on that record. Only for a payment waiting for a check or an open request, with its
 * file. The fields are checked and only the allowed ones kept (robotread.js); the record's own fields never change.
 * A full ID number is never kept (the app never keeps one): only its last 4 digits and the same hash the approve form keeps on
 * a request (`${sid}|id`, admincalls.js), so the form can say whether the ID the admin types is the one the robot read. For a
 * main member who has an ID on file, it is also compared with that (the peppered hash, adminmembers.idKey): idOnMember.
 */
export const adminRobotSuggest = onCall(async (req) => {
  const { sid, kind, no, fields, confidence, notes } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  const isPay = kind === 'payment';
  if (!(isPay ? /^P-\d{4,6}$/ : /^C-\d{4,6}$/).test(String(no || ''))) fail(isPay ? 'Payment not found.' : kind === 'request' ? 'Request not found.' : 'Say what was read: a payment or a request.');
  const clean = cleanSuggest(kind, fields);
  const robotRead = { ...clean.fields, confidence: cleanConfidence(confidence), notes: cleanNotes(notes), at: new Date(), robot: admin.robot === true, by: admin.name };
  const ref = db().doc(`societies/${sid}/${isPay ? 'payments' : 'requests'}/${no}`);
  if (clean.id) {
    robotRead.idLast4 = clean.id.slice(-4);
    robotRead.idHash = await codes.digestHex('SHA-256', `${sid}|${clean.id}`);
    const r = (await ref.get()).data();
    if (r && r.personId === 'main') {
      const m = (await db().doc(`societies/${sid}/members/${r.bp}`).get()).data();
      if (m && m.idHash) robotRead.idOnMember = m.idHash === (await idKey(clean.id)) ? 'same' : 'different';
    }
  }
  const { again, check } = await db().runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    if (!d) fail(isPay ? 'Payment not found.' : 'Request not found.');
    if (isPay && d.status !== 'to-check') fail(`${no} is no longer waiting for a check.`);
    if (!isPay && !OPEN_REQUEST.includes(d.status)) fail(`${no} is no longer open.`);
    if (!d.file) fail(`${no} has no ${isPay ? 'proof' : 'certificate'} file to read.`);
    // A certificate: the name check (2.17.0) on what was read, kept on the request for the admins (Names match, or the flag).
    const check = isPay ? null : rules.robotNameCheck(d, robotRead);
    tx.update(ref, { robotRead, ...(check ? { nameCheck: { ...check.nameCheck, at: new Date() } } : {}) });
    return { again: !!d.robotRead, check };
  });
  const what = [...Object.keys(clean.fields), ...(clean.id ? [`ID ending ${robotRead.idLast4}`] : [])].join(', ');
  await log(sid, admin, isPay ? 'Robot read a proof' : 'Robot read a death certificate', `${no}: ${what} (${robotRead.confidence})${again ? ', read again' : ''}`);
  const rejected = check && check.reject ? await rejectForName(sid, no, robotRead) : false;
  const { idHash, ...shown } = robotRead;
  return { ok: true, no, kind, robotRead: shown, ...(check ? { nameCheck: check.nameCheck.result, rejected } : {}), ...(clean.dropped.length ? { dropped: clean.dropped } : {}) };
});

/**
 * The system rejects a support request whose names clearly do not match (2.17.0, rules.robotNameCheck): status 'rejected',
 * rejectedFor 'name-mismatch', rejectedBy 'System (name check)', with the names as the robot read them. In one transaction with
 * the member, the person's request number is cleared, so the member can report the same person again with the right certificate
 * (the rejected request stays on record). Everything is checked again inside the transaction: a request an admin approved,
 * disputed, rejected or approved first meanwhile is left alone. Returns true when it was rejected.
 */
async function rejectForName(sid, no, rr) {
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  const r0 = (await ref.get()).data();
  if (!r0) return false;
  return withMember(sid, r0.bp, async (m, tx) => {
    const r = (await tx.get(ref)).data();
    const check = r && rules.robotNameCheck(r, rr);
    if (!check || !check.reject) return false;
    tx.update(ref, { status: 'rejected', rejectedFor: rules.NAME_MISMATCH, rejectedBy: rules.NAME_CHECK_BY, rejectedAt: new Date(),
      certSurnameRead: check.nameCheck.surname, certNamesRead: check.nameCheck.names, updatedAt: new Date() });
    freeRequestNo(m, r, no);
    log(sid, { name: rules.NAME_CHECK_BY, email: '' }, 'Support request rejected', `Rejected by the name check: list ${check.nameCheck.list}, certificate ${check.nameCheck.surname}, ${check.nameCheck.names} (${no} ${r.bp})`, tx);
    return true;
  });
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

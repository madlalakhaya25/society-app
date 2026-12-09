// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Possible doubles: the list, "both are real", proof on a pair, and undoing a payment recorded twice.
import { takeFile, MAX_PAY_BYTES } from './member.js';
import * as codes from './codes.js';
import * as rules from './rules.js';
import { FieldValue } from './store.js';
import { onCall, fail, db, env } from './core.js';
import * as ledger from './ledger.js';
import { asAdmin, log, withMember, nextNo } from './adminauth.js';
import { openCallsOldestFirst, owesOpen, payOpenFromCredit, applyCredit } from './admincalls.js';

/* ---------------- possible doubles: the list, "both are real", and undo ---------------- */
const { pairKey, LIVE } = rules;
const dblRow = (x) => ({ no: x.no, bp: x.bp, amount: Number(x.amount), paidOn: x.paidOn || '', items: x.items || [], by: x.recordedByName || 'the member',
  status: x.status, at: rules.whenMs(x.receivedAt) || null, file: x.file || '' });

/**
 * Full admins: every pair of payments that may be the same money, worked out from all payments so older pairs show too:
 * rules.possibleDoubles (the same member and amount, within 2 days or paid on the same date), and every pair that stops a confirm
 * (rules.doubleStops, 2.6.0: also the same proof file or slip on another member's payment, and paid ahead within 3 days of about
 * the same amount). stops: the waiting payment(s) of the pair that cannot be confirmed until it is decided; line: "Both are real"
 * needs a reason and the bank line. A pair an admin has dealt with ("both are real", or one undone) is kept in doubleChecks and
 * listed under done. Claude's note on a pair (robotNote, 2.8.0) is shown with it as advice only: a doubleChecks record with only a
 * note (no decision) leaves the pair open, and never frees a payment (confirmgate.decided reads decision 'both-real' only).
 */
export const adminDoubles = onCall(async (req) => {
  const { sid } = req.data || {};
  await asAdmin(req, sid, { full: true });
  const { open, done } = await openDoubles(sid);
  return { open, done, days: rules.DOUBLE_DAYS, secondDays: rules.SECOND_DAYS };
});

/**
 * The open pairs (with Claude's note, if any) and the last 60 decided ones, worked out from all payments. Also used by the
 * robot's queue (adminrobot.js). pays: every payment, for callers that need more facts about them.
 */
export async function openDoubles(sid) {
  const pays = (await db().collection(`societies/${sid}/payments`).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data()); // all of them, not the first 1000
  const all = (await db().collection(`societies/${sid}/doubleChecks`).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  // Only a decision takes a pair off the list; a record with only Claude's note does not.
  const checks = all.filter((c) => c.decision);
  const notes = Object.fromEntries(all.filter((c) => c.robotNote).map((c) => [c.key, c.robotNote]));
  const seen = new Set(checks.map((c) => c.key));
  const byBp = {}, byHash = {}, byNo = {};
  for (const p of pays) {
    (byBp[p.bp] = byBp[p.bp] || []).push(p); byNo[p.no] = p;
    if (p.fileHash) (byHash[p.fileHash] = byHash[p.fileHash] || []).push(p);
  }
  // Members whose waiting payments may become paid ahead (what is already paid decides it).
  const waitBps = [...new Set(pays.filter((p) => p.status === 'to-check').map((p) => p.bp))].filter((bp) => /^BP-\d{4,6}$/.test(String(bp || '')));
  const members = Object.fromEntries((waitBps.length ? await db().getAll(...waitBps.map((bp) => db().doc(`societies/${sid}/members/${bp}`))) : [])
    .filter((s) => s.exists).map((s) => [s.data().bp, s.data()]));
  const pairs = new Map();
  const add = (p, q, kinds, line, stop) => {
    const key = pairKey(p.no, q.no);
    if (!LIVE.includes(p.status) || !LIVE.includes(q.status) || seen.has(key)) return;
    const [a, b] = p.no < q.no ? [p, q] : [q, p];
    const x = pairs.get(key) || { key, bp: a.bp, member: a.member || b.member || '', sameFile: !!(a.fileHash && a.fileHash === b.fileHash), a: dblRow(a), b: dblRow(b), kinds: [], line: false, stops: [] };
    kinds.forEach((k) => { if (!x.kinds.includes(k)) x.kinds.push(k); });
    x.line = x.line || line;
    if (stop && stop.status === 'to-check' && !x.stops.includes(stop.no)) x.stops.push(stop.no);
    pairs.set(key, x);
  };
  for (const list of Object.values(byBp)) for (const p of list) if (LIVE.includes(p.status)) for (const q of rules.possibleDoubles(p, list)) add(p, q, ['double'], false, null);
  for (const p of pays) {
    if (!LIVE.includes(p.status)) continue;
    const ctx = { mine: byBp[p.bp] || [], sameFile: byHash[p.fileHash] || [], linked: (p.doubles || []).map((d) => byNo[d && d.no]).filter(Boolean), member: members[p.bp] || {}, done: seen };
    for (const s of rules.doubleStops(p, ctx)) add(p, byNo[s.no], s.kinds, s.line, p);
  }
  const open = [...pairs.values()].map((x) => (notes[x.key] ? { ...x, robotNote: noteOut(notes[x.key]) } : x));
  const last = (x) => Math.max(x.a.at || 0, x.b.at || 0);
  open.sort((x, y) => (y.stops.length ? 1 : 0) - (x.stops.length ? 1 : 0) || last(y) - last(x)); // the ones stopping a confirm first
  const done = checks.sort((x, y) => rules.toMs(y.at) - rules.toMs(x.at)).slice(0, 60)
    .map((c) => ({ key: c.key, bp: c.bp, member: c.member || '', pair: c.pair || [], decision: c.decision, undone: c.undone || '', reason: c.reason || '', line: c.line || '', by: c.by || '', at: rules.toMs(c.at) || null, proof: c.proof || '', ...(c.robotNote ? { robotNote: noteOut(c.robotNote) } : {}) }));
  return { open, done, pays };
}
/** Claude's note as the page shows it. */
const noteOut = (n) => ({ text: String(n.text || ''), verdict: n.verdict || 'unsure', at: rules.toMs(n.at) || null });
/** Claude's note on this pair, if any, so deciding the pair (a new doubleChecks record) keeps it. */
const keepNote = async (sid, key) => { const n = ((await db().doc(`societies/${sid}/doubleChecks/${key}`).get()).data() || {}).robotNote; return n ? { robotNote: n } : {}; };

/**
 * Full admins: a possible double is two real payments. The pair leaves the list, with who said so, and a payment it was holding
 * can be confirmed. Two payments of different members only when they share the proof file or slip (one slip paying for two
 * members). When one of them becomes paid ahead within 3 days of the other (rules.doubleStops 'second'), the reason and the bank
 * statement line for the second payment are required (2.6.0).
 */
export const adminDoubleKeep = onCall(async (req) => {
  const { sid, a, b, note, line } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (![a, b].every((x) => /^P-\d{4,6}$/.test(String(x || ''))) || a === b) fail('Choose two payments.');
  const [pa, pb] = await Promise.all([a, b].map(async (n) => (await db().doc(`societies/${sid}/payments/${n}`).get()).data()));
  if (!pa || !pb) fail('Payment not found.');
  const linked = (x, y) => (x.doubles || []).some((d) => d && d.no === y.no);
  const shared = !!(pa.fileHash && pa.fileHash === pb.fileHash) || linked(pa, pb) || linked(pb, pa);
  if (pa.bp !== pb.bp && !shared) fail('These two payments are not for the same member.');
  const key = pairKey(a, b), why = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const bank = String(line || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  // Does either payment become paid ahead within 3 days of the other? Then say why, with the bank line of the second payment.
  const bps = [...new Set([pa.bp, pb.bp])];
  const ms = Object.fromEntries((await db().getAll(...bps.map((bp) => db().doc(`societies/${sid}/members/${bp}`)))).filter((s) => s.exists).map((s) => [s.data().bp, s.data()]));
  const needLine = [[pa, pb], [pb, pa]].some(([x, y]) => rules.doubleStops(x, { mine: [y], member: ms[x.bp] || {} }).some((s) => s.line));
  if (needLine && why.length < 3) fail('Say why both are real (for example "member paid ahead with a second slip").');
  if (needLine && bank.length < 6) fail('Copy the bank statement line of the second payment (date, amount and reference), so the money is on the statement twice.');
  await db().doc(`societies/${sid}/doubleChecks/${key}`).set({ key, pair: [a, b].sort(), bp: pa.bp, ...(pa.bp !== pb.bp ? { bps: [pa.bp, pb.bp].sort() } : {}), member: pa.member || '', decision: 'both-real', reason: why, ...(bank ? { line: bank } : {}), by: admin.name, byEmail: admin.email, at: new Date(), ...(await keepNote(sid, key)) });
  await log(sid, admin, 'Both payments are real', `${a} and ${b} (${pa.bp === pb.bp ? pa.bp : pa.bp + ', ' + pb.bp} R${pa.amount})${why ? ': ' + why : ''}${bank ? ' · bank line: ' + bank : ''}`.slice(0, 500));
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
 * again (2.15.0, "Undo and check it again"): in the same step the payment goes back to Payments to check, with the same reason
 * (rules.reopenUndone), for example to correct its amount. Its money counts again only when a different admin confirms it.
 * Not with pair: a payment undone as a double of another is not checked again. where: 'to-check' or 'undone', for the message.
 */
export const adminUndoPayment = onCall(async (req) => {
  const { sid, no, reason, pair, file, dryRun, again } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!/^P-\d{4,6}$/.test(String(no || ''))) fail('Payment not found.');
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const pRef = db().doc(`societies/${sid}/payments/${no}`);
  const p0 = (await pRef.get()).data();
  if (!p0) fail('Payment not found.');
  const calls = (await db().collection(`societies/${sid}/calls`).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  // Her other payments: a payment confirmed before the app kept where its money went is worked out from them (rules.oldPlan).
  const others = (await db().collection(`societies/${sid}/payments`).where('bp', '==', p0.bp).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  if (dryRun) {
    const m = (await db().doc(`societies/${sid}/members/${p0.bp}`).get()).data();
    if (!m) fail('Member not found.');
    const u = rules.undoPlan(m, p0, calls, society.levy, others);
    if (u.error) fail(u.error);
    return { ok: true, no, bp: p0.bp, amount: Number(p0.amount), took: u.took, credit: u.credit, owes: u.unpay };
  }
  if (why.length < 3) fail('Say why, for example "same slip as P-0490".');
  const other = /^P-\d{4,6}$/.test(String(pair || '')) && pair !== no ? pair : '';
  const recheck = again === true;
  if (recheck && other) fail(`This was undone as a double of ${other}; record a new payment instead.`);
  let proof = '';
  if (file && file.data) {
    const f = takeFile(file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please use a screenshot.');
    proof = `societies/${sid}/payments/${no}/${no} undo proof${f.ext}`;
    await env.files.upload(proof, f.buf, f.type);
  }
  // The entry of the round being undone: pay-P-… the first time, pay-P-…-r2 after it was re-opened and confirmed again.
  const lRef = ledger.ledgerRef(sid, ledger.payEntryId(no, ledger.payRound(p0)));
  const note = other ? await keepNote(sid, pairKey(no, other)) : {};
  const owes = await withMember(sid, p0.bp, async (m, tx) => {
    const [ps, ls] = await Promise.all([tx.get(pRef), tx.get(lRef)]);
    const p = ps.data();
    if (ledger.payRound(p) !== ledger.payRound(p0)) fail('Another admin just changed this payment. Open it again.');
    const u = rules.undoPlan(m, p, calls, society.levy, others);
    if (u.error) fail(p.status === 'undone' ? 'Another admin already undid this payment.' : u.error);
    const at = new Date(), amt = (id) => Number((calls.find((c) => c.id === id) || {}).amount || society.levy || 0);
    m.calls = u.calls; m.credit = u.credit;
    const notes = u.back.map((id) => ({ amount: amt(id), reason: `${id} owed again: it was paid from ${no}, now undone`, ref: no, by: admin.name, at }));
    if (u.took) notes.push({ amount: -u.took, reason: `Undone: ${no} (${why})`.slice(0, 120), ref: no, by: admin.name, at });
    m.creditLog = (m.creditLog || []).concat(notes).slice(-20);
    const undone = { status: 'undone', undoneBy: admin.name, undoneByEmail: admin.email, undoneAt: at, undoneReason: why, undoProof: proof, undoOwes: u.unpay, ...(other ? { undonePair: other } : {}) };
    // "Undo and check it again": the undone payment goes straight back to Payments (same reason, same admin, who cannot confirm it).
    const back = recheck ? rules.reopenUndone({ ...p, ...undone }, admin, why, at, { atOnce: true }) : null;
    if (back && back.error) fail(back.error);
    tx.update(pRef, back ? { ...undone, ...back.update } : undone);
    tx.create(ledger.ledgerRef(sid, ledger.undoEntryId(no, ledger.payRound(p))), ledger.undoEntry(p, ls.exists ? ls.data() : null, { reason: why, by: admin.name, byEmail: admin.email, at }));
    if (other) tx.set(db().doc(`societies/${sid}/doubleChecks/${pairKey(no, other)}`), { key: pairKey(no, other), pair: [no, other].sort(), bp: p.bp, member: p.member || '', decision: 'undone', undone: no, reason: why, proof, by: admin.name, byEmail: admin.email, at, ...note });
    log(sid, admin, back ? 'Payment undone and sent back to check' : 'Payment undone', `${no} ${p.bp} R${p.amount}: ${why}${u.unpay.length ? ' · owed again: ' + u.unpay.join(', ') : ''}${back ? ' · back in Payments to check; ' + admin.name + ' cannot confirm it' : ''}`, tx);
    return u.unpay;
  });
  return { ok: true, owes, where: recheck ? 'to-check' : 'undone' };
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
  await applyCredit(sid, callId, amount, society, c);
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
  const now = new Date(), dueMs = rules.callDue(c), duePassed = dueMs && now.getTime() >= dueMs; // the due time members have now (2.16.0)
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
        m.arrears = { ...(m.arrears || {}), [callId]: { amount, person: c.person || '', openedAt: c.openedAt || null, due: dueMs ? new Date(dueMs) : null, closedAt: now } };
        if (!m.onHold && duePassed) m.onHold = { since: now, callId };
        kept.push(m.bp);
      }
    });
  }
  await ref.update({ open: false, closedAt: FieldValue.serverTimestamp(), closedBy: admin.name, keptOwing: kept, removedAtClose: removed });
  await log(sid, admin, 'Closed contribution', `${callId}${kept.length ? ` · ${kept.length} kept owing` : ''}${removed.length ? ` · ${removed.length} removed (${why})` : ''}`);
  return { ok: true, kept, removed };
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Possible doubles: the list, "both are real", proof on a pair, and undoing a payment recorded twice.
import { isPayReason } from './payreasons.js';
import { sameOf, HAND } from './saywhy.js'; // 2.128.0: undone as "Counted twice": which money it is the same as
import { takeFile, MAX_PAY_BYTES } from './member.js';
import * as codes from './codes.js';
import * as rules from './rules.js';
import { topUpHold } from './topup.js';
import { FieldValue } from './store.js';
import { onCall, fail, db, env } from './core.js';
import * as ledger from './ledger.js';
import { asAdmin, log, withMember, nextNo, notOwnBp } from './adminauth.js';
import { openCallsOldestFirst, owesOpen, payOpenFromCredit, applyCredit, waitingOf } from './admincalls.js';
import { copyBlock, copyRows } from './robotread.js';
import { payerUnlearn } from './adminpayers.js';
import { askFix, registerFix, fixReason, waitingFixFor, noWaitingFix, fixOnce } from './fixes.js';
import { givenBack, undoBlock, ungiveContexts, giftReads, ungiveBlock, ungiveAll, giftIsBack } from './boost.js';
import * as parts from './parts.js';
import { earlyUndoBlock } from './earlyrules.js';
import { rand } from './fmt.js'; // 2.56.1: amounts in a fix's summary as on every page ("R2,500")
import { twoLines } from './bankfix.js';
import { undoStep, undoAcceptBlock } from './undorules.js'; // 2.89.0: undoing one of Claude's copies needs two admins, here as in Approvals
import { robotFor } from './robot.js';
import { inGroup } from './banklines.js'; // 2.101.0: a payment in a joining fees group
import { isSlip, wantsSlip, linkPair, CASH_DIFF } from './slipmatch.js'; // 2.102.0: a slip and a payment recorded from the bank
import { linkStop } from './adminlinkslip.js';
import { aloneMark, ALONE_WORDS } from './alone.js'; // 2.89.0: a super admin confirms alone while the setting is on

/* ---------------- possible doubles: the list, "both are real", and undo ---------------- */
const { pairKey, LIVE } = rules;

/** 2.58.0: every deposit and statement line (the bank lines tied to payments), for the two-lines check (bankfix.twoLines). */
async function bankTies(sid) {
  const [deposits, lines] = await Promise.all([ledger.allData(db().collection(`societies/${sid}/deposits`), 'id', 'bank deposits'),
    ledger.allData(db().collection(`societies/${sid}/statementLines`), 'key', 'statement lines')]);
  return { deposits, lines };
}
/**
 * 2.58.0 (two separate R75 bank lines on one day were undone as a copy): never undo a payment as a copy of another when each has its own
 * bank line. They are two real payments. Fails with the plain reason; does nothing when either has no bank line, or they share one.
 */
async function notTwoLines(sid, no, other) {
  if (!other) return;
  const [a, b] = await Promise.all([no, other].map(async (n) => (await db().doc(`societies/${sid}/payments/${n}`).get()).data() || { no: n }));
  const t = await bankTies(sid);
  const why = twoLines(a, b, t.deposits, t.lines);
  if (why) fail(why);
}
const dblRow = (x) => ({ no: x.no, bp: x.bp, amount: Number(x.amount), paidOn: x.paidOn || '', items: x.items || [], by: x.recordedByName || 'the member',
  status: x.status, at: rules.whenMs(x.receivedAt) || null, file: x.file || '',
  // 2.66.0: the app's copy of the slip was deleted 4 months after the payment was settled; it is in the owner's Google Drive.
  ...(!x.file && x.archived && x.archived.deletedAt && x.driveUrl ? { driveUrl: x.driveUrl, archived: { deletedAt: x.archived.deletedAt } } : {}) });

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
  const { admin } = await asAdmin(req, sid, { full: true });
  const { open, done, pays, kept } = await openDoubles(sid, { keep: true });
  // 2.22.0: Claude's suggestions to undo a confirmed copy, for To do > Undo the robot's copies (full admins only, as this call).
  // 2.89.0: with what this admin's press does (step: 'accept' or 'undo'), why it is blocked for them (notYou) and who accepted it.
  const rows = copyRows(pays, kept), boss = rows.length ? bossEmailOf(await robotFor(sid)) : '';
  const byNo = new Map(rows.length ? pays.map((p) => [p.no, p]) : []);
  const copies = rows.map((r) => {
    const p = byNo.get(r.no), s = undoStep(p, admin, boss), a = p.robotUndo.accepted;
    return { ...r, step: s.step, notYou: s.block, ...(a ? { accepted: { by: a.by || 'an admin', at: rules.toMs(a.at) || null, you: rules.sameAdmin(a.byEmail, admin.email) } } : {}), ...(s.alone ? { alone: true } : {}) };
  });
  return { open, done, copies, days: rules.DOUBLE_DAYS, secondDays: rules.SECOND_DAYS };
});

/**
 * 2.68.0: the fields of a payment the doubles list uses: the pair rules (rules.possibleDoubles, doubleStops with aheadNow and
 * helpsOf), the rows the page shows (dblRow) and the robot's copies (robotread.copyRows). Every other field (the checks text, what
 * was read on the slip, bank details, history) was read for every payment and never used: about 60% of the 1.1 MB.
 */
export const DOUBLE_FIELDS = ['no', 'bp', 'member', 'status', 'amount', 'receivedAt', 'paidOn', 'items', 'fileHash', 'doubles', 'plan', 'boost',
  'helps', 'applied', 'recordedByName', 'file', 'archived', 'driveUrl', 'robotUndo', 'restored', 'topUpOf', 'topUp', // 2.88.2: top-ups (rules.topUpPair, ownLineTopUps)
  'recordedBy', 'recordedByEmail', 'proofAddedBy', 'proofAddedByEmail', // 2.89.0: who may confirm an undo of a copy (undorules.undoStep)
  'source', 'proofAddedVia', 'slipLink']; // 2.102.0: which were recorded from the bank and have no slip (slipmatch.js)
/**
 * 2.102.0: the few payments a slip may be linked to, and those slips, read whole: the dates read on the slip and the bank's words are not
 * in DOUBLE_FIELDS (they would be read for every payment), and this list must say the same as the confirm (confirmgate.js, whole reads).
 */
async function slipPairs(sid, byBp) {
  const nos = new Set();
  for (const list of Object.values(byBp)) {
    const slips = list.filter((p) => p.status === 'to-check' && isSlip(p)), recs = slips.length ? list.filter(wantsSlip) : [];
    for (const s of slips) for (const r of recs) if (Math.abs(Number(s.amount) - Number(r.amount)) <= CASH_DIFF + 0.005) { nos.add(s.no); nos.add(r.no); }
  }
  const snaps = nos.size ? await db().getAll(...[...nos].map((n) => db().doc(`societies/${sid}/payments/${n}`))) : [];
  return new Map(snaps.filter((x) => x.exists).map((x) => [x.data().no, x.data()]));
}
/**
 * The open pairs (with Claude's note, if any) and the last 60 decided ones, worked out from all payments. Also used by the
 * robot's queue (adminrobot.js). pays: every payment, with the DOUBLE_FIELDS only (2.68.0); kept: the pairs decided "Both are real".
 * 2.122.1: keep (the list on the page): the payments may come from a read kept while no payment changed (ledger.keptData).
 */
export async function openDoubles(sid, { keep = false } = {}) {
  // All of them, page by page (2.30.0); since 2.68.0 only the fields used here and by copyRows (DOUBLE_FIELDS).
  const q = ledger.only(db().collection(`societies/${sid}/payments`), DOUBLE_FIELDS);
  const pays = await (keep ? ledger.keptData(`societies/${sid}/payments`, 'doubles', q, 'no', 'payments') : ledger.allData(q, 'no', 'payments'));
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
  const whole = await slipPairs(sid, byBp), full = (p) => whole.get(p.no) || p;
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
    const ctx = { mine: (byBp[p.bp] || []).map(full), sameFile: byHash[p.fileHash] || [], linked: (p.doubles || []).map((d) => byNo[d && d.no]).filter(Boolean), member: members[p.bp] || {}, done: seen };
    for (const s of rules.doubleStops(full(p), ctx)) add(p, byNo[s.no], s.kinds, s.line, p);
  }
  // 2.58.0: a pair where each payment has its own bank line is two real payments: the page says so instead of offering Undo.
  const t = pairs.size ? await bankTies(sid) : { deposits: [], lines: [] };
  const open = [...pairs.values()].map((x) => {
    const two = twoLines(x.a, x.b, t.deposits, t.lines);
    // 2.102.0: one is a slip and the other was recorded from the bank with no slip: "Same payment: link the slip to P-0101".
    const l = two ? null : linkPair(full(byNo[x.a.no]), full(byNo[x.b.no])), link = l && !linkStop(full(byNo[l.from]), full(byNo[l.to])) ? { link: l } : {};
    return { ...x, ...link, ...(two ? { twoLines: two } : {}), ...(notes[x.key] ? { robotNote: noteOut(notes[x.key]) } : {}) };
  });
  const last = (x) => Math.max(x.a.at || 0, x.b.at || 0);
  open.sort((x, y) => (y.stops.length ? 1 : 0) - (x.stops.length ? 1 : 0) || last(y) - last(x)); // the ones stopping a confirm first
  const done = checks.sort((x, y) => rules.toMs(y.at) - rules.toMs(x.at)).slice(0, 60)
    .map((c) => ({ key: c.key, bp: c.bp, member: c.member || '', pair: c.pair || [], decision: c.decision, undone: c.undone || '', ...(c.linked ? { linked: c.linked } : {}), reason: c.reason || '', line: c.line || '', by: c.by || '', at: rules.toMs(c.at) || null, proof: c.proof || '', ...(c.robotNote ? { robotNote: noteOut(c.robotNote) } : {}) }));
  return { open, done, pays, kept: new Set(checks.filter((c) => c.decision === 'both-real').map((c) => c.key)) };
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
  await log(sid, admin, 'Both payments are real', `${a} and ${b} (${pa.bp === pb.bp ? pa.bp : pa.bp + ', ' + pb.bp} ${rand(pa.amount)})${why ? ': ' + why : ''}${bank ? ' · bank line: ' + bank : ''}`.slice(0, 500));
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
 * The work is in undoDry and undoPayment, which "Undo the robot's copies" (adminUndoRobotCopies, 2.22.0) uses too, so an undo
 * is the same whichever button started it.
 */
export const adminUndoPayment = onCall(async (req) => {
  const { sid, ...data } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  return data.dryRun ? undoDry(sid, society, data.no) : askUndo(sid, admin, society, data);
});
registerFix('undoPayment', { label: 'Undo a confirmed payment', run: (sid, admin, society, d) => undoPayment(sid, admin, society, d, { once: true }) });

/**
 * 2.31.0 (the owner's decision of 19 Dec 2026): undoing a confirmed payment needs a second full admin. Everything the undo checks is
 * checked now (undoDry), the screenshot is saved, and the undo waits in To do > Needs your approval (fixes.js); a different full admin
 * approves it and only then is it made (undoPayment, checked again). Returns askFix's answer with what the undo would change (dry).
 */
async function askUndo(sid, admin, society, { no, reason, pair, file, again, memberWhy, sameAs } = {}) {
  const p0 = /^P-\d{4,6}$/.test(String(no || '')) ? (await db().doc(`societies/${sid}/payments/${no}`).get()).data() : null;
  if (p0 && p0.status === 'undone') fail('Another admin already undid this payment.');
  const dry = await undoDry(sid, society, no);
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (why.length < 3) fail('Say why, for example "same slip as P-0490".');
  if (memberWhy && !isPayReason(memberWhy)) fail('Choose the reason the member reads from the list.');
  // 2.128.0: the admin may say which money it is the same as: another payment is the pair, as on Possible Doubles, with every rule of it.
  const given = again !== true && memberWhy === 'double' && !pair ? await sameOf(sid, p0, sameAs) : '', hand = given === HAND;
  const other = /^P-\d{4,6}$/.test(String(pair || '')) && pair !== no ? pair : hand ? '' : given;
  if (again === true && other) fail(`This was undone as a double of ${other}; record a new payment instead.`);
  if (again === true && p0 && p0.topUpOf) fail(`${no} is a top-up of ${p0.topUpOf}: it is not checked again. Ask for a new top-up of ${p0.topUpOf} instead.`);
  await notTwoLines(sid, no, other);
  const busy = await waitingFixFor(sid, no);
  if (busy) fail(`Undoing ${no} is already waiting for a second admin (Approvals, ${busy}).`);
  let proof = '';
  if (file && file.data) {
    const f = takeFile(file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please use a screenshot.');
    proof = `societies/${sid}/payments/${no}/${no} undo proof${f.ext}`;
    await env.files.upload(proof, f.buf, f.type);
  }
  const r = await askFix(sid, admin, { kind: 'undoPayment', data: { no, reason: why, pair: other, again: again === true, proof, ...(memberWhy && again !== true ? { memberWhy } : {}), ...(hand ? { sameMoney: HAND } : {}) }, key: no, bp: dry.bp, reason: why,
    summary: `${no} ${dry.bp} ${rand(dry.amount)}${other ? ` (a double of ${other})` : hand ? ' (the money was already added by hand)' : ''}${again === true ? ', then check it again' : ''}${dry.owes.length ? ` · owed again: ${dry.owes.join(', ')}` : ''}${dry.took ? ` · credit down ${rand(dry.took)}` : ''}${(dry.familyPaid || []).length ? ` · the family was already paid (${dry.familyPaid.map((x) => x.no).join(', ')})` : ''}` });
  return { ...r, dry };
}

/** The payment, every contribution and the member's other payments: what an undo is worked out from. calls: already read, if so. */
async function undoFacts(sid, no, calls = null) {
  if (!/^P-\d{4,6}$/.test(String(no || ''))) fail('Payment not found.');
  const pRef = db().doc(`societies/${sid}/payments/${no}`);
  const p0 = (await pRef.get()).data();
  if (!p0) fail('Payment not found.');
  const all = calls || (await db().collection(`societies/${sid}/calls`).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  // Her other payments: a payment confirmed before the app kept where its money went is worked out from them (rules.oldPlan).
  const others = (await db().collection(`societies/${sid}/payments`).where('bp', '==', p0.bp).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  // 2.83.0, the review of #326: never a payment whose top-up counts or waits (the top-up would keep counting money it no longer has).
  if (p0.status === 'confirmed') { const held = topUpHold(no, others, 'undo') || inGroup(p0, 'undo it'); if (held) fail(held); } // 2.101.0: inGroup
  return { pRef, p0, calls: all, others };
}

/**
 * What undoing one payment would change, saving nothing: { ok, no, bp, amount, took, credit, owes }.
 * chain (2.22.0, several undone in one go): { [bp]: { m, undone } } kept between calls, so a member with two copies sees what she
 * owes after both, as the real undos (one after the other) will leave it. calls: the contributions, read once for the batch.
 */
export async function undoDry(sid, society, no, { chain = null, calls = null } = {}) {
  const f = await undoFacts(sid, no, calls);
  const before = chain && chain[f.p0.bp];
  const m = before ? before.m : (await db().doc(`societies/${sid}/members/${f.p0.bp}`).get()).data();
  if (!m) fail('Member not found.');
  const others = before ? f.others.map((q) => (before.undone.includes(q.no) ? { ...q, status: 'undone' } : q)) : f.others;
  const early = earlyUndoBlock(m, no); // 2.55.8: early help kept or given (earlyrules.js), said before anything else
  if (early) fail(early);
  // 2.62.0: gifts to help finish are taken back first when that is safe (boost.ungiveBlock); otherwise it is undone by hand.
  const g = await giftsBack(sid, society, f.p0, m, { get: (ref) => ref.get() });
  const u = rules.undoPlan(g.m, g.p, f.calls, society.levy, others);
  if (u.error) fail(u.error);
  const blocked = undoBlock(no, u.unpay, await givenBack(sid)); // 2.55.1: money given back to helpers is never taken back
  if (blocked) fail(blocked);
  // 2.23.0: which holds would be on again (rules.holdBack), worked out on a copy.
  const after = setUndone({ ...m, ...(m.onHold ? { onHold: { ...m.onHold } } : {}) }, u), holdsBack = rules.holdBack(after, u.unpay, no).map((h) => h.callId);
  if (chain) chain[f.p0.bp] = { m: after, undone: [...((before && before.undone) || []), no] };
  const familyPaid = await familyPaidWarn(sid, society, u.unpay, f.calls); // 2.55.13
  return { ok: true, no, bp: f.p0.bp, amount: Number(f.p0.amount), ...(g.back.length ? { helpBack: g.back } : {}), took: u.took, credit: u.credit, owes: u.unpay, kept: u.kept, ...(holdsBack.length ? { holdsBack } : {}), ...(familyPaid.length ? { familyPaid } : {}) };
}

/**
 * 2.55.13 (the review of 23 December): the families already paid for the contributions an undo makes owed again: [{ no, callId, paid,
 * after, can, text }] for the admin who checks the undo. The undo is not stopped (the money was not real), but the family keeps what
 * they received: when that is more than is collected after the undo (and given for help to finish), the nightly money check shows it
 * ("No family was paid more than was collected") until it is put right. ids: the contributions owed again; calls: all of them.
 */
export async function familyPaidWarn(sid, society, ids, calls) { // 2.104.0: a reverse says it too (adminreverse.js)
  const out = [], limit = Number(society.payout || 15000);
  for (const id of [...new Set(ids || [])]) {
    const reqs = (await db().collection(`societies/${sid}/requests`).where('callId', '==', id).limit(5).get()).docs.map((d) => d.data())
      .filter((r) => r && (r.status === 'paid' || parts.paidSoFar(r) > 0));
    if (!reqs.length) continue;
    const c = (calls || []).find((x) => x.id === id) || {};
    const counted = (await ledger.allData(db().collection(`societies/${sid}/members`), 'bp', 'members')).filter((m) => (m.calls || {})[id]).length;
    const after = ledger.cents(Math.max(0, counted - 1) * Number(c.amount || society.levy || 0));
    for (const r of reqs) {
      const paid = paidOut(r), can = parts.familyMoney({ collected: after, limit, top: r.potTop, boost: (r.boost || {}).given });
      out.push({ no: r.no, callId: id, paid, after, can, text: `The family for ${id} (${r.no}) was already paid ${rand(paid)}. After this undo ${rand(after)} is collected for it${can !== after ? ` (${rand(can)} with help)` : ''}${paid > can ? `: ${rand(ledger.cents(paid - can))} more than that was paid out. The nightly money check will show it until it is put right.` : '.'}` });
    }
  }
  return out;
}
/** What a family received in all: the request's total once paid, else the parts paid so far. */
export const paidOut = (r) => (r && r.status === 'paid' ? Number(r.paidAmount || 0) || parts.paidSoFar(r) : parts.paidSoFar(r));

/**
 * 2.62.0, for undoDry: the gifts a payment gave (rules.helpsGiven), as they would be taken back: { p: the payment without them, m: the
 * member with their money back, back: [{ no, amount }] }. Fails (undone by hand) when one cannot be taken back (boost.ungiveBlock).
 */
async function giftsBack(sid, society, p, m, reader) {
  const ctxs = await ungiveContexts(sid, society, p);
  if (!ctxs.length) return { p, m, back: [] };
  const reads = await giftReads(reader, sid, ctxs);
  const why = ctxs.map((ctx, i) => (reads[i].b ? ungiveBlock({ b: reads[i].b, r: reads[i].r, bp: p.bp, pay: p.no, amount: ctx.want }) : `${ctx.no} has no help to finish`)).filter(Boolean);
  if (why.length) fail(`${p.no} gave ${rules.helpWords(ctxs.map((x) => ({ no: x.no, amount: x.want })))}, and it cannot be taken back in the app: ${why.join('; ')}. Undo it by hand.`);
  const back = ctxs.filter((x, i) => !giftIsBack(reads[i].b, p.bp)).map((x) => ({ no: x.no, amount: x.want })); // 2.76.0: one that came back already is not taken back
  return { p: withoutHelp(p), m: { ...m, credit: ledger.cents(Number(m.credit || 0) + back.reduce((t, x) => t + x.amount, 0)) }, back };
}
/** 2.62.0: a payment whose gifts were taken back, for rules.undoPlan. */
const withoutHelp = (p) => ({ ...p, applied: { ...(p.applied || {}), boost: 0, helps: {} } });

/** The member's record after an undo (rules.undoPlan): contributions, credit, and the part payments that count again (2.22.4). */
function setUndone(m, u) {
  m.calls = u.calls; m.credit = u.credit;
  if (Object.keys(u.part).length) m.part = u.part; else delete m.part;
  if (Object.keys(u.partBeforeCredit).length) m.partBeforeCredit = u.partBeforeCredit; else delete m.partBeforeCredit;
  return m;
}

/**
 * Undo one confirmed payment (see adminUndoPayment): { no, reason, pair, file, again, proof }. admin: who undoes it (always a person;
 * since 2.31.0 the admin who asked, "approved by" the second admin). proof: a screenshot already saved when it was asked.
 * check(tx, p): an extra check made in the same transaction before anything is written (2.22.0: the payment a copy copies is
 * still confirmed); it fails to stop the undo. memberWhy (2.55.6): the reason the member reads (payreasons.js); without one, a double
 * is "counted twice". calls: the contributions, read once for a batch. guard(m, u, p, live) (2.88.1, Claude's undoInsideCopy): a last
 * check on what the undo would do (rules.undoPlan's answer), in the same transaction before anything is written; it throws to stop it.
 * Unused since 2.91.7 retired undoInsideCopy.
 * mark() (2.89.0): the alone mark (alone.js) when a super admin undoes it alone, or null; asked after check.
 */
export async function undoPayment(sid, admin, society, { no, reason, pair, file, again, proof: saved, memberWhy, sameMoney } = {}, { check = null, calls = null, once = false, guard = null, mark = null } = {}) {
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const { pRef, p0, calls: allCalls, others } = await undoFacts(sid, no, calls);
  if (why.length < 3) fail('Say why, for example "same slip as P-0490".');
  const other = /^P-\d{4,6}$/.test(String(pair || '')) && pair !== no ? pair : '';
  const recheck = again === true;
  if (recheck && other) fail(`This was undone as a double of ${other}; record a new payment instead.`);
  if (recheck && p0.topUpOf) fail(`${no} is a top-up of ${p0.topUpOf}: it is not checked again. Ask for a new top-up of ${p0.topUpOf} instead.`);
  await notTwoLines(sid, no, other); // 2.58.0: checked again when it is made (an approval, or Claude's copies)
  // 2.31.0: the screenshot saved when the undo was asked (askUndo), or one sent now.
  let proof = typeof saved === 'string' && saved.startsWith(`societies/${sid}/payments/${no}/`) ? saved : '';
  if (file && file.data) {
    const f = takeFile(file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please use a screenshot.');
    proof = `societies/${sid}/payments/${no}/${no} undo proof${f.ext}`;
    await env.files.upload(proof, f.buf, f.type);
  }
  // The entry of the round being undone: pay-P-… the first time, pay-P-…-r2 after it was re-opened and confirmed again.
  const lRef = ledger.ledgerRef(sid, ledger.payEntryId(no, ledger.payRound(p0)));
  const note = other ? await keepNote(sid, pairKey(no, other)) : {};
  const given = await givenBack(sid); // 2.55.1: help to finish that gave money back (undoBlock)
  const gctx = await ungiveContexts(sid, society, p0); // 2.62.0: the families it gave to (taken back below, when safe)
  const owes = await withMember(sid, p0.bp, async (m, tx) => {
    const [ps, ls] = await Promise.all([tx.get(pRef), tx.get(lRef)]);
    const p = ps.data();
    if (ledger.payRound(p) !== ledger.payRound(p0)) fail('Another admin just changed this payment. Open it again.');
    // 2.55.13 (the review of 23 December): the contributions are read again in this transaction, so one closed at the same moment
    // makes the save run again with it closed (rules.undoPlan then refuses: undone by hand), instead of making it owed again
    // with nobody kept owing it.
    const live = await callsInTx(tx, sid, allCalls);
    const greads = p.status === 'confirmed' && gctx.length ? await giftReads(tx, sid, gctx) : [];
    if (check) await check(tx, p);
    const alone = mark ? mark() : null;
    if (once) fixOnce(tx, sid, admin); // 2.55.13: made once, even when approving it is tried again (fixes.js)
    if (p.status === 'confirmed' && p.joinGroup) fail(inGroup(p, 'undo it')); // 2.101.0: put in a joining fees group meanwhile
    const early = p.status === 'confirmed' ? earlyUndoBlock(m, no) : ''; // 2.55.8: early help kept or given (earlyrules.js)
    if (early) fail(early);
    // 2.62.0: each gift to help finish goes back to the member's money paid ahead first (only when safe, boost.ungiveAll; otherwise
    // the undo is refused: by hand), so the undo below takes off the payment's whole credit as for any payment.
    const helpBack = greads.length ? ungiveAll(tx, sid, gctx, greads, { member: m, pay: no, by: admin.name, at: new Date() }) : [];
    const taken = helpBack.filter((x) => x.amount > 0);
    if (taken.length) log(sid, admin, 'Help to finish taken back', `${no} ${p.bp}: ${rules.helpWords(taken)} (the payment is undone; the family is asked again)`, tx);
    const u = rules.undoPlan(m, helpBack.length ? withoutHelp(p) : p, live, society.levy, others);
    if (u.error) fail(p.status === 'undone' ? 'Another admin already undid this payment.' : u.error);
    const blocked = undoBlock(no, u.unpay, given);
    if (blocked) fail(blocked);
    if (guard) guard(m, u, p, live); // 2.88.1: never a hold (morekinds.undoHoldBlock), checked on the member as this save reads them
    const at = new Date();
    setUndone(m, u);
    // 2.23.0: a hold that ended because this money paid a contribution did not really end: it is on again from when it began, and
    // its record leaves the hold history (rules.holdBack), so a death in that time is still stopped.
    const holdsBack = rules.holdBack(m, u.unpay, no, at);
    for (const h of holdsBack) log(sid, admin, 'Support on hold again', `${p.bp}: ${h.callId} owed again after ${no} was undone; on hold since ${rules.saShort(h.since.getTime(), true)}`, tx);
    const notes = u.back.map((id) => ({ amount: u.backAmount[id], reason: `${id} owed again: it was paid from ${no}, now undone`, ref: no, by: admin.name, at }));
    if (u.took) notes.push({ amount: -u.took, reason: `Undone: ${no} (${why})`.slice(0, 120), ref: no, by: admin.name, at });
    notes.forEach((e) => rules.creditNote(m, e)); // 2.30.0: each line is also kept for good (credits.js)
    const undone = { status: 'undone', undoneBy: admin.name, undoneByEmail: admin.email, undoneAt: at, undoneReason: why, memberWhy: isPayReason(memberWhy) ? memberWhy : other ? 'double' : '', undoProof: proof, undoOwes: u.unpay, ...(other ? { undonePair: other } : sameMoney === HAND && !recheck ? { sameMoney } : {}), ...(alone ? { undoneAlone: alone } : p.undoneAlone ? { undoneAlone: null } : {}) }; // 2.89.0: undoneAlone (admins only)
    // "Undo and check it again": the undone payment goes straight back to Payments (same reason, same admin, who cannot confirm it).
    const back = recheck ? rules.reopenUndone({ ...p, ...undone }, admin, why, at, { atOnce: true }) : null;
    if (back && back.error) fail(back.error);
    tx.update(pRef, back ? { ...undone, ...back.update } : undone);
    tx.create(ledger.ledgerRef(sid, ledger.undoEntryId(no, ledger.payRound(p))), ledger.undoEntry(p, ls.exists ? ls.data() : null, { reason: why, by: admin.name, byEmail: admin.email, at }));
    if (other) tx.set(db().doc(`societies/${sid}/doubleChecks/${pairKey(no, other)}`), { key: pairKey(no, other), pair: [no, other].sort(), bp: p.bp, member: p.member || '', decision: 'undone', undone: no, reason: why, proof, by: admin.name, byEmail: admin.email, at, ...note });
    log(sid, admin, back ? 'Payment undone and sent back to check' : 'Payment undone', `${no} ${p.bp} ${rand(p.amount)}: ${why}${sameMoney === HAND && !other ? ' · already added by hand' : ''}${u.unpay.length ? ' · owed again: ' + u.unpay.join(', ') : ''}${keptWords(u.kept)}${back ? ' · back in Payments to check; ' + admin.name + ' cannot confirm it' : ''}${alone ? ` · ${ALONE_WORDS}` : ''}`, tx);
    return u.unpay;
  });
  // 2.27.2: a payer link suggestion still waiting that came only from this payment is withdrawn (the money was not what it seemed).
  await payerUnlearn(sid, admin, no, 'was undone');
  return { ok: true, owes, where: recheck ? 'to-check' : 'undone' };
}

/**
 * 2.55.13: the contributions, with the ones that were open read again in the caller's transaction (each one remembered, so a close at
 * the same moment makes the save run again). Only those can change under it (a closed one is not opened again while money moves), so
 * the others are taken as read before. calls: the list read before ({ id, ... }). Returns the same list, as it is now.
 */
export async function callsInTx(tx, sid, calls) {
  const list = (calls || []).filter((c) => c && c.id), ids = [...new Set(list.filter((c) => c.open).map((c) => c.id))];
  if (!ids.length) return list;
  const refs = ids.map((id) => db().doc(`societies/${sid}/calls/${id}`));
  const snaps = typeof tx.getAll === 'function' ? await tx.getAll(...refs) : await Promise.all(refs.map((r) => tx.get(r))); // one read where the store can
  const now = new Map(snaps.map((d, i) => [ids[i], d && d.exists ? { id: ids[i], ...d.data() } : null]));
  return list.map((c) => (now.has(c.id) ? now.get(c.id) : c)).filter(Boolean);
}

/**
 * 2.117.0: a hold that was put together with an older one after a mistaken undo is right again once that payment counts again (rules.holdSplit):
 * put it right on m, with one log line. payments: the member's, read in the caller's transaction (paysInTx). Returns whether it changed; the
 * caller then checks the member's open support requests again (holdrecheck.js), after the save.
 */
export function putHoldRight(tx, sid, admin, m, { payments, calls, society, now = Date.now() }) {
  const s = rules.holdSplit(m, { payments, calls, society, now });
  if (!s) return false;
  Object.assign(m, { onHold: s.onHold, holds: s.holds });
  log(sid, admin, 'Support hold date put right', rules.holdSplitText(m.bp, s), tx);
  return true;
}
/** 2.117.0: every payment of a member as it is in the caller's transaction (each one remembered, so one undone at the same moment makes the save run again). */
export async function paysInTx(tx, sid, bp) {
  const col = db().collection(`societies/${sid}/payments`), nos = (await col.where('bp', '==', bp).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data().no).filter(Boolean);
  return nos.length ? (await tx.getAll(...nos.map((no) => db().doc(`societies/${sid}/payments/${no}`)))).map((d) => d.data()).filter(Boolean) : [];
}

/** " · R55 paid before still counts towards L-0004" for the log (2.22.4), or nothing. */
const keptWords = (kept) => Object.entries(kept || {}).map(([id, v]) => ` · ${rand(v)} paid before still counts towards ${id}`).join('');

/* ---------------- 2.22.0: undo the robot's copies ("the robot prepares, a person approves in one tap") ---------------- */
/** At most this many payments in one press (one night's copies; the rest in a second press). */
export const COPIES_MAX = 50;

/**
 * 2.89.0 (the owner, 26 Dec 2026: "super admin can do it alone.. or two normal admins"): a copy is undone by TWO different full admins, as
 * in Approvals (undorules.js undoStep): the first press accepts it (kept on the suggestion, robotUndo.accepted, so Approvals shows it
 * too; nothing is undone), a different full admin's press undoes it. A super admin undoes it at once while "Super admin confirms alone"
 * is on (alone.js). Checked here for every caller, and again in the save, so there is no way round it by calling this directly.
 * Full admins (the same people who can use adminUndoPayment; never Claude, the robot): undo the confirmed payments Claude said are
 * copies (robotUndo, adminRobotSuggestUndo), each with the normal undo (undoPayment) and the suggestion's reason, as a double of
 * the payment it copies. The admin pressing the button is the one who undoes them. Each payment is done on its own, one after the
 * other: one that cannot be undone is reported and the others go on. Before each, in the same transaction: it still has a
 * suggestion not dismissed, it and the payment it copies are confirmed and the same member's (robotread.copyBlock).
 * (From 2.34.0 to 2.88.9 one full admin was enough.) The admin pressing the button may not accept or undo payments of their own membership. The robot itself is still refused (asAdmin without robot), here and in
 * adminUndoPayment.
 * dryRun: what each would change (undoDry, as adminUndoPayment's dry run), saving nothing; each with what this admin's press does (step)
 * and why it is blocked for them (notYou).
 * Returns { results: [{ no, ok, bp, copyOf, owes } (undone), { no, ok, accepted: true, bp, copyOf } (accepted only) or { no, ok: false, error }],
 * done (undone), accepted, failed }. expect { no: 'accept' | 'undo' } (optional): what the admin agreed to for each; one whose step is
 * another now (another admin accepted it, or the setting was switched) is left as it is and reported.
 */
export const adminUndoRobotCopies = onCall(async (req) => {
  const { sid, nos, dryRun, expect } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const list = copiesList(nos);
  const calls = await allCallsOf(sid);
  const boss = bossEmailOf(await robotFor(sid));
  const dry = await copiesDry(sid, society, list, calls, admin, boss);
  if (dryRun) return dry;
  // Accepted or undone now by this admin, each checked again in its own save (one of their own membership's payments is reported as not
  // done). Not while an undo from before 2.34.0 is still waiting for one of them (that one is approved in To do).
  const can = dry.results.filter((r) => r.ok);
  if (!can.length) return { ...dry, waiting: false };
  for (const r of can) {
    const busy = await waitingFixFor(sid, r.no);
    if (busy) fail(`Undoing ${r.no} is already waiting in Approvals, Confirm with one tap (${busy}). Untick it and press again, or deal with ${busy} first.`);
  }
  return undoCopies(sid, admin, society, list, { boss, expect: expect && typeof expect === 'object' ? expect : {},
    cannot: new Map(dry.results.filter((r) => !r.ok).map((r) => [r.no, r.error])) });
});
// 2.34.0: kept for undos of Claude's copies asked before 2.34.0. 2.89.0: a different full admin than the one who asked approves them
// (fixes.js approveBlock), so two people decided them already: no accept is needed.
registerFix('undoCopies', { label: "Undo Claude's copies", run: (sid, admin, society, d) => undoCopies(sid, admin, society, copiesList(d.nos), { two: true }) });

/** The ticked payment numbers, checked. */
function copiesList(nos) {
  const list = [...new Set(Array.isArray(nos) ? nos.map(String) : [])];
  if (!list.length) fail('Tick at least one payment.');
  if (list.length > COPIES_MAX) fail(`At most ${COPIES_MAX} at a time. Untick some and press again for the rest.`);
  if (!list.every((n) => /^P-\d{4,6}$/.test(n))) fail('Payment numbers look like P-0101.');
  return list;
}
const CHANGED = (no) => `${no} changed a moment ago: open the list again.`;
/** 2.89.1: is the suggestion (robotUndo) still what the admin agreed to: the same press, the same payment it copies, the same accept (or none)? */
const asAgreed = (want, u, step) => !!want && want.step === step && want.copyOf === (u && u.copyOf) && Number(want.acceptedAt || 0) === (rules.toMs(((u && u.accepted) || {}).at) || 0);
/** The email of the admin Claude works for (robot.js), or ''. */
const bossEmailOf = (boss) => String((boss && boss.email) || '').toLowerCase();
const allCallsOf = async (sid) => (await db().collection(`societies/${sid}/calls`).get()).docs.map((d) => ({ id: d.id, ...d.data() }));

/** What undoing each would change (undoDry, one after the other for the same member), saving nothing: { ok, results, done, failed }. */
async function copiesDry(sid, society, list, calls, admin, boss) {
  const chain = {}, results = [];
  for (const no of list) {
    try {
      const s = await openCopy(sid, no, (p) => undoStep(p, admin, boss));
      results.push({ ...(await undoDry(sid, society, no, { chain, calls })), copyOf: s.copyOf, acceptedAt: rules.toMs((s.accepted || {}).at) || 0, step: s.press.step, notYou: s.press.block });
    } catch (e) {
      results.push({ no, ok: false, error: String((e && e.message) || e).slice(0, 300) });
    }
  }
  return { ok: true, results, done: results.filter((r) => r.ok).map((r) => r.no), failed: results.filter((r) => !r.ok).map((r) => r.no) };
}

/**
 * Each on its own, by what this admin's press does (undorules.undoStep; boss: the email of the admin Claude works for): accepted (nothing
 * undone) or undone with the normal undo and the suggestion's reason. two (a fix asked before 2.34.0): two people decided it already.
 * expect: { [no]: { step, copyOf, acceptedAt } }, what the admin saw and agreed to: compared here and again in each save (2.89.1).
 */
export async function undoCopies(sid, admin, society, list, { boss = '', two = false, expect = {}, cannot = new Map() } = {}) {
  const calls = await allCallsOf(sid);
  const results = [];
  for (const no of list) {
    try {
      const s = await openCopy(sid, no, (p) => (two ? null : undoStep(p, admin, boss)));
      notOwnBp(admin, s.bp, `undoing ${no}`); // never for their own membership
      if (!two && s.press.block) fail(s.press.block);
      const want = two ? null : expect[no] || null;
      if (want && !asAgreed(want, s, s.press.step)) fail(CHANGED(no));
      // Never accepted when undoing it would be refused (as Approvals: the dry run first); undoing asks all of it again in its save.
      if (!two && s.press.step === 'accept' && cannot.has(no)) fail(cannot.get(no));
      if (!two && s.press.step === 'accept') { await acceptCopy(sid, admin, no, want || { step: 'accept', copyOf: s.copyOf }); results.push({ no, ok: true, accepted: true, bp: s.bp, copyOf: s.copyOf }); continue; }
      let alone = null;
      const oRef = db().doc(`societies/${sid}/payments/${s.copyOf}`);
      const check = async (tx, p) => {
        const s2 = p && p.robotUndo && !p.robotUndo.dismissed ? p.robotUndo : null;
        if (s2 && s2.copyOf !== s.copyOf) fail(CHANGED(no)); // 2.89.1: a copy of another payment now, not what was read
        const b = copyBlock(p, (await tx.get(oRef)).data(), s2, keptPair(await tx.get(pairRef(sid, no, s.copyOf))));
        if (b) fail(b);
        if (two) return;
        // 2.89.0: who undoes it, as this save reads it: taken back or suggested again meanwhile, it waits to be accepted again.
        const now = undoStep(p, admin, boss);
        if (now.block) fail(now.block);
        if (now.step !== 'undo' || (want && !asAgreed(want, s2, now.step))) fail(CHANGED(no));
        alone = now.alone ? aloneMark(admin) : null;
      };
      const r = await undoPayment(sid, admin, society, { no, reason: s.reason, pair: s.copyOf }, { check, calls, mark: () => alone });
      results.push({ no, ok: true, bp: s.bp, copyOf: s.copyOf, owes: r.owes, ...(alone ? { alone: true } : {}) });
    } catch (e) {
      results.push({ no, ok: false, error: String((e && e.message) || e).slice(0, 300) });
    }
  }
  const done = results.filter((r) => r.ok && !r.accepted).map((r) => r.no), accepted = results.filter((r) => r.accepted).map((r) => r.no), failed = results.filter((r) => !r.ok).map((r) => r.no);
  // Each accept has its own line (acceptCopy); this one is for a press that undid something, or could not.
  if (done.length || failed.length) await log(sid, admin, "Undid the robot's copies", `${done.length} of ${list.length - accepted.length} undone${done.length ? ': ' + done.join(', ') : ''}${failed.length ? ' · not undone: ' + failed.join(', ') : ''}`);
  return { ok: true, results, done, accepted, failed };
}

/**
 * Accept one of Claude's undo suggestions (2.87.0, step A in Approvals; 2.89.0: also the first press under Payments recorded twice): kept on
 * the suggestion, in a save, checked there (undorules.undoAcceptBlock, and that it is still a copy). Nothing is undone.
 * want (2.89.1): what the admin agreed to on To do (undoCopies' expect), compared in the save too.
 */
export async function acceptCopy(sid, admin, no, want = null) {
  const ref = db().doc(`societies/${sid}/payments/${no}`);
  await db().runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data(), s = (p && p.robotUndo) || {};
    const block = undoAcceptBlock(p, admin);
    if (block) fail(block);
    if (want && !asAgreed(want, s, 'accept')) fail(CHANGED(no));
    const b = copyBlock(p, (await tx.get(db().doc(`societies/${sid}/payments/${s.copyOf}`))).data(), s, keptPair(await tx.get(pairRef(sid, no, s.copyOf))));
    if (b) fail(b);
    tx.update(ref, { robotUndo: { ...s, accepted: { by: admin.name, byEmail: admin.email, at: new Date() } } });
    log(sid, admin, "Accepted Claude's undo suggestion", `${no} ${p.bp} ${rand(p.amount)}: a copy of ${s.copyOf}. ${admin.alone ? 'A super admin, or a different full admin,' : 'A different full admin'} confirms it`, tx);
  });
}

/** The record of what was decided about two payments, and whether it says both are real (then neither is ever undone as a copy). */
export const pairRef = (sid, a, b) => db().doc(`societies/${sid}/doubleChecks/${pairKey(a, b)}`);
export const keptPair = (snap) => !!snap.exists && snap.data().decision === 'both-real';

/** The open suggestion on a payment, checked (copyBlock) with the payment it copies; fails with why it cannot be undone. press(p): what
 * this admin's press does with it (undorules.undoStep), kept on the answer. */
async function openCopy(sid, no, press) {
  const p = (await db().doc(`societies/${sid}/payments/${no}`).get()).data();
  if (!p) fail('Payment not found.');
  const s = p.robotUndo;
  if (!s || !s.copyOf) fail(`${no} has no suggestion to undo it.`);
  if (s.dismissed) fail(`${s.dismissed.by || 'An admin'} dismissed the suggestion on ${no}.`);
  const b = copyBlock(p, (await db().doc(`societies/${sid}/payments/${s.copyOf}`).get()).data(), s, keptPair(await pairRef(sid, no, s.copyOf).get()));
  if (b) fail(b);
  return { ...s, bp: p.bp, press: press(p) };
}

/**
 * Full admins: dismiss Claude's suggestion to undo a payment, without undoing it (it is not a copy). The suggestion stays on the
 * payment with who dismissed it, so the robot cannot suggest it again (adminRobotSuggestUndo refuses). note: why, if they like.
 */
export const adminRobotUndoDismiss = onCall(async (req) => {
  const { sid, no, note } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^P-\d{4,6}$/.test(String(no || ''))) fail('Payment not found.');
  const why = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const ref = db().doc(`societies/${sid}/payments/${no}`);
  await db().runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data();
    if (!p) fail('Payment not found.');
    if (!p.robotUndo) fail(`${no} has no suggestion to dismiss.`);
    if (p.robotUndo.dismissed) fail(`${p.robotUndo.dismissed.by || 'An admin'} already dismissed the suggestion on ${no}.`);
    tx.update(ref, { robotUndo: { ...p.robotUndo, dismissed: { by: admin.name, email: admin.email, at: new Date(), note: why } } });
    log(sid, admin, "Dismissed the robot's suggestion", `${no} ${p.bp} ${rand(p.amount)}: not undone (Claude said it copies ${p.robotUndo.copyOf})${why ? ': ' + why : ''}`, tx);
  });
  return { ok: true, no };
});

/**
 * Full admins: change a member's credit (money paid ahead). Since 2.29.0 this only takes off credit added by mistake: money a member
 * paid ahead is recorded with "Record a payment" (paid in advance), so a second admin checks it and it goes into the money ledger.
 * Credit cannot be taken off to pay a contribution: credit pays open contributions by itself.
 * 2.55.1: taking credit off needs a second full admin again (fixes.js kind takeCredit): money paid ahead is members' money, often
 * from a payment the bank confirmed, and one person could take off up to R1,000 of it. dryRun: Check (what it would change, nothing
 * saved); otherwise it is sent for approval with why, and a different full admin approves it in To do > Needs your approval, and
 * only then is it made (takeCredit, every check made again). 2.34.0 to 2.55.0: one full admin made it at once. Never for the
 * admin's own membership (asking or approving).
 */
export const adminAddCredit = onCall(async (req) => {
  const { sid, bp, amount, reason, ref, dryRun } = req.data || {};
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
  if (Number(m.credit || 0) + amt < 0) fail(`${B} only has ${rand(Number(m.credit || 0))} credit, so ${rand(-amt)} cannot be taken off.`);
  const owed = (await openCallsOldestFirst(sid)).filter((c) => owesOpen(m, c, society));
  if (owed.length) fail(`Do not take credit off to pay ${owed.map((c) => c.id).join(', ')}: credit pays open contributions by itself. If ${B} has enough credit, it is paid at the next check (or tap "Check unpaid now" in Repair tools).`);
  notOwnBp(admin, B, 'a change to its credit'); // 2.29.0
  const dry = { bp: B, amount: -amt, credit: Number(m.credit || 0), after: ledger.cents(Number(m.credit || 0) + amt) };
  if (dryRun) return { ok: true, dry };
  const r = await askFix(sid, admin, { kind: 'takeCredit', data: { bp: B, amount: amt, reason: why, ref: reference }, key: B, bp: B, reason: why,
    summary: `${B}: take ${rand(-amt)} credit off (${rand(dry.credit)} now, ${rand(dry.after)} after)${reference ? ` (${reference})` : ''}` });
  return { ...r, dry };
});
registerFix('takeCredit', { label: 'Take credit off', run: (sid, admin, society, d) => takeCredit(sid, admin, society, d) });

/**
 * 2.55.1: take credit off once a different full admin approved it (adminAddCredit asked it). admin: the admin who asked, "approved by"
 * the second (fixes.js). Every check is made again on the member as saved; kept as a credit change (creditChanges/K-…, confirmed,
 * both admins named), a credit line and the log.
 */
async function takeCredit(sid, admin, society, { bp, amount, reason, ref }) {
  const amt = Math.round(Number(amount)), B = codes.normBp(bp), why = String(reason || '').slice(0, 120), reference = String(ref || '').slice(0, 40);
  if (!(amt <= -1 && amt >= -1000)) fail('Type an amount from R1 to R1000.');
  notOwnBp(admin, B, 'a change to its credit');
  const open = await openCallsOldestFirst(sid);
  const no = await nextNo(sid, 'nextCreditChange', 'K-');
  const kRef = db().doc(`societies/${sid}/creditChanges/${no}`);
  const credit = await withMember(sid, B, async (m2, tx) => {
    fixOnce(tx, sid, admin); // 2.55.13: taken off once, even when approving it is tried again (fixes.js)
    if (Number(m2.credit || 0) + amt < 0) fail(`${B} only has ${rand(Number(m2.credit || 0))} credit now, so ${rand(-amt)} cannot be taken off.`);
    if (open.some((c) => owesOpen(m2, c, society))) fail('This member owes an open contribution: credit pays it by itself, so it cannot be taken off now.');
    const at = new Date();
    tx.create(kRef, { no, bp: B, member: `${m2.name || ''} ${m2.surname || ''}`.trim(), amount: amt, reason: why, ref: reference || '',
      status: 'confirmed', recordedBy: admin.askedBy || admin.name, recordedByEmail: admin.email, at, decidedBy: admin.approvedBy || admin.name, decidedByEmail: admin.approvedByEmail || admin.email, decidedAt: at, twoAdmins: true });
    m2.credit = ledger.cents(Number(m2.credit || 0) + amt);
    rules.creditNote(m2, { amount: amt, reason: why, ref: reference || undefined, by: admin.name, at });
    log(sid, admin, 'Took credit off', `${no} ${B} ${rand(Math.abs(amt))}: ${why}${reference ? ' (' + reference + ')' : ''}`, tx);
    return m2.credit;
  });
  return { ok: true, no, done: true, credit };
}

/**
 * A full admin confirms a credit change asked before 2.34.0 (it is then made, and added credit pays open contributions at once) or
 * turns it down. 2.34.0: any full admin, the one who asked included (a different full admin before); never for their own membership.
 */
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
  if (decision === 'confirmed') notOwnBp(admin, first.bp, 'a change to its credit'); // 2.29.0
  const [open, waiting] = await Promise.all([openCallsOldestFirst(sid), waitingOf(sid, first.bp)]);
  const usedFor = await withMember(sid, first.bp, async (m, tx) => {
    const wasHeld = !!m.onHold;
    const k = (await tx.get(ref)).data();
    if (k.status !== 'to-check') fail('Another admin already dealt with this credit change.');
    tx.update(ref, { status: decision, decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: new Date(), note: why });
    if (decision !== 'confirmed') { log(sid, admin, 'Did not accept a credit change', `${no} ${k.bp} ${rand(k.amount)}: ${why}`, tx); return []; }
    if (k.amount < 0 && Number(m.credit || 0) + k.amount < 0) fail(`${k.bp} only has ${rand(Number(m.credit || 0))} credit now, so ${rand(-k.amount)} cannot be taken off.`);
    if (k.amount < 0 && open.some((c) => owesOpen(m, c, society))) fail('This member owes an open contribution: credit pays it by itself, so it cannot be taken off now.');
    m.credit = Number(m.credit || 0) + k.amount;
    rules.creditNote(m, { amount: k.amount, reason: k.reason, ref: k.ref || undefined, by: rules.sameAdmin(admin.email, k.recordedByEmail) ? admin.name : `${k.recordedBy}, confirmed by ${admin.name}`, at: new Date() });
    const paid = k.amount > 0 ? payOpenFromCredit(m, open, society, { why: 'credit', at: new Date(), ref: no }) : []; // a hold it ends is kept (2.23.0)
    if (wasHeld && rules.holdAgain(m, open, { society, waiting })) log(sid, admin, 'Support on hold', rules.holdAgainText(m), tx); // 2.55.2
    log(sid, admin, k.amount < 0 ? 'Took credit off' : 'Added credit', `${no} ${k.bp} ${rand(Math.abs(k.amount))}: ${k.reason}${k.ref ? ' (' + k.ref + ')' : ''}, asked by ${k.recordedBy}${paid.length ? ' · used for ' + paid.join(', ') : ''}`, tx);
    return paid;
  });
  return { ok: true, usedFor };
});

/**
 * Close a contribution. Before closing, credit pays it for members who have enough (as the hold check does). Every member who still
 * owes it is kept owing (decisions: { bp: 'keep' }, others: 'keep' for anyone not listed): it stays on their account
 * (member.arrears) with their hold, until they pay it. A member still inside extra time an admin gave them on it (rules.memberDue)
 * is not put on hold: the hold check does that once the extra time is over (arrears[callId].extraUntil).
 * 2.55.6 (the owner, December 2026): closing never removes anyone any more; "remove" is refused, also from an older page. To end a
 * membership a full admin uses "Mark as left" on the member's page. removedAtClose of contributions closed before stays as it is.
 */
export const adminCloseCall = onCall(async (req) => {
  const { sid, callId, decisions, others, reason } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (/^L-\d{4,6}$/.test(String(callId || ''))) await noWaitingFix(sid, 'closeRemove', callId);
  return closeRun(sid, admin, await closePlan(sid, society, { callId, decisions, others, reason }));
});
// One asked before 2.34.0 with removals can only be stopped, not done (closePlan refuses it).
registerFix('closeRemove', { label: 'Close a contribution and mark members who did not pay as left',
  run: async (sid, admin, society, d) => closeRun(sid, admin, await closePlan(sid, society, d)) });

/** Everything closing checks (and credit paid first, as the hold check does), saving nothing else; fails with why it cannot close. */
async function closePlan(sid, society, { callId, decisions, others }) {
  if (!/^L-\d{4,6}$/.test(String(callId || ''))) fail('Contribution not found.');
  const dec = decisions && typeof decisions === 'object' ? decisions : {};
  if (others === 'remove' || Object.values(dec).includes('remove')) fail('Closing a contribution no longer removes anyone: every member who has not paid is kept owing. Refresh the page and close it again.');
  const ref = db().doc(`societies/${sid}/calls/${callId}`);
  const c = (await ref.get()).data();
  if (!c) fail('Contribution not found.');
  if (c.open === false) fail(`${callId} is already closed.`);
  const amount = Number(c.amount || society.levy || 0);
  await applyCredit(sid, callId, amount, society, c);
  const members = (await db().collection(`societies/${sid}/members`).where('status', '==', 'active').limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  const owing = members.filter((m) => rules.owesAtClose(m, { ...c, id: callId }, society));
  const missing = owing.filter((m) => dec[m.bp] !== 'keep' && others !== 'keep');
  if (missing.length) fail(`These members have not paid ${callId} and will be kept owing. Look at them first, then close it: ${missing.slice(0, 12).map((m) => m.bp).join(', ')}${missing.length > 12 ? ` and ${missing.length - 12} more` : ''}.`);
  // 2.55.6: payments waiting for a check: one that reached the app in time keeps a member off hold (closeRun).
  const waiting = (await db().collection(`societies/${sid}/payments`).where('status', '==', 'to-check').limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  const openCalls = await openCallsOldestFirst(sid);
  const now = new Date(), dueMs = rules.callDue(c), call = { ...c, id: callId };
  // 2.27.2: each member's own due time (rules.memberDue): later than the contribution's when they were given extra time.
  const extraUntil = (m) => { const t = rules.memberDue(m, call); return t > dueMs && now.getTime() < t ? t : 0; };
  return { ref, c, callId, amount, owing, now, dueMs, call, extraUntil, society, waiting, openCalls };
}

/**
 * Close it, as planned (closePlan): each member who owes it is kept owing. 2.55.13 (the review of 23 December): the contribution is
 * closed in a transaction that reads it, and payments confirmed or undone read it in theirs (adminpay.js, callsInTx), so from then on
 * none of them works with it as open. A payment undone after the members were looked at, but before it closed, made a member owe it
 * again with nobody keeping them owing; so the members are looked at once more after it is closed, and anyone who owes it now is kept
 * owing too.
 */
async function closeRun(sid, admin, { ref, c, callId, amount, owing, now, dueMs, call, extraUntil, society, waiting, openCalls }) {
  const kept = [];
  const keep = async (m0) => {
    // 2.30.0: the list is filled after each member is saved, from what was saved: a transaction that runs again (another change at
    // the same moment) no longer adds the same member twice.
    const done = await withMember(sid, m0.bp, async (m) => {
      if (m.status !== 'active' || (m.calls || {})[callId]) return ''; // paid (or left) meanwhile: nothing to do
      if ((m.arrears || {})[callId]) return 'kept'; // 2.55.13: already kept owing (the second look)
      const extra = extraUntil(m); // this member's extra time on it, still running (0 when none)
      // 2.55.6: a payment that reached the app in time and waits for a check: no hold (as for an open contribution). extraUntil is
      // then their own due time, so a hold starts from there if it is not accepted or is not enough (rules.arrearsHold).
      const inTime = !extra && rules.paidInTime(m, call, waiting, openCalls, society), noHold = extra || (inTime ? rules.memberDue(m, call) : 0);
      m.arrears = { ...(m.arrears || {}), [callId]: { amount, person: c.person || '', openedAt: c.openedAt || null, due: dueMs ? new Date(dueMs) : null, closedAt: now, ...(noHold ? { extraUntil: new Date(noHold) } : {}) } };
      // On hold now only when their own due time has passed; inside extra time, the hold check puts them on hold once it is over.
      // 2.30.0: from their own due time (rules.holdStart), as the hold check does, not from the moment of closing.
      if (!m.onHold && dueMs && !noHold && now.getTime() >= rules.memberDue(m, call)) m.onHold = rules.holdStart(m, call, now.getTime(), society);
      return 'kept';
    });
    if (done === 'kept' && !kept.includes(m0.bp)) kept.push(m0.bp);
  };
  for (const m0 of owing) await keep(m0);
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    if (!cur || cur.open === false) fail(`${callId} is already closed.`);
    tx.update(ref, { open: false, closedAt: FieldValue.serverTimestamp(), closedBy: admin.name, keptOwing: kept, removedAtClose: [] });
  });
  // 2.55.13: the second look, now that it is closed.
  const again = (await db().collection(`societies/${sid}/members`).where('status', '==', 'active').limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data())
    .filter((m) => rules.owesAtClose(m, call, society) && !(m.arrears || {})[callId]);
  const late = [];
  for (const m0 of again) { const had = kept.length; await keep(m0); if (kept.length > had) late.push(m0.bp); }
  if (late.length) await ref.update({ keptOwing: kept });
  await log(sid, admin, 'Closed contribution', `${callId}${kept.length ? ` · ${kept.length} kept owing` : ''}${late.length ? ` (${late.join(', ')} owed it again while it was being closed)` : ''}`);
  return { ok: true, kept, removed: [] };
}

/* ---------------- 2.22.4: count a member's part payments again ---------------- */
/** What the admin saw in the check, to compare with what saving would change: "L-0004:0>55". */
const changesKey = (changes) => (changes || []).map((c) => `${c.id}:${c.was}>${c.now}`).join(',');

/**
 * Full admins (not Claude, the robot): a repair for a member whose part payments are wrong, for example after an undo before 2.22.4
 * that lost an earlier part payment. Her part payments towards contributions she has not paid are counted again from her confirmed
 * payments (rules.partsFromPayments); nothing else on her record changes (contributions, credit, holds, the joining fee). One full
 * admin is enough: it only puts her record back in line with payments that two admins already checked, and it is logged.
 * dryRun: what would change, saving nothing; the admin sees it first. Saving sends seen (the check's changes, as changesKey) and is
 * refused if anything changed since. Credit she has pays what is still to pay at the next check (or "Check unpaid now").
 */
export const adminRecountParts = onCall(async (req) => {
  const { sid, bp, dryRun, seen } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const B = codes.normBp(bp);
  if (!B) fail('Type the member number, for example BP-0101.');
  const calls = (await db().collection(`societies/${sid}/calls`).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const refs = (await db().collection(`societies/${sid}/payments`).where('bp', '==', B).limit(ledger.LEDGER_MAX).get()).docs
    .map((d) => db().doc(`societies/${sid}/payments/${d.data().no || d.id}`));
  if (dryRun) {
    const m = (await db().doc(`societies/${sid}/members/${B}`).get()).data();
    if (!m) fail('Member not found.');
    const pays = await Promise.all(refs.map(async (r) => (await r.get()).data()));
    const k = rules.partsFromPayments(m, pays, calls, society.levy);
    return { ok: true, bp: B, changes: k.changes, unsure: k.unsure, seen: changesKey(k.changes) };
  }
  const out = await withMember(sid, B, async (m, tx) => {
    const pays = await Promise.all(refs.map(async (r) => (await tx.get(r)).data()));
    const k = rules.partsFromPayments(m, pays, calls, society.levy);
    if (changesKey(k.changes) !== String(seen ?? '')) fail('Something changed since you checked. Check again.');
    if (!k.changes.length) return k;
    if (Object.keys(k.part).length) m.part = k.part; else delete m.part;
    log(sid, admin, 'Part payments counted again', `${B}: ${k.changes.map((c) => `${c.id} ${rand(c.was)} → ${rand(c.now)} (from ${c.from})`).join('; ')}`, tx);
    return k;
  });
  return { ok: true, bp: B, changes: out.changes, unsure: out.unsure };
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.31.0, the checks and controls release: risky fixes need a second full admin (the owner's decision of 19 December 2026).
// The same steps as a credit change or a cellphone change (admindoubles adminAddCredit, admincells.js): the admin who asks gives a
// reason and nothing changes; a different full admin approves it in To do > Needs your approval, and only then is the fix made. The admin
// who asked can never approve it, Claude (the robot) can do neither, and with only the owner and one other full admin the other one
// approves. Fixes already made before 2.31.0 are not touched.
//   societies/{sid}/fixes/{F-0001}   { no, kind, label, data, summary, reason, bp?, bps? (a fix about several members), key, status: to-check | running | done | rejected,
//                                      askedBy, askedByEmail, askedSuper, at, decidedBy, decidedByEmail, decidedAt, note, result, lastTry }
// The kinds (each module registers how its own fix is made, registerFix, so this file needs none of them):
//   undoPayment (admindoubles)   undoCopies (admindoubles)   closeRemove (admindoubles)   memberLeft (adminmembers)
//   paidDate, moveLine, fixProof, askedDay, waitFrom, wait3From (adminsuper)   overBanked (payout: pay a family more than the bank has shown)
//   restorePayment (adminrestore, 2.37.0: a payment undone by mistake as a copy of another is confirmed again)
//   usedLine (adminusedline, 2.38.0: a one-time repair, the "Used for L-…" credit line missing for a contribution paid from credit)
//   holdChain (adminholdchain, 2.39.1: a one-time repair, the support holds after a restore checked again with all the member's payments)
//   bankRepair (adminbankrepair, 2.40.0: bank lines moved one by one, and payments undone as the same money, from Claude's suggestions)
//   bookOut (adminmoneyout, 2.41.0: money out from the bank statement booked in the ledger: costs, bank charges, a bank fee on a payout)
//   takeCredit (admindoubles, 2.55.1: credit taken off a member, added by mistake; one full admin did it at once from 2.34.0)
//   earlyHelp, earlyBack (early.js, 2.55.8: part of a payment kept for Help to finish, and given back to money paid ahead)
//   earlyMore (earlymore.js, 2.110.0: what is left over of early help added to the help members gave a family; a super admin asks)
//   moveHelp (movehelp.js, 2.118.0: a small part of the help members gave one family moved to another; a super admin asks)
//   finalEarly (finalearly.js, 2.120.0: a request closed as paid at what the family already received; a super admin asks; never alone)
//   tieLines (adminbankgap, 2.56.0: likely bank line ties asked at once in Bank vs app; a tie is a note, no money moves)
//   kinTakeover, kinUndo (kin.js: the next of kin becomes the main member after a death, and putting that back)
//   leftUndo (leftundo.js: a member marked as left by mistake, undone as if they never left)
//   otherCorrect (adminbankfix, 2.58.0: money out in the ledger with no bank line, recorded twice or with the wrong amount, put right
//   with a new ledger entry from Bank vs app; the first entry stays)
//   stopCall (callstop.js, 2.76.0: a wrongly approved request stopped before the family is paid; what members paid becomes money paid ahead)
//   untieHand (adminbanktools, 2.85.0, the security review of #331: a bank line untied from money added by hand; a super admin asks; no
//   30-day limit, as a put-back has; no money moves)
//   joinHand (adminhandjoin, 2.109.0: a bank line joined to money added by hand, picked by a super admin; no money moves)
//   reversePayment (adminreverse, 2.104.0: a payment the usual undo leaves to be done by hand, taken back with everything it paid)
//   undoOther (adminotherundo, 2.91.1: confirmed other money (M-…) undone; a new ledger entry takes it back out, the record stays)
//   closeMonth, reopenMonth (adminclosemonth, 2.107.0: a balanced statement closed, and opened again; a super admin asks; never alone)
// 2.34.0 (the owner's trim of 19 December 2026, "tedious for a small team"): only the TWO_ADMIN_FIXES kinds (and cellphone changes,
// admincells.js) still need a second full admin. The others are made at once by the one full admin who does them, with a reason, logged as before; a fix of
// those kinds already waiting when 2.34.0 went live may be approved by any full admin, the one who asked included, so none is stuck.
// 2.89.0 (the owner, 26 Dec 2026): while "Super admin confirms alone" is on (alone.js), a super admin may approve a fix they asked for
// themselves: still two steps (ask, then approve), with every check, the F- number and the log. Never the kinds in ALONE_NOT.fixes.
// What a fix needs (files, the reason) is checked and saved when it is asked, and everything is checked again when it is approved:
// if anything changed meanwhile, approving fails with why and the fix stays waiting, so the approver can turn it down.
import * as rules from './rules.js';
import { onCall, fail, db } from './core.js';
import { asAdmin, log, nextNo, notOwnBp } from './adminauth.js';
import { isAlone, aloneFix, aloneMark, ownBps, ALONE_WORDS } from './alone.js'; // 2.89.0: a super admin confirms alone while the setting is on
import { confirmFixBlock } from './confirmby.js'; // 2.103.0
import { LINE_FIXES, askedClosed } from './closemonth.js'; // 2.107.0: a closed month

/** How each kind is made: { label, run(sid, admin, society, data) => result }. Filled in by the modules that own them. */
const KINDS = new Map();
export function registerFix(kind, def) { KINDS.set(kind, def); }
export const fixKinds = () => [...KINDS.keys()];
/** A fix asked more than this long ago is not approved: ask again, so the second admin looks at the records as they are now. */
export const FIX_DAYS = 7;
/**
 * A fix being made that has not finished after this long (the server stopped) can be made again, but only when a full admin taps
 * "Run again" (2.55.13): before, any approval after 2 minutes made it again, so a fix whose money had already moved could move it twice.
 */
export const RUNNING_MS = 2 * 60e3;
const fixRef = (sid, no) => db().doc(`societies/${sid}/fixes/${no}`);
/** 2.55.13: one small record per fix that was made (fixOnce), saved in the same transaction as what the fix changes. */
const onceRef = (sid, no) => db().doc(`societies/${sid}/fixRuns/${no}`);
const ONCE_GONE = /(?:already exists|Already exists):?\s*\S*\/fixRuns\/(F-\d{4,6})/;

/**
 * 2.55.13 (the review of 23 December): a fix changes money once, whatever happens to the server. A fix kind that moves money calls this
 * in the transaction that makes its change (after its reads): it creates societies/{sid}/fixRuns/{F-…} there, so if the fix is made
 * again (the server stopped before it was marked done, and an admin tapped Run again) that transaction fails and nothing moves twice;
 * adminFixDecide then marks the fix done. admin: the doer adminFixDecide gives the fix (admin.fix: its number); outside a fix it does
 * nothing.
 */
export function fixOnce(tx, sid, admin) {
  if (!admin || !/^F-\d{4,6}$/.test(String(admin.fix || ''))) return;
  tx.create(onceRef(sid, admin.fix), { no: admin.fix, by: String(admin.name || '').slice(0, 80), at: new Date() });
}
/**
 * 2.34.0: the only fixes that still wait for a different full admin: undoing a confirmed payment (Claude's copies are one admin
 * again), paying a family more than the bank has shown, moving a bank line to another payment, back-dating the day a person was
 * asked for, and changing or clearing the start of the waiting period. 2.37.0: and restoring a payment undone by mistake as a copy
 * (money counts again, and holds change). 2.38.0: and the one-time repair of a missing "Used for" credit line (the money records
 * change for many members at once). 2.39.1: and the one-time repair of holds after a restore (holds change: what stops a death).
 * 2.40.0: and the bulk bank line repair (bank lines move and payments are undone, many at once). 2.41.0: and money out from the bank
 * statement booked in the ledger (bookOut: the fund's money changes). 2.55.1: and taking credit off a member (takeCredit,
 * admindoubles adminAddCredit: money paid ahead is members' money). 2.55.8: and early help for Help to finish (early.js: earlyHelp keeps
 * part of a payment for families, earlyBack gives it back to money paid ahead; members' money moved by admins, not by the member).
 * 2.56.0: and many likely bank line ties at once (tieLines, adminbankgap.js: one admin ticks Tie all, a different full admin approves).
 * And the next of kin taking over a membership after the main member died, or putting that back (kin.js: who signs in changes).
 * 2.58.0: and correcting money out that is not in the bank (otherCorrect, adminbankfix.js: the fund's money changes).
 * 2.76.0: and stopping a wrongly approved request before the first money is paid to the family (stopCall, callstop.js).
 * 2.85.0: and untying a bank line from money added by hand (untieHand, adminbanktools.js: the line can then be recorded as new money).
 * 2.109.0: and joining a bank line to money added by hand (joinHand, adminhandjoin.js: the line is then never recorded as new money).
 * 2.110.0: and adding left-over early help to what members gave a family (earlyMore, earlymore.js: members' money, as earlyHelp).
 * 2.118.0: and moving help members gave one family to another (moveHelp, movehelp.js: members' money, as earlyMore).
 * 2.120.0: and closing a request at a family's final early payment (finalEarly, finalearly.js), always by two people (alone.js ALONE_NOT).
 * 2.91.1: and undoing confirmed other money (undoOther, adminotherundo.js: the fund's money changes).
 * 2.101.0: and a joining fees group (joinFees, adminjoinfees.js: deposits and joining fees kept together, records only, like a tie).
 * 2.104.0: and reversing a payment (reversePayment, adminreverse.js: money and what it paid, as undoPayment).
 * 2.107.0: and closing a month and re-opening it (closeMonth, reopenMonth, adminclosemonth.js), always by two people (alone.js ALONE_NOT).
 * With a cellphone change (admincells.js, its own list) these are the only things that still
 * need a second admin. The admin site keeps the same list (web/admin/adminnav.js); a unit test checks.
 */
export const TWO_ADMIN_FIXES = Object.freeze(['undoPayment', 'undoClosedPayment', 'reversePayment', 'overBanked', 'moveLine', 'askedDay', 'waitFrom', 'wait3From', 'restorePayment', 'usedLine', 'holdChain', 'bankRepair', 'bookOut', 'takeCredit', 'earlyHelp', 'earlyBack', 'earlyMore', 'moveHelp', 'finalEarly', 'tieLines', 'kinTakeover', 'kinUndo', 'leftUndo', 'otherCorrect', 'tieBatch', 'stopCall', 'untieHand', 'joinHand', 'undoOther', 'joinFees', 'closeMonth', 'reopenMonth']);
export const needsSecond = (kind) => TWO_ADMIN_FIXES.includes(kind);
const clean = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);

/** The reason every fix needs (kept on the fix and in the log). */
export function fixReason(v) {
  const w = clean(v, 160);
  if (w.length < 3) fail('Say why (it is kept in the log).');
  return w;
}

/**
 * Ask for a fix: nothing changes until a different full admin approves it. kind: one of the registered kinds. data: what the fix
 * needs (plain values and saved file paths only). key: what it is about (a payment, a member), so the same fix is not asked twice
 * while one waits. summary: one line for To do and the log (numbers only, never a name). Returns { ok, waiting, no, note }.
 */
export async function askFix(sid, admin, { kind, data, key, summary, reason, bp = '', bps = [] }) {
  const def = KINDS.get(kind);
  if (!def) fail('Unknown fix.');
  if (!needsSecond(kind)) fail('This no longer needs a second admin: one full admin does it.');
  if (!admin || admin.robot) fail('Claude (the robot) cannot do this. A person must do it in the app.');
  const why = fixReason(reason);
  if (LINE_FIXES.includes(kind)) await askedClosed(sid, data); // 2.107.0: nothing is asked that a closed month would refuse
  const k = `${kind}:${String(key || '')}`;
  const waiting = (await db().collection(`societies/${sid}/fixes`).where('key', '==', k).limit(20).get()).docs.map((d) => d.data())
    .filter((f) => f.status === 'to-check' || f.status === 'running');
  // 2.88.2: a repeat says who asked (the owner, 25 Dec 2026: "Already done by X, waiting for a second admin", never a second ask).
  if (waiting.length) {
    const w = waiting[0], you = admin && w.askedByEmail && w.askedByEmail === admin.email;
    fail(`This is already waiting for a second admin (To do, Needs your approval, ${w.no}), asked by ${you ? 'you' : w.askedBy || 'an admin'}. ${you ? 'A different full admin approves or turns it down.' : 'Approve or turn that one down first.'}`);
  }
  const no = await nextNo(sid, 'nextFix', 'F-');
  await db().runTransaction(async (tx) => tx.create(fixRef(sid, no), { no, kind, label: def.label, data: data || {}, key: k, summary: clean(summary, 300), reason: why, ...(bp ? { bp } : {}), ...(bps.length ? { bps: [...new Set(bps)].slice(0, 100) } : {}),
    status: 'to-check', askedBy: admin.name, askedByEmail: admin.email, askedSuper: !!admin.super, ...(admin.bp ? { askedBp: admin.bp } : {}), ...((admin.hadBp || []).length ? { askedHadBp: admin.hadBp } : {}), at: new Date() }));
  await log(sid, admin, 'Asked a second admin', `${no} ${def.label}: ${clean(summary, 200)}. Why: ${why}. Waiting for a different full admin`);
  if (isAlone(admin) && aloneFix(kind)) return { ok: true, waiting: true, no, note: `Asked (${no}). Approve it in To do, Needs your approval. Nothing has changed yet.` }; // 2.89.0
  return { ok: true, waiting: true, no, note: `Sent to a second admin: a different full admin approves it in To do, Needs your approval (${no}). Nothing has changed yet.` };
}

/**
 * 2.34.0: the number of a fix of this kind about key that is still waiting from before 2.34.0, or ''. The one-admin actions refuse
 * while one waits and point at it, so the same change is never made twice: any full admin approves it in To do with one tap.
 */
export async function waitingFix(sid, kind, key) {
  const k = `${kind}:${String(key || '')}`;
  const f = (await db().collection(`societies/${sid}/fixes`).where('key', '==', k).limit(20).get()).docs.map((d) => d.data())
    .find((x) => x.status === 'to-check' || x.status === 'running');
  return f ? f.no : '';
}
/** Fail when a fix of this kind about key waits from before 2.34.0 (waitingFix). */
export async function noWaitingFix(sid, kind, key) {
  const no = await waitingFix(sid, kind, key);
  if (no) fail(`This was already asked before and is waiting in Approvals, Confirm with one tap (${no}). Any full admin can approve it there with one tap, or turn it down.`);
}

/** The number of a fix still waiting that would undo payment no (alone or with Claude's copies), or ''. */
export async function waitingFixFor(sid, no) {
  const open = (await db().collection(`societies/${sid}/fixes`).where('status', 'in', ['to-check', 'running']).limit(500).get()).docs.map((d) => d.data());
  const f = open.find((x) => x && x.data && ((['undoPayment', 'undoClosedPayment', 'reversePayment'].includes(x.kind) && x.data.no === no) || (x.kind === 'undoCopies' && (x.data.nos || []).includes(no))));
  return f ? f.no : '';
}

/**
 * Who makes the fix when it is approved: the admin who asked (their email, so every rule about who did what still applies to
 * them), named with the admin who approved it ("Admin A, approved by Admin B") on the records and in the log. approverBps (2.110.0): the
 * approver's own membership, for a fix about many members (earlyMore), which leaves that one out.
 */
const doer = (f, approver) => ({ ...(rules.sameAdmin(approver.email, f.askedByEmail)
  // 2.34.0: a one-admin fix from before 2.34.0 approved by the admin who asked is simply theirs.
  ? { email: f.askedByEmail, name: String(f.askedBy || approver.name).slice(0, 80), role: 'full', super: !!f.askedSuper, bp: f.askedBp || '', askedBy: f.askedBy, approvedBy: approver.name, approvedByEmail: approver.email }
  : { email: f.askedByEmail, name: `${f.askedBy}, approved by ${approver.name}`.slice(0, 80), role: 'full', super: !!f.askedSuper,
    bp: f.askedBp || '', askedBy: f.askedBy, approvedBy: approver.name, approvedByEmail: approver.email }), ...(f.askedHadBp ? { hadBp: f.askedHadBp } : {}), approverBps: ownBps(approver), fix: f.no }); // fix: for fixOnce (2.55.13)

/** Did this admin ask for this fix, and does it need a different admin? */
const ownAsk = (f, admin) => (needsSecond(f.kind) || f.kind === 'undoCopies') && rules.sameAdmin(admin.email, f.askedByEmail);

/**
 * Why this admin may not approve this fix now, or ''. again (2.55.13): the admin tapped "Run again" on a fix that stopped while it was
 * being made; without it such a fix is never made a second time by an ordinary approval.
 * 2.89.0: a super admin who confirms alone (admin.alone) approves their own ask too, except the kinds that always need two people
 * (alone.js ALONE_NOT.fixes). An undo of Claude's copies asked before 2.34.0 needs a different admin again, as those undos do now.
 */
export function approveBlock(f, admin, now = Date.now(), again = false) {
  if (!f) return 'Fix not found.';
  if (f.status === 'done' || f.status === 'rejected') return 'Another admin already dealt with this.';
  if (f.status === 'running' && now - (rules.toMs(f.runAt) || 0) < RUNNING_MS) return 'Another admin is approving this right now.';
  if (f.status === 'running' && !again) return `This stopped while ${f.runBy || 'an admin'} was making it. Look at the activity log and the records first: if it was made, choose Not accepted; if it was not, choose Run again.`;
  // 2.34.0: only the five kinds that still need a second admin keep the asker out; the others any full admin approves.
  if (ownAsk(f, admin) && !(isAlone(admin) && aloneFix(f.kind))) return 'You asked for this yourself. A different full admin must approve it.';
  return '';
}

/**
 * A different full admin approves a fix (it is then made, as the admin who asked, "approved by" this admin) or turns it down
 * (with a reason). Never the admin who asked (2.34.0: for the five TWO_ADMIN_FIXES kinds; a one-admin fix from before 2.34.0 any
 * full admin approves), never for their own membership, never Claude. Returns { ok, no, done, result } with
 * the fix's own answer as result.
 */
export const adminFixDecide = onCall(async (req) => {
  const { sid, no, decision, note, again } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!['confirmed', 'rejected'].includes(decision)) fail('Choose Approve or Not accepted.');
  if (!/^F-\d{4,6}$/.test(String(no || ''))) fail('Unknown fix.');
  const why = clean(note, 160);
  if (decision === 'rejected' && why.length < 3) fail('Say why it is not accepted.');
  const ref = fixRef(sid, no);
  const first = (await ref.get()).data();
  if (!first) fail('Fix not found.');
  // 2.103.0: a fix that makes a payment confirmed again (a restore) follows "Who confirms payments" too (confirmby.js). Other fixes do not.
  if (decision === 'confirmed') { const only = confirmFixBlock(society, admin, first.kind); if (only) fail(only); }
  if (decision === 'confirmed') for (const b of [first.bp, ...(first.bps || [])].filter(Boolean)) notOwnBp(admin, b, 'this fix');
  const def = KINDS.get(first.kind);
  if (decision === 'confirmed' && !def) fail('This fix can no longer be made. Turn it down and ask again.');
  // 2.107.0: asked before the month was closed: refused before it is started (the store's guard would refuse the saves all the same).
  if (decision === 'confirmed' && LINE_FIXES.includes(first.kind)) await askedClosed(sid, first.data);
  // Claim it (or turn it down) in a transaction, so two admins pressing at once make it once.
  const f = await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    // 2.55.13: Not accepted is always possible for a fix that stopped while it was being made (the admin found it was made).
    const block = approveBlock(cur, admin, Date.now(), again === true || decision === 'rejected');
    if (block) fail(block);
    if (decision === 'rejected') {
      tx.update(ref, { status: 'rejected', decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: new Date(), note: why });
      log(sid, admin, 'Did not accept a fix', `${no} ${cur.label}: ${cur.summary}. Asked by ${cur.askedBy}. Why not: ${why}`, tx);
      return cur;
    }
    if (Date.now() - (rules.toMs(cur.at) || 0) > FIX_DAYS * 864e5) fail(`This was asked more than ${FIX_DAYS} days ago. Turn it down; the admin who asked can ask again if it is still needed.`);
    tx.update(ref, { status: 'running', runBy: admin.name, runByEmail: admin.email, runAt: new Date(), ...(cur.status === 'running' ? { runAgain: { by: admin.name, byEmail: admin.email, at: new Date(), was: cur.runBy || '' } } : {}) });
    return cur;
  });
  if (decision === 'rejected') return { ok: true, no, done: false };
  // 2.89.0: confirmed alone: their own ask, a rule Approvals lifted (req.aloneVia, set by adminapprovals.js only, never by a page) or one
  // the fix itself lifted (who.aloneUsed, adminmoneyout.js: they suggested what it books).
  const who = { ...doer(f, admin), ...(isAlone(admin) && aloneFix(f.kind) ? { approverAlone: true } : {}) };
  const alone = () => (who.approverAlone && (ownAsk(f, admin) || req.aloneVia === true || who.aloneUsed) ? aloneMark(admin) : null);
  let result;
  try {
    result = await def.run(sid, who, society, f.data || {});
  } catch (e) {
    // 2.55.13: the fix was already made (its fixOnce record is there): nothing moved again; it is marked done.
    const made = ONCE_GONE.exec(String((e && e.message) || ''));
    if (made && made[1] === no) {
      await ref.update({ status: 'done', decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: new Date(), result: { already: true }, ...(alone() ? { alone: alone() } : {}) });
      await log(sid, admin, 'Approved a fix', `${no} ${f.label}: ${f.summary}. It had already been made before the server stopped; nothing was made again${alone() ? ` · ${ALONE_WORDS}` : ''}`);
      return { ok: true, no, done: true, result: { already: true } };
    }
    // Nothing was made: the fix waits again, with why, so the approver can turn it down.
    const msg = String((e && e.message) || e).slice(0, 300);
    await ref.update({ status: 'to-check', lastTry: { by: admin.name, byEmail: admin.email, at: new Date(), error: msg } }).catch(() => {});
    throw e;
  }
  await ref.update({ status: 'done', decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: new Date(), result: small(result), ...(alone() ? { alone: alone() } : {}) });
  await log(sid, admin, 'Approved a fix', `${no} ${f.label}: ${f.summary}. Asked by ${f.askedBy}. Why: ${f.reason}${alone() ? ` · ${ALONE_WORDS}` : ''}`);
  return { ok: true, no, done: true, result };
});

/** What the fix answered, kept on the fix: plain values only, cut short (never a file). */
function small(x) {
  try { const s = JSON.stringify(x === undefined ? null : x); return s.length > 2000 ? { cut: true } : JSON.parse(s); } catch { return null; }
}

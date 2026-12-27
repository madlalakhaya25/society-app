// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.102.0: an admin links a slip that came in as its own payment to the payment already recorded from the bank (linkslip.js says why). The
// slip's payment is closed quietly (status 'withdrawn', as withdraw.js) and its slip moves to the recorded one, in one save.
import { onCall, fail, db } from './core.js';
import { asAdmin, withMember, log, notOwnBp } from './adminauth.js';
import * as rules from './rules.js';
import { PAY_NO, payRef, state, inFix, slipFields } from './linkslip.js';
import { isSlip, wantsSlip, sameAmount, slipFits } from './slipmatch.js';
import { bankUndo, recordsOf } from './withdraw.js';
import { everDecided, goneBlock } from './banktools.js';
import { rand } from './fmt.js';

/** Why the slip of payment from cannot be moved to the recorded payment to ('' when it can). As a waiting copy is removed (banktools.js). */
export function linkStop(from, to) {
  if (!from || !to || from.no === to.no) return 'Payment not found.';
  if (from.bp !== to.bp) return `${from.no} and ${to.no} are of two different members.`;
  if (!rules.LIVE.includes(to.status)) return `${to.no} no longer counts (${to.status}). Decide ${from.no} on its own.`;
  if (from.status === 'withdrawn') return `${from.no} is closed already.`;
  if (from.status !== 'to-check') return `${from.no} is ${from.status}. Only the slip of a payment still waiting for its first check can be moved.${from.status === 'confirmed' ? ' If both counted the same money, undo one of them first.' : ''}`;
  if (everDecided(from) || from.applied) return `${from.no} was decided before and sent back to check. Decide it on its own.`;
  if (!isSlip(from) || !from.file) return `${from.no} has no slip to move.`;
  if (from.early || from.earlyDone || from.pot || rules.helpsOf(from).length) return `${from.no} also gives help or money for the boost pot, so it cannot be closed here. Decide it on its own.`;
  if (!wantsSlip(to)) return `${to.no} ${to.file || to.driveUrl || to.archived ? 'has a slip already' : 'was not recorded from the bank statement'}. A slip is only moved to a payment recorded from the bank with no slip.`;
  if (!sameAmount(to, from)) return `${from.no} is ${rand(from.amount)} and ${to.no} is ${rand(to.amount)}. They must be the same amount.`;
  if (!slipFits(to, from) && !rules.possibleDoubles(to, [from]).length) return `${from.no} and ${to.no} are more than 3 days apart.`;
  return '';
}

/**
 * "Same payment: link the slip to P-0101" (To do, Possible doubles). Any one full admin, a person, as Reject: nothing is confirmed by it, and
 * the recorded payment keeps its own checks (a waiting one still needs a different admin). { no (the slip's payment), to } -> { ok }.
 */
export const adminLinkSlip = onCall(async (req) => {
  const { sid, no, to } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (![no, to].every((x) => PAY_NO.test(String(x || '')))) fail('Payment not found.');
  const p0 = (await payRef(sid, no).get()).data();
  if (!p0) fail('Payment not found.');
  notOwnBp(admin, p0.bp, 'its payments', 'link');
  await withMember(sid, p0.bp, async (member, tx) => {
    const [a, b] = await tx.getAll(payRef(sid, no), payRef(sid, to)), from = a.data(), rec = b.data(), now = Date.now();
    const stop = linkStop(from, rec);
    if (stop) fail(stop);
    if (from.bp !== p0.bp) fail(`${no} was moved to another member meanwhile. Open it again.`);
    for (const p of [from, rec]) { const held = rules.claimBlock(admin.email, p, now); if (held) fail(`${p.no}: ${held}`); }
    const r = await recordsOf(sid, tx, from), plan = bankUndo(no, r.facts);
    if (plan.stop) fail(plan.stop);
    if (plan.drop.length || plan.reopen.length || plan.untie.length) fail(`${no} has a bank line of its own, so it is not the same payment as ${to}.`);
    if (inFix(to, r.facts.fixes)) fail(`A fix waiting for a second admin names ${to}. Decide that first.`);
    // The time a payment reached the app decides when a hold ends (rules.holdEndAt). The recorded one keeps its own time, so a slip that
    // came first is never closed while that could cost the member days of support.
    if (member.onHold && rec.status === 'to-check' && rules.whenMs(from.receivedAt) < rules.whenMs(rec.receivedAt))
      fail(`${from.bp} is on hold and ${no} reached the app first, so support comes back from ${no}. Confirm ${no}, and ask the admin who recorded ${to} to take it out: Reject, then "I recorded this by mistake".`);
    const requests = (await db().collection(`societies/${sid}/requests`).where('bp', '==', from.bp).limit(50).get()).docs.map((d) => d.data());
    const gone = goneBlock(member, from, { waiting: [...r.waiting, from], openCalls: r.openCalls, society, requests, now });
    if (gone) fail(`Not linked: ${gone}. Decide ${no} on its own.`);
    const at = new Date(), who = from.buddy ? `a buddy (${from.buddy})` : from.recordedByName || 'the member';
    for (const k of plan.unsuggest) tx.update(db().doc(`societies/${sid}/bankLines/${k}`), { suggest: null });
    tx.update(payRef(sid, no), { status: 'withdrawn', checking: null, held: null,
      withdrawn: { by: admin.name, byEmail: admin.email, at, why: `The same payment as ${to}: its slip is on ${to} now`, linkedTo: to, ...(plan.unsuggest.length ? { unsuggested: plan.unsuggest } : {}) } });
    const up = slipFields(rec, from, { from: no, by: admin.name, byEmail: admin.email, at, sentBy: who, sentAt: from.receivedAt || null });
    const swapped = !!up.bankPicture;
    for (const k of ['proofRead', 'robotRead']) if (from[k] && (!rec[k] || swapped)) up[k] = from[k]; // what was read on the slip goes with it
    if (rec.status === 'to-check') {
      // Still waiting: who made the member's pay link never confirms the slip sent with it (claim.js), and it is no longer held for this pair.
      if (from.payLinkBy) up.payLinkBy = from.payLinkBy;
      const pairs = ((rec.held || {}).pairs || []).filter((x) => x !== no);
      if (rec.held) up.held = pairs.length ? { ...rec.held, pairs } : null;
      up.doubles = (rec.doubles || []).filter((x) => x && x.no !== no);
      up.checks = [String(rec.checks || '').split('; ').filter((x) => !(new RegExp(`\\b${no}\\b`).test(x) && /^(?:Held|Possible double)/.test(x))).join('; '), `The slip of ${no} (sent by ${who}) was linked by ${admin.name}`].filter(Boolean).join('; ');
    }
    tx.update(payRef(sid, to), up);
    const key = rules.pairKey(no, to);
    tx.set(db().doc(`societies/${sid}/doubleChecks/${key}`), { key, pair: [no, to].sort(), bp: from.bp, member: from.member || '', decision: 'linked', linked: { from: no, to }, by: admin.name, byEmail: admin.email, at }, { merge: true });
    log(sid, admin, 'Linked a slip to a recorded payment', `${no} ${from.bp} ${rand(from.amount)} is the same payment as ${to} (${state(rec)}): the slip is on ${to} now, ${no} is closed and not counted`, tx);
  });
  return { ok: true };
});

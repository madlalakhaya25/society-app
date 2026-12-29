// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.120.0, "Final early payment" (the owner's decision of 29 December 2026). A family that was paid a part early took that as its last payment, by
// its own choice, as agreed with the members. Its request is closed as paid at what it already received. No money moves here: no bank payment and no
// new ledger entry (each part has its own), and nothing is held back.
//   Who     a super admin asks, with why and how the family was told; a different full admin approves (fixes.js kind finalEarly). Always two people,
//           also while "Super admin confirms alone" is on (alone.js: a family's money stays with two people). Never their own family, never Claude.
//   When    the request is approved and at least one part was paid, with its proof in. Not while a payment to the family is filled in, while help is
//           waiting to be moved to or from it (movehelp.js, earlymore.js), or while an amount held back before 2.119.0 must still be released. Help
//           to finish may be open, closed or stopped, and further payments may be stopped.
//   After   the family's last payment was the last part, on the day it was paid (paidAt), not the day this was approved. So
//             - what had reached the app by then and was not paid out stays with the society fund. It is never given to helpers as late money;
//             - what members pay after that day goes to the helpers first, up to what each still has with this family (boost.backPlan: gifts moved
//               away do not count, and never twice), and then to the society fund.
//             2.121.0 (the owner's decision of the same day): when all the help was given only after that last payment, none of it can have reached
//             the family (boost.helpUnused). Then all of it goes back to the helpers at once, as far as the money is seen in the bank (the rest
//             when it is, every night), and everything else that was not paid out, also what late members pay, stays with the society fund.
//           Nothing more can be filled in for the family (only an approved request can be paid), and help to finish takes nothing more for it
//           (boost.giftBlock). The contribution stays open for members who still owe it.
//   Saved   request.finalEarly { fix, by, at, how, reason }, and finalEarly: true on the contribution. The family reads only that it was the final payment.
import { onCall, fail, db, HttpsError } from './core.js';
import { asAdmin, log, notOwnBp } from './adminauth.js';
import { askFix, fixOnce, fixReason, registerFix } from './fixes.js';
import * as ledger from './ledger.js';
import * as rules from './rules.js';
import * as parts from './parts.js';
import { backFigures, boostRef, giversOf, helpUnused, reqRef, settleBoost } from './boost.js';
import { collectedFor, roomFor } from './payout.js';
import { rand } from './fmt.js';

export const FINAL_KIND = 'finalEarly';
/** How the family was told (kept on the request, for the admins). */
export const TOLD = Object.freeze({ voice: 'WhatsApp voice note', whatsapp: 'WhatsApp message', phone: 'phone call', person: 'in person', written: 'in writing' });
const c2 = ledger.cents, NO = /^C-\d{4,6}$/;

/** Why this request cannot be closed at what was paid, or '' (pure). moving: the number of a fix that would move help to or from the family. */
export function finalBlock(r, moving = '') {
  if (!r || r.status !== 'approved') return 'Only an approved request that is not finished yet can be closed this way.';
  const last = parts.lastPart(r);
  if (!last || !(parts.paidSoFar(r) > 0)) return 'Nothing was paid to this family yet, so there is no payment to make the final one.';
  if (r.payout) return 'A payment to this family is filled in. Pay it, or take it back if nobody has approved it yet, then try again.';
  if (r.heldBack && !r.heldBack.released) return 'An amount was held back for this family and must still be released. Release it first.';
  if (moving) return `Help to finish for this family is waiting to be moved or added (${moving}, Needs your approval). Approve it or turn it down first.`;
  if (!rules.toMs(last.paidAt)) return `The day part ${last.n} was paid is not known, so late payments cannot be told apart. Ask a developer.`;
  if (!(last.proof && last.proof.file)) return `Part ${last.n}'s proof must be uploaded first.`;
  return '';
}
/** The request as it is once it is closed (pure): what the family received, on the day the last part was paid. */
export const closedAs = (r) => ({ ...r, status: 'paid', paidAmount: parts.paidSoFar(r), paidAt: parts.lastPart(r).paidAt, finalEarly: r.finalEarly || {} });

/** The number of a fix still waiting that moves or adds help for this family, or ''. */
async function movingFix(sid, no) {
  const open = (await db().collection(`societies/${sid}/fixes`).where('status', 'in', ['to-check', 'running']).limit(500).get()).docs.map((d) => d.data());
  const f = open.find((x) => x && x.data && ['moveHelp', 'earlyMore'].includes(x.kind) && (x.data.no === no || x.data.from === no));
  return f ? f.no : '';
}

/**
 * What closing it does, from the records as they are now (reads only):
 *   { paid, parts, paidOn (ms), collected, before: what of it had reached the app by the last payment, notPaid: what of that was not paid to the
 *     family (it stays with the fund), late, lateN: what came after it and from how many members, lateWaits: what of it is not seen in the bank yet,
 *     help, givers: what members gave to help finish, had: already given back, back, backN: what goes back to helpers at once and to how many,
 *     more: what may still go back when more late money comes in, fund: what is left for the society fund after that,
 *     unused (2.121.0): all the help came after the last payment, so all of it goes back: now, or (more) once the money is seen in the bank }.
 */
export async function finalFigures(sid, r, b, limit) {
  const as = closedAs(r), f = await backFigures(sid, { callId: r.callId, b, r: as, limit }), each = Number((f.call || {}).amount || 0);
  const paid = as.paidAmount, late = c2(f.lateMembers.length * each), before = c2(f.collected - late), help = f.plan.given;
  const on = !!(b && b.active), add = on ? f.plan.all.filter((x) => x.add > 0) : [], back = c2(add.reduce((t, x) => t + x.add, 0));
  const had = c2(Object.values((b && b.back) || {}).reduce((t, a) => t + Number(a || 0), 0)), more = on ? c2(Math.max(0, help - had - back)) : 0, unused = on && f.unused;
  return { paid, parts: parts.partsOf(r).length, paidOn: rules.toMs(as.paidAt), collected: f.collected, before, notPaid: c2(Math.max(0, before - paid)), late, lateN: f.lateMembers.length,
    lateWaits: c2(Math.max(0, late - Number(f.late || 0))), help, givers: giversOf((b || {}).gifts), had, back, backN: add.length, more, unused,
    fund: c2(Math.max(0, f.collected + help - paid - had - back - (unused ? more : 0))) };
}
/** Is the help still what the admins were shown (was: finalFigures)? Moved, undone or added to since: they ask again. b, r: as they are now (pure). */
const helpSame = (was, b, r) => {
  const gifts = (b && b.gifts) || {}, given = c2(Object.values(gifts).reduce((t, g) => t + c2(g && g.amount), 0));
  return Math.abs(given - Number(was.help || 0)) < 0.005 && giversOf(gifts) === Number(was.givers || 0) && !!(b && b.active && helpUnused(b, closedAs(r))) === !!was.unused;
};
const HELP_CHANGED = 'What members gave to help finish changed since this was asked. Turn this down and ask again.';
/** What goes back, in the words of the approval (web/admin/finalearly.js finalRows says the same, from the same figures). */
const backText = (f) => (!f.unused ? `Came in after it: ${rand(f.late)}, of which ${rand(f.back)} goes back to helpers now`
  : `Came in after it: ${rand(f.late)}. Help given after it was not used: ${rand(f.back)} goes back to ${f.backN} ${f.backN === 1 ? 'helper' : 'helpers'} now${f.more > 0 ? `, and ${rand(f.more)} once it is seen in the bank` : ', all of it'}`);

/** The request and its help to finish as they are now, and why it cannot be closed, or ''. */
async function load(sid, no, society) {
  const [r, b, moving] = await Promise.all([reqRef(sid, no).get().then((d) => d.data() || null), boostRef(sid, no).get().then((d) => d.data() || null), movingFix(sid, no)]);
  if (!r) fail('Request not found.');
  let block = finalBlock(r, moving);
  // Everything collected was paid and collection ended: that is the usual end (payout.js adminPayoutFinish).
  if (!block && roomFor(r, await collectedFor(sid, r.callId), society).room.finish) block = 'The family already received everything that was collected. Use "Finish" on the request instead.';
  return { r, b, block };
}

/**
 * op 'see' { no }: { no, callId, person, waiting: the fix that waits, or '', ...finalFigures }. Nothing changes. Super admins.
 * op 'ask' { no, paid, help: the amounts the admin saw, how: TOLD, why }: send it to a different full admin.
 */
export const adminFinalEarly = onCall(async (req) => {
  const { sid, op, no, paid, help, how, why } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!['see', 'ask'].includes(op)) fail('Choose what to do.');
  if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can do this.');
  if (!NO.test(String(no || ''))) fail('Request not found.');
  const { r, b, block } = await load(sid, no, society);
  notOwnBp(admin, r.bp, 'finishing the payments to its family');
  if (block) fail(block);
  const f = await finalFigures(sid, r, b, Number(society.payout || 15000));
  if (op === 'see') {
    const waits = (await db().collection(`societies/${sid}/fixes`).where('key', '==', `${FINAL_KIND}:${no}`).limit(20).get()).docs.map((d) => d.data()).find((x) => x.status === 'to-check' || x.status === 'running');
    return { no, callId: r.callId || '', person: r.person || '', waiting: waits ? waits.no : '', ...f };
  }
  if (Math.abs(Number(paid) - f.paid) > 0.004) fail('What was paid to the family changed. Open this again.');
  if (help != null && !(Math.abs(Number(help) - f.help) < 0.005)) fail('What members gave to help finish changed. Open this again.');
  if (!Object.hasOwn(TOLD, String(how || ''))) fail('Choose how the family was told that this was the final payment.');
  return askFix(sid, admin, { kind: FINAL_KIND, key: no, bp: r.bp, reason: fixReason(why), data: { no, how, why: fixReason(why), was: f },
    summary: `Close ${no} (${r.callId}) as paid at ${rand(f.paid)}, the family's final payment. Not paid out: ${rand(f.notPaid)}. ${backText(f)}. ${rand(f.fund)} stays with the society fund` });
});

/** Approved by a different full admin (fixes.js). */
async function finalRun(sid, admin, society, d) {
  const no = String((d && d.no) || ''), was = (d && d.was) || {}, fix = String(admin.fix || '');
  if (!/^F-\d{4,6}$/.test(fix) || !NO.test(no)) fail('Unknown fix.');
  const { r: r0, b, block } = await load(sid, no, society), limit = Number(society.payout || 15000);
  notOwnBp(admin, r0.bp, 'finishing the payments to its family');
  // Run again after it stopped part way: the request is closed already by this very fix, so only the helpers are left.
  const did = r0.status === 'paid' && r0.finalEarly && r0.finalEarly.fix === fix;
  if (!did) {
    if (block) fail(block);
    if (parts.paidSoFar(r0) !== Number(was.paid) || parts.partsOf(r0).length !== Number(was.parts)) fail('Another payment was made to this family since this was asked. Turn this down and ask again.');
    if (!helpSame(was, b, r0)) fail(HELP_CHANGED);
    await db().runTransaction(async (tx) => {
      const r = (await tx.get(reqRef(sid, no))).data(), b1 = (await tx.get(boostRef(sid, no))).data() || null, shut = finalBlock(r); // again in the save: a payment may have been filled in meanwhile
      if (shut) fail(shut);
      if (parts.paidSoFar(r) !== Number(was.paid) || parts.partsOf(r).length !== Number(was.parts)) fail('Another payment was made to this family since this was asked. Turn this down and ask again.');
      if (!helpSame(was, b1, r)) fail(HELP_CHANGED);
      const t = await collectedFor(sid, r.callId, tx, true), as = closedAs(r), now = new Date();
      const saved = { paidAmount: as.paidAmount, paidSoFar: as.paidAmount, paidAt: as.paidAt, collected: t.collected, contributors: t.members };
      fixOnce(tx, sid, admin);
      tx.update(reqRef(sid, no), { status: 'paid', ...saved, finishAsk: null, updatedAt: now, ...(r.partsStop && r.partsStop.ask ? { partsStop: { ...r.partsStop, ask: null } } : {}),
        finalEarly: { fix, by: admin.name, at: now, how: String(d.how || ''), reason: String(d.why || '') } });
      if (b1) tx.update(boostRef(sid, no), { finalEarly: true }); // it asks nobody any more, and nothing of it can be moved away (boostState, movehelp.js)
      if (r.callId) tx.update(db().doc(`societies/${sid}/calls/${r.callId}`), { ...saved, finalEarly: true });
      log(sid, admin, 'Closed a request at its final early payment', `${no}: ${rand(as.paidAmount)} paid in ${parts.partsOf(r).length} ${parts.partsOf(r).length === 1 ? 'part' : 'parts'}; the family was told (${TOLD[d.how] || ''}) (${fix})`, tx);
    });
  }
  // What goes back to the helpers goes back now; a failure here is tried again every night (settleBoosts).
  let back = null;
  if (b && b.active) try { back = await settleBoost(sid, no, Date.now(), admin); } catch (e) { console.error('final early payment: helpers', sid, no, e && e.message); back = { failed: true }; }
  const f = await finalFigures(sid, (await reqRef(sid, no).get()).data(), (await boostRef(sid, no).get()).data() || null, limit);
  return { finalEarly: true, no, paid: f.paid, back: back && back.added ? back.added : 0, backN: back && back.members ? back.members : 0, fund: f.fund, ...(was.unused ? { unused: true } : {}), ...(was.unused && f.more > 0 ? { more: f.more } : {}), ...(back && back.failed ? { backLater: true } : {}) };
}
registerFix(FINAL_KIND, { label: 'Final early payment', run: finalRun });

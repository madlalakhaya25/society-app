// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin actions for payments, and bank deposits that are not linked to a member yet.
import { isPayReason } from './payreasons.js';
import { takeFile, MAX_PAY_BYTES } from './member.js';
import * as codes from './codes.js';
import * as rules from './rules.js';
import { FieldValue } from './store.js';
import { onCall, fail, db, env, afterAnswer } from './core.js';
import * as ledger from './ledger.js';
import { asAdmin, withMember, log, nextNo, takeNo, notOwnBp } from './adminauth.js';
import { resetBlock } from './resets.js';
import { payOpenFromCredit, waitingOf } from './admincalls.js';
import { slipBeforeCall, accountNote, nearCopies } from './checks.js';
import { stopContext, heldNote } from './confirmgate.js';
import { payerNote } from './adminpayers.js';
import { queueLearn, learnNow } from './afterpay.js';
import { giftContexts, giftReads, giveFromPayment } from './boost.js';
import { keepInTx, spareOf, marksFor } from './earlyrules.js';
import { callsInTx, paysInTx, putHoldRight } from './admindoubles.js';
import { recheckRequests } from './holdrecheck.js'; // 2.117.0
import { lineKey } from './reconcile.js';
import { handTied, HAND_TIED, lineInGroup } from './banklines.js'; // 2.85.0
import { movedOffStop, movedOffNote } from './linemove.js'; // 2.86.0: a line a payment was moved off (moveToLine)
import { ON_LINE } from './olddeposits.js'; // 2.92.8: a deposit typed by hand, closed into its saved bank line
import { asideBlock } from './adminolddeposits.js'; // 2.92.8: never set aside a deposit that is a free bank line
import { rand } from './fmt.js'; // amounts as on every page ("R1,500")
import { topUpInTx, topUpPre } from './admintopup.js'; // 2.83.0: a top-up of a confirmed payment (topup.js)
import { sameMoneyAs } from './undoneline.js';
import { sameOf, readNote, whyWords } from './saywhy.js'; // 2.128.0: why it was rejected, kept on the payment for the admins
import { proposalTopUpCtx, proposalTopUpDecided } from './adminproposals.js'; // 2.84.0: a top-up Claude proposed
import { isAlone, aloneMark, ALONE_WORDS } from './alone.js'; // 2.89.0: a super admin confirms alone while the setting is on
import { confirmByBlock } from './confirmby.js'; // 2.103.0: for now only a super admin confirms payments
import { linePre, lineInTx, afterLine } from './confirmline.js'; // 2.104.0: a confirm asks for the bank line
import { overrideBlock, overrideAction } from './proposals.js'; // 2.85.2: a super admin Claude works for confirms its top-up, held responsible

/* ---------------- payments ---------------- */

/**
 * Confirm or reject a proof of payment. Cash recorded by an admin must be confirmed by a different admin. note (2.22.3, optional,
 * rejecting only): why, for example "Same money as P-0431" from To do > Possible doubles. Kept in the activity log and, since 2.128.0,
 * on the payment for the admins (rejectNote, saywhy.js): never sent to the member. sameAs (2.128.0, with "Counted twice"): the money it
 * is the same as. memberWhy (2.55.6, rejecting only): the reason the member reads, chosen from payreasons.js and kept on the payment; none from a page not yet updated: the member reads "Please speak to an admin". superWhy (2.46.0): a super admin confirms a payment that both admins at work are
 * stopped from confirming (rules.stuckWith), with the reason, kept in the activity log. amountWhy (2.48.0): why the amount is right
 * although the slip or its bank line shows another one (rules.amountStop); kept in the activity log only. override (2.85.2, the owner's
 * decision of 25 Dec 2026): { why, own }: a super admin confirms a top-up Claude suggested for them, held responsible (proposals.js
 * overrideBlock: a reason of at least 10 letters and the tick); only that one rule is lifted, kept on the payment and in the log.
 * lineKey or noLineWhy (2.104.0, confirming only): the payment's bank line, tied in the same save, or why it has none, asked once a saved
 * statement covers its paid date (claim.js bankStop, confirmline.js). A page that sends neither gets the sentence, and nothing is saved.
 * sawAmount (2.126.0, optional: an older page does not send it): the amount that stood on the admin's slide or button. A payment that has
 * another amount by then is neither confirmed nor rejected: the admin looks at it again.
 */
/**
 * 2.127.0: is this the same decision, made by the same admin in the last 10 minutes and saved (the answer was lost)? Never for another admin, another
 * decision, another amount, another reason the member reads, or a bank line that is not tied to this payment: those are real clashes.
 * read: how to read a record (in the save, with its transaction).
 */
async function decidedAlready(read, sid, admin, p, { decision, memberWhy, sawAmount, lineKey }) {
  if (p.status !== decision || !rules.sameAdmin(admin.email, p.decidedByEmail) || !rules.justNow(p.decidedAt)) return false;
  if (sawAmount != null && ledger.cents(sawAmount) !== ledger.cents(p.amount)) return false;
  if (decision === 'rejected') return String(p.memberWhy || '') === String(memberWhy || '');
  if (!lineKey) return true;
  const tie = /^L[0-9a-f]{16}$/.test(String(lineKey)) ? (await read(db().doc(`societies/${sid}/statementLines/${lineKey}`))).data() : null;
  return !!tie && (tie.payNos || []).includes(p.no);
}
const ALREADY = Object.freeze({ ok: true, already: true, thanks: null });

export const adminDecidePayment = onCall(async (req) => {
  const { sid, no, decision, note, superWhy, amountWhy, memberWhy, handOk, override, lineKey, noLineWhy, sawAmount, sameAs } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!['confirmed', 'rejected'].includes(decision)) fail('Choose Confirm or Reject.');
  // 2.103.0: "Who confirms payments" (confirmby.js). Every confirm of a payment to check, and of a top-up, comes through here.
  if (decision === 'confirmed') { const only = confirmByBlock(society, admin); if (only) fail(only); }
  if (memberWhy && !isPayReason(memberWhy)) fail('Choose the reason the member reads from the list.');
  const typed = decision === 'rejected' ? String(note || '').replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  const sWhy = decision === 'confirmed' ? String(superWhy || '').replace(/\s+/g, ' ').trim().slice(0, 160) : '';
  if (sWhy && !admin.super) fail('Only a super admin can confirm a payment this way.');
  if (superWhy != null && decision === 'confirmed' && sWhy.length < 10) fail('Say why, in at least 10 letters (it is kept in the log).');
  const aWhy = decision === 'confirmed' ? String(amountWhy || '').replace(/\s+/g, ' ').trim().slice(0, 160) : '';
  // 2.89.0: while "Super admin confirms alone" is on, the setting is the standing reason: a typed one (an older page) is not needed.
  const alone = decision === 'confirmed' && isAlone(admin);
  const ov = decision === 'confirmed' && !alone && override != null ? { why: String((override && override.why) || '').replace(/\s+/g, ' ').trim().slice(0, 160), own: !!override && override.own === true } : null;
  if (ov) { const bad = overrideBlock(admin, ov); if (bad) fail(bad); }
  const pRef = db().doc(`societies/${sid}/payments/${no}`);
  const p0 = await pRef.get();
  if (!p0.exists) fail('Payment not found.');
  const ask = { decision, memberWhy, sawAmount, lineKey };
  if (await decidedAlready((r) => r.get(), sid, admin, p0.data(), ask)) return ALREADY;
  const bp = p0.data().bp;
  const allCalls = (await db().collection(`societies/${sid}/calls`).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const callAmounts = Object.fromEntries(allCalls.map((c) => [c.id, Number(c.amount || society.levy || 0)]));
  // Possible doubles of this payment and the pairs already decided on the Doubles page (read once; checked in the transaction).
  const ctx = decision === 'confirmed' ? await stopContext(sid, p0.data()) : null;
  // 2.55.6: the member's other payments waiting for a check: one that covers what is owed keeps them off hold while it waits.
  const waits = (ctx ? ctx.mine : await waitingOf(sid, bp)).filter((x) => x.no !== p0.data().no && x.status === 'to-check');
  // The bank line it was recorded from (2.48.0): its amount is compared, and a rejected copy leaves a note on it of whose money it is.
  const lines = (await db().collection(`societies/${sid}/deposits`).where('payNo', '==', String(no)).limit(20).get()).docs.filter((d) => d.data().status === 'assigned');
  const lineAmount = lines.length ? Math.round(lines.reduce((t, d) => t + Number(d.data().amount || 0), 0) * 100) / 100 : null;
  // 2.128.0: which money it is the same as: what the admin gave with "Counted twice", or the note that says it (Possible Doubles).
  const said = readNote(typed), same = (decision === 'rejected' && memberWhy === 'double' && await sameOf(sid, p0.data(), sameAs)) || said.same;
  const rejectNote = same === said.same ? said.note : typed, why = same === said.same ? typed : whyWords(same, typed);
  const copyOf = /^P-/.test(same) ? same : (typed.match(/^Same money as (P-\d{4,6})\b/i) || [])[1] || '';
  // 2.55.0: the help to finish this payment gives to (boost.js), read before the transaction (what that death collected). 2.62.0: one
  // for each family it helps.
  const helpCtx = decision === 'confirmed' ? await giftContexts(sid, society, p0.data()) : [];
  // 2.83.0, the review of #326: a top-up's bank records, read before the save and again in it (topUpInTx).
  const tuPre = await topUpPre(sid, p0.data());
  // 2.84.0, the re-review of #327: a top-up Claude proposed: the switch and who opened its bank line and slip (claim.js proposalTopUpBlock).
  const pctx = decision === 'confirmed' ? await proposalTopUpCtx(sid, p0.data()) : null;
  const proposedTopUp = p0.data().topUpOf && p0.data().topUp && p0.data().topUp.proposal ? p0.data() : null; // read once, before the save
  // 2.104.0: what a saved statement asks of this payment, and the bank line chosen for it (confirmline.js).
  const bank = decision === 'confirmed' ? await linePre(sid, p0.data(), String(lineKey || '')) : null;
  let thanks = null, decided = null, holdRight = false, again = false;
  await withMember(sid, bp, async (member, tx) => {
    const p = (await tx.get(pRef)).data();
    again = await decidedAlready((r) => tx.get(r), sid, admin, p, ask); // two presses at the same moment
    if (again) return;
    const help = helpCtx.length ? await giftReads(tx, sid, helpCtx) : [];
    // 2.55.13 (the review of 23 December): the contributions are read again in this transaction, so a contribution closed at the same
    // moment makes the save run again with it closed (admindoubles closeRun), instead of working with it as open.
    const live = await callsInTx(tx, sid, allCalls);
    const openCalls = live.filter((c) => c.open).sort((a, b) => rules.toMs(a.openedAt) - rules.toMs(b.openedAt));
    if (p.status !== 'to-check') fail('Another admin already dealt with this payment.');
    // 2.126.0: read in this same save, so an amount corrected a moment ago counts too.
    if (sawAmount != null && ledger.cents(sawAmount) !== ledger.cents(p.amount)) fail(`The amount of ${p.no} changed to ${rand(p.amount)}. Look at it again.`);
    // 2.117.0: on hold for two contributions put together after an undo: is that hold right again with this payment (rules.holdSplit)?
    const theirs = decision === 'confirmed' && rules.holdMerged(member) ? await paysInTx(tx, sid, bp) : null;
    // 2.83.0: a top-up (topup.js): the payment it tops up and its bank line are read here, before anything is written.
    const topUp = p.topUpOf ? await topUpInTx(tx, sid, p, decision, tuPre) : null;
    // The review of #326: credit added by hand that day for the same difference was a warning to the admin who asked; the admin who
    // confirms sees it too, and says it is not the same money.
    if (decision === 'confirmed' && p.topUpOf && p.topUp && p.topUp.hand && handOk !== true) fail(`Possible double: ${p.topUp.hand} Confirm only if it is not the same money.`);
    // One admin, one decision: while another admin holds the payment (still checking it, claim.js), nobody else decides it.
    const claimed = rules.claimBlock(admin.email, p, Date.now());
    if (claimed) fail(claimed);
    // Two-admin rule: not the admin who recorded it, who re-opened it, or for whom Claude recorded it or added its proof.
    // 2.85.2: with override, a super admin passes only "Claude suggested this top-up for you" (claim.js confirmBlock, ctx.override).
    const plain = decision === 'confirmed' ? rules.confirmBlock(admin.email, p, pctx) : '';
    // 2.89.0: alone lifts only the rules about who (claim.js confirmBlock, ctx.alone); the switch and "open the bank line first" stay.
    const actx = alone ? { ...(pctx || {}), alone: true } : pctx;
    const blocked = alone && plain ? rules.confirmBlock(admin.email, p, actx) : ov && plain ? rules.confirmBlock(admin.email, p, { ...(pctx || {}), override: true }) : plain;
    let lifted = alone && !!plain && !blocked;
    const over = ov && plain && !blocked ? { by: admin.name, email: admin.email, why: ov.why, at: new Date() } : null;
    const stuck = blocked && sWhy ? rules.stuckWith(admin.email, p) : '';
    if (blocked && !stuck) fail(blocked);
    // A top-up Claude proposed: the owner's rules for B, never passed by a super admin's "confirm anyway" (stuckWith).
    const proposed = decision === 'confirmed' ? rules.proposalTopUpBlock(admin.email, p, actx || {}) : '';
    if (proposed) fail(proposed);
    // 2.29.0: never for your own membership; and not a payment sent from a member's account by the admin who sent that member a
    // sign-in link or asked to change their cellphone number in the last 30 days (resets.js).
    if (decision === 'confirmed') {
      notOwnBp(admin, p.bp, 'its payments');
      const reset = resetBlock(admin.email, member, p, Date.now());
      if (reset && !alone) fail(reset);
      if (reset) lifted = true;
    }
    // Not while it may be the same money as an earlier payment that nobody has decided on the Doubles page (rejecting is always allowed).
    if (decision === 'confirmed') {
      const stops = rules.doubleStops(p, { ...ctx, member });
      if (stops.length) fail(rules.doubleStopText(p.no, stops));
    }
    const wrong = decision === 'confirmed' ? rules.amountStop(p, bank && bank.line ? bank.amountFor : lineAmount) : '';
    if (wrong && aWhy.length < 10) fail(`${wrong} Correct the amount, or say why it is right in at least 10 letters.`);
    // 2.104.0: a saved statement covers the paid date: its bank line, or why there is none. Rejecting never asks.
    const own = await lineInTx(tx, sid, p, bank, noLineWhy);
    if (own.stop) fail(own.stop);
    if (copyOf) for (const d of lines) tx.update(db().doc(d.ref.path), { sameAs: copyOf.toUpperCase() });
    const upd = { status: decision, memberWhy: decision === 'rejected' ? memberWhy || '' : '', decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: FieldValue.serverTimestamp(),
      ...(rejectNote ? { rejectNote } : {}), ...(same ? { sameMoney: same } : {}) };
    if (decision === 'confirmed') {
      // 2.83.0: a top-up counts from when it is confirmed, never earlier (the owner: never back-dated for holds or paying on time). The
      // time it reached the app becomes now, so every hold rule reads that; when it was asked for stays as askedAt.
      if (p.topUpOf) { const now = new Date(); upd.askedAt = p.receivedAt || null; upd.receivedAt = now; p.receivedAt = now; }
      // 2.55.13 (the review of 23 December): a payment that reached the app after the member's own due time for a contribution they
      // owed: the member is put on hold from that due time first, as the hold check (every 15 minutes) would have done, so two members
      // who paid equally late have the same hold and the same 72 hours whether or not the check ran before an admin confirmed it.
      // Never when this payment (or another waiting one) reached the app in time (rules.lateAtConfirm counts them as the check does).
      const caught = rules.lateAtConfirm(member, p, openCalls, { society, waiting: waits, now: Date.now() });
      if (caught) log(sid, admin, 'Support on hold', `${bp}: ${caught.callId} not paid in ${rules.PAY_DAYS} days (on hold from ${rules.saShort(rules.whenMs(caught.since), true)}; ${p.no} reached the app after that)`, tx);
      // 2.23.0 (the owner, 16 Dec): a hold this payment ends, ends when the payment REACHED THE APP (receivedAt, set by the server
      // when it was sent or recorded), not when it is confirmed now and not on the paid date typed on it (that can be backdated).
      // 2.55.6: or when a payment confirmed before it, that arrived later, did (rules.holdEndAt).
      const end = { why: 'payment', ...rules.holdEndAt(member, p, ctx.mine, live) }, wasHeld = !!member.onHold;
      const creditBefore = ledger.cents(member.credit), logBefore = (member.creditLog || []).slice(); // 2.55.13: for creditEnd below
      // Where the money goes: items paid in full (2.30.0: only when the money covers all of it), part payments kept towards an
      // item, extra as credit.
      // 2.76.0: a contribution that was stopped (callstop.js) is owed by nobody: what this payment was sent for it is money paid ahead.
      const stopped = live.filter((c) => c.stopped && (p.items || []).includes(c.id)).map((c) => c.id);
      const already = [...(rules.regPaid(member) ? ['REG'] : []), ...Object.keys(member.calls || {}), ...stopped];
      // 2.55.0: what the member chose to give for help to finish is planned apart (saveSlip); it becomes credit first, like money paid
      // ahead (so the ledger and every credit check see it), and the gift takes it below.
      let helpWant = Math.min(rules.helpTotal(p), Number(p.amount));
      // 2.55.8: part of it two admins marked as early help for Help to finish while it waited (early.js): kept apart the same way, so it
      // never pays a contribution; it becomes money paid ahead first and is then kept (earlyrules.keepInTx).
      // 2.55.13 (the review of 23 December): only what the payment leaves over after everything it was sent to pay (earlyrules.spareOf):
      // its own contributions come first, so a mark never leaves one of them part-paid. And only once: a payment confirmed again after
      // an undo, or whose early help was given back or removed, keeps nothing again (its marks on the member say it was dealt with).
      const marked = p.early && Number(p.early.amount) > 0 ? ledger.cents(p.early.amount) : 0, before = marked && marksFor(member, p.no).length > 0;
      const earlyWant = marked && !before ? ledger.cents(Math.min(marked, spareOf(p, member, { regFee: society.regFee, levy: society.levy, callAmounts, paid: already }))) : 0;
      if (marked) {
        upd.early = null;
        upd.earlyDone = { ...p.early, kept: earlyWant, at: new Date() };
        if (earlyWant < marked) log(sid, admin, 'Early help not kept', `${p.no} ${bp}: ${before ? `${rand(marked)} marked, but early help on ${p.no} was already dealt with, so nothing is kept again` : earlyWant > 0 ? `${rand(earlyWant)} of the ${rand(marked)} marked is kept: the rest pays what ${p.no} was sent to pay` : `${rand(marked)} marked, but ${p.no} pays what it was sent to pay and nothing is left over, so nothing is kept`}`, tx);
      }
      // 2.62.0 (the help-while-owing check): the help counts only when the payment still covers everything the member owes now plus
      // the help (rules.helpCounts, as when it was sent). Something can be owed again since then: another payment waiting for a check
      // that covered a contribution was rejected, or a contribution opened. Then the member's own contributions come first: none of
      // the help is given, and the money pays what is owed (the rest is money paid ahead). Before, it was given anyway.
      if (helpWant > 0) {
        const owedNow = rules.owedItems(society, member, openCalls, waits);
        if (!rules.helpCounts(ledger.cents(Number(p.amount) - earlyWant), helpWant, owedNow)) {
          log(sid, admin, 'Help to finish not given', `${p.no} ${bp}: ${rules.helpWords(rules.helpsOf(p))} not given: ${bp} owes ${rand(owedNow.reduce((t, o) => t + o.amount, 0))} now, so it pays that first`, tx);
          helpWant = 0;
        }
      }
      const a = rules.allocate({ amount: Math.round((Number(p.amount) - helpWant - earlyWant) * 100) / 100, items: p.items, regFee: society.regFee, levy: society.levy, callAmounts, part: member.part || {}, paid: already, keepRound: rules.keepsRound(p) });
      // 2.76.0: to the cent, so no round-up is kept by the fund from it either.
      if (stopped.length && a.roundup > 0) { a.credit = ledger.cents(a.credit + a.roundup); a.parts.ahead = ledger.cents(a.parts.ahead + a.roundup); a.roundup = 0; a.parts.extra = 0; }
      if (helpWant + earlyWant > 0) { a.credit = ledger.cents(a.credit + helpWant + earlyWant); a.parts.ahead = ledger.cents(a.parts.ahead + helpWant + earlyWant); }
      // 2.22.4: what earlier part payments had put towards the contributions this payment finishes, so an undo takes back only
      // this payment's own share and the earlier money still counts (rules.partBefore).
      const partBefore = Object.fromEntries(a.paid.filter((it) => Number((member.part || {})[it]) > 0).map((it) => [it, Number(member.part[it])]));
      const applied = { paid: a.paid, credit: a.credit, roundup: a.roundup, short: a.short, parts: a.parts, partBefore };
      upd.applied = applied;
      // The money is now in the fund: one ledger entry, made in this same transaction (it fails if the entry already exists).
      // A payment confirmed again after it was undone and re-opened gets the entry of its new round (pay-P-…-r2), so the first stays.
      tx.create(ledger.ledgerRef(sid, ledger.payEntryId(p.no, ledger.payRound(p))), ledger.paymentEntry({ ...p, applied }, society, callAmounts, { by: admin.name, byEmail: admin.email, at: new Date() }));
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
        const reason = stopped.length ? `Paid ${rand(a.credit)} in advance (${stopped.join(', ')} was stopped, ${p.no})` : n && a.credit === n * levy ? `Paid ${n} contribution${n > 1 ? 's' : ''} in advance (${p.no})` : `Paid ${rand(a.credit)} in advance (${n ? '' : 'more than due on '}${p.no})`;
        member.credit = Math.round((Number(member.credit || 0) + a.credit) * 100) / 100;
        rules.creditNote(member, { amount: a.credit, reason, ref: p.no, by: admin.name, at: new Date() }); // kept for good (2.30.0)
      }
      // 2.55.0: help to finish, before credit pays anything else: only when the payment reached the app while it was open and only
      // what is still missing for the family. What is not given stays the member's money paid ahead.
      // 2.62.0: each family it helps, one after the other (applied.helps: what each was given; applied.boost: all of it, as before).
      if (helpWant > 0) {
        const helps = {};
        let left = helpWant;
        helpCtx.forEach((ctx, i) => {
          const want = ledger.cents(Math.min(ctx.want, left));
          const gave = want > 0 ? giveFromPayment(tx, sid, { ...ctx, want }, help[i], { member, p, by: admin.name, at: new Date() }) : 0;
          left = ledger.cents(left - want);
          helps[ctx.no] = gave;
          if (gave < ctx.want) log(sid, admin, 'Help to finish: kept as credit', `${p.no} ${bp}: ${rand(ctx.want - gave)} of ${rand(ctx.want)} stays money paid ahead (${ctx.no} was closed or needed less)`, tx);
        });
        applied.boost = ledger.cents(Object.values(helps).reduce((t, v) => t + v, 0));
        if (rules.helpsOf(p).length && !p.boost) applied.helps = helps; // a payment sent before 2.62.0 keeps its one-family shape
      }
      // 2.55.8: early help is kept before credit pays anything (earlyrules.js): it leaves money paid ahead with its own line.
      if (earlyWant > 0) {
        applied.early = keepInTx(member, { ...p.early, pay: p.no, amount: earlyWant }, new Date());
        log(sid, admin, 'Early help kept for Help to finish', `${p.no} ${bp}: ${rand(applied.early)} (marked by ${p.early.by || 'an admin'}${p.early.approvedBy ? `, approved by ${p.early.approvedBy}` : ''})`, tx);
      }
      // Money paid ahead pays any contribution that is already open (oldest first), as if it had been there when it opened. 2.30.0:
      // also when this payment paid only the rest of a contribution that the member's credit was less than (rules.creditTowards):
      // the credit finishes it now.
      // 2.55.13 (the review of 23 December): money paid ahead from before this payment that was needed to finish a contribution: a hold
      // that ends because of it ends when that money was there too (rules.creditEnd), not at this payment's arrival, so a hold is never
      // ended (or made void as "paid in time") before the money that finished it reached the app.
      const before2 = ledger.cents(member.credit), held0 = (member.holds || []).length;
      const byCredit = Number(member.credit || 0) > 0 ? payOpenFromCredit(member, openCalls, society, end) : [];
      rules.creditEnd(member, { held0, ref: end.ref, endAt: end.at, used: ledger.cents(before2 - Number(member.credit || 0)), own: ledger.cents(before2 - creditBefore), oldCredit: creditBefore, log: logBefore, mine: ctx.mine });
      // 2.23.0: the hold ends when this payment reached the app (end.at), not now, and is kept in member.holds (rules.endHold).
      if (rules.holdPaid(member)) rules.endHold(member, end.why, end.at, end.ref);
      // 2.55.2: another open contribution is late too: support stays on hold, for that one (rules.holdAgain).
      if (wasHeld && rules.holdAgain(member, openCalls, { society, waiting: waits })) log(sid, admin, 'Support on hold', rules.holdAgainText(member), tx);
      // 2.117.0: this payment had been undone by mistake while they were on hold for another contribution: two holds again, each with its own dates.
      holdRight = !!theirs && putHoldRight(tx, sid, admin, member, { payments: theirs.map((x) => (x.no === p.no ? { ...x, ...upd } : x)), calls: live, society });
      // The thank-you message says what is still to pay: not what credit has just paid.
      const stillShort = Object.fromEntries(Object.entries(a.short).filter(([it]) => !byCredit.includes(it)));
      thanks = rules.thanksLink(society.name || 'The society', member, { ...p, applied: { ...applied, short: stillShort } });
      if (byCredit.length) upd.paidByCredit = byCredit;
    }
    // 2.55.6: a closed contribution they were kept owing without a hold, because this payment was to pay it: not accepted, or not
    // enough, so support goes on hold (rules.arrearsHold), also when the hold check no longer looks at that contribution.
    const held = rules.arrearsHold(member, Date.now(), { waiting: waits, openCalls, society }, `${p.no} ${decision === 'rejected' ? 'not accepted' : 'did not pay all of it'}`);
    if (held) log(sid, admin, 'Support on hold', held, tx);
    if (over) upd.override = over; // 2.85.2: who confirmed it as the admin Claude works for, and why (admins only)
    // 2.89.0: confirmed alone by a super admin (admins only: reads.js sends members a fixed list of fields). A mark from an earlier round goes.
    if (lifted) upd.alone = aloneMark(admin); else if (p.alone) upd.alone = null;
    if (own.noLine) upd.noLine = own.noLine(admin); else if (decision === 'confirmed' && p.noLine) upd.noLine = null; // 2.104.0 (an earlier round's goes)
    own.write(tx, admin, lifted);
    tx.update(pRef, upd);
    if (topUp) topUp.write(tx, admin); // 2.83.0: the bank line tied to the top-up too; the first payment has no open top-up any more
    log(sid, admin, stuck ? 'Payment confirmed by the super admin (both admins had handled it)' : over ? overrideAction(admin.name) : decision === 'confirmed' ? 'Payment confirmed' : 'Payment rejected', `${p.no} ${bp} ${rand(p.amount)}${stuck ? ` (also handled by ${stuck}): ${sWhy}` : over ? `: Claude suggested this top-up for them. Why: ${over.why}` : why ? ': ' + why : ''}${wrong ? ` · amount kept: ${wrong} Why: ${aWhy}` : ''}${p.topUpOf ? ` · top-up of ${p.topUpOf}${decision === 'confirmed' ? ', counted from now' : ''}` : ''}${own.words ? ` · ${own.words}` : ''}${lifted ? ` · ${ALONE_WORDS}` : ''}`, tx);
    queueLearn(tx, sid, p.no, admin); // 2.78.0: a note only: what is learned from it, after the answer (afterpay.js)
    decided = p;
  });
  if (again) return ALREADY;
  if (holdRight) await recheckRequests(sid, admin, bp, 'hold date'); // 2.117.0: a support request marked for the days that were not on hold
  // 2.78.0: what the app only learns from the decision (the payer register and the payer memory, 2.27.2 and 2.59.0) runs after the
  // answer, so the admin does not wait for it. Everything about the money was saved above. afterpay.js keeps a failure as a fault,
  // and the nightly run does what was missed (the note queued in the transaction above).
  if (decided) await afterAnswer(async () => { await learnNow(sid, decided.no); await afterLine(sid, decided, bank); });
  if (proposedTopUp) await proposalTopUpDecided(sid, admin, proposedTopUp, decision); // 2.84.0: a top-up Claude proposed, rejected here: the proposal reads turned down
  return { ok: true, thanks };
});

/** SHA-256 of a file's bytes, to notice the same proof used twice. */
export async function bytesHash(buf) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf))).map((b) => b.toString(16).padStart(2, '0')).join(''); }

/** The name or reference on the bank statement when it is not the member's (for example "X Zikizela"): helps the money check. */
const cleanRef = (s) => String(s || '').replace(/[^A-Za-z0-9 .\-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);

/** Where an admin-recorded payment came from, as shown on the confirm card. */
/** Recorded from the bank: a statement line or a bank deposit. */
const isBank = (source) => ['statement', 'deposit'].includes(source);
const SOURCES = ['cash', 'proof', 'statement', 'deposit', 'topup']; // 2.83.0: topup, the difference of a confirmed payment (admintopup.js)

/** A member's owed list, credit and limits for recording a payment (adminOwed and filePayment use the same reads). */
async function owedNow(sid, society, bp, skipNo = '') {
  const m = await db().doc(`societies/${sid}/members/${codes.normBp(bp)}`).get();
  if (!m.exists) fail('Member not found.');
  const member = m.data();
  const open = (await db().collection(`societies/${sid}/calls`).where('open', '==', true).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const pend = (await db().collection(`societies/${sid}/payments`).where('bp', '==', member.bp).where('status', '==', 'to-check').get()).docs.map((d) => d.data()).filter((x) => !skipNo || x.no !== skipNo);
  const owed = rules.owedItems(society, member, open, pend);
  return { member, pend, owed, open };
}

/**
 * Full admins: what a member owes right now, so the record form never works it out itself. Items already waiting for a check
 * are left out; part payments are taken off. room: rand of credit the member can still take on within the usual limit of 6
 * contributions (more is kept as credit all the same, with a note for the confirming admin).
 * holdNext (2.124.0): the contribution the next hold check would put them on hold for, or '' (rules.holdNext): also when a payment sent
 * after the due time covers it and waits for a check, so their page never says support is on. Read only.
 */
export const adminOwed = onCall(async (req) => {
  const { sid, bp } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true, robot: true });
  const { member, pend, owed, open } = await owedNow(sid, society, bp);
  return {
    bp: member.bp, name: `${member.name || ''} ${member.surname || ''}`.trim(), status: member.status, owed,
    credit: Number(member.credit || 0), room: rules.creditRoom(society, member, pend), advanceRoom: rules.advanceRoom(society, member, pend),
    levy: Number(society.levy || 0), regFee: rules.feeInUse(society) ? Number(society.regFee || 0) : 0,
    waiting: pend.map((p) => ({ no: p.no, amount: p.amount, items: p.items || [] })), holdNext: rules.holdNext(member, open, Date.now(), { society, waiting: pend }),
  };
});

/**
 * Full admins: the amount typed for a waiting payment is not what the slip shows (for example the member typed R75 but paid
 * R150, which is two contributions). Sets the amount to the slip's, works out again what it pays, and keeps who changed it.
 * Only while the payment waits for a check; the admin who changed it cannot also confirm it (rules.confirmBlock).
 * What the member chose to give for help to finish stays when the new amount still covers it after all they owe (as saveSlip);
 * otherwise it is taken off and the check note says so.
 */
export const adminFixAmount = onCall(async (req) => {
  const { sid, no, amount } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const amt = Math.round(Number(amount) * 100) / 100;
  if (!(amt > 0 && amt < 100000)) fail('Please check the amount.');
  const ref = db().doc(`societies/${sid}/payments/${String(no || '')}`);
  const p0 = await ref.get();
  if (!p0.exists) fail('Payment not found.');
  const p1 = p0.data();
  if (p1.status !== 'to-check') fail('The amount can only be changed while the payment is waiting for a check.');
  // 2.83.0, the review of #326: a top-up's amount is the difference to its bank line or slip, worked out when it was asked for.
  if (p1.topUpOf) fail(`The amount of a top-up is the difference to the bank line or slip of ${p1.topUpOf}. Reject it and ask for a new top-up instead.`);
  const claimed = rules.claimBlock(admin.email, p1, Date.now());
  if (claimed) fail(claimed);
  if (amt === Number(p1.amount)) fail(`The amount is already ${rand(amt)}.`);
  const { member, pend, owed } = await owedNow(sid, society, p1.bp, p1.no);
  const help = rules.helpTotal(p1), oldShape = !!p1.boost; // 2.62.0: every family it helps (rules.helpsOf), either shape
  const give = help > 0 && amt - help >= owed.reduce((t, o) => t + o.amount, 0) - 0.004 ? help : 0, rest = ledger.cents(amt - give);
  if (!owed.length && !give && (member.status !== 'active' || !(Number(society.levy || 0) > 0))) fail(`${member.bp} owes nothing right now, so this amount has nothing to pay.`);
  const ask = rest > 0.004 ? rules.defaultItems(owed, rest, society.levy) : []; // only help to finish: nothing else
  const its = owed.map((o) => o.no).filter((x) => ask.includes(x));
  const adv = rules.advanceCount(ask);
  if (adv) its.push('ADV' + adv);
  if (!its.length && !give) fail('Nothing to pay with this amount.');
  const due = owed.filter((o) => its.includes(o.no)).reduce((t, o) => t + o.amount, 0) + adv * Number(society.levy || 0);
  const a = rules.planFor(rest, its, owed, society, { keepRound: rules.keepsRound({ ...p1, pot: 0 }) });
  const boost = give && oldShape ? p1.boost : null, helps = give && !oldShape ? rules.helpsOf(p1).map((h) => h.no) : null;
  const plan = { ...(give ? (oldShape ? { boost: give } : { helps: { ...p1.plan.helps } }) : {}), paid: a.paid, took: a.took, credit: a.credit, roundup: a.roundup, short: a.short, parts: a.parts, ...(a.closed ? { closed: a.closed } : {}) };
  const over = rules.overLimitNote(a.credit, rules.creditRoom(society, member, pend), society.levy);
  const mine = (await db().collection(`societies/${sid}/payments`).where('bp', '==', member.bp).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  const found = rules.possibleDoubles({ ...p1, amount: amt, plan, boost, helps }, mine).map(rules.doubleOf);
  // Doubles found by the old amount are dropped; the ones tied to the slip itself (same file, same slip picture) stay.
  const byFile = (p1.doubles || []).filter((d) => d && d.no && (d.slip || mine.some((x) => x.no === d.no && x.fileHash && x.fileHash === p1.fileHash)));
  const doubles = found.concat(byFile.filter((d) => !found.some((y) => y.no === d.no)));
  const draft = { ...p1, amount: amt, items: its, plan, boost, helps, doubles };
  // 2.55.13 (the review of 23 December): early help marked on it is kept only from what the new amount leaves over after everything it
  // pays (earlyrules.spareOf, as at confirm). Less than marked: the check note says how much is kept. Nothing left over: the mark is
  // taken off (it is in earlyRemoved and the log) and the note says so; the money pays what the member owes.
  const marked = p1.early && Number(p1.early.amount) > 0 ? ledger.cents(p1.early.amount) : 0;
  const spare = marked ? spareOf(draft, member, { regFee: society.regFee, levy: society.levy, callAmounts: Object.fromEntries(owed.filter((o) => o.no !== 'REG').map((o) => [o.no, o.full])) }) : 0;
  const dropEarly = marked > 0 && spare < 1, cutEarly = marked > 0 && !dropEarly && spare < marked;
  const earlyNote = dropEarly ? `The ${rand(marked)} marked as early help no longer fits ${rand(amt)}: it pays what the member owes, so nothing is kept for Help to finish`
    : cutEarly ? `Only ${rand(spare)} of the ${rand(marked)} marked as early help fits ${rand(amt)}: that much is kept for Help to finish when it is confirmed; the rest pays what the member owes` : '';
  const stops = rules.doubleStops(draft, { ...(await stopContext(sid, draft)), member });
  const held = heldNote(stops);
  const was = Number(p1.amount);
  const say = `Amount changed from ${rand(was)} to ${rand(amt)} by ${admin.name}, to match the slip. ${admin.name} cannot confirm it.`;
  // Amounts read "R1,500" or "R75.50" since 2.57.2 (rand) and "R1500" in notes saved before: both are dropped.
  const drop = /^(R[\d,]+(\.\d+)? paid, R[\d,]+(\.\d+)? due|R[\d,]+(\.\d+)? paid, nothing owed|R[\d,]+(\.\d+)? more is money paid ahead|R[\d,]+(\.\d+)? more than the usual limit|Possible double of |Held: decide|Amount changed from |The R[\d,]+(\.\d+)? marked as early help|Only R[\d,]+(\.\d+)? of the R[\d,]+(\.\d+)? marked as early help)/;
  const noHelp = help > 0 && !give ? `The ${rand(help)} to help finish for ${rules.helpsOf(p1).map((h) => h.no).join(' and ')} no longer fits ${rand(amt)}, so it is not given: the money pays what the member owes, and the rest is theirs` : '';
  const keep_ = String(p1.checks || '').split('; ').filter((t) => t && !drop.test(t) && !(noHelp && /^R[\d,]+(\.\d+)? of this is to help finish for /.test(t)));
  const heldTxt = held ? `Held: decide on the Doubles page before confirming (${held.pairs.join(', ')})` : '';
  const checks = [say, heldTxt, noHelp, earlyNote, its.length ? rules.amountNote(rest, due, { ahead: its.every((x) => /^ADV/.test(x)), keepRound: rules.keepsRound({ ...p1, pot: 0 }), cash: rules.cashPaid(p1) }) : '', over, rules.doubleNote(doubles), ...keep_].filter(Boolean).join('; ');
  return db().runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data();
    if (!p || p.status !== 'to-check') fail('Another admin already dealt with this payment.');
    if (Number(p.amount) !== was) fail('Someone else just changed the amount. Open it again.');
    const at = new Date();
    if (dropEarly && !(p.early && Number(p.early.amount) === marked)) fail('Someone else just changed this payment. Open it again.');
    tx.update(ref, { amount: amt, due, items: its, plan, doubles, checks, held: held || null, ...(noHelp ? { boost: null, helps: null } : {}),
      ...(dropEarly ? { early: null, earlyRemoved: { ...p.early, removedBy: admin.name, removedAt: at, why: `The amount was changed to ${rand(amt)}: nothing is left over after what it pays` } } : {}),
      amountFixedBy: { by: admin.name, byEmail: admin.email, at, was },
      fixes: (Array.isArray(p.fixes) ? p.fixes : []).concat([{ what: 'amount', was, now: amt, reason: 'the slip shows this amount', by: admin.name, byEmail: admin.email, at }]).slice(-20) });
    log(sid, admin, 'Changed the amount of a waiting payment', `${p.no} ${p.bp}: ${rand(was)} to ${rand(amt)} (the slip)${noHelp ? `; the ${rand(help)} to help finish for ${rules.helpsOf(p1).map((h) => h.no).join(' and ')} no longer fits and is not given` : ''}${earlyNote ? `; ${earlyNote}` : ''}`, tx);
    return { no: p.no, amount: amt, was, items: its, plan, due, checks, ...(held ? { held: held.pairs } : {}), ...(earlyNote ? { early: earlyNote } : {}) };
  });
});

/**
 * Shared by every way an admin records money: checks the items and amount, then files a to-check payment for a different
 * admin to confirm. With no items chosen it is for everything owed (oldest first), or, with nothing owed, paid ahead.
 * Stores the plan (rules.allocate now) so the confirm card can show where the money goes.
 * claim (2.30.0, money from a bank line): { refs, check(snaps), write(tx, no, bp) }. The payment, its number and the bank line's
 * record are saved in one transaction that reads refs first; check fails when the line was already used. So the same line
 * recorded twice at once (two admins, or Claude and an admin, or a page sent twice) gives one payment, never two.
 */
export async function filePayment(sid, admin, society, args) {
  const { member, amt, its, plan, held, anyway, warn, f, row } = await preparePayment(sid, admin, society, args);
  const { claim } = args;
  const payRef = (no) => db().doc(`societies/${sid}/payments/${no}`);
  let no;
  if (claim) {
    // A bank line: no file. Read the line's record, take the number and save both, all in one go (claim above).
    no = await db().runTransaction(async (tx) => {
      const snaps = [];
      for (const r of claim.refs) snaps.push(await tx.get(r));
      await claim.check(snaps, tx);
      const t = await takeNo(tx, sid, 'nextPay', 'P-', payRef);
      t.save();
      tx.create(payRef(t.no), row(t.no, ''));
      claim.write(tx, t.no, member.bp, snaps);
      return t.no;
    });
  } else {
    no = await nextNo(sid, 'nextPay', 'P-', payRef); // a number that already has a payment is skipped (takeNo)
    let path = '';
    if (f) { path = `societies/${sid}/payments/${no}/${no} ${member.bp}${f.ext}`; await env.files.upload(path, f.buf, f.type); }
    await payRef(no).create(row(no, path)); // a new number is never used twice; create says so if it ever were
  }
  if (anyway) await log(sid, admin, 'Saved a possible duplicate', `${no} ${member.bp} ${rand(amt)}: ${warn}`.slice(0, 500));
  return { no, bp: member.bp, amt, items: its, plan, ...(held ? { held: held.pairs } : {}) };
}

/**
 * 2.58.0: everything filePayment checks and works out before it saves, with nothing saved: { member, amt, its, plan, held, warn,
 * anyway, f (the file, if any), row(no, path) (the payment as it is saved) }. Bank vs app's split (adminbankfix.js) prepares one
 * payment for each member this way and saves them all, with the bank line's tie, in one transaction.
 */
export async function preparePayment(sid, admin, society, { bp, items, amount, paidOn, method, from, source, file, note, allowDup, bankRef, topUp }) {
  const { member, pend, owed } = await owedNow(sid, society, bp);
  const amt = Math.round(Number(amount) * 100) / 100; // 2.30.0: to the cent, as on the slip or the bank line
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
  const a = rules.planFor(amt, its, owed, society, { keepRound: rules.keepsRound({ method, from, ...(topUp ? { topUpOf: topUp.of } : {}) }) });
  const over = rules.overLimitNote(a.credit, rules.creditRoom(society, member, pend), society.levy); // money already paid: kept, never refused
  const f = file && file.data ? takeFile(file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please use a photo of the slip.') : null;
  const fileHash = f ? await bytesHash(f.buf) : '';
  // Possible doubles: the same member and amount within 2 days or paid on the same date (a member upload and an admin, or two
  // admins, entering the same money). Kept on the payment for the admin who confirms it; the admin recording it is asked first.
  const mine = (await db().collection(`societies/${sid}/payments`).where('bp', '==', member.bp).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  const doubles = rules.possibleDoubles({ bp: member.bp, amount: amt, paidOn, ...(topUp ? { topUpOf: topUp.of, topUp } : {}) }, mine).map(rules.doubleOf); // 2.83.0: never its own first payment
  // The same proof sent twice, or a possible double: ask before saving it again. Saved anyway after the warning: noted on
  // the payment for the admin who confirms it, and in the admin log.
  let warn = '';
  if (fileHash) {
    const same = (await db().collection(`societies/${sid}/payments`).where('fileHash', '==', fileHash).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data()).find((x) => !['rejected', 'undone', 'withdrawn'].includes(x.status));
    if (same) warn = `this proof was already used for ${same.no} (${same.bp}, ${rand(same.amount)}).`;
  }
  const when = (d) => { const h = d.at ? Math.max(0, Math.round((Date.now() - d.at) / 36e5)) : null; return h == null ? `paid on ${d.paidOn || paidOn}` : h < 1 ? 'less than an hour ago' : h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`; };
  if (!warn && doubles.length) {
    const d = doubles[0];
    warn = `${member.bp} already has ${d.no} for ${rand(d.amount)} (${d.by === 'the member' ? 'from the member' : 'recorded by ' + d.by}, ${when(d)}). Same slip?`;
  }
  // The new payment as it would be saved: if it may be the same money as an earlier one (rules.doubleStops), it is held: nobody
  // can confirm it until an admin decides on the Doubles page. Becoming paid ahead within 3 days of about the same amount needs
  // a reason and the bank line there (2.6.0).
  const plan = { paid: a.paid, took: a.took, credit: a.credit, roundup: a.roundup, short: a.short, parts: a.parts };
  const draft = { bp: member.bp, amount: amt, paidOn, items: its, plan, fileHash, doubles, status: 'to-check', receivedAt: new Date(), source: SOURCES.includes(source) ? source : 'cash', method, from, ...(topUp ? { topUpOf: topUp.of, topUp } : {}) }; // 2.88.2: with its lines (rules.ownLineTopUps)
  const stops = rules.doubleStops(draft, { ...(await stopContext(sid, draft)), member });
  const second = stops.find((s) => s.line);
  if (!warn && second) {
    const d = rules.doubleOf(mine.find((x) => x.no === second.no) || second);
    warn = `${member.bp} already has ${d.no} for ${rand(d.amount)} (${d.by === 'the member' ? 'from the member' : 'recorded by ' + d.by}, ${when(d)}), and this one would be paid ahead. Same money?`;
  }
  // 2.102.0 (slipmatch.js): the money of a bank line that the member sent a slip for already, still waiting (up to 3 days from the line's
  // date, however long ago it was sent): the admin is told to use that payment. And a slip for a payment recorded from the bank already.
  const bank = stops.filter((s) => s.kinds.includes('bank')).map((s) => mine.find((x) => x.no === s.no))[0];
  if (bank && !(warn && fileHash && /^this proof/.test(warn))) {
    const said = `${member.bp} already has ${bank.no} for ${rand(bank.amount)} (${bank.recordedByName ? 'recorded by ' + bank.recordedByName : 'from the member'}, ${when(rules.doubleOf(bank))})`;
    warn = !isBank(source) ? `${said}, from the bank statement and with no slip. Save this one and it is held: then choose "Same payment: link the slip to ${bank.no}" on the Doubles page.`
      : `${said}, waiting for a check. This bank line may be that payment.`;
  }
  if (warn && !allowDup) fail(`Possible duplicate: ${warn}`);
  const anyway = warn ? `Saved anyway by ${admin.name} after the warning: ${warn}` : '';
  const held = heldNote(stops);
  const heldTxt = held ? `Held: decide on the Doubles page before confirming (${held.pairs.join(', ')})` : '';
  const checks = [anyway, heldTxt, rules.amountNote(amt, due, { ahead: its.every((x) => /^ADV/.test(x)), keepRound: rules.keepsRound({ method, from, ...(topUp ? { topUpOf: topUp.of } : {}) }), cash: rules.cashPaid({ method, from }) }), over, rules.doubleNote(doubles), note || ''].filter(Boolean).join('; ');
  const row = (no, path) => ({
    no, bp: member.bp, member: `${member.name} ${member.surname}`.trim(), items: its, amount: amt, due, plan, paidOn, method, from,
    recordedBy: admin.email, recordedByName: admin.name, ...(admin.via ? { recordedVia: admin.via } : {}), source: SOURCES.includes(source) ? source : 'cash', file: path, fileHash, checks, doubles,
    ...(held ? { held } : {}), ...(cleanRef(bankRef) ? { bankRef: cleanRef(bankRef) } : {}), ...(topUp ? { topUpOf: topUp.of, topUp } : {}),
    status: 'to-check', receivedAt: FieldValue.serverTimestamp(),
  });
  return { member, amt, its, plan, held, warn, anyway, f, row };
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
  await log(sid, admin, how === 'Cash to an admin' ? 'Recorded cash' : 'Recorded payment', `${r.no} ${r.bp} ${rand(r.amt)} (${how})`);
  return { payNo: r.no, items: r.items, plan: r.plan, ...(r.held ? { held: r.held } : {}) };
});

/**
 * What "Read the proof" found (amounts, dates, times, the reference the payer typed), kept on the payment so the money check can
 * use it: the reference links a bank line in someone else's name, and the time orders payments within a day. Only a help.
 */
export const adminSaveProofFacts = onCall(async (req) => {
  const { sid, no, facts } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!/^P-\d{4,6}$/.test(String(no || ''))) fail('Unknown payment.');
  const f = facts || {};
  const list = (a, re) => (Array.isArray(a) ? a : []).map(String).filter((x) => re.test(x)).slice(0, 5);
  const proofRead = { amounts: (Array.isArray(f.amounts) ? f.amounts : []).map(Number).filter((v) => v > 0 && v < 100000).slice(0, 5),
    dates: list(f.dates, /^20\d\d-\d\d-\d\d$/), times: list(f.times, /^\d\d:\d\d$/), ref: cleanRef(f.ref), accounts: list(f.accounts, /^\d{4}$/),
    edited: String(f.edited || '').replace(/[^\w .,:…'’()\-]/g, ' ').slice(0, 120), at: new Date() };
  // 2.75.0, a cash deposit slip: its time (the order of the day's bank lines), where it was paid and the depositor's name as printed
  // (the bank line often shows the same words). Letters, digits and spaces only, as the reference.
  const time = /^\d\d:\d\d$/.test(String(f.time || '')) ? String(f.time) : proofRead.times[0] || '';
  if (time) proofRead.time = time;
  if (f.kind === 'deposit') { proofRead.kind = 'deposit'; const w = cleanRef(f.where), d = cleanRef(f.depositor); if (w) proofRead.where = w; if (d) proofRead.depositor = d; }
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
    up.checks = [p.checks || '', ...fresh.map((x) => `Same slip as ${x.no} (${x.bp}, ${rand(x.amount)}, ${x.status === 'confirmed' ? 'confirmed' : 'waiting for a check'})`)].filter(Boolean).join('; ');
  }
  // What the slip itself says that needs a look (checks.js): saved by editing software, paid into another account, or dated
  // before the contribution it pays was opened (an old slip used again?).
  const calls = (p.items || []).some((x) => /^L-/.test(x)) ? (await db().collection(`societies/${sid}/calls`).get()).docs.map((d) => d.data()) : [];
  const flags = [proofRead.edited, accountNote(proofRead.accounts, (society.bank || {}).accountNumber), slipBeforeCall(proofRead.dates, p.items, calls)]
    .filter((x) => x && !String(up.checks || p.checks || '').includes(x));
  if (flags.length) up.checks = [up.checks || p.checks || '', ...flags].filter(Boolean).join('; ');
  await ref.update(up);
  // 2.64.0: logged, with what it found (the slip's own words are on the payment, not here).
  await log(sid, admin, 'Read a slip on the phone', `${no} ${p.bp}${fresh.length ? `: same slip as ${fresh.map((x) => x.no).join(', ')}` : ''}${flags.length ? `${fresh.length ? ';' : ':'} ${flags.length} ${flags.length === 1 ? 'thing' : 'things'} to look at` : ''}`);
  return { ok: true, flags, same: same.map((x) => ({ no: x.no, bp: x.bp, amount: Number(x.amount), status: x.status })), ...(askKind(p, proofRead) ? { askKind: true } : {}) };
});

/**
 * 2.75.0: the slip looks like a cash deposit slip but the payment says EFT (the member's choice), and nobody has answered yet: the admin
 * is asked "This looks like a cash deposit slip. Is it?" (adminSetPayMethod). Only a question: nothing changes until a person answers.
 */
export const askKind = (p, read) => !!(p && p.method === 'EFT' && !p.methodChecked && read && read.kind === 'deposit');

/**
 * 2.75.0: a full admin says how a payment was really paid: EFT or a cash deposit (the slip shows it), for a payment waiting for a check
 * or confirmed. Only between these two: never cash to an admin, never a payment recorded from the bank statement. The money, what it
 * pays and its checks do not change; the method decides how the app looks for its bank line (depositmatch.js). Kept on the payment
 * (methodChecked: who, when, what it was) and logged; never the admin's own membership.
 */
export const adminSetPayMethod = onCall(async (req) => {
  const { sid, no, method } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^P-\d{4,6}$/.test(String(no || ''))) fail('Unknown payment.');
  if (!['EFT', 'Cash deposit'].includes(method)) fail('Choose EFT or Cash deposit.');
  const ref = db().doc(`societies/${sid}/payments/${no}`);
  const was = await db().runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data();
    if (!p) fail('Unknown payment.');
    notOwnBp(admin, p.bp, 'this payment', 'change');
    if (!['to-check', 'confirmed'].includes(p.status)) fail('Only a payment waiting for a check or confirmed can be changed.');
    if (!['EFT', 'Cash deposit'].includes(p.method)) fail('Only a payment sent as EFT or a cash deposit can be changed here.');
    tx.update(ref, { method, methodChecked: { by: admin.name, at: new Date(), was: p.method } });
    return p;
  });
  await log(sid, admin, 'Payment method set', `${no} ${was.bp}: ${was.method === method ? `${method}, as the member said` : `${was.method} to ${method}`}. The money did not change`);
  return { ok: true, method };
});

/**
 * Save a proof file for a payment (adminPaymentProof, and a super admin's fix in adminsuper.js). The same proof already used on
 * another live payment is refused unless allowDup. Returns the stored path and the file's hash; the caller updates the payment.
 */
export async function saveProof(sid, p, file, allowDup) {
  const f = takeFile(file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please use a photo or a smaller PDF.');
  const fileHash = await bytesHash(f.buf);
  if (allowDup !== true) {
    const same = (await db().collection(`societies/${sid}/payments`).where('fileHash', '==', fileHash).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data()).find((x) => x.no !== p.no && !['rejected', 'undone', 'withdrawn'].includes(x.status));
    if (same) fail(`Possible duplicate: this proof was already used for ${same.no} (${same.bp}, ${rand(same.amount)}).`);
  }
  const path = `societies/${sid}/payments/${p.no}/${p.no} ${p.bp} proof-${Date.now()}${f.ext}`;
  await env.files.upload(path, f.buf, f.type);
  return { path, fileHash };
}

/**
 * Add the proof to a payment that is waiting for a check (for example a picture of the bank statement line, when it was
 * recorded from the statement or sent with no proof). Full admins; replacing a proof is allowed and logged. The same proof
 * already used on another payment is refused unless allowDup. Claude (the robot) may add a proof only where there is none, also
 * to a confirmed payment (rules.proofAddBlock). On a confirmed payment only the file and who added it are stored: its status,
 * amount, items, holds and credit stay as they are.
 */
export const adminPaymentProof = onCall(async (req) => {
  const { sid, no, file, allowDup } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  const robot = admin.robot === true;
  if (!/^P-\d{4,6}$/.test(String(no || ''))) fail('Payment not found.');
  const ref = db().doc(`societies/${sid}/payments/${no}`);
  const p = (await ref.get()).data();
  // Nobody checks a confirmed payment again, so there the robot may not pass a possible duplicate.
  const blockFor = (x) => rules.proofAddBlock(x, robot) || (robot && x.status === 'confirmed' && allowDup === true
    ? 'This payment is already confirmed and nobody checks it again, so Claude (the robot) cannot add a proof that may be a duplicate. A person can do it.' : '');
  if (blockFor(p)) fail(blockFor(p));
  const { path, fileHash } = await saveProof(sid, p, file, allowDup).catch((e) => {
    // Say plainly to the robot that this picture belongs to another payment (the words stay "Possible duplicate" first).
    if (robot && /^Possible duplicate/.test(String(e.message))) fail(`${e.message} Claude (the robot) did not add it: use the picture of this payment's own statement line.`);
    throw e;
  });
  // Written only if the payment still allows it (another admin may have decided it, or a proof arrived, while the file was saved).
  const status = await db().runTransaction(async (tx) => {
    const now = (await tx.get(ref)).data();
    if (blockFor(now)) fail(blockFor(now));
    tx.update(ref, { file: path, fileHash, proofAddedBy: admin.name, proofAddedByEmail: admin.email, proofAddedVia: admin.via || null, proofAddedAt: new Date() });
    log(sid, admin, now.file ? 'Replaced the proof of a payment' : now.status === 'confirmed' ? 'Added the proof of a payment (confirmed)' : 'Added the proof of a payment', `${no} ${now.bp}`, tx);
    return now.status;
  });
  return { ok: true, file: path, status };
});

/* ---------------- bank deposits that are not linked to a member ---------------- */

const depPub = (d) => ({ id: d.id, date: d.date, desc: d.desc, amount: d.amount, group: d.group || '', hint: d.hint || '', status: d.status || 'open', bp: d.bp || '', payNo: d.payNo || '' });

/** A deposit saved by "Record from the statement" (its id is a hash of the line). The others were added by hand. */
const fromStatement = (id) => /^line[0-9a-f]{24}$/.test(String(id || ''));
/** Payments by number, read together. */
async function paysOf(sid, nos) {
  const list = [...new Set(nos)].filter((n) => /^P-\d{4,6}$/.test(String(n || '')));
  const snaps = list.length ? await db().getAll(...list.map((n) => db().doc(`societies/${sid}/payments/${n}`))) : [];
  return Object.fromEntries(snaps.filter((s) => s.exists).map((s) => [s.data().no, s.data()]));
}
/** An unlinked deposit that was linked to a payment (p) which was rejected or undone, so it can be linked again (lineHeld). */
const freeAgain = (d, p, line = null) => d.status === 'assigned' && !fromStatement(d.id) && !lineHeld(d, p, line);
const LINE_KEY = /^L[0-9a-f]{16}$/;
/** 2.85.1: the saved bank lines (bankLines) of these deposits that keep their line's key, read together: { [key]: line }. */
async function depositLines(sid, deps) {
  const keys = [...new Set((deps || []).map((d) => String((d && d.lineKey) || '')).filter((k) => LINE_KEY.test(k)))];
  const snaps = keys.length ? await db().getAll(...keys.map((k) => db().doc(`societies/${sid}/bankLines/${k}`))) : [];
  return Object.fromEntries(snaps.map((x, i) => [keys[i], x.exists ? x.data() : null]).filter(([, v]) => v));
}

/**
 * What is already here for this date and amount: other deposits, and saved bank lines (statementLines) tied to a payment that is
 * confirmed or waiting. One bank line recorded in two places would be counted twice, for two members. how: 'record' (from the
 * statement) only at deposits added by hand, linked or not, because many members pay the same amount on the same day and each
 * statement line is already used once only; 'link' only at what is a payment already. Returns [{ id, words, open }].
 * 2.92.8: "Add a deposit" ('add') is gone (every statement upload keeps every line), and a deposit typed by hand that an admin closed
 * into its saved line (ON_LINE, olddeposits.js) is that line: it never stops the line being recorded.
 */
async function sameMoney(sid, how, { date, amount, id = '', robot = false }) {
  const hit = (x) => Math.abs(Number(x) - amount) < 0.005;
  const get = async (c, f) => (await db().collection(`societies/${sid}/${c}`).where(f, '==', date).limit(ledger.LEDGER_MAX).get()).docs.map((s) => ({ ...s.data(), id: s.id })).filter((x) => hit(x.amount));
  const deps = (await get('deposits', 'date')).filter((d) => d.id !== id && d.status !== 'set aside' && d.status !== ON_LINE && (how !== 'record' || d.status === 'open' || !fromStatement(d.id)));
  const lines = how === 'record' ? [] : (await get('statementLines', 'd')).filter((l) => /^L/.test(l.id));
  const [pays, held] = await Promise.all([paysOf(sid, [...deps.map((d) => d.payNo), ...lines.flatMap((l) => l.payNos || [])]), depositLines(sid, deps)]);
  const live = (n) => pays[n] && !['rejected', 'undone', 'withdrawn'].includes(pays[n].status);
  const said = (t) => (robot ? '' : ` ("${String(t || '').slice(0, 60)}")`);
  const out = [], seen = new Set();
  for (const d of deps) {
    if (d.status === 'assigned' && lineHeld(d, pays[d.payNo], held[d.lineKey])) { out.push({ id: d.id, words: `${d.payNo} for ${d.bp}` }); seen.add(d.payNo); }
    else if (how !== 'link') out.push({ id: d.id, words: `a bank deposit not linked to a member yet${said(d.desc)}`, open: true });
  }
  for (const l of lines) {
    const nos = (l.payNos || []).filter(live);
    if (nos.length && nos.some((n) => !seen.has(n))) out.push({ id: l.id, words: nos.length ? `${nos.join(' and ')} for ${l.bp || pays[nos[0]].bp}` : `a bank line saved as${said(l.note)}` });
    nos.forEach((n) => seen.add(n));
  }
  return out;
}
/**
 * Stops when the same date and amount is already here (sameMoney), unless the admin says it is a second bank line and why (at least
 * 10 letters; Claude cannot). had: what was said when the deposit was added, so linking it does not ask again. Returns what is kept
 * on the deposit: { why, of, by, byEmail, at }, or null when nothing else is here.
 */
async function secondLine(sid, admin, how, x, why, had = null) {
  const others = (await sameMoney(sid, how, { ...x, robot: admin.robot === true })).filter((o) => !((had && had.of) || []).includes(o.id));
  if (!others.length) return had;
  const w = String(why || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (w.length >= 10 && !admin.robot) return { why: w, of: [...((had && had.of) || []), ...others.map((o) => o.id)].slice(0, 50), by: admin.name || 'Admin', byEmail: admin.email, at: new Date() };
  const list = others.slice(0, 3).map((o) => o.words).join('; ') + (others.length > 3 ? `; and ${others.length - 3} more` : '');
  return fail(`Same date and amount: ${rand(x.amount)} on ${x.date} is already here as ${list}. If it is the same bank line, stop${others.some((o) => o.open) ? (how === 'record' ? ' and link that deposit' : ': it is on the list already') : ': it is counted already'}. `
    + (admin.robot ? 'If the bank shows it a second time, a person records it.' : 'If the bank shows it a second time, say why in at least 10 letters.'));
}
/** The same, for the admin who checks the payment. */
const secondNote = (s) => (s ? `Second bank line of the same date and amount, says ${s.by}: ${s.why}` : '');

/**
 * Every deposit, and the open ones by date. One whose payment was rejected or undone is money nobody has: it is open again (freeAgain),
 * with the payment it was (was). rows: every deposit ({ id, ...data }), read when not given. 2.92.8: shared with adminolddeposits.js.
 */
export async function depositList(sid, rows = null) {
  const deps = rows || (await ledger.readAll(db().collection(`societies/${sid}/deposits`), 'id', 'bank deposits')).map((d) => ({ id: d.id, ...d.data() }));
  const linked = deps.filter((d) => d.status === 'assigned' && !fromStatement(d.id));
  const [pays, held] = await Promise.all([paysOf(sid, linked.map((d) => d.payNo)), depositLines(sid, linked)]);
  const all = deps.map((d) => (freeAgain(d, pays[d.payNo], held[d.lineKey]) ? { ...depPub(d), status: 'open', bp: '', payNo: '', was: d.payNo } : depPub(d)));
  const open = all.filter((d) => d.status === 'open').sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return { all, open };
}

export const adminDeposits = onCall(async (req) => {
  const { sid } = req.data || {};
  await asAdmin(req, sid, { robot: true });
  const { all, open } = await depositList(sid);
  return { open, done: all.length - open.length, total: open.reduce((t, d) => t + Number(d.amount || 0), 0) };
});

/**
 * 2.86.0 (the review of #335): a line tied to money added by hand, or a line a payment was moved off while that move can be put back
 * (linemove.movedOffStop), is never linked as a deposit. Throws the refusal. 2.92.8: also for a deposit closed into its line.
 */
export function notHeldLine(line) {
  if (handTied(line)) fail(HAND_TIED);
  const moved = movedOffStop(line) || lineInGroup(line); // 2.101.0: nor a line in a joining fees group (oneLineOf reads it)
  if (moved) fail(moved);
}
/**
 * 2.85.0 (the security review of #331): the one saved money-in bank line of this date and amount, or null when none or more than one
 * fits. A deposit added or linked by hand that is a line tied to money added by hand (banklines.handTied) would count that money twice,
 * so it is refused. tx: read the line again in that save.
 */
async function oneLineOf(sid, date, amount, tx = null) {
  const c = (v) => Math.round(Number(v || 0) * 100);
  const docs = (await db().collection(`societies/${sid}/bankLines`).where('d', '==', String(date || '')).limit(200).get()).docs;
  const fit = docs.map((d) => ({ ...d.data(), key: d.id })).filter((l) => c(l.in) > 0 && c(l.in) === c(amount) && !(c(l.out) > 0));
  if (fit.length !== 1) return null;
  // 2.101.0: with the joining fees group it is in, if any (kept on its statementLines record).
  const tRef = db().doc(`societies/${sid}/statementLines/${fit[0].key}`), grouped = (t) => (t.exists && t.data().joinGroup ? { joinGroup: t.data().joinGroup } : {});
  if (!tx) return { ...fit[0], ...grouped(await tRef.get()) };
  const [snap, t] = await tx.getAll(db().doc(`societies/${sid}/bankLines/${fit[0].key}`), tRef);
  return snap.exists ? { ...snap.data(), key: fit[0].key, ...grouped(t) } : null;
}

/** Link a deposit to a member: files a to-check payment (a different admin confirms), or sets the deposit aside. */
export const adminDepositAssign = onCall(async (req) => {
  const { sid, id, bp, items, ignore, reason, allowDup, secondWhy } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const ref = db().doc(`societies/${sid}/deposits/${String(id || '').replace(/[^A-Za-z0-9]/g, '')}`);
  const cur = await ref.get();
  if (!cur.exists) fail('That deposit was not found.');
  const d = cur.data();
  // 2.30.0: checked again in the transaction that saves it, so two admins pressing at once deal with it once.
  // Its payment was rejected or undone: free again (freeAgain), unless it was the same money as another payment.
  const stillOpen = async (snap, tx = null) => {
    const x = snap.exists ? snap.data() : null;
    if (!x) fail('That deposit was not found.');
    const again = x.status === 'assigned' && !fromStatement(ref.id) && !(await lineHolder(sid, x, tx));
    if (x.status && x.status !== 'open' && !again) fail(`That deposit has already been dealt with${x.payNo ? ` (recorded as ${x.payNo})` : ''}.`);
    return x;
  };
  await stillOpen(cur);
  if (ignore) {
    if (String(reason || '').trim().length < 3) fail('Say why it is being set aside (for example "not a member payment").');
    // 2.92.8 (the review of #365): never when it is the free line of its exact date and amount (This statement would hide that money).
    const block = await asideBlock(sid, ref.id);
    if (block) fail(block);
    await db().runTransaction(async (tx) => {
      await stillOpen(await tx.get(ref), tx);
      tx.update(ref, { status: 'set aside', note: String(reason).trim().slice(0, 120), by: admin.name || 'Admin', decidedAt: new Date() });
    });
    await log(sid, admin, 'Set aside a deposit', `${rand(d.amount)} ${d.desc}`);
    return { ok: true };
  }
  notHeldLine(await oneLineOf(sid, d.date, d.amount)); // 2.85.0 and 2.86.0, and again in the save
  const second = await secondLine(sid, admin, 'link', { date: d.date, amount: Number(d.amount), id: ref.id }, secondWhy, d.second || null);
  const r = await filePayment(sid, admin, society, { bp, items, amount: d.amount, paidOn: d.date, method: 'Bank deposit', from: `Bank statement: ${d.desc}`.slice(0, 120), source: 'deposit',
    note: secondNote(second), allowDup: allowDup === true,
    claim: { refs: [ref], check: async ([snap], tx) => { const x = await stillOpen(snap, tx); notHeldLine(await oneLineOf(sid, x.date, x.amount, tx)); return x; },
      write: (tx, no, mbp, [snap]) => {
        const x = snap.data(), was = (x.before || []).concat(x.payNo || []); // the payments it was on before
        tx.update(ref, { status: 'assigned', bp: mbp, payNo: no, by: admin.name || 'Admin', decidedAt: new Date(), ...(was.length ? { before: [...new Set(was)] } : {}), ...(second ? { second } : {}) });
      } } });
  await log(sid, admin, 'Linked a deposit', `${r.no} ${r.bp} ${rand(r.amt)}${second ? ` · ${secondNote(second)}` : ''}`);
  return { payNo: r.no, items: r.items, plan: r.plan, ...(r.held ? { held: r.held } : {}) };
});

/**
 * Why a bank line already recorded as a payment cannot be recorded again, or '' when it is free (2.48.0): its payment was rejected or
 * undone, and not because it was the same money as another payment (then the line is that payment's). Before, a line stayed used for
 * ever, so when a payment was rejected for the wrong member the right member's could not be recorded from it.
 */
export async function lineHolder(sid, d, tx) {
  const no = String(d.payNo || '');
  if (!/^P-\d{4,6}$/.test(no)) return 'This statement line was already recorded.';
  const ref = db().doc(`societies/${sid}/payments/${no}`);
  const k = String(d.lineKey || ''), lref = LINE_KEY.test(k) ? db().doc(`societies/${sid}/bankLines/${k}`) : null;
  const get = (r) => (r ? (tx ? tx.get(r) : r.get()) : null);
  const [ps, ls] = await Promise.all([get(ref), get(lref)]);
  return lineHeld(d, ps.data(), ls && ls.exists ? ls.data() : null);
}
/**
 * The same for a payment already read (pure). A bank line repair says "Same money as hand credit …": then it is that credit's.
 * line: the deposit's saved bank line (bankLines/{lineKey}), when it keeps one. 2.85.1 (the review of 2.85.0): a line that still holds a
 * removed copy (removeCopy, handTie.copy) is held, whatever its payment's status: that copy's money is counted already, and recording
 * the line again would bring back the copy two admins removed.
 */
export function lineHeld(d, p, line = null) {
  const no = String(d.payNo || '');
  if (!p || !['rejected', 'undone', 'withdrawn'].includes(p.status)) return `This statement line was already recorded as ${no}.`; // 2.82.0: withdrawn frees it too
  const moved = movedOffStop(line); // 2.86.0: a line a payment was moved off, while that move can be put back
  if (moved) return moved;
  const copy = line && line.handTie && line.handTie.copy;
  if (copy) return `This bank line holds ${copy}, a copy two admins removed${line.handTie.prop ? ` (${line.handTie.prop})` : ''}: its money is counted already.`;
  const same = sameMoneyAs(p, d);
  return same ? `This statement line was recorded as ${no}, which was ${p.status} because it is the same money as ${same}.${/^P-/.test(same) ? ` A super admin can move the line to ${same}.` : ''}` : '';
}

/**
 * A member paid with their BP number as the reference but sent no proof: record it straight from the bank statement line.
 * Pays what they owe if the amount fits, otherwise counts as contributions in advance. The same line can only be used once.
 * Claude (the robot) may do this too: it shows as "Claude for <owner>" and counts as recorded by that owner, so a different
 * admin confirms it.
 */
export const adminRecordFromStatement = onCall(async (req) => {
  const { sid, bp, amount, date, line, items, amounts, allowDup, secondWhy, key, fee } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true, robot: true });
  const text = String(line || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (text.length < 6) fail('The statement line is missing.');
  const amt = Math.round(Number(amount) * 100) / 100; // 2.30.0: to the cent, as on the bank line (before, R75.50 became R76)
  // 2.30.0: with no date on the line, today in South Africa (before, the UTC day: yesterday between midnight and 02:00).
  const paidOn = rules.validPastDate(String(date || ''), 2020) ? String(date) : rules.saDay(Date.now());
  // The line's key: its date and every amount on it (money in and the running balance after it), so the same line from
  // another download of the statement, where the description may be cut at a different place, is still caught. Lines
  // recorded before this key existed are found by their text.
  const nums = (Array.isArray(amounts) ? amounts : []).map(Number).filter((v) => Number.isFinite(v)).slice(0, 6);
  const textId = 'line' + (await bytesHash(new TextEncoder().encode(text))).slice(0, 24);
  const id = nums.length >= 2 ? 'line' + (await bytesHash(new TextEncoder().encode(`${paidOn}|${nums.map((v) => v.toFixed(2)).join('|')}`))).slice(0, 24) : textId;
  const ref = db().doc(`societies/${sid}/deposits/${id}`);
  const deps = id === textId ? [ref] : [ref, db().doc(`societies/${sid}/deposits/${textId}`)];
  // 2.56.0, one key per bank line: Bank vs app (and since 2.72.2 the money check) sends the line's key (reconcile.js lineKey, from its date, amounts, fee and balance). It
  // must be this line's, it is kept on the deposit, and a line already tied to a payment in the money check is not recorded again.
  const lk = key ? String(key) : '';
  if (lk && (nums.length < 2 || lineKey({ d: paidOn, in: nums[0], out: 0, fee: Number(fee || 0), bal: nums[1] }) !== lk)) fail('This bank line does not match its key. Choose the statement again.');
  const slRef = lk ? db().doc(`societies/${sid}/statementLines/${lk}`) : null;
  // 2.85.0: the saved line too: one tied to money added by hand (tieHandMoney) is that money, never recorded again.
  const blRef = lk ? db().doc(`societies/${sid}/bankLines/${lk}`) : null;
  const refs = slRef ? [...deps, slRef, blRef] : deps;
  // 2.30.0: "already recorded as P-…". Checked here for a quick answer, and again in the transaction that saves the payment (claim).
  // 2.48.0: a line whose payment was rejected or undone is free again, unless it is the same money as another payment (lineHolder).
  const used = async (all, tx = null) => {
    const snaps = all.slice(0, deps.length), sl = slRef ? all[deps.length] : null, bl = blRef ? all[deps.length + 1] : null;
    if (bl && bl.exists && handTied(bl.data())) fail(HAND_TIED);
    // 2.86.0 (the review of #335): a line a payment was moved off is not recorded while that move can be put back. With no key, the one
    // saved line of this date and amount.
    const one = bl ? (bl.exists ? bl.data() : null) : await oneLineOf(sid, paidOn, amt, tx), moved = movedOffStop(one) || lineInGroup(one); // 2.101.0: nor one in a joining fees group
    if (moved) fail(moved);
    if (sl && sl.exists) {
      const nos = (sl.data().payNos || []);
      if (sl.data().joinGroup) fail(lineInGroup(sl.data())); // 2.101.0
      // 2.72.2 (a hands-on test: the money check's "Record all" recorded lines just marked "Dealt with"): a line with a note and no
      // payment was dealt with by a person (or Claude, with a reason). It is not recorded until it is put back on the list.
      if (!nos.length) fail(`This bank line already has a note (dealt with${sl.data().note ? `: "${String(sl.data().note).slice(0, 60)}"` : ''}). Put it back on the list first if that is wrong.`);
      const live = nos.length ? (await Promise.all(nos.map((n) => (tx ? tx.get(db().doc(`societies/${sid}/payments/${n}`)) : db().doc(`societies/${sid}/payments/${n}`).get())))).filter((x) => x.exists && ['confirmed', 'to-check'].includes(x.data().status)).map((x) => x.data().no) : [];
      if (live.length) fail(`This bank line is already tied to ${live.join(' and ')}. If that is wrong, put it back in Bank vs app first.`);
    }
    for (const x of snaps.filter((c) => c.exists)) {
      const why = await lineHolder(sid, x.data(), tx);
      if (why) fail(why);
    }
  };
  await used(await Promise.all(refs.map((r) => r.get())));
  const second = await secondLine(sid, admin, 'record', { date: paidOn, amount: amt, id }, secondWhy);
  // 2.86.0: after the put-back time, a line a payment was moved off only warns the admin who checks it.
  const movedWarn = movedOffNote(blRef ? (await blRef.get()).data() : await oneLineOf(sid, paidOn, amt));
  // How the member was found on the line, for the confirming admin: their BP number, or only their name (the money check).
  const num = Number(codes.normBp(bp).replace(/\D/g, ''));
  const byBp = num > 0 && new RegExp(`(?:bp[\\s\\-.:no]*|\\b)0*${num}(?!\\d)`, 'i').test(text.replace(/\d{1,3}(?:[ ,]\d{3})*[.,]\d{2}/g, ' '));
  // No items: what they owe (oldest first, extra kept as credit), or with nothing owed, paid ahead.
  const r = await filePayment(sid, admin, society, { bp, items, amount: amt, paidOn, method: 'Bank deposit', from: `Bank statement: ${text}`.slice(0, 120), source: 'statement',
    note: `Recorded by ${admin.name} from the bank statement (${byBp ? 'BP number' : 'the member\'s name, no BP number'} in the reference).${second ? ` ${secondNote(second)}` : ''}${movedWarn}`, allowDup: allowDup === true,
    claim: { refs, check: used, write: (tx, no, mbp, snaps) => {
        const was = snaps.slice(0, deps.length).filter((s) => s.exists).flatMap((s) => (s.data().before || []).concat(s.data().payNo || [])); // the payments it was on before
        const row = { id, date: paidOn, desc: text, amount: amt, status: 'assigned', bp: mbp, payNo: no, by: admin.name, at: new Date(), decidedAt: new Date(), ...(was.length ? { before: [...new Set(was)] } : {}), ...(second ? { second } : {}), ...(lk ? { lineKey: lk } : {}) };
        if (snaps[0].exists) tx.set(ref, row); else tx.create(ref, row);
      } } });
  await log(sid, admin, 'Recorded from the bank statement', `${r.no} ${r.bp} ${rand(r.amt)}${second ? ` · ${secondNote(second)}` : ''}`);
  // 2.26.0, the payer register: what it says about this line, kept on the payment for the admin who checks it (admins only). A
  // reference that names one member while the register says this account pays for another is a warning, never a choice (one payment was counted twice this way on 16 Dec 2026).
  // 2.27.2: nothing is suggested for the register yet; that waits until the payment is confirmed (payerLearn).
  const check = await payerNote(sid, admin, { kind: 'statement', text, bp: r.bp });
  const payerCheck = check && (check.known || check.warn) ? { known: !!check.known, suggest: check.suggest || [], ...(check.payers ? { payers: check.payers } : {}), warn: check.warn || '', from: 'statement', at: new Date() } : null;
  if (payerCheck) await db().doc(`societies/${sid}/payments/${r.no}`).update({ payerCheck });
  if (payerCheck && payerCheck.warn) await log(sid, admin, 'Payer warning', `${r.no} ${r.bp}: ${payerCheck.warn}. No automatic choice: the admin who checks decides`);
  return { payNo: r.no, items: r.items, plan: r.plan, ...(r.held ? { held: r.held } : {}), ...(payerCheck ? { payerCheck } : {}) };
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.37.0: "Restore a payment undone by mistake" (the owner's request of 19 December 2026). A super admin asks for it, with a reason,
// on the member page (Super admin > Fix a payment); a different full admin approves it in To do > Needs your approval
// (fixes.js kind restorePayment, the same steps as undoing a confirmed payment). Only a payment undone as a copy of another one
// ("same money", undonePair) whose pair is still confirmed, once, and only when the bank line or the slip shows the money of both
// (restore.js restoreProof). The payment is confirmed again with the time it reached the app and the paid date it had; its money is
// applied as of now as a confirmation applies it; holds this money would have prevented are put right (restore.js restorePlan); a
// new ledger entry is added (pay-P-…-r2: entries are never changed); the bank line is tied to it. Claude (the robot) can do none of it.
// 2.104.0: a restore confirms the payment again, so it answers for its bank line as every confirm does (claim.js bankStop): when the money
// is shown by the slip alone, and a saved statement covers the paid date, the super admin also says why there is no bank line (noLineWhy,
// kept on the payment as noLine). To use a line instead, two admins tie it to the pair first: the restore then takes it.
// 2.39.1: the restore reads all of the member's payments, so every later hold is checked again with all her money (holdchain.js).
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, fail, db } from './core.js';
import { log, withMember, notOwnBp } from './adminauth.js';
import { asSuper, reasonOf } from './adminsuper.js';
import { askFix, registerFix } from './fixes.js';
import * as restore from './restore.js';
import { coveredBy, cleanNoLine } from './confirmline.js'; // 2.104.0

import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")
const payNo = (v) => { if (!/^P-\d{4,6}$/.test(String(v || ''))) fail('Payment not found.'); return String(v); };
const keep = (list, entry) => (Array.isArray(list) ? list : []).concat([entry]).slice(-20);
const S = (sid) => `societies/${sid}`;

/**
 * Super admins: ask to restore payment no (undone by mistake as the same money as its pair). dryRun: what it would do, saving nothing
 * (the asker sees it before sending): { dry: { no, bp, amount, pair, receivedAt, paidOn, items, paid, credit, creditNow, holds,
 * proof: { how, words, total, needsTick? } } }. Otherwise the reason (at least 3 letters) and, when the app cannot show the money of
 * both on a bank line or the slip, slipShowsAll: true with the slip's amount named in the reason. Nothing changes until a different
 * full admin approves it. Never for the super admin's own membership. noLineWhy (2.104.0): see the top; the dry run says when it is
 * needed (dry.noLine: the sentence).
 */
export const adminRestorePayment = onCall(async (req) => {
  const { sid, no, reason, slipShowsAll, noLineWhy, dryRun } = req.data || {};
  const { admin, society } = await asSuper(req, sid);
  const n = payNo(no);
  const f = await restoreFacts(sid, n);
  notOwnBp(admin, f.b.bp, 'a change to its payments');
  const ticked = slipShowsAll === true;
  const dry = dryPlan(f, society, { ticked, reason: String(reason || '') });
  const asked = noLineAsk(f, dry.proof);
  if (dryRun) return { ok: true, dry: { ...dry, ...(asked ? { noLine: asked } : {}) } };
  const why = reasonOf(reason);
  if (dry.proof.error) fail(dry.proof.error);
  const noLine = asked ? noLineOf(asked, noLineWhy) : '';
  const r = await askFix(sid, admin, { kind: 'restorePayment', data: { no: n, reason: why, slipShowsAll: ticked, ...(noLine ? { noLineWhy: noLine } : {}) }, key: n, bp: f.b.bp, reason: why, summary: `${summaryOf(dry)}${noLine ? ` · no bank line: ${noLine}` : ''}` });
  return { ...r, dry };
});
registerFix('restorePayment', { label: 'Restore a payment undone by mistake', run: (sid, admin, society, d) => restorePayment(sid, admin, society, d) });

/** 2.104.0: what a restore must say about the bank line, or '' (its proof is a bank line, or no saved statement covers its paid date). */
function noLineAsk(f, proof) {
  if (proof.error || proof.how === 'bank') return '';
  const stop = rules.bankStop(f.b, { covered: f.covered });
  return stop && `${stop} To choose its line, tie it to ${f.a.no} in Bank and fixes first (two admins).`;
}
/** The reason typed for it, or a refusal. */
function noLineOf(asked, why) {
  const text = cleanNoLine(why);
  if (!text) fail(asked);
  const short = rules.noLineStop(text);
  if (short) fail(short);
  return text;
}

/** The payment, its pair, the bank lines tied to either, the payments on those lines and every contribution. */
async function restoreFacts(sid, no) {
  const bRef = db().doc(`${S(sid)}/payments/${no}`);
  const b = (await bRef.get()).data();
  if (!b) fail('Payment not found.');
  const aNo = /^P-\d{4,6}$/.test(String(b.undonePair || '')) ? b.undonePair : '';
  const aRef = aNo ? db().doc(`${S(sid)}/payments/${aNo}`) : null;
  const a = aRef ? (await aRef.get()).data() || null : null;
  const block = restore.restoreBlock(b, a);
  if (block) fail(block);
  const ids = [a.no, b.no];
  const deposits = (await ledger.readAll(db().collection(`${S(sid)}/deposits`), 'id', 'bank lines'))
    .map((d) => ({ ...d.data(), id: d.id })).filter((d) => ids.includes(d.payNo) || (d.alsoPays || []).some((x) => ids.includes(x)));
  const lines = (await ledger.readAll(db().collection(`${S(sid)}/statementLines`), 'key', 'statement lines'))
    .map((d) => ({ ...d.data(), id: d.id })).filter((l) => (l.payNos || []).some((x) => ids.includes(x)));
  const ties = restore.pairLines(a, b, deposits, lines);
  const others = [...new Set(ties.flatMap((t) => t.nos))].filter((x) => !ids.includes(x));
  const payments = { [a.no]: a, [b.no]: b };
  for (const x of others) { const p = (await db().doc(`${S(sid)}/payments/${x}`).get()).data(); if (p) payments[x] = p; }
  const calls = (await db().collection(`${S(sid)}/calls`).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const member = (await db().doc(`${S(sid)}/members/${b.bp}`).get()).data();
  if (!member) fail('Member not found.');
  // 2.39.1: all her payments, so the later holds are checked again with all her money (holdchain.js).
  const mine = await ledger.allData(db().collection(`${S(sid)}/payments`).where('bp', '==', b.bp), 'no', 'payments');
  return { a, b, aRef, bRef, ties, payments, calls, member, mine, covered: await coveredBy(sid, b) };
}

/** What restoring would do, worked out on a copy of the member (nothing saved). */
function dryPlan(f, society, { ticked, reason }) {
  const proof = restore.restoreProof(f.a, f.b, f.ties, f.payments, { ticked, reason });
  // The member as read for this call only (never saved from here). Not structuredClone: it would turn the stored times (store.js
  // Timestamp) into plain objects that read as no time at all, and every hold would look as if it began before the money came.
  const m = f.member;
  const plan = restore.restorePlan(m, f.b, { calls: f.calls, society, at: new Date(), payments: f.mine });
  return {
    no: f.b.no, bp: f.b.bp, amount: Number(f.b.amount), pair: f.a.no, receivedAt: new Date(rules.whenMs(f.b.receivedAt)), paidOn: f.b.paidOn || '',
    items: plan.items, paid: plan.applied.paid, credit: plan.applied.credit, byCredit: plan.byCredit, creditNow: plan.credit, holds: plan.holds,
    proof: proof.error ? { error: proof.error, total: proof.total, ...(proof.needsTick ? { needsTick: true } : {}) } : { how: proof.how, total: proof.total, words: restore.proofWords(proof, f.a, f.b) },
  };
}

/** One line for Needs your approval and the log: record numbers and amounts only, never a name. */
function summaryOf(d) {
  const paid = d.paid.concat(d.byCredit || []).filter((x) => x !== 'REG');
  return `${d.no} ${d.bp} ${rand(d.amount)}, undone as a copy of ${d.pair}: confirmed again from ${rules.saShort(rules.whenMs(d.receivedAt), true)}`
    + ` · pays ${paid.length ? paid.join(', ') : d.paid.includes('REG') ? 'the joining fee' : 'nothing owed now'}${d.paid.includes('REG') && paid.length ? ' and the joining fee' : ''}`
    + `${d.credit > 0 ? ` · ${rand(d.credit)} paid ahead` : ''}${d.holds.length ? ` · holds: ${restore.holdWords(d.holds)}` : ''} · proof: ${d.proof.words || ''}`;
}

/**
 * The restore itself, once a different full admin approved it (admin: the asker, "approved by" the approver, fixes.js). Everything is
 * checked again in the member's transaction, with the payment, its pair and the bank lines read in it. Returns { ok, no, restored,
 * paid, credit, holds, proof, requests } (requests: open support requests whose hold stop changed).
 */
export async function restorePayment(sid, admin, society, { no, reason, slipShowsAll, noLineWhy } = {}) {
  const n = payNo(no), why = reasonOf(reason);
  const f = await restoreFacts(sid, n);
  notOwnBp(admin, f.b.bp, 'a change to its payments');
  const tieRef = (t) => db().doc(`${S(sid)}/${t.kind === 'deposit' ? 'deposits' : 'statementLines'}/${t.id}`);
  const otherNos = Object.keys(f.payments).filter((x) => x !== f.a.no && x !== f.b.no);
  const out = await withMember(sid, f.b.bp, async (m, tx) => {
    const at = new Date();
    const dRef = db().doc(`${S(sid)}/doubleChecks/${rules.pairKey(f.a.no, n)}`);
    const [bs, as_, ds, ...rest] = await Promise.all([tx.get(f.bRef), tx.get(f.aRef), tx.get(dRef), ...f.ties.map((t) => tx.get(tieRef(t))), ...otherNos.map((x) => tx.get(db().doc(`${S(sid)}/payments/${x}`)))]);
    const b = bs.data(), a = as_.data();
    const block = restore.restoreBlock(b, a);
    if (block) fail(block);
    if (ledger.payRound(b) !== ledger.payRound(f.b)) fail('Another admin just changed this payment. Open it again.');
    // The bank lines and the payments on them as they are now (read in this transaction): the 2.30.0 limit is checked on these.
    const lineDocs = f.ties.map((t, i) => ({ ...(rest[i].data() || {}), id: t.id, kind: t.kind }));
    const ties = restore.pairLines(a, b, lineDocs.filter((x) => x.kind === 'deposit'), lineDocs.filter((x) => x.kind === 'line'));
    const payments = { [a.no]: a, [b.no]: b };
    otherNos.forEach((x, i) => { const p = rest[f.ties.length + i].data(); if (p) payments[x] = p; });
    const proof = restore.restoreProof(a, b, ties, payments, { ticked: slipShowsAll === true, reason: why });
    if (proof.error) fail(proof.error);
    const asked = noLineAsk(f, proof), noLine = asked ? noLineOf(asked, noLineWhy) : ''; // 2.104.0: asked before the statement was saved: ask again
    // Her payments as read before, with the pair and this payment as they are now (read in this transaction).
    const mine = f.mine.filter((p) => p.no !== a.no && p.no !== b.no).concat([a, b]);
    const plan = restore.restorePlan(m, b, { calls: f.calls, society, at, by: admin.name, payments: mine });
    const round = ledger.payRound(b);
    // The round the mistaken undo ended is kept with the payment (as a re-open keeps it), so the ledger check finds its two entries.
    const ended = { round, amount: Number(b.amount || 0), items: b.items || [], applied: b.applied || null, confirmedBy: b.decidedBy || '', confirmedAt: b.decidedAt || null,
      undoneBy: b.undoneBy || '', undoneAt: b.undoneAt || null, undoneReason: b.undoneReason || '', undoOwes: b.undoOwes || [], undonePair: b.undonePair };
    const words = restore.proofWords(proof, a, b);
    const restored = { at, by: admin.askedBy || admin.name, byEmail: admin.email, approvedBy: admin.approvedBy || '', approvedByEmail: admin.approvedByEmail || '', reason: why,
      pair: a.no, proof: proof.how, proofWords: words, ...(proof.line ? { line: proof.line.id } : {}), receivedAt: b.receivedAt, paidOn: b.paidOn || '' };
    const say = `Restored by ${admin.name}: ${why}. It was undone as the same money as ${a.no} by mistake; it keeps the time it reached the app and its paid date.`;
    const next = { ...b, round: round + 1, items: plan.items, applied: plan.applied };
    tx.update(f.bRef, {
      status: 'confirmed', round: round + 1, items: plan.items, applied: plan.applied, decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: at,
      earlier: (Array.isArray(b.earlier) ? b.earlier : []).concat([ended]), undonePair: null, restored, ...(noLine || b.noLine ? { noLine: noLine ? { why: noLine, by: restored.by, byEmail: admin.email, to: f.covered, at } : null } : {}),
      fixes: keep(b.fixes, { what: 'restored', was: 'undone', now: 'confirmed', reason: why, by: admin.name, byEmail: admin.email, at }),
      checks: [b.checks || '', say].filter(Boolean).join('; '), ...(plan.byCredit.length ? { paidByCredit: plan.byCredit } : {}),
    });
    // Money in again: a new entry of the payment's next round. Entries are never changed: the first one and the undo stay.
    tx.create(ledger.ledgerRef(sid, ledger.payEntryId(n, round + 1)), ledger.restoredEntry(next, society, { by: admin.name, byEmail: admin.email, at, pair: a.no }));
    // The money check: the bank line of the pair is tied to this payment too (a deposit keeps its first payment in payNo).
    if (proof.tie) {
      const t = lineDocs.find((x) => x.id === proof.tie.id && x.kind === proof.tie.kind);
      const tied = keep(t.tied, { no: n, why: 'restored', by: admin.name, at });
      if (proof.tie.kind === 'deposit') tx.update(tieRef(proof.tie), { alsoPays: [...new Set([...(t.alsoPays || []), n])], tied });
      else tx.update(tieRef(proof.tie), { payNos: [...new Set([...(t.payNos || []), n])], tied });
    }
    // The pair on the Doubles page: both are real money now. What it said before (undone) is kept with it.
    const d0 = ds.exists ? ds.data() : null;
    tx.set(dRef, { key: rules.pairKey(a.no, n), pair: [a.no, n].sort(), bp: b.bp, member: b.member || '', decision: 'both-real', reason: `Restored: ${why}`.slice(0, 160),
      by: admin.name, byEmail: admin.email, at, ...(d0 ? { was: { decision: d0.decision || '', undone: d0.undone || '', reason: d0.reason || '', by: d0.by || '', at: d0.at || null } } : {}),
      ...(d0 && d0.robotNote ? { robotNote: d0.robotNote } : {}) });
    const paid = plan.applied.paid.concat(plan.byCredit);
    log(sid, admin, 'Restored a payment undone by mistake', `${n} ${b.bp} ${rand(b.amount)} (undone as a copy of ${a.no}): ${why}. Confirmed again from ${rules.saShort(rules.whenMs(b.receivedAt), true)}, paid ${b.paidOn || 'no date'}`
      + `${paid.length ? ' · pays ' + paid.join(', ') : ''}${plan.applied.credit > 0 ? ` · ${rand(plan.applied.credit)} paid ahead` : ''} · proof: ${words}${noLine ? ` · no bank line on the statement to ${f.covered}. Why: ${noLine}` : ''}`, tx);
    for (const h of plan.holds) {
      if (h.how === 'stays') continue;
      log(sid, admin, 'Support hold put right after a restore', `${b.bp}: ${[h.callId, ...(h.also || [])].join(', ')}${h.current ? ' (current hold)' : ''}, on hold from ${rules.saShort(rules.whenMs(h.since), true)}: `
        + `${h.how === 'void' ? 'void, paid in time' : h.how === 'back' ? `put back, ends ${rules.saShort(rules.whenMs(h.until), true)}` : `ends ${rules.saShort(rules.whenMs(h.until), true)}`} (${n} reached the app ${rules.saShort(rules.whenMs(b.receivedAt), true)})${h.was ? `; it was until ${rules.saShort(rules.whenMs(h.was), true)}` : ''}`
        + `${h.chain ? `; checked again with all the member's payments: ${h.why}` : ''}`, tx);
    }
    return { ok: true, no: n, restored: true, paid, credit: plan.applied.credit, creditNow: plan.credit, holds: plan.holds, proof: proof.how };
  });
  out.requests = await recheckRequests(sid, admin, f.b.bp);
  return out;
}

/**
 * The member's open support requests (waiting for a check or disputed, never approved) are checked against her holds as they are
 * now, as the past-holds rebuild did (2.23.0): a hold stop that no longer applies is taken off the card (holdClash), one that does is put on.
 * Approving reads the member's holds again anyway (admincalls). Returns how many changed.
 */
export async function recheckRequests(sid, admin, bp, by = 'restore') {
  const m = (await db().doc(`${S(sid)}/members/${bp}`).get()).data();
  const reqs = (await db().collection(`${S(sid)}/requests`).where('bp', '==', bp).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  let n = 0;
  for (const r of reqs) {
    if (!r || !r.no || !['pending', 'disputed'].includes(r.status) || r.approvedAt || r.callId || !/^\d{4}-\d\d-\d\d$/.test(String(r.dateOfDeath || ''))) continue;
    const lines = rules.holdStops(m, r.dateOfDeath);
    if (!lines.length && !r.holdClash) continue;
    await db().doc(`${S(sid)}/requests/${r.no}`).update({ holdClash: lines.length ? { lines, at: new Date(), by } : null, holds: rules.holdsShown(m) });
    if (!lines.length) await log(sid, admin, 'Hold clash cleared after a restore', `${r.no} ${bp} (died ${r.dateOfDeath}): no hold stop any more`);
    else if (!r.holdClash) await log(sid, admin, 'Hold clash after a restore', `${r.no} ${bp} (died ${r.dateOfDeath}): a hold put back stops it`);
    n++;
  }
  return n;
}

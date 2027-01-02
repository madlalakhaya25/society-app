// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.82.0, "Withdraw my recording" (the owner, 24 Dec 2026). The owner recorded seven payments from the bank statement that were the
// money behind credit he had added by hand. Rejecting them showed the members "Payment P-… was not accepted. This money was already
// counted in another payment." on Home for 7 days, for a mistake that was ours. Now the admin who recorded a payment can withdraw it
// while it still waits for its first check:
//   - who: only that admin (claim.js withdrawBlock: recordedBy; a payment Claude recorded for an admin is that admin's), a full admin,
//     never Claude (asAdmin refuses the robot) and never a super admin viewing as a member (app.js refuses every change);
//   - what: status 'withdrawn' with who, when and why (at least 10 letters). Nothing is counted: no money was applied, no ledger
//     entry was made, and the two-admin rule is untouched (withdrawing confirms nothing). The member never sees it (reads.js), and
//     every reader of payments that counts, matches or shows money leaves it out, as it does a rejected one;
//   - its bank line is free again: the deposit record made when it was recorded from the statement is taken away (one added by hand
//     goes back to "not linked to a member"), the tie of lines recorded "as one payment" goes, and a suggestion naming it is dropped.
//     A copy of each is kept on the payment. A line tied any other way (split across members, by the app, by two admins), a cash
//     batch or a fix waiting for a second admin stops it: a different admin rejects it instead;
//   - it is written to the activity log, and the other admins see it on the member's page and on This week.
import { onCall, fail, db } from './core.js';
import { asAdmin, withMember, log } from './adminauth.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { withdrawBlock, WITHDRAW_MIN } from './claim.js';
import { rand } from './fmt.js';
import { waitingOf } from './admincalls.js';
import { sameOf, whyWords } from './saywhy.js'; // 2.128.0

const S = (sid) => `societies/${sid}`;
const all = (sid, c, key) => ledger.allData(db().collection(`${S(sid)}/${c}`), key, c);
const depRef = (sid, id) => db().doc(`${S(sid)}/deposits/${id}`), tieRef = (sid, k) => db().doc(`${S(sid)}/statementLines/${k}`), lineRef = (sid, k) => db().doc(`${S(sid)}/bankLines/${k}`);
/** A deposit record made from a statement line (adminRecordFromStatement), not one added by hand. As adminpay.js fromStatement. */
const fromStatement = (id) => /^line[0-9a-f]{24}$/.test(String(id || ''));

/**
 * What happens to the bank records that name payment no when it is withdrawn (pure). deposits: deposit records with payNo no; ties:
 * statementLines that name it; lines: bankLines whose suggestion names it; batch: the cash batch it is in ('' when none); fixes:
 * fixes waiting for a second admin (to-check or running). Returns { stop } (why it cannot be withdrawn) or { drop: [deposit ids],
 * reopen: [{ id, before }], untie: [line keys], unsuggest: [line keys] }.
 */
export function bankUndo(no, { deposits = [], ties = [], lines = [], batch = '', fixes = [] } = {}) {
  if (batch) return { stop: `${no} is in cash batch ${batch}. Take it out of the batch first, or ask a different admin to reject it.` };
  const named = new RegExp(`\\b${no}\\b`);
  if (fixes.some((f) => named.test(JSON.stringify(f || {})))) return { stop: `A fix waiting for a second admin names ${no}. Decide that first.` };
  const untie = [];
  for (const t of ties) {
    const nos = (t && t.payNos) || [];
    if (!nos.includes(no)) continue;
    // "Record the ticked lines as one payment" (adminBankGroup) tied its lines to this payment only: the recording's own tie.
    if (t.how === 'group' && nos.length === 1) { untie.push(t.key); continue; }
    return { stop: `A bank line is tied to ${no}${t.how === 'split' ? ' with other members\' payments (split)' : ''}. A different admin must reject it instead.` };
  }
  const drop = [], reopen = [];
  for (const d of deposits) {
    if (!d || d.payNo !== no || d.status !== 'assigned') continue;
    if ((d.alsoPays || []).length) return { stop: `The bank line of ${no} also pays ${d.alsoPays.join(', ')}. A different admin must reject it instead.` };
    if (fromStatement(d.id)) drop.push(d.id);
    else reopen.push({ id: d.id, before: [...new Set([...(d.before || []), no])] });
  }
  const unsuggest = lines.filter((l) => l && l.suggest && (l.suggest.payNos || []).includes(no)).map((l) => l.key);
  return { drop, reopen, untie, unsuggest };
}

/** Full admins: withdraw a payment they recorded. { no, why, sameAs? (2.128.0: the money it is the same as, kept as sameMoney) } -> { ok, freed } (how many bank lines are free again). */
export const adminWithdrawPayment = onCall(async (req) => {
  const { sid, no, why, sameAs } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const reason = String(why || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (reason.length < WITHDRAW_MIN) fail(`Say why you are withdrawing it, in at least ${WITHDRAW_MIN} letters (it is kept in the log).`);
  if (!/^P-\d{4,6}$/.test(String(no || ''))) fail('Payment not found.');
  const pRef = db().doc(`${S(sid)}/payments/${no}`);
  const p0 = (await pRef.get()).data();
  const first = withdrawBlock(admin.email, p0);
  if (first) fail(first);
  const same = await sameOf(sid, p0, sameAs);
  let plan = null;
  await withMember(sid, p0.bp, async (member, tx) => {
    const p = (await tx.get(pRef)).data();
    const block = withdrawBlock(admin.email, p);
    if (block) fail(block);
    if (p.bp !== p0.bp) fail(`${no} was moved to another member meanwhile. Open it again.`);
    // One admin, one decision: not while another admin has it open to decide (claim.js).
    const claimed = rules.claimBlock(admin.email, p, Date.now());
    if (claimed) fail(claimed);
    const r = await recordsOf(sid, tx, p);
    const { depsNow, tiesNow, openCalls, waiting } = r;
    plan = bankUndo(no, r.facts);
    if (plan.stop) fail(plan.stop);
    const keep = { deposits: depsNow.filter((d) => plan.drop.includes(d.id) || plan.reopen.some((r) => r.id === d.id)), ties: tiesNow.filter((t) => plan.untie.includes(t.key)) };
    const at = new Date();
    // 2.55.6, as a rejection: a closed contribution the member was kept owing without a hold, because this payment was to pay it,
    // puts support on hold now (the hold check no longer looks at a closed contribution).
    const held = rules.arrearsHold(member, Date.now(), { waiting, openCalls, society }, `${no} was withdrawn`);
    if (held) log(sid, admin, 'Support on hold', held, tx);
    for (const id of plan.drop) tx.delete(depRef(sid, id));
    // A deposit added by hand goes back on the list as it was before it was linked: who linked it, when and the reason for a second
    // line are cleared (they are kept in the copy on the payment), and this payment joins the ones it was on before.
    for (const r of plan.reopen) tx.update(depRef(sid, r.id), { status: 'open', bp: '', payNo: '', before: r.before, by: '', decidedAt: null, second: null });
    for (const k of plan.untie) tx.delete(tieRef(sid, k));
    for (const k of plan.unsuggest) tx.update(lineRef(sid, k), { suggest: null });
    tx.update(pRef, {
      status: 'withdrawn', checking: null, ...(same ? { sameMoney: same } : {}),
      withdrawn: { by: admin.name, byEmail: admin.email, at, why: reason, ...(keep.deposits.length ? { deposits: keep.deposits } : {}), ...(keep.ties.length ? { ties: keep.ties } : {}), ...(plan.unsuggest.length ? { unsuggested: plan.unsuggest } : {}) },
    });
    const freed = plan.drop.length + plan.reopen.length + plan.untie.length;
    log(sid, admin, 'Payment withdrawn', `${no} ${p.bp} ${rand(p.amount)}, recorded by ${p.recordedVia ? `Claude for ${admin.name}` : admin.name}: ${whyWords(same, reason)}${freed ? ` · its bank ${freed === 1 ? 'line is' : 'lines are'} free again` : ''}`, tx);
  });
  return { ok: true, freed: plan.drop.length + plan.reopen.length + plan.untie.length };
});

/**
 * Everything bankUndo needs about waiting payment p, read inside a save (withMember's tx, before its writes): { facts, depsNow, tiesNow,
 * openCalls, waiting (the member's other payments waiting for a check) }. 2.102.0: also for linking a slip (linkslip.js).
 * The review of #324: the bank records that may name it are read again on every try of this save (the store has no "array contains", and
 * a transaction reads documents only), then each one found is read in the transaction, so a change to any of them before the save makes
 * it try again. A new tie to a waiting payment is made only with the payment itself (split, group), and every other tie reads the
 * payment and needs it confirmed, so it meets this save on the payment.
 */
export async function recordsOf(sid, tx, p) {
  const no = p.no, batchRef = db().doc(`${S(sid)}/private/cashBatchPays`);
  const [deposits, ties, lines, fixes, openCalls, waiting] = await Promise.all([
    db().collection(`${S(sid)}/deposits`).where('payNo', '==', no).limit(50).get().then((x) => x.docs.map((d) => ({ ...d.data(), id: d.id }))),
    all(sid, 'statementLines', 'key').then((l) => l.filter((t) => (t.payNos || []).includes(no))),
    all(sid, 'bankLines', 'key'),
    db().collection(`${S(sid)}/fixes`).where('status', 'in', ['to-check', 'running']).limit(500).get().then((x) => x.docs.map((d) => d.data())),
    db().collection(`${S(sid)}/calls`).where('open', '==', true).get().then((x) => x.docs.map((d) => ({ id: d.id, ...d.data() }))),
    waitingOf(sid, p.bp).then((l) => l.filter((x) => x.no !== no && x.status === 'to-check')), // the member's other payments waiting
  ]);
  const named = lines.filter((l) => l && l.suggest && (l.suggest.payNos || []).includes(no));
  const [batchSnap, ...rest] = await tx.getAll(batchRef, ...deposits.map((d) => depRef(sid, d.id)), ...ties.map((t) => tieRef(sid, t.key)), ...named.map((l) => lineRef(sid, l.key)));
  const now = (i) => rest[i].data();
  // What the transaction read is what counts (a record that changed since the reads above).
  const depsNow = deposits.map((d, i) => (now(i) ? { ...now(i), id: d.id } : null)).filter(Boolean);
  const tiesNow = ties.map((t, i) => { const x = now(deposits.length + i); return x ? { ...x, key: t.key } : null; }).filter(Boolean);
  const linesNow = named.map((l, i) => { const x = now(deposits.length + ties.length + i); return x ? { ...x, key: l.key } : null; }).filter(Boolean);
  return { facts: { deposits: depsNow, ties: tiesNow, lines: linesNow, batch: ((batchSnap.data() || {}).pays || {})[no] || '', fixes }, depsNow, tiesNow, openCalls, waiting };
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.91.1, reject several payments at once (the owner, 26 Dec 2026: "build ... bulk reject"). In To do > Payments to check (and the waiting
// copies in Possible doubles) a full admin ticks payments and taps "Reject ticked" with ONE reason the member reads (payreasons.js) and an
// optional note for the admins. Each payment goes through the single Reject itself (adminpay.js adminDecidePayment, decision 'rejected'),
// one after another: its own save, its own log line, the member's reason as it is, holds and credit worked out as for one. A payment that
// Reject refuses (another admin is checking it, it was already decided, ...) is refused on its own row with why; the others go on.
// At most BULK_MAX a call; the time budget (budget.js) stops a call before the platform does, and the page sends the rest (apbatch.js, as
// Approvals). Full admins only, people only: Claude (the robot) is refused by asAdmin before anything is read.
import { onCall, fail, env } from './core.js';
import { asAdmin, log } from './adminauth.js';
import { adminDecidePayment } from './adminpay.js';
import { isPayReason, PAY_REASONS } from './payreasons.js';
import { timeBudget } from './budget.js';

/** The most payments one call rejects (the page sends batches of this many). */
export const BULK_MAX = 25;
const NO = /^P-\d{4,6}$/;
const errText = (e) => String((e && e.message) || e).slice(0, 300);

/**
 * What one call does, checked before anything is read (pure): { rows: [{ no, note }], memberWhy } or { error }. nos: the P numbers, at
 * most BULK_MAX (a number sent twice is done once). pairs (Possible doubles): { [no]: the payment it is the same money as }, so its note
 * is "Same money as P-…" as on the single Reject there (that marks its bank line too). note: for the admins only (the log), at most 120
 * letters, never 9 or more digits in a row. amounts (2.126.0, optional): { [no]: the amount beside its tick }: the single Reject refuses a
 * payment that has another amount by now.
 */
export function bulkRejectPlan({ nos, pairs, memberWhy, note, amounts } = {}) {
  const list = [...new Set((Array.isArray(nos) ? nos : []).map(String))];
  if (!list.length) return { error: 'Tick at least one payment.' };
  if (list.length > BULK_MAX) return { error: `At most ${BULK_MAX} at a time. Untick some and tap again for the rest.` };
  if (!list.every((n) => NO.test(n))) return { error: 'Payment not found.' };
  if (!isPayReason(memberWhy)) return { error: 'Choose the reason the member reads from the list.' };
  const words = String(note || '').replace(/\s+/g, ' ').trim();
  if (words.length > 120) return { error: 'Keep the note to 120 letters.' };
  if (/\d{9,}/.test(words.replace(/[\s-]/g, ''))) return { error: 'The note may not hold a cellphone, ID or account number (9 or more digits). Nothing was rejected.' };
  const pair = pairs && typeof pairs === 'object' ? pairs : {}, saw = amounts && typeof amounts === 'object' ? amounts : {};
  const rows = [];
  for (const no of list) {
    const other = pair[no] == null ? '' : String(pair[no]);
    if (other && (!NO.test(other) || other === no)) return { error: `${no}: the payment it is the same money as is not a payment number.` };
    rows.push({ no, note: other ? `Same money as ${other}${words ? `: ${words}` : ''}`.slice(0, 120) : words, ...(saw[no] == null ? {} : { sawAmount: saw[no] }) });
  }
  return { rows, memberWhy };
}

/** The reason as the admins chose it ("Counted twice"), for the log. */
const reasonLabel = (key) => (PAY_REASONS.find(([k]) => k === key) || [])[1] || key;

/**
 * Full admins (people): { nos, memberWhy, note?, pairs?, amounts? } -> { results: [{ key, ok, error? }], done, stoppedForTime?, remaining? }.
 * Each row is the single Reject (adminDecidePayment), with this admin's own sign-in, so every rule of it applies to each payment.
 */
export const adminRejectPayments = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true }); // never Claude (the robot)
  const plan = bulkRejectPlan(req.data || {});
  if (plan.error) fail(plan.error);
  const budget = (typeof env.timeBudget === 'function' ? env.timeBudget : timeBudget)();
  const results = [], remaining = [];
  for (const row of plan.rows) {
    if (!budget.more()) { remaining.push(row.no); continue; }
    try {
      const r = await adminDecidePayment({ ...req, data: { sid, no: row.no, decision: 'rejected', memberWhy: plan.memberWhy, ...(row.note ? { note: row.note } : {}), ...(row.sawAmount == null ? {} : { sawAmount: row.sawAmount }) } });
      results.push({ key: row.no, ok: true, ...(r.already ? { already: true } : {}) });
    } catch (e) { results.push({ key: row.no, ok: false, error: errText(e) }); }
    budget.row();
  }
  const done = results.filter((r) => r.ok), bad = results.filter((r) => !r.ok), now = done.filter((r) => !r.already);
  // One more line for the batch (each payment has its own "Payment rejected" line): numbers and the chosen reason only, never a name.
  // 2.127.0: not when all of it was saved by the same press a moment ago (its answer was lost).
  if (now.length || bad.length || remaining.length) await log(sid, admin, 'Payments rejected together', `${now.length} of ${results.length} rejected (the member reads: ${reasonLabel(plan.memberWhy)})${now.length ? `: ${now.map((r) => r.key).join(', ')}` : ''}${done.length > now.length ? ` · saved before: ${done.filter((r) => r.already).map((r) => r.key).join(', ')}` : ''}${bad.length ? ` · not rejected: ${bad.map((r) => r.key).join(', ')}` : ''}${remaining.length ? ` · ${remaining.length} left for the next call (time)` : ''}`);
  return { ok: true, results, done: done.length, ...(remaining.length ? { stoppedForTime: true, remaining } : {}) };
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.128.0 (the owner, 2 Jan 2027): a rejected payment said "Rejected" and nobody could see why. What is kept on the payment, for the
// admins only (reads.js sends a member the fields of MEMBER_PAY_FIELDS, and none of these is one):
//   rejectNote  what the admin typed when rejecting it (before, only in the activity log)
//   sameMoney   which money it is the same as, when the admin said so: a payment number, or HAND (money an admin added by hand, which has no
//               number). On a payment that was rejected, withdrawn, or undone as money added by hand; one undone as the same money as another
//               payment has undonePair, as before
//   whyAdded    { by, byEmail, at }: who gave the reason afterwards (adminPaymentWhy)
// All of it only says something. Nothing here counts, moves, ties or holds money.
import { onCall, fail, db } from './core.js';
import { asAdmin, log, notOwnBp } from './adminauth.js';
import { isPayReason, PAY_REASONS } from './payreasons.js';
import { GONE } from './undoneline.js';
import { rand } from './fmt.js';

/** sameMoney when it is money an admin added by hand. */
export const HAND = 'hand';
const NO = /^P-\d{4,6}$/;
const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim();

/** For the log: "Same money as P-0101", "Already added by hand", then what the admin typed. */
export const whyWords = (same, note = '') => [same === HAND ? 'Already added by hand' : same ? `Same money as ${same}` : '', note].filter(Boolean).join(': ');
/** An admin's note that says it by itself ("Same money as P-0101: seen once"), from Possible Doubles: { same, note }. */
export function readNote(text) {
  const m = /^Same money as (P-\d{4,6})(?:: (.*))?$/i.exec(text);
  return m ? { same: m[1].toUpperCase(), note: m[2] || '' } : { same: '', note: text };
}
/** What an admin gave as the same money as payment p: '', HAND, or the number of another payment of this member that counts or waits. Fails in words. */
export async function sameOf(sid, p, v) {
  const s = clean(v);
  if (!s || s === HAND) return s;
  if (!NO.test(s) || s === p.no) fail('Type the number of the other payment, for example P-0101, or leave it empty.');
  const o = (await db().doc(`societies/${sid}/payments/${s}`).get()).data();
  if (!o) fail(`${s} was not found. Check the number, or leave it empty.`);
  if (o.bp !== p.bp) fail(`${s} is another member's payment. Check the number, or leave it empty.`);
  if (GONE.includes(o.status)) fail(`${s} is ${o.status}, so it does not count. Check the number, or leave it empty.`);
  return s;
}
/** A payment that is checked again starts clean: what was said about the rejection goes (it stays in the log). Only the fields it has. */
export const noWhy = (p) => Object.fromEntries(['rejectNote', 'sameMoney', 'whyAdded'].filter((k) => p[k]).map((k) => [k, null]));

/**
 * Full admins (people, never Claude): say why a payment was rejected when no reason was kept (rejected before 2.55.6).
 * { no, memberWhy, note?, sameAs? }. Only a rejected payment with no reason, once, and never on the admin's own membership. Its money, status,
 * dates and who rejected it stay as they are.
 */
export const adminPaymentWhy = onCall(async (req) => {
  const { sid, no, memberWhy, note, sameAs } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!NO.test(String(no || ''))) fail('Payment not found.');
  if (!isPayReason(memberWhy)) fail('Choose the reason the member reads from the list.');
  const words = clean(note).slice(0, 120);
  if (/\d{9,}/.test(words.replace(/[\s-]/g, ''))) fail('The note may not hold a cellphone, ID or account number (9 or more digits). Nothing was saved.');
  const ref = db().doc(`societies/${sid}/payments/${no}`), p0 = (await ref.get()).data();
  if (!p0) fail('Payment not found.');
  const same = memberWhy === 'double' ? await sameOf(sid, p0, sameAs) : '';
  await db().runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data();
    if (!p || p.status !== 'rejected') fail(`${no} is not rejected now, so there is nothing to explain.`);
    notOwnBp(admin, p.bp, 'a reason to its payments', 'add');
    if (isPayReason(p.memberWhy)) fail(`${no} has a reason already.`);
    tx.update(ref, { memberWhy, ...(words ? { rejectNote: words } : {}), ...(same ? { sameMoney: same } : {}), whyAdded: { by: admin.name, byEmail: admin.email, at: new Date() } });
    const label = PAY_REASONS.find(([k]) => k === memberWhy)[1], typed = whyWords(same, words);
    log(sid, admin, 'Reason added to a rejected payment', `${no} ${p.bp} ${rand(p.amount)}: ${label}${typed ? ` · ${typed}` : ''}`, tx);
  });
  return { ok: true, no };
});

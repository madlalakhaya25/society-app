// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.103.0, "Who confirms payments" (the owner's yes of 27 Dec 2026: "yes, for now whilst we are fixing"). One setting on the society,
// confirmBy: 'two' (as before: any full admin who may, a different one than the recorder) or 'super': for now only a super admin confirms
// payments. Absent or anything else is 'two'. A super admin switches it in More > Society settings, with a reason (adminsuper.js
// adminSetConfirmBy; who and when is confirmBySet). Never Claude, never from code.
//
// It only takes a power away for a while; it gives none. While it is 'super':
//   refused   a payment (a top-up too) becoming confirmed by a full admin who is not a super admin: To do, "Confirm the N on the statement",
//             Approvals (adminpay.js adminDecidePayment), and a payment restored by approving a fix (fixes.js adminFixDecide)
//   as before recording, rejecting, undoing, other fixes, Claude's proposals and the "seen in the bank" marks: they are not a new payment
//             being confirmed. And approving and paying a family, death reports, name holds and family lists: this never slows a family.
// Every other rule stays for super admins too: never their own membership, and a different person than the recorder unless "Super admin
// confirms alone" is on (alone.js).
//
// Kept the same in two places: supabase/functions/api/lib/confirmby.js and web/admin/confirmby.js (tests/unit/copies.test.mjs). Pure
// rules, no page or store access. The server decides; the admin site shows the same words.
import { mayAlone, isOwnBp } from './alone.js';
import { cardBlock, stuckWith, overrideTopUp } from './claim.js';

/** The two choices. */
export const CONFIRM_BY = Object.freeze(['two', 'super']);
/** What a full admin who is not a super admin reads, on the card and from the server. */
export const SUPER_ONLY = 'For now only a super admin confirms payments. You can still record and reject.';
/** The kinds of fixes (fixes.js) that make a payment confirmed when they are approved. */
export const CONFIRM_FIXES = Object.freeze(['restorePayment']);

/** Is it on? Only exactly 'super': absent or anything else is 'two'. */
export const superOnly = (society) => !!society && society.confirmBy === 'super';
const isSuper = (a) => !!a && a.role === 'full' && a.super === true && !a.robot && !a.via;

/** The one guard: why this admin may not make a payment confirmed because of the setting, or ''. */
export const confirmByBlock = (society, admin) => (superOnly(society) && !isSuper(admin) ? SUPER_ONLY : '');
/** The same for approving a fix of this kind: only the kinds that confirm a payment. */
export const confirmFixBlock = (society, admin, kind) => (CONFIRM_FIXES.includes(kind) ? confirmByBlock(society, admin) : '');

/** The super admins, from the society's admin records. */
export const supersOf = (admins) => (admins || []).filter(isSuper);
/**
 * Before it is switched on (and while it is on): what would get stuck, or ''. With one super admin who does not confirm alone, nobody can
 * confirm what that super admin recorded, or Claude recorded for them.
 */
export function stuckWarn(society, admins) {
  const l = supersOf(admins);
  if (!l.length) return 'There is no super admin, so nobody could confirm a payment.';
  if (l.length > 1 || mayAlone(society, l[0])) return '';
  return `${l[0].name || 'One admin'} is the only super admin, and "Super admin confirms alone" is off or not yet possible for them. So nobody can confirm a payment they recorded, or one Claude recorded for them. Switch on "Super admin confirms alone", or make a deputy first (More, Admins and PINs).`;
}
/** May this super admin confirm this payment, as its card offers it: the slide, or "Confirm as super admin" (claim.js)? */
const canNow = (society, a, p) => !isOwnBp(a, p.bp) && (!cardBlock(a.email, p, mayAlone(society, a)) || !!stuckWith(a.email, p) || overrideTopUp(a.email, p, true));
/** While it is on: is there no super admin who may confirm this payment now? admins: the society's admin records. */
export const nobodyFor = (society, admins, p) => superOnly(society) && !!p && !supersOf(admins).some((a) => canNow(society, a, p));
/** What the payment's card says then. */
export const NOBODY = 'Nobody can confirm this payment right now: only super admins confirm payments, and none of them may confirm this one. It is not lost, it waits. A super admin can change this in Society settings (Who confirms payments, or Super admin confirms alone), or the owner makes a deputy.';

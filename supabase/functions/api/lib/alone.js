// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.89.0, "Super admin confirms alone" (the owner's decision of 26 Dec 2026: "super admin can do it alone.. or two normal admins... for
// now.. once done and everything is clean.. two admins", "for all money and app related"). One setting on the society, superAlone
// { on, by, at, why? }, OFF unless a super admin switched it on (More > Society settings; adminsuper.js adminSetSuperAlone). Nothing in the
// code ever switches it on. While it is on, a super admin confirms alone what otherwise needs a different full admin; everyone else still
// needs two different full admins. While it is off, nothing is different from before.
//
// It lifts only rules that say "a different admin": you recorded, added, changed, re-opened, asked for or accepted this yourself, or Claude
// works for you. It never lifts: your own membership, Open before Confirm, the R500 and R2,000 a day caps, the batch limits, the 7 days,
// possible doubles, the amount check, the version checks, or "Claude (the robot) can never confirm". Asking and approving stay two steps.
// Some things always keep two people, whatever the setting says: ALONE_NOT below.
//
// "Never your own membership" (adminauth.js notOwnBp) can only work when the app knows which membership is theirs. So a super admin confirms
// alone only with their own BP number on their admin record (admins/{email}.bp, set under Admins and PINs), or after stating, in the step
// that switches it on, that they are not a member of this society (admins/{email}.notMember { by, at }; logged). See ownKnown.
// 2.89.1: a BP number they take off or change themselves stays theirs (admins/{email}.hadBp, guard.js bpFields; never sent to a page):
// otherwise one person could clear their number, say they are not a member, and confirm their own payment.
//
// The server decides (adminauth.js asAdmin sets admin.alone with mayAlone, from the records as they are now); the admin site shows the same
// words with the same rule. Kept the same in two places: supabase/functions/api/lib/alone.js and web/admin/alone.js
// (tests/unit/copies.test.mjs). Pure rules, no page or store access.

/** Is the setting on for this society? Only exactly on: absent, off or anything else is off. */
export const aloneOn = (society) => !!(society && society.superAlone && society.superAlone.on === true);

/** Every BP number that counts as this admin's own membership: the one on their record, and earlier ones they took off themselves (2.89.1). */
export const ownBps = (admin) => [...new Set([admin && admin.bp, ...((admin && Array.isArray(admin.hadBp) && admin.hadBp) || [])].map((b) => String(b || '').trim().toUpperCase()).filter(Boolean))];
/** Is one of these BP numbers (one, or a list) this admin's own membership? */
export const isOwnBp = (admin, bps) => { const mine = ownBps(admin); return mine.length > 0 && [bps].flat().some((b) => mine.includes(String(b || '').trim().toUpperCase())); };
/**
 * Does the app know whose membership is theirs: their own BP number is filled in, or they stated that they are not a member? The statement
 * counts for nothing while an earlier BP number of theirs is kept (hadBp).
 */
export const ownKnown = (admin) => !!admin && (!!String(admin.bp || '').trim() || (!!admin.notMember && !ownBps(admin).length));

/**
 * May this admin confirm alone in this society? The setting is on, and the admin is a super admin, a full admin and a person: never Claude
 * (role 'robot', robot, or via: Claude for an admin). And the app knows their own membership (ownKnown): a BP number cleared later, with no
 * statement that they are not a member, ends it for them at once. society: the society's record; admin: the admin's record or session.
 */
export const mayAlone = (society, admin) => aloneOn(society) && !!admin && admin.super === true && admin.role === 'full' && !!admin.email && !admin.robot && !admin.via && ownKnown(admin);

/** The same answer, for an admin asAdmin already worked it out for (admin.alone). The rules files use this one. */
export const isAlone = (admin) => !!admin && admin.alone === true && admin.super === true && admin.role === 'full' && !admin.robot && !admin.via;

/**
 * What always needs two people, also while the setting is on. The owner's decision of 26 Dec 2026 is "for all money and app related", and he
 * then agreed the same day that a family's money stays with two people; so do deaths, family lists and who is an admin. Other money in and
 * out (money.js) and paying back the credit of a member who left (refunds.js) are not here: the setting covers them.
 * Claude's "seen in the bank" marks are here (2.92.9, the owner, 26 Dec 2026): the one who accepted a mark, and the admin Claude works for,
 * never confirm it.
 *   fixes   kinds of fixes.js: paying a family more than the bank has shown, stopping an approved request, the next of kin taking over a
 *           membership and putting that back; 2.107.0: closing a month and re-opening it (the second pair of eyes is what a close is);
 *           2.120.0: closing a request at a family's final early payment (a family's money stays with two people)
 *   areas   the files whose own two-person rules are not touched, and what they are about
 */
export const ALONE_NOT = Object.freeze({
  fixes: Object.freeze(['overBanked', 'stopCall', 'kinTakeover', 'kinUndo', 'closeMonth', 'reopenMonth', 'finalEarly']),
  areas: Object.freeze({
    'payout.js': 'approving and paying a family',
    'admincalls.js': 'approving or rejecting a death report, and a name hold',
    'adminfamily.js': 'changes to family lists',
    'kin.js': 'the next of kin taking over a membership',
    'callstop.js': 'stopping an approved request',
    'guard.js': 'who is an admin, and who approves family payments',
    // 2.92.9 (the owner's decision of 26 Dec 2026: "seen marks always need a second admin"): seenStepBlock, used by money.js adminSeenDecide.
    'banked.js': 'Claude\'s "seen in the bank" marks on a confirmed payment',
  }),
});
/** May a fix of this kind be approved by the super admin who asked for it, while the setting is on? A fix with no kind never. */
export const aloneFix = (kind) => !!kind && !ALONE_NOT.fixes.includes(kind);

/** The words every such confirm has in the activity log, so they can be found and listed later. */
export const ALONE_WORDS = 'confirmed alone by a super admin';
/** What is kept on the record (alone): who and when. Only when a rule was really lifted, so the list is exactly those. */
export const aloneMark = (admin, at = new Date()) => ({ by: String((admin && admin.name) || ''), byEmail: String((admin && admin.email) || '').toLowerCase(), at });

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.29.0: who last changed how a member signs in. A payment a member sends from the member page has no admin's name on it, so the
// two-admin rule cannot see who really sent it. An admin who sent a member a sign-in link (with it, the member chooses a new secret
// code) or asked to change their cellphone number could sign in as that member, so for 30 days they do not confirm a payment sent
// from that member's account: a different admin does. 2.81.0: the same for an admin who made the member's pay link (paylink.js). Plain functions only, so the unit tests check them.

export const RESET_DAYS = 30;
const DAY = 864e5;
const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : Date.parse(v) || Number(v) || 0);

/**
 * Keep a reset on the member: what ('link', 'cell' or, since 2.81.0, 'paylink'), by whom, when. 2.81.0 (the security re-review of
 * 24 Dec 2026): before, only the latest 10 were kept, so many pay links by one admin could push out another admin's sign-in link that
 * still blocks them. Now the same admin doing the same thing again replaces their earlier entry, and every entry of the last 30 days
 * is kept (older ones go; at most 50, the newest).
 */
export const MAX_RESETS = 50;
export function addReset(member, what, admin, at = new Date()) {
  const byEmail = String(admin.email || '').toLowerCase(), now = ms(at);
  const keep = (Array.isArray(member.resets) ? member.resets : [])
    .filter((r) => r && !(r.what === what && String(r.byEmail || '').toLowerCase() === byEmail) && now - ms(r.at) < RESET_DAYS * DAY);
  member.resets = keep.concat([{ what, by: admin.name || '', byEmail, at }]).slice(-MAX_RESETS);
  return member;
}

/**
 * Why this admin may not confirm this payment ('' when they may): it was sent from the member's own account (no recordedBy) and this
 * admin sent the member a sign-in link or asked to change their cellphone number in the last 30 days.
 */
export function resetBlock(email, member, payment, now = Date.now()) {
  if (!email || !member || !payment || payment.recordedBy) return '';
  const me = String(email).toLowerCase();
  const hit = (member.resets || []).filter((r) => r && String(r.byEmail || '').toLowerCase() === me && now - ms(r.at) < RESET_DAYS * DAY).pop();
  if (!hit) return '';
  const what = hit.what === 'cell' ? 'asked to change their cellphone number' : hit.what === 'paylink' ? 'made their pay link' : 'sent them a sign-in link';
  return `You ${what} in the last ${RESET_DAYS} days, so a different admin must confirm payments sent from ${member.bp || 'this member'}'s account.`;
}

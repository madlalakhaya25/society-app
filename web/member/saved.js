// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// A sign-in saved on this phone that can no longer be used (2.22.5). On 14 December a member opened her invite link and saw the
// signed-in tiles with no account card: the phone still had a saved sign-in, but the server refused it (a "This is my own phone"
// sign-in ends on the server when a new secret code is given, an invite is sent or the code is changed on another phone, and the
// phone cannot know until it asks). Tapping My details then said "You do not have access to that".
// Plain functions only (no page, no server), so the unit tests check them (tests/unit/savedsignin.test.mjs).

/** The server's answers that mean this saved sign-in will never load this member: sign out on this phone. */
const REFUSED = ['permission-denied', 'unauthenticated', 'not-found'];

/**
 * Loading the signed-in member found no record (error null) or failed with this error. 'out': the record is not there or the
 * server refuses this sign-in, so the phone signs out and shows the sign-in. 'retry': no connection or a problem on our side
 * (e.network, 'unavailable', 'internal', anything else): keep the sign-in and offer Try again, so an offline member is never
 * signed out.
 */
export function meTrouble(error) {
  if (!error) return 'out';
  if (error.network) return 'retry';
  return REFUSED.includes(String(error.code || '')) ? 'out' : 'retry';
}

/** "BP-0360", "0360", "360" and "bp-00360" are the same member. */
export const bpKey = (bp) => String(bp || '').replace(/\D/g, '').replace(/^0+/, '');
export const sameBp = (a, b) => !!bpKey(a) && bpKey(a) === bpKey(b);

/**
 * An invite link (/?bp=…, with k=… for the one-time sign-in link) opened on a phone in this state:
 *   state: 'none' (not signed in), 'out' (the saved sign-in could not be used and was signed out), 'ok' (it works), 'retry' (no
 *   connection, so we cannot tell; the saved sign-in is kept). signedAs: the BP number of the saved sign-in.
 * Returns what the page does: 'link' (the last-4-digits screen), 'signin' (sign-in with the link's BP filled in), 'home' (the link
 * is for the member already signed in), or 'ask' (signed in as another member: "This phone is signed in as …").
 */
export function linkPlan({ link, k, signedAs, state }) {
  if (state === 'none' || state === 'out') return k ? 'link' : 'signin';
  return sameBp(link, signedAs) ? 'home' : 'ask';
}

/** What a member token says about itself (BP number, kept on the member's own phone or not); {} when it cannot be read. */
export function tokenClaims(token) {
  try { return JSON.parse(atob(String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) || {}; } catch { return {}; }
}

/**
 * Why a saved sign-in was signed out, for the line on Home and the sign-in screen. 'code': a sign-in that carries the code's version
 * (cv: "This is my own phone" ones, and since 2.29.0 every sign-in) the server refused. The server refuses them when the member
 * chooses a new secret code (with a sign-in link, or on another phone), and when the member has left. 'ended': anything else (a
 * record not found, a 12-hour sign-in from before 2.29.0 refused).
 */
export function outReason(token, error) {
  const refused = !!error && ['permission-denied', 'unauthenticated'].includes(String(error.code || ''));
  const c = tokenClaims(token);
  return refused && (c.trusted === true || 'cv' in c) ? 'code' : 'ended';
}

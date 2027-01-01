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

/* ---------- payments saved on this phone while there is no signal (2.55.6: a list; one replaced the other before) ---------- */

/** The saved payments, oldest first: [{ bp, data (with its rid), at }]. raw: what is kept on the phone; one saved before 2.55.6 too. */
export function savedPays(raw) {
  let v = null;
  try { v = JSON.parse(raw || 'null'); } catch { /* not readable: nothing to send */ }
  return (Array.isArray(v) ? v : [v]).filter((x) => x && x.bp && x.data);
}
/** The list with this payment added (2.125.3: in the place of the one with its rid, the same payment sent again), and without the one with this rid, as kept on the phone ('' when none is left). */
export function savedPayAdd(raw, pay) {
  const list = savedPays(raw), i = list.findIndex((x) => x.data.rid === pay.data.rid);
  if (i < 0) list.push(pay); else list[i] = pay;
  return JSON.stringify(list);
}
export function savedPayDrop(raw, rid) {
  const left = savedPays(raw).filter((x) => x.data.rid !== rid);
  return left.length ? JSON.stringify(left) : '';
}
/**
 * A saved payment could not be sent. 'stop': no connection, or the sign-in has ended: keep it and send nothing more now. 'keep': it
 * can still go later (a problem on our side, too many tries, the rules still to accept, or a first copy still being saved): keep it.
 * 'final': the server will never take it as it is (it says why), so it is taken off the phone.
 */
export function savedPayTrouble(e) {
  const code = String((e && e.code) || '');
  if (!e || e.network || code === 'unauthenticated' || code === 'permission-denied') return 'stop';
  if (!['failed-precondition', 'invalid-argument'].includes(code)) return 'keep';
  return /^Please accept |still being saved/.test(e.message || '') ? 'keep' : 'final';
}

/**
 * 2.57.2: a saved payment that had help to finish in it, sent after the help stopped counting (help to finish closed, or a new
 * contribution opened meanwhile, so the money no longer covers everything owed plus the help). The server's answer says how much help
 * counted (r.boost, 0 when none), so the member reads where that money went instead of thinking it helped the family.
 * o: the saved payment ({ data, help }: help is the amount meant for help, kept since 2.57.2; unknown for one saved before).
 * Returns null when nothing needs saying, else { amount (0 when unknown), owes (true: it pays what they owe; false: paid ahead) }.
 */
export function savedHelpLost(o, r) {
  if (!o || !o.data || !o.data.boost || !r || r.boost === undefined) return null;
  // 2.62.0: a payment can help several families; when only some still counted, the rest did not go (amount: what did not go).
  const meant = Number(o.help) > 0 ? Number(o.help) : 0, got = Number(r.boost) || 0;
  if (got > 0 && !(meant > got + 0.004)) return null;
  const owes = (Array.isArray(r.items) ? r.items : []).some((x) => !/^ADV/.test(String(x)));
  return { amount: got > 0 ? Math.round((meant - got) * 100) / 100 : meant, owes };
}

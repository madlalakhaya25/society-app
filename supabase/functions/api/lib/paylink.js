// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.81.0 (the owner, 24 Dec 2026), each member's own pay link. A full admin makes it for one member when they WhatsApp them (To do >
// On hold, Remind today, or the member's page) and sends it by hand: the app never sends anything itself. The link opens one page
// with no BP number or code to type: the member's first name, what they owe now, our bank details with their BP number as the
// reference, and where to send their proof. The owner said yes to showing the first name, the BP number and the amount without a
// code. Nothing about the family, no way to leave or change details, and it never signs anybody in.
//   adminPayLink  make (a new link replaces the old one), stop (an admin takes it away on demand), or status
//   payLinkInfo   what the page shows, or one refusal that reads the same for every link that does not work
//   payLinkPay    the member's proof: saved as their own payment (member.js saveSlip), so it goes through every check and a different
//                 admin confirms it as always. One proof for each link: then it stops working.
// Built on the buddy link (buddy.js), with its own records: it never uses up the one buddy help in 6 months.
// Safety: the token is 32 letters and digits from 31 (about 158 bits), only a peppered hash of it is kept, it works 14 days (checked
// here, never by the page), and every look is counted for the caller's internet address (throttle.js keeps only a hash of it).
import * as codes from './codes.js';
import * as rules from './rules.js';
import { onCall, fail, db, env } from './core.js';
import { dailyIpTry, societyKnown } from './throttle.js';
import { saveSlip, checkSlip, once } from './member.js';
import { openCallsOf, sentOf, mourning, requestsOf } from './pledge.js';
import { leaving } from './buddy.js';
import { asAdmin, log, withMember } from './adminauth.js';
import { addReset } from './resets.js';
import { claimId, claimLink, useLink, releaseLink, markUsed } from './linkclaim.js';

export const LINK_DAYS = 14, LOOKS_PER_IP = 60, TOKEN_LEN = 32;
const DAY = 864e5;
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alike letters or digits (as loginlink.js)
const TOKEN_RE = new RegExp(`^[${ALPHABET}]{${TOKEN_LEN}}$`);
const SID_RE = /^[a-z0-9-]{3,40}$/;
const hashOf = async (sid, token) => codes.digestHex('SHA-256', `${await env.secret('code_pepper')}|paylink|${sid}|${token}`);
const linkRef = (sid, h) => db().doc(`societies/${sid}/private/paylink/links/${h}`);
const mineRef = (sid, bp) => db().doc(`societies/${sid}/private/paylink/members/${bp}`);
const round = (n) => Math.round(n * 100) / 100;

/** A new token: TOKEN_LEN characters from ALPHABET, each from the system's secure random numbers (codes.randomInt). */
export function newPayToken() { let s = ''; for (let i = 0; i < TOKEN_LEN; i++) s += ALPHABET[codes.randomInt(ALPHABET.length)]; return s; }

/** What the member owes now: the same items as Home's money card (less what payments waiting for a check already pay). */
export function owedNow(society, member, openCalls, sent) {
  return rules.owedItems(society, member, openCalls, sent || []).filter((o) => o.amount > 0);
}
const total = (items) => round(items.reduce((n, o) => n + o.amount, 0));

/* ---------- admins ---------- */

/**
 * op 'make': a new link for one member on the main list who owes something; the earlier link stops working. Returns the address to
 * put in the WhatsApp message and the time it stops. op 'stop': the link stops working now. op 'status': when the link works until.
 * Full admins only, never Claude (asAdmin refuses the robot unless an action allows it, and robot.js lets it call only its own list).
 */
export const adminPayLink = onCall(async (req) => {
  const { sid, bp, op } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const B = codes.normBp(bp), now = Date.now();
  if (!/^BP-\d{4,6}$/.test(B)) fail('Member not found.');
  if (op === 'status') {
    const mine = (await mineRef(sid, B).get()).data();
    return mine && mine.hash && mine.exp > now ? { until: mine.exp, by: mine.by || '' } : { until: 0 };
  }
  if (op === 'stop') {
    const stopped = await db().runTransaction(async (tx) => {
      const mine = (await tx.get(mineRef(sid, B))).data();
      if (!mine || !mine.hash) return false;
      tx.delete(linkRef(sid, mine.hash));
      tx.set(mineRef(sid, B), { ...mine, hash: '', exp: 0, stoppedAt: new Date(now), stoppedBy: admin.name });
      log(sid, admin, 'Stopped a pay link', `${B}: the link does not work any more`, tx);
      return true;
    });
    return { stopped };
  }
  if (op !== 'make') fail('Unknown action.');
  const m = (await db().doc(`societies/${sid}/members/${B}`).get()).data();
  if (!m || m.status !== 'active') fail('A pay link is only for a member on the main list.');
  // 2.81.0 (the security review of 24 Dec 2026): as the buddy link, never for a family in mourning or a member who asked to leave: an
  // admin speaks to them instead of sending a payment page.
  const [pl, requests] = await Promise.all([db().doc(`societies/${sid}/pledges/${B}`).get().then((d) => d.data()), requestsOf(sid, B)]);
  if (mourning(m, requests, now)) fail(`${B}'s family is dealing with a death. Please phone them instead of sending a pay link.`);
  if (leaving(m, pl)) fail(`${B} asked to leave. Please speak to them instead of sending a pay link.`);
  const site = String(society.memberUrl || '').trim().replace(/\/+$/, '');
  if (!site) fail('The member site address is not set up yet.');
  const owed = owedNow(society, m, await openCallsOf(sid), await sentOf(sid, B));
  if (!owed.length) fail(`${B} owes nothing right now (or a payment waits for a check), so there is no pay link to send.`);
  const token = newPayToken(), hash = await hashOf(sid, token), exp = now + LINK_DAYS * DAY;
  // 2.81.0 (the security review of 24 Dec 2026): the admin who makes the link could open it and send a proof with it themselves. So
  // the link keeps who made it, the payment sent with it says so (payLinkBy), and that admin never confirms it (claim.js
  // confirmBlock); for 30 days they do not confirm any payment sent from the member's account either (resets.js), as for a sign-in link.
  const by = String(admin.name || ''), byEmail = String(admin.email || '').toLowerCase();
  await withMember(sid, B, async (member, tx) => {
    const old = (await tx.get(mineRef(sid, B))).data();
    if (old && old.hash) tx.delete(linkRef(sid, old.hash)); // a link being used at this moment too: its proof still saves, once
    tx.set(linkRef(sid, hash), { bp: B, exp, by, byEmail });
    tx.set(mineRef(sid, B), { hash, exp, at: new Date(now), by });
    addReset(member, 'paylink', admin, new Date(now));
    log(sid, admin, 'Made a pay link', `${B}: works ${LINK_DAYS} days, for one proof${old && old.hash ? ' (the earlier link stopped working)' : ''}`, tx); // 2.64.0
  });
  // The token is in the address only, never in a record: the BP number is not in the address either.
  return { url: `${site}/?pay=${token}`, until: exp };
});

/* ---------- the member's page (no sign-in): every message here is translated (tests/unit/i18n.test.mjs) ---------- */

// The same words for a made-up, mistyped, old, replaced, stopped, used or expired link, and for a member who left.
const NO_LINK = 'This link does not work any more. Please ask an admin for a new one.';

/**
 * The link as opened: its record and the member, or the one refusal. The look is counted for the caller's internet address before
 * anything is read, so guessing is slow; a wrong society, a malformed token and a token nobody made all end in the same words.
 */
async function openLink(req) {
  const { sid, token } = req.data || {}, now = Date.now();
  if (!SID_RE.test(String(sid || '')) || !TOKEN_RE.test(String(token || ''))) fail(NO_LINK);
  // 2.81.0: a made-up society writes no limit record (throttle.js societyKnown).
  if (!(await societyKnown(sid, now))) fail(NO_LINK);
  if (!(await dailyIpTry(sid, 'paylinkip', req.ip, now, LOOKS_PER_IP))) fail('Too many tries today. Please try again tomorrow.');
  return { sid, now, hash: await hashOf(sid, token) };
}
async function memberOf({ sid, now, hash }) {
  const l = (await linkRef(sid, hash).get()).data();
  if (!l || !(l.exp > now)) fail(NO_LINK);
  const [s, m] = await db().getAll(db().doc(`societies/${sid}`), db().doc(`societies/${sid}/members/${l.bp}`));
  const society = s.data() || {}, member = m.data();
  if (!member || member.status !== 'active') fail(NO_LINK);
  return { link: l, society, member, owed: owedNow(society, member, await openCallsOf(sid), await sentOf(sid, l.bp)) };
}

/** Only what the page needs: never the surname, cellphone, family, hold or anything about other members. amount 0: nothing to pay. */
export const payLinkInfo = onCall(async (req) => {
  const { link, society, member, owed } = await memberOf(await openLink(req));
  // 2.81.0: only the four bank details the page shows, never anything else kept with them.
  const b = society.bank || {}, bank = Object.fromEntries(['bank', 'accountName', 'accountNumber', 'branchCode'].filter((f) => b[f] != null).map((f) => [f, String(b[f])]));
  return { name: String(member.name || '').trim().split(/\s+/)[0], bp: member.bp, amount: total(owed), bank, until: link.exp };
});

export const payLinkPay = onCall(async (req) => {
  const d = req.data || {}, o = await openLink(req);
  // The same proof sent again after a weak signal (the link is used up by then): the first answer, not an error. Kept under the
  // link's own hash, so only someone with the link can ask.
  const k = String(d.rid || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 20), rid = k.length >= 8 ? `pl${o.hash.slice(0, 18)}${k}` : '';
  if (rid) {
    const r = ((await db().doc(`societies/${o.sid}/private/requests/ids/${rid}`).get()).data() || {}).result;
    if (r && r.payNo) return { payNo: r.payNo };
  }
  const { society, member, owed } = await memberOf(o), bp = member.bp;
  if (!owed.length) fail('Nothing to pay right now. Thank you!');
  const slip = { amount: d.amount, paidOn: d.paidOn, method: 'EFT', file: d.file };
  checkSlip(slip); // a proof that cannot be saved never touches the link
  return once(o.sid, rid, async () => {
    // One proof for each link (linkclaim.js): the link is claimed in a transaction, so two copies sent at once are never two payments;
    // it is deleted once the proof is saved. If saving fails, the claim is let go only if the link is still there (Stop or a new link
    // during the save keeps it stopped), and the member's record forgets the link only while it is still this one.
    const id = claimId(), ref = linkRef(o.sid, o.hash), link = await claimLink(ref, id);
    if (!link) fail(NO_LINK);
    let r;
    try { r = await saveSlip(o.sid, bp, slip, society, member, '', { payLink: { by: link.by, byEmail: link.byEmail } }); } catch (e) { await releaseLink(ref, id); throw e; }
    await useLink(ref, id);
    await markUsed(mineRef(o.sid, bp), o.hash, { usedNo: r.payNo, usedAt: new Date() }, { hash: '', exp: 0 });
    return { payNo: r.payNo };
  });
});

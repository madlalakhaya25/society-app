// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.52.0 (the owner, 22 Dec 2026), the buddy link: a member whose support is on hold makes their own link and sends it to someone
// they choose. That person sees what is late, our bank details and where to add their proof. Nobody is ever shown a list of who owes.
//   memberBuddy  the member makes a link (a new one replaces the old one). One buddy payment in BUDDY_DAYS.
//   buddyInfo    what the person with the link sees: the member's first name, the reference, what is late, the bank details
//   buddyPay     their proof: saved as the member's own payment (member.js saveSlip), so it goes through every check and an admin
//                confirms it as always; it pays the oldest contribution first. The link then stops working.
// The society loses nothing and owes the buddy nothing: they settle it between themselves (the page says so). A payment never ends a
// hold early: the 72 hours count from when it reached us, as for every payment. Only a hash of the link is kept.
// 2.74.0 (the owner, 24 Dec 2026): also a member who owes but is not on hold yet, so a buddy can help before a hold starts. The buddy
// is then asked for what the member owes now (rules.owedItems, as Home's money card: less what payments waiting for a check pay);
// while support is on hold, for what is late, as before. Never while the family is dealing with a death (pledge.js mourning), and
// never once the member asked to leave.
import * as codes from './codes.js';
import * as rules from './rules.js';
import { onCall, fail, db, env } from './core.js';
import { newLinkToken } from './loginlink.js';
import { dailyIpTry, societyKnown } from './throttle.js';
import { claimId, claimLink, useLink, releaseLink, markUsed } from './linkclaim.js';
import { load, who, saveSlip, checkSlip, once } from './member.js';
import { lateItems, mourning, openCallsOf, requestsOf, sentOf } from './pledge.js';
import { log, memberBy } from './adminauth.js';

export const LINK_DAYS = 14, BUDDY_DAYS = 180, LOOKS_PER_IP = 60;
const DAY = 864e5;
const NO_LINK = 'This link does not work any more. Please ask for a new one.';
const hashOf = async (sid, token) => codes.digestHex('SHA-256', `${await env.secret('code_pepper')}|buddy|${sid}|${token}`);
const linkRef = (sid, h) => db().doc(`societies/${sid}/private/buddy/links/${h}`);
const mineRef = (sid, bp) => db().doc(`societies/${sid}/private/buddy/members/${bp}`);
const round = (n) => Math.round(n * 100) / 100;

/** Did a buddy already pay for this member in the last BUDDY_DAYS (a payment that was rejected or undone does not count)? */
async function helpedLately(sid, mine, now) {
  if (!mine || !mine.usedNo || now - rules.toMs(mine.usedAt) >= BUDDY_DAYS * DAY) return false;
  const p = (await db().doc(`societies/${sid}/payments/${mine.usedNo}`).get()).data();
  return !!p && !['rejected', 'undone', 'withdrawn'].includes(p.status);
}

/**
 * What the buddy is asked to pay: { late, items }. On hold with something late: what is late (2.52.0). Otherwise what the member owes
 * now (2.74.0), the same items as Home's money card. Empty items: nothing to pay.
 */
export function askOf(society, member, openCalls, sent, now = Date.now()) {
  const late = lateItems(society, member, openCalls, sent, now);
  if (member.onHold && late.length) return { late: true, items: late };
  return { late: false, items: rules.owedItems(society, member, openCalls, sent || []).filter((o) => o.amount > 0) };
}
/** Did the member ask to leave during this hold (as pledge.js choiceOf: a choice counts only for the hold it was made in)? */
export const leaving = (member, p) => !!(p && p.choice === 'leave' && !p.doneAt && member.onHold && rules.toMs(p.at) >= rules.toMs(member.onHold.since));

export const memberBuddy = onCall(async (req) => {
  const { sid, bp } = who(req);
  const { society, member } = await load(sid, bp), now = Date.now();
  const [p, calls, sent, requests] = await Promise.all([db().doc(`societies/${sid}/pledges/${bp}`).get().then((d) => d.data()), openCallsOf(sid), sentOf(sid, bp), requestsOf(sid, bp)]);
  if (mourning(member, requests, now)) fail('Please speak to an admin. We will help you.');
  if (leaving(member, p)) fail('You asked to leave. Please change your mind first.');
  const ask = askOf(society, member, calls, sent, now);
  if (!ask.items.length) fail('Nothing to pay right now. Thank you!');
  const mine = (await mineRef(sid, bp).get()).data();
  if (await helpedLately(sid, mine, now)) fail('Someone already helped you in the last 6 months. Please choose “I need help”.');
  const token = newLinkToken(), hash = await hashOf(sid, token);
  await db().runTransaction(async (tx) => {
    const old = (await tx.get(mineRef(sid, bp))).data();
    if (old && old.hash) tx.delete(linkRef(sid, old.hash));
    tx.set(linkRef(sid, hash), { bp, exp: now + LINK_DAYS * DAY });
    tx.set(mineRef(sid, bp), { ...(old || {}), hash, at: new Date(now) });
    log(sid, memberBy(bp), 'Member made a buddy link', `${bp}: works ${LINK_DAYS} days, once${old && old.hash ? ' (the earlier link stopped working)' : ''}`, tx); // 2.64.0
  });
  return { token, amount: round(ask.items.reduce((n, o) => n + o.amount, 0)), late: ask.late };
});

/** The link as opened: the member, what they are asked for (askOf), or a refusal that says the same for every link that does not work. */
async function open(req) {
  const { sid, token } = req.data || {}, now = Date.now();
  if (!/^[a-z0-9-]{3,40}$/.test(String(sid || '')) || !/^[a-z0-9]{20}$/.test(String(token || ''))) fail(NO_LINK);
  if (!(await societyKnown(sid, now))) fail(NO_LINK); // 2.81.0: a made-up society writes no limit record
  if (!(await dailyIpTry(sid, 'buddyip', req.ip, now, LOOKS_PER_IP))) fail('Too many tries today. Please try again tomorrow.');
  const hash = await hashOf(sid, token), l = (await linkRef(sid, hash).get()).data();
  if (!l || !(l.exp > now)) fail(NO_LINK);
  const [s, m] = await db().getAll(db().doc(`societies/${sid}`), db().doc(`societies/${sid}/members/${l.bp}`));
  const society = s.data() || {}, member = m.data();
  if (!member || member.status !== 'active') fail(NO_LINK);
  return { sid, hash, link: l, society, member, ask: askOf(society, member, await openCallsOf(sid), await sentOf(sid, l.bp), now) };
}

/** late: true while support is on hold (the page says "is late"); false for a member not on hold yet (2.74.0). */
export const buddyInfo = onCall(async (req) => {
  const { society, member, ask } = await open(req);
  return { name: String(member.name || '').trim().split(/\s+/)[0], bp: member.bp, amount: round(ask.items.reduce((n, o) => n + o.amount, 0)), late: ask.late, levy: Number(society.levy || 0), bank: society.bank || {}, society: society.name || '' };
});

export const buddyPay = onCall(async (req) => {
  const d = req.data || {};
  // The same proof sent again after a weak signal (the link is used up by then): the first answer, not an error.
  const k = String(d.rid || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 35);
  if (k.length > 12 && /^[a-z0-9-]{3,40}$/.test(String(d.sid || ''))) {
    const r = ((await db().doc(`societies/${d.sid}/private/requests/ids/buddy${k}`).get()).data() || {}).result;
    if (r && r.payNo) return { payNo: r.payNo };
  }
  const o = await open(req), bp = o.member.bp;
  const from = String(d.from || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (from.length < 2) fail('Please type your name.');
  const slip = { amount: d.amount, paidOn: d.paidOn, method: 'EFT', file: d.file };
  checkSlip(slip); // 2.81.0: a proof that cannot be saved never touches the link
  return once(o.sid, k && 'buddy' + k, async () => {
    // One proof for each link (2.81.0, linkclaim.js): the link is claimed in a transaction, so two copies sent at once are never two
    // payments, and deleted once the proof is saved. If saving fails, the claim is let go only if the link is still there (a new link
    // made during the save is not undone), and the member's record forgets the link only while it is still this one. usedNo is always
    // kept: the 6 months count from it.
    const id = claimId(), ref = linkRef(o.sid, o.hash);
    if (!(await claimLink(ref, id))) fail(NO_LINK);
    let r;
    try { r = await saveSlip(o.sid, bp, slip, o.society, o.member, from); } catch (e) { await releaseLink(ref, id); throw e; }
    await useLink(ref);
    await markUsed(mineRef(o.sid, bp), o.hash, { usedNo: r.payNo, usedAt: new Date() }, { hash: '' });
    return { payNo: r.payNo };
  });
});

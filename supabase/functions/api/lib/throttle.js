// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Wrong-try limits that hold when many tries arrive at the same moment (2.29.0). Before, the count of wrong tries was read, the
// code checked, and the count written afterwards, so tries sent together were not all counted. Now every try is counted in a
// transaction BEFORE the code is checked, and given back only when it was right. Also: a limit for one internet address across all
// members, and a society-wide limit on wrong secret codes. The address itself is never kept: only a peppered hash of it (POPIA).
import * as codes from './codes.js';
import { db, env } from './core.js';

/** The caller's internet address as the platform passes it on ('' when there is none, for example in tests). */
export function clientIp(req) {
  const h = (n) => String((req && req.headers && req.headers.get(n)) || '');
  return (h('cf-connecting-ip') || h('x-real-ip') || h('x-forwarded-for').split(',')[0]).trim().slice(0, 64);
}

/** Where the wrong tries from one internet address are counted, or null when the address is not known. */
export async function ipRef(sid, ip) {
  const v = String(ip || '').trim();
  if (!v) return null;
  const key = (await codes.hashCode(await env.secret('code_pepper'), sid, 'ip', v)).slice(0, 40);
  return db().doc(`societies/${sid}/private/limits/ip/${key}`);
}

/**
 * Count one try before it is checked, in a transaction. blocked(fails, now) says whether the limit is already reached: then nothing
 * is counted and false is returned. True: the try was counted and may go ahead.
 */
export async function takeTry(ref, now, blocked) {
  if (!ref) return true;
  return db().runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() || {};
    const fails = codes.pruneFails(Array.isArray(d.fails) ? d.fails : [], now);
    if (blocked(fails, now)) return false;
    tx.set(ref, { fails: fails.concat([now]) }, { merge: true });
    return true;
  });
}

/** The try was right (or never checked): take it off again. clear: also forget the earlier wrong tries (one member or one admin). */
export async function giveBack(ref, now, clear = false) {
  if (!ref) return;
  await db().runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() || {};
    const fails = Array.isArray(d.fails) ? d.fails.slice() : [];
    const i = fails.lastIndexOf(now);
    if (i >= 0) fails.splice(i, 1);
    tx.set(ref, { fails: clear ? [] : fails }, { merge: true });
  });
}

/** The society has had so many wrong secret codes this hour that signing in with a code waits until the hour is over. */
export async function societyBusy(sid, now) {
  const d = (await db().doc(`societies/${sid}/private/limits`).get()).data() || {};
  return d.hourKey === Math.floor(now / codes.HOUR) && Number(d.count || 0) >= codes.LIMITS.societyPerHour;
}

/**
 * At most `max` times a day from one internet address (joining online, the buddy and pay links). True when allowed (and counted), in a
 * transaction. 2.81.0 (the security review of 24 Dec 2026): a call whose address is not known shares one count, instead of no limit.
 */
export async function dailyIpTry(sid, kind, ip, now, max) {
  const ref = await ipRef(sid, String(ip || '').trim() || 'no-address');
  const day = db().doc(ref.path.replace('/private/limits/ip/', `/private/limits/${kind}/`));
  return db().runTransaction(async (tx) => {
    const at = (((await tx.get(day)).data() || {}).at || []).filter((t) => now - t < 864e5);
    if (at.length >= max) return false;
    tx.set(day, { at: at.concat([now]) });
    return true;
  });
}

/**
 * 2.81.0 (the security review of 24 Dec 2026): does this society exist? Asked before a limit record is written for a link opened by
 * someone who is not signed in, so a made-up society name writes nothing. A yes is kept for 10 minutes; a no is never kept.
 */
const KNOWN = new Map();
export async function societyKnown(sid, now = Date.now()) {
  const hit = KNOWN.get(sid);
  if (hit && hit > now) return true;
  if (!(await db().doc(`societies/${sid}`).get()).exists) return false;
  if (KNOWN.size > 50) KNOWN.clear();
  KNOWN.set(sid, now + 10 * 60e3);
  return true;
}

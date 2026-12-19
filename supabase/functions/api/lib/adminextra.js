// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Extra time on a contribution (2.26.0, the owner's decision of 19 Dec 2026; the rules are in extratime.js):
//   extraTime/{callId}_{bp}   one ask per contribution per member: { callId, bp, days, reason, status: asked | given | refused,
//                             askedBy, askedByEmail, askedAt, decidedBy, decidedByEmail, decidedAt, until, note }
//   members/{bp}.extra        { [callId]: { until, days, reason, askedBy, givenBy, givenByEmail, at } } once a second admin gave it
// A full admin asks (with a reason); a DIFFERENT full admin gives or refuses it. The robot can do none of this. While it applies the
// member is not put on hold for that contribution (rules.holdsDue, rules.memberDue); after the new time the normal hold applies.
import { onCall, fail, db, HttpsError } from './core.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as codes from './codes.js';
import { asAdmin, log, withMember, notOwnBp } from './adminauth.js';
import { askBlock, giveBlock, extraRecord, extraSettings, askId, extraUntil, EXTRA_DAYS_CAP } from './extratime.js';

const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const row = (a) => ({ id: askId(a.callId, a.bp), callId: a.callId, bp: a.bp, days: Number(a.days), reason: a.reason || '', status: a.status, askedBy: a.askedBy || '', askedByEmail: a.askedByEmail || '',
  askedAt: rules.toMs(a.askedAt) || null, decidedBy: a.decidedBy || '', decidedAt: rules.toMs(a.decidedAt) || null, until: rules.toMs(a.until) || null, note: a.note || '' });

/**
 * Full admins (never the robot):
 *   { op: 'ask', bp, callId, days, reason }   ask for extra days on one open contribution (before its due time)
 *   { op: 'give' | 'refuse', id, note }        a DIFFERENT full admin decides; give writes member.extra[callId]
 *   { op: 'list', bp? }                        the asks waiting (and, with bp, that member's asks of any status)
 * Each ask and decision is logged.
 */
export const adminExtraTime = onCall(async (req) => {
  const { sid, op, bp, callId, days, reason, id, note } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const col = db().collection(`societies/${sid}/extraTime`);
  if (op === 'list') {
    const B = bp ? codes.normBp(bp) : '';
    const docs = (await (B ? col.where('bp', '==', B) : col.where('status', '==', 'asked')).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
    return { asks: docs.map(row).sort((a, b) => (a.askedAt || 0) - (b.askedAt || 0)), settings: extraSettings(society) };
  }
  if (op === 'ask') {
    const B = codes.normBp(bp), C = String(callId || '');
    if (!/^BP-\d{4}$/.test(B)) fail('Member not found.');
    if (!/^L-\d{4,6}$/.test(C)) fail('Choose the contribution.');
    const why = clean(reason, 160), n = Number(days);
    const ref = col.doc(askId(C, B));
    const out = await db().runTransaction(async (tx) => {
      const [m, c, before] = await Promise.all([tx.get(db().doc(`societies/${sid}/members/${B}`)), tx.get(db().doc(`societies/${sid}/calls/${C}`)), tx.get(ref)]).then((x) => x.map((d) => d.data()));
      const b = askBlock({ member: m, call: c ? { id: C, ...c } : null, days: n, reason: why, society, before: before || null });
      if (b) fail(b);
      const ask = { callId: C, bp: B, days: n, reason: why, status: 'asked', askedBy: admin.name, askedByEmail: admin.email, askedAt: new Date(), until: new Date(extraUntil({ id: C, ...c }, n)),
        ...(before ? { before: { status: before.status, decidedBy: before.decidedBy || '', note: before.note || '' } } : {}) };
      tx.set(ref, ask);
      log(sid, admin, 'Extra time asked', `${B} ${C}: ${n} ${n === 1 ? 'day' : 'days'}, until ${rules.saShort(rules.toMs(ask.until), true)}: ${why}. A different full admin must confirm it`, tx);
      return ask;
    });
    return { ok: true, id: askId(C, B), until: out.until };
  }
  if (op === 'give' || op === 'refuse') {
    if (!/^L-\d{4,6}_BP-\d{4}$/.test(String(id || ''))) fail('Not found.');
    const ref = col.doc(String(id));
    const a0 = (await ref.get()).data();
    if (!a0) fail('Not found.');
    const why = clean(note, 160);
    if (op === 'refuse') {
      await db().runTransaction(async (tx) => {
        const a = (await tx.get(ref)).data();
        if (!a || a.status !== 'asked') fail('This is no longer waiting.');
        tx.update(ref, { status: 'refused', decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: new Date(), note: why });
        log(sid, admin, a.askedByEmail === admin.email ? 'Extra time taken back' : 'Extra time refused', `${a.bp} ${a.callId}: ${a.days} days (asked by ${a.askedBy})${why ? `: ${why}` : ''}`, tx);
      });
      return { ok: true, status: 'refused' };
    }
    notOwnBp(admin, a0.bp, 'extra time for it'); // 2.29.0
    const call = (await db().doc(`societies/${sid}/calls/${a0.callId}`).get()).data();
    const rec = await withMember(sid, a0.bp, async (m, tx) => {
      const a = (await tx.get(ref)).data();
      const b = giveBlock({ ask: a, adminEmail: admin.email, member: m, call: call ? { id: a0.callId, ...call } : null, society });
      if (b) fail(b);
      const r = extraRecord(a, { id: a0.callId, ...call }, admin);
      m.extra = { ...(m.extra || {}), [a0.callId]: r };
      tx.update(ref, { status: 'given', decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: new Date(), until: r.until, note: why });
      log(sid, admin, 'Extra time given', `${a.bp} ${a.callId}: ${a.days} ${a.days === 1 ? 'day' : 'days'}, no hold until ${rules.saShort(r.until.getTime(), true)} (asked by ${a.askedBy}: ${a.reason})`, tx);
      return r;
    });
    return { ok: true, status: 'given', until: rec.until };
  }
  fail('Choose ask, give, refuse or list.');
});

/** Super admins: switch extra time on or off and set the most days (1 to 7; the owner's default is 3). Logged. */
export const adminSetExtraTime = onCall(async (req) => {
  const { sid, on, maxDays } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can do this.');
  const n = Number(maxDays);
  if (typeof on !== 'boolean') fail('Say whether extra time is on or off.');
  if (!Number.isInteger(n) || n < 1 || n > EXTRA_DAYS_CAP) fail(`The most extra days must be 1 to ${EXTRA_DAYS_CAP}.`);
  await db().doc(`societies/${sid}`).set({ extraTime: { on, maxDays: n, by: admin.name, at: new Date() } }, { merge: true });
  await log(sid, admin, 'Extra time settings', `${on ? 'On' : 'Off'}, at most ${n} ${n === 1 ? 'day' : 'days'}`);
  return { ok: true, settings: { on, maxDays: n } };
});

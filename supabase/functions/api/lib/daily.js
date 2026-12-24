// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// A once-a-night check (run by the database at midnight, South African time). Being paused is worked out from
// the pay-by date each time a page opens, so this changes nobody's record. It writes one line in the activity log
// so there is a record of who was paused and when, and it is safe to run again: it does nothing twice in a day.
import { env } from './core.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { applyIfDue } from './guard.js';
import { certsDue, certFilePaths, certFilesDeleted } from './checks.js';
import { syncFlags } from './adminflags.js';
import { maybeApplyHolds } from './adminmembers.js';
import { nightMoneyCheck } from './nightcheck.js';
import { nightAutoTie } from './adminbankgap.js';
import { settleBoosts } from './boost.js';
import { earlyNightly } from './early.js';
import { recordFault, trimIssues } from './errlog.js';
import { nightLearn } from './afterpay.js';
import { trimLinks } from './linkclaim.js';

const dayKey = (now) => new Date(now + 2 * 3600e3).toISOString().slice(0, 10); // South African date

export async function dailyCheck(now = Date.now()) {
  const done = [];
  const socs = await env.db.collection('societies').get();
  for (const s of socs.docs) {
    const sid = s.id, society = s.data();
    await nightlyExtras(sid, society, now);
    if (!rules.feeInUse(society)) continue;
    const ref = env.db.doc(`societies/${sid}/stats/daily`);
    const last = (await ref.get()).data() || {};
    if (last.day === dayKey(now)) continue;
    const snap = await env.db.collection(`societies/${sid}/members`).where('status', '==', 'active').limit(ledger.LEDGER_MAX).get();
    const paused = snap.docs.map((d) => d.data()).filter((m) => rules.isPaused(society, m, now));
    const since = Number(last.at || 0);
    const fresh = paused.filter((m) => rules.toMs((m.regFee || {}).due) > since);
    await ref.set({ day: dayKey(now), at: now, paused: paused.length });
    if (paused.length) {
      await env.db.collection(`societies/${sid}/log`).add({
        at: new Date(now), admin: 'System', email: '', action: 'Registration fee deadline',
        details: `${paused.length} members are paused (fee unpaid after the pay-by date)${since ? `, ${fresh.length} new since the last check` : ''}`,
      });
    }
    done.push({ sid, paused: paused.length });
  }
  return done;
}

/**
 * Every night, for every society (2.2): a waiting change to the admins or payout approvers takes effect once its 48 hours
 * are up (guard.js), and death certificates are deleted the number of months after the family was paid (2.76.0: or the
 * request was not accepted) that the owner chose (certMonths; 0 or unset keeps them). The request keeps the ID number's hash and last 4 digits, and says when the
 * file was deleted. A failure here is logged and does not stop the rest of the check.
 */
async function nightlyExtras(sid, society, now) {
  // 2.64.0: a step that fails is also kept as a fault (night:<step>) for Errors and slow calls, not only in the function's own log.
  const failed = (step, e) => { console.error('daily:', step, sid, e && e.message); return recordFault(sid, `night:${step}`, e); };
  try { await applyIfDue(sid, now); } catch (e) { await failed('change', e); }
  // 2.30.0: the hold check runs at night too (and every 15 minutes, holdCheck), not only when someone opens the app.
  try { await maybeApplyHolds(sid, now); } catch (e) { await failed('holds', e); }
  // 2.31.0: the nightly money check, after the hold check (nightcheck.js): once a day, saved in stats/moneyCheck and logged. A
  // check that cannot run is saved as "could not check" inside it; this catch is only for a failure to save at all.
  // 2.55.0: help to finish (boost.js): give back to the helpers what late members paid, and close what is over (before the money
  // check, so it sees tonight's credit).
  try { await settleBoosts(sid, now); } catch (e) { await failed('helpToFinish', e); }
  // 2.55.8: early help that is due goes back to money paid ahead (early.js), after help to finish has used what it could.
  try { await earlyNightly(sid, now); } catch (e) { await failed('earlyHelp', e); }
  // 2.78.0: what a confirmed or rejected payment still had to teach the payer register and memory (afterpay.js), before the bank line
  // ties, which use that memory.
  try { await nightLearn(sid, now); } catch (e) { await failed('learn', e); }
  // 2.56.0: the certain bank line ties first (Bank vs app), so the money check counts them.
  // 2.72.0: what it tied is said in the money check's log line ("The app tied N bank lines tonight").
  let tied = null;
  try { tied = await nightAutoTie(sid); } catch (e) { await failed('bankTies', e); }
  // 2.64.0: the problems list is trimmed first (refusals, slow and network calls after 30 days, faults after 180), and the money
  // check's log line says how many went.
  let trimmed = null;
  try { trimmed = await trimIssues(sid, now); } catch (e) { await failed('trimProblems', e); }
  try { await nightMoneyCheck(sid, now, { trimmed, tied }); } catch (e) { await failed('moneyCheck', e); }
  // 2.26.0: the robot works out the fraud flags every night too, so a new one is counted on the day it appears ("This week").
  try { await syncFlags(sid, now); } catch (e) { await failed('flags', e); }
  // 2.81.0: pay and buddy link records whose 14 days are over are deleted (linkclaim.js).
  try { await trimLinks(sid, now); } catch (e) { await failed('links', e); }
  if (!(Number(society.certMonths) > 0)) return;
  try {
    const finished = (await env.db.collection(`societies/${sid}/requests`).where('status', 'in', ['paid', 'rejected']).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
    const due = certsDue(finished, society.certMonths, now).slice(0, 50);
    for (const r of due) {
      // The certificate and any an admin replaced (certFiles, 2.17.2): all of them go at the same time.
      for (const path of certFilePaths(r)) await env.files.remove(path);
      await env.db.doc(`societies/${sid}/requests/${r.no}`).update({ file: null, fileDeletedAt: new Date(now), fileDeletedAfter: Number(society.certMonths),
        ...(Array.isArray(r.certFiles) && r.certFiles.length ? { certFiles: certFilesDeleted(r.certFiles, new Date(now)) } : {}) });
    }
    if (due.length) {
      await env.db.collection(`societies/${sid}/log`).add({ at: new Date(now), admin: 'System', email: '', action: 'Deleted death certificates',
        details: `${due.map((r) => r.no).join(', ')}: ${society.certMonths} months after the family was paid or the request was not accepted` });
    }
  } catch (e) { await failed('certificates', e); }
}

/**
 * 2.30.0: the hold check for every society, from the database's own job every 15 minutes (migration 20261219180000_hold_check.sql,
 * with the cron key). Each society is checked each run (at most every 14 minutes: maybeApplyHolds, one small read when it ran just now), and
 * a society with no open contribution reads nothing more (adminmembers holdWorkToDo). A failure for one society does not stop the
 * others. Returns [{ sid, onHold }].
 */
export async function holdCheck(now = Date.now()) {
  const out = [];
  for (const s of (await env.db.collection('societies').get()).docs) {
    // At most every 14 minutes, so each 15-minute run checks.
    try { out.push({ sid: s.id, onHold: await maybeApplyHolds(s.id, now, 14 * 60e3) }); } catch (e) { console.error('holdCheck', s.id, e && e.message); await recordFault(s.id, 'night:holdCheck', e); out.push({ sid: s.id, error: true }); }
  }
  return out;
}

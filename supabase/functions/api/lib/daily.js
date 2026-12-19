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
 * are up (guard.js), and death certificates are deleted the number of months after the family was paid that the owner
 * chose (certMonths; 0 or unset keeps them). The request keeps the ID number's hash and last 4 digits, and says when the
 * file was deleted. A failure here is logged and does not stop the rest of the check.
 */
async function nightlyExtras(sid, society, now) {
  try { await applyIfDue(sid, now); } catch (e) { console.error('daily: change', sid, e && e.message); }
  // 2.26.0: the robot works out the fraud flags every night too, so a new one is counted on the day it appears ("This week").
  try { await syncFlags(sid, now); } catch (e) { console.error('daily: flags', sid, e && e.message); }
  if (!(Number(society.certMonths) > 0)) return;
  try {
    const paid = (await env.db.collection(`societies/${sid}/requests`).where('status', '==', 'paid').limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
    const due = certsDue(paid, society.certMonths, now).slice(0, 50);
    for (const r of due) {
      // The certificate and any an admin replaced (certFiles, 2.17.2): all of them go at the same time.
      for (const path of certFilePaths(r)) await env.files.remove(path);
      await env.db.doc(`societies/${sid}/requests/${r.no}`).update({ file: null, fileDeletedAt: new Date(now), fileDeletedAfter: Number(society.certMonths),
        ...(Array.isArray(r.certFiles) && r.certFiles.length ? { certFiles: certFilesDeleted(r.certFiles, new Date(now)) } : {}) });
    }
    if (due.length) {
      await env.db.collection(`societies/${sid}/log`).add({ at: new Date(now), admin: 'System', email: '', action: 'Deleted death certificates',
        details: `${due.map((r) => r.no).join(', ')}: ${society.certMonths} months after the family was paid` });
    }
  } catch (e) { console.error('daily: certificates', sid, e && e.message); }
}

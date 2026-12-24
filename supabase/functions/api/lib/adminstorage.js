// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.66.0, slip storage (the rules are in slipstore.js): the server parts.
//   fileStats / fileSizes   what the file storage holds (the database functions file_stats and file_sizes, 20261224130000)
//   busyFor                 what the rest of the app still has open on payments whose slip could be deleted
//   removeSlipFile          the ONLY place a slip is deleted from storage: it refuses any file that is not a payment's own slip
//   storageStats / noteStorage   the times kept by the backup script's calls (stats/storage)
//   backupHealth            when the last nightly backup was (stats/storage, or the log before 2.66.0), for To do
//   adminStorage            the storage panel, More > Super admin > Storage and backups (super admins)
import * as ledger from './ledger.js';
import { onCall, db, env } from './core.js';
import { asSuper } from './adminsuper.js';
import { openDoubles } from './admindoubles.js';
import { bankListNow } from './adminrobot.js';
import { isSlipPath, busyReasons, storageSummary, backupAge, slipsToArchive, ARCHIVE_DAYS } from './slipstore.js';

const statsRef = (sid) => db().doc(`societies/${sid}/stats/storage`);

/** { count, bytes, projectBytes } of the society's files (and every file of the project: the free plan's 1 GB), or null. */
export async function fileStats(sid) {
  try { return await db().rpc('file_stats', { sid }); } catch (e) { console.error('file_stats', e && e.message); return null; }
}
/** The size in bytes of each of these stored files (path → size; a file that is not there is left out). {} when it cannot be read. */
export async function fileSizes(sid, paths) {
  if (!paths.length) return {};
  try { return (await db().rpc('file_sizes', { sid, names: paths })) || {}; } catch (e) { console.error('file_sizes', e && e.message); return {}; }
}

/**
 * What the rest of the app has open on these payments (slipstore.busyReasons): fixes waiting or running, open pairs of doubles,
 * the "confirmed payments seen in the bank" list and refunds waiting. Read only when there is something to delete. If any of it
 * cannot be read, every payment counts as busy (if in doubt, keep it).
 */
export async function busyFor(sid, payments) {
  if (!payments.length) return new Map();
  try {
    const [fixes, doubles, bank, members] = await Promise.all([
      db().collection(`societies/${sid}/fixes`).where('status', 'in', ['to-check', 'running']).limit(500).get().then((s) => s.docs.map((d) => d.data())),
      openDoubles(sid),
      bankListNow(sid),
      db().getAll(...[...new Set(payments.map((p) => p.bp).filter((bp) => /^BP-\d{3,6}$/.test(String(bp || ''))))].map((bp) => db().doc(`societies/${sid}/members/${bp}`))),
    ]);
    const refundBps = members.map((d) => d.data()).filter((m) => m && m.refund && !m.refund.paidAt).map((m) => m.bp);
    return busyReasons({ fixes, openPairs: doubles.open || [], bankNos: [...bank.nos], refundBps }, payments);
  } catch (e) {
    console.error('slip delete: open checks', e && e.message);
    return new Map(payments.map((p) => [p.no, 'the open checks could not be read']));
  }
}

/** Delete the app's copy of one payment's slip. Refuses (throws) anything that is not that payment's own slip (slipstore.isSlipPath). */
export async function removeSlipFile(sid, no, path) {
  if (!isSlipPath(sid, no, path)) throw new Error(`Not a payment slip: ${String(path).split('/').slice(2, 4).join(' ')} was not deleted.`);
  await env.files.remove(path);
}

export async function storageStats(sid) { return (await statsRef(sid).get()).data() || {}; }
/** Keep a time or the script's version on stats/storage (best effort: it must never stop a backup). */
export async function noteStorage(sid, data) {
  try { await statsRef(sid).set(data, { merge: true }); } catch (e) { console.error('stats/storage', e && e.message); }
}

/**
 * When the last nightly backup was: stats/storage.backupAt (2.66.0), else the newest "Nightly backup" line of the log (backups
 * before 2.66.0), which is then kept on stats/storage so the log is read once. { at, days, late }.
 */
export async function backupHealth(sid, now = Date.now()) {
  const s = await storageStats(sid);
  if (s.backupAt || s.backupLookedAt) return backupAge(s.backupAt, now); // looked once and found none: no backup is known (late)
  const last = (await db().collection(`societies/${sid}/log`).where('action', '==', 'Nightly backup').orderBy('at', 'desc').limit(1).get()).docs.map((d) => d.data())[0];
  await noteStorage(sid, { backupLookedAt: new Date(now), ...(last && last.at ? { backupAt: last.at, backupFrom: 'log' } : {}) });
  return backupAge(last && last.at, now);
}

/**
 * Super admins (More > Super admin > Storage and backups): files and MB used of the free 1 GB, slips waiting to be copied to
 * Google Drive, copied, deleted from the app and due in the next 30 days, files kept for good, the last backup and the last slip
 * archive. Read only. Counts and times only.
 */
export const adminStorage = onCall(async (req) => {
  const { sid } = req.data || {};
  await asSuper(req, sid);
  const [payments, files, health, stats] = await Promise.all([
    ledger.allData(db().collection(`societies/${sid}/payments`), 'no', 'payments'), fileStats(sid), backupHealth(sid), storageStats(sid)]);
  const waiting = slipsToArchive(payments, Date.now(), ARCHIVE_DAYS, 1e6).length;
  const out = storageSummary(sid, payments, files, { ...stats, backupAt: health.at || null }, waiting);
  return { ...out, copyDays: ARCHIVE_DAYS };
});

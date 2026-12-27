// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.66.0, the owner's slip storage decision of 24 December 2026: the free file storage (1 GB) fills up around
// May 2027 at about 150 MB a month, and then members cannot send slips. So the app's own copy of a PAYMENT SLIP is deleted 4 months
// (DELETE_DAYS) after the payment was settled (confirmed or rejected), once the owner's backup script copied it to Google Drive
// (at 90 days, ARCHIVE_DAYS in migrate.js) and checked, on the night of the delete, that the Drive copy is still there and is the
// same size. Death certificates, ID copies, family and claim documents, bank statement pictures and anything else are never deleted
// here. With one owner this is enough (2.29.0 waited for a second owner's script, and so never deleted anything).
// Pure rules only (no database): the server parts are in migrate.js (the script's calls) and adminstorage.js (the admin page).

/** Days after a payment was settled (confirmed or rejected) before the owner's script copies its slip to Google Drive (since 2.29.0). */
export const ARCHIVE_DAYS = 90;
/** Days after a payment was settled (confirmed or rejected) before the app's copy of its slip may be deleted. */
export const DELETE_DAYS = 120;
/** The free plan's file storage, in bytes (1 GB). */
export const FREE_BYTES = 1024 ** 3;
/**
 * A backup older than this is late: red on the storage panel, a red row on To do for super admins, and (2.103.0) the nightly check
 * "Backup ran last night". It runs once a night, so 36 hours is one missed night (2 days before 2.103.0).
 */
export const BACKUP_LATE_HOURS = 36;
/** The script version that checks the Drive copy before a delete (tools/backup/backup.gs). An older one never causes a delete. */
export const SCRIPT_V = 2;

const DAY = 864e5;
export const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : v && v.$date ? Date.parse(v.$date) : Number(v) || 0);

/** Which payments' slips may be copied to Drive now, oldest first (2.29.0; moved here from migrate.js in 2.66.0). Not one already copied. */
export function slipsToArchive(payments, now = Date.now(), days = ARCHIVE_DAYS, limit = 40) {
  const cutoff = now - days * DAY;
  return payments
    .filter((p) => p && p.file && !p.archived && (p.status === 'confirmed' || p.status === 'rejected') && ms(p.decidedAt) && ms(p.decidedAt) < cutoff)
    .sort((a, b) => ms(a.decidedAt) - ms(b.decidedAt))
    .slice(0, limit);
}

/** How long a slip or certificate counts as new for the second copy in Google Drive (2.105.0): from the day the file came in. */
export const RECENT_DAYS = 90;
/** When this record's file came in: the record's own time, a proof added later, or the time in a replaced certificate's name. */
export const fileCameIn = (r) => Math.max(ms(r && r.receivedAt), ms(r && r.proofAddedAt), Number((/ [a-z ]*-(1\d{12})\.[a-z0-9]+$/.exec(String((r && r.file) || '')) || [])[1]) || 0);
/**
 * 2.105.0: the files that came in during the last RECENT_DAYS, so that Google Drive has a second copy of each from the next night on
 * (before, only slips settled 90 days ago were copied, and never a certificate). Death certificates first, then the oldest. A slip
 * the archive already copied is not listed again. month: the folder, the same as the archive's for a slip (the day it was paid), so
 * that one Drive copy does for both.
 */
export function recentFiles(payments, requests, now = Date.now(), days = RECENT_DAYS) {
  const since = now - days * DAY;
  const pick = (list, kind) => list.filter((r) => r && r.no && r.file && !r.archived && fileCameIn(r) > since)
    .map((r) => ({ no: r.no, kind, file: r.file, name: String(r.file).split('/').pop(), at: fileCameIn(r),
      month: kind === 'slip' ? slipMonth(r) : new Date(ms(r.receivedAt || fileCameIn(r)) + 2 * 36e5).toISOString().slice(0, 7) })) // South African month
    .sort((a, b) => a.at - b.at);
  return [...pick(requests, 'certificate'), ...pick(payments, 'slip')];
}
/** The month folder of a payment's slip in Google Drive. */
export const slipMonth = (p) => String((p && p.paidOn) || '').slice(0, 7) || 'unknown';

/**
 * Is this the payment's own slip, as the member or an admin sent it with the payment? Only those may be deleted. The file must be
 * in the payment's own folder with the name the app gives a slip sent with a payment ("P-0101 BP-0042.jpg", member.js and
 * adminpay.js). A proof added or replaced later ("… proof-…", often a picture of the bank statement), an undo or pair proof, a
 * death certificate, a bank letter or a member's picture never has that name in that folder.
 */
export function isSlipPath(sid, no, path) {
  if (!/^[a-z0-9-]{3,40}$/.test(String(sid || '')) || !/^P-\d{4,6}$/.test(String(no || ''))) return false;
  return new RegExp(`^societies/${sid}/payments/${no}/${no} BP-\\d{3,6}\\.[a-z0-9]{2,5}$`).test(String(path || ''));
}

/**
 * Why this payment's slip stays in the app ('' when it may be deleted, as far as the payment itself shows). Kept, if in doubt:
 * not a payment slip; a bank statement picture or a proof added or replaced later; not settled (or undone since); settled less than
 * DELETE_DAYS ago; not copied to Drive by the owner's script (no Drive id), or the file changed since it was copied; held, or Claude
 * was asked to read it, or Claude's suggestion to undo it is still open. busy: what the rest of the app has open on this payment
 * (busyReason).
 */
export function slipKeepReason(sid, p, now = Date.now(), busy = '') {
  if (!p || !p.file) return 'no file in the app';
  if (!isSlipPath(sid, p.no, p.file)) return 'not a payment slip';
  if (['statement', 'deposit', 'cash'].includes(p.source)) return 'a bank statement picture or receipt';
  if (p.proofAddedAt || p.proofAddedVia || (Array.isArray(p.oldProofs) && p.oldProofs.length)) return 'a proof added later';
  if (!['confirmed', 'rejected'].includes(p.status)) return 'not settled';
  const at = ms(p.decidedAt);
  if (!at || at > now - DELETE_DAYS * DAY) return 'settled less than 4 months ago';
  const a = p.archived;
  if (!a || !/^[A-Za-z0-9_-]{10,100}$/.test(String(a.driveId || ''))) return 'not copied to Google Drive yet';
  if (a.from !== p.file) return 'changed since it was copied';
  if (a.deletedAt) return 'already deleted';
  if (p.held || p.robotAsk || (p.robotUndo && !p.robotUndo.dismissed)) return 'open in the app';
  return busy || '';
}

/**
 * What the rest of the app still has open on these payments (pure, from records the server read): a fix waiting for a second
 * admin or running that names the payment anywhere (an undo, a refund, a bank line tie, a proof, a correction …), an open pair of
 * possible doubles, the nightly "confirmed payments seen in the bank" list, and a refund of credit waiting for the payment's
 * member. Returns Map(no → reason).
 */
export function busyReasons({ fixes = [], openPairs = [], bankNos = [], refundBps = [] }, payments) {
  const out = new Map();
  const nos = new Set(payments.map((p) => p.no));
  for (const f of fixes) {
    const text = JSON.stringify(f || {});
    for (const no of nos) if (new RegExp(`\\b${no}\\b`).test(text)) out.set(no, out.get(no) || 'a fix is waiting');
  }
  for (const x of openPairs) for (const no of [x && x.a && x.a.no, x && x.b && x.b.no]) if (nos.has(no) && !out.has(no)) out.set(no, 'in an open pair of doubles');
  for (const no of bankNos) if (nos.has(no) && !out.has(no)) out.set(no, 'not seen in the bank yet');
  const refunds = new Set(refundBps);
  for (const p of payments) if (refunds.has(p.bp) && !out.has(p.no)) out.set(p.no, 'a refund is waiting');
  return out;
}

/**
 * The script's check of one slip at delete time, against the payment and the app's file now. '' when the delete may go ahead.
 * item: { no, driveId, size, checked } from the script (2.66.0: it opened the Drive file, found it not in the bin, and read its
 * size). appSize: the size of the app's file now (from storage). Every field is required: an old script sends none of them.
 */
export function deleteCheck(p, item, appSize) {
  if (!item || item.checked !== true) return 'the Drive copy was not checked';
  if (!p || !p.archived || String(item.driveId || '') !== String(p.archived.driveId || '')) return 'not the Drive copy the app knows';
  const size = Number(item.size);
  if (!(appSize > 0)) return 'the app does not know the file size';
  if (!Number.isInteger(size) || size !== appSize) return 'the Drive copy is not the same size';
  if (p.archived.size != null && Number(p.archived.size) !== appSize) return 'the file changed since it was copied';
  return '';
}

/** How old the last backup is: { at (ms), days (whole days), hours (2.103.0), late }. No backup known: late. */
export function backupAge(at, now = Date.now()) {
  const t = ms(at);
  if (!t) return { at: 0, days: null, hours: null, late: true };
  const days = Math.floor(Math.max(0, now - t) / DAY);
  return { at: t, days, hours: Math.floor(Math.max(0, now - t) / 36e5), late: now - t > BACKUP_LATE_HOURS * 36e5 };
}

/**
 * The storage panel's numbers (pure). payments: every payment; files: { count, bytes, projectBytes } from storage (or null when it
 * could not be read); stats: the stats/storage record (times kept by the script's calls); waiting: the number to copy (slipsToArchive).
 */
export function storageSummary(sid, payments, files, stats, waiting, now = Date.now()) {
  const s = stats || {};
  let copied = 0, deleted = 0, dueSoon = 0, kept = 0;
  for (const p of payments) {
    if (!p) continue;
    if (p.archived && p.archived.deletedAt) { deleted++; continue; }
    if (p.archived && p.file) copied++;
    if (!p.file) continue;
    const why = slipKeepReason(sid, p, now);
    if (why === 'not a payment slip' || why === 'a bank statement picture or receipt' || why === 'a proof added later') kept++;
    else if (!why || why === 'settled less than 4 months ago' || why === 'not copied to Google Drive yet') {
      // Due in the next 30 days: settled at least 90 days ago (DELETE_DAYS less 30).
      const at = ms(p.decidedAt);
      if (['confirmed', 'rejected'].includes(p.status) && at && at <= now - (DELETE_DAYS - 30) * DAY) dueSoon++;
    }
  }
  const used = files && Number(files.projectBytes ?? files.bytes);
  return {
    files: files ? Number(files.count) || 0 : null,
    mb: files ? Math.round((Number(files.bytes) || 0) / 1048576) : null,
    usedMb: files ? Math.round((used || 0) / 1048576) : null,
    freeMb: Math.round(FREE_BYTES / 1048576),
    pct: files ? Math.min(100, Math.round(((used || 0) / FREE_BYTES) * 100)) : null,
    waiting, copied, deleted, dueSoon, kept,
    backup: backupAge(s.backupAt, now),
    archiveAt: ms(s.archiveAt) || 0,
    deletedAt: ms(s.deletedAt) || 0,
    recent: ms(s.recentAt) ? { at: ms(s.recentAt), left: Number(s.recentLeft) || 0, failed: Number(s.recentFailed) || 0 } : null, // 2.105.0 (recentcopy.js)
    refused: s.refusedClient && ms(s.refusedAt) > (ms(s.backupAt) || 0) ? { client: String(s.refusedClient), at: ms(s.refusedAt) } : null,
    // The owner's script is older than the one that checks the Drive copy: nothing is deleted until the new one is pasted in.
    oldScript: !!ms(s.archiveAt) && !(Number(s.scriptV) >= SCRIPT_V),
  };
}

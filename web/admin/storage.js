// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.66.0, slip storage: More > Super admin > Storage and backups (super admins; next to Errors and slow calls), and the To do row when the owner's nightly
// backup is late. The app's copy of a payment slip is deleted 4 months after the payment was settled, once the owner's backup
// script copied it to Google Drive and checked the copy (supabase/functions/api/lib/slipstore.js). Admin-only English, counts only.
import { esc, fmtWhen } from './format.js';
import { $, S } from './state.js';
import { run, view, backMore, loading } from './shell.js';

/** "today", "1 day ago", "5 days ago" (pure). */
export const daysAgo = (d) => (d == null ? '' : d === 0 ? 'today' : d === 1 ? '1 day ago' : `${d} days ago`);
/** "Last backup: 5 days ago" (pure); no backup known: "No backup found". */
export const backupWords = (b) => (b && b.at ? `Last backup: ${daysAgo(b.days)}` : 'No backup found');

/** One line per number, the number on the right (a long label wraps, the number stays readable at 320 px); red: bad. */
const rows = (list) => `<div class="strows">${list.filter((r) => r[1] !== '').map(([l, v, bad]) => `<div class="urow"><span>${esc(l)}</span><b${bad ? ' class="stbad"' : ''}>${esc(v)}</b></div>`).join('')}</div>`;
/** The panel (pure, from adminStorage). */
export function storageHtml(s) {
  const b = s.backup || {};
  const used = s.usedMb == null ? 'Could not be read' : `${s.usedMb} MB of ${Math.round(s.freeMb / 1024)} GB (${s.pct}%)`;
  return `${b.late ? `<p class="msg err" role="alert"><b>${esc(backupWords(b))}.</b> The owner's nightly backup should run every night. Open the backup script in Google Apps Script and look at its last runs.</p>` : ''}
    ${s.refused ? `<p class="msg err" role="alert"><b>The app refused the backup script</b> (${esc(fmtWhen(new Date(s.refused.at)))}): it does not know this script's Google client yet. The developer sets the Supabase secret <b>BACKUP_CLIENT_IDS</b> to <b>${esc(s.refused.client)}</b> (not secret), then backups work again.</p>` : ''}
    ${s.oldScript ? '<p class="msg warn">The backup script is older than 2.66.0: it still backs up and copies slips, but no slip is deleted from the app until the new script is pasted in (see the steps in the CHANGELOG, 2.66.0).</p>' : ''}
    ${s.pct == null ? '' : `<span class="bar" role="img" aria-label="${esc(used)}"><i style="width:${Math.max(1, s.pct)}%${s.pct >= 80 ? ';background:var(--bad)' : ''}"></i></span>`}
    ${rows([['Storage used', used], ['Files of this society', s.files == null ? '' : `${s.files} · ${s.mb} MB`],
      ['Slips waiting to be copied', String(s.waiting)], ['Copied to Google Drive', String(s.copied)], ['Deleted from the app', String(s.deleted)],
      ['To be deleted in the next 30 days', s.dueSoon ? String(s.dueSoon) : ''], ['Kept for good', s.kept ? String(s.kept) : ''],
      ['Last backup', b.at ? `${fmtWhen(new Date(b.at))} · ${daysAgo(b.days)}` : 'none found', b.late],
      ['Last slip copy', s.archiveAt ? fmtWhen(new Date(s.archiveAt)) : 'not yet'], ['Last slips deleted', s.deletedAt ? fmtWhen(new Date(s.deletedAt)) : '']])}
    <details><summary>How this works</summary>
    <p>The free plan has 1 GB for files. Members' slips use about 150 MB a month, so it would be full around May 2027 and members could not send slips.</p>
    <p>Every night the owner's backup script copies the slips of payments settled (confirmed or rejected) more than ${esc(s.copyDays || 90)} days ago to the owner's Google Drive. 4 months after a payment was settled, the app deletes its own copy of the slip, but only when the script has just checked that the Drive copy is there and the same size, and nothing is open on the payment (a fix waiting, a possible double, not seen in the bank, a refund waiting). The payment keeps its record and a "View (Google Drive)" link.</p>
    <p>Never deleted here: death certificates (their own time is set in More > Admins), ID copies, family and claim documents, bank statement pictures, proofs added later, and anything that is not a payment slip.</p></details>`;
}

/** The page: the panel, loaded after the heading is drawn. A failed read says so. */
export async function storageView() {
  view(`<section>${backMore()}<h1>Storage and backups</h1><p class="muted">The app's file storage, payment slips kept in Google Drive, and the owner's nightly backup. Counts only.</p><div class="card" id="ss-store-box">${loading()}</div></section>`);
  S.cur = 'storage';
  const box = $('ss-store-box');
  let s = null;
  try { s = await run('adminStorage', {}, false); } catch (e) { if ($('ss-store-box')) box.innerHTML = `<p class="msg err">${esc(e.message || 'Could not load.')}</p>`; return; }
  if ($('ss-store-box')) box.innerHTML = storageHtml(s);
}

/** To do (super admins): a red row when the last nightly backup is more than 2 days old (adminAlerts' backup). '' otherwise (pure). */
export function backupLineHtml(a) {
  const b = a && a.backup;
  if (!b || !b.late) return '';
  return `<button type="button" data-go="storage" class="mcline"><span class="tic" aria-hidden="true"><svg class="i"><use href="#i-check"/></svg></span><span class="tl">Backup<small>${esc(backupWords(b))}. Check the backup script in Google.</small></span><span class="badge red" aria-label="${esc(b.at ? daysAgo(b.days) : 'no backup found')}">!</span></button>`;
}

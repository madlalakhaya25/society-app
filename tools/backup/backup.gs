/* Copyright (c) 2026 Khaya Madlala. All rights reserved.
 *
 * Nightly backup of the society's data from the new app into the owner's Google Drive. Free, and keyless:
 * the request is signed with the Google identity of the person who set it up (a society owner).
 *
 * Set up once (as the society owner):
 *   1. script.google.com -> New project, name it "Society app backup".
 *   2. Paste this file as Code.gs, and appsscript.json from the same folder (Project settings ->
 *      Show "appsscript.json" manifest file in editor).
 *   3. Run showClientId() and send the id it logs to the developer (2.29.0: the app accepts backups only from this script's Google
 *      client; the id is set as the Supabase secret BACKUP_CLIENT_IDS. It is not secret). Until it is set, the backup is refused and
 *      the error names the same id.
 *   4. Run setupNightly() and allow the permissions. It makes the first backup straight away.
 * Every night at about 02:00 a file "<society>-<date>.json" is added to the Drive folder below; the
 * newest 30 are kept. If a night fails, Google emails the owner the error.
 * To restore, give the file to the developer: every record is in it, in the app's own format.
 *
 * Payment slips: after each backup, slips of payments settled more than 90 days ago are copied from the app into
 * "Society app backups/Payment slips/<year-month>" in this Drive (up to 200 a night). Admins then see a "View (Google Drive)"
 * link on the payment; only people this folder is shared with can open it. 2.29.0: the app deletes its own copy only when a
 * second owner agrees: this script also asks the app to delete the copies that ANOTHER owner's script saved to their Drive.
 * With one owner, the app keeps its copies (and the Drive copy is there too).
 */
var BACKUP_URL = 'https://aobqjeejzbsyxapeykwn.supabase.co/functions/v1/api/backup';
var BACKUP_SID = 'busizwe-phuthuma';
var BACKUP_FOLDER = 'Society app backups';
var BACKUP_KEEP = 30;
var ARCHIVE_URL = BACKUP_URL.replace(/\/backup$/, '/archive');
var ARCHIVE_ROUNDS = 5;

function backupNow() {
  var res = UrlFetchApp.fetch(BACKUP_URL, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getIdentityToken() },
    payload: JSON.stringify({ sid: BACKUP_SID })
  });
  var text = res.getContentText();
  if (res.getResponseCode() !== 200) throw new Error('Backup failed (HTTP ' + res.getResponseCode() + '): ' + text.slice(0, 300));
  var out = JSON.parse(text);
  if (!out.docs || !out.docs.length) throw new Error('Backup came back empty.');
  var folder = backupFolder_();
  var name = BACKUP_SID + '-' + Utilities.formatDate(new Date(), 'Africa/Johannesburg', 'yyyy-MM-dd') + '.json';
  folder.getFilesByName(name).hasNext() && folder.getFilesByName(name).next().setTrashed(true);
  folder.createFile(name, text, 'application/json');
  // Keep the newest BACKUP_KEEP files.
  var files = [], it = folder.getFiles();
  while (it.hasNext()) { var f = it.next(); if (f.getName().indexOf(BACKUP_SID + '-') === 0) files.push(f); }
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  files.slice(BACKUP_KEEP).forEach(function (f) { f.setTrashed(true); });
  Logger.log('Saved ' + name + ': ' + out.count + ' records.');
  try { archiveSlips(); } catch (e) { Logger.log('Slip archive: ' + e.message); }
  return out.count;
}

/** Copy old payment slips from the app into Drive (see the note at the top). Safe to run at any time. */
function archiveSlips() {
  var total = 0;
  for (var round = 0; round < ARCHIVE_ROUNDS; round++) {
    var list = archiveCall_({ sid: BACKUP_SID, op: 'list' });
    if (!list.items || !list.items.length) break;
    var done = [];
    list.items.forEach(function (it) {
      var r = UrlFetchApp.fetch(it.url, { muteHttpExceptions: true });
      if (r.getResponseCode() !== 200) return;
      var f = slipFolder_(it.month).createFile(r.getBlob().setName(it.name));
      if (f && f.getId()) done.push({ no: it.no, driveId: f.getId() });
    });
    if (!done.length) break;
    total += archiveCall_({ sid: BACKUP_SID, op: 'done', items: done }).archived || 0;
    if (list.items.length < 40) break;
  }
  Logger.log('Copied ' + total + ' slips to Drive.');
  // 2.29.0: the second owner's agreement: delete the app's copies of slips another owner's script already saved to Drive.
  var deleted = 0;
  for (var d = 0; d < ARCHIVE_ROUNDS; d++) {
    var n = archiveCall_({ sid: BACKUP_SID, op: 'delete' }).deleted || 0;
    deleted += n;
    if (n < 40) break;
  }
  if (deleted) Logger.log('Deleted ' + deleted + ' slips from the app (saved to Drive by another owner).');
  return total;
}

/** 2.29.0: the Google client id of this script, for the Supabase secret BACKUP_CLIENT_IDS (see the set-up steps at the top). */
function showClientId() {
  var p = ScriptApp.getIdentityToken().split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  var claims = JSON.parse(Utilities.newBlob(Utilities.base64Decode(p + '==='.slice((p.length + 3) % 4))).getDataAsString());
  Logger.log('This script\'s Google client id: ' + (claims.azp || claims.aud));
  return claims.azp || claims.aud;
}

function archiveCall_(payload) {
  var res = UrlFetchApp.fetch(ARCHIVE_URL, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getIdentityToken() }, payload: JSON.stringify(payload)
  });
  if (res.getResponseCode() !== 200) throw new Error('Archive failed (HTTP ' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 300));
  return JSON.parse(res.getContentText());
}

function slipFolder_(month) {
  var parent = backupFolder_(), slips = parent.getFoldersByName('Payment slips');
  var root = slips.hasNext() ? slips.next() : parent.createFolder('Payment slips');
  var it = root.getFoldersByName(month);
  return it.hasNext() ? it.next() : root.createFolder(month);
}

function setupNightly() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'backupNow') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('backupNow').timeBased().everyDays(1).atHour(2).inTimezone('Africa/Johannesburg').create();
  return backupNow();
}

function backupFolder_() {
  var it = DriveApp.getFoldersByName(BACKUP_FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(BACKUP_FOLDER);
}

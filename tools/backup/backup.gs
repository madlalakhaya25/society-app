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
 * link on the payment; only people this folder is shared with can open it.
 * 2.66.0 (the owner's decision of 24 Dec 2026): 4 months after a payment was settled, the app deletes its own copy of the slip, so
 * the app's free storage does not fill up. Before each delete this script opens the Drive copy and checks that it is still there,
 * not in the bin, and the same size as the app's file; the app deletes only the slips this check passed. Never a death
 * certificate or any other file: only payment slips. Do not delete or move the "Payment slips" folder: it is the only copy then.
 * Updating from an older copy of this script: paste this whole file over Code.gs and save. Nothing else changes (the same
 * Google client, the same nightly trigger). An older script still backs up and copies slips, but the app never deletes a slip
 * for it.
 */
var BACKUP_URL = 'https://aobqjeejzbsyxapeykwn.supabase.co/functions/v1/api/backup';
var BACKUP_SID = 'busizwe-phuthuma';
var BACKUP_FOLDER = 'Society app backups';
var BACKUP_KEEP = 30;
var ARCHIVE_URL = BACKUP_URL.replace(/\/backup$/, '/archive');
var ARCHIVE_ROUNDS = 5;
var ARCHIVE_V = 2; // 2.66.0: this script checks the Drive copy before the app deletes its own (the app needs 2 for a delete)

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

/** Copy old payment slips from the app into Drive, then let the app delete its copies of old ones (see the note at the top). Safe to run at any time. */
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
      // 2.66.0: the Drive copy's size goes back too; the app keeps it only when it is the same as its own file.
      if (f && f.getId()) done.push({ no: it.no, driveId: f.getId(), size: f.getSize() });
    });
    if (!done.length) break;
    total += archiveCall_({ sid: BACKUP_SID, op: 'done', items: done }).archived || 0;
    if (list.items.length < 40) break;
  }
  Logger.log('Copied ' + total + ' slips to Drive.');
  var deleted = deleteOldSlips_();
  if (deleted) Logger.log('The app deleted its copy of ' + deleted + ' old slips (they are in Drive).');
  return total;
}

/**
 * 2.66.0: the app lists the slips whose own copy may go (payment slips, settled more than 4 months ago, copied here). For each
 * one this script checks the Drive copy: still there, not in the bin, the same size as the app's file. Only those are sent back
 * to be deleted. A slip whose Drive copy is missing or different stays in the app (and is listed again tomorrow).
 */
function deleteOldSlips_() {
  var deleted = 0;
  for (var round = 0; round < ARCHIVE_ROUNDS; round++) {
    var list = archiveCall_({ sid: BACKUP_SID, op: 'deleteList' });
    if (!list.items || !list.items.length) break;
    var checked = [];
    list.items.forEach(function (it) {
      try {
        var f = DriveApp.getFileById(it.driveId);
        if (!f.isTrashed() && f.getSize() === it.size) checked.push({ no: it.no, driveId: it.driveId, size: f.getSize(), checked: true });
        else Logger.log(it.no + ': the Drive copy is in the bin or not the same size; the app keeps its copy.');
      } catch (e) { Logger.log(it.no + ': the Drive copy was not found; the app keeps its copy.'); }
    });
    if (!checked.length) break;
    var n = archiveCall_({ sid: BACKUP_SID, op: 'delete', items: checked }).deleted || 0;
    deleted += n;
    if (!n || list.items.length < 40) break;
  }
  return deleted;
}

/** 2.29.0: the Google client id of this script, for the Supabase secret BACKUP_CLIENT_IDS (see the set-up steps at the top). */
function showClientId() {
  var p = ScriptApp.getIdentityToken().split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  var claims = JSON.parse(Utilities.newBlob(Utilities.base64Decode(p + '==='.slice((p.length + 3) % 4))).getDataAsString());
  Logger.log('This script\'s Google client id: ' + (claims.azp || claims.aud));
  return claims.azp || claims.aud;
}

function archiveCall_(payload) {
  payload.v = ARCHIVE_V;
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

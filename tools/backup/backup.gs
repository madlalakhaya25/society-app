/* Copyright (c) 2026 Khaya Madlala. All rights reserved.
 *
 * Nightly backup of the society's data from the new app into the owner's Google Drive. Free, and keyless:
 * the request is signed with the Google identity of the person who set it up (a society owner).
 *
 * Set up once (as the society owner):
 *   1. script.google.com -> New project, name it "Society app backup".
 *   2. Paste this file as Code.gs, and appsscript.json from the same folder (Project settings ->
 *      Show "appsscript.json" manifest file in editor).
 *   3. Run setupNightly() and allow the permissions. It makes the first backup straight away.
 * Every night at about 02:00 a file "<society>-<date>.json" is added to the Drive folder below; the
 * newest 30 are kept. If a night fails, Google emails the owner the error.
 * To restore, give the file to the developer: every record is in it, in the app's own format.
 */
var BACKUP_URL = 'https://aobqjeejzbsyxapeykwn.supabase.co/functions/v1/api/backup';
var BACKUP_SID = 'busizwe-phuthuma';
var BACKUP_FOLDER = 'Society app backups';
var BACKUP_KEEP = 30;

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
  return out.count;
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

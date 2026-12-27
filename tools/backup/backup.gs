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
 * newest 30 are kept. If a night fails, Google emails the owner the error. The message says which part failed: "BACKUP FAILED" means no
 * records were saved that night; "The records were backed up (…), but …" means only the copy of slips or certificates did not finish.
 * To restore: docs/restore.md. Every record is in the file, in the app's own format.
 *
 * 2.105.0: new slips and death certificates. After each backup the files that came in during the last 90 days are copied too: slips to
 * "Payment slips/<year-month>", certificates to "Death certificates/<year-month>". What is in Drive already is not copied again. Google
 * stops a script after 6 minutes, so this one stops by itself after 4 and a half and goes on the next night. It never deletes one of
 * them, in Drive or in the app. The app deletes a certificate after the time the owner chose; the copy in Drive stays until the owner
 * deletes that month's folder by hand (docs/restore.md, "Once a month").
 *
 * Payment slips: after each backup, slips of payments settled more than 90 days ago are copied from the app into
 * "Society app backups/Payment slips/<year-month>" in this Drive (up to 200 a night). Admins then see a "View (Google Drive)"
 * link on the payment; only people this folder is shared with can open it.
 * 2.66.0 (the owner's decision of 24 Dec 2026): 4 months after a payment was settled, the app deletes its own copy of the slip, so
 * the app's free storage does not fill up. Before each delete this script opens the Drive copy and checks that it is still there,
 * not in the bin, and the same size as the app's file; the app deletes only the slips this check passed. Never a death
 * certificate or any other file: only payment slips. Do not delete or move the "Payment slips" folder: it is the only copy then.
 * Updating from an older copy of this script: paste this whole file over Code.gs and save. Nothing else changes (the same
 * Google client, the same nightly trigger, the same permissions). An older script still backs up and copies slips, but the app never deletes a slip
 * for it.
 */
var BACKUP_URL = 'https://aobqjeejzbsyxapeykwn.supabase.co/functions/v1/api/backup';
var BACKUP_SID = 'busizwe-phuthuma';
var BACKUP_FOLDER = 'Society app backups';
var BACKUP_KEEP = 30;
var ARCHIVE_URL = BACKUP_URL.replace(/\/backup$/, '/archive');
var ARCHIVE_ROUNDS = 5;
var ARCHIVE_V = 2; // 2.66.0: this script checks the Drive copy before the app deletes its own (the app needs 2 for a delete)

var NIGHT_MS = 4.5 * 60 * 1000; // Google stops a script after 6 minutes: stop copying files well before that
var startedAt_ = 0;
/** No time left tonight for another file. For a step run by hand, the clock starts here. */
function timeUp_() {
  if (!startedAt_) startedAt_ = Date.now();
  return Date.now() - startedAt_ > NIGHT_MS;
}

/** The nightly job: the records first. The files come after, and nothing that goes wrong with them touches the saved backup. */
function backupNow() {
  startedAt_ = Date.now();
  var count;
  try { count = saveRecords_(); } catch (e) {
    Logger.log('BACKUP FAILED: ' + e.message);
    throw new Error('BACKUP FAILED. No records were saved tonight. ' + e.message);
  }
  var wrong = [];
  try {
    var r = copyNewFiles();
    if (r.failed) wrong.push(r.failed + ' new slips or certificates could not be copied.');
  } catch (e) { wrong.push('New slips and certificates: ' + e.message); }
  try { archiveSlips(); } catch (e) { wrong.push('Old slips: ' + e.message); }
  if (!wrong.length) return count;
  // An error here is what makes Google email the owner. The backup itself is already saved.
  var text = 'The records were backed up (' + count + '), but the files were not all copied. It is tried again tomorrow night. ' + wrong.join(' ');
  Logger.log(text);
  throw new Error(text);
}

function saveRecords_() {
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

/**
 * 2.105.0: copy the slips and death certificates of the last 90 days that are not in Drive yet, certificates first. Safe to run at any
 * time: it looks at what is there. Never deletes. Returns { copied, left, failed }.
 */
function copyNewFiles() {
  var list = archiveCall_({ sid: BACKUP_SID, op: 'recent' }).items || [];
  var folders = {}, there = {}; // each month folder, and what it holds: read once each
  var todo = list.filter(function (it) {
    var key = it.kind + '/' + it.month;
    if (!there[key]) there[key] = inFolder_(folders[key] = fileFolder_(it.kind, it.month));
    return !(there[key][it.name] && there[key][it.name][it.size]);
  });
  var n = { slip: 0, certificate: 0 }, failed = 0, seen = 0;
  for (var i = 0; i < todo.length && !timeUp_(); i += 20) {
    var part = todo.slice(i, i + 20), urls = {};
    archiveCall_({ sid: BACKUP_SID, op: 'recentLinks', nos: part.map(function (it) { return it.no; }) }).items.forEach(function (x) { urls[x.no] = x; });
    part.forEach(function (it) {
      if (timeUp_()) return; // the rest stays on the list for tomorrow
      seen++;
      var link = urls[it.no];
      if (!link || link.name !== it.name) return; // changed or gone since the list was made: tomorrow's list is right again
      try {
        var res = UrlFetchApp.fetch(link.url, { muteHttpExceptions: true });
        if (res.getResponseCode() !== 200) throw new Error('HTTP ' + res.getResponseCode());
        var f = folders[it.kind + '/' + it.month].createFile(res.getBlob().setName(it.name));
        if (f.getSize() !== it.size) throw new Error('the copy is not the same size');
        n[it.kind]++;
      } catch (e) { failed++; Logger.log(it.no + ' was not copied: ' + e.message); }
    });
  }
  var left = todo.length - seen;
  Logger.log('New files copied to Drive: ' + n.certificate + ' certificates and ' + n.slip + ' slips. ' + failed + ' failed.' + (left ? ' ' + left + ' left for tomorrow night.' : ''));
  archiveCall_({ sid: BACKUP_SID, op: 'recentDone', slips: n.slip, certificates: n.certificate, left: left, failed: failed });
  return { copied: n.slip + n.certificate, left: left, failed: failed };
}

/** What a folder holds: name -> { size: the file }. A file in the bin does not count. */
function inFolder_(folder) {
  var out = {}, it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed()) continue;
    (out[f.getName()] = out[f.getName()] || {})[f.getSize()] = f;
  }
  return out;
}

/** Copy old payment slips from the app into Drive, then let the app delete its copies of old ones (see the note at the top). Safe to run at any time. */
function archiveSlips() {
  var total = 0;
  for (var round = 0; round < ARCHIVE_ROUNDS && !timeUp_(); round++) {
    var list = archiveCall_({ sid: BACKUP_SID, op: 'list' });
    if (!list.items || !list.items.length) break;
    var done = [], there = {};
    list.items.forEach(function (it) {
      if (timeUp_()) return;
      // 2.105.0: copied when it was new (copyNewFiles): that copy is the one. The app still checks its size, now and before a delete.
      if (!there[it.month]) there[it.month] = inFolder_(slipFolder_(it.month));
      var f = it.size && there[it.month][it.name] && there[it.month][it.name][it.size];
      if (!f) {
        var r = UrlFetchApp.fetch(it.url, { muteHttpExceptions: true });
        if (r.getResponseCode() !== 200) return;
        f = slipFolder_(it.month).createFile(r.getBlob().setName(it.name));
      }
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
  for (var round = 0; round < ARCHIVE_ROUNDS && !timeUp_(); round++) {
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

function slipFolder_(month) { return monthFolder_('Payment slips', month); }
function fileFolder_(kind, month) { return kind === 'certificate' ? monthFolder_('Death certificates', month) : slipFolder_(month); }
function monthFolder_(name, month) {
  var parent = backupFolder_(), found = parent.getFoldersByName(name);
  var root = found.hasNext() ? found.next() : parent.createFolder(name);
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

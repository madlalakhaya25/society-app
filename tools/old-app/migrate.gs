/* Copyright (c) 2026 Khaya Madlala. All rights reserved.
 *
 * 2.91.4: the new app's /migrate route was removed (the import was off since 2.29.0). This script no longer works; it is kept
 * for the record only.
 *
 * Copy Busizwe Phuthuma from the old Google Sheets app into the new app.
 * Paste into the old app's Apps Script project (as a new file), then run:
 *   migrateDryRun()   - sends everything, the new app checks it and reports what it WOULD store. Nothing is saved.
 *   migrateWrite()    - saves it, then reads it back and compares every count with this Sheet.
 * Safe to run again: it overwrites the same records (use it for the final copy on switch-over evening).
 *
 * Signed with the Google identity of whoever runs it; the new app only accepts accounts listed as
 * "migrators" on the society. No passwords or keys are involved. Secret codes are hashed on arrival.
 */
var MIGRATE_URL = 'https://aobqjeejzbsyxapeykwn.supabase.co/functions/v1/api/migrate';
var MIGRATE_SID = 'busizwe-phuthuma';
// Used only on the very first import, to create the society in the new app.
var MIGRATE_SOCIETY = {
  name: 'Busizwe Phuthuma', regFee: 65, levy: 65, payout: 15000, maxMembers: 400, popiaVersion: '2026-11-20', supportOpen: true,
  bank: { bank: 'Capitec', accountName: 'Busizwe PHUTHUMA', accountNumber: '2613994165', branchCode: '470010' },
  owners: ['madlalakhaya@yahoo.com'], memberUrl: 'https://society-app-a8c32.web.app'
};
var MIGRATE_ADMINS = [
  { name: 'Khaya', email: 'madlalakhaya@yahoo.com', role: 'full' },
  { name: 'Ntombi', email: 'madlalantosh@gmail.com', role: 'full' },
  { name: 'Zoliswa', email: 'audreyjoni@gmail.com', role: 'full' }
];

function migrateDryRun() { return migrateSend_('dry'); }
function migrateWrite() { return migrateSend_('write'); }

function migrateSend_(mode) {
  var data = migrateExport_();
  var res = UrlFetchApp.fetch(MIGRATE_URL, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getIdentityToken() },
    payload: JSON.stringify({ sid: MIGRATE_SID, mode: mode, data: data })
  });
  var out = JSON.parse(res.getContentText() || '{}');
  var sheet = migrateSheetCounts_(data);
  var report = ['Mode: ' + mode + ' (HTTP ' + res.getResponseCode() + ')'];
  if (out.error) report.push('ERROR: ' + out.error);
  var got = out.stored || out.planned || {};
  ['members', 'codes', 'payments', 'requests', 'familyPeople', 'active', 'left', 'feePaid', 'fullyActive'].forEach(function (k) {
    if (sheet[k] == null || got[k] == null) return;
    report.push((sheet[k] === got[k] ? 'OK      ' : 'DIFFERS ') + k + ': Sheet ' + sheet[k] + ' / new app ' + got[k]);
  });
  (out.problems || []).forEach(function (p) { report.push('Note: ' + p); });
  Logger.log(report.join('\n'));
  return report.join('\n');
}

/** Everything the new app needs, read with the old app's own helpers so the rules match exactly. */
function migrateExport_() {
  memoOn_();
  try {
    var tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
    var iso = function (d) { return d instanceof Date ? Utilities.formatDate(d, tz, "yyyy-MM-dd'T'HH:mm:ssXXX") : String(d || ''); };
    var states = memberStatesRaw_(), gone = leftMembers_(), fees = regFeeStatus_(), popia = popiaMap_(), feeDue = regDueMap_();
    var props = PropertiesService.getDocumentProperties().getProperties();
    var feePay = {};
    admRows_('Payments', 12).forEach(function (p) {
      if (/^Confirmed$/i.test(String(p[11])) && String(p[4]).split(/[,\s]+/).indexOf('REG') >= 0 && !feePay[p[2]]) feePay[p[2]] = String(p[0]);
    });
    var fam = {};
    admRows_('Dependents', 10).forEach(function (r) {
      if (!/^BP-\d{4}$/.test(String(r[0])) || String(r[2]) === 'Main member') return;
      (fam[r[0]] = fam[r[0]] || []).push({ role: String(r[2]), name: String(r[3]), surname: String(r[4]), relationship: String(r[5]), cell: String(r[6]), since: iso(r[7]), keyedBy: String(r[8]) });
    });
    var send = {};   // the old Send list: group, invite sent, family reminder sent
    admRows_('Send list', 9).forEach(function (r) { if (/^BP-\d{4}$/.test(String(r[0]))) send[r[0]] = { group: String(r[2] || ''), sent: r[4] === true, at: iso(r[5]), by: String(r[8] || ''), reminded: r[7] === true }; });
    var allow = {};  // family list open for additions until (the old "allow changes")
    try { allow = JSON.parse(PropertiesService.getDocumentProperties().getProperty('DEP_ALLOW') || '{}'); } catch (e) {}
    var members = [], codes = {}, seen = {};
    admRows_('Ref List', 5).forEach(function (r) {
      var bp = String(r[0]);
      if (!/^BP-\d{4}$/.test(bp) || seen[bp]) return;
      seen[bp] = 1;
      var st = (states[bp] || {}).state, g = gone[bp];
      members.push({ bp: bp, name: String(r[1]), surname: String(r[2]), cell: String(r[3]), joined: iso(r[4]),
        status: st === 'Left' ? 'left' : st === 'Waiting' ? 'waiting' : 'active', leftOn: g ? g.date : '', leftReason: g ? g.reason : '',
        feePaid: fees[bp] === 'Paid', feePayment: feePay[bp] || '', feeDue: feeDue[bp] ? iso(feeDue[bp]) : '',
        invite: send[bp] || null, familyOpenUntil: allow[bp] && allow[bp].until ? new Date(allow[bp].until).toISOString() : '', popia: popia[bp] || '', family: fam[bp] || [] });
      if (props['CODE_' + bp]) codes[bp] = props['CODE_' + bp];
    });
    var payments = admRows_('Payments', 14).filter(function (p) { return /^P-\d+$/.test(String(p[0])); }).map(function (p) {
      return { no: String(p[0]), received: iso(p[1]), bp: String(p[2]), member: String(p[3]), items: String(p[4]), amount: Number(p[5]) || 0,
        paidOn: p[6] instanceof Date ? Utilities.formatDate(p[6], tz, 'yyyy-MM-dd') : String(p[6]), method: String(p[7]), from: String(p[8]),
        file: String(p[9]), checks: String(p[10]), status: String(p[11]), confirmedBy: String(p[12]), confirmedOn: iso(p[13]) };
    });
    var requests = admRows_('Claims', 24).filter(function (c) { return /^C-\d+$/.test(String(c[0])); }).map(function (c) {
      return { no: String(c[0]), received: iso(c[1]), bp: String(c[2]), member: String(c[3]), person: String(c[4]), role: String(c[5]), relationship: String(c[6]),
        dateOfDeath: c[7] instanceof Date ? Utilities.formatDate(c[7], tz, 'yyyy-MM-dd') : String(c[7]), claimant: String(c[8]), claimantCell: String(c[9]),
        loginCell: String(c[10]), file: String(c[11]), checks: String(c[12]), status: String(c[13] || 'Pending approval'), decidedBy: String(c[14]),
        paymentRef: String(c[16]), phoned: String(c[17]), idLast: String(c[19]), paidTo: String(c[21]) };
    });
    var calls = admRows_('Contribution calls', 1).filter(function (c) { return c[0]; }).length;
    var society = JSON.parse(JSON.stringify(MIGRATE_SOCIETY));
    society.regFeeLive = regLive_(); // the fee blocks support only once an admin has started it
    society.regDays = regDays_();    // days to pay for members who become active later
    // Admin PIN hashes (never the PINs), so admins keep their PIN in the new app.
    var admins = MIGRATE_ADMINS.map(function (a) { return { name: a.name, email: a.email, role: a.role, legacyPinHash: admPinHash_(a.name) || '' }; });
    return { society: society, admins: admins, members: members, codes: codes, payments: payments, requests: requests, lastCall: calls };
  } finally { memoOff_(); }
}

/** The same counts, worked out from this Sheet, to compare with what the new app stored. */
function migrateSheetCounts_(d) {
  var act = d.members.filter(function (m) { return m.status === 'active'; });
  return {
    members: d.members.length, codes: Object.keys(d.codes).length, payments: d.payments.length, requests: d.requests.length,
    active: act.length, left: d.members.filter(function (m) { return m.status === 'left'; }).length,
    feePaid: act.filter(function (m) { return m.feePaid; }).length,
    fullyActive: act.filter(function (m) { return m.feePaid && m.family.length > 0; }).length,
    familyPeople: d.members.reduce(function (t, m) { return t + Math.min(14, m.family.length); }, 0)
  };
}

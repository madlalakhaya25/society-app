/* Copyright (c) 2026 Khaya Madlala. All rights reserved.
 *
 * Switch-over from the old Google Sheets app to the new app. Paste into the old app's Apps Script project as a
 * new file, next to Code.gs and migrate.gs. Then make these one-line additions in Code.gs and save:
 *
 *   doGet(e)          first line inside:  var mv = movedPage_(e); if (mv) return mv;
 *   submitPayment(req) first line inside: if (isMoved_()) return { error: MOVED_MSG };
 *   submitClaim(req)   first line inside: if (isMoved_()) return { error: MOVED_MSG };
 *   acceptPopia(...)   first line inside: if (isMoved_()) return { error: MOVED_MSG };
 *
 * Until switchOver() runs, nothing changes for anyone. Deploy > Manage deployments > edit > New version after
 * the paste, so the live old app has the switch ready.
 *
 * On switch-over:
 *   switchOver()      - closes the old app (member and admin pages show "We've moved" with the new links, and
 *                       nothing more can be sent), then copies everything into the new app and checks the counts.
 *                       Read the log: every line should start with OK.
 *   undoSwitchOver()  - opens the old app again (only if something went wrong).
 * Also turn off "Accepting responses" on the family-list Google Form.
 */
var NEW_MEMBER_URL = 'https://society-app-a8c32.web.app';
var NEW_ADMIN_URL = 'https://society-app-a8c32-admin.web.app';
var MOVED_MSG = 'We have moved to a new member page: ' + NEW_MEMBER_URL + ' . Please send it there. Sign in with the same BP number, cellphone and secret code.';

function isMoved_() { return PropertiesService.getScriptProperties().getProperty('MOVED') === '1'; }

function switchOver() {
  PropertiesService.getScriptProperties().setProperty('MOVED', '1');
  Utilities.sleep(20000); // let anything already being sent finish before the copy
  var report = migrateWrite();
  Logger.log('Old app is closed. New member page: ' + NEW_MEMBER_URL + ' · New admin page: ' + NEW_ADMIN_URL);
  return report;
}

function undoSwitchOver() {
  PropertiesService.getScriptProperties().deleteProperty('MOVED');
  Logger.log('Old app is open again.');
}

function movedPage_(e) {
  if (!isMoved_()) return null;
  var admin = e && e.parameter && e.parameter.page === 'admin', url = admin ? NEW_ADMIN_URL : NEW_MEMBER_URL;
  var html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><base target="_top">' +
    '<style>body{margin:0;font:18px/1.5 system-ui,Roboto,Arial,sans-serif;background:#F4F6FA;color:#1A2233}' +
    'main{max-width:520px;margin:0 auto;padding:40px 20px}h1{color:#14336B;font-size:26px}' +
    '.card{background:#fff;border:1px solid #E2E6EE;border-top:5px solid #E39B2D;border-radius:14px;padding:22px}' +
    'a.btn{display:block;margin-top:18px;padding:16px;border-radius:12px;background:#14336B;color:#fff;text-align:center;font-weight:800;text-decoration:none}' +
    '.muted{color:#4A5468;font-size:16px}</style></head><body><main><div class="card">' +
    '<h1>We have moved</h1>' +
    (admin
      ? '<p>The admin page is now on the new app. Sign in with your name and PIN, or with Google, as before.</p>'
      : '<p>Busizwe Phuthuma has a new member page. It is faster and works on any phone.</p><p>Sign in with the <b>same BP number, cellphone and secret code</b> as before. Everything you sent here has been moved across.</p>') +
    '<a class="btn" href="' + url + '" target="_blank" rel="noopener">Open the new ' + (admin ? 'admin' : 'member') + ' page</a>' +
    '<p class="muted">' + url + '</p></div></main></body></html>';
  return HtmlService.createHtmlOutput(html).setTitle('Busizwe Phuthuma - We have moved')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.64.0: small rules for the page's problem reports (backend.js sends them; the admins read them in Errors and slow calls). Same
// file in web/member and web/admin (a unit test checks). Nothing here touches the page or the server, and nothing a person typed is
// ever part of a report: only what kind of problem, where in our code, the screen, the version and the kind of phone.

/** A short id for this page load, so the reports and server records of one screen load group together. */
export function newPid() {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789';
  try { return Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => a[x % a.length]).join(''); } catch { return Math.random().toString(36).slice(2, 10).padEnd(8, '0'); }
}

/** The kind of phone in a few words ("Android 13 Chrome 120", "iPhone iOS 17 Safari"): never the model number or anything else. */
export function phoneKind(ua) {
  const u = String(ua || '');
  const v = (re) => ((u.match(re) || [])[1] || '').split(/[._]/)[0];
  const os = /iPhone|iPad|iPod/.test(u) ? `${/iPad/.test(u) ? 'iPad' : 'iPhone'} iOS ${v(/OS (\d+[._]\d+)/)}`.trim()
    : /Android/.test(u) ? `Android ${v(/Android (\d+(?:\.\d+)?)/)}`.trim()
      : /Windows/.test(u) ? 'Windows' : /Mac OS X/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : 'Other';
  const br = /SamsungBrowser\/(\d+)/.test(u) ? `Samsung Internet ${v(/SamsungBrowser\/(\d+)/)}`
    : /HuaweiBrowser\/(\d+)/.test(u) ? `Huawei Browser ${v(/HuaweiBrowser\/(\d+)/)}`
      : /OPR\/|Opera/.test(u) ? 'Opera' : /Edg\//.test(u) ? 'Edge'
        : /FxiOS|Firefox\//.test(u) ? `Firefox ${v(/(?:Firefox|FxiOS)\/(\d+)/)}`.trim()
          : /CriOS|Chrome\//.test(u) ? `Chrome ${v(/(?:Chrome|CriOS)\/(\d+)/)}`.trim()
            : /Safari\//.test(u) ? 'Safari' : '';
  return `${os}${br ? ' ' + br : ''}`.slice(0, 40);
}

/** A page file that did not load (a new version half-arrived, or the network dropped it), told apart from an error in our code. */
const CHUNK = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk|Unable to preload|MIME type/i;
export const isChunkError = (e) => CHUNK.test(String((e && e.message) || e || ''));

/**
 * Not the same report twice in a minute, at most perMinute reports a minute and at most perLoad for one page load, so a page that
 * keeps failing cannot flood the server (it keeps its own limits too). ok(key, now) says whether this one may be sent.
 */
export function limiter({ perMinute = 5, perLoad = 15, sameMs = 60e3 } = {}) {
  const seen = new Map(), sent = [];
  let total = 0;
  return {
    ok(key, now = Date.now()) {
      if (seen.has(key) && now - seen.get(key) < sameMs) return false;
      while (sent.length && now - sent[0] >= 60e3) sent.shift();
      if (sent.length >= perMinute || total >= perLoad) return false;
      seen.set(key, now); sent.push(now); total += 1;
      return true;
    },
  };
}

/**
 * What a network failure was: offline (the phone said so), timeout (it took 15 seconds or more before giving up) or network (it
 * failed quickly while online: a dropped connection or a blocked request).
 */
export const netKind = (online, ms) => (online === false ? 'offline' : ms >= 15e3 ? 'timeout' : 'network');

/* ---------- 2.127.0: how long a call may take (backend.js) ---------- */
// A phone with a weak signal can hold a call open for ever. Each call now ends after: 30 seconds for one that saves nothing; 90 for one that may save, or sends a
// file (more for a big file: at 20 KB a second); 160 for the ones that save many records. The server itself is stopped after 150, so for those its own answer comes first.
const KB = 1024, READ_MS = 30e3, SAVE_MS = 90e3, MANY_MS = 160e3;
const SAVES_MANY = new Set(['adminUpdateRequest', 'adminDecideApproval', 'adminFixDecide', 'adminProposalDecide', 'adminApprovalsDecide', 'adminRejectPayments', 'adminCloseCall', 'adminStopCall',
  'adminBoost', 'adminEarly', 'adminEarlyMore', 'adminMoveHelp', 'adminFinalEarly', 'adminPayoutPaid', 'adminPayoutFinish', 'adminSaveStatement', 'adminSaveBankLines', 'adminSaveOutLines', 'adminSettleLines',
  'adminBookOutSuggest', 'adminBankKeys', 'adminAutoTie', 'adminCashBatch', 'adminLedgerBackfill', 'adminRecountParts', 'adminRebuildRoster', 'adminRunHoldCheck', 'adminPayerTidy', 'adminSwapPictures', 'adminUndoRobotCopies']);
/** saves: may it save anything; size: how long its text is (a file is most of it). In milliseconds. */
export function callLimit(fn, data, { saves = true, size = 0 } = {}) {
  if (SAVES_MANY.has(fn) || (fn === 'adminMoneyCheck' && data && data.run)) return MANY_MS;
  return Math.max(saves || size > 50 * KB ? SAVE_MS : READ_MS, Math.round(size / (20 * KB)) * 1000);
}
/** Calls besides a page's own reads that are safe to ask again: signing in, and looking something up without a sign-in. */
const LOOKS = new Set(['memberSignIn', 'adminPinSignIn', 'adminNames', 'requestStatus', 'findMyNumber', 'buddyInfo', 'payLinkInfo', 'memberRefTip']);
export const asksOnly = (fn) => LOOKS.has(fn);

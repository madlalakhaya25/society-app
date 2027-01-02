// Opens the app from the copy saved on the phone (2.53.0), so it shows at once and works offline. A new version is fetched quietly
// and waits: the page says "New version ready" (ui.js watchUpdate) and it takes over when that is tapped, or the next time the
// app is opened. All files of a version are saved together and never mixed with another version's.
// V is a fingerprint of the site's files, written when the site is published (tools/stamp.mjs). 'dev' (not published): always ask the
// network first, the saved copy only when it fails.
const V = 'dev';
// Each kept file's own fingerprint (2.67.0), written with V when the site is published (tools/stamp.mjs). Empty when not published.
const H = {};
const SHELL = ['./', 'app.js', 'state.js', 'shell.js', 'callgate.js', 'wide.js', 'sidemenu.js', 'beside.js', 'todowide.js', 'popup.js', 'todo.js', 'todowaves.js', 'waitfor.js', 'alone.js', 'confirmby.js', 'slipkeep.js', 'todoitems.js', 'lineask.js', 'reverseview.js', 'saywhy.js', 'deathform.js', 'kin.js', 'leftundo.js', 'callstop.js', 'moneystop.js', 'members.js', 'memberstate.js', 'helprows.js', 'famchange.js', 'moneycheck.js', 'bankgap.js', 'banknext.js', 'closemonth.js', 'claudedid.js', 'holdclue.js', 'bankfix.js', 'bankacts.js', 'bookin.js', 'bankcsv.js', 'autoties.js', 'cashbatch.js', 'joinfees.js', 'bankplaces.js', 'olddeps.js', 'olddepsrows.js', 'stmttotals.js', 'moneytab.js', 'nightcheck.js', 'calls.js', 'problems.js', 'health.js', 'more.js', 'pictures.js', 'reconcile.js', 'cards.js', 'proofread.js', 'slipfacts.js', 'slipmeta.js', 'robotread.js', 'payhist.js', 'paycheck.js', 'payone.js', 'copies.js', 'ticks.js', 'doubles.js', 'names.js', 'waiting.js', 'familymsg.js', 'payouts.js', 'paystages.js', 'parts.js', 'alerts.js', 'adminnav.js', 'adminux.js', 'sheet.js', 'backnav.js', 'keepplace.js', 'super.js', 'superwhy.js', 'bringback.js', 'fixpick.js', 'formembers.js', 'storage.js', 'newpics.js', 'usedline.js', 'holdchain.js', 'bankrepair.js', 'fixmoney.js', 'topup.js', 'paylines.js', 'handjoin.js', 'earlymore.js', 'movehelp.js', 'finalearly.js', 'amountright.js', 'proposals.js', 'propwait.js', 'approvals.js', 'aprows.js', 'apdone.js', 'apbatch.js', 'apwarn.js', 'otherundo.js', 'otherwhy.js', 'rejectmany.js', 'rejectrows.js', 'claudeflags.js', 'fixtext.js', 'casetext.js', 'checklines.js', 'holds.js', 'holdline.js', 'holdspan.js', 'claim.js', 'flags.js', 'todomore.js', 'holdtalk.js', 'payers.js', 'week.js', 'owes.js', 'remindmsg.js', 'payreasons.js', 'reasons.js', 'style.css', 'theme.css', 'wide.css', 'ui.js', 'format.js', 'fmt.js', 'record.js', 'plan.js', 'money.js', 'backend.js', 'issues.js', 'config.js', 'slipsize.js', 'reftip.js', 'beads.js', 'logo.jpg'];
const KEEP = 'vendor'; // the proof-reading libraries, kept across versions (admin site; the member site has none)
// 2.67.0, less data: a new version downloads only the files that changed. Each file is taken from a copy already on the phone
// when its bytes are exactly the new version's (an older saved version, or the browser's own copy from the page that just
// opened), and from the network only otherwise. Every file is checked against its fingerprint in H before it is saved, so a
// version is never saved with a file of another version: if the server has already moved on, the install stops, the version
// in use stays, and the phone tries again with the newer helper.
self.addEventListener('install', (e) => { e.waitUntil(saveAll()); });
/** The first 16 hex digits of the sha-256 of a response's bytes (the same as tools/stamp.mjs fileHash). */
async function hashOf(res) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', await res.clone().arrayBuffer()));
  return Array.from(d.slice(0, 8), (x) => x.toString(16).padStart(2, '0')).join('');
}
async function saveAll() {
  const c = await caches.open(V);
  if (V === 'dev') return c.addAll(SHELL);
  const older = (await caches.keys()).filter((k) => k !== V && k !== 'shared' && k !== KEEP);
  await Promise.all(SHELL.map(async (f) => {
    for (const k of older) {
      const m = await (await caches.open(k)).match(f);
      if (m && m.ok && await hashOf(m) === H[f]) return c.put(f, m);
    }
    // 'force-cache': the copy the page just fetched, with no new download; 'reload': straight from the server.
    for (const cache of ['force-cache', 'reload']) {
      const res = await fetch(new Request(f, { cache }));
      if (res.ok && !res.redirected && await hashOf(res) === H[f]) return c.put(f, res);
    }
    throw new Error(`${f} is not the published version`);
  }));
}
// 'use': the page was asked to use the new version. 'who': the page asks whether this helper already opens from the saved copy.
self.addEventListener('message', (e) => {
  if (e.data === 'use') self.skipWaiting();
  if (e.data === 'who' && e.ports[0]) e.ports[0].postMessage(V);
});
// A new version clears the old saved copies, but never a proof just shared into the app ('shared'): it is often
// installed by the very page load that the share opened, before the page has taken the proof. The proof-reading libraries (KEEP)
// stay too: their folder names carry their version (vendor/pdfjs-4.10.38/), so they never change under the same name.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== 'shared' && k !== KEEP).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/** A file of the proof-reading libraries: from the phone once it has been downloaded; an older version of the same library is removed. */
async function library(r) {
  const c = await caches.open(KEEP), m = await c.match(r);
  if (m) return m;
  const res = await fetch(r);
  if (res.ok && !res.redirected && res.status === 200) {
    const lib = (u) => (/\/vendor\/([^/]+)\//.exec(new URL(u).pathname) || [])[1] || '';
    const name = (d) => d.replace(/-[\d.]+$/, ''), mine = lib(r.url);
    c.put(r, res.clone()).then(() => c.keys()).then((ks) => Promise.all(ks.filter((k) => lib(k.url) !== mine && name(lib(k.url)) === name(mine)).map((k) => c.delete(k)))).catch(() => {});
  }
  return res;
}
/** Addresses that open the start page, on the member site the join link (firebase.json rewrites): never saved as a page of their own. */
const DOOR = /\/join$/i;
self.addEventListener('fetch', (e) => {
  const r = e.request;
  // "Share" from WhatsApp (Android, app on the home screen): keep the shared proof on this phone and open "Record proofs".
  if (r.method === 'POST' && new URL(r.url).searchParams.get('share') === '1') {
    e.respondWith((async () => {
      try {
        const f = (await r.formData()).get('proof');
        if (f && f.size) await (await caches.open('shared')).put('proof', new Response(f, { headers: { 'content-type': f.type || 'image/jpeg', 'x-name': encodeURIComponent(f.name || 'proof') } }));
      } catch (err) { /* nothing shared */ }
      return Response.redirect('./?share=1', 303);
    })());
    return;
  }
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return; // the server is never cached
  if (new URL(r.url).pathname.includes('/how/')) return; // the how-to videos load in parts and are not kept on the phone
  if (new URL(r.url).pathname.includes('/vendor/')) { e.respondWith(library(r)); return; } // 2.67.0
  e.respondWith((async () => {
    const c = await caches.open(V), page = r.mode === 'navigate', door = page && DOOR.test(new URL(r.url).pathname);
    const kept = () => c.match(door ? './' : r, { ignoreSearch: page });
    if (V !== 'dev') { const m = await kept(); if (m) return m; }
    try {
      const res = await fetch(r);
      // 2.81.0: a page opened with something in its address (a pay link, a sign-in link) is never kept: the start page is.
      if (res.ok && !res.redirected && !door && !(page && new URL(r.url).search)) c.put(r, res.clone()).catch(() => {});
      return res;
    } catch (err) {
      const m = await kept() || (page && await c.match('./'));
      if (m) return m;
      throw err;
    }
  })());
});

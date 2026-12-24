// Opens the app from the copy saved on the phone (2.53.0), so it shows at once and works offline. A new version is fetched quietly
// and waits: the page says "New version ready" (ui.js watchUpdate) and it takes over when that is tapped, or the next time the
// app is opened. All files of a version are saved together and never mixed with another version's.
// V is a fingerprint of the site's files, written when the site is published (tools/stamp.mjs). 'dev' (not published): always ask the
// network first, the saved copy only when it fails.
const V = 'dev';
const SHELL = ['./', 'app.js', 'state.js', 'shell.js', 'todo.js', 'todoitems.js', 'deathform.js', 'kin.js', 'leftundo.js', 'members.js', 'famchange.js', 'moneycheck.js', 'bankgap.js', 'bankfix.js', 'bankacts.js', 'bankcsv.js', 'nightcheck.js', 'calls.js', 'problems.js', 'more.js', 'pictures.js', 'reconcile.js', 'cards.js', 'proofread.js', 'slipfacts.js', 'slipmeta.js', 'robotread.js', 'payhist.js', 'copies.js', 'doubles.js', 'names.js', 'waiting.js', 'familymsg.js', 'payouts.js', 'parts.js', 'alerts.js', 'adminnav.js', 'adminux.js', 'sheet.js', 'super.js', 'storage.js', 'usedline.js', 'holdchain.js', 'bankrepair.js', 'fixmoney.js', 'fixtext.js', 'casetext.js', 'holds.js', 'claim.js', 'flags.js', 'todomore.js', 'holdtalk.js', 'payers.js', 'week.js', 'owes.js', 'remindmsg.js', 'payreasons.js', 'reasons.js', 'style.css', 'theme.css', 'ui.js', 'format.js', 'fmt.js', 'record.js', 'plan.js', 'money.js', 'backend.js', 'issues.js', 'config.js', 'logo.jpg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL))); });
// 'use': the page was asked to use the new version. 'who': the page asks whether this helper already opens from the saved copy.
self.addEventListener('message', (e) => {
  if (e.data === 'use') self.skipWaiting();
  if (e.data === 'who' && e.ports[0]) e.ports[0].postMessage(V);
});
// A new version clears the old saved copies, but never a proof just shared into the app ('shared'): it is often
// installed by the very page load that the share opened, before the page has taken the proof.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== 'shared').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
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
  if (/\/(how|vendor)\//.test(new URL(r.url).pathname)) return; // the how-to videos (they load in parts) and the large proof-reading libraries are not kept by this helper
  e.respondWith((async () => {
    const c = await caches.open(V), page = r.mode === 'navigate';
    const kept = () => c.match(r, { ignoreSearch: page });
    if (V !== 'dev') { const m = await kept(); if (m) return m; }
    try {
      const res = await fetch(r);
      if (res.ok && !res.redirected) c.put(r, res.clone()).catch(() => {});
      return res;
    } catch (err) {
      const m = await kept() || (page && await c.match('./'));
      if (m) return m;
      throw err;
    }
  })());
});

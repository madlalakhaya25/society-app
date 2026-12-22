// Keeps the app opening when the phone is offline or on poor data. Always asks the network first,
// so a new version of the site shows at once; the saved copy is only used when the network fails.
const V = 'v67';
const SHELL = ['./', 'index.html', 'app.js', 'state.js', 'shell.js', 'todo.js', 'todoitems.js', 'members.js', 'moneycheck.js', 'nightcheck.js', 'calls.js', 'more.js', 'pictures.js', 'reconcile.js', 'cards.js', 'proofread.js', 'slipfacts.js', 'slipmeta.js', 'robotread.js', 'payhist.js', 'copies.js', 'doubles.js', 'names.js', 'waiting.js', 'familymsg.js', 'payouts.js', 'parts.js', 'alerts.js', 'adminnav.js', 'super.js', 'usedline.js', 'holdchain.js', 'bankrepair.js', 'fixmoney.js', 'fixtext.js', 'casetext.js', 'holds.js', 'claim.js', 'flags.js', 'todomore.js', 'holdtalk.js', 'payers.js', 'week.js', 'owes.js', 'style.css', 'theme.css', 'ui.js', 'format.js', 'fmt.js', 'record.js', 'plan.js', 'money.js', 'backend.js', 'config.js', 'logo.jpg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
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
  e.respondWith(fetch(r).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(V).then((c) => c.put(r, copy)); }
    return res;
  }).catch(() => caches.match(r).then((m) => m || caches.match('index.html'))));
});

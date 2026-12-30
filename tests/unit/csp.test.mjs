// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0: the Content-Security-Policy of both sites (firebase.json), sent as Report-Only: a browser says in its console what it would
// have stopped, and stops nothing. This test holds the policy against what the two sites really load, read from their own files, so
// that a new script, address or worker is noticed here before the policy is ever switched on for real.
import test from 'node:test';
import assert from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const SITES = ['member', 'admin'];
const HOME = { member: 'https://member.test/', admin: 'https://admin.test/' };
const ownFiles = (site) => readdirSync(join(ROOT, 'web', site), { recursive: true }).map(String).filter((f) => /\.(js|html|css|webmanifest)$/.test(f) && !f.startsWith('vendor')).map((f) => [f, read(`web/${site}/${f}`)]);
const vendor = (f) => read(`web/admin/vendor/${f}`);

const headersOf = (site) => JSON.parse(read('firebase.json')).hosting.find((h) => h.target === site).headers;
const everywhere = (site) => Object.fromEntries(headersOf(site).find((r) => r.source === '**').headers.map((h) => [h.key, h.value]));
/** The policy as { directive: [sources] }. */
const policy = (site) => Object.fromEntries(everywhere(site)['Content-Security-Policy-Report-Only'].split(';').map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
/** The rule a browser uses for this kind of thing: its own, a worker's falls back to the scripts', and everything to default-src. */
const rule = (p, kind) => p[kind] || (kind === 'worker-src' ? p['script-src'] : null) || p['default-src'];
/** Would a browser let this address through? As the CSP rules match a source: 'self', a scheme (data:), a host, or a folder ending in "/". */
function allows(site, kind, url) {
  const u = new URL(url, HOME[site]);
  return rule(policy(site), kind).some((s) => {
    if (s === "'self'") return u.origin === new URL(HOME[site]).origin;
    if (/^[a-z]+:$/.test(s)) return u.protocol === s;
    if (!/^https:/.test(s)) return false;
    const w = new URL(s);
    return w.origin === u.origin && (w.pathname === '/' || (w.pathname.endsWith('/') ? u.pathname.startsWith(w.pathname) : u.pathname === w.pathname));
  });
}
const sha = (text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
const API = (site) => read(`web/${site}/config.js`).match(/SUPABASE_URL = '([^']+)'/)[1];

test('both sites send the policy on every page, only as a report: nothing is stopped', () => {
  for (const site of SITES) {
    const h = everywhere(site);
    assert.ok(h['Content-Security-Policy-Report-Only'], site);
    assert.ok(!headersOf(site).some((r) => r.headers.some((x) => x.key === 'Content-Security-Policy')), `${site}: not enforced in this release`);
    assert.strictEqual(h['X-Frame-Options'], 'DENY', 'the older headers stay');
    const p = policy(site);
    assert.deepStrictEqual([p['frame-ancestors'], p['object-src'], p['base-uri'], p['default-src']], [["'none'"], ["'none'"], ["'self'"], ["'self'"]]);
    assert.ok(!p['script-src'].includes("'unsafe-inline'") && !p['script-src'].includes("'unsafe-eval'") && !p['script-src'].includes('*'), `${site}: the scripts' rule is not opened wide`);
  }
});

test('the script inside index.html and its onerror are allowed by their own fingerprint; there is no other script in the pages', () => {
  for (const site of SITES) {
    const html = read(`web/${site}/index.html`), src = policy(site)['script-src'];
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const on = [...html.matchAll(/\son[a-z]+="([^"]*)"/g)].map((m) => m[1]);
    assert.ok(inline.length && on.length);
    for (const t of inline) assert.ok(src.includes(sha(t)), `${site}: the script in index.html changed: put ${sha(t)} in firebase.json`);
    for (const t of on) assert.ok(src.includes(sha(t)) && src.includes("'unsafe-hashes'"), `${site}: ${t.slice(0, 40)}`);
    for (const m of html.matchAll(/<script [^>]*src="([^"]+)"/g)) assert.ok(allows(site, 'script-src', m[1]), m[1]);
    for (const [f, text] of ownFiles(site).filter(([x]) => x.endsWith('.js'))) {
      assert.ok(!/<[a-z]+[^<>`]*\son(click|error|load|change|input|submit)=["']/.test(text), `${site}/${f}: a handler written in HTML would be stopped`);
      assert.ok(!/\beval\(|new Function\(|javascript:/.test(text), `${site}/${f}`);
    }
  }
});

test('the server: calls, sign-in and slips go to the one address the sites know', () => {
  for (const site of SITES) {
    const api = API(site);
    assert.match(read(`web/${site}/backend.js`), /URL_ = LOCAL \? 'http:\/\/127\.0\.0\.1:54321' : SUPABASE_URL/);
    for (const path of ['/functions/v1/api', '/auth/v1/token', '/auth/v1/logout', '/storage/v1/object/sign/files/x.jpg']) assert.ok(allows(site, 'connect-src', api + path), `${site} ${path}`);
    assert.ok(allows(site, 'img-src', `${api}/storage/v1/object/sign/files/x.jpg`), 'a slip shown from its short link');
    // Google sign-in leaves the page and comes back (location.assign): no Google script or frame is loaded, so none is allowed.
    assert.match(read(`web/${site}/backend.js`), /location\.assign\(`\$\{URL_\}\/auth\/v1\/authorize\?provider=google/);
    assert.ok(!allows(site, 'script-src', 'https://accounts.google.com/gsi/client') && !allows(site, 'frame-src', 'https://accounts.google.com/'));
  }
});

test('pictures from this phone (blob:), the drawn icons (data:), the videos, the service worker and the lazy pages', () => {
  for (const site of SITES) {
    const all = ownFiles(site).map(([, t]) => t).join('\n');
    assert.ok(/URL\.createObjectURL/.test(all) && allows(site, 'img-src', 'blob:x'));
    assert.ok(/url\(\\?"data:image\/svg/.test(all) && allows(site, 'img-src', 'data:image/svg+xml,x'));
    assert.ok(/how\/\$\{f\}\.mp4/.test(all) && allows(site, 'media-src', 'how/x.mp4'));
    assert.ok(allows(site, 'worker-src', 'sw.js') && allows(site, 'connect-src', 'app.js') && allows(site, 'script-src', 'lang/zu.js'));
    assert.ok(allows(site, 'manifest-src', 'manifest.webmanifest') && allows(site, 'style-src', 'theme.css') && policy(site)['style-src'].includes("'unsafe-inline'"), 'style="…" in the pages');
    assert.ok(allows(site, 'form-action', './?share=1'), 'a slip shared from WhatsApp is posted to the site itself');
  }
});

test('the admin site\'s PDF readers and the reading of pictures', () => {
  const src = policy('admin')['script-src'];
  // Bank statements: pdf.js from cdnjs. Its worker is on another address, so pdf.js starts it from a small script of its own (blob:).
  const cdn = [...read('web/admin/moneycheck.js').matchAll(/'(https:\/\/cdnjs[^']+)'/g)].map((m) => m[1]);
  assert.strictEqual(cdn.length, 2);
  for (const u of cdn) assert.ok(allows('admin', 'script-src', u), u);
  assert.ok(!allows('admin', 'script-src', 'https://cdnjs.cloudflare.com/ajax/libs/other/1.0/x.js'), 'that library only, not the whole of cdnjs');
  assert.ok(allows('admin', 'worker-src', 'blob:x'));
  // "Read the proof": pdf.js and tesseract from this site, their workers too, and the reading itself is WebAssembly.
  const proof = read('web/admin/proofread.js');
  assert.match(proof, /new URL\('\.\/vendor\/', import\.meta\.url\)/); assert.match(proof, /workerBlobURL: false/);
  for (const f of ['pdfjs-4.10.38/pdf.min.mjs', 'pdfjs-4.10.38/pdf.worker.min.mjs', 'tesseract-5.1.1/worker.min.js', 'tesseract-5.1.1/tesseract-core-lstm.wasm.js']) {
    assert.ok(allows('admin', 'script-src', `vendor/${f}`) && allows('admin', 'worker-src', `vendor/${f}`), f);
  }
  assert.ok(allows('admin', 'connect-src', 'vendor/tesseract-5.1.1/eng.traineddata.gz'));
  assert.match(vendor('tesseract-5.1.1/tesseract-core-lstm.wasm.js'), /WebAssembly\.instantiate/);
  assert.ok(src.includes("'wasm-unsafe-eval'"));
  // pdf.js asks whether it may use new Function, and does without when it may not: a line in the report, not a fault.
  assert.match(vendor('pdfjs-4.10.38/pdf.min.mjs'), /isEvalSupported\(\)\{try\{new Function\(""\);return!0\}catch\{return!1\}\}/);
  assert.ok(allows('admin', 'font-src', 'data:font/otf,x'), 'a font inside a PDF');
});

test('the member site loads no library: its policy is the narrower one', () => {
  // sw.js is the same file on both sites; its comments name the admin site's libraries.
  assert.ok(!ownFiles('member').some(([f, t]) => f !== 'sw.js' && /cdnjs|tesseract|pdfjs|WebAssembly/.test(t)));
  const p = policy('member');
  assert.ok(!p['script-src'].some((s) => /^https:|wasm/.test(s)) && !p['worker-src'].includes('blob:'));
});

test('every other address in the pages is a link a person taps, or a name, never something the page loads', () => {
  const LINKS = ['https://wa.me', 'https://play.google.com', 'http://www.w3.org', 'http://127.0.0.1'];
  for (const site of SITES) {
    for (const [f, text] of ownFiles(site)) {
      for (const [, o] of text.matchAll(/(https?:\/\/[a-zA-Z0-9][a-zA-Z0-9.-]*[a-zA-Z0-9])/g)) {
        const known = LINKS.includes(o) || o === API(site) || (site === 'admin' && f === 'moneycheck.js' && o === 'https://cdnjs.cloudflare.com')
          || (site === 'member' && f === 'index.html' && o === 'https://society-app-a8c32.web.app'); // 2.122.0: the preview picture's full address (og:image): WhatsApp fetches it, the page never does
        assert.ok(known, `${site}/${f} has a new address, ${o}: a link goes in LINKS here; something the page loads goes in firebase.json too`);
      }
    }
  }
});

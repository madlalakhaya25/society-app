// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.53.0: the app opens from the copy saved on the phone. The real sw.js of both sites runs here with a made-up cache and network.
// 2.67.0: a new version downloads only the files that changed, and is still never a mix of two versions.
import test from 'node:test';
import assert from 'node:assert';
import vm from 'node:vm';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stamp, fingerprint, fileHash, shellOf, startModules, withPreload } from '../../tools/stamp.mjs';

const ROOT = new URL('../../', import.meta.url).pathname, SITE = 'https://site.test/';
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/**
 * One helper running with its own handlers, on caches shared by all versions (as on a phone). net is the phone's network: the
 * server's files (net.files), the browser's own copy of what it fetched before (net.http, used by a 'force-cache' request) and
 * the paths the server was asked for (net.asked).
 */
function run(src, caches, net) {
  const on = {}, self = { skipped: false, location: { origin: 'https://site.test' }, addEventListener: (k, f) => { on[k] = f; }, skipWaiting: () => { self.skipped = true; }, clients: { claim: async () => {} } };
  const abs = (r) => new URL(r.url || r, SITE).href, bare = (u) => u.split('?')[0];
  const open = async (n) => {
    const m = caches.get(n) || new Map(); caches.set(n, m);
    const one = (r, o = {}) => (o.ignoreSearch ? [...m].find(([k]) => bare(k) === bare(abs(r)))?.[1] : m.get(abs(r)));
    return {
      put: async (r, v) => { m.set(abs(r), await v.arrayBuffer().then((b) => () => new Response(b, { status: v.status }))); },
      match: async (r, o) => { const v = one(r, o); return v ? v() : undefined; },
      keys: async () => [...m.keys()].map((url) => ({ url })),
      delete: async (r) => m.delete(abs(r)),
      addAll: async (l) => { for (const x of l) m.set(abs(x), () => new Response(net.files[abs(x).slice(SITE.length).split('?')[0]] || '')); },
    };
  };
  class Req extends Request { constructor(u, o) { super(abs(u), o); } }
  vm.runInNewContext(src, { self, caches: { open, keys: async () => [...caches.keys()], delete: async (k) => caches.delete(k) }, fetch: (r) => network(net, r), URL, Request: Req, Response, Promise, crypto, Uint8Array, Array, Error });
  const wait = async (k) => { let p; on[k]({ waitUntil: (x) => { p = x; } }); await p; };
  const get = (path, mode = 'no-cors') => new Promise((ok, bad) => { let used = false; on.fetch({ request: new Req(SITE + path, { mode: mode === 'navigate' ? 'same-origin' : mode }), respondWith: (p) => { used = true; Promise.resolve(p).then(ok, bad); } }); if (!used) ok('not handled'); });
  // a page load asks for './' (navigate), so the helper may also answer it from the saved page with a search part
  const page = (path) => new Promise((ok, bad) => { let used = false; const r = new Req(SITE + path); Object.defineProperty(r, 'mode', { value: 'navigate' }); on.fetch({ request: r, respondWith: (p) => { used = true; Promise.resolve(p).then(ok, bad); } }); if (!used) ok('not handled'); });
  const text = async (p) => (await get(p)).text();
  return { self, install: () => wait('install'), activate: () => wait('activate'), get, page, text, say: (data, ports = []) => on.message({ data, ports }) };
}
/** The phone's network: the browser's own copy for 'force-cache', else the server (each path it is asked for is noted). */
async function network(net, r) {
  const path = new URL(r.url || r, SITE).href.slice(SITE.length).split('?')[0];
  if (r.cache === 'force-cache' && net.http.has(path)) return new Response(net.http.get(path));
  net.asked.push(path);
  if (net.off) throw new TypeError('offline');
  if (!(path in net.files)) return new Response('not found', { status: 404 });
  net.http.set(path, net.files[path]);
  return new Response(net.files[path]);
}
const phone = (files) => ({ files, http: new Map(), asked: [], off: false });

for (const site of ['member', 'admin']) {
  const src = read(`web/${site}/sw.js`), shell = shellOf(src);
  /** The server's files for one version: each file says which version it belongs to. */
  const version = (v, only) => Object.fromEntries(shell.map((f) => [f === './' ? '' : f, `${only && !only.includes(f) ? 'A' : v}:${f}`]));
  /** sw.js as published for those files: V and each file's fingerprint (H), as tools/stamp.mjs writes them. */
  const at = (v, files) => src.replace("const V = 'dev';", `const V = '${v}';`).replace('const H = {};', `const H = ${JSON.stringify(Object.fromEntries(shell.map((f) => [f, fileHash(files[f === './' ? '' : f])])))};`);
  const all = async (h) => Promise.all(shell.map((f) => h.text(f === './' ? '' : f)));

  test(`${site}: a published version opens from the phone without asking the network; a new one waits until it is used`, async () => {
    const caches = new Map([['shared', new Map([['proof', () => new Response('1')]])]]), net = phone(version('one'));
    const a = run(at('c1', net.files), caches, net); await a.install(); await a.activate(); net.asked = [];
    assert.strictEqual(await (await a.page('?share=1')).text(), 'one:./');
    assert.strictEqual(await a.text('app.js'), 'one:app.js');
    assert.deepStrictEqual(net.asked, []);
    net.files = version('two'); const b = run(at('c2', net.files), caches, net); await b.install();
    assert.strictEqual(b.self.skipped, false, 'it waits: nothing changes under an open page');
    assert.strictEqual(await a.text('app.js'), 'one:app.js', 'never a mix of two versions');
    b.say('use'); assert.strictEqual(b.self.skipped, true);
    await b.activate(); assert.deepStrictEqual([...caches.keys()].sort(), ['c2', 'shared'], 'a proof shared into the app is kept');
    assert.strictEqual(await b.text('app.js'), 'two:app.js');
    net.off = true; assert.strictEqual(await (await b.page('?bp=0101')).text(), 'two:./', 'and it opens offline');
    await assert.rejects(b.get('not-kept.png'));
    const said = []; b.say('who', [{ postMessage: (x) => said.push(x) }]); assert.deepStrictEqual(said, ['c2']);
  });

  test(`${site}: 2.67.0 a release that changed one file downloads only that file, and the new version is whole`, async () => {
    const caches = new Map(), net = phone(version('A'));
    const a = run(at('cA', net.files), caches, net); await a.install(); await a.activate();
    net.files = version('B', ['app.js']); net.asked = [];
    const b = run(at('cB', net.files), caches, net); await b.install();
    assert.deepStrictEqual(net.asked, ['app.js'], 'only the changed file came from the server');
    assert.ok((await all(a)).every((t) => t.startsWith('A:')), 'the open page still runs A, all of it');
    b.say('use'); await b.activate();
    assert.deepStrictEqual(await all(b), shell.map((f) => (f === 'app.js' ? 'B:' : 'A:') + f), 'every file is B’s (B kept the unchanged ones)');
    assert.deepStrictEqual([...caches.keys()], ['cB']);
    net.off = true; assert.strictEqual(await b.text('app.js'), 'B:app.js', 'offline too');
  });

  test(`${site}: 2.67.0 the first install takes what the page just downloaded, with no second download`, async () => {
    const net = phone(version('A')); for (const [k, v] of Object.entries(net.files)) net.http.set(k, v);
    await run(at('cA', net.files), new Map(), net).install();
    assert.deepStrictEqual(net.asked, []);
  });

  test(`${site}: 2.67.0 an old file in the browser's copy is never saved with a new version`, async () => {
    const net = phone(version('B', ['app.js'])); net.http.set('app.js', 'A:app.js'); // the browser still has A's app.js
    const caches = new Map(), b = run(at('cB', net.files), caches, net); await b.install();
    assert.ok(net.asked.includes('app.js'), 'it was fetched again from the server');
    await b.activate(); assert.strictEqual(await b.text('app.js'), 'B:app.js');
  });

  test(`${site}: 2.67.0 the server moved on during the install: the install stops and the version in use stays`, async () => {
    const caches = new Map(), net = phone(version('A'));
    const a = run(at('cA', net.files), caches, net); await a.install(); await a.activate();
    const b = run(at('cB', version('B', ['app.js'])), caches, net); net.files = version('C', ['app.js']); // B published, C already on the server
    await assert.rejects(b.install(), /app\.js is not the published version/);
    assert.strictEqual(await a.text('app.js'), 'A:app.js');
  });

  test(`${site}: 2.67.0 copies saved before 2.67.0 (no fingerprints) are used when the bytes are the same`, async () => {
    const caches = new Map(), net = phone(version('A'));
    // the copy a 2.63 helper saved (addAll of the same files, no fingerprints)
    const a = net.files; caches.set('c0', new Map(shell.map((f) => [SITE + (f === './' ? '' : f), () => new Response(a[f === './' ? '' : f])])));
    net.files = version('B', ['fmt.js']); net.asked = [];
    await run(at('cB', net.files), caches, net).install();
    assert.deepStrictEqual(net.asked, ['fmt.js']);
  });

  test(`${site}: 2.67.0 the proof-reading libraries are kept across versions; an older version of a library is removed`, async () => {
    const caches = new Map(), net = phone({ ...version('A'), 'vendor/lib-1.0.0/a.js': 'lib1', 'vendor/lib-2.0.0/a.js': 'lib2', 'vendor/other-3.0.0/b.js': 'o3' });
    const a = run(at('cA', net.files), caches, net); await a.install(); await a.activate();
    assert.strictEqual(await a.text('vendor/lib-1.0.0/a.js'), 'lib1'); await a.text('vendor/other-3.0.0/b.js'); net.asked = [];
    assert.strictEqual(await a.text('vendor/lib-1.0.0/a.js'), 'lib1'); assert.deepStrictEqual(net.asked, [], 'from the phone');
    net.files = { ...net.files, ...version('B') }; const b = run(at('cB', net.files), caches, net); await b.install(); b.say('use'); await b.activate();
    assert.ok(caches.has('vendor'), 'not cleared by a new version');
    await b.text('vendor/lib-2.0.0/a.js'); await new Promise((ok) => setTimeout(ok, 20));
    assert.deepStrictEqual([...caches.get('vendor').keys()].map((k) => k.slice(SITE.length)).sort(), ['vendor/lib-2.0.0/a.js', 'vendor/other-3.0.0/b.js']);
  });

  test(`${site}: not published (dev): the network first, the saved copy only when it fails`, async () => {
    const net = phone(version('one')), a = run(src, new Map(), net); await a.install();
    net.files = version('two'); assert.strictEqual(await a.text('app.js'), 'two:app.js');
    net.off = true; assert.strictEqual(await a.text('app.js'), 'two:app.js');
    assert.strictEqual(await a.get('how/x.mp4'), 'not handled');
  });

  test(`${site}: every page file is in the saved copy, so a version is always whole`, () => {
    const want = readdirSync(join(ROOT, 'web', site)).filter((f) => /\.(js|css)$/.test(f) && f !== 'sw.js');
    assert.deepStrictEqual(want.filter((f) => !shell.includes(f)), []);
    assert.ok(shell.includes('./'));
  });

  test(`${site}: publishing stamps the version from the files; one changed file is a new version`, () => {
    const hook = JSON.parse(read('firebase.json')).hosting.find((h) => h.target === site);
    assert.deepStrictEqual(hook.predeploy, [`node tools/stamp.mjs web/${site}`]);
    const dir = mkdtempSync(join(tmpdir(), 'stamp-'));
    try {
      cpSync(join(ROOT, 'web', site), dir, { recursive: true });
      const v = stamp(dir); assert.match(v, /^c[0-9a-f]{16}$/);
      const sw = readFileSync(join(dir, 'sw.js'), 'utf8');
      assert.ok(sw.includes(`const V = '${v}';`));
      // 2.67.0: each kept file's own fingerprint, the sha-256 of its bytes (what the helper checks after a download)
      const h = JSON.parse(sw.match(/^const H = (\{.*\});$/m)[1]);
      assert.deepStrictEqual(Object.keys(h), shell);
      for (const f of shell) assert.strictEqual(h[f], createHash('sha256').update(readFileSync(join(dir, f === './' ? 'index.html' : f))).digest('hex').slice(0, 16), f);
      assert.strictEqual(stamp(dir), v, 'the same files, the same version');
      assert.strictEqual(readFileSync(join(dir, 'sw.js'), 'utf8'), sw, 'and the same sw.js');
      writeFileSync(join(dir, 'app.js'), 'x'); assert.notStrictEqual(fingerprint(dir), v);
      stamp(dir); assert.notStrictEqual(JSON.parse(readFileSync(join(dir, 'sw.js'), 'utf8').match(/^const H = (\{.*\});$/m)[1])['app.js'], h['app.js']);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test(`${site}: 2.67.0 publishing lists every start module in index.html, so the phone asks for them all at once`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'stamp-'));
    try {
      cpSync(join(ROOT, 'web', site), dir, { recursive: true });
      stamp(dir);
      const html = readFileSync(join(dir, 'index.html'), 'utf8'), links = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]);
      assert.strictEqual(links[0], 'app.js');
      assert.deepStrictEqual([...links].sort(), startModules(dir).sort());
      assert.strictEqual(new Set(links).size, links.length);
      for (const f of links) { assert.ok(shell.includes(f), `${f} is kept for offline use`); assert.ok(existsSync(join(dir, f))); }
      // every static import of every listed module is listed too (nothing waits for a second level)
      for (const f of links) for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/^\s*(?:import|export)\s[^'"`;]*?from\s*['"]\.\/([\w.-]+\.js)['"]/gm)) assert.ok(links.includes(m[1]), `${f} imports ${m[1]}`);
      stamp(dir); assert.strictEqual(readFileSync(join(dir, 'index.html'), 'utf8'), html, 'stamping twice changes nothing');
    } finally { rmSync(dir, { recursive: true, force: true }); }
    assert.match(read(`web/${site}/index.html`), /<!-- preload --><!-- \/preload -->/, 'the repository keeps the empty line; publishing fills it');
  });
}

test('2.67.0: both helpers save, update and keep the same way', () => {
  const body = (site) => read(`web/${site}/sw.js`).replace(/^const SHELL = .*$/m, '').replace(/^\s*\/\/ "Share" from .*$/m, '').split('\n').slice(5).join('\n');
  assert.strictEqual(body('member'), body('admin'));
});

test('2.67.0: withPreload needs the marked line', () => {
  assert.throws(() => withPreload('<head></head>', ['app.js']), /no <!-- preload -->/);
  assert.strictEqual(withPreload('<!-- preload -->old<!-- /preload -->', ['a.js', 'b.js']), '<!-- preload --><link rel="modulepreload" href="a.js"><link rel="modulepreload" href="b.js"><!-- /preload -->');
});

test('no confetti, and the hourglass only for a payment that reached us, never for a grieving family (2.80.0)', () => {
  const app = read('web/member/app.js'), calls = [...app.matchAll(/\bdone\(t\('([^']+)'\)[\s\S]*?, ('calm'|quiet \? 'calm' : '(?:joy)?')\);\n/g)];
  assert.deepStrictEqual(calls.map((m) => [m[1], m[2]]), [['Your slip is saved', "quiet ? 'calm' : ''"], ['Payment received', "quiet ? 'calm' : 'joy'"], ['We are sorry for your loss.', "'calm'"]]);
  assert.match(app, /const quiet = await grieving\(\);/);
  // 2.97.0: a payment only kept on this phone has a screen of its own: no tick, no hourglass and no candle.
  assert.match(app, /return done\(t\(FAIL_WORDS\[failKind\(e\)\]\[1\]\), '', [^\n]+, '', 'kept'\);/);
  assert.match(app, /\['ok-icon', 'ok-box', 'ok-next', 'ok-tip', 'ok-wa'\]\.forEach\(\(id\) => \$\(id\)\.classList\.toggle\('hide', kept\)\)/);
  assert.match(app, /const joy = look === 'joy', calm = look === 'calm', kept = look === 'kept';/);
  const doneFn = app.slice(app.indexOf('function done('), app.indexOf('/* ---------- No sign-in needed'));
  assert.doesNotMatch(doneFn, /createElement\('i'\)/, 'a payment waiting for a check gets no confetti');
  assert.doesNotMatch(read('web/member/style.css'), /keyframes conf|\.okicon i[ .{]/);
});

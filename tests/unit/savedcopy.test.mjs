// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.53.0: the app opens from the copy saved on the phone. The real sw.js of both sites runs here with a made-up cache and network.
import test from 'node:test';
import assert from 'node:assert';
import vm from 'node:vm';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stamp, fingerprint } from '../../tools/stamp.mjs';

const ROOT = new URL('../../', import.meta.url).pathname, SITE = 'https://site.test/';
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/** One helper running with its own handlers, on caches shared by all versions (as on a phone). */
function run(src, caches, net) {
  const on = {}, self = { skipped: false, location: { origin: 'https://site.test' }, addEventListener: (k, f) => { on[k] = f; }, skipWaiting: () => { self.skipped = true; }, clients: { claim: async () => {} } };
  const abs = (r) => new URL(r.url || r, SITE).href, bare = (u) => u.split('?')[0];
  const open = async (n) => {
    const m = caches.get(n) || new Map(); caches.set(n, m);
    return { put: async (r, v) => { m.set(abs(r), v); }, match: async (r, o = {}) => (o.ignoreSearch ? [...m].find(([k]) => bare(k) === bare(abs(r)))?.[1] : m.get(abs(r))), addAll: async (l) => { for (const x of l) m.set(abs(x), await net(abs(x))); } };
  };
  vm.runInNewContext(src, { self, caches: { open, keys: async () => [...caches.keys()], delete: async (k) => caches.delete(k) }, fetch: (r) => net(abs(r)), URL, Response, Promise });
  const wait = async (k) => { let p; on[k]({ waitUntil: (x) => { p = x; } }); await p; };
  const get = (path, mode = 'no-cors') => new Promise((ok, bad) => { let used = false; on.fetch({ request: { url: SITE + path, method: 'GET', mode }, respondWith: (p) => { used = true; Promise.resolve(p).then(ok, bad); } }); if (!used) ok('not handled'); });
  return { self, install: () => wait('install'), activate: () => wait('activate'), get, say: (data, ports = []) => on.message({ data, ports }) };
}
const network = (state) => async (u) => { state.asked.push(u.slice(SITE.length)); if (state.off) throw new TypeError('offline'); return { ok: true, redirected: false, body: `${state.v}:${u.slice(SITE.length).split('?')[0]}`, clone() { return this; } }; };

for (const site of ['member', 'admin']) {
  const src = read(`web/${site}/sw.js`), at = (v) => src.replace("const V = 'dev';", `const V = '${v}';`);

  test(`${site}: a published version opens from the phone without asking the network; a new one waits until it is used`, async () => {
    const caches = new Map([['shared', new Map([['proof', 1]])]]), net = { v: 'one', asked: [], off: false };
    const a = run(at('c1'), caches, network(net)); await a.install(); await a.activate(); net.asked = [];
    assert.strictEqual((await a.get('?share=1', 'navigate')).body, 'one:');
    assert.strictEqual((await a.get('app.js')).body, 'one:app.js');
    assert.deepStrictEqual(net.asked, []);
    net.v = 'two'; const b = run(at('c2'), caches, network(net)); await b.install();
    assert.strictEqual(b.self.skipped, false, 'it waits: nothing changes under an open page');
    assert.strictEqual((await a.get('app.js')).body, 'one:app.js', 'never a mix of two versions');
    b.say('use'); assert.strictEqual(b.self.skipped, true);
    await b.activate(); assert.deepStrictEqual([...caches.keys()].sort(), ['c2', 'shared'], 'a proof shared into the app is kept');
    assert.strictEqual((await b.get('app.js')).body, 'two:app.js');
    net.off = true; assert.strictEqual((await b.get('?bp=0101', 'navigate')).body, 'two:', 'and it opens offline');
    await assert.rejects(b.get('not-kept.png'));
    const said = []; b.say('who', [{ postMessage: (x) => said.push(x) }]); assert.deepStrictEqual(said, ['c2']);
  });

  test(`${site}: not published (dev): the network first, the saved copy only when it fails`, async () => {
    const net = { v: 'one', asked: [], off: false }, a = run(src, new Map(), network(net)); await a.install();
    net.v = 'two'; assert.strictEqual((await a.get('app.js')).body, 'two:app.js');
    net.off = true; assert.strictEqual((await a.get('app.js')).body, 'two:app.js');
    assert.strictEqual(await a.get('how/x.mp4'), 'not handled');
  });

  test(`${site}: every page file is in the saved copy, so a version is always whole`, () => {
    const list = JSON.parse(src.match(/const SHELL = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
    const want = readdirSync(join(ROOT, 'web', site)).filter((f) => /\.(js|css)$/.test(f) && f !== 'sw.js');
    assert.deepStrictEqual(want.filter((f) => !list.includes(f)), []);
    assert.ok(list.includes('./'));
  });

  test(`${site}: publishing stamps the version from the files; one changed file is a new version`, () => {
    const hook = JSON.parse(read('firebase.json')).hosting.find((h) => h.target === site);
    assert.deepStrictEqual(hook.predeploy, [`node tools/stamp.mjs web/${site}`]);
    const dir = mkdtempSync(join(tmpdir(), 'stamp-'));
    try {
      cpSync(join(ROOT, 'web', site), dir, { recursive: true });
      const v = stamp(dir); assert.match(v, /^c[0-9a-f]{16}$/);
      assert.ok(readFileSync(join(dir, 'sw.js'), 'utf8').includes(`const V = '${v}';`));
      assert.strictEqual(stamp(dir), v, 'the same files, the same version');
      writeFileSync(join(dir, 'app.js'), 'x'); assert.notStrictEqual(fingerprint(dir), v);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

test('the confetti is only for a payment that reached us', () => {
  const app = read('web/member/app.js'), calls = [...app.matchAll(/\bdone\(t\('([^']+)'\)[\s\S]*?\);\n/g)];
  assert.deepStrictEqual(calls.map((m) => [m[1], /, true\);\n$/.test(m[0])]), [['Saved on this phone', false], ['Payment received', true], ['Request received', false]]);
});

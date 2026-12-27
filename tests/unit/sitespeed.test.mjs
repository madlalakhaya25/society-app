// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.67.0, less data for members on slow phones: slip photos made smaller (slipsize.js), files that never change kept on the phone
// (firebase.json), version folders for the proof-reading libraries, smaller app icons. The service worker's part is in
// savedcopy.test.mjs.
import test from 'node:test';
import assert from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { shrinks, shrunkSize, smaller, SHRINK_OVER, LONG_SIDE, QUALITY } from '../../web/member/slipsize.js';

const ROOT = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/* ---------- slip photos ---------- */
test('slip photos over 250 KB are made smaller; PDFs and small pictures are sent as they are', () => {
  assert.strictEqual(SHRINK_OVER, 250e3); assert.strictEqual(LONG_SIDE, 1280); assert.strictEqual(QUALITY, 0.72);
  assert.ok(shrinks('image/jpeg', 3_000_000), 'a phone camera photo');
  assert.ok(shrinks('image/png', 400_000), 'a big screenshot');
  assert.ok(shrinks('image/webp', 260_000));
  assert.ok(shrinks('image/jpeg', 300_000), 'before 2.67.0 this was sent as it is (only over 700 KB)');
  assert.ok(!shrinks('image/jpeg', 250_000), 'at 250 KB or less: as it is');
  assert.ok(!shrinks('image/png', 120_000));
  assert.ok(!shrinks('application/pdf', 5_000_000), 'a PDF is never changed');
  assert.ok(!shrinks('image/heic', 2_000_000), 'a picture the browser cannot draw is sent as it is');
  assert.ok(!shrinks(undefined, 1e6));
});

test('the long side becomes at most 1280 px and the shape is kept; small pictures are never made bigger', () => {
  assert.deepStrictEqual(shrunkSize(3000, 4000), { w: 960, h: 1280 }, 'a camera photo (portrait)');
  assert.deepStrictEqual(shrunkSize(4000, 3000), { w: 1280, h: 960 }, 'landscape');
  assert.deepStrictEqual(shrunkSize(1080, 2400), { w: 576, h: 1280 }, 'a tall phone screenshot (read the same in the check)');
  assert.deepStrictEqual(shrunkSize(800, 600), { w: 800, h: 600 });
  assert.deepStrictEqual(shrunkSize(1280, 1280), { w: 1280, h: 1280 });
  assert.deepStrictEqual(shrunkSize(20000, 10), { w: 1280, h: 1 }, 'never 0 px');
});

test('the smaller of the made-smaller copy and the original is sent', () => {
  assert.strictEqual(smaller('aaaa', 'aaaaaaaa'), 'aaaa');
  assert.strictEqual(smaller('aaaaaaaaa', 'aaaaaaaa'), 'aaaaaaaa', 'a plain screenshot that grew as a JPEG is sent as it was');
  assert.strictEqual(smaller('', 'aaaa'), 'aaaa');
});

test('both sites make slips smaller the same way, with slipsize.js', () => {
  assert.strictEqual(read('web/admin/slipsize.js'), read('web/member/slipsize.js'));
  const member = read('web/member/app.js'), admin = read('web/admin/todoitems.js');
  for (const src of [member, admin]) {
    assert.match(src, /import \{ shrinks, shrunkSize, smaller, QUALITY \} from '\.\/slipsize\.js';/);
    assert.match(src, /toDataURL\('image\/jpeg', QUALITY\)/);
    assert.doesNotMatch(src, /700e3|1400 \/ Math\.max|'image\/jpeg', 0\.82/, 'the old setting is gone');
  }
  assert.match(member, /const phash = dHash\(img\);[\s\S]{0,120}if \(!shrink\)/, 'the picture fingerprint is still taken before it is made smaller');
  for (const site of ['member', 'admin']) assert.match(read(`web/${site}/sw.js`), /'slipsize\.js'/);
});

/* ---------- caching (firebase.json) ---------- */
// Firebase Hosting globs: ** any path, * one part of it, @(a|b) one of.
const glob = (g) => new RegExp('^' + g.replace(/[.+^${}()[\]\\]/g, (c) => (c === '(' || c === ')' ? c : '\\' + c)).replace(/@\(/g, '(').replace(/\|/g, '|').replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$');
const cacheRules = (site) => JSON.parse(read('firebase.json')).hosting.find((h) => h.target === site).headers.filter((r) => r.headers.some((h) => h.key === 'Cache-Control'));
const filesOf = (dir, base = '') => readdirSync(join(dir, base)).flatMap((f) => (statSync(join(dir, base, f)).isDirectory() ? filesOf(dir, join(base, f)) : ['/' + join(base, f)]));

for (const site of ['member', 'admin']) {
  test(`${site}: each file has one caching rule; pages, code and sw.js are always checked; vendor a year; videos and icons a week`, () => {
    const rules = cacheRules(site), files = [...filesOf(join(ROOT, 'web', site)), '/'];
    const cc = (path) => {
      const hit = rules.filter((r) => glob(r.source).test(path));
      assert.ok(hit.length <= 1, `${path} matches ${hit.length} caching rules (${hit.map((r) => r.source)}): keep them apart`);
      return hit.length ? hit[0].headers.find((h) => h.key === 'Cache-Control').value : '';
    };
    for (const f of files) {
      const v = cc(f);
      if (f.startsWith('/vendor/')) assert.strictEqual(v, 'public, max-age=31536000, immutable', f);
      else if (f.startsWith('/how/') || /^\/(icon-\d+|apple-touch-icon|favicon)\.(png|ico)$|^\/logo\.jpg$/.test(f)) assert.strictEqual(v, 'public, max-age=604800', f);
      else if (/\.(html|js|css|webmanifest)$/.test(f) || f === '/') assert.strictEqual(v, 'no-cache', `${f} must be checked every time (a new version must reach phones)`);
    }
    for (const f of ['/', '/index.html', '/sw.js', '/backend.js', '/manifest.webmanifest']) assert.strictEqual(cc(f), 'no-cache', f);
  });
}

test('the security headers stay on every file of both sites', () => {
  for (const h of JSON.parse(read('firebase.json')).hosting) {
    const all = h.headers.find((r) => r.source === '**').headers.map((x) => x.key);
    for (const k of ['X-Content-Type-Options', 'Referrer-Policy', 'X-Frame-Options']) assert.ok(all.includes(k), `${h.target} ${k}`);
  }
});

/* ---------- the proof-reading libraries ---------- */
// Kept a year without asking (immutable): a changed file must get a new folder name, or phones keep the old one. If this test
// fails, you changed a file in web/admin/vendor/: put the new version in a new folder (name-x.y.z) and update proofread.js.
const VENDOR_HASHES = {
  'pdfjs-4.10.38/LICENSE': '0d542e0c8804e39a',
  'pdfjs-4.10.38/pdf.min.mjs': '27fc2a057a00f92a',
  'pdfjs-4.10.38/pdf.worker.min.mjs': '1baa1844c89c80a5',
  'tesseract-5.1.1/LICENSE-core': 'c6596eb7be8581c1',
  'tesseract-5.1.1/LICENSE.md': 'b40930bbcf80744c',
  'tesseract-5.1.1/eng.traineddata.gz': '45b4cb346724ac17',
  'tesseract-5.1.1/tesseract-core-lstm.wasm.js': '8f04aa0cc81e7bde',
  'tesseract-5.1.1/tesseract.esm.min.js': '2537be686335e4b2',
  'tesseract-5.1.1/worker.min.js': 'aca1229639fc9907',
};
test('each proof-reading library is in a folder named with its version, and its files never change under that name', () => {
  const dir = join(ROOT, 'web/admin/vendor');
  for (const d of readdirSync(dir)) assert.match(d, /^[a-z.]+-\d+\.\d+\.\d+$/, `vendor/${d} needs its version in the name`);
  const got = Object.fromEntries(filesOf(dir).map((f) => [f.slice(1), createHash('sha256').update(readFileSync(join(dir, f))).digest('hex').slice(0, 16)]));
  assert.deepStrictEqual(got, VENDOR_HASHES);
  const pr = read('web/admin/proofread.js');
  for (const d of readdirSync(dir)) assert.ok(pr.includes(`'${d}/`) || pr.includes(`'${d}'`), `proofread.js uses vendor/${d}`);
});

/* ---------- app icons ---------- */
test('the app icons are small and keep their sizes (the same on both sites)', () => {
  const png = (p) => { const b = readFileSync(join(ROOT, p)); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), kb: b.length / 1024 }; };
  for (const [f, px, kb] of [['icon-512.png', 512, 160], ['icon-192.png', 192, 40], ['apple-touch-icon.png', 180, 30], ['favicon.png', 64, 8]]) {
    for (const site of ['member', 'admin']) {
      const i = png(`web/${site}/${f}`);
      assert.deepStrictEqual([i.w, i.h], [px, px], `${site}/${f}`);
      assert.ok(i.kb < kb, `${site}/${f} is ${Math.round(i.kb)} KB (at most ${kb})`);
    }
    assert.ok(readFileSync(join(ROOT, 'web/member', f)).equals(readFileSync(join(ROOT, 'web/admin', f))));
  }
  for (const site of ['member', 'admin']) {
    const m = JSON.parse(read(`web/${site}/manifest.webmanifest`));
    for (const i of m.icons || []) if (/icon-(\d+)\.png$/.test(i.src)) assert.strictEqual(i.sizes, `${RegExp.$1}x${RegExp.$1}`);
  }
});

/* ---------- admin screens loaded when first opened ---------- */
test('admin: rarely opened screens load when first opened; each one exists; the start is smaller', async () => {
  const { startModules } = await import('../../tools/stamp.mjs');
  const app = read('web/admin/app.js'), dir = join(ROOT, 'web/admin');
  const later = [...app.matchAll(/later\('\.\/([\w.]+\.js)', '(\w+)'\)/g)].map((m) => [m[1], m[2]]);
  for (const [f, n] of [...app.matchAll(/\['([\w', ]+)'\]\.map\(\(n\) => later\('\.\/([\w.]+\.js)', n\)\)/g)].flatMap((m) => m[1].split("', '").map((n) => [m[2], n]))) later.push([f, n]);
  assert.deepStrictEqual([...new Set(later.map(([f]) => f))].sort(), ['approvals.js', 'bankgap.js', 'cashbatch.js', 'fixmoney.js', 'health.js', 'joinfees.js', 'pictures.js', 'reftip.js', 'week.js']); // 2.106.0: proposals.js is a part of Society settings, loaded when that part is opened; 2.101.0: joinfees.js; 2.91.2: health.js (App health, with problems.js); 2.70.0: reftip.js; 2.84.0: proposals.js; 2.87.0: approvals.js; 2.90.0: cashbatch.js, and moneycheck.js comes with bankgap.js
  for (const [f, n] of later) assert.match(read(`web/admin/${f}`), new RegExp(`^export (async )?function ${n}\\b`, 'm'), `${f} exports ${n}`);
  const start = startModules(dir);
  for (const f of ['approvals.js', 'bankgap.js', 'bankacts.js', 'bankfix.js', 'bankcsv.js', 'bankplaces.js', 'claudedid.js', 'cashbatch.js', 'joinfees.js', 'moneycheck.js', 'reconcile.js', 'fixmoney.js', 'pictures.js', 'health.js', 'problems.js', 'proposals.js', 'reftip.js', 'week.js']) assert.ok(!start.includes(f), `${f} is not loaded at start`);
  const kept = JSON.parse(read('web/admin/sw.js').match(/const SHELL = (\[[^\]]*\])/)[1].replace(/'/g, '"')).filter((f) => f.endsWith('.js'));
  assert.ok(start.length <= kept.length - 10, `${start.length} of ${kept.length} modules at start`);
  // 2.64.0 logging: a screen file that did not load is an unhandled problem of its own, so backend.js reports it and shows the message
  assert.match(app, /const later = \(file, name\) => \(\.\.\.a\) => import\(file\)\.then\(\(m\) => m\[name\]\(\.\.\.a\), \(e\) => \{ Promise\.reject\(e\); \}\);/);
  assert.match(read('web/admin/backend.js'), /addEventListener\('unhandledrejection'[\s\S]{0,300}isChunkError\(r\) \? 'chunk'/);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.53.0: run by Firebase before each site is published (firebase.json, predeploy). It writes a fingerprint of all the site's files
// into sw.js, so phones that keep a saved copy see that there is a new version exactly when a file changed. Stops the publish when
// it cannot: a site without the fingerprint would open from the network, as before 2.53.0 (sw.js, 'dev').
// 2.67.0, less data on slow phones:
//  - each saved file's own fingerprint (const H in sw.js), so a new version downloads only the files that changed and takes the
//    others from the copy already on the phone (sw.js saveAll);
//  - <link rel="modulepreload"> in index.html for every file the page loads at start, so the phone asks for all of them at once
//    instead of one level of imports after another.
//   node tools/stamp.mjs web/member
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LINE = /^const V = '[a-z0-9]+';$/m;
const HLINE = /^const H = \{[^\n]*\};$/m;
const PRELOAD = /<!-- preload -->.*<!-- \/preload -->/;

/** The files sw.js keeps (its SHELL list). './' is the page itself (index.html). */
export const shellOf = (sw) => JSON.parse(sw.match(/const SHELL = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
/** A file's own fingerprint: the first 16 hex digits of its sha-256 (sw.js works out the same from what it downloads). */
export const fileHash = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 16);
const onDisk = (f) => (f === './' ? 'index.html' : f);

/** The fingerprint of every file in the folder (the V and H lines left out, so running it twice gives the same). */
export function fingerprint(dir) {
  const h = createHash('sha256');
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)).sort();
  for (const f of files) {
    const b = readFileSync(f);
    h.update(f.slice(dir.length) + '\0').update(f === join(dir, 'sw.js') ? String(b).replace(LINE, '').replace(HLINE, '') : b).update('\0');
  }
  return 'c' + h.digest('hex').slice(0, 16);
}

/** Each kept file's fingerprint, { 'app.js': '…', './': '…' }. A kept file that is missing stops the publish. */
export function hashes(dir, shell) {
  const out = {};
  for (const f of shell) {
    const p = join(dir, onDisk(f));
    if (!existsSync(p)) throw new Error(`${p} is in SHELL (sw.js) but does not exist`);
    out[f] = fileHash(readFileSync(p));
  }
  return out;
}

// Static imports only: `import … from './x.js'`, `export … from './x.js'` and `import './x.js'`. An import() on first use is not
// followed: it loads when it is needed.
const IMPORT = /^\s*(?:import|export)\s[^'"`;]*?from\s*['"]\.\/([\w.-]+\.js)['"]|^\s*import\s*['"]\.\/([\w.-]+\.js)['"]/gm;
/** Every module the page loads before it can run, in the order they are found (app.js first). */
export function startModules(dir, entry = 'app.js') {
  const seen = [entry];
  for (let i = 0; i < seen.length; i++) {
    for (const m of readFileSync(join(dir, seen[i]), 'utf8').matchAll(IMPORT)) {
      const f = m[1] || m[2];
      if (!seen.includes(f)) seen.push(f);
    }
  }
  return seen;
}
/** index.html with the preload links for the start modules between <!-- preload --> and <!-- /preload -->. */
export function withPreload(html, modules) {
  if (!PRELOAD.test(html)) throw new Error('index.html has no <!-- preload --><!-- /preload --> line');
  return html.replace(PRELOAD, '<!-- preload -->' + modules.map((m) => `<link rel="modulepreload" href="${m}">`).join('') + '<!-- /preload -->');
}

export function stamp(dir) {
  const f = join(dir, 'sw.js'), s = readFileSync(f, 'utf8');
  if (!LINE.test(s)) throw new Error(`${f} has no line const V = '…';`);
  if (!HLINE.test(s)) throw new Error(`${f} has no line const H = {…};`);
  const page = join(dir, 'index.html');
  writeFileSync(page, withPreload(readFileSync(page, 'utf8'), startModules(dir))); // first: the page's fingerprint includes the links
  const h = hashes(dir, shellOf(s));
  writeFileSync(f, s.replace(HLINE, `const H = ${JSON.stringify(h)};`));
  const v = fingerprint(dir);
  writeFileSync(f, readFileSync(f, 'utf8').replace(LINE, `const V = '${v}';`));
  return v;
}
if (process.argv[1] && process.argv[1].endsWith('stamp.mjs')) console.log(process.argv[2], stamp(process.argv[2]));

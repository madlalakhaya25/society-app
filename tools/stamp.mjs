// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.53.0: run by Firebase before each site is published (firebase.json, predeploy). It writes a fingerprint of all the site's files
// into sw.js, so phones that keep a saved copy see that there is a new version exactly when a file changed. Stops the publish when
// it cannot: a site without the fingerprint would open from the network, as before 2.53.0 (sw.js, 'dev').
//   node tools/stamp.mjs web/member
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LINE = /^const V = '[a-z0-9]+';$/m;
/** The fingerprint of every file in the folder (the V line itself left out, so running it twice gives the same). */
export function fingerprint(dir) {
  const h = createHash('sha256');
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)).sort();
  for (const f of files) {
    const b = readFileSync(f);
    h.update(f.slice(dir.length) + '\0').update(f === join(dir, 'sw.js') ? String(b).replace(LINE, '') : b).update('\0');
  }
  return 'c' + h.digest('hex').slice(0, 16);
}
export function stamp(dir) {
  const f = join(dir, 'sw.js'), s = readFileSync(f, 'utf8');
  if (!LINE.test(s)) throw new Error(`${f} has no line const V = '…';`);
  const v = fingerprint(dir);
  writeFileSync(f, s.replace(LINE, `const V = '${v}';`));
  return v;
}
if (process.argv[1] && process.argv[1].endsWith('stamp.mjs')) console.log(process.argv[2], stamp(process.argv[2]));

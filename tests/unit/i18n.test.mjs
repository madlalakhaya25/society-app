// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Every English text on the member page has a translation in every language, and the values the app fills in stay in place.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../web/member/index.html', import.meta.url), 'utf8');
const body = html.slice(html.indexOf('<div class="wrap">')).replace(/<script[\s\S]*?<\/script>/g, '');
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const fixed = [...new Set([...body.matchAll(/>([^<>]+)</g)].map((m) => norm(m[1])).filter((t) => /[A-Za-z]{2}/.test(t)))]
  .filter((t) => !/^Language · /.test(t)); // the language label names every language itself
const LANGS = ['zu', 'xh', 'st', 'tn'];
const slots = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');

for (const code of LANGS) {
  test(`${code}: every fixed English text on the member page is translated`, async () => {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    const missing = fixed.filter((t) => !d[t] || !String(d[t]).trim());
    assert.deepStrictEqual(missing, [], `missing in ${code}`);
  });
  test(`${code}: no stale texts, and {values} are kept`, async () => {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    const src = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
    const used = new Set([...fixed, ...[...src.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, "'"))]);
    const stale = Object.keys(d).filter((k) => !used.has(k));
    assert.deepStrictEqual(stale, [], `texts in ${code} that no page uses`);
    for (const [k, v] of Object.entries(d)) assert.strictEqual(slots(String(v)), slots(k), `${code}: {values} differ for "${k.slice(0, 40)}"`);
  });
}

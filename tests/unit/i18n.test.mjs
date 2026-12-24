// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Every English text the member pages show has a translation in every language: the fixed text on the page, the sentences the page
// builds with t('...'), and the messages the server sends to members. {values} stay in place.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const html = read('../../web/member/index.html');
const body = html.slice(html.indexOf('<main class="wrap">')).replace(/<script[\s\S]*?<\/script>/g, '');
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const fixed = [...new Set([...body.matchAll(/>([^<>]+)</g)].map((m) => norm(m[1])).filter((t) => /[A-Za-z]{2}/.test(t)))]
  .filter((t) => !/^Language · /.test(t)); // the language label names every language itself
const app = read('../../web/member/app.js');
const inCode = [...app.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, "'"));
const libDir = new URL('../../supabase/functions/api/lib/', import.meta.url);
// Messages a member can be shown by the server: fail('...'), HttpsError(code, '...'), and the sign-in messages. twice.js (2.19.0):
// a person already on the family list.
const serverFiles = ['member.js', 'family.js', 'signin.js', 'twice.js', 'buddy.js'].map((f) => readFileSync(new URL(f, libDir), 'utf8')).join('\n')
  + '\n' + (readFileSync(new URL('adminmembers.js', libDir), 'utf8').match(/export const joinSociety[\s\S]*?\n\}\);/) || [''])[0]
  + '\n' + (readFileSync(new URL('pledge.js', libDir), 'utf8').match(/function who[\s\S]*?(?=\n\/\*\*\n \* The To do list)/) || [''])[0] // 2.51.0: what a member on hold chooses
  + '\n' + (readFileSync(new URL('adminfamily.js', libDir), 'utf8').match(/function cleanPerson[\s\S]*?\n\}/) || [''])[0]
  + '\n' + (readFileSync(new URL('boost.js', libDir), 'utf8').match(/\/\* -+ members[\s\S]*?\/\* -+ end of members/) || [''])[0] // 2.55.0: help to finish
  + '\n' + (readFileSync(new URL('paylink.js', libDir), 'utf8').match(/\/\* -+ the member's page[\s\S]*$/) || [''])[0]; // 2.81.0: the member's own pay link
const serverMsgs = [...new Set([...serverFiles.matchAll(/(?:fail|HttpsError\('[a-z-]+',|refused\('[a-z-]+',|ApiError\('[a-z-]+',)\s*\(?(`(?:[^`\\]|\\.)*`|'(?:[^'\\]|\\.)*')/g)].map((m) => m[1].slice(1, -1)))]
  .concat([...serverFiles.matchAll(/(?:NO_MATCH|NO_LINK|const NO|const [A-Z]+_MSG) = '((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]))
  .map((m) => m.replace(/\\'/g, "'").replace(/\$\{[^}]*\}/g, '{v}'))
  .filter((m) => /[A-Za-z]{4}/.test(m) && !/^(permission|not-found|unauth)/.test(m));
const LANGS = ['zu', 'xh', 'st', 'tn'];
const slots = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');
const patternMatches = (d, msg) => Object.keys(d).some((k) => /\{\w+\}/.test(k) && new RegExp('^' + k.split(/(\{\w+\})/).map((p) => (/^\{\w+\}$/.test(p) ? '(.+?)' : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('') + '$').test(msg.replace(/\{v\}/g, '5')));

for (const code of LANGS) {
  test(`${code}: every fixed English text on the member page is translated`, async () => {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    assert.deepStrictEqual(fixed.filter((t) => !d[t] || !String(d[t]).trim()), []);
  });
  test(`${code}: every sentence built with t('...') is translated`, async () => {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    assert.deepStrictEqual([...new Set(inCode)].filter((t) => !d[t]), []);
  });
  test(`${code}: every message the server can show a member is translated`, async () => {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    const missing = serverMsgs.filter((m) => d[m] === undefined && !patternMatches(d, m));
    assert.deepStrictEqual(missing, [], `server messages without a ${code} translation`);
  });
  test(`${code}: every reason a chosen secret code is refused is translated`, async () => {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    const { weakCode } = await import('../../supabase/functions/api/lib/codes.js');
    const reasons = new Set(['12', '111111', '123456', '591230'].map((c) => weakCode(c, '0821231230')));
    assert.deepStrictEqual([...reasons].filter((r) => !d[r]), []);
  });
  test(`${code}: {values} are kept, nothing is empty, and there are no duplicates of an English sentence`, async () => {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    for (const [k, v] of Object.entries(d)) { assert.ok(String(v).trim(), `${code}: empty text for "${k.slice(0, 40)}"`); assert.strictEqual(slots(String(v)), slots(k), `${code}: {values} differ for "${k.slice(0, 40)}"`); }
    const src = readFileSync(new URL(`../../web/member/lang/${code}.js`, import.meta.url), 'utf8');
    const keys = [...src.matchAll(/^  ("(?:[^"\\]|\\.)*"):/gm)].map((m) => m[1]);
    assert.strictEqual(new Set(keys).size, keys.length, 'a text is listed twice');
  });
}

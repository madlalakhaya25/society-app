// A page that calls a function of money.js must load it: a name that is not loaded only fails when that page is opened (2.103.0: Record
// a payment called keepsRound without it, and only the screens check saw it).
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';

const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;])\/\/.*$/gm, '$1');
/** The names of list called in src but neither loaded nor made there. */
const notLoaded = (src, list) => list.filter((n) => {
  const s = code(src);
  return new RegExp(`(^|[^.\\w$'"\`-])${n}\\(`, 'm').test(s) && !new RegExp(`import\\s*\\{[^}]*\\b${n}\\b[^}]*\\}`).test(s) && !new RegExp(`(const|let|function)\\s+${n}\\b`).test(s);
});

test('every page loads the money.js functions it calls', () => {
  assert.deepStrictEqual(notLoaded("import { a } from './x.js';\na(1); b(2);", ['a', 'b']), ['b'], 'the check itself finds one');
  for (const dir of ['web/admin', 'web/member']) {
    const at = new URL(`../../${dir}/`, import.meta.url), names = readFileSync(new URL('money.js', at), 'utf8').match(/^export \{([^}]*)\}/m)[1].split(',').map((x) => x.trim());
    assert.ok(names.includes('keepsRound'));
    for (const f of readdirSync(at).filter((x) => x.endsWith('.js') && x !== 'money.js')) assert.deepStrictEqual(notLoaded(readFileSync(new URL(f, at), 'utf8'), names), [], `${dir}/${f}`);
  }
});

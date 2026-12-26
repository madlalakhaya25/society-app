// Colours live only in theme.css (as named tokens per look), so every card and box follows the look the member or admin picked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = new URL('../../web/', import.meta.url);
const read = (p) => readFileSync(new URL(p, web), 'utf8');
const CODE = /#[0-9A-Fa-f]{3,8}\b|rgba?\(/g;

for (const file of ['member/style.css', 'admin/style.css', 'member/wide.css']) { // 2.99.0: wide.css, the member site on a computer
  test(`${file} has no colour codes (uses the names from theme.css)`, () => {
    const css = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.deepEqual(css.match(CODE) || [], []);
  });
  test(`${file} defines each rule once`, () => {
    const css = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
    // Only rules outside @media / @keyframes blocks: strip those blocks first.
    let top = '', depth = 0, inAt = false;
    for (let i = 0; i < css.length; i++) {
      const c = css[i];
      if (depth === 0 && c === '@') inAt = true;
      if (c === '{') depth++;
      if (!inAt) top += c;
      if (c === '}') { depth--; if (depth === 0 && inAt) { inAt = false; } }
    }
    const seen = new Map(), dup = [];
    for (const m of top.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
      const sel = m[1].trim().replace(/\s+/g, ' ');
      if (seen.has(sel)) dup.push(sel); else seen.set(sel, 1);
    }
    assert.deepEqual(dup, []);
  });
}

test('theme.css keeps colour codes inside the :root look blocks (and the look previews)', () => {
  const css = read('member/theme.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const stray = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim();
    if (sel.startsWith(':root') || sel.startsWith('.look.lk-') || sel === '.ldlogo::before') continue;
    if (CODE.test(m[2])) stray.push(sel);
    CODE.lastIndex = 0;
  }
  assert.deepEqual(stray, []);
});

test('pages set no colour codes inline', () => {
  for (const f of ['member/app.js', ...['app', 'state', 'shell', 'todo', 'todoitems', 'members', 'moneycheck', 'calls', 'more', 'pictures', 'fixmoney'].map((n) => `admin/${n}.js`)]) {
    const inline = (read(f).match(/style="[^"]*#[0-9A-Fa-f]{3,8}[^"]*"/g) || []).concat(read(f).match(/background:\$\{[^}]*#[0-9A-Fa-f]{3,8}/g) || []);
    assert.deepEqual(inline, [], f);
  }
});

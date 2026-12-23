// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Words, borders and icons must be readable on their backgrounds in every look (2.14.0). Reads the colour names from
// web/member/theme.css (the admin copy is the same file), works out each look's value and checks the WCAG contrast:
// at least 4.5 for words, at least 3 for borders and icons.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../web/member/theme.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The custom properties set in one block (`:root{…}` or `:root[data-look="x"]{…}`). */
function block(sel) {
  const at = css.indexOf(sel + '{');
  assert.ok(at >= 0, `theme.css has no ${sel} block`);
  const body = css.slice(at + sel.length + 1, css.indexOf('\n}', at));
  const out = {};
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
const base = block(':root');
const LOOKS = {
  shweshwe: base,
  'shweshwe-gold': { ...base, ...block(':root[data-look="shweshwe-gold"]') },
  night: { ...base, ...block(':root[data-look="night"]') },
  // 2.63.0: three more, beside the first three
  indigo: { ...base, ...block(':root[data-look="indigo"]') },
  ember: { ...base, ...block(':root[data-look="ember"]') },
  clear: { ...base, ...block(':root[data-look="clear"]') },
};
// The header's words sit on --head-bg; a look whose header has a print says the plain colour under it in --head-base (2.63.0).
for (const vars of Object.values(LOOKS)) vars['--head-base'] ??= vars['--head-bg'];

/** A colour name to its #rrggbb, following var(--x) chains. */
function hex(vars, v, seen = 0) {
  const s = String(vars[v] ?? v).trim();
  const ref = s.match(/^var\((--[\w-]+)\)$/);
  if (ref) { assert.ok(seen < 10, 'var() loop'); return hex(vars, ref[1], seen + 1); }
  if (/^#[0-9a-f]{3}$/i.test(s)) return '#' + [...s.slice(1)].map((c) => c + c).join('');
  assert.match(s, /^#[0-9a-f]{6}$/i, `${v} is not a plain colour (${s})`);
  return s;
}
const lum = (h) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// [foreground, background, minimum]: 4.5 for words, 3 for borders and icons.
const PAIRS = [
  ['--text', '--card', 4.5], ['--text', '--page', 4.5], ['--muted', '--card', 4.5], ['--muted', '--page', 4.5],
  ['--link', '--card', 4.5], ['--border', '--card', 3],
  ['--info', '--info-bg', 4.5], ['--ok', '--ok-bg', 4.5], ['--warn', '--warn-bg', 4.5], ['--bad-ink', '--bad-bg', 4.5], ['--bad', '--bad-bg', 4.5] /* chip */,
  ['--fill-ink', '--fill', 4.5], ['--on-dark', '--ok-fill', 4.5], ['--on-dark', '--deep', 4.5],
  ['--main-tic-ink', '--main-tic', 3] /* the icon in the main tile's circle */, ['--fill-badge-ink', '--fill-badge', 4.5],
  ['--goldtext', '--goldtint', 4.5], ['--soft-ink', '--soft', 4.5], ['--note-ink', '--note-bg', 4.5],
  ['--focus', '--card', 3], ['--focus', '--page', 3],
  // 2.63.0: headings and amounts (--navy), the main tile's small line, and the header's words
  ['--navy', '--card', 4.5], ['--fill-sub', '--fill', 4.5], ['--head-ink', '--head-base', 4.5], ['--head-sub', '--head-base', 4.5],
];

for (const [look, vars] of Object.entries(LOOKS)) {
  test(`${look}: words at least 4.5 and borders/icons at least 3 against their backgrounds`, () => {
    const bad = PAIRS.map(([f, b, min]) => [f, b, min, ratio(hex(vars, f), hex(vars, b))]).filter(([, , min, r]) => r < min);
    assert.deepStrictEqual(bad.map(([f, b, min, r]) => `${f} on ${b}: ${r.toFixed(2)} (needs ${min})`), []);
  });
}

test('six looks: the first three and, since 2.63.0, Shweshwe indigo, Night ember and Big and clear (Sunrise went in 2.14.0)', () => {
  assert.ok(!css.includes('data-look="sunrise"'));
  assert.deepStrictEqual([...css.matchAll(/:root\[data-look="([\w-]+)"\]\{/g)].map((m) => m[1]), ['shweshwe-gold', 'night', 'indigo', 'ember', 'clear']);
});

test('2.63.0: the looks are the same in the CSS, on both sites and on the server; Big and clear has the bigger sizes', async () => {
  const ui = await import('../../web/member/ui.js');
  const { LOOKS: SERVER } = await import('../../supabase/functions/api/lib/rules.js');
  assert.deepStrictEqual(ui.LOOKS.map(([k]) => k), SERVER);
  assert.deepStrictEqual(SERVER.filter((k) => k !== 'shweshwe').sort(), Object.keys(LOOKS).filter((k) => k !== 'shweshwe').sort());
  assert.deepStrictEqual(ui.LOOKS.find(([k]) => k === 'ember'), ['ember', 'Night ember']);
  assert.strictEqual(LOOKS.clear['--fs-body'], '18px');
  assert.strictEqual(LOOKS.clear['--h-btn'], '58px');
  for (const k of ['indigo', 'ember', 'clear']) assert.ok(css.includes(`.look.lk-${k} i{`), `${k}: a swatch in the picker`);
});

test('the contrast sum is right (black on white is 21)', () => {
  assert.strictEqual(Math.round(ratio('#000000', '#ffffff')), 21);
  assert.strictEqual(ratio('#777777', '#777777'), 1);
});

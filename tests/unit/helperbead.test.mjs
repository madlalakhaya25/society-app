// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.112.0, the helper bead ("Two hands"): one for each month a member gave help to finish in. Who has it (boost.helperMonths), the
// drawing and its twelve rings, the strings it hangs from, and the words. The ways of giving, a stop, an undo and money that came back
// are also checked in boost, callstophelp and earlyhelp. Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { helperMonths } from '../../supabase/functions/api/lib/boost.js';
import { HELPER_RINGS, helperSvg, ownRows } from '../../web/member/beads.js';

const read = (p) => readFileSync(new URL(`../../web/${p}`, import.meta.url), 'utf8');
const app = read('member/app.js'), css = read('member/style.css'), theme = read('member/theme.css');
const gift = (more = {}) => ({ amount: 20, via: 'credit', ...more });
const boost = (month, gifts, more = {}) => ({ no: 'C-0001', month, gifts, ...more });
const ME = 'BP-0101', OTHER = 'BP-0102';

test('any amount, any way of giving: a bead for the month it opened in, and only for the member who gave', () => {
  for (const g of [gift(), gift({ via: 'P-0101' }), gift({ via: 'P-0101', early: true }), gift({ amount: 1 }), gift({ amount: 25, extra: [{ amount: 5 }] })]) {
    const all = [boost('2026-12', { [ME]: g })];
    assert.deepStrictEqual([helperMonths(all, ME), helperMonths(all, OTHER)], [['2026-12'], []]);
  }
  // Nothing but months: no amount, family, count or other member.
  assert.match(JSON.stringify(helperMonths([boost('2026-12', { [ME]: gift(), [OTHER]: gift() }), boost('2027-02', { [OTHER]: gift() })], ME)), /^\["2026-12"\]$/);
});

test('two families in one month are one bead; each month is its own edition, also the same month a year later', () => {
  const all = [boost('2027-12', { [ME]: gift() }), boost('2026-12', { [ME]: gift() }), boost('2026-12', { [ME]: gift() }, { no: 'C-0002' }), boost('2027-02', { [ME]: gift() }), boost('2027-01', { [OTHER]: gift() })];
  assert.deepStrictEqual(helperMonths(all, ME), ['2026-12', '2027-02', '2027-12'], 'and nothing for the month they did not help in');
  assert.deepStrictEqual(helperMonths([], ME), []);
  assert.deepStrictEqual(helperMonths(null, ME), []);
});

test('it stays when the money came back or it ended; not for a stopped contribution or a gift taken back', () => {
  const g = { [ME]: gift() };
  for (const more of [{ back: { [ME]: 20 }, done: { kind: 'back' }, active: false }, { done: { kind: 'off' }, active: false }, { stopped: { by: 'Admin A' } }]) assert.deepStrictEqual(helperMonths([boost('2026-12', g, more)], ME), ['2026-12']);
  assert.deepStrictEqual(helperMonths([boost('2026-12', g, { callStopped: true })], ME), []);
  assert.deepStrictEqual(helperMonths([boost('2026-12', {})], ME), [], 'the payment was undone: the gift is not there any more');
  assert.deepStrictEqual(helperMonths([boost('2026-12', g, { callStopped: true }), boost('2026-12', g, { no: 'C-0002' })], ME), ['2026-12'], 'the other family of that month still counts');
  // No month kept: the day it opened, South African time. Anything else is no month.
  assert.deepStrictEqual(helperMonths([boost('', g, { opensAt: new Date('2026-12-31T22:30:00Z') })], ME), ['2027-01']);
  assert.deepStrictEqual(helperMonths([boost('', g), boost('2026-13', g), boost('soon', g)], ME), []);
});

test('the drawing: gold with two hands and a heart, twenty small beads, colours by class only, its own gradient id', () => {
  const s = helperSvg('2026-12'), n = (re) => (s.match(re) || []).length;
  assert.match(s, /^<svg class="beadsvg helper" viewBox="0 0 100 100" aria-hidden="true"/);
  assert.deepStrictEqual([n(/class="bd-n"/g), n(/class="bd-g"/g), n(/class="bd-c"/g), n(/class="bd-hl"/g), n(/class="hh"/g)], [1, 10, 10, 20, 1], 'December: a navy ring, gold and cream beads');
  assert.doesNotMatch(s, /<image|href|#[0-9A-Fa-f]{3,6}\b(?!\))|NaN|undefined/);
  const ids = ['2026-12', '2027-12', '2027-01'].map((m) => /<radialGradient id="([^"]+)"/.exec(helperSvg(m))[1]);
  assert.strictEqual(new Set(ids).size, 3);
  assert.ok(s.includes(`fill="url(#${ids[0]})"`));
  for (const c of ['h1', 'h2', 'h3', 'h4', 'hh', 'hw']) assert.match(theme, new RegExp(`\\.beadsvg\\.helper \\.${c}\\{`));
  assert.strictEqual(read('admin/theme.css'), theme);
});

test('twelve rings, all different in light and dark or in the pattern, not in colour only: by day and in the dark looks', () => {
  assert.strictEqual(HELPER_RINGS.length, 12);
  assert.deepStrictEqual(HELPER_RINGS[11], ['n', 'gc']);
  const light = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return Math.cbrt(0.2126 * r + 0.7152 * g + 0.0722 * b); };
  const day = Object.fromEntries([...theme.matchAll(/--bd-([a-z]):(#[0-9A-F]{6})/g)].slice(0, 10).map((m) => [m[1], m[2]]));
  const night = { ...day, ...Object.fromEntries([.../--bd-n:#4F7FAE[^\n]*/.exec(theme)[0].matchAll(/--bd-([a-z]):(#[0-9A-F]{6})/g)].map((m) => [m[1], m[2]])), c: '#F8DFB4' };
  for (const [look, colours] of Object.entries({ day, night })) {
    const all = HELPER_RINGS.map(([ring, beads]) => ({ ring: light(colours[ring]), beads: Array.from({ length: 20 }, (_, i) => light(colours[beads[i % beads.length]])) }));
    HELPER_RINGS.forEach(([ring, beads], m) => {
      assert.ok(beads.length > 1 && 20 % beads.length === 0 && new Set(beads).size === 2 && !beads.includes(ring), `month ${m + 1}: two bead colours, even all round, none the colour of the ring`);
    });
    for (let a = 0; a < 12; a += 1) for (let b = a + 1; b < 12; b += 1) {
      const far = all[a].beads.filter((v, i) => Math.abs(v - all[b].beads[i]) > 0.08).length;
      assert.ok(Math.abs(all[a].ring - all[b].ring) > 0.08 || far >= 4, `${look}: months ${a + 1} and ${b + 1} look the same without colour`);
    }
  }
});

test('the strings: it hangs from the last one with room beside it (two beads on each side at 320px), else from its own', () => {
  const at = (n, helper = true) => ownRows(n, helper).map((r) => `${r.to - r.from}${r.helper ? '+' : ''}`).join(' ');
  assert.deepStrictEqual([0, 1, 2, 4, 5, 6, 7, 10, 11, 12, 13].map((n) => at(n)), ['0+', '1+', '2+', '4+', '5 0+', '6 0+', '6 1+', '6 4+', '6 5 0+', '6 6 0+', '6 6 1+']);
  assert.deepStrictEqual([0, 1, 6, 7].map((n) => at(n, false)), ['', '1', '6', '6 1'], 'without one, as before');
  for (let n = 0; n < 40; n += 1) { const rows = ownRows(n, true); assert.deepStrictEqual([rows.reduce((t, r) => t + r.to - r.from, 0), rows.filter((r) => r.helper).length], [n, 1]); }
  // A 320px phone: the string is 270px wide. Four beads of 44px beside the 78px one; older editions six to a row, then the next row.
  const px = (re) => Number(re.exec(css)[1]);
  const big = px(/\.obh\{flex:0 0 (\d+)px/), one = px(/\.ob\{position:relative;flex:0 0 (\d+)px/), most = px(/\.obolds\{display:flex;flex-wrap:wrap;[^}]*max-width:(\d+)px/);
  assert.ok(big + 4 * one <= 270 && most === 6 * one && most <= 270, `${big} ${one} ${most}`);
});

test('the page: only in "Your own beads" on My details (2.123.0), from the answer Home asks for already; never another member’s; the newest first', () => {
  assert.match(app, /if \(stillFor\(bp\)\) \{ BOOST = b; HELPER = \{ bp, months: b\.beads \|\| \[\] \};/);
  assert.match(app, /const helperMonths = \(\) => \(ME && HELPER\.bp === ME\.bp \? HELPER\.months : \[\]\);/);
  assert.match(app, /months = \[\.\.\.helperMonths\(\)\]\.sort\(\)\.reverse\(\);/);
  assert.strictEqual((app.match(/helperSvg\(/g) || []).length, 1, 'drawn in one place only');
  const boost = app.slice(app.indexOf('function paintBoost('), app.indexOf('\n}\n', app.indexOf('function paintBoost(')));
  assert.match(boost, /paintOwnBeads\(\);/, 'drawn again when that answer is there');
  assert.doesNotMatch(css.slice(css.indexOf('2.112.0: the helper bead'), css.indexOf('.ownbeads .obsum{')), /animation|transition/, 'no movement');
});

test('the words, in every language: no amount, count or comparison', () => {
  for (const l of ['zu', 'xh', 'st', 'tn']) {
    const s = read(`member/lang/${l}.js`);
    assert.match(s, /"Helper bead, \{month\}": "[^"]+, \{month\}"/, l);
    assert.match(s, /"For the extra help you gave\.": "[^"{]+\."/, l);
  }
});

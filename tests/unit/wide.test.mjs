// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.99.0: the member site on a computer (wide.css, wide.js). A phone must see nothing of it; a family dealing with a death gets no menu;
// Pay side by side keeps the order and the checks of the three steps; a dropped slip takes the same road as a chosen one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { menuOf, markMenu, payParts, sideWidth, fitsWindow, dropFile } from '../../web/member/wide.js';

const read = (p) => readFileSync(new URL('../../web/member/' + p, import.meta.url), 'utf8');
const html = read('index.html'), app = read('app.js'), wide = read('wide.css'), base = read('style.css');
const nav = html.match(/<nav class="topnav hide" id="topnav">([\s\S]*?)<\/nav>/)[1];

test('the menu: Home, Pay, My family and Help, nothing else, each in every language', async () => {
  assert.deepEqual([...nav.matchAll(/data-go="(\w+)"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2]]), [['home', 'Home'], ['pay', 'Pay'], ['family', 'My family'], ['help', 'Help']]);
  for (const l of ['zu', 'xh', 'st', 'tn']) {
    const d = (await import(`../../web/member/lang/${l}.js`)).default;
    for (const w of ['Home', 'Pay', 'My family', 'Help']) assert.ok(d[w], `${l}: ${w}`);
  }
});

test('the open page is marked in the menu; every payment belongs to Pay; other pages mark nothing', () => {
  assert.deepEqual(['home', 'pay', 'history', 'family', 'help', 'me', 'report', 'join'].map(menuOf), ['home', 'pay', 'pay', 'family', 'help', 'me', '', '']);
  const btn = (go) => ({ dataset: { go }, at: {}, setAttribute(k, v) { this.at[k] = v; }, removeAttribute(k) { delete this.at[k]; } });
  const bs = ['home', 'pay', 'family', 'help', 'me'].map(btn);
  const root = { querySelectorAll: () => bs }, marked = () => bs.filter((b) => b.at['aria-current'] === 'page').map((b) => b.dataset.go);
  markMenu('history', root); assert.deepEqual(marked(), ['pay']);
  markMenu('report', root); assert.deepEqual(marked(), []);
  assert.match(app, /markMenu\(v\);\n {2}backTop\(v\); histPush\(v\);/, 'every screen change marks the menu');
});

test('a phone sees nothing of it, and a quiet Home or a signed-out page has no menu', () => {
  assert.match(html, /<link rel="stylesheet" href="wide\.css" media="\(min-width:900px\)">/);
  assert.match(base, /\n\.topnav,\.on-pc,\.on-side\{display:none\}/);
  assert.doesNotMatch(base, /min-width:900px/, 'the rules for a computer are all in wide.css');
  assert.match(app, /\$\('topnav'\)\.classList\.toggle\('hide', !!QUIET\)/);
  assert.match(app, /if \(!signed\) \$\('topnav'\)\.classList\.add\('hide'\);/);
  assert.match(read('sw.js'), /'wide\.css'[\s\S]*'wide\.js'/, 'kept for opening without signal');
});

test('Pay: one step per screen, or side by side with a later step waiting', () => {
  const on = (n, side) => payParts(n, side).map((p) => (p.hide ? 'hidden' : p.wait ? 'waits' : 'open')).join(' ');
  assert.deepEqual([1, 2, 3].map((n) => on(n, false)), ['open hidden hidden', 'hidden open hidden', 'hidden hidden open']);
  assert.deepEqual([1, 2, 3].map((n) => on(n, true)), ['open waits waits', 'open open waits', 'open open open']);
  assert.match(app, /s\.inert = p\.wait;/, 'a waiting step cannot be clicked, typed in or reached with the keyboard');
  assert.ok(sideWidth(true) >= sideWidth(false) * 1.15, 'Bigger writing needs as much more room');
});

test('Pay side by side: a card stays in view only when all of it fits in the window', () => {
  assert.deepEqual([[700, 900], [868, 900], [869, 900], [700, 620], [0, 900]].map(([t, w]) => fitsWindow(t, w)), [true, true, false, false, false]);
});

test('Pay side by side: a change to what was checked at Next closes step 3 again', () => {
  const said = app.match(/const paySaid = \(\) => (.*)/)[1];
  for (const w of ["$('pay-amt').value", "$('pay-date').value", 'pay-how', 'potAdd()', 'boostTicked()']) assert.ok(said.includes(w), w);
  assert.match(app, /if \(paySaid\(\) !== PAY_SAID\) payGo\(2, false, true\);/);
});

test('a dropped slip: the same road as a chosen file, only on the box, one file, and never opened by the browser', () => {
  assert.match(app, /takePick\(pre, f, id\.endsWith\('-cam'\) \? 'cam' : 'file'\)/);
  assert.match(app, /dropFile\(\$\('pay-drop'\), .*\(f\) => takePick\('pay', f, 'file'\)\);/);
  const on = {}, was = globalThis.document; globalThis.document = { addEventListener: (k, f) => { on[k] = f; } };
  const inside = {}, box = { contains: (t) => t === inside, classList: { toggle() {} } }, got = []; let open = true;
  try { dropFile(box, () => open, (f) => got.push(f)); } finally { globalThis.document = was; }
  const drop = (target, files, types = ['Files']) => { let stopped = false; on.drop({ target, dataTransfer: { types, files }, preventDefault() { stopped = true; } }); return stopped; };
  assert.equal(drop(inside, ['a', 'b']), true); assert.deepEqual(got, ['a'], 'one file, as when choosing');
  assert.equal(drop({}, ['c']), true, 'beside the box: the page stays'); open = false;
  assert.equal(drop(inside, ['d']), true, 'the step waits: not taken'); assert.deepEqual(got, ['a']);
  assert.equal(drop(inside, [], ['text/plain']), false, 'dragged words are left alone');
});

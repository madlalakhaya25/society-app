// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.98.0, the laptop layout of the admin site: the left menu (open or slim, remembered), To do's pages in it for each role, and that a row
// shown beside a list is not an opened one. The pure parts are run; the pages' own code is read for the rules that must not go away.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MENU_FROM, PANE_FROM, menuOpen, menuPages, menuHere, firstLetter, paneRow } from '../../web/admin/wide.js';
import { nextPayHtml, shownPayHtml, openCallHtml, twoCols } from '../../web/admin/todowide.js';

const src = (f) => readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8');
const row = (key, n, more = {}) => ({ key, label: key, n, ...more });

test('the menu: open from 1100 px at first, slim from 900 to 1099; what was chosen on this computer wins at any width', () => {
  assert.equal(MENU_FROM, 900); assert.equal(PANE_FROM, 1100);
  assert.deepEqual([900, 1099, 1100, 1440].map((w) => menuOpen(w, '')), [false, false, true, true]);
  assert.deepEqual([900, 1440].map((w) => menuOpen(w, 'open')), [true, true]);
  assert.deepEqual([900, 1440].map((w) => menuOpen(w, 'slim')), [false, false]);
  assert.equal(menuOpen(1440, 'something else'), true, 'a value the app did not save counts as none');
});

test('To do\'s pages in the menu: a full admin has Approvals with the page\'s own number, in the order of the drawing', () => {
  const rows = [row('approvals', 3), row('requests', 4), row('payments', 3), row('second', 5), row('doubles', 2), row('codes', 0), row('talk', 1)];
  const p = menuPages(rows, { me: 17, others: 4 }, true);
  assert.deepEqual(p.map((x) => x.key), ['next', 'inbox', 'payments', 'requests', 'approvals', 'doubles', 'codes', 'talk']);
  assert.deepEqual(p.map((x) => x.n), [0, 17, 3, 4, 3, 2, 0, 1]);
  assert.deepEqual([p[1].go, p[2].go, p[2].tab], ['inbox', 'todo', 'payments']);
  assert.equal(p[6].label, 'Sign-in links', 'a shorter name in the narrow menu; the page keeps its full name');
  assert.equal(menuPages(rows, { me: 0, others: 4 }, true)[1].tab, 'others', 'nothing for me: With others, as To do\'s own door');
  assert.equal(menuPages(rows, null, true)[1].n, 5, 'until Approvals is read: what Needs your approval says');
});

test('a limited admin has no Approvals and no money page in the menu: only the rows To do gives their role', () => {
  const p = menuPages([row('approvals', 3), row('doubles', 1), row('codes', 2)], { me: 17, others: 4 }, false);
  assert.deepEqual(p.map((x) => x.key), ['next', 'approvals', 'doubles', 'codes']);
  assert.ok(!p.some((x) => ['inbox', 'payments', 'requests'].includes(x.key)));
  assert.match(src('sidemenu.js'), /menuPages\(rowsNow\(\), menuTabs\(\), !!full\(\)\)/, 'the menu asks with To do\'s own rows for this admin');
});

test('the page that is open is marked in the menu; the letter for the slim menu', () => {
  assert.deepEqual([menuHere('todo', ''), menuHere('todo', 'payments'), menuHere('inbox', 'second'), menuHere('find', '')], ['next', 'payments', 'inbox', '']);
  assert.deepEqual([firstLetter(' owner'), firstLetter('')], ['O', '?']);
});

test('the menu button has a label and says if the menu is open; nothing of the menu is made on a phone', () => {
  const m = src('sidemenu.js');
  assert.match(m, /setAttribute\('aria-expanded', String\(open\)\)/); assert.match(m, /'Make the menu small' : 'Open the menu'/);
  assert.match(m, /if \(!on\) return;\n\s*if \(!\$\('sm-head'\)\) build\(nav\);/);
  const css = src('wide.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/:[^;{}]*#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(css), 'no colour outside theme.css');
  let depth = 0; for (const part of css.split(/(?=[{}])/)) { if (part[0] === '}') depth -= 1; else if (part[0] === '{') depth += 1; const sel = part.replace(/^[{}]/, '').trim(); if (depth === 0 && sel) assert.match(sel, /^@media/, `outside a width: ${sel.slice(0, 60)}`); }
});

test('a row shown beside the list is not an opened one: only what the admin opened is', () => {
  const opened = new Set();
  assert.deepEqual(paneRow(['a', 'b'], '', opened), { key: 'a', opened: false }, 'the first one is shown by itself');
  opened.add('b');
  assert.deepEqual(paneRow(['a', 'b'], 'b', opened), { key: 'b', opened: true });
  assert.deepEqual(paneRow(['a', 'c'], 'b', opened), { key: 'a', opened: false }, 'the opened one is done: the next is only shown');
  assert.deepEqual(paneRow([], 'b', opened), { key: '', opened: false });
});

const pay = { no: 'P-0001', bp: 'BP-0900', member: 'THEMBA SAMPLE', amount: 150, items: ['L-0009', 'ADV1'], receivedAt: new Date('2026-12-20T09:00Z'), file: 'slips/made-up.jpg' };
test('a payment that is only shown: its words and one button; no slip, no confirm, no reject', () => {
  const h = shownPayHtml(pay, 0);
  assert.match(h, /Themba Sample/); assert.match(h, /R150/); assert.match(h, /id="pay-open"/);
  assert.ok(!/<img|data-file|swipe|data-pay|slips\//.test(h), h);
  assert.equal((h.match(/<button/g) || []).length, 1); assert.match(h, /BP-0900/); assert.match(h, /Open This Payment/);
  const n = nextPayHtml(pay, { n: 3, top: '' });
  assert.ok(!/<img/.test(n), 'To do shows no slip by itself'); assert.match(n, /<button[^>]*data-file="slips\/made-up\.jpg"/); assert.match(n, /data-openpay="P-0001"/); assert.match(n, /id="nx-skip"/);
  assert.ok(!/nx-skip/.test(nextPayHtml(pay, { n: 1, top: '' })), 'nothing to skip to');
  assert.match(nextPayHtml(pay, { n: 1, top: '', pic: '<svg></svg>' }), /<button[^>]*class="wslip"[^>]*><svg><\/svg><b>The slip<\/b><span>Click to see it<\/span><\/button>/, 'the slip box is one button, its icon and words in it');
});

test('Payments to check claims a payment and reads its slip only when it was opened', () => {
  const t = src('todo.js');
  assert.match(t, /mine = paneRow\(list\.map\(\(p\) => p\.no\), x\.no, payOpened\)\.opened;\n\s*if \(mine\) claimPay\(x\); else if/);
  assert.equal((t.match(/[^.\w]claimPay\(/g) || []).length, 2, 'claimed in one place (and its own definition)');
  assert.match(t, /if \(payOpened\.has\(\(list\[S\.sel\] \|\| \{\}\)\.no\)\) \{ loadThumbs\(\); autoReadProofs\(\); loadHist\(list\[S\.sel\]\.no\); \}/);
  assert.match(t, /\/\^\[cr\]\$\/\.test\(k\) && full\(\) && !payOpened\.has\([^\n]*return selPay\(S\.sel\)/, 'C or R on one that is only shown opens it, nothing more');
});

test('Approvals: showing the first row asks the server nothing; only a tap opens it', () => {
  const a = src('approvals.js'), at = a.indexOf('function placeOpen()'), body = a.slice(at, a.indexOf('\n}\n', at));
  assert.ok(at > 0); assert.ok(!/run\(|opened\.add|adminApprovalOpen/.test(body), body);
  assert.match(body, /onclick = \(\) => toggle\(key\)/);
  assert.ok(!/\brun\(|\bfetch\(|roster\(/.test(src('beside.js')), 'the shared pane asks the server nothing');
});

test('the open contribution: so far, of the limit, who paid and who still owes; To do keeps both columns\' parts', () => {
  const h = openCallHtml({ id: 'L-0009', person: 'MADE UP', amount: 75, done: 60, liable: 200, owe: 140, due: new Date('2026-12-30') }, 15000);
  assert.match(h, /For the late Made Up/); assert.match(h, /R4,500/); assert.match(h, /R15,000/); assert.match(h, /width:30%/); assert.match(h, /60 of 200 paid · 140 still owe · due/);
  const c = twoCols({ above: 'A!', left: 'L!', side: 'S!', calls: 'C!' }); for (const x of ['A!', 'L!', 'S!', 'C!']) assert.ok(c.includes(x));
  assert.ok(!twoCols({ left: 'L', side: '' }).includes('Approvals and checks'), 'no empty card');
});

test('2.126.1: a window made narrower than 900 px hides every part the side menu added to the bar', () => {
  const at = (f) => readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8'), made = [...new Set([...at('sidemenu.js').matchAll(/(?:\bel\(|\.id = )'(sm-(?:head|sub|who|edge|btn))'/g)].map((m) => m[1]))];
  assert.strictEqual(made.length, 5); const rule = /@media \(max-width:899\.98px\)\{([^{}]*)\{display:none\}\}/.exec(at('wide.css'));
  assert.deepStrictEqual(rule && rule[1].split(',').sort(), made.map((id) => `#${id}`).sort());
});

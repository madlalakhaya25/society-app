// 2.95.1 (the owner, 26 Dec 2026): Back goes to the page the person came from, and its button says that page's name.
// The pure rules of web/admin/backnav.js and sheet.js, and how the two sites use them. The journeys themselves: tests/screens/nav.cjs.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { PAGE_NAMES, keyOf, pageName, backWords, kept } from '../../web/admin/backnav.js';
import { sheetNav } from '../../web/admin/sheet.js';

const src = (f) => fs.readFileSync(new URL(`../../web/${f}`, import.meta.url), 'utf8');
const OWNER = { owner: true, full: true, super: true };

test('every screen the admin site opens has a name for Back', () => {
  const app = src('admin/app.js'), nav = app.slice(app.indexOf('function navTo('), app.indexOf('function openEntry('));
  const views = [...nav.matchAll(/if \(v === '(\w+)'/g)].map((m) => m[1]).filter((v) => v !== 'switchsoc'); // it opens the site again
  assert.ok(views.length > 20);
  for (const v of views) assert.ok(PAGE_NAMES[v], `no name for ${v} in backnav.js PAGE_NAMES`);
});

test('the name is the page Back goes to, old screen names too; a page with no known name is just Back', () => {
  assert.strictEqual(pageName({ v: 'find' }, OWNER), 'Find');
  assert.strictEqual(pageName({ v: 'calls' }, OWNER), 'Money');
  assert.strictEqual(pageName({ v: 'todo', tab: 'payments' }, OWNER), 'Payments to Check');
  assert.strictEqual(pageName({ v: 'todo', tab: 'payments', a: ['P-0001'] }, OWNER), 'Payment P-0001', '2.126.0: one payment, before its history');
  assert.strictEqual(pageName({ v: 'todo', tab: 'second' }, OWNER), 'Approvals');
  assert.strictEqual(pageName({ v: 'othertasks' }, OWNER), 'Approvals');
  assert.strictEqual(pageName({ v: 'home' }, OWNER), 'To do');
  assert.strictEqual(pageName({ m: 'BP-0101' }, OWNER), 'BP-0101', 'a number, never a name');
  assert.strictEqual(pageName({ v: 'picture', a: ['prog', 'L-0007', 75] }, OWNER), 'Progress picture');
  assert.strictEqual(pageName({ v: 'close', a: ['L-0007'] }, OWNER), 'Close L-0007');
  assert.deepStrictEqual([pageName(null), pageName({ v: 'nosuch' }, OWNER), pageName({ v: 'picture' }, OWNER)], ['', '', '']);
  assert.deepStrictEqual([backWords('Find'), backWords('Money', true), backWords(''), backWords('', true)], ['Find', 'Back to Money', 'Back', 'Back']);
});

test('the same page has the same key, another tab, member or picture another', () => {
  assert.strictEqual(keyOf({ v: 'todo', d: 0 }), keyOf({ v: 'todo', d: 4, b: 'Find', p: 'x' }));
  const all = [{ v: 'todo' }, { v: 'todo', tab: 'payments' }, { m: 'BP-0101' }, { m: 'BP-0102' }, { v: 'picture', a: ['prog', 'L-0007', 75] }, { v: 'picture', a: ['thanks', 'L-0007'] }, { v: 'close', a: ['L-0007'] }];
  assert.strictEqual(new Set(all.map(keyOf)).size, all.length);
});

test('a refresh opens only an entry of ours', () => {
  assert.strictEqual(kept(null), null);
  assert.strictEqual(kept({ v: 'find' }), null, 'no number of steps');
  assert.strictEqual(kept({ d: 1 }), null, 'no page');
  assert.strictEqual(kept({ v: 'find', d: -1 }), null);
  assert.strictEqual(kept({ v: 'find', d: 2 }).v, 'find');
  assert.strictEqual(kept({ m: 'BP-0101', d: 1 }).m, 'BP-0101');
});

/** A stand-in for window.history; back() only moves (the browser fires popstate later: the test calls pop itself). */
function fakeHistory(list, at = list.length - 1) {
  const h = { list, at };
  h.pushState = (s) => { h.list = h.list.slice(0, h.at + 1).concat([s]); h.at += 1; };
  h.replaceState = (s) => { h.list[h.at] = s; };
  h.back = () => { h.at -= 1; };
  Object.defineProperty(h, 'state', { get: () => h.list[h.at] });
  return h;
}

test('something finished right after a sheet: the copy the sheet left is stepped off first', () => {
  const h = fakeHistory([{ v: 'calls' }, { v: 'close' }]), nav = sheetNav(h);
  let ran = 0;
  nav.settle(() => { ran += 1; }); assert.strictEqual(ran, 1, 'no sheet: at once');
  nav.opened(); nav.closed(); nav.settle(() => { ran += 1; });
  assert.deepStrictEqual([ran, h.state.v, h.at], [1, 'close', 1], 'on its way to the page itself');
  assert.strictEqual(nav.pop(), 'skip'); assert.strictEqual(ran, 2);
  assert.strictEqual(nav.pop(), '', 'the next Back is an ordinary one');
});

test('a refresh with a sheet open: its entry is a copy, which the next Back skips', () => {
  const h = fakeHistory([{ v: 'todo' }, { v: 'more' }, { v: 'more', sheet: 1 }]), nav = sheetNav(h);
  h.back(); assert.strictEqual(nav.pop(), 'skip'); assert.strictEqual(h.state.v, 'todo');
});

test('admin: every Back button is one step back, and coming back to an Approvals row never asks for its slip or bank line', () => {
  const app = src('admin/app.js'), ap = src('admin/approvals.js');
  assert.match(app, /if \(t\.classList\.contains\('back'\)\) return stepBack\(d\.go, d\.tab\);/);
  assert.match(src('admin/shell.js'), /nameBack\(\); \$\('app'\)\.focus\(\);/, 'its words are put right on every page');
  // That call is kept as "this admin opened it", which Confirm needs: only a tap on the row, or on "Show these on the rows", makes it.
  assert.strictEqual((ap.match(/adminApprovalOpen'/g) || []).length, 2);
  const fn = ap.slice(ap.indexOf('function openKept('), ap.indexOf('/** The members\' names on the rows'));
  assert.ok(fn.length > 100);
  assert.doesNotMatch(fn, /run\(|toggle\(|showInline\(|opened\.add/);
  assert.match(fn, /!opened\.has\(k\.key\)/, 'only while the server counts it as opened');
  // Nothing of a page is saved on the phone: search words can be a member's name.
  assert.doesNotMatch(src('admin/keepplace.js') + src('admin/backnav.js'), /localStorage|sessionStorage/);
});

test('both sites use the same keepplace.js, and keep it for offline', () => {
  assert.strictEqual(src('admin/keepplace.js'), src('member/keepplace.js'));
  assert.match(src('admin/sw.js'), /'backnav\.js', 'keepplace\.js'/);
  assert.match(src('member/sw.js'), /'keepplace\.js'/);
  // 2.98.0: every list that scrolls on its own beside the opened one says its name, so Back keeps its place.
  for (const f of ['todo', 'members', 'approvals', 'beside']) assert.match(src(`admin/${f}.js`), /data-scrolls=|dataset\.scrolls/, f);
  assert.match(src('member/keepplace.js'), /details:not\(\[data-fold\]\):not\(\.how\)/, 'Back never plays a how-to video (data)');
});

test('2.99.1: the browser\'s own scroll anchoring is off only while Back puts the page back', async () => {
  const el = (y = 0) => ({ style: { overflowAnchor: '' }, scrollTop: y }), html = el(), list = el(), on = {}, was = {};
  const fake = {
    window: { scrollY: 0, scrollTo: (_, y) => { fake.window.scrollY = y; }, addEventListener: (a, f) => { on[a] = f; }, removeEventListener: (a) => { delete on[a]; } },
    document: { documentElement: html }, CSS: { escape: (s) => s }, MutationObserver: class { observe() {} disconnect() {} },
  };
  for (const k of Object.keys(fake)) { was[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: fake[k], configurable: true, writable: true }); }
  try {
    const { putBack, stopPutBack } = await import('../../web/member/keepplace.js');
    const root = { querySelectorAll: () => [], querySelector: (q) => (q === '[data-scrolls="found"]' ? list : null) };
    const place = { y: 300, lists: [['found', 80]], open: [], fields: [], press: [] }, off = () => [html.style.overflowAnchor, list.style.overflowAnchor];
    const back = async (o) => { putBack(root, place, o); await null; assert.deepStrictEqual([off(), fake.window.scrollY, list.scrollTop], [['none', 'none'], 300, 80]); };
    for (const act of ['pointerdown', 'touchstart', 'wheel', 'keydown']) { await back(); on[act](); assert.deepStrictEqual([off(), Object.keys(on)], [['', ''], []], act); }
    await back(); stopPutBack(); assert.deepStrictEqual(off(), ['', ''], 'another page opened');
    await back(); await back(); stopPutBack(); assert.deepStrictEqual(off(), ['', ''], 'Back twice');
    await back({ ms: 5 }); await new Promise((r) => setTimeout(r, 30)); assert.deepStrictEqual(off(), ['', ''], 'the time is over');
  } finally { for (const k of Object.keys(was)) { if (was[k]) Object.defineProperty(globalThis, k, was[k]); else delete globalThis[k]; } }
  assert.doesNotMatch(src('member/theme.css') + src('admin/theme.css'), /overflow-anchor/, 'nowhere else');
});

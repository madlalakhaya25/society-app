// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.107.0 (WO-13), "Close a month" on Bank and app (web/admin/closemonth.js): what stands under the two sides, who gets which button, and
// that a line of a closed month has no button at all. All of it is invented.
import test from 'node:test';
import assert from 'node:assert';

// The pages read the browser when they load: a stand-in that answers anything, so the page's own HTML can be made here (each test file
// runs in a process of its own).
const BROWSER = ['location', 'localStorage', 'sessionStorage', 'document', 'window', 'history', 'navigator', 'addEventListener', 'matchMedia', 'getComputedStyle', 'MutationObserver'];
const timers = { setInterval: globalThis.setInterval, setTimeout: globalThis.setTimeout };
for (const k of Object.keys(timers)) globalThis[k] = (...a) => { const t = timers[k](...a); if (t.unref) t.unref(); return t; }; // the app's own timers do not keep the test open
const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? [][Symbol.iterator] : k === 'then' ? undefined : any()), apply: () => any(), construct: () => any(), set: () => true });
const store = { getItem: () => null, setItem() {}, removeItem() {} };
const STAND_IN = { localStorage: store, sessionStorage: store, location: { hash: '', search: '', pathname: '/', hostname: 'localhost', href: 'http://localhost/', origin: 'http://localhost' } };
for (const k of BROWSER) Object.defineProperty(globalThis, k, { value: STAND_IN[k] || any(), configurable: true, writable: true });
await import('../../web/admin/app.js'); // the pages import each other: the way the browser loads them
const { closeHtml, closedWords, shutHtml } = await import('../../web/admin/closemonth.js');
const { headHtml } = await import('../../web/admin/banknext.js'), { itemOf } = await import('../../web/admin/checklines.js');

const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const buttons = (h) => [...h.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);
const at = new Date('2026-12-02T09:20:00Z'), wait = { no: 'F-0001', kind: 'closeMonth', by: 'Admin <two>', at, mine: false, may: true, reason: '' };
const shut = { state: 'closed', why: '', may: true, wait: null, moved: false, alone: false, closed: { at, by: 'Admin one', askedBy: 'Admin two', sides: { bankMore: 3000, appMore: 0 } } };

test('ready: a super admin sees "Close this month"; another admin a line; too far apart says which two amounts must come down', () => {
  const open = { state: 'open', why: '', may: true, wait: null };
  assert.deepStrictEqual(buttons(closeHtml(open, { balanced: true, sup: true })), ['Close this month']);
  assert.strictEqual(text(closeHtml({ ...open, may: false }, { balanced: true })), 'A super admin can ask to close this month.');
  assert.strictEqual(text(closeHtml({ ...open, may: false, why: 'It cannot be closed yet: 1 change waits.' }, { balanced: true, sup: true })), 'It cannot be closed yet: 1 change waits.');
  assert.strictEqual(closeHtml(open, { balanced: false, sup: true }), '', 'the head says why');
  assert.strictEqual(closeHtml(undefined, { balanced: true, sup: true }), '', 'an older server');
  const head = (b, a, c) => text(headHtml({ bankMore: b, appMore: a }, 0, '', c));
  assert.match(head(30000, 7500), /Not balanced yet\. To close this month, R300 and R75 must each be R50 or less\./);
  assert.match(head(3000, 0), /Balanced\. Each side is R50 or less\./);
  assert.match(head(3000, 0, closedWords(shut)), /Balanced and closed on /);
});

test('waiting: the admin who may sees Approve; the one who asked sees no Approve, only that another must', () => {
  const c = { state: 'open', why: '', may: false, wait };
  assert.deepStrictEqual(buttons(closeHtml(c, { balanced: true })), ['Approve', 'Open Approvals']);
  assert.match(text(closeHtml(c, { balanced: true })), /^Waiting for a second admin to close it Asked by Admin &lt;two&gt;,/);
  const mine = closeHtml({ ...c, wait: { ...wait, mine: true, may: false } }, { balanced: true, sup: true });
  assert.deepStrictEqual(buttons(mine), ['Open Approvals']); assert.match(text(mine), /You asked.*A different full admin approves it\./);
  assert.match(text(closeHtml({ ...shut, wait: { ...wait, kind: 'reopenMonth', reason: 'invented <reason>.' } }, { balanced: true })), /Waiting for a second admin to re-open it .* Why: invented &lt;reason&gt;\./);
});

test('closed: who and when, "Re-open it" for a super admin only, a warning when it moved, and the quiet hint only when the server says so', () => {
  assert.deepStrictEqual(buttons(closeHtml(shut, { balanced: true, sup: true })), ['Re-open it']);
  assert.match(text(closeHtml(shut, { balanced: true })), /^Asked by Admin two, approved by Admin one\. At the close the bank had R30 more and the app had R0 more\./);
  assert.deepStrictEqual(buttons(closeHtml({ ...shut, may: false }, { balanced: true })), []);
  assert.match(text(closeHtml({ ...shut, moved: true }, { balanced: false })), /The two sides are not what they were at the close\./);
  const hint = closeHtml({ ...shut, alone: true }, { balanced: true, sup: true });
  assert.deepStrictEqual(buttons(hint), ['Re-open it', 'Open that setting']); assert.match(hint, /data-go="society" data-tab="alone"/);
  assert.doesNotMatch(hint, /beadsvg|beads/);
});

test('a line of a closed month says why it has no buttons; any other line says nothing', () => {
  assert.strictEqual(text(shutHtml({ shut: '1 Nov to 30 Nov 2026' })), 'No buttons here: 1 Nov to 30 Nov 2026 is closed. Re-open it first (two admins).');
  assert.deepStrictEqual([buttons(shutHtml({ shut: 'x' })), shutHtml({}), shutHtml(null)], [[], '', '']);
});

test('the nightly check: the month, then both pairs of amounts, never cut', () => {
  const it = itemOf('closed', { text: 'The month 3 Nov to 30 Nov was closed at R30.00 and R0.00; now it is R105.00 and R0.00.' }), all = JSON.stringify(it);
  for (const w of ['3 Nov to 30 Nov', 'R30.00 and R0.00', 'R105.00 and R0.00']) assert.ok(all.includes(w), `${w} in ${all}`);
});

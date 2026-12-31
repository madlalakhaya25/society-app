// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.124.0: on a laptop a member opens beside the list, so another one can be on the screen when an answer about the first comes in. It is never
// drawn in the other member's page (their warnings, their dot, the Extra Time form that would save for the wrong member). todomore.js is
// run as it is; only the parts of the page around it are stand-ins. Invented members.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ADMIN = path.resolve(import.meta.dirname, '../../web/admin'), url = (f) => pathToFileURL(path.join(ADMIN, f)).href;
const T = globalThis.LATE = { runs: [], answers: {}, why: 'Looked at it' };
const STAND_IN = {
  './shell.js': `const T = globalThis.LATE; export const run = (name, data) => { T.runs.push([name, data]); const a = T.answers[name]; return a instanceof Promise ? a.then((f) => f(data)) : Promise.resolve(a ? a(data) : {}); };
    export const toast = () => {}, loadExtras = () => {}, callRemindMsg = () => '', empty = () => '', twoStep = () => {}, pageCheck = () => true;`,
  './members.js': 'export const remindQueue = () => {};', './todoitems.js': 'export const askText = async () => globalThis.LATE.why;', './todo.js': 'export const renderTodo = () => {};', './apdone.js': 'export const noteDone = () => {};',
  './backend.js': 'export const db = {}, collection = () => {}, query = () => {}, where = () => {}, getDocs = async () => ({ docs: [{ id: "L-0907", data: () => ({ open: true, due: new Date(Date.now() + 864e5) }) }] });',
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'late-'));
const js = (code) => { const f = path.join(dir, `m${fs.readdirSync(dir).length}.mjs`); fs.writeFileSync(f, code); return pathToFileURL(f).href; };
// The page as the browser has it: one #app, and in it the section of the member who is open. An id finds what is on the page now.
let OPEN = null;
globalThis.document = { getElementById: (id) => (OPEN ? OPEN.at(id) : null), querySelector: () => null, querySelectorAll: () => [], addEventListener() {},
  createElement: () => ({ className: '', innerHTML: '', gone: new Set(), querySelectorAll(s) { return s === '[data-cfdismiss]' ? this.buttons || (this.buttons = ids(this.innerHTML).map((x) => ({ dataset: { cfdismiss: x } }))) : []; },
    querySelector(s) { const id = (s.match(/data-flag="([^"]+)"/) || [])[1], box = this; return { set outerHTML(v) { box.gone.add(id); } }; } }) };
const ids = (h) => [...h.matchAll(/data-flag="([^"]+)"/g)].map((x) => x[1]);
/** A member's page with the three places of More. */
function memberPage(bp) {
  const el = {}, sec = { bp, on: true, at: (id) => el[id] || null, querySelector: (s) => el[s.slice(1)] || null };
  const slot = () => ({ innerHTML: '', kids: [], get isConnected() { return sec.on; }, closest: () => sec, appendChild(x) { this.kids.push(x); },
    querySelectorAll(s) { return s === '[data-flag]' ? this.kids.flatMap((k) => ids(k.innerHTML).filter((x) => !k.gone.has(x))) : []; } });
  for (const id of ['m-more', 'm-warn', 'm-extra']) el[id] = slot();
  for (const [id, value] of [['xt-go', ''], ['xt-c', 'L-0907'], ['xt-d', '2'], ['xt-r', 'Paid on Friday']]) el[id] = { value };
  if (OPEN) OPEN.on = false; // the page before it is gone
  return (OPEN = sec);
}
const src = fs.readFileSync(ADMIN + '/todomore.js', 'utf8').replace(/from '(\.\/[\w]+\.js)'/g, (all, f) => `from ${JSON.stringify(STAND_IN[f] ? js(STAND_IN[f]) : url(f.slice(2)))}`);
const { memberMore } = await import(js(src)), { S } = await import(url('state.js'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
Object.assign(S, { me: { email: 'a@example.com', role: 'full' }, soc: {} });

const M = (bp) => ({ bp, status: 'active', calls: {} });
const flag = (id, bp) => ({ id, bp, status: 'open', kind: 'paid', label: 'May have paid', reason: `About ${bp}`, target: {} });
const wait = () => new Promise((r) => { setTimeout(r, 5); });
function answers(slow) {
  T.runs.length = 0; S.cflags = null;
  T.answers = { adminPayers: () => ({ payers: [], items: [] }), adminFlags: slow || (() => ({ flags: [] })), adminExtraTime: () => ({ settings: { on: true, maxDays: 3 }, asks: [], until: new Date() }), adminClaudeFlags: () => ({ flags: [flag('CF-1', 'BP-0901')] }) };
}

test('an answer about the first member that comes after a second one was opened is drawn nowhere', async () => {
  let give; answers(new Promise((r) => { give = r; }));
  const a = memberPage('BP-0901'), dots = [], first = memberMore('BP-0901', M('BP-0901'), a.at('m-more'), (n) => dots.push(n));
  const b = memberPage('BP-0902');
  give(() => ({ flags: [{ id: 'x', kind: 'late', bp: 'BP-0901' }] })); await first; await wait();
  for (const id of ['m-more', 'm-warn', 'm-extra']) { assert.strictEqual(b.at(id).innerHTML, '', id); assert.strictEqual(b.at(id).kids.length, 0, id); }
  assert.strictEqual(b.at('xt-go').onclick, undefined, 'and the second member\'s Extra Time button is not the first one\'s');
  assert.deepStrictEqual(dots, []);
});

test('Claude\'s flags that come late do not mark the second member; Extra Time saves for the member whose page it is', async () => {
  let give; answers(); T.answers.adminClaudeFlags = new Promise((r) => { give = r; });
  const a = memberPage('BP-0901'), dots = [];
  await memberMore('BP-0901', M('BP-0901'), a.at('m-more'), (n) => dots.push(n));
  assert.match(a.at('m-extra').innerHTML, /id="xt-go"/);
  a.at('xt-go').onclick(); await wait();
  assert.deepStrictEqual(T.runs.filter((r) => (r[1] || {}).op === 'ask').map((r) => [r[1].bp, r[1].callId]), [['BP-0901', 'L-0907']]);
  const b = memberPage('BP-0902');
  give(() => ({ flags: [flag('CF-1', 'BP-0901')] })); await wait();
  assert.deepStrictEqual([dots, b.at('m-warn').kids.length], [[], 0]);
});

test('the dot on More: there while a warning is open, gone when the last one is dismissed', async () => {
  answers(); T.answers.adminClaudeFlags = () => ({ flags: [flag('CF-1', 'BP-0901'), flag('CF-2', 'BP-0901')] });
  const a = memberPage('BP-0901'), dots = [];
  await memberMore('BP-0901', M('BP-0901'), a.at('m-more'), (n) => dots.push(n)); await wait();
  const [one, two] = a.at('m-warn').kids[0].querySelectorAll('[data-cfdismiss]');
  one.onclick(); await wait(); two.onclick(); await wait();
  assert.deepStrictEqual(dots, [2, 1, 0]);
  assert.match(fs.readFileSync(ADMIN + '/members.js', 'utf8'), /mine\('md-more'\)\.hidden = !\(n \|\| refundOpen \|\| !pOk \|\| !rOk\)/);
});

test('the member page itself: every late answer is tied to its own section, and a save never opens it again over another page', () => {
  const m = fs.readFileSync(ADMIN + '/members.js', 'utf8'), page = m.slice(m.indexOf('export async function memberView'), m.indexOf('/* ---------- download for Excel'));
  assert.match(page, /const wait = \$\('app'\)\.querySelector\('\.mpage'\);/); assert.match(page, /if \(!wait\.isConnected\) return;/);
  assert.match(page, /again = \(\) => \{ if \(page\.isConnected\) memberView\(bp\); \};/);
  assert.match(page, /const contrib = \(info\) => \{\s+if \(!page\.isConnected\) return;/);
  assert.strictEqual((page.slice(page.indexOf('again = () =>')).match(/memberView\(bp\)/g) || []).length, 1, 'only through again()');
  // What an answer is written in is this page's own place.
  assert.doesNotMatch(page, /\$\('(ln-out|al-out|m-owes-go|mr-c|md-more)'\)/);
  assert.match(m, /const res = \$\('fres'\), gone = \(\) => !res\.isConnected;/, 'and a list of Find that is not open any more');
});

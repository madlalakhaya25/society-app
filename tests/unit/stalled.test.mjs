// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.127.0: a call on a weak signal that gets no answer ends, instead of showing the loader for ever. A payment is then kept on the phone and sent
// again with the same number, so the real server saves it once. A change with no number of its own never says "try again". Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { callLimit, asksOnly } from '../../web/member/issues.js';
import { savedPays, savedPayAdd, savedPayDrop, savedPayTrouble } from '../../web/member/saved.js';
import { savesNothing } from '../../web/admin/popup.js';
import { onlyReads } from '../../web/admin/todowaves.js';
import { failKind } from '../../web/member/ui.js';
import { ACTION_NAMES, handle } from '../../supabase/functions/api/lib/app.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { signMemberToken } from '../../supabase/functions/api/lib/signin.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const APP = read('web/member/app.js');
const TRY = 'We could not reach the system. Please check your internet connection and try again.', LOOK = 'No answer came back, so we do not know if it was saved. Please look first before you do it again.';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() }; };
for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(globalThis, k, { value: mem(), configurable: true, writable: true });
globalThis.location = { hostname: 'localhost', search: '', hash: '', pathname: '/', href: 'http://localhost/' };
const web = await import('../../web/member/backend.js?stalled'), adm = await import('../../web/admin/backend.js?stalled');
adm.useReads((n, d) => savesNothing(n, d, onlyReads)); // as the admin site's shell.js does

/** The network: each call is given to net(fn, opts, go); go() is the real server's answer. */
let net = (fn, opts, go) => go(), asked = [], stopped = 0, serving = 0; // serving: calls the real server still works on
globalThis.fetch = (url, opts = {}) => {
  const fn = JSON.parse(opts.body || '{}').fn;
  if (fn === 'clientIssue') return Promise.resolve(new Response('{}'));
  asked.push(fn); if (opts.signal) opts.signal.addEventListener('abort', () => { stopped += 1; });
  return net(fn, opts, () => { serving += 1; return handle(new Request('http://127.0.0.1:54321/functions/v1/api', { method: 'POST', headers: opts.headers, body: opts.body })).finally(() => { serving -= 1; }); });
};
const never = () => new Promise(() => {});
/** An answer that starts and then stops coming. */
const half = () => ({ status: 200, ok: true, json: never });
const tick = async (n = 60) => { for (let i = 0; i < n; i++) await new Promise((ok) => setImmediate(ok)); };
/** Waits for what must happen, however busy the computer is (2.127.1: a fixed number of turns was too few on a loaded one), at most 20 seconds. */
const until = async (done) => { for (const t0 = Date.now(); !done() && Date.now() - t0 < 20e3;) await tick(1); };
/** Runs f with the clock stopped, then moves it on: returns how the call ended, or null while it still waits. */
async function after(t, f, ms) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let end = null; const n = asked.length; f().then((v) => { end = { v }; }, (e) => { end = { e }; });
  await until(() => asked.length > n && !serving); await tick(); t.mock.timers.tick(ms - 1); await tick(); const before = end;
  t.mock.timers.tick(1); await until(() => end); t.mock.timers.reset();
  return { before, end };
}
test.beforeEach(() => { net = (fn, opts, go) => go(); asked = []; stopped = 0; localStorage.clear(); sessionStorage.clear(); });

test('a stalled call ends, whether nothing came or the answer stopped half way, as no connection and as a timeout', async (t) => {
  for (const [name, stall] of [['nothing came', never], ['half an answer', () => Promise.resolve(half())]]) {
    net = stall; asked = []; stopped = 0;
    const { before, end } = await after(t, () => web.getDoc({ path: 'societies/demo' }), 30e3);
    assert.strictEqual(before, null, `${name}: not before its time`);
    assert.deepStrictEqual([end.e.message, end.e.network, end.e.timeout, asked.length, stopped], [TRY, true, true, 1, 1], name);
    assert.strictEqual(failKind(end.e, true), 'weak', 'a page that could not load shows its card with Try again');
  }
});

test('an answer that comes in time is as before, and so is a connection that drops at once', async () => {
  net = async () => new Response(JSON.stringify({ result: { ok: 1 } })); assert.deepStrictEqual(await web.call('helpInfo', {}), { ok: 1 }); assert.strictEqual(stopped, 0);
  net = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(web.call('memberSetId', {}), (e) => e.message === TRY && e.network === true && !e.timeout);
  net = async () => new Response('<html>gateway</html>', { status: 502 });
  await assert.rejects(web.call('memberSetId', {}), (e) => e.status === 502 && e.network === true, 'a page that is not ours is still our side, not a timeout');
});

test('a change with no number of its own never says it failed or to try again; with a number, or a read, it may be tried again', async (t) => {
  const says = async (site, fn, data, ms = callLimit(fn, data)) => (await after(t, () => site.call(fn, data), ms)).end.e.message;
  net = never;
  for (const [fn, d] of [['memberSaveFamily', { people: [] }], ['memberChoose', { choice: 'stay' }], ['memberBoost', { op: 'give' }]]) assert.strictEqual(await says(web, fn, d), LOOK, fn);
  assert.strictEqual(await says(web, 'submitRequest', { rid: 'abcdefgh1' }), TRY, 'the server knows this one by its number');
  assert.strictEqual(await says(web, 'memberSignIn', {}, 30e3), TRY);
  assert.strictEqual(await says(adm, 'adminDecidePayment', { no: 'P-9001' }), LOOK);
  assert.strictEqual(await says(adm, 'adminRoster', { op: 'find' }, 30e3), TRY);
  // The answer had begun, so the server did get it, and then the connection dropped.
  net = async () => ({ status: 200, ok: true, json: async () => { throw new TypeError('network error'); } });
  await assert.rejects(web.call('memberChoose', { choice: 'stay' }), (e) => e.message === LOOK && e.network === true);
  const back = read('web/member/backend.js');
  for (const code of ['zu', 'xh', 'st', 'tn']) { const d = (await import(`../../web/member/lang/${code}.js`)).default; for (const m of [TRY, LOOK]) { assert.ok(d[m], `${code}: ${m}`); assert.ok(back.includes(m)); } }
});

test('how long: 30 seconds to read, 90 to save, more for a big file, and longer than the server itself may take for the calls that save many records', () => {
  assert.strictEqual(callLimit('read', {}, { saves: false }), 30e3);
  assert.strictEqual(callLimit('memberChoose', {}), 90e3);
  assert.strictEqual(callLimit('submitPayment', {}, { size: 400e3 }), 90e3, 'a slip made smaller on the phone');
  assert.ok(callLimit('submitRequest', {}, { size: 8 * 1024 * 1024 * 4 / 3 }) > 500e3, 'a big certificate still gets through at 20 KB a second');
  for (const fn of ['adminUpdateRequest', 'adminApprovalsDecide', 'adminSaveStatement']) assert.ok(callLimit(fn, {}) > 150e3, fn);
  assert.ok(callLimit('adminMoneyCheck', { run: true }) > 150e3); assert.strictEqual(callLimit('adminMoneyCheck', {}, { saves: false }), 30e3);
  const names = (read('web/member/issues.js').match(/const (?:SAVES_MANY|LOOKS) = new Set\(\[([\s\S]*?)\]\)/g) || []).join('').match(/'\w+'/g).map((x) => x.slice(1, -1));
  for (const n of names) assert.ok(ACTION_NAMES.includes(n), `${n} is not a call any more: take it off the list`);
  assert.ok(asksOnly('memberSignIn') && !asksOnly('submitPayment') && !asksOnly('memberLinkSignIn'), 'a one-time link works once, so nobody is told to try it again');
  assert.match(read('web/admin/shell.js'), /^useReads\(\(name, data\) => savesNothing\(name, data, onlyReads\)\);/m);
});

test('an admin signed in with Google on a stalled signal stays signed in', async (t) => {
  const s = JSON.stringify({ access: 'x', refresh: 'y', exp: Date.now() - 1, email: 'a@example.com' }); localStorage.setItem('adminSession', s);
  net = never;
  const { end } = await after(t, () => adm.call('adminRoster', { op: 'summary' }), 30e3);
  assert.deepStrictEqual([end.e.message, end.e.network, localStorage.getItem('adminSession')], [TRY, true, s]);
});

/* ---------- a payment, from Pay to the real server ---------- */
const SID = 'demo', S = `societies/${SID}`, BP = 'BP-9001';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
/** The page's own outbox code (kept on the phone, sent again), talking to the real server through the page's own backend.js. */
function outbox() {
  const src = APP.slice(APP.indexOf("const OUTBOX = 'bp-outbox';"), APP.indexOf("window.addEventListener('online'"));
  const el = () => ({ textContent: '', classList: { toggle() {}, contains: () => true }, scrollIntoView() {} }), els = {}, $ = (id) => (els[id] = els[id] || el());
  const make = new Function('$', 't', 'call', 'member', 'navigator', 'savedPays', 'savedPayAdd', 'savedPayDrop', 'savedPayTrouble', 'renderAcct', 'quietHere',
    `let ME = { bp: '${BP}' }, SENT = {}, SENDING = false; const document = { activeElement: null }, pageNow = () => 'home', pageOf = (bp) => ME.bp === bp, leaveMember = () => {}, savedHelpLost = () => null;\n${src}\nreturn { outboxSave, outboxSend };`);
  return { els, ...make($, (s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]), web.call, web.member, { onLine: true }, savedPays, savedPayAdd, savedPayDrop, savedPayTrouble, () => {}, () => false) };
}
test('a payment whose answer never came is kept on the phone and sent again with its number: the server has it once', async (t) => {
  env.secret = async () => 'unit-test-secret'; env.files = { upload: async () => {}, save: async () => {}, put: async () => {}, remove: async () => {} };
  const docs = { [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' }, [`${S}/private/counters`]: { payment: 9000 },
    [`${S}/calls/L-9001`]: { id: 'L-9001', open: true, amount: 75, person: 'Made Up', openedAt: new Date(Date.now() - 864e5), due: new Date(Date.now() + 4 * 864e5) },
    [`${S}/members/${BP}`]: { bp: BP, name: 'Made', surname: 'Up', status: 'active', regFee: { status: 'paid' }, popia: { version: '1' }, cv: 0, joinedAt: new Date('2026-01-01') } };
  env.db = memDb(docs);
  web.member.set(await signMemberToken({ role: 'member', sid: SID, bp: BP, cv: 0 }, Date.now(), false));
  const pays = () => Object.keys(docs).filter((p) => p.startsWith(`${S}/payments/`));
  const data = { rid: 'k3v9x0aa1madeup', amount: 75, paidOn: new Date().toISOString().slice(0, 10), method: 'EFT', file: { type: 'image/png', data: PNG } };
  // The server saved it, and its answer never reached the phone.
  net = (fn, opts, go) => { go(); return never(); };
  const { end } = await after(t, () => web.call('submitPayment', data), 90e3);
  assert.deepStrictEqual([end.e.message, end.e.network, pays().length], [TRY, true, 1], 'what Pay keeps a payment for (app.js: !e.network || !outboxSave)');
  assert.match(APP, /catch \(e\) \{\s*\/\/[^\n]*\n\s*if \(!e\.network \|\| !outboxSave\(data, meant, bp\)\) throw e;/);
  const box = outbox(); assert.ok(box.outboxSave(data, 0, BP));
  // Opened again, still no signal: it stays, and the sending does not hang for ever.
  net = never; const again = await after(t, () => box.outboxSend(), 90e3);
  assert.ok(again.end && !again.end.e); assert.strictEqual(savedPays(localStorage.getItem('bp-outbox')).length, 1);
  // Signal is back: the first answer comes again, nothing is saved a second time.
  net = (fn, opts, go) => go(); await box.outboxSend();
  assert.deepStrictEqual([pays().length, savedPays(localStorage.getItem('bp-outbox')).length], [1, 0]);
  assert.match(box.els.outbox.textContent, /^Your saved payment was sent: P-\d+\.$/);
});

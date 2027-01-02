// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.127.0: the admin sign-in remembers the name and the "This is my own phone" tick after a good PIN sign-in. Never the PIN, never on a shared phone.
// The page's own functions, cut from app.js, with a made-up page and phone.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../../web/admin/app.js', import.meta.url), 'utf8');
const src = app.slice(app.indexOf("const OWN_KEY = "), app.indexOf('async function activate() {'));
const tick = () => new Promise((r) => setImmediate(r));

/** Opens the sign-in on a phone (kept: what is saved on it). names: who is an admin now. */
async function open(kept, { names = ['Admin A', 'Admin B'], sid = 'demo', bad = false, broken = false } = {}) {
  const els = {}, $ = (id) => (els[id] ||= { value: '', checked: false, textContent: '', focus() { els.focused = id; } }), sent = [];
  const localStorage = broken ? { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } }
    : { getItem: (k) => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = String(v); }, removeItem: (k) => { delete kept[k]; } };
  const admin = { names: async () => names, signInWithPin: async (...a) => { sent.push(a); if (bad) throw new Error('Wrong PIN.'); els.lname = els.ltrust = undefined; } };
  const env = { $, localStorage, admin, S: { sid }, esc: String, view: () => {}, bandSvg: () => '', busy: () => {}, clearPops: () => {}, AGAIN: null, KEEP: [], document: { body: { classList: { remove() {} } } }, isLocal: false };
  new Function(...Object.keys(env), `${src}\nloginView();`)(...Object.values(env));
  await tick();
  return { els, sent, go: async (name, pin, own) => { if (name !== null) $('lname').value = name; $('lpin').value = pin; if (own !== undefined) $('ltrust').checked = own; $('lpingo').onclick(); await tick(); } };
}

test('own phone: the name and the tick are there next time, with the cursor on the PIN; the PIN is never kept', async () => {
  const kept = {}, first = await open(kept);
  assert.deepStrictEqual([first.els.lname.value, first.els.ltrust.checked, first.els.focused], ['', false, undefined], 'a new phone: as before');
  await first.go('Admin B', '739154', true);
  assert.deepStrictEqual(kept, { 'admin-own': '{"sid":"demo","name":"Admin B"}' }); assert.ok(!JSON.stringify(kept).includes('739154'));
  const next = await open(kept);
  assert.deepStrictEqual([next.els.lname.value, next.els.ltrust.checked, next.els.focused], ['Admin B', true, 'lpin']);
  await next.go(null, '739154');
  assert.deepStrictEqual(next.sent, [['demo', 'Admin B', '739154', true]]);
});

test('not ticked (a shared phone), or unticked: nothing is kept, so the next admin chooses their own name', async () => {
  const kept = {}; await (await open(kept)).go('Admin A', '739154', false);
  assert.deepStrictEqual(kept, {});
  const own = { 'admin-own': '{"sid":"demo","name":"Admin A"}' }; await (await open(own)).go(null, '739154', false);
  assert.deepStrictEqual(own, {}, 'the untick is remembered');
  assert.strictEqual((await open(own)).els.ltrust.checked, false);
});

test('a wrong PIN changes nothing; a name that is gone, another society or a broken note chooses nothing', async () => {
  const kept = {}; await (await open(kept, { bad: true })).go('Admin A', '111111', true); assert.deepStrictEqual(kept, {});
  const own = () => ({ 'admin-own': '{"sid":"demo","name":"Admin Gone"}' });
  const gone = await open(own()); assert.deepStrictEqual([gone.els.lname.value, gone.els.focused], ['', undefined]);
  for (const p of [await open(own(), { sid: 'other', names: ['Admin Gone'] }), await open({ 'admin-own': '{bad' }), await open({}, { broken: true })]) assert.deepStrictEqual([p.els.lname.value, p.els.ltrust.checked], ['', false]);
});

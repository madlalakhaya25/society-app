// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.99.1: Pay that could not load shows only the card with Try again, and a payment begun is never cleared by it. The page's own code
// (app.js) with a made-up page and account. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../web/member/${p}`, import.meta.url), 'utf8');
const APP = read('app.js'), HTML = read('index.html');
const DRAW = 'read = true; payReady(true);\n', END = '    payGo(1, false); PAY_READ = ME.bp;\n';

/** renderPay and the code above it, without the part that draws the steps (between DRAW and END). */
function page() {
  const from = APP.indexOf("let PAY_READ = ''"), a = APP.indexOf(DRAW, from) + DRAW.length, b = APP.indexOf(END, a), to = APP.indexOf('\n}\n', b) + 3;
  assert.ok(from > 0 && a > from && b > a && to > b);
  const p = { form: { amt: '', at: 1 }, file: {}, card: null, reads: [], els: {}, ME: { bp: 'BP-0001' }, hash: '' };
  const el = () => { const c = new Set(); return { innerHTML: '', textContent: '', classList: { add: (x) => c.add(x), contains: (x) => c.has(x), toggle: (x, on) => (on ? c.add(x) : c.delete(x)) } }; };
  const $ = (id) => (p.els[id] = p.els[id] || el());
  p.shown = () => !$('pay-body').classList.contains('hide');
  const loadAcct = () => new Promise((ok, no) => { p.reads.push({ ok, no: () => no(Object.assign(new Error('x'), { network: true })) }); });
  const src = APP.slice(from, a) + "    $('pay-amt'); p.form.amt = '140';\n" + APP.slice(b, to);
  const make = new Function('p', '$', 'loadAcct', 'PICK', 'failBox', `let PAY_ONLY_HELP, PAY_AT = 1; const PICK_VIA = {}, SHARED = null, document = { querySelectorAll: () => [] };
    const clearPick = () => { delete PICK.pay; }, outboxNote = () => {}, payBigAsk = () => {}, kindReset = () => {}, usePick = () => {}, payDraw = () => {}, t = (s) => s, history = {}, location = {};
    const paySaid = () => p.form.amt, busy = (on) => { p.busy = (p.busy || 0) + (on ? 1 : -1); };
    const payGo = (n) => { PAY_AT = n; p.form.at = n; };
    ${src.replace(/\bME\b/g, 'p.ME')}
    return { renderPay, payGo };`);
  // Each card replaces the one before; an empty #pay-fail means it is gone.
  Object.assign(p, { api: make(p, $, loadAcct, p.file, (box, e, again) => { box.innerHTML = 'card'; p.card = again; }), cardOn: () => $('pay-fail').innerHTML === 'card', $ });
  p.open = async (good) => { const r = p.api.renderPay(); await p.answer(good); return r; };
  p.again = async (good) => { const r = p.card(); await p.answer(good); return r; };
  p.answer = async (good, n = p.reads.length - 1) => { const r = p.reads[n]; if (good) r.ok(); else r.no(); await new Promise((x) => setTimeout(x)); };
  return p;
}

test('Pay that could not load shows only the card; Try again opens step 1', async () => {
  const p = page();
  p.api.renderPay(); assert.strictEqual(p.shown(), false, 'not before it is read');
  await p.answer(false); assert.deepStrictEqual([p.cardOn(), p.shown(), p.$('pay-hold').classList.contains('hide')], [true, false, true]);
  await p.again(false); assert.deepStrictEqual([p.cardOn(), p.shown()], [true, false]);
  await p.again(true); assert.deepStrictEqual([p.cardOn(), p.shown(), p.form.at, p.form.amt, p.busy], [false, true, 1, '140', 0]);
});

test('Pay loaded before keeps its steps with no signal, and Try again never clears a payment begun', async () => {
  const p = page();
  await p.open(true); await p.open(false);
  assert.deepStrictEqual([p.cardOn(), p.shown(), p.form.at], [true, true, 1], 'the card, and the steps from the first');
  await p.again(false); assert.deepStrictEqual([p.cardOn(), p.shown()], [true, true]);
  for (const begin of [() => { p.form.amt = '75'; }, () => { p.file.pay = 'slip'; }, () => p.api.payGo(2)]) {
    begin(); const was = JSON.stringify([p.form, p.file]);
    await p.again(false); assert.deepStrictEqual([p.cardOn(), JSON.stringify([p.form, p.file])], [true, was]);
    await p.again(true); assert.deepStrictEqual([p.cardOn(), p.shown(), JSON.stringify([p.form, p.file])], [false, true, was]);
    p.api.payGo(1); await p.open(false);
  }
  await p.again(true); assert.deepStrictEqual([p.cardOn(), p.form.amt], [false, '140'], 'nothing begun: read and drawn again, as usual');
  assert.strictEqual(p.busy, 0);
});

test('another member on this phone never sees the one before', async () => {
  const p = page();
  await p.open(true); p.ME = { bp: 'BP-0002' };
  await p.open(false); assert.deepStrictEqual([p.cardOn(), p.shown()], [true, false]);
});

test('a slow read that ends after a newer one changes nothing', async () => {
  for (const late of [true, false]) {
    const p = page();
    p.api.renderPay(); await p.open(true); p.form.amt = '75'; p.api.payGo(2);
    await p.answer(late, 0); assert.deepStrictEqual([p.cardOn(), p.shown(), p.form.amt, p.form.at, p.busy], [false, true, '75', 2, 0]);
  }
});

test('the card is outside what is hidden, and nothing else shows the steps', () => {
  const pay = HTML.slice(HTML.indexOf('id="v-pay"'), HTML.indexOf('</section>', HTML.indexOf('id="v-pay"')));
  assert.ok(pay.indexOf('id="pay-fail"') < pay.indexOf('id="pay-body"') && pay.indexOf('id="pay-hold"') < pay.indexOf('id="pay-body"'));
  for (const id of ['pay-none', 'pay-uptodate', 'pay-steps', 'pay-next1', 'pay-mine']) assert.ok(pay.indexOf(`id="${id}"`) > pay.indexOf('id="pay-body"'), id);
  assert.strictEqual((APP.match(/\$\('pay-body'\)\.classList\.(?:toggle|remove)/g) || []).length, 1);
  // The buddy's page and the pay link's page: closed until they are read.
  for (const id of ['bud', 'pl']) {
    assert.match(HTML, new RegExp(`<div id="${id}-fail"></div>\\s*<div id="${id}-body" class="hide">`));
    assert.match(APP, new RegExp(`'${id}-fail', bad\\); if \\(!o\\) return;[\\s\\S]{0,900}\\$\\('${id}-body'\\)\\.classList\\.remove\\('hide'\\)`));
  }
});

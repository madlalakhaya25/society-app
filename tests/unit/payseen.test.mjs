// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.126.0, Payments to Check: a decision belongs to a payment's NUMBER and the AMOUNT the admin saw, never to a place in the list. The page's
// own files are run as they are (todo.js, todoitems.js, paycheck.js, payone.js, payhist.js, rejectmany.js) on a small page (minidom.mjs);
// only the server, the phone's slip reader and the way between pages (shell.js, backend.js, app.js, popup.js) are stand-ins. Made-up payments.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { miniPage } from './minidom.mjs';

const ADMIN = path.resolve(import.meta.dirname, '../../web/admin'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'payseen-'));
test.after(() => { fs.rmSync(dir, { recursive: true, force: true }); });
const T = globalThis.PAYSEEN = { runs: [], toasts: [], answers: {}, docs: [], read: null, every: [] };
const doc = miniPage();
let wideNow = false;
globalThis.matchMedia = () => ({ get matches() { return wideNow; }, addEventListener() {} });
// No clock runs by itself: the 30 seconds are asked for by name, and nothing keeps this file running at its end.
globalThis.setInterval = (f, ms) => { if (ms === 30000) { T.every.push(f); return 0; } return 0; };

fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
for (const f of fs.readdirSync(ADMIN).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(ADMIN, f), path.join(dir, f));
/** A stand-in with every name the real file gives: the ones in own, and for the rest a function that does nothing. */
const standIn = (f, own = '') => {
  const src = fs.readFileSync(path.join(ADMIN, f), 'utf8'), names = new Set([...src.matchAll(/^export (?:async )?(?:function|const|let) (\w+)/gm)].map((m) => m[1]).concat([...src.matchAll(/^export \{([^}]*)\};/gm)].flatMap((m) => m[1].split(',').map((x) => x.trim()))));
  const has = new Set([...own.matchAll(/export (?:const|async function|function|let) (\w+)/g)].map((m) => m[1]));
  fs.writeFileSync(path.join(dir, f), `${own}\n${[...names].filter((n) => n && !has.has(n)).map((n) => `export const ${n} = () => '';`).join('\n')}`);
};
standIn('backend.js', 'export const VERSION = "test"; export const admin = { onChange() {} }; export const db = {}; export const getDocs = async () => ({ docs: globalThis.PAYSEEN.docs.map((d) => ({ data: () => ({ ...d }) })) }); export const query = (x) => x;');
// The real one too, for its button (10b): without measuring where it goes, as this page has no layout.
fs.writeFileSync(path.join(dir, 'popup_own.js'), fs.readFileSync(path.join(ADMIN, 'popup.js'), 'utf8').replace('down = true; watch(); place();', ''));
standIn('popup.js', 'export const TWO_ADMIN = /a different admin must/i; export const undoPop = (m) => { globalThis.PAYSEEN.undo = m; }; export const dropPop = (id) => { const t = globalThis.PAYSEEN.toasts[id - 1]; if (t) t[2].dropped = true; }; export const dropAct = (id) => { globalThis.PAYSEEN.toasts[id - 1][2].gone = true; };');
standIn('app.js', 'import { payShow } from "./todo.js"; export const payHere = (a, how) => payShow(a, how); export const payEnd = () => payShow([]); export const openPayment = (no) => { globalThis.PAYSEEN.opened = no; payShow([no]); };');
standIn('shell.js', `import { S } from './state.js'; const T = globalThis.PAYSEEN;
  export const run = (name, data) => { T.runs.push([name, data]); const a = T.answers[name]; return new Promise((ok, no) => { Promise.resolve(typeof a === 'function' ? a(data) : a || {}).then(ok, no); }); };
  export const runBg = (name, data, ok) => { run(name, data).then(ok || (() => {}), () => {}); };
  export const toast = (m, kind, o) => { T.toasts.push([String((m && m.message) || m), kind || '', o || {}]); return T.toasts.length; };
  export const slips = { bytes: async (f) => { if (T.bytes) await T.bytes(f); return f; }, picture: async () => '', shut() {} };
  export const sameSlipMsg = (no, r) => (r && r.same ? 'Same slip as ' + r.same : '');
  export const stillHere = () => () => true; export const pageCheck = () => true;
  export const collectedNow = () => ({ n: 200, amount: 15000 }); export const kv = (rows) => rows.map(([k, v]) => '<p>' + k + ': ' + v + '</p>').join('');
  export async function loadTodo() {
    if (S.inflight) await S.inflight.catch(() => {});
    if (T.reading) await T.reading();
    S.todo = { payments: structuredClone(T.docs), approvals: structuredClone(T.approvals || []), requests: structuredClone(T.requests || []), phone: structuredClone(T.phone || []), codes: [], credits: [], copies: [], doubles: structuredClone(T.doubles || []) }; S.todoNew = null;
    for (const x of S.todo.payments) { const r = (S.slipReads || {})[x.no]; if (r && r.file === x.file) { x.read = r.read; x.autoTried = true; } }
    return S.todo;
  }`);
fs.renameSync(path.join(dir, 'proofread.js'), path.join(dir, 'proofread_own.js'));
fs.writeFileSync(path.join(dir, 'proofread.js'), 'export * from "./proofread_own.js"; export const readProof = (f) => globalThis.PAYSEEN.read(f);');
const at = (f) => import(pathToFileURL(path.join(dir, f)).href);
const { S } = await at('state.js'), todo = await at('todo.js'), items = await at('todoitems.js'), pc = await at('paycheck.js');
const every = T.every[0];

const ME = 'me@example.com';
const P = (no, amount = 75, more = {}) => ({ no, bp: 'BP-0042', member: `Made Up ${no}`, amount, items: ['L-0001'], paidOn: '2026-11-25', receivedAt: `2026-11-25T0${no.slice(-1)}:12:00Z`, method: 'EFT', recordedBy: '', status: 'to-check', file: `slips/${no}.jpg`, proofRead: { amounts: [amount], dates: ['2026-11-25'], times: [], ref: '' }, ...more });
const wait = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });
const later = () => { let go; const p = new Promise((r) => { go = r; }); return [p, go]; };
const $ = (id) => doc.getElementById(id), one = (s) => doc.querySelector(s);
const sent = () => T.runs.filter(([n]) => n === 'adminDecidePayment').map(([, d]) => d);
const said = () => T.toasts.map((t) => t[0]).join('\n');
/** The page with these payments; open: the one that is open (a tap on a laptop). hist: the answer of the payment history. */
async function page(docs, { open = '', wide = false, hist = () => ({ warnings: [], payments: [], credits: [] }) } = {}) {
  await todo.flushUndo(); await S.inflight; await wait();
  wideNow = wide; doc.body.innerHTML = '<div id="app"></div>'; doc.activeElement = doc.body;
  Object.assign(T, { docs, runs: [], toasts: [], undo: null, bytes: null, reading: null, approvals: [], doubles: [], requests: [], phone: [], opened: '', read: async () => ({ amounts: [], dates: [], refs: [], times: [] }),
    answers: { adminPayHistory: (d) => (d.nos ? { counts: {}, lines: {} } : hist(d)), adminChecking: { mine: true, until: new Date(Date.now() + 6e5) } } });
  Object.assign(S, { me: { email: ME, name: 'Me', role: 'full' }, soc: { levy: 75 }, cur: 'todo', tab: 'payments', hist: {}, payWarn: {}, slipReads: {}, paySeen: null, inflight: null, mine: {}, was: null, payOpen: [], payOrder: [], admins: null });
  $('app').innerHTML = '<section class="pays"><div id="payhead"></div><div id="todolist"></div><div id="todopost"></div></section>';
  const shell = await at('shell.js'); await shell.loadTodo();
  todo.renderTodo();
  if (open) { if (wide) todo.selPay(0, open); else todo.payShow([open]); }
  await wait(5);
}
const slide = () => one('.pact .swipe'), shownNo = () => (one('.card.pay') || { dataset: {} }).dataset.no;
const press = (key, more) => doc.fire(doc.activeElement, 'keydown', { key, ...more });
const drag = (el, between = async () => {}) => (async () => { doc.fire(el.querySelector('.swk'), 'pointerdown', { clientX: 0 }); doc.fire(doc.body, 'pointermove', { clientX: 60 }); await between(); doc.fire(doc.body, 'pointermove', { clientX: 400 }); doc.fire(doc.body, 'pointerup'); })();

test('1. a key that is held or pressed again decides one payment only; the focus goes to the next one\'s heading, never to its slide', async () => {
  for (const wide of [false, true]) {
    await page([P('P-0001'), P('P-0002', 150), P('P-0003', 200)], { wide });
    // On a laptop all three were opened before, so the next one stands there with its own slide.
    if (wide) for (const no of ['P-0002', 'P-0003', 'P-0001']) { todo.selPay(0, no); await wait(2); } else { todo.payShow(['P-0001']); await wait(5); }
    slide().focus(); press('Enter'); await wait(5);
    assert.strictEqual(shownNo(), 'P-0002', 'the next one is there');
    assert.match(doc.activeElement.tagName, wide ? /^H2$/ : /^H1$/, `${wide ? 'a laptop' : 'a phone'}: its heading has the focus`);
    for (const key of ['Enter', ' ', 'c', 'C']) press(key, { repeat: true });
    if (slide()) { slide().focus(); press('Enter', { repeat: true }); press(' ', { repeat: true }); press('c', { repeat: true }); }
    await wait(5);
    assert.deepStrictEqual([shownNo(), S.todo.payments.length, T.undo], ['P-0002', 2, 'Confirming P-0001'], 'still the first one, with its time to undo');
    todo.flushUndo(); await S.inflight;
    assert.deepStrictEqual(sent().map((d) => [d.no, d.decision, d.sawAmount]), [['P-0001', 'confirmed', 75]]);
  }
});

test('1b. the page drawn again keeps the focus on the slide of the same payment, never of another one in its place', async () => {
  await page([P('P-0001'), P('P-0002', 150)], { open: 'P-0001' });
  slide().focus(); todo.renderTodo(); assert.ok(doc.activeElement === slide(), 'the same payment');
  S.payOpen = ['P-0002']; todo.renderTodo(); await wait(5);
  assert.strictEqual(shownNo(), 'P-0002'); assert.ok(doc.activeElement !== slide()); assert.ok(!doc.activeElement.closest || !doc.activeElement.closest('.pact'));
});

test('2. a slip read late is kept for its own payment: the next one keeps its comparison, its warnings and its slide', async () => {
  await page([P('P-0001', 75, { proofRead: null }), P('P-0002', 150, { checks: 'Paid late, look at this note' })]);
  const [slow, go] = later(); T.bytes = (f) => (f.includes('P-0001') ? slow : null);
  T.read = async () => ({ amounts: [75], dates: ['2026-11-25'], refs: [], times: [] }); T.answers.adminSaveProofFacts = { flags: ['Saved by editing software'] };
  todo.payShow(['P-0001']); await wait(5); todo.payShow(['P-0002']); await wait(5);
  const before = [one('.pcmpr').innerHTML, one('.pwall').textContent];
  go(); await wait(10);
  assert.deepStrictEqual([one('.pcmpr').innerHTML, one('.pwall').textContent], before, 'nothing of the first slip on the second payment');
  assert.match(one('.pwall').textContent, /Paid late/); assert.strictEqual(slide().dataset.no, 'P-0002');
  todo.payShow(['P-0001']); await wait(5);
  assert.match(one('.pcmpr').textContent, /Same/); assert.match(one('.pwall').textContent, /editing software/, 'the first one has its own reading and note');
});

test('2b. the same for a list that was read again meanwhile, a cash deposit answer, Robot, Read This and the history', async () => {
  await page([P('P-0001', 75, { proofRead: null }), P('P-0002', 150)]);
  let [slow, go] = later(); T.bytes = () => slow; T.read = async () => ({ amounts: [75], dates: ['2026-11-25'], refs: [], times: [] });
  todo.payShow(['P-0001']); await wait(5);
  await (await at('shell.js')).loadTodo(); // new objects for the same payments
  go(); await wait(10);
  assert.deepStrictEqual(S.todo.payments[0].read.amounts, [75], 'the reading is on the payment as it is now'); assert.match(one('.pcmpr').textContent, /Same/);
  // Another slip was put on it while the first one was being read: what the first one said is not shown beside the new one.
  await page([P('P-0001', 75, { proofRead: null }), P('P-0002', 150)]); [slow, go] = later(); let first = true; T.bytes = () => (first ? slow : new Promise(() => {}));
  todo.payShow(['P-0001']); await wait(5); first = false;
  T.docs = T.docs.map((p) => (p.no === 'P-0001' ? { ...p, file: 'slips/new.jpg' } : p)); await (await at('shell.js')).loadTodo();
  go(); await wait(10); assert.ok(!S.todo.payments[0].read, 'not on the payment'); assert.doesNotMatch($('todolist').textContent, /Same|Could not find|Machine reading/, 'nor on the page');
  const ask = { proofRead: { amounts: [75], dates: ['2026-11-25'], times: [], ref: '', kind: 'deposit' } };
  for (const [name, call, check] of [
    ['adminSetPayMethod', () => items.payKind('P-0001', 'Cash deposit'), () => S.todo.payments[0].method === 'Cash deposit'],
    ['adminRobotAsk', () => items.robotAsk('P-0001'), () => S.todo.payments[0].robotAsk.by === 'Me'],
    ['adminPayHistory', () => items.loadHist('P-0001', { force: true }), () => S.hist['P-0001'].data.warnings.length === 1],
  ]) {
    await page([P('P-0001', 75, ask), P('P-0002', 150, ask)], { open: 'P-0001' }); [slow, go] = later();
    T.answers[name] = async () => { await slow; return name === 'adminRobotAsk' ? { robotAsk: { by: 'Me', at: new Date() } } : { warnings: [{ text: 'About the first one' }], payments: [], credits: [] }; };
    const done = call(); S.hist['P-0002'] = { data: { warnings: [], payments: [], credits: [] }, at: Date.now() };
    todo.payShow(['P-0002']); await wait(2); const before = $('todolist').innerHTML;
    go(); await done; await wait(5);
    assert.strictEqual($('todolist').innerHTML, before, `${name}: the page of the second one is as it was`); assert.ok(check(), name);
  }
});

test('3. the list is read again while a slide is dragged: the payment on the slide is the one confirmed, or none', async () => {
  await page([P('P-0001'), P('P-0002', 150), P('P-0003', 200)], { open: 'P-0002' });
  T.docs = T.docs.slice(1); // another admin confirmed the first one
  const el = slide(); await drag(el, async () => { await (await at('shell.js')).loadTodo(); }); await wait(5);
  todo.flushUndo(); await S.inflight;
  assert.deepStrictEqual(sent().map((d) => [d.no, d.sawAmount]), [['P-0002', 150]]);
  // It is gone itself: nothing is confirmed, the page is drawn again and says so.
  await page([P('P-0001'), P('P-0002', 150), P('P-0003', 200)], { open: 'P-0002' });
  T.docs = T.docs.filter((p) => p.no !== 'P-0002');
  await drag(slide(), async () => { await (await at('shell.js')).loadTodo(); }); await wait(5);
  todo.flushUndo(); await S.inflight;
  assert.deepStrictEqual([sent(), S.todo.payments.length], [[], 2]); assert.match(said(), /P-0002/); assert.match($('todolist').textContent, /P-0002 Is Not Waiting Any More/);
});

test('3b. the 30 seconds: a slide that began while the list was being read is not drawn again under the thumb', async () => {
  await page([P('P-0001'), P('P-0002', 150)], { open: 'P-0002' });
  let el; T.docs = [P('P-0002', 150), P('P-0004', 300)];
  T.reading = async () => { el = slide(); doc.fire(el.querySelector('.swk'), 'pointerdown', { clientX: 0 }); doc.fire(doc.body, 'pointermove', { clientX: 60 }); };
  for (let n = 0; n < 2 && !el; n += 1) await every();
  assert.ok(el && el.isConnected, 'the same slide is still on the page'); assert.ok(!/New items/.test(said()));
  doc.fire(doc.body, 'pointermove', { clientX: 400 }); doc.fire(doc.body, 'pointerup'); await wait(5);
  todo.flushUndo(); await S.inflight; assert.deepStrictEqual(sent().map((d) => d.no), ['P-0002']);
});

test('3c. a laptop: the payment beside the list stays the same one when an earlier one goes; C confirms the one on the screen', async () => {
  await page([P('P-0001'), P('P-0002', 150), P('P-0003', 200)], { open: 'P-0002', wide: true });
  T.docs = T.docs.slice(1); for (let n = 0; n < 2; n += 1) await every();
  assert.strictEqual(shownNo(), 'P-0002');
  press('c'); await wait(5); todo.flushUndo(); await S.inflight; assert.deepStrictEqual(sent().map((d) => [d.no, d.sawAmount]), [['P-0002', 150]]);
  await page([P('P-0001'), P('P-0002', 150)], { open: 'P-0001', wide: true });
  todo.selPay(0, 'P-0002'); await wait(5); T.docs = [P('P-0001')]; for (let n = 0; n < 2; n += 1) await every();
  assert.ok(!slide() && $('pay-open'), 'the other one is only shown'); press('c', { repeat: true }); assert.deepStrictEqual(sent(), []);
});

test('4. the amount changed meanwhile: nothing is confirmed, the page says so and shows the new one; the amount goes to the server', async () => {
  await page([P('P-0001'), P('P-0002', 150)], { open: 'P-0001' });
  const el = slide(); assert.deepStrictEqual([el.dataset.no, el.dataset.amt], ['P-0001', '75']);
  T.docs = [P('P-0001', 150, { proofRead: null, checks: 'Amount changed from R75' }), T.docs[1]];
  await drag(el, async () => { await (await at('shell.js')).loadTodo(); }); await wait(5);
  todo.flushUndo(); await S.inflight; assert.deepStrictEqual(sent(), []);
  assert.match(said(), /The amount of P-0001 changed to R150\. Look at it again\./); assert.match(slide().textContent, /Slide to Confirm R150/);
  // Read again by itself, with nobody busy on the page: the new amount and the new note are on the screen.
  await page([P('P-0001')], { open: 'P-0001' }); T.docs = [P('P-0001', 300, { proofRead: null })]; for (let n = 0; n < 2; n += 1) await every();
  await wait(5); // its history is read again for the new amount
  assert.match(slide().textContent, /R300/);
  T.docs = [P('P-0001', 300, { proofRead: null, checks: 'Paid by somebody else' })]; for (let n = 0; n < 2; n += 1) await every();
  assert.match(one('.pwall').textContent, /Paid by somebody else/);
  // Busy on the slide itself: not drawn again, so a new note is not on the screen, and it is not confirmed past it.
  slide().focus(); T.docs = [P('P-0001', 300, { proofRead: null, checks: 'Same slip as another one' })]; for (let n = 0; n < 2; n += 1) await every();
  press('Enter'); await wait(5); todo.flushUndo(); await S.inflight;
  assert.deepStrictEqual(sent(), []); assert.match(said(), /new note on P-0001/); assert.match(one('.pwall').textContent, /Same slip as another one/);
  // The server says no in the save (another admin changed it in the last seconds): said, and it is back on the list.
  await page([P('P-0001')], { open: 'P-0001' }); T.answers.adminDecidePayment = () => { throw new Error('The amount of P-0001 changed to R300. Look at it again.'); };
  slide().focus(); press('Enter'); await wait(5); todo.flushUndo(); await S.inflight; await wait(5);
  assert.strictEqual(sent()[0].sawAmount, 75); assert.match(said(), /changed to R300/);
});

test('4b. Reject, Reject Several and Confirm the N on the Statement: the number and the amount the admin saw, after every question too', async () => {
  await page([P('P-0001'), P('P-0002', 150)], { open: 'P-0001' });
  let asked = todo.decidePay('P-0001', 'rejected', '75'); T.docs = [P('P-0001', 300), P('P-0002', 150)]; await (await at('shell.js')).loadTodo();
  $('ask-w').value = 'other'; $('ask-ok').click(); await asked; todo.flushUndo(); await S.inflight;
  assert.deepStrictEqual(sent(), []); assert.match(said(), /The amount of P-0001 changed to R300/);
  // Several: ticked with R75 beside it, R300 when the question is answered.
  const rows = [P('P-0001'), P('P-0002', 150)]; await page(rows);
  const tick = (no) => { const c = one(`[data-rjk="${no}"]`); c.checked = true; c.onchange(); };
  T.answers.adminRejectPayments = (d) => ({ results: d.nos.map((key) => ({ key, ok: true })), done: d.nos.length });
  tick('P-0001'); tick('P-0002'); $('rjw-pay').value = 'other'; const goBtn = one('[data-rjgo]'); goBtn.onclick(); await wait(5);
  assert.match($('ask-t').textContent, /P-0001 \(R75\), P-0002 \(R150\)/);
  T.docs = [P('P-0001', 300), P('P-0002', 150)]; await (await at('shell.js')).loadTodo(); $('ask-ok').click(); await wait(5);
  assert.ok(!T.runs.some(([n]) => n === 'adminRejectPayments')); assert.match(said(), /changed to R300\. Look at it again\. Nothing was rejected\./);
  assert.ok(!one('[data-rjk="P-0001"]').checked && one('[data-rjk="P-0002"]').checked, 'the changed one is ticked again by the admin only');
  tick('P-0001'); $('rjw-pay').value = 'other'; one('[data-rjgo]').onclick(); await wait(5); $('ask-ok').click(); await wait(10);
  assert.deepStrictEqual(T.runs.find(([n]) => n === 'adminRejectPayments')[1].amounts, { 'P-0001': 300, 'P-0002': 150 });
  // Seen in the bank.
  const seen = { seenOnStatement: { by: 'B', from: '2026-11-01', to: '2026-11-30' } };
  for (const change of [true, false]) {
    await page([P('P-0001', 75, seen), P('P-0002', 150, seen)]);
    $('seen-go').onclick(); await wait(5); assert.match($('ask-t').textContent, /P-0001 \(R75\), P-0002 \(R150\)/);
    if (change) T.docs = [P('P-0001', 300, { ...seen, proofRead: null }), P('P-0002', 150, seen)];
    await (await at('shell.js')).loadTodo(); $('ask-ok').click(); await wait(5); todo.flushUndo(); await S.inflight;
    assert.deepStrictEqual(sent().map((d) => [d.no, d.sawAmount]), change ? [] : [['P-0001', 75], ['P-0002', 150]]);
    if (change) assert.match(said(), /The amount of P-0001 changed to R300.*Nothing was confirmed/);
  }
});

test('4c. one of the N could not be confirmed: the list is read again, and nothing waits for ever', async () => {
  const seen = { seenOnStatement: { by: 'B', from: '2026-11-01', to: '2026-11-30' } };
  await page([P('P-0001', 75, seen), P('P-0002', 150, seen)]);
  T.answers.adminDecidePayment = (d) => { if (d.no === 'P-0002') throw new Error('The amount of P-0002 changed to R300. Look at it again.'); return {}; };
  $('seen-go').onclick(); await wait(5); $('ask-ok').click(); await wait(5); T.docs = [P('P-0002', 300, { ...seen, proofRead: null })];
  todo.flushUndo(); await S.inflight; await wait(10);
  assert.match(said(), /1 confirmed, 1 not done/); assert.deepStrictEqual(S.todo.payments.map((p) => [p.no, p.amount]), [['P-0002', 300]]); assert.match($('todolist').textContent, /R300/);
});

test('4d. Undo puts a payment back once, also when the list was read again meanwhile; a refused one does not save the next at once', async () => {
  await page([P('P-0001'), P('P-0002', 150), P('P-0003', 200)], { open: 'P-0001' });
  slide().focus(); press('Enter'); await wait(5); await (await at('shell.js')).loadTodo(); todo.doUndo(); await wait(5);
  assert.deepStrictEqual(S.todo.payments.map((p) => p.no), ['P-0001', 'P-0002', 'P-0003']); assert.strictEqual(shownNo(), 'P-0001');
  const [slow, go] = later(); T.answers.adminDecidePayment = async (d) => { if (d.no === 'P-0001') { await slow; throw new Error('Something else'); } return {}; };
  slide().focus(); press('Enter'); await wait(5); slide().focus(); press('Enter'); await wait(5);
  assert.deepStrictEqual(sent().map((d) => d.no), ['P-0001']); go(); await S.inflight; await wait(10);
  assert.deepStrictEqual(sent().map((d) => d.no), ['P-0001'], 'the second one still has its 5 seconds'); assert.deepStrictEqual(S.todo.payments.map((p) => p.no), ['P-0001', 'P-0003']);
  todo.doUndo();
});

test('5. a reading Claude was not sure of is never a green Same: a warning in the box, and the row says why, from one list of reasons', async () => {
  const low = { proofRead: null, file: '', driveUrl: 'https://drive.google.com/x', robotRead: { amount: 75, date: '2026-11-25', reference: '', confidence: 'low' } };
  await page([P('P-0001', 75, low)]);
  assert.match(one('.payrow').textContent, /Slip is hard to read/);
  todo.payShow(['P-0001']); await wait(5);
  assert.ok(!/Same/.test(one('.cmp').textContent)); assert.match(one('.cmp').textContent, /Not Sure/); assert.match(one('.pwall').textContent, /Claude is not sure what it read on this slip/);
  assert.ok(!/matches the payment/.test(one('.card.pay').textContent), 'nor under Details');
  assert.deepStrictEqual(pc.compareSlip(P('P-0001', 75, { robotRead: low.robotRead })).map((r) => r.state), ['same', 'same'], 'the phone read it too');
});

test('5b. whatever puts a payment under Look Carefully is said on the opened payment, and a warning there is never under another heading', async () => {
  const slipOf = (amounts, dates, refs = []) => ({ proofRead: { amounts, dates, refs, times: [] } });
  const cases = [slipOf([150], ['2026-11-25']), slipOf([75], ['2026-11-20']), slipOf([75], []), slipOf([], ['2026-11-25']), slipOf([75], ['2026-11-25'], ['BP-0107']), { checks: 'A note' }, { doubles: [{ no: 'P-0009', amount: 75, by: 'the member', file: 'x.jpg' }] },
    { payerCheck: { warn: 'Somebody else paid' } }, { robotRead: { amount: 150, date: '2026-11-25', confidence: 'high' } }, { robotRead: { amount: 75, date: '2026-11-20', confidence: 'low' } }, { proofRead: null, file: '', driveUrl: 'x', robotRead: { amount: 75, date: '2026-11-25', confidence: 'low' } },
    { proofRead: { amounts: [75], dates: ['2026-11-25'], times: [], kind: 'deposit' } }, { seenOnStatement: { robot: true, by: 'C', from: '2026-11-01', to: '2026-11-30' } }, {}];
  for (const more of cases) {
    const x = P('P-0001', 75, more), words = JSON.stringify(more);
    await page([x], { open: 'P-0001' });
    const now = S.todo.payments[0], why = pc.reasonsOf(now, todo.ctxOf(now)), box = (one('.pwall') || { textContent: '' }).textContent, seen = one('.pseen').textContent;
    assert.strictEqual(pc.groupOf(now, todo.ctxOf(now)).key === 'look', why.length > 0, words);
    assert.strictEqual(!!box, why.some((r) => !r.own), `${words}: the box is there exactly when a reason has its words there`);
    for (const r of why) { for (const t of r.say) assert.ok(box.includes(t), `${words}: "${t}"`); assert.ok(r.own ? Object.values(pc.OWN_PLACE).includes(r.own) : r.say.length || r.double || r.count, words);
      if (r.own) assert.match(seen, { payer: /Payer: Somebody else paid/, kind: /cash deposit slip/, seen: /does not count until a full admin/, none: /Not Found/ }[r.key], `${words}: ${r.key} has its own line`); }
  }
});

test('5c. a slip with another amount: its own sentence is the bold line, said once; every other warning is under it', async () => {
  const x = { proofRead: { amounts: [150], dates: ['2026-11-25'], times: [] }, checks: 'A note' }, lines = () => [...one('.pwall').querySelectorAll('p')].map((p) => p.textContent);
  await page([P('P-0001', 75, x)], { open: 'P-0001', hist: () => ({ warnings: [{ kind: 'amount', text: 'R75 confirmed before' }], payments: [], credits: [] }) });
  assert.deepStrictEqual(lines(), ['Slip shows R150, payment is R75 (part of it?).', 'A note.', 'R75 confirmed before.']); assert.strictEqual(one('.pwall b').textContent, lines()[0]);
  await page([P('P-0001', 75, { checks: 'A note' })], { open: 'P-0001' }); assert.deepStrictEqual(lines(), ['Look before you confirm', 'A note.']);
});

test('6. until the payment history has answered there is no slide and no key that confirms; the words stand where the warnings go', async () => {
  const [slow, go] = later();
  await page([P('P-0001')], { open: 'P-0001', hist: async () => { await slow; return { warnings: [{ text: 'R75 confirmed 2 days before (P-0009)' }], payments: [], credits: [] }; } });
  assert.match($('pw0').textContent, /Checking its payment history…/); assert.ok(!slide());
  await todo.decidePay('P-0001', 'confirmed', '75'); press('c'); await wait(5); assert.strictEqual(S.todo.payments.length, 1); assert.match(said(), /Checking its payment history/);
  go(); await wait(10);
  assert.ok(!/Checking/.test($('pw0').textContent)); assert.match(one('.pwall').textContent, /R75 confirmed 2 days before/); assert.strictEqual(slide().dataset.amt, '75');
});

test('6b. the history could not be read: said with Try Again above the slide; while it is asked again the slide is back only after the answer', async () => {
  let bad = true, hold = null;
  await page([P('P-0001')], { open: 'P-0001', hist: async () => { if (hold) await hold; if (bad) throw new Error('no answer'); return { warnings: [], payments: [], credits: [] }; } });
  assert.match(one('.pwall').textContent, /could not be read, so any warning in it is not here\. Try Again/); assert.ok(slide());
  const card = one('.card.pay').innerHTML; assert.ok(card.indexOf('pwall') < card.indexOf('class="swipe"'));
  let go; [hold, go] = later(); bad = false; const again = items.loadHist('P-0001', { force: true }); await wait(2);
  assert.match($('pw0').textContent, /Checking its payment history…/); assert.ok(!slide());
  go(); await again; assert.strictEqual($('pw0').textContent, ''); assert.ok(slide());
});

test('7. a laptop: the warnings of the history once, above the slide; on its own page on a phone they are there too', async () => {
  const hist = () => ({ warnings: [{ text: 'Same slip as P-0009' }], payments: [], credits: [] });
  await page([P('P-0001')], { open: 'P-0001', wide: true, hist });
  assert.strictEqual($('todolist').textContent.split('Same slip as P-0009').length, 2); assert.match(one('.pwall').textContent, /Same slip as P-0009/); assert.ok(!/Look before/.test(one('.phist').textContent));
  await page([P('P-0001')], { open: 'P-0001', hist }); todo.payShow(['P-0001', 'history']); await wait(5);
  assert.match(one('.phist').textContent, /Look before you confirm.*Same slip as P-0009/);
});

test('a family change is slid by its id: another one in its place is not approved', async () => {
  await page([]); S.tab = 'approvals'; S.brief = {};
  const change = (id, bp) => ({ id, bp, member: 'Made Up', kind: 'add', person: { name: 'New Person', relationship: 'child', role: 'dependant' }, keyedBy: 'B', submittedAt: '2026-12-01T08:00:00Z' });
  T.approvals = [change('a1', 'BP-0001'), change('a2', 'BP-0002')]; await (await at('shell.js')).loadTodo(); todo.renderTodo();
  const el = [...doc.querySelectorAll('.swipe')].find((s) => s.dataset.no === 'a2'); assert.ok(el, 'its id is on the slide');
  T.approvals = T.approvals.slice(1); await drag(el, async () => { await (await at('shell.js')).loadTodo(); }); todo.flushUndo(); await S.inflight;
  assert.deepStrictEqual(T.runs.filter(([n]) => n === 'adminDecideApproval').map(([, d]) => d.id), ['a2']);
});

test('the page\'s buttons: each goes by the number on its card, none by a place in the list', () => {
  const app = fs.readFileSync(`${ADMIN}/app.js`, 'utf8'), at0 = app.indexOf('if (d.payno) return payOn'), part = app.slice(at0, app.indexOf('if (d.pproof) {', at0));
  assert.ok(!/payments\[/.test(part), 'no payment is taken by its place');
  for (const k of ['pay', 'takeover', 'superpay', 'bosspay', 'robotask', 'histall', 'histload', 'histgo', 'paykind', 'readproof', 'fixamt', 'addproof', 'sel']) assert.match(part, new RegExp(`if \\(d\\.${k} != null[^\\n]*(\\n[^\\n]*)?payAt\\(t`), k);
});

/* ---------- the second review (2.126.0): what an admin sees when something changes while they look ---------- */

test('8. a history that never answers is not waited for: after 15 seconds it was not read, with Try Again and the slide; a late answer still counts', async () => {
  const real = globalThis.setTimeout, late = []; globalThis.setTimeout = (f, ms, ...a) => { if (ms === items.HIST_LATE) { late.push(f); return 0; } return real(f, ms, ...a); };
  try {
    const [slow, go] = later(); let first = true;
    await page([P('P-0001')], { open: 'P-0001', hist: async () => { if (first) { first = false; await slow; return { warnings: [{ text: 'Same slip as P-0009' }], payments: [], credits: [] }; } return new Promise(() => {}); } });
    assert.strictEqual(items.HIST_LATE, 15e3); assert.strictEqual(late.length, 1); assert.ok(!slide());
    late[0](); await wait(5);
    assert.match(one('.pwall').textContent, /could not be read.*Try Again/); assert.ok(slide(), 'never stuck');
    // Asked again, and the first one answers now: that is an answer. Then the second one giving up changes nothing.
    items.loadHist('P-0001', { force: true }); await wait(2); assert.ok(!slide()); go(); await wait(5);
    assert.match(one('.pwall').textContent, /Same slip as P-0009/); assert.ok(slide());
    late[1](); await wait(5); assert.ok(!/could not be read/.test(one('.pwall').textContent));
  } finally { globalThis.setTimeout = real; }
});

test('8b. the amount changed: the history and the count of warnings for the old amount are gone, also an answer still on its way', async () => {
  const shell = await at('shell.js'); let text = 'Same amount as P-0009';
  await page([P('P-0001')], { open: 'P-0001', hist: () => ({ warnings: text ? [{ text }] : [], payments: [], credits: [] }) });
  assert.match(one('.pwall').textContent, /Same amount as P-0009/);
  const [slow, go] = later(); T.answers.adminPayHistory = async (d) => { if (d.nos) return { counts: {}, lines: {} }; await slow; return { warnings: [], payments: [], credits: [] }; };
  T.docs = [P('P-0001', 300, { proofRead: null })]; await shell.loadTodo(); todo.renderTodo(); await wait(2);
  assert.ok(!/Same amount as P-0009/.test($('todolist').textContent)); assert.ok(!('P-0001' in S.payWarn)); assert.match($('pw0').textContent, /Checking its payment history/); assert.ok(!slide());
  // It changes once more while that one is asked: the answer for R300 is not kept for R450.
  T.docs = [P('P-0001', 450, { proofRead: null })]; await shell.loadTodo(); go(); await wait(2); assert.ok(!(S.hist['P-0001'] || {}).data);
  todo.renderTodo(); await wait(5); assert.ok(slide()); assert.strictEqual(slide().dataset.amt, '450');
});

test('8c. a history that could not be read again: one sentence, with the warnings from before, never a count beside it', async () => {
  let bad = false; const hist = () => { if (bad) throw new Error('no answer'); return { warnings: [{ text: 'Same slip as P-0009' }, { text: 'R75 confirmed 2 days before' }], payments: [], credits: [] }; };
  await page([P('P-0001')], { open: 'P-0001', hist }); bad = true; await items.loadHist('P-0001', { force: true });
  const box = one('.pwall').textContent;
  assert.match(box, /Its payment history could not be read again\. These warnings are from before\. Try Again.*Same slip as P-0009.*R75 confirmed 2 days before/); assert.ok(!/2 warnings/.test(box));
  // Twice: the warnings are still there. While it is asked: they stand there without the sentence.
  await items.loadHist('P-0001', { force: true }); assert.match(one('.pwall').textContent, /Same slip as P-0009/);
  // Only their number is known (the list counted them): one sentence too.
  const say = (o) => pc.reasonsOf(S.todo.payments[0], { ...todo.ctxOf(S.todo.payments[0]), ...o }).filter((r) => /^hist/.test(r.key));
  const two = say({ hist: { error: 'x' }, warns: 2 }); assert.strictEqual(two.length, 1); assert.match([two[0].say].flat().join(' '), /Its payment history has 2 warnings, but it could not be read now, so what they say is not here\./);
  assert.match([say({ hist: { error: 'x', before: [{ text: 'A' }] }, warns: 1 })[0].say].flat()[0], /This warning is from before/);
});

const D = (a, b, sa = 'confirmed', sb = 'to-check', amount = 75) => ({ key: `${a}+${b}`, bp: 'BP-0042', member: 'Made Up', sameFile: true, kinds: ['double'], stops: [],
  a: { no: a, amount, paidOn: '2026-11-25', items: ['L-0001'], by: 'B', status: sa, at: 1764000000000, file: '' }, b: { no: b, amount, paidOn: '2026-11-25', items: ['L-0001'], by: 'C', status: sb, at: 1764000060000, file: '' } });
async function doubles(list) { await page([]); S.tab = 'doubles'; S.brief = {}; S.extra = null; T.doubles = list; await (await at('shell.js')).loadTodo(); todo.renderTodo(); await wait(2); }

test('9. Possible Doubles: a button acts on the two payments it was drawn for; another pair in its place is never undone, rejected or kept', async () => {
  const wrong = () => T.runs.filter(([n]) => /^admin(Undo|Decide|Double)/.test(n)), shell = await at('shell.js');
  await doubles([D('P-0001', 'P-0002'), D('P-0003', 'P-0004')]);
  const first = (k) => { const d = one(`[data-${k}]`).dataset; return { [k]: d[k], amt: d.amt }; };
  const btn = first('dreject'), undo = first('dundo'), keep = first('dkeep');
  assert.deepStrictEqual([btn.dreject, btn.amt, undo.dundo, keep.dkeep], ['P-0002:P-0001', '75', 'P-0001:P-0002', 'P-0001:P-0002']);
  // Another admin decided that pair and a new one came: the same number, and the new one stands first.
  T.doubles = [D('P-0005', 'P-0006'), D('P-0003', 'P-0004')]; await shell.loadTodo();
  await items.dblReject(...btn.dreject.split(':'), btn.amt); await items.dblUndo(...undo.dundo.split(':'), undo.amt); await items.dblKeep(...keep.dkeep.split(':'), keep.amt);
  assert.deepStrictEqual(wrong(), []); assert.ok(!$('ask'));
  assert.strictEqual(said().split('P-0001').length, 4, 'said each time'); assert.match(said(), /Not saved: P-0002 and P-0001 are not waiting here any more\./);
  assert.strictEqual(first('dreject').dreject, 'P-0006:P-0005', 'and drawn again');
  // The amount, or what happened to it, is another: not that either.
  T.toasts = []; await items.dblReject('P-0006', 'P-0005', '90'); await items.dblUndo('P-0006', 'P-0005', '75'); assert.match(said(), /changed to R75/); assert.match(said(), /P-0006 was dealt with meanwhile/); assert.deepStrictEqual(wrong(), []);
  // It goes while the question is open.
  const asked = items.dblReject('P-0006', 'P-0005', '75'); await wait(2); T.doubles = [D('P-0007', 'P-0008')]; await shell.loadTodo();
  $('ask-w').value = 'double'; $('ask-ok').click(); await asked; assert.deepStrictEqual(wrong(), []);
  // And the pair that is there is the one that is rejected.
  const good = items.dblReject('P-0008', 'P-0007', '75'); await wait(2); $('ask-w').value = 'double'; $('ask-ok').click(); await good;
  assert.deepStrictEqual(wrong().map(([n, d]) => [n, d.no, d.sawAmount]), [['adminDecidePayment', 'P-0008', 75]]);
});

test('9b. the same number of items, but other ones: the page is drawn again by itself, and until then a button that goes by its place does nothing', async () => {
  await doubles([D('P-0001', 'P-0002')]); T.doubles = [D('P-0005', 'P-0006')];
  doc.activeElement = doc.body; for (let n = 0; n < 2; n += 1) await every();
  assert.strictEqual(one('[data-dreject]').dataset.dreject, 'P-0006:P-0005');
  await page([]); S.tab = 'approvals'; S.brief = {};
  const change = (id, bp) => ({ id, bp, member: 'Made Up', kind: 'add', person: { name: 'New Person', relationship: 'child', role: 'dependant' }, keyedBy: 'B', submittedAt: '2026-12-01T08:00:00Z' });
  T.approvals = [change('a1', 'BP-0001')]; const shell = await at('shell.js'); await shell.loadTodo(); todo.renderTodo(); assert.strictEqual(todo.listMoved(), false);
  T.approvals = [change('a2', 'BP-0002')]; await shell.loadTodo(); doc.activeElement = doc.body; press('c'); await wait(5);
  assert.deepStrictEqual(T.runs.filter(([n]) => n === 'adminDecideApproval'), []); assert.match(said(), /Not saved: this list changed while you were looking/); assert.strictEqual(todo.listMoved(), false, 'drawn again');
  // What the page remembers is its own: S.drawn is the way between pages (shell.js, app.js: Back and a refresh), and drawing a list leaves it alone.
  S.drawn = 7; todo.renderTodo(); assert.strictEqual(S.drawn, 7);
  // Every button of To do that goes by a place is behind it.
  const app = fs.readFileSync(`${ADMIN}/app.js`, 'utf8'), places = /const PLACES = \[([\s\S]*?)\];/.exec(app)[1];
  const by = [...new Set([...app.slice(app.indexOf('const PLACES')).matchAll(/Number\(d\.(\w+)\)/g)].map((m) => m[1]))].filter((k) => !['got', 'ppart', 'sel', 'fixamt', 'addproof'].includes(k));
  for (const k of [...by, 'pp', 'pap', 'ppd', 'pcallrec', 'pstop', 'pfinish', 'pfinal', 'bletter', 'pbank', 'ppot', 'pboost', 'pback']) assert.ok(places.includes(`'${k}'`), k);
});

test('10. a confirm refused after the page moved on: its message has a button that opens that payment, as long as it waits', async () => {
  for (const wide of [false, true]) {
    await page([P('P-0001'), P('P-0002', 150)], { open: 'P-0001', wide });
    T.answers.adminDecidePayment = () => { throw new Error('P-0001 was changed by another admin. Look at it again.'); };
    slide().focus(); press('Enter'); await wait(5); todo.flushUndo(); await S.inflight; await wait(5);
    const [words, , { act, gone }] = T.toasts.at(-1); assert.match(words, /P-0001 was changed/); assert.strictEqual(act.label, 'Open P-0001'); assert.ok(!gone);
    if (!wide) { assert.strictEqual(shownNo(), 'P-0002'); } act.fn(); await wait(5); assert.strictEqual(shownNo(), 'P-0001');
    assert.strictEqual(T.opened, wide ? '' : 'P-0001');
    // It was decided by somebody else: nothing to open, and the button goes.
    T.docs = [P('P-0001'), P('P-0002', 150)]; slide().focus(); press('Enter'); await wait(5); T.docs = [P('P-0002', 150)]; todo.flushUndo(); await S.inflight; await wait(5);
    const last = T.toasts.at(-1); assert.strictEqual(last[2].gone, true); T.toasts = []; last[2].act.fn(); await wait(2); assert.strictEqual(said(), 'P-0001 is not waiting any more.'); assert.notStrictEqual(shownNo(), 'P-0001');
  }
});

test('10b. the message itself: the button stands on it, closes it and opens; taken away, the words stay', async () => {
  const pop = await at('popup_own.js'); let opened = 0; await page([]);
  const act = { label: 'Open P-0001', fn: () => { opened += 1; } };
  pop.toast('Not saved\nP-0001 changed.', 'problem', { act }); await wait(2);
  assert.strictEqual(one('.popact').textContent, 'Open P-0001'); one('.popact').click(); assert.strictEqual(opened, 1); await wait(2); assert.ok(!one('.popact'));
  const id = pop.toast('Not saved\nP-0001 changed again.', 'problem', { act }); await wait(2); pop.dropAct(id); await wait(2);
  assert.ok(!one('.popact')); assert.match(doc.body.textContent, /P-0001 changed again/); pop.clearPops();
});

test('10c. the way to that payment (app.js openPayment, a stand-in above): on a phone in the place of the open one, or a step from the list; from another page through the menu', () => {
  const app = fs.readFileSync(`${ADMIN}/app.js`, 'utf8'), a = app.indexOf('export function openPayment'), src = app.slice(a, app.indexOf('\n}', a) + 2).replace('export ', '');
  const did = [], go = (k) => (...v) => { did.push([k, ...v]); };
  const way = (st, one, list = true) => { did.length = 0; new Function('S', '$', 'openPay', 'payHere', 'payOn', 'pushNav', 'navTo', `${src}; openPayment('P-0001');`)(st, () => list, () => one, go('here'), go('on'), go('push'), go('nav')); return did.map((d) => d[0]).join(); };
  const on = { cur: 'todo', tab: 'payments', payOpen: ['P-0002'] };
  assert.strictEqual(way(on, ['P-0001']), 'here'); assert.deepStrictEqual(did[0][1], ['P-0001']); assert.strictEqual(way({ ...on, payOpen: [] }, ['P-0001']), 'on');
  assert.strictEqual(way({ ...on, cur: 'find' }, ['P-0001'], false), 'push,nav'); assert.deepStrictEqual(did[1], ['nav', 'todo', 'payments', ['P-0001']]); assert.strictEqual(way(on, []), 'push,nav');
  for (const k of ['openPay', 'payHere', 'payOn', 'pushNav', 'navTo']) assert.match(app, new RegExp(`function ${k}\\(|import \\{[^}]*\\b${k}\\b`), k);
});

/* ---------- a box read by its place after a wait, and what was typed (2.126.0) ---------- */

/** A file being made ready for sending, for as long as the test likes: go() ends it. */
const slowFile = () => { let go; globalThis.FileReader = class { readAsDataURL() { go = () => { this.result = 'data:application/pdf;base64,QUJD'; this.onload(); }; } }; return () => go(); };
const family = (no, amount, account, more = {}) => ({ no, bp: 'BP-0042', person: `Late ${no}`, claimant: `Kin of ${no}`, callId: `L-${no.slice(2)}`, status: 'approved', amount, account, ...more });
const boxes = (i, x) => `<input id="pa${i}" value="${x.amount}"><input id="pt${i}" value="${x.claimant}"><input id="pk${i}" value="${x.account}"><select id="pv${i}"><option value=""></option></select><input id="pf${i}" value="50"><input type="file" id="paf${i}"><select id="pah${i}" value="WhatsApp"></select><input type="checkbox" id="pac${i}">`;
/** To do at a tab, with its own boxes: draw(list) is what a redraw puts there. */
async function at2(tab, list, html) { await page([]); S.tab = tab; S.brief = {}; S.extra = null; S.todo.requests = list; const draw = (l) => { S.todo.requests = l; $('todolist').innerHTML = l.map((x, i) => html(i, x)).join(''); }; draw(list); return draw; }

test('11. a payment to a family is saved with what stood in ITS boxes at the tap, never with the next family\'s amount and bank account', async () => {
  const pay = await at('payouts.js'), prepared = () => T.runs.filter(([n]) => n === 'adminPayoutPrepare').map(([, d]) => d), A = family('C-0001', 15000, 'Sample Bank 111111'), B = family('C-0002', 9000, 'Other Bank 222222');
  const draw = await at2('topay', [A, B], boxes); $('paf0').files = [{ type: 'application/pdf', size: 10 }]; $('pac0').checked = true;
  let ready = slowFile(), saved = pay.payoutAct({ pp: '0' }, {}); await wait(2); draw([B]); ready(); await saved;
  assert.deepStrictEqual(prepared(), [], 'that family is not on the list any more'); assert.match(said(), /Not saved: open C-0001 again/);
  // Still there, at another place: its own amount, name and account.
  draw([A, B]); $('paf0').files = [{ type: 'application/pdf', size: 10 }]; $('pac0').checked = true;
  ready = slowFile(); saved = pay.payoutAct({ pp: '0' }, {}); await wait(2); draw([B, structuredClone(A)]); ready(); await saved;
  assert.deepStrictEqual(prepared(), [{ no: 'C-0001', amount: 15000, paidTo: 'Kin of C-0001', account: 'Sample Bank 111111', sawVersion: 0, sawLast: 0, ask: { file: { type: 'application/pdf', data: 'QUJD' }, how: 'WhatsApp', fromCell: true } }]);
  // Another admin filled it in meanwhile: not saved over it.
  T.runs = []; draw([A, B]); $('paf0').files = [{ type: 'application/pdf', size: 10 }]; ready = slowFile(); saved = pay.payoutAct({ pp: '0' }, {}); await wait(2); draw([{ ...A, payout: { version: 1, amount: 15000 } }, B]); ready(); await saved;
  assert.deepStrictEqual(prepared(), []);
});

test('11b. a new death certificate is saved with the names typed on ITS card, never with those of the next request', async () => {
  const names = { 'C-0001': ['Sample', 'Anna'], 'C-0002': ['Other', 'Beth'] }, html = (i, x) => `<input type="file" id="rcfile${i}"><input id="rcs${i}" value="${names[x.no][0]}"><input id="rcn${i}" value="${names[x.no][1]}"><input id="rcr${i}" value="Right one for ${x.no}">`;
  const A = family('C-0001', 0, '', { status: 'pending' }), B = family('C-0002', 0, '', { status: 'pending' }), sentCert = () => T.runs.filter(([n]) => n === 'adminReplaceCert').map(([, d]) => d);
  const draw = await at2('requests', [A, B], html), f = [{ type: 'application/pdf', size: 10 }];
  $('rcfile0').files = f; let ready = slowFile(), saved = items.replaceCert(0); await wait(2); draw([B]); ready(); await saved;
  assert.deepStrictEqual(sentCert(), []); assert.match(said(), /Not saved: open C-0001 again/);
  draw([A, B]); $('rcfile0').files = f; ready = slowFile(); saved = items.replaceCert(0); await wait(2); draw([B, structuredClone(A)]); ready(); await saved.catch(() => {});
  assert.deepStrictEqual(sentCert().map((d) => [d.no, d.certSurname, d.certNames, d.reason]), [['C-0001', 'Sample', 'Anna', 'Right one for C-0001']]);
});

test('11c. recording a payment: everything is read at the tap; another member opened meanwhile gets nothing', async () => {
  const { recordForm } = await at('record.js'), saves = [], words = [], owed = (bp) => ({ bp, name: `Made Up ${bp}`, levy: 75, credit: 0, room: 450, advanceRoom: 6, waiting: [], owed: [{ no: 'L-0001', amount: 75, part: 0 }] });
  await page([]); const box = $('todolist'); let go = null;
  await recordForm(box, { askBp: true, bp: 'BP-0001', save: async (d) => { saves.push(d); return { payNo: 'P-0900' }; } }, { run: async (n, d) => owed(d.bp), toast: (m) => words.push(String(m.message || m)), askSure: async () => true, fileForUpload: () => new Promise((ok) => { go = () => ok({ data: 'x' }); }) });
  const q = (k) => [...box.querySelectorAll('input, select, button')].find((el) => el.id.endsWith(`-${k}`));
  const fill = (amount) => { q('a').value = String(amount); q('m').value = 'EFT'; q('d').value = '2026-11-25'; q('f').files = [{ name: 'slip.pdf' }]; };
  fill(75); let done = q('go').onclick(); await wait(2); q('a').value = '300'; q('d').value = '2026-11-01'; go(); await done; await wait(2);
  assert.deepStrictEqual(saves.map((d) => [d.bp, d.amount, d.paidOn, d.method]), [['BP-0001', 75, '2026-11-25', 'EFT']]);
  await recordForm(box, { askBp: true, bp: 'BP-0001', save: async (d) => { saves.push(d); return { payNo: 'P-0901' }; } }, { run: async (n, d) => owed(d.bp), toast: (m) => words.push(String(m.message || m)), askSure: async () => true, fileForUpload: () => new Promise((ok) => { go = () => ok({ data: 'x' }); }) });
  fill(75); done = q('go').onclick(); await wait(2); q('bp').value = 'BP-0002'; q('find').onclick(); await wait(2); go(); await done;
  assert.strictEqual(saves.length, 1); assert.match(words.join(), /Not saved: another member was opened while the payment of BP-0001/);
});

test('12. what was typed on a request stays when the list moves: not drawn again by itself, a tap is still refused and says so, and the admin says when', async () => {
  const shell = await at('shell.js'), A = family('C-0001', 0, '', { status: 'pending', at: '2026-12-01T08:00:00Z' }), B = family('C-0002', 0, '', { payout: { version: 1, amount: 9000 } });
  await page([]); S.tab = 'requests'; S.brief = {}; S.extra = null; T.requests = [A, B]; await shell.loadTodo(); todo.renderTodo();
  const put = () => { $('todolist').innerHTML += '<input id="nt0" value=""><select id="rj0-w"><option value="">Choose one</option><option value="x">X</option></select><input type="search" id="find0">'; return $('nt0'); };
  const type = (el, v) => { el.value = v; doc.fire(el, 'input'); doc.activeElement = doc.body; };
  let note = put(); assert.strictEqual(todo.typedIn(), false); type($('find0'), 'abc'); note.value = 'by the page'; assert.strictEqual(todo.typedIn(), false, 'only what the admin typed, and no search box');
  type(note, 'The family phoned'); assert.strictEqual(todo.typedIn(), true);
  // The other family's payment changed (30 seconds): the same page, the same words, and it is said once.
  T.requests = [A, { ...B, payout: { version: 2, amount: 9000 } }]; for (let n = 0; n < 4; n += 1) await every();
  assert.ok($('nt0') === note && note.value === 'The family phoned'); assert.strictEqual(T.toasts.filter(([m]) => /There is a newer list/.test(m)).length, 1); assert.strictEqual(T.toasts.at(-1)[2].act.label, 'Show the New List');
  assert.match(said(), /You can save it, but not when another admin worked on the same item/); assert.doesNotMatch(said(), /Save it first/);
  assert.strictEqual(todo.listMoved('req', '0'), false, 'this request did not change: its button works'); assert.strictEqual(todo.listMoved('req', '1'), true, 'the other one did');
  // Read again by something else: the same, a tap is refused, the words stay, and the button draws the new list.
  await shell.loadTodo(); assert.strictEqual(todo.listMoved('req', '0'), false); assert.strictEqual(todo.listMoved(), true); assert.ok($('nt0') === note); assert.match(said(), /Not saved: this list changed.*What you typed is still here/);
  assert.strictEqual(todo.listMoved(), true, 'refused again, never let through'); await T.toasts.at(-1)[2].act.fn(); assert.ok($('nt0') !== note); assert.strictEqual(todo.listMoved(), false);
  // "WhatsApp" on a phone call saves in the background: when it has answered, nothing typed meanwhile goes.
  note = put(); type(note, 'They will call back'); S.todo.phone = [{ no: 'C-0001' }]; items.familyWa(0); await wait(5); assert.ok($('nt0') === note); assert.match(said(), /WhatsApp saved/); todo.renderTodo();
  // Emptied again, or nothing typed: drawn by itself as before. A choice from a list counts as typed.
  note = put(); type(note, 'x'); type(note, ''); T.requests = [A, { ...B, payout: { version: 3, amount: 9000 } }]; for (let n = 0; n < 2; n += 1) await every(); assert.ok($('nt0') !== note);
  put(); const pick = $('rj0-w'); pick.value = 'x'; doc.fire(pick, 'change'); assert.strictEqual(todo.typedIn(), true);
});

/** To do at a tab, read and drawn; its own boxes come after it, and what is typed in one is not saved yet. */
async function typedAt(tab, lists, html) {
  const shell = await at('shell.js'); await page([]); S.tab = tab; S.brief = {}; S.extra = null; Object.assign(T, lists); await shell.loadTodo(); todo.renderTodo(); $('todolist').innerHTML += html;
  return (id, v) => { $(id).value = v; doc.fire($(id), 'input'); doc.activeElement = doc.body; };
}
const twice = async () => { for (let n = 0; n < 2; n += 1) await every(); };

test('13. another admin filled in this family\'s payment while it was typed here: Save is refused and says so; a family that did not change is saved', async () => {
  const pay = await at('payouts.js'), prepared = () => T.runs.filter(([n]) => n === 'adminPayoutPrepare').map(([, d]) => d), v1 = { version: 1, amount: 15000 };
  const A = family('C-0001', 15000, 'Sample Bank 111111'), B = family('C-0002', 9000, 'Other Bank 222222', { payoutVersion: 3, payout: { version: 3, amount: 9000 } }), lists = { requests: [A, B] };
  const save = async (i) => { if (!todo.listMoved('pp', String(i))) await pay.payoutAct({ pp: String(i) }, {}); }; // as a tap does (app.js)
  let type = await typedAt('topay', lists, boxes(0, A) + boxes(1, B)); const place = S.todo.requests.findIndex((x) => x.no === 'C-0001'), other = 1 - place; $('todolist').innerHTML = boxes(place, A) + boxes(other, B); for (const i of [0, 1]) $('paf' + i).files = []; type('pa' + place, '12000');
  // The newer list has one more in front as well: a place there is another family.
  T.requests = [family('C-0009', 1, 'x', { receivedAt: '2026-01-01' }), { ...A, payout: v1, payoutVersion: 1 }, B]; await twice();
  await save(place); assert.deepStrictEqual(prepared(), []); assert.match(said(), /Not saved: this list changed while you were looking\. What you typed is still here/);
  assert.deepStrictEqual([$('pa' + place).value, T.toasts.at(-1)[2].act.label], ['12000', 'Show the New List']);
  // Without the guard of the tap: the request itself is compared with the newer list, also when no file is sent.
  await pay.payoutAct({ pp: String(place) }, {}); assert.deepStrictEqual(prepared(), []); assert.match(said(), /Not saved: open C-0001 again/);
  await save(other); assert.deepStrictEqual(prepared().map((d) => [d.no, d.amount, d.account, d.sawVersion, d.sawLast]), [['C-0002', 9000, 'Other Bank 222222', 3, 3]]);
  // Filled in and taken back, or paid: nothing is filled in, as before, but it is not what the admin saw. And one that is gone.
  for (const now of [[{ ...A, payout: null, payoutVersion: 1 }, B], [B]]) { type = await typedAt('topay', lists, boxes(0, A) + boxes(1, B)); type('pa0', '12000'); T.requests = now; await twice(); assert.strictEqual(todo.listMoved('pp', String(S.todo.requests.findIndex((x) => x.no === 'C-0001'))), true); }
});

test('13b. the same while the cursor is in the list with nothing typed: refused, and the new list is drawn', async () => {
  const A = family('C-0001', 0, '', { status: 'pending' }), B = family('C-0002', 0, '', { status: 'pending' });
  await typedAt('requests', { requests: [A, B] }, '<input id="mine0" value="">'); doc.activeElement = $('mine0'); T.requests = [B, { ...A, status: 'disputed' }]; await twice();
  const of = (no) => String(S.todo.requests.findIndex((x) => x.no === no)); assert.strictEqual(S.todo.requests.find((x) => x.no === 'C-0001').status, 'pending', 'what the page was drawn from');
  assert.strictEqual(todo.listMoved('reqgo', of('C-0002')), false); assert.ok($('mine0')); assert.strictEqual(todo.listMoved('reqgo', of('C-0001')), true); assert.ok(!$('mine0'), 'drawn again'); assert.match(said(), /Look at it again/);
  assert.strictEqual(S.todo.requests.find((x) => x.no === 'C-0001').status, 'disputed'); assert.strictEqual(todo.listMoved('reqgo', of('C-0001')), false);
});

test('13c. each button is compared with its own list: phone calls, family changes, and all the changes of one member', async () => {
  const R0 = family('C-0001', 0, '', { status: 'pending' }), F = [family('C-0003', 0, ''), family('C-0004', 0, '')];
  let type = await typedAt('requests', { requests: [R0], phone: F }, '<input id="nt0" value="">'); type('nt0', 'They phoned'); T.phone = [F[1]]; await twice();
  const ph = (no) => String(S.todo.phone.findIndex((x) => x.no === no)); assert.deepStrictEqual(['fcall', 'phoned', 'fwa'].map((k) => [todo.listMoved(k, ph('C-0003')), todo.listMoved(k, ph('C-0004'))]), [[true, false], [true, false], [true, false]]); assert.strictEqual(todo.listMoved('req', '0'), false);
  const change = (id, bp) => ({ id, bp, member: 'Made Up', kind: 'add', person: { name: 'New Person', relationship: 'child', role: 'dependant' }, keyedBy: 'B', submittedAt: '2026-12-01T08:00:00Z' }), all = [change('a1', 'BP-0001'), change('a2', 'BP-0001'), change('a3', 'BP-0002')];
  type = await typedAt('approvals', { approvals: all }, '<input id="nt0" value="">'); type('nt0', 'x'); T.approvals = all.slice(1); await twice();
  const ap = (id) => S.todo.approvals.findIndex((x) => x.id === id); assert.deepStrictEqual([todo.listMoved('app', ap('a1')), todo.listMoved('app', ap('a2')), todo.listMoved('appall', 'BP-0001'), todo.listMoved('appall', 'BP-0002')], [true, false, true, false]);
  // The tap gives its button and its place, and the real list is the newest again each time it is read.
  const src = (f) => fs.readFileSync(`${ADMIN}/${f}`, 'utf8'); assert.match(src('app.js'), /listMoved\(place, d\[place\]\)/); assert.strictEqual((src('shell.js').match(/S\.todo = \{[^\n]*\}; S\.todoNew = null;/g) || []).length, (src('shell.js').match(/S\.todo = /g) || []).length);
});

test('14. Payments to Check: typed text stops the redraw there too, and it is said once; the page is drawn again when nothing is typed any more', async () => {
  const typeIn = async (now) => { await page([P('P-0001'), P('P-0002', 150)], { open: 'P-0002' }); $('todolist').innerHTML += '<input id="nt0" value="">'; $('nt0').value = 'Look at the slip'; doc.fire($('nt0'), 'input'); doc.activeElement = doc.body; T.docs = now; for (let n = 0; n < 4; n += 1) await every(); };
  const times = () => T.toasts.filter(([m]) => /There is a newer list\nWhat you typed is still here/.test(m)).length;
  await typeIn([P('P-0001'), P('P-0002', 150)]); assert.strictEqual(times(), 0, 'nothing changed');
  for (const now of [[P('P-0001'), P('P-0002', 300)], [P('P-0002', 150)], [P('P-0001'), P('P-0002', 150), P('P-0003')]]) { await typeIn(now); assert.ok($('nt0')); assert.strictEqual(times(), 1); }
  const note = $('nt0'); note.value = ''; doc.fire(note, 'input'); await twice(); assert.ok(!$('nt0'), 'the page shows what it did not show yet');
  await typeIn([P('P-0001'), P('P-0002', 300)]); await T.toasts.at(-1)[2].act.fn(); assert.ok(!$('nt0')); assert.match($('todolist').textContent, /R300/);
});

test('15. (2.126.1) the messages with "Show the New List" go when the list is drawn, or a later tap on one would throw away what is typed after it', async () => {
  const A = family('C-0001', 0, '', { status: 'pending' }), B = family('C-0002', 0, '', { payoutVersion: 1, payout: { version: 1, amount: 9000 } }), shown = () => T.toasts.filter(([, , o]) => o.act && o.act.label === 'Show the New List' && !o.dropped).length;
  const type = await typedAt('requests', { requests: [A, B] }, '<input id="mine0" value="">'); type('mine0', 'They phoned');
  T.requests = [A, { ...B, payoutVersion: 2, payout: { version: 2, amount: 9000 } }]; await twice(); assert.strictEqual(shown(), 1);
  assert.strictEqual(todo.listMoved('req', String(S.todo.requests.findIndex((x) => x.no === 'C-0002'))), true); assert.strictEqual(shown(), 2, 'both stay while the old list is there');
  await (await at('shell.js')).loadTodo(); todo.renderTodo(); assert.strictEqual(shown(), 0);
  // Nothing typed: what was refused is said, and the new list is drawn under it. That message has no such button and stays.
  await typedAt('requests', { requests: [A] }, ''); T.toasts = []; S.todo = { ...S.todo, requests: [B] }; assert.strictEqual(todo.listMoved('req', '0'), true); assert.ok(T.toasts.length === 1 && !T.toasts[0][2].dropped);
});

/* ---------- 2.128.0: "Same money as which payment?" in the Reject, Withdraw and Undo boxes ---------- */
test('2.128.0: asked only with "Counted twice" or when withdrawing, optional, and sent with the decision', async () => {
  const pick = (v) => { $('ask-w').value = v; $('ask-w').onchange(); }, hidden = () => $('ask-sm').classList.contains('hide');
  const ask = (...a) => { let got = 'open'; items.askReject(...a).then((v) => { got = v; }); return async () => { $('ask-ok').click(); await wait(2); return got; }; };
  await page([P('P-0001'), P('P-0002', 75, { recordedBy: ME, source: 'statement' })]);
  let ok = ask('P-0001'); assert.ok(hidden()); pick('bank'); assert.ok(hidden()); pick('double'); assert.ok(!hidden());
  $('ask-sn').value = 'the other one'; assert.strictEqual(await ok(), 'open'); assert.match($('ask-e').textContent, /Type a payment number, for example P-0101/);
  $('ask-sn').value = '101'; assert.deepStrictEqual(await ok(), { memberWhy: 'double', sameAs: 'P-0101' });
  // Filled in, then another reason: it is not sent.
  ok = ask('P-0001'); pick('double'); $('ask-sh').checked = true; $('ask-sh').onchange(); assert.ok($('ask-sn').disabled); pick('slip'); assert.deepStrictEqual(await ok(), { memberWhy: 'slip' });
  ok = ask('P-0001'); pick('double'); assert.deepStrictEqual(await ok(), { memberWhy: 'double' }, 'optional');
  // Possible Doubles: the note names the other payment already.
  ok = ask('P-0001', { note: 'Same money as P-0009', key: 'double' }); pick('double'); assert.ok(hidden()); assert.deepStrictEqual(await ok(), { memberWhy: 'double', note: 'Same money as P-0009' });
  // My own recording, withdrawn.
  ok = ask('P-0002'); const mine = one('input[value="mine"]'); one('input[value="reject"]').checked = false; mine.checked = true;
  const box = $('ask'), q = box.querySelector.bind(box); box.querySelector = (s) => (s === 'input[name="ask-how"]:checked' ? [...box.querySelectorAll('input[name="ask-how"]')].find((r) => r.checked) : q(s));
  mine.onchange(); assert.ok(!hidden()); $('ask-m').value = 'Recorded by mistake'; $('ask-sh').checked = true;
  assert.deepStrictEqual(await ok(), { withdraw: 'Recorded by mistake', sameAs: 'hand' });
  // Afterwards ("Add Why"): no way to withdraw, also while an old list still has it waiting.
  ok = ask('P-0002', { later: true }); assert.ok(!one('input[value="mine"]')); assert.match($('ask-t').textContent, /Why was P-0002 rejected\?/); pick('double'); $('ask-sh').checked = true;
  assert.deepStrictEqual(await ok(), { memberWhy: 'double', sameAs: 'hand' });
  // Undo: with no pair only, and not with "Undo and check it again".
  const undo = (o) => { let got = 'open'; items.askUndo('P-0001', { bp: 'BP-0042', amount: 75, took: 0, credit: 0 }, { reason: 'Typed', ...o }).then((v) => { got = v; }); $('ask-f').files = []; return async (id) => { $(id).click(); await wait(2); return got; }; };
  let go = undo(); pick('double'); assert.ok(!hidden()); $('ask-sn').value = 'P-0009'; assert.strictEqual((await go('ask-ok')).sameAs, 'P-0009');
  go = undo(); pick('double'); $('ask-sn').value = 'P-0009'; assert.ok(!('sameAs' in await go('ask-re')));
  go = undo({ pair: 'P-0009' }); pick('double'); assert.ok(hidden()); assert.ok(!('sameAs' in await go('ask-ok')));
});

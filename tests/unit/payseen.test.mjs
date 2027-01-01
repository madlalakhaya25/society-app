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
standIn('popup.js', 'export const TWO_ADMIN = /a different admin must/i; export const undoPop = (m) => { globalThis.PAYSEEN.undo = m; };');
standIn('app.js', 'import { payShow } from "./todo.js"; export const payHere = (a, how) => payShow(a, how); export const payEnd = () => payShow([]);');
standIn('shell.js', `import { S } from './state.js'; const T = globalThis.PAYSEEN;
  export const run = (name, data) => { T.runs.push([name, data]); const a = T.answers[name]; return new Promise((ok, no) => { Promise.resolve(typeof a === 'function' ? a(data) : a || {}).then(ok, no); }); };
  export const runBg = (name, data, ok) => { run(name, data).then(ok || (() => {}), () => {}); };
  export const toast = (m, kind) => { T.toasts.push([String((m && m.message) || m), kind || '']); };
  export const slips = { bytes: async (f) => { if (T.bytes) await T.bytes(f); return f; }, picture: async () => '', shut() {} };
  export const sameSlipMsg = (no, r) => (r && r.same ? 'Same slip as ' + r.same : '');
  export const stillHere = () => () => true;
  export async function loadTodo() {
    if (S.inflight) await S.inflight.catch(() => {});
    if (T.reading) await T.reading();
    S.todo = { payments: structuredClone(T.docs), approvals: structuredClone(T.approvals || []), requests: [], phone: [], codes: [], credits: [], copies: [], doubles: [] };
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
  Object.assign(T, { docs, runs: [], toasts: [], undo: null, bytes: null, reading: null, approvals: [], read: async () => ({ amounts: [], dates: [], refs: [], times: [] }),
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

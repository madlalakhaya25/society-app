// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.78.0: "Waiting for a different person" (web/admin/waitfor.js) and one slip, one download (web/admin/slipkeep.js). Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { waitingMine, waitText, todoLink } from '../../web/admin/waitfor.js';
import { slipKeeper, LINK_MS, SAFE_MS, MOST } from '../../web/admin/slipkeep.js';
import { rand } from '../../web/admin/fmt.js';

const src = (f) => readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8');
const ME = 'one@test.local', OTHER = 'two@test.local';
const pay = (no, amount, x = {}) => ({ no, bp: 'BP-0001', member: 'Test Member', amount, status: 'to-check', ...x });
const money = (c) => rand(c / 100);

test('waiting for a different person: the payments this admin may not confirm themselves, counted with their total to the cent', () => {
  const list = [pay('P-0001', 75, { recordedBy: ME }), pay('P-0002', 75.5, { recordedBy: 'ONE@test.local' }), pay('P-0003', 74.5, { recordedBy: OTHER, recordedVia: 'claude' }),
    pay('P-0004', 75), // sent by the member: any admin may confirm it
    pay('P-0005', 150, { recordedBy: 'three@test.local', reopened: { byEmail: ME } }), pay('P-0006', 75, { recordedBy: 'three@test.local', amountFixedBy: { byEmail: ME } }),
    pay('P-0007', 75, { recordedBy: 'three@test.local', proofAddedVia: 'claude', proofAddedByEmail: ME }), pay('P-0008', 75, { recordedBy: ME, status: 'confirmed' })];
  assert.deepStrictEqual(waitingMine(list, ME), { n: 5, cents: 45050 });
  assert.deepStrictEqual(waitingMine(list, OTHER), { n: 1, cents: 7450 }, 'Claude recorded it for the other admin');
  assert.deepStrictEqual(waitingMine([], ME), { n: 0, cents: 0 });
  assert.deepStrictEqual(waitingMine(undefined, ME), { n: 0, cents: 0 });
  assert.deepStrictEqual(waitingMine(list, ''), { n: 0, cents: 0 }, 'not signed in: nothing');
});

test('the WhatsApp text: the count, the total and the link, never a name, BP number or payment number', () => {
  const link = todoLink({ origin: 'https://admin.example.test', path: '/', sid: 'demo', many: false });
  assert.strictEqual(link, 'https://admin.example.test/');
  assert.strictEqual(todoLink({ origin: 'https://admin.example.test', path: '/', sid: 'demo', many: true }), 'https://admin.example.test/?s=demo');
  assert.strictEqual(waitText({ n: 6, cents: 45000 }, link, money), '6 payments (R450) wait for a different admin to check. Please open To do: https://admin.example.test/');
  assert.strictEqual(waitText({ n: 1, cents: 7550 }, link, money), '1 payment (R75.50) waits for a different admin to check. Please open To do: https://admin.example.test/');
  const list = [pay('P-0001', 75, { recordedBy: ME, bp: 'BP-0042', member: 'Thandi Inventedson' })];
  const t = waitText(waitingMine(list, ME), link, money);
  assert.ok(!/BP-|P-\d|Thandi|Inventedson|@/.test(t), t);
  // The card on the page writes the same text (shell.js), and only from these counts.
  const shell = src('shell.js');
  assert.match(shell, /shareWa\(waitText\(w, link, \(c\) => R\(c \/ 100\), who\)\)/);
});

test('every call that files a payment recorded by an admin refreshes the count, and each recording screen shows the card', () => {
  const shell = src('shell.js');
  const set = shell.match(/const RECORDS = new Set\(\[([^\]]+)\]\)/)[1].match(/'(\w+)'/g).map((x) => x.slice(1, -1));
  // The server's calls that file a payment with recordedBy (adminpay.js filePayment, adminbankfix.js split and group).
  const server = readFileSync(new URL('../../supabase/functions/api/lib/adminpay.js', import.meta.url), 'utf8');
  const filing = [...server.matchAll(/export const (\w+) = onCall[\s\S]*?\n\}\);/g)].filter((m) => /await filePayment\(/.test(m[0])).map((m) => m[1]);
  assert.deepStrictEqual(filing.sort(), ['adminDepositAssign', 'adminRecordCash', 'adminRecordFromStatement']);
  for (const c of [...filing, 'adminBankSplit', 'adminBankGroup']) assert.ok(set.includes(c), c);
  assert.match(shell, /if \(RECORDS\.has\(name\)\) recordedNow\(\)/);
  for (const f of ['members.js', 'fixmoney.js', 'bankgap.js']) assert.match(src(f), /\$\{waitSlot\(\)\}|' \+ waitSlot\(\)/, f);
  assert.strictEqual((src('members.js').match(/waitSlot\(\)/g) || []).length, 2, 'the member page and Record a payment');
  assert.match(src('todo.js'), /waitCard\(waitingMine\(S\.todo\.payments, S\.me\.email, aloneNow\(\)\), /, 'To do > Payments to check');
  const sw = src('sw.js');
  for (const f of ['waitfor.js', 'slipkeep.js']) assert.ok(sw.includes(`'${f}'`), f);
});

/** A keeper with a clock, counted server calls and downloads. */
function keeper() {
  const t = { now: 1e12, asks: [], gets: [], made: 0, dropped: [], fail: null, drive: new Set() };
  const k = slipKeeper({
    now: () => t.now,
    ask: async (path) => { t.asks.push(path); if (t.fail === 'ask') throw new Error('no link'); return t.drive.has(path) ? { drive: 'https://drive.example.test/x' } : { url: `https://files.example.test/${path}?t=${t.asks.length}` }; },
    get: async (url) => { t.gets.push(url); if (t.fail === 'get') throw new Error('Could not open the proof.'); return { bytes: url }; },
    made: (b) => { t.made += 1; return `blob:${b.bytes}`; },
    drop: (u) => t.dropped.push(u),
  });
  return { k, t };
}
const A = 'societies/demo/payments/P-0001/slip.jpg', B = 'societies/demo/payments/P-0002/slip.jpg';

test('one slip, one download: the picture, the large view and the reading ask one link and download once, also at the same moment', async () => {
  const { k, t } = keeper();
  const [pic, read] = await Promise.all([k.picture(A), k.bytes(A)]);
  assert.strictEqual(pic, `blob:${read.bytes}`, 'shown and read from the same bytes');
  assert.strictEqual(await k.picture(A), pic, 'the large view');
  assert.strictEqual(await k.bytes(A), read, 'read again');
  assert.strictEqual((await k.link(A)).url, read.bytes, 'a PDF opened in a new tab: the same link');
  assert.deepStrictEqual([t.asks.length, t.gets.length, t.made], [1, 1, 1]);
  await k.bytes(B);
  assert.deepStrictEqual([t.asks.length, t.gets.length], [2, 2], 'each slip once');
});

test('the link is never used after its end: a slip still to download, or opened in a new tab, asks for a new one', async () => {
  const { k, t } = keeper();
  await k.link(A);
  t.now += LINK_MS - SAFE_MS - 1;
  await k.bytes(A);
  assert.deepStrictEqual([t.asks.length, t.gets.length], [1, 1], 'still fresh');
  await k.link(B);
  t.now += LINK_MS - SAFE_MS;
  await k.bytes(B);
  assert.deepStrictEqual([t.asks.length, t.gets.length], [3, 2], 'B: a new link, then the download');
  assert.match(t.gets[1], /\?t=3$/, 'downloaded with the new link');
  const before = t.asks.length;
  await k.picture(A);
  assert.strictEqual(t.asks.length, before, 'the bytes already here: no link needed for the picture');
  await k.link(A);
  assert.strictEqual(t.asks.length, before + 1, 'opened in a new tab after the end: a new link (and a new "Opened document" line)');
});

test('a failure is not kept, a slip only in Google Drive is not downloaded, and slips are dropped when their payment is done', async () => {
  const { k, t } = keeper();
  t.fail = 'get';
  await assert.rejects(k.bytes(A), /Could not open/);
  await assert.rejects(k.picture(A), /Could not open/);
  t.fail = null;
  assert.ok(await k.bytes(A), 'asked again');
  t.fail = 'ask';
  await assert.rejects(k.link(B), /no link/);
  t.fail = null;
  assert.ok((await k.link(B)).url);
  t.drive.add('societies/demo/payments/P-0003/slip.jpg');
  assert.strictEqual(await k.picture('societies/demo/payments/P-0003/slip.jpg'), null);
  assert.ok(!t.gets.some((u) => u.includes('P-0003')), 'nothing downloaded');
  const pic = await k.picture(A);
  k.keepOnly([B, null]);
  assert.deepStrictEqual(t.dropped, [pic], 'its picture freed');
  assert.strictEqual(k.size(), 0, 'B was only linked, never downloaded');
  const asks = t.asks.length;
  await k.bytes(A);
  assert.strictEqual(t.asks.length, asks + 1, 'opened again after it was dropped: asked again');
});

test(`at most ${MOST} slips are kept in memory, the oldest dropped first`, async () => {
  const { k, t } = keeper();
  for (let i = 0; i < MOST + 2; i += 1) await k.picture(`societies/demo/payments/P-${1000 + i}/slip.jpg`);
  assert.strictEqual(k.size(), MOST);
  assert.deepStrictEqual(t.dropped, ['blob:https://files.example.test/societies/demo/payments/P-1000/slip.jpg?t=1', 'blob:https://files.example.test/societies/demo/payments/P-1001/slip.jpg?t=2']);
});

test('2.79.0: the large view closed: a slip not waiting for a check is forgotten; a waiting one is kept', async () => {
  const { k, t } = keeper();
  const a = await k.picture(A), b = await k.picture(B);
  k.shut(B, [B, null]);
  k.shut('', [B]);
  assert.deepStrictEqual([t.dropped, k.size()], [[], 2], 'a waiting slip stays');
  k.shut(A, [B]);
  assert.deepStrictEqual([t.dropped, k.size()], [[a], 1], 'opened from a member page: freed');
  assert.ok(b);
  assert.match(src('todoitems.js'), /slips\.shut\(path, \(\(S\.todo \|\| \{\}\)\.payments \|\| \[\]\)\.map\(\(x\) => x\.file\)\)/, 'closing the large view asks');
});

test('2.79.0: a slip dropped while it was still downloading gets no address (nothing could free it)', async () => {
  const { k, t } = keeper();
  const p = k.picture(A);
  k.keepOnly([]);
  assert.strictEqual(await p, null);
  assert.deepStrictEqual([t.made, k.size()], [0, 0]);
});

test('the page uses the keeper for every slip it shows or reads; the reading no longer downloads by itself', () => {
  const items = src('todoitems.js');
  assert.ok(!/run\('adminFileLink'/.test(items), 'no link asked outside the keeper');
  assert.match(items, /readProof\(await slips\.bytes\(x\.file\)/);
  assert.match(items, /await slips\.picture\(b\.dataset\.thumb\)/);
  assert.match(items, /const src = await slips\.picture\(path\);/);
  assert.match(items, /openLightbox\(src, path, r\.url\);/);
  // 2.79.0: "Open in new tab" is the server's link, never the copy that Close frees.
  assert.match(items, /href="\$\{esc\(link\)\}" target="_blank" rel="noopener">Open in new tab/);
  assert.ok(!/fetch\(/.test(src('proofread.js')), 'proofread.js reads the bytes it is given');
  assert.match(src('shell.js'), /slips\.keepOnly\(payments\.map\(\(x\) => x\.file\)\)/, 'dropped when the payment is no longer waiting');
});

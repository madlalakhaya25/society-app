// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.6: payments saved on the phone without signal. All of them are kept, each is sent once (its own rid), they go when the app is
// opened again, and nothing but a final answer from the server takes one off the phone. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { savedPays, savedPayAdd, savedPayDrop, savedPayTrouble, savedHelpLost } from '../../web/member/saved.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const APP = read('web/member/app.js');
const pay = (rid, amount, bp = 'BP-0001') => ({ bp, data: { rid, amount }, at: 1 });
const err = (code, message = 'No.', more = {}) => Object.assign(new Error(message), { code, ...more });

test('a second saved payment never replaces the first; one saved by an older version is kept', () => {
  const raw = savedPayAdd(JSON.stringify(pay('a', 75)), pay('b', 80));
  assert.deepStrictEqual(savedPays(raw).map((x) => x.data.amount), [75, 80]);
  assert.deepStrictEqual(savedPays(savedPayDrop(raw, 'a')).map((x) => x.data.rid), ['b']);
  assert.strictEqual(savedPayDrop(savedPayDrop(raw, 'a'), 'b'), '');
  // 2.125.3: the same slip sent again without signal has the same number: kept once, in its place.
  assert.deepStrictEqual(savedPays(savedPayAdd(raw, pay('a', 76))).map((x) => [x.data.rid, x.data.amount]), [['a', 76], ['b', 80]]);
  for (const bad of [null, '', 'null', '{', '[]', '{}', '[null]']) assert.deepStrictEqual(savedPays(bad), [], String(bad));
});

test('only a final answer from the server takes it off the phone', () => {
  assert.strictEqual(savedPayTrouble(err('', '', { network: true })), 'stop');
  assert.strictEqual(savedPayTrouble(err('unauthenticated')), 'stop');
  for (const c of ['resource-exhausted', 'internal', 'not-found', '']) assert.strictEqual(savedPayTrouble(err(c)), 'keep', c);
  assert.strictEqual(savedPayTrouble(err('failed-precondition', 'Please check the amount.')), 'final');
  // The server's own words for what can still go later.
  const server = read('supabase/functions/api/lib/member.js'), later = [...server.matchAll(/fail\('([^']*(?:^|')?(?:Please accept |still being saved)[^']*)'\)/g)].map((m) => m[1]);
  assert.ok(later.length >= 4, String(later.length));
  for (const m of later) assert.strictEqual(savedPayTrouble(err('failed-precondition', m)), 'keep', m);
});

/** The page's own outbox code, with a made-up phone and server. */
function phone(saved, answer) {
  const src = APP.slice(APP.indexOf("const OUTBOX = 'bp-outbox';"), APP.indexOf("window.addEventListener('online'"));
  const kept = { 'bp-outbox': saved }, calls = [], el = () => ({ textContent: '', hidden: false, seen: 0, scrollIntoView() { this.seen += 1; }, classList: { toggle(_, on) { this.off = on; }, contains: () => false } }), els = {};
  const p = { calls, full: false, quiet: false, me: { bp: 'BP-0001' }, member: { token: 'x', viewing: '' }, drawn: 0, kept, els };
  const localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { if (p.full) throw new Error('full'); kept[k] = v; }, removeItem: (k) => { delete kept[k]; } };
  const $ = (id) => (els[id] = els[id] || el());
  const t = (s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);
  const call = async (fn, d) => { calls.push(d.rid); return answer(d, p); };
  const make = new Function('localStorage', '$', 't', 'call', 'p', 'member', 'navigator', 'savedPays', 'savedPayAdd', 'savedPayDrop', 'savedPayTrouble', 'renderAcct', 'endedLine', 'quietHere',
    `let ME = p.me, SENT = {}; const document = { activeElement: null }, pageNow = () => p.at || 'home'; const pageOf = (bp) => !!ME && ME.bp === bp, leaveMember = () => { ME = null; renderAcct(); };\n${src}\nreturn { outboxSave, outboxSend };`);
  return Object.assign(p, make(localStorage, $, t, call, p, p.member, { onLine: true }, savedPays, savedPayAdd, savedPayDrop, savedPayTrouble, () => { p.drawn += 1; }, () => {}, () => p.quiet));
}
const left = (p) => savedPays(p.kept['bp-outbox']).map((x) => x.data.rid);

test('all saved payments are sent, oldest first, each once; another member\'s stays', async () => {
  const p = phone(JSON.stringify([pay('a', 75), pay('z', 5, 'BP-0002'), pay('b', 80)]), (d) => ({ payNo: `P-${d.rid}` }));
  await Promise.all([p.outboxSend(), p.outboxSend()]);
  assert.deepStrictEqual([p.calls, left(p), p.drawn], [['a', 'b'], ['z'], 1]);
  assert.strictEqual(p.els.outbox.textContent, 'Your saved payments were sent: P-a, P-b.');
});

test('2.126.1: what was sent or refused is said on Pay too, with the same words, and brought into view once; never what only waits', async () => {
  const p = phone(JSON.stringify([pay('a', 75), pay('b', 80)]), (d) => { if (d.rid === 'b') throw err('resource-exhausted'); return { payNo: 'P-a' }; }); p.at = 'pay';
  await p.outboxSend(); const line = p.els['pay-sent'];
  assert.deepStrictEqual([line.textContent, line.classList.off, line.seen], ['Your saved payment was sent: P-a.', false, 1]);
  await p.outboxSend(); assert.deepStrictEqual([line.textContent, line.seen], ['Your saved payment was sent: P-a.', 1]);
  const q = phone(JSON.stringify([pay('a', 75)]), () => { throw err('', '', { network: true }); }); q.at = 'pay'; await q.outboxSend(); assert.deepStrictEqual([q.els['pay-sent'].textContent, q.els['pay-sent'].classList.off], ['', true]);
  assert.match(APP, /async function renderPay\(\) \{[\s\S]{0,160}outboxNote\(\);/, 'Pay opened within the minute says it too');
  assert.match(APP, /\['acct', 'stopnote', 'pay-sent'\]\.forEach/, 'never kept for the next member on this phone');
});

test('signal gone, or the sign-in ended: nothing is lost', async () => {
  const net = phone(JSON.stringify([pay('a', 75), pay('b', 80)]), () => { throw err('', '', { network: true }); });
  await net.outboxSend();
  assert.deepStrictEqual([net.calls, left(net), net.els['kept-n'].textContent, net.els.kept.classList.off, net.els.outbox.textContent], [['a'], ['a', 'b'], 'Open the app again with signal and your 2 payments will be sent. Sign in if asked. They count from when they reach us. Do not pay this money again.', false, '']);
  // 2.97.0: a grieving family's quiet Home keeps the one line, not a box of its own.
  net.quiet = true; await net.outboxSend();
  assert.deepStrictEqual([net.els.kept.classList.off, net.els.outbox.textContent], [true, '2 payments are saved on this phone and will be sent when you are back online.']);
  const out = phone(JSON.stringify(pay('a', 75)), (d, p) => { p.member.token = null; throw err('unauthenticated'); });
  await out.outboxSend();
  assert.deepStrictEqual([left(out), out.els.outbox.textContent, out.drawn], [['a'], 'A payment is saved on this phone. Sign in to send it.', 1]);
});

test('one the server will not take is told and taken off; the others still go; one for later stays', async () => {
  const p = phone(JSON.stringify([pay('a', 0), pay('b', 80), pay('c', 90)]), (d) => { if (d.rid === 'a') throw err('failed-precondition', 'Please check the amount.'); if (d.rid === 'b') throw err('resource-exhausted'); return { payNo: 'P-c' }; });
  await p.outboxSend();
  assert.deepStrictEqual(left(p), ['b']);
  assert.strictEqual(p.els.outbox.textContent, 'Your saved payment was sent: P-c. Your saved payment could not be sent: Please check the amount.');
  assert.deepStrictEqual([p.els['kept-n'].textContent, p.els.kept.classList.off], ['Open the app again with signal and your payment will be sent. Sign in if asked. It counts from when it reaches us. Do not pay this money again.', false], 'the one that waits, in its own box (2.97.0)');
});

test('a full phone: the member is told it was not saved, and the earlier one stays', () => {
  const p = phone(JSON.stringify(pay('a', 75)), () => {});
  p.full = true;
  assert.strictEqual(p.outboxSave({ rid: 'b', amount: 80 }), false);
  assert.deepStrictEqual(left(p), ['a']);
});

test('they are sent once the account has loaded: when the app opens, on Home, and when the signal is back', () => {
  assert.strictEqual((APP.match(/renderAcct\(\)\.then\(outboxSend\)/g) || []).length, 4, 'opening, Home, Try again, signal back');
});

// 2.57.2: a payment saved without signal that had help to finish in it, sent after the help stopped counting (a new contribution
// opened meanwhile): "Your saved payment was sent: P-…" also says the help did not go, from the server's answer (r.boost).
test('a saved payment whose help no longer counts says where the money went', () => {
  const o = { bp: 'BP-0001', data: { rid: 'a', amount: 95, boost: 'C-0003' }, at: 1, help: 20 };
  assert.deepStrictEqual(savedHelpLost(o, { payNo: 'P-0101', boost: 0, items: ['L-0009'] }), { amount: 20, owes: true });
  assert.deepStrictEqual(savedHelpLost(o, { payNo: 'P-0101', boost: 0, items: ['ADV1'] }), { amount: 20, owes: false });
  assert.deepStrictEqual(savedHelpLost(o, { payNo: 'P-0101', boost: 0, items: [] }), { amount: 20, owes: false });
  // One saved before 2.57.2 has no help amount: the words without it.
  assert.deepStrictEqual(savedHelpLost({ ...o, help: undefined }, { boost: 0, items: ['L-0009'] }), { amount: 0, owes: true });
  // Nothing to say: the help went, there was no help, or an older answer without boost.
  assert.strictEqual(savedHelpLost(o, { boost: 20, items: ['L-0009'] }), null);
  assert.strictEqual(savedHelpLost({ ...o, data: { rid: 'a', amount: 95 } }, { boost: 0, items: ['L-0009'] }), null);
  assert.strictEqual(savedHelpLost(o, { items: ['L-0009'] }), null);
  // The page keeps the help amount with the saved payment and says it after "Your saved payment was sent".
  assert.match(APP, /const meant = help\.length \? helpGive\(\) : 0;[\s\S]*outboxSave\(data, meant, bp\)/);
  assert.match(APP, /const x = savedHelpLost\(o, r\); if \(x\) lost\.push\(helpLostWords\(x\)\)/);
  assert.match(APP, /t\('Your saved payment was sent: \{no\}\.', \{ no: sent\[0\] \}\), \.\.\.lost\)/);
});

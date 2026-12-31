// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.123.0, the status list on Home: what the header and the three rows say in every state (web/member/status.js). Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { statusCard, peopleNow, lastPayment, sentences } from '../../web/member/status.js';

const read = (p) => readFileSync(new URL('../../web/member/' + p, import.meta.url), 'utf8');
const app = read('app.js'), css = read('style.css');
const FINE = { list: false, hold: '', paused: '', fee: false, owed: 0, late: 0, covered: false, checking: false, listed: true, mainWait: false, back: false, people: { on: 6, wait: 0, sure: true }, last: 'confirmed' };
const says = (more) => { const c = statusCard({ ...FINE, ...more }); return [c.head, c.contrib && c.contrib.say, c.support && c.support.say, c.last && c.last.say]; };
const full = (more) => statusCard({ ...FINE, ...more });

test('all paid, and something owed: in time, late', () => {
  assert.deepStrictEqual(says({}), ['ok', 'paid', 'on', 'confirmed']);
  assert.strictEqual(full({}).id, 'okcard');
  assert.deepStrictEqual(says({ owed: 2 }), ['owe', 'owed', 'on', 'confirmed']);
  assert.strictEqual(full({ owed: 1 }).id, 'owecard');
  assert.strictEqual(full({ owed: 1 }).contrib.tone, 'owe');
  // Late before the hold check ran: red, and no "On" that is about to be untrue.
  const late = full({ owed: 2, late: 1 });
  assert.deepStrictEqual([late.head, late.sign, late.contrib.tone, late.support.say], ['owe', 'warn', 'bad', 'late']);
});

test('the last payment is always as it is now; none: no row', () => {
  assert.deepStrictEqual(says({ checking: true, covered: true, last: 'to-check' }), ['sent', 'covered', 'on', 'checking']);
  assert.deepStrictEqual(says({ owed: 1, checking: true, covered: true, last: 'to-check' }), ['owe', 'owed', 'on', 'checking'], 'what is still owed comes first');
  assert.deepStrictEqual(says({ owed: 1, last: 'rejected' }), ['owe', 'owed', 'on', 'rejected']);
  for (const s of ['rejected', 'undone']) assert.deepStrictEqual([full({ last: s }).last.say, full({ last: s }).last.tone], [s, 'bad']);
  assert.strictEqual(full({ last: '' }).last, null);
});

test('on hold, in every way: the header and Family support say so; never "On"', () => {
  for (const hold of ['pay', 'sent', 'unclear', 'credit']) {
    for (const more of [{}, { owed: 2, late: 1 }, { checking: true, covered: true, last: 'to-check' }, { back: true }, { mainWait: true }, { paused: 'owe', fee: true, owed: 1 }]) {
      const c = full({ hold, ...more });
      assert.deepStrictEqual([c.head, c.sign, c.support.say, c.support.tone], ['hold', 'warn', 'hold', 'bad'], hold + JSON.stringify(more));
    }
  }
  assert.strictEqual(full({ hold: 'pay', owed: 1, late: 1 }).id, 'owecard');
  assert.strictEqual(full({ hold: 'credit', owed: 1, late: 1 }).id, 'waycredit');
  // The 72 hours after it: from when, and what is owed since then comes first in the header.
  assert.deepStrictEqual(says({ hold: 'gap' }), ['gap', 'paid', 'gap', 'confirmed']);
  assert.deepStrictEqual(says({ hold: 'gap', owed: 1 }), ['owe', 'owed', 'gap', 'confirmed']);
  // A new member's own wait can end after that day; the joining fee and a pause come before it: never a day that is too early.
  assert.deepStrictEqual(says({ hold: 'gap', mainWait: true, waitLater: true, people: { on: 3, wait: 2, sure: true } }), ['from', 'paid', 'from', 'confirmed']);
  assert.deepStrictEqual(says({ hold: 'gap', fee: true, covered: true, last: 'to-check', checking: true }), ['todo', 'covered', 'fee', 'checking']);
  assert.deepStrictEqual(says({ hold: 'gap', fee: true, paused: 'sent', covered: true }), ['paused', 'covered', 'paused', 'confirmed']);
  assert.deepStrictEqual(says({ back: true }), ['again', 'paid', 'on', 'confirmed']);
});

test('the joining fee, a paused membership, no family list, the waiting list', () => {
  assert.deepStrictEqual(says({ fee: true, owed: 1, listed: false, last: '' }), ['owe', 'owed', 'fee', null]);
  assert.deepStrictEqual(says({ fee: true, covered: true, checking: true, last: 'to-check' }), ['todo', 'covered', 'fee', 'checking']);
  assert.deepStrictEqual(says({ fee: true, paused: 'owe', owed: 1, late: 1 }), ['owe', 'owed', 'paused', 'confirmed']);
  assert.deepStrictEqual(says({ fee: true, paused: 'sent', covered: true, checking: true, last: 'to-check' }), ['paused', 'covered', 'paused', 'checking']);
  assert.deepStrictEqual(says({ listed: false, people: { on: 1, wait: 0, sure: true } }), ['todo', 'paid', 'on', 'confirmed']);
  const list = full({ list: true, last: '' });
  assert.deepStrictEqual([list.head, list.contrib, list.support, list.last], ['list', null, null, null], 'nothing is owed or supported before a place opens');
  assert.strictEqual(full({ list: true, last: 'to-check' }).last.say, 'checking');
});

test('the waiting period: from when, never "On" for somebody who still waits', () => {
  assert.deepStrictEqual(says({ mainWait: true, people: { on: 0, wait: 5, sure: true } }), ['from', 'paid', 'from', 'confirmed']);
  assert.deepStrictEqual(says({ mainWait: true, people: { on: 2, wait: 3, sure: true } }), ['from', 'paid', 'on', 'confirmed'], 'a list taken over: the others are supported already');
  assert.strictEqual(full({ mainWait: true, people: { on: 2, wait: 3, sure: false } }).support.say, 'from', 'not sure: their own day, no count');
  assert.strictEqual(full({ people: { on: 4, wait: 1, sure: false } }).support.say, 'yes', 'supported, with no count');
  assert.strictEqual(full({ people: { on: 0, wait: 2, sure: true } }).support.say, 'wait');
  assert.strictEqual(full({ people: { on: 0, wait: 0, sure: true } }).support, null);
  assert.deepStrictEqual(says({ mainWait: true, back: true, people: { on: 0, wait: 2, sure: true } })[0], 'from');
});

test('"On" only when nothing stands in the way of support today', () => {
  const pick = { hold: ['', 'pay', 'sent', 'unclear', 'credit', 'gap'], paused: ['', 'owe', 'sent'], fee: [false, true], late: [0, 1], on: [0, 3] };
  for (const hold of pick.hold) for (const paused of pick.paused) for (const fee of pick.fee) for (const late of pick.late) for (const on of pick.on) {
    const s = full({ hold, paused, fee, late, owed: late, people: { on, wait: 1, sure: true } }).support;
    if (['on', 'yes'].includes(s.say)) assert.deepStrictEqual([hold, paused, fee, late, on], ['', '', false, 0, 3]);
  }
});

test('how many people: only those supported today; not sure without a date, or after a request that was made for them', () => {
  const p = (waiting, listed = '2026-11-12', asked = false) => ({ waiting, listed, asked });
  assert.deepStrictEqual(peopleNow([p(false), p(false), p(true)]), { on: 2, wait: 1, sure: true });
  assert.strictEqual(peopleNow([p(false), p(false, '')]).sure, false);
  assert.strictEqual(peopleNow([p(false), p(false, '2026-11-12', true)]).sure, false);
  assert.deepStrictEqual(peopleNow([]), { on: 0, wait: 0, sure: true });
});

test('the last payment: one being checked, else the newest; help given counts; never a top-up or money paid ahead that was used', () => {
  const p = (no, status, more = {}) => ({ no, status, amount: 75, ...more });
  assert.strictEqual(lastPayment([p('b', 'confirmed'), p('a', 'to-check')]).no, 'a');
  assert.strictEqual(lastPayment([p('b', 'rejected'), p('a', 'confirmed')]).no, 'b');
  assert.strictEqual(lastPayment([p('t', 'to-check', { topUp: 'x' }), p('c', 'confirmed', { credit: true }), p('h', 'confirmed', { items: [], helps: [{ no: 'x', amount: 20 }] })]).no, 'h');
  assert.strictEqual(lastPayment([]), null);
  assert.strictEqual(lastPayment(undefined), null);
});

test('the sentences the card takes from longer ones are there in every language', async () => {
  const parts = { 'All paid. Your family is supported.': 2, 'You are on the waiting list. An admin will let you know when a place opens.': 2, 'Your membership is paused.': 1, 'Your family is supported again.': 1,
    'To be fully active: {things}.': 1, 'We have your payment. This is the way back.': 2, 'All paid. You are supported from {date}. New members are supported three months after they join.': 3,
    'All paid. You are supported from {date}. New members are supported {days} days after they join.': 3, 'All paid. You and your family are supported from {date}. After a member comes back, the whole family waits three months.': 3,
    'All paid. You and your family are supported from {date}. After a member comes back, the whole family waits {days} days.': 3 };
  const dicts = Object.fromEntries(await Promise.all(['zu', 'xh', 'st', 'tn'].map(async (l) => [l, (await import(`../../web/member/lang/${l}.js`)).default])));
  for (const [k, n] of Object.entries(parts)) {
    assert.ok(app.includes(`t('${k}'`), k);
    for (const text of [k, ...Object.values(dicts).map((d) => d[k])]) assert.strictEqual(sentences(text).length, n, text);
  }
});

test('Home draws it: a heading, a list, signs that say nothing to a screen reader, no beads of their own, and the app keeps it offline', () => {
  const card = app.slice(app.indexOf('function homeCard('), app.indexOf('\n}\n', app.indexOf('function homeCard(')));
  assert.match(card, /<h2>\$\{esc\(statusHead\(/);
  assert.match(card, /<ul class="sc-r" role="list">/);
  assert.match(card, /<div class="beadline" aria-hidden="true">/);
  assert.doesNotMatch(card, /[oO]wnBeads|welcomeCard/);
  assert.match(css, /\.sc-h\{[^}]*background:var\(--deep\);color:var\(--on-dark\)/, 'dark in every look (--navy is light at night)');
  assert.match(read('sw.js'), /'status\.js'/);
});

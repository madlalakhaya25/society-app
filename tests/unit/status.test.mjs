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
  assert.match(read('theme.css'), /\.sc-h\{[^}]*background:var\(--deep\);color:var\(--on-dark\)/, 'dark in every look (--navy is light at night)');
  assert.match(read('sw.js'), /'status\.js'/);
});

/* ---------- the independent review of 31 Dec 2026: the real card, drawn by the page's own functions (cut from app.js) ---------- */
const DAY = 864e5, NOW = Date.now(), iso = (n) => new Date(NOW + n * DAY).toISOString(), ts = (n) => ({ toMillis: () => NOW + n * DAY });
/** One top-level function or const of the page, as it is written there ('' when the page does not have it). */
const cut = (name) => {
  const i = app.search(new RegExp(`^(?:const ${name} =|function ${name}\\()`, 'm')); if (i < 0) return '';
  const lines = app.slice(i).split('\n'); let j = 1;
  for (; j < lines.length; j++) { try { new Function(lines.slice(0, j).join('\n')); if (!/^\s+[.?:+|&]/.test(lines[j])) break; } catch { /* not the whole of it yet */ } }
  return lines.slice(0, j).join('\n');
};
const NAMES = ['myAcct', 'num', 'msOf', 'dueMsOf', 'ms', 'owedNow', 'isLate', 'stillLate', 'homeWay', 'partWords', 'homeState', 'aheadLine', 'holdLine', 'dueWords', 'soonLine', 'wayString', 'wayWords', 'peopleHere', 'firstDay', 'holdKind', 'paysNow', 'ownDue', 'lateNow', 'sentLate',
  'oneLine', 'oweWords', 'supportWords', 'supportRow', 'lastRow', 'statusNotes', 'statusHead', 'refHere', 'standing', 'homeCard', 'isMain', 'waitDay', 'whyTxt', 'topUpTxt', 'payStatLine', 'drawHoldPick'];
const parts = Object.assign({}, ...await Promise.all(['status', 'wayback', 'holdtext', 'streak', 'money', 'waiting', 'fmt', 'payreasons'].map((f) => import(`../../web/member/${f}.js`))));
/** Home's card as { head, rows: { label: words }, small, text, buttons, pick } for a member (more: their record), contributions and payments. */
function home(more, calls = [], payments = []) {
  const ME = { bp: 'BP-0001', status: 'active', name: 'Test', surname: 'Person', joinedAt: iso(-300), regFee: { status: 'paid' }, family: [{ id: 'a', name: 'Kid Person', addedAt: iso(-200) }], calls: {}, ...more };
  const day = (v) => (v ? parts.fmtDay(v, 'en-ZA') : ''), env = { ...parts, ME, SOC: { regFee: 65, levy: 75, ...(more.soc || {}) }, ACCT: { bp: ME.bp, calls, allCalls: calls, closedOk: true, payments }, t: (s, v = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)),
    esc: String, mask: (x) => x || '', callWho: () => '', icon: () => '', beadSign: () => '', newsOn: () => false, shortDay: day, whenDay: (v) => (v ? parts.fmtWhen(v, 'en-ZA') : '') };
  const box = { innerHTML: '', querySelectorAll: () => [], querySelector: () => null };
  Object.assign(env, { $: (id) => (id === 'holdpick' ? box : id === 'pk-other' ? {} : null), askBuddy: () => {}, choosePick: () => {} });
  const page = new Function(...Object.keys(env), `${NAMES.map(cut).join('\n')}\nreturn { homeCard, homeState, drawHoldPick, early: () => { ACCT = null; return holdLine([], true); } };`)(...Object.values(env));
  const html = page.homeCard(page.homeState()), words = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const lis = [...html.matchAll(/<li class="[^"]*"><div><span class="lb">(.*?)<\/span>(.*?)<\/div><\/li>/g)];
  return { html, buttons: [...html.matchAll(/<button class="(btn[^"]*)" type="button" data-go="pay"([^>]*)>(.*?)<\/button>/g)].map((m) => [words(m[3]), m[1], m[2].trim()]), pick: (c) => { page.drawHoldPick(c); return words(box.innerHTML); },
    small: Object.fromEntries(lis.map((m) => [m[1], [...m[2].matchAll(/<small>(.*?)<\/small>/g)].map((x) => words(x[1]))])), bold: Object.fromEntries(lis.map((m) => [m[1], [...m[2].matchAll(/<p class="([^"]*)"><b>(.*?)<\/b>/g)].map((x) => [x[1], words(x[2])])])),
    head: words(html.match(/<h2>(.*?)<\/h2>/)[1]), text: words(html),
    rows: Object.fromEntries(lis.map((m) => [m[1], words(m[2])])), early: page.early };
}
const call = (more) => ({ id: 'L-9001', person: 'Old Person', amount: 75, open: true, openedAt: ts(-6), due: ts(-1), ...more });
const paying = (no, at, more = {}) => ({ no, status: 'to-check', amount: 75, items: ['L-9001'], plan: { paid: ['L-9001'], took: {} }, receivedAt: ts(at), ...more });
const LATE = "Unpaid contributions put your family's support on hold.";

test('in the 72 hours after a hold with something late again: never a day support is back, or "Everything late is paid"', () => {
  const ended = { holds: [{ callId: 'L-9000', since: iso(-10), until: iso(-1), endedBy: 'payment' }], calls: { 'L-9000': 'paid' } };
  assert.match(home(ended).rows['Family support'], /^Supported from .* The 72-hour gap$/, 'nothing late: as before');
  const owing = home(ended, [call()]), sent = home(ended, [call()], [paying('P-9001', -0.1)]);
  assert.strictEqual(owing.head, 'You owe R75');
  assert.strictEqual(sent.head, 'Your payment arrived');
  for (const c of [owing, sent]) {
    assert.strictEqual(c.rows['Family support'], LATE);
    assert.doesNotMatch(c.text, /Supported from|is back from|Everything late is paid|Please also pay/);
  }
  assert.deepStrictEqual(says({ hold: 'gap', owed: 1, late: 1 }), ['owe', 'owed', 'late', 'confirmed']);
  assert.deepStrictEqual(says({ hold: 'gap', sentLate: true, checking: true, covered: true, last: 'to-check', mainWait: true, waitLater: true }), ['sent', 'covered', 'late', 'checking']);
});

test('a contribution that closed before its due time and is kept owing is late only after that time', () => {
  const kept = (due, more = {}) => ({ arrears: { 'L-9001': { amount: 75, person: 'Old Person', openedAt: iso(-2), due: iso(due), ...more } } }), list = (due) => [call({ open: false, kept: true, openedAt: ts(-6), due: ts(due) })];
  const c = home(kept(3), list(3));
  assert.match(c.rows.Contributions, /^R75 to pay by .* For the late Old Person 3 days to go$/);
  assert.strictEqual(c.rows['Family support'], 'On, for 2 people');
  assert.match(home(kept(-1), list(-1)).rows.Contributions, /^R75 is late .*was due/);
  assert.match(home(kept(-1, { extraUntil: iso(2) }), list(-1)).rows.Contributions, /You have until/, 'extra time kept when it closed');
  assert.match(home({ ...kept(3), onHold: { callId: 'L-9001', since: iso(-1) } }, list(3)).rows.Contributions, /^R75 is late/, 'what the hold is for');
});

test('the last payment is the one with the newest decision; an undo for 7 days, then the day it was first decided', () => {
  const p = (no, status, got, decided, more = {}) => ({ no, status, amount: 75, receivedAt: ts(got), ...(decided === null ? {} : { decidedAt: ts(decided) }), ...more });
  const no = (...list) => lastPayment(list, (v) => (v ? v.toMillis() : 0), NOW).no;
  const copy = p('P-9002', 'rejected', -2, -1), first = p('P-9001', 'confirmed', -3, -0.1);
  assert.match(home({}, [], [copy, first]).rows['Last payment'], /^R75, confirmed /, 'a copy was not accepted, then the first one was confirmed');
  assert.match(home({}, [], [p('P-9002', 'rejected', -2, -0.1), p('P-9001', 'confirmed', -3, -1)]).rows['Last payment'], /^R75, not accepted/);
  // An old payment undone: told for its 7 days, then the newer confirmed one is back.
  const undone = (at) => p('P-9001', 'undone', -60, -59, { undoneAt: ts(at) }), newer = p('P-9002', 'confirmed', -20, -19);
  assert.match(home({}, [], [newer, undone(-6.9)]).rows['Last payment'], /^R75, undone Payment P-9001 \(R75\) was undone/);
  assert.match(home({}, [], [newer, undone(-7.1)]).rows['Last payment'], /^R75, confirmed /);
  assert.strictEqual(no(undone(-30)), 'P-9001', 'the only one: it stays');
  assert.strictEqual(no(p('P-9003', 'undone', -20, -19, { undoneAt: ts(-10) }), p('P-9001', 'confirmed', -60, -59)), 'P-9003', 'it was the last one: it stays, never an older one as if nothing happened');
  assert.strictEqual(no(p('P-9004', 'confirmed', -1, -0.5), undone(-2)), 'P-9004', 'confirmed after the undo');
  // A copy (or a bank test) not accepted after the real one was confirmed: told for 7 days. Any other reason stays: that money did not count.
  const real = p('P-9001', 'confirmed', -30, -29), refused = (at, memberWhy) => p('P-9002', 'rejected', -29, at, { memberWhy });
  assert.strictEqual(no(refused(-6.9, 'double'), real), 'P-9002');
  assert.strictEqual(no(refused(-7.1, 'double'), real), 'P-9001');
  assert.strictEqual(no(refused(-7.1, 'test'), real), 'P-9001');
  assert.strictEqual(no(refused(-7.1, 'unclear'), real), 'P-9002');
  assert.strictEqual(no(refused(-7.1, 'double')), 'P-9002', 'nothing confirmed: it stays');
  // No date: the day it reached us; no dates at all: newest first, as given.
  assert.strictEqual(no(p('P-9002', 'confirmed', -2, null), p('P-9001', 'rejected', -5, -4)), 'P-9002');
  assert.strictEqual(no(p('P-9002', 'undone', -2, null), p('P-9001', 'confirmed', -5, -1)), 'P-9001');
  assert.strictEqual(no(newer, p('P-9005', 'to-check', -40, null)), 'P-9005', 'one being checked is always first');
});

test('a payment that reached us after the due time does not keep Family support "On" while it waits', () => {
  const row = (more, calls, payments) => home(more, calls, payments).rows['Family support'], ON = 'On, for 2 people';
  const late = home({}, [call()], [paying('P-9001', -0.5)]);
  assert.deepStrictEqual([late.head, late.rows.Contributions, late.rows['Family support']], ['Your payment arrived', 'Nothing more to pay now', LATE]);
  assert.strictEqual(row({}, [call()], [paying('P-9001', -1.5)]), ON, 'in time: the admins were only slower');
  assert.strictEqual(row({}, [call({ due: ts(2) })], [paying('P-9001', -0.5)]), ON, 'not due yet');
  assert.strictEqual(row({ extra: { 'L-9001': { until: iso(1) } } }, [call()], [paying('P-9001', -0.5)]), ON, 'extra time');
  assert.strictEqual(row({ extra: { 'L-9001': { until: iso(-0.5) } } }, [call()], [paying('P-9001', -0.7)]), ON, 'before the end of extra time');
  assert.strictEqual(row({ extra: { 'L-9001': { until: iso(-0.5) } } }, [call()], [paying('P-9001', -0.2)]), LATE, 'after it');
  const part = (no, at, n) => paying(no, at, { amount: n, plan: { paid: [], took: { 'L-9001': n } } });
  assert.strictEqual(row({}, [call()], [part('P-9002', -0.5, 45), part('P-9001', -1.5, 30)]), LATE, 'only a part in time');
  assert.strictEqual(row({}, [call()], [part('P-9002', -1.2, 45), part('P-9001', -1.5, 30)]), ON, 'both parts in time');
  assert.strictEqual(row({ arrears: { 'L-9001': { amount: 75, due: iso(-1), undone: 'P-9001' } } }, [call({ open: false })], [paying('P-9001', -0.5)]), ON, 'owed again after an undo: no hold while it is checked again (rules.arrearsLate)');
});

test('nobody supported today and someone still waiting: the header only says that all is paid', () => {
  const soc = { waitFrom: iso(-30).slice(0, 10) }, kid = { family: [{ id: 'a', name: 'Kid Person', addedAt: iso(-3) }] };
  const c = home({ soc, mainDeceasedAt: iso(-40), ...kid });
  assert.deepStrictEqual([c.head, c.rows['Family support']], ['All paid', '1 person is still waiting']);
  assert.strictEqual(home({ soc, ...kid }).head, 'Your family is supported', 'the main member is supported');
  assert.strictEqual(full({ people: { on: 0, wait: 2, sure: true }, back: true }).head, 'paid', 'not "supported again" either');
  assert.strictEqual(full({ people: { on: 0, wait: 2, sure: true } }).id, 'okcard');
});

/* ---------- the design review and the owner's choice of 31 Dec 2026 ---------- */
const SOC3 = { waitFrom: iso(-31).slice(0, 10), wait3From: iso(-11).slice(0, 10) }, day = (n) => parts.fmtDay(n, 'en-ZA').replace(/\u00a0/g, ' ');
/** Joined 9 days ago with the family: everybody waits three months. */
const NEWM = { soc: SOC3, joinedAt: iso(-9), family: [{ id: 'a', name: 'Kid Person', addedAt: iso(-9) }] }, HELD = { onHold: { callId: 'L-9001', since: iso(-1) } };
const theirDay = day(parts.waitEnd(parts.saDay(NOW - 9 * DAY), SOC3));
const L2 = call({ id: 'L-9002', person: 'Second Person', openedAt: ts(-1), due: ts(4) });

test('on hold, or in the 72 hours after it, inside their own waiting period: one day everywhere, the later one', () => {
  const days = (c) => [...new Set(c.text.match(/[A-Z][a-z]{2}, \d+ [A-Z][a-z]+(?: \d{4})?(?!, \d\d:)/g) || [])].filter((d) => !c.rows.Contributions.includes(d));
  for (const [name, c] of Object.entries({ pay: home({ ...NEWM, ...HELD }, [call()]), more: home({ ...NEWM, ...HELD }, [call(), L2]), sent: home({ ...NEWM, ...HELD }, [call()], [paying('P-9001', -0.1)]),
    gap: home({ ...NEWM, calls: { 'L-9000': 'paid' }, holds: [{ callId: 'L-9000', since: iso(-3), until: iso(-0.5), endedBy: 'payment' }] }) })) {
    assert.deepStrictEqual(days(c), [theirDay], `${name}: ${c.text}`);
    assert.match(c.text, name === 'gap' ? /^You are supported from/ : /(If you pay R\d+ today|Once it is checked), support is back from/, name);
  }
  // What falls due before that day must be paid too, or support goes on hold again.
  assert.match(home({ ...NEWM, ...HELD }, [call(), L2]).text, /If you pay R150 today, support is back from/);
  // Somebody on the list who does not wait is supported as soon as the hold is over: that day stays, and the member's own day is said by itself.
  const mixed = home({ ...NEWM, ...HELD, family: [{ id: 'a', name: 'Kid Person', addedAt: iso(-200) }] }, [call()]), soon = day(parts.backFrom(NOW));
  assert.ok(mixed.text.includes(`support is back from ${soon}`), mixed.text);
  assert.strictEqual(mixed.rows['Family support'], `On hold You are supported from ${theirDay}`);
  assert.ok(home(HELD, [call()]).text.includes(`support is back from ${soon}`), 'nobody waits: as before');
});

test('the three choices are not asked for when there is nothing to pay now; an answer already given stays', () => {
  const none = { state: 'none', amount: 75, mayStay: true, today: iso(0).slice(0, 10), last: iso(14).slice(0, 10) };
  assert.match(home(HELD, [call()]).pick(none), /Cannot pay it all today\?.*I need help/);
  const credit = home({ ...HELD, credit: 150 }, [call()]), sent = home(HELD, [call()], [paying('P-9001', -0.1)]);
  for (const c of [credit, sent]) {
    assert.deepStrictEqual(c.buttons, []);
    assert.strictEqual(c.pick(none), '');
    assert.match(c.pick({ ...none, state: 'help' }), /^Thank you for telling us/);
  }
});

test('paused and the joining fee: a short value, and everything the member was told in the small line', () => {
  const p = (status, payments) => home({ regFee: { status, due: iso(-1) } }, [], payments), fee = (due) => home({ regFee: { status: 'unpaid', due: iso(due) } });
  const owes = p('unpaid', []), sent = p('unpaid', [paying('P-9001', -0.1, { amount: 65, items: ['REG'], plan: undefined })]);
  assert.deepStrictEqual(owes.bold['Family support'], [['ln red', 'Your membership is paused']]);
  assert.deepStrictEqual(owes.small['Family support'], ['Your membership is paused until your joining fee is paid and checked.']);
  assert.deepStrictEqual(sent.bold['Family support'], [['ln red', 'Your membership is paused']]);
  assert.deepStrictEqual(sent.small['Family support'], ['Thank you, your joining fee is being checked. Your membership is paused until an admin confirms it.']);
  assert.deepStrictEqual(fee(4).bold['Family support'], [['ln txt', 'Support starts when an admin confirms your joining fee.']]);
  assert.match(read('theme.css'), /\.sc-r \.ln\.txt b\{font-size:var\(--fs-body\);font-weight:400/);
});

test('each thing said about what is owed, and the payment number, is on a line of its own: no loose dot', () => {
  const c = home({ part: { 'L-9002': 30 } }, [call(), L2], [paying('P-9009', -0.1, { items: ['L-9002'], amount: 10, plan: { paid: [], took: { 'L-9002': 10 } } })]);
  assert.doesNotMatch(c.html.replace(/<details[\s\S]*<\/details>/, ''), / · /);
  assert.deepStrictEqual(c.small.Contributions, ['For the late Old Person', `was due ${day(NOW - DAY)}`, 'For the late Second Person', '4 days to go', 'R30 already paid', 'R10 sent, being checked']);
  assert.deepStrictEqual(c.small['Last payment'], ['P-9009', 'You do not need to send it again.']);
});

test('on hold, the payment that ends the hold is the first and filled button; everywhere else everything is', () => {
  const NOWB = 'Pay R150 now', FIRST = 'Pay R75 first', first = 'data-first="1"', old = [[NOWB, 'btn', ''], [FIRST, 'btn btn2', first]];
  const hold = home(HELD, [call(), L2]);
  assert.deepStrictEqual(hold.buttons, [[FIRST, 'btn', first], [NOWB, 'btn btn2', '']]);
  assert.match(hold.text, /If you pay R75 today, support is back from [^P]* Pay R75 first Pay R150 now/, 'right under the sentence with the same amount');
  // Two are late: R75 does not end the hold, so all of it stays first, as the sentence says.
  const two = home({ onHold: { callId: 'L-9001', also: ['L-9002'], since: iso(-1) } }, [call(), call({ id: 'L-9002', openedAt: ts(-5.5), due: ts(-0.4) })]);
  assert.match(two.text, /If you pay R150 today/);
  assert.deepStrictEqual(two.buttons, old);
  assert.deepStrictEqual(home(HELD, [call()]).buttons, [['Pay R75 now', 'btn', '']], 'one contribution: one button');
  assert.deepStrictEqual(home({}, [call({ due: ts(2) }), L2]).buttons, [[NOWB, 'btn', '']], 'not on hold');
});

test('My family opened before the account is here: in the 72 hours of a family that still waits, the day is the later one', () => {
  const holds = [{ callId: 'L-9000', since: iso(-3), until: iso(-0.5), endedBy: 'payment' }], calls = { 'L-9000': 'paid' };
  const day = (html) => html.replace(/\u00a0/g, ' ').match(/back from (.*?)\./)[1];
  const waits = home({ ...NEWM, calls, holds }), older = home({ calls, holds });
  assert.strictEqual(day(waits.early()), waits.head.replace(/^.* from /, ''), 'the same day as the card on Home');
  assert.notStrictEqual(day(waits.early()), day(older.early()), 'nobody waits: the day after the 72 hours');
});

test('2.127.0: the reference with a Copy button under the Pay button, only while there is something to pay', () => {
  const ref = (c) => (c.html.match(/<div class="refbig">.*?<\/div>/g) || []).join('|'), SAYS = 'In your bank app, change the saved reference for our account to this number.';
  const owes = home({}, [call({ due: ts(3) })]);
  assert.match(ref(owes), /^<div class="refbig"><span>Your payment reference<\/span><b>BP-0001<\/b><button class="cpy" type="button" data-copy="BP-0001"[^|]*$/, 'once');
  assert.ok(ref(owes).includes(SAYS));
  assert.ok(owes.html.indexOf('data-go="pay"') < owes.html.indexOf('refbig'), 'the Pay button stays where it was');
  assert.ok(ref(home({ onHold: { callId: 'L-9001', since: iso(-1) } }, [call()])), 'on hold, with something to pay');
  for (const c of [home({}), home({}, [call()], [paying('P-9001', -2)]), home({ onHold: { callId: 'L-9001', since: iso(-1) }, credit: 75 }, [call()])]) { assert.strictEqual(ref(c), ''); assert.strictEqual(c.buttons.length, 0); }
});

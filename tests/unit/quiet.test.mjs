// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.79.0: the quiet Home (web/member/quiet.js): when it starts, when it ends, which words a request gets, and that nothing cheerful
// or asking is drawn while it is on. Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { QUIET_DAYS, quietMarks, quietNow, quietState, quietSteps, quietCalled } from '../../web/member/quiet.js';

const DAY = 864e5, NOW = Date.parse('2026-12-24T10:00:00Z');
const msOf = (v) => (v ? Date.parse(v) || 0 : 0);
const ago = (n) => new Date(NOW - n * DAY).toISOString();
const day = (n) => ago(n).slice(0, 10);
const me = (fam = [], extra = {}) => ({ bp: 'BP-0101', name: 'Lindiwe', surname: 'Sample', family: fam, ...extra });
const gran = (x = {}) => ({ id: 'f1', name: 'Gladys Sample', requestNo: 'C-0014', ...x });
const req = (x = {}) => ({ no: 'C-0014', status: 'pending', person: 'Gladys', received: ago(3), checked: '', due: '', paid: '', amount: 0, ...x });
const quiet = (m, list) => quietNow(m, list, NOW, msOf);

test('30 days, the same as the server', () => {
  const pledge = readFileSync(new URL('../../supabase/functions/api/lib/pledge.js', import.meta.url), 'utf8');
  assert.strictEqual(Number(pledge.match(/const QUIET_DAYS = (\d+);/)[1]), QUIET_DAYS);
});

test('quiet while a request is open, however long it takes', () => {
  for (const status of ['pending', 'approved', 'disputed']) {
    const q = quiet(me([gran()]), [req({ status, received: ago(200) })]);
    assert.ok(q, status);
    assert.deepStrictEqual(q.names, ['Gladys Sample'], 'the full name from the family list');
  }
  assert.strictEqual(quiet(me(), []), null, 'no death');
});

test('paid: quiet until 30 days after the death, then the usual Home', () => {
  const paid = req({ status: 'paid', paid: ago(1), amount: 15000 });
  assert.ok(quiet(me([gran({ deceasedAt: day(20) })]), [paid]));
  assert.strictEqual(quiet(me([gran({ deceasedAt: day(31) })]), [paid]), null);
  // The record no longer names the request (the next of kin took over): from the day it was paid, and only that long.
  assert.ok(quiet(me(), [paid]));
  assert.strictEqual(quiet(me(), [{ ...paid, paid: ago(31) }]), null);
});

test('not accepted: quiet for 30 days from the report, and not once the same person is reported again', () => {
  const m = me([{ id: 'f1', name: 'Gladys Sample', rejectedNo: 'C-0014' }]);
  const no = req({ status: 'rejected' });
  assert.deepStrictEqual(quiet(m, [no]).names, ['Gladys Sample']);
  assert.strictEqual(quiet(m, [{ ...no, received: ago(31) }]), null);
  const again = req({ no: 'C-0015', status: 'pending' });
  assert.deepStrictEqual(quiet(me([gran({ requestNo: 'C-0015', nameRejectedNo: 'C-0014' })]), [again, no]).list.map((r) => r.no), ['C-0015']);
});

test('a recent death with no request in the list is still quiet, and the main member’s name is used for the main member', () => {
  const q = quiet(me([{ id: 'f1', name: 'Gladys Sample', deceasedAt: day(5) }]), []);
  assert.deepStrictEqual([q.list, q.names], [[], ['Gladys Sample']]);
  assert.deepStrictEqual(quiet(me([], { mainDeceasedAt: day(2), mainRequestNo: 'C-0014' }), [req({ status: 'approved' })]).names, ['Lindiwe Sample']);
  // Two deaths: both named, each once.
  const two = quiet(me([gran(), { id: 'f2', name: 'Sipho Sample', requestNo: 'C-0016' }]), [req(), req({ no: 'C-0016', person: 'Sipho' })]);
  assert.deepStrictEqual(two.names, ['Gladys Sample', 'Sipho Sample']);
});

test('no signal: only what the record makes certain, so a grieving family never sees "All paid"', () => {
  assert.deepStrictEqual(quiet(me([gran()]), null), { list: [], names: ['Gladys Sample'] }, 'a request number and no date of death: being checked');
  assert.ok(quiet(me([gran({ deceasedAt: day(3) })]), null));
  assert.strictEqual(quiet(me([gran({ deceasedAt: day(90) })]), null), null);
  assert.strictEqual(quiet(me(), null), null);
});

test('the server is asked only when the record could make Home quiet', () => {
  assert.strictEqual(quietMarks(me([{ id: 'f1', name: 'Nomsa Sample' }])), '');
  assert.strictEqual(quietMarks(me([gran()])), 'C-0014');
  assert.strictEqual(quietMarks(me([], { mainRejectedNo: 'C-0003', pastMain: [{}] })), 'C-0003,past');
  assert.notStrictEqual(quietMarks(me([gran({ requestNo: 'C-0020' })])), quietMarks(me([gran()])), 'a new request is asked about again');
});

test('the right words for every state, and steps only where they are true', () => {
  const s = (x) => quietState(req(x), NOW, msOf);
  assert.strictEqual(s({}), 'checking');
  assert.strictEqual(s({ why: 'name-hold' }), 'name-hold');
  assert.strictEqual(s({ status: 'approved', opens: ago(-10) }), 'waiting');
  assert.strictEqual(s({ status: 'approved', due: ago(-4) }), 'paying');
  assert.strictEqual(s({ status: 'approved', due: ago(1) }), 'approved', 'after the last day nothing says members are still paying');
  assert.strictEqual(s({ status: 'approved' }), 'approved');
  assert.strictEqual(s({ status: 'approved', due: ago(-4), sent: 500 }), 'part');
  assert.strictEqual(s({ status: 'paid' }), 'paid');
  assert.strictEqual(s({ status: 'rejected' }), 'rejected');
  assert.strictEqual(s({ status: 'rejected', why: 'name' }), 'names-differ');
  assert.strictEqual(s({ status: 'rejected', why: 'hold', hold: { since: ago(9), until: ago(5) } }), 'hold-stop', '2.94.0');
  for (const x of ['pending', 'approved', 'paid', 'disputed']) assert.notStrictEqual(s({ status: x, why: 'hold', hold: { since: ago(9) } }), 'hold-stop', `${x}: never before a rejection`);
  assert.strictEqual(s({ status: 'disputed', again: true }), 'again', '2.76.0: stopped');
  assert.strictEqual(s({ status: 'disputed' }), 'held');
  for (const x of ['again', 'held', 'rejected', 'names-differ', 'hold-stop']) assert.strictEqual(quietSteps(x), null, x);
  assert.deepStrictEqual(quietSteps('checking'), ['done', 'now', '', '']);
  assert.deepStrictEqual(quietSteps('waiting'), ['done', 'done', '', '']);
  assert.deepStrictEqual(quietSteps('paying'), ['done', 'done', 'now', '']);
  assert.deepStrictEqual(quietSteps('paid'), ['done', 'done', 'done', 'done']);
  // "Your own contribution is paid" only once there is a contribution.
  assert.deepStrictEqual(['paying', 'part', 'paid'].map((x) => quietCalled(x, req())), [true, true, true]);
  assert.deepStrictEqual([quietCalled('approved', req({ due: ago(1) })), quietCalled('approved', req()), quietCalled('waiting', req({ opens: ago(-9) })), quietCalled('checking', req())], [true, false, false, false]);
});

test('the page: asked before Home is drawn; nothing cheerful or asking on the quiet Home; no green tick after a death is reported', () => {
  const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
  const render = app.slice(app.indexOf('async function drawAcct()'), app.indexOf('function owedNow'));
  assert.ok(render.indexOf('quiet = await findQuiet();') > 0 && render.indexOf('quiet = await findQuiet();') < render.indexOf('box.innerHTML = late'), 'before it is drawn');
  assert.ok(render.indexOf('if (QUIET) return paintQuiet(') < render.indexOf('paintBoost();'), 'no help to finish, tip or choices after it');
  const from = app.indexOf('function quietCard('), paint = app.indexOf('function paintQuiet('), to = app.indexOf('\n}\n', paint);
  assert.ok(from > 0 && paint > from && to > paint, 'the quiet Home’s own code');
  const quietPart = app.slice(from, to);
  for (const no of [/paintBoost\(/, /paintRefTip\(/, /paintEarly\(/, /homeCard\(/, /aheadLine\(/, /ownBeadsCard\(/, /renderNotice\(/, /markSvg\(/, /onTimeStreak|streak/]) assert.doesNotMatch(quietPart, no);
  assert.match(quietPart, /holdLine\(s\.payments, true, true\)/, 'a hold is never hidden');
  // The quiet Home is the start page: its hold line never says to look there, or what cannot be supported.
  const hold = app.slice(app.indexOf('function holdLine('), app.indexOf('function dueWords('));
  assert.match(hold, /if \(open\) return quiet \? t\('Your family’s support is on hold until everything late is paid and checked\.'\)/);
  // One request: its number is at the top of its card, not on a line of its own under it.
  assert.match(quietPart, /: state === 'names-differ' \? '' : t\('Request \{no\}', \{ no: r\.no \}\);/);
  assert.match(quietPart, /<div class="qcard">\$\{who \? `<p class="qwho">/);
  assert.doesNotMatch(quietPart.slice(quietPart.indexOf('function quietOwn(')), /t\('Request \{no\}'/);
  assert.match(quietPart, /held: \(\) => \['', t\('We are checking this request\. An admin will contact you\.'\)\]/);
  assert.match(quietPart, /Lala ngoxolo</, 'as it is, in every language');
  assert.match(app, /t\('Our admins will check a few details and phone you\. Please keep your request number\.'\), 'calm'\);/, 'the death report');
  assert.match(app, /const quiet = await grieving\(\);[\s\S]*, quiet \? 'calm' : 'joy'\)/, 'a grieving family’s payment too');
});

// 2.76.0: stopping a wrongly approved request on the pages: what the admins read, the text for the group, and what a member sees once.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { onTimeStreak } from '../../web/member/streak.js';
import { stopNews } from '../../web/member/memberux.js';
import { holdState } from '../../web/member/holdtext.js';

const file = (f) => fs.readFileSync(new URL(`../../web/${f}`, import.meta.url), 'utf8');
globalThis.location = globalThis.location || { hostname: 'x.test', search: '', pathname: '/', hash: '', href: 'https://x.test/' };
const NOW = Date.parse('2026-12-23T10:00:00Z'), DAY = 864e5, msOf = (v) => (v ? +new Date(v) : 0);
/** The functions of callstop.js that need no page, with the pieces they use. */
async function admin(me = { role: 'full', bp: '' }) {
  const src = file('admin/callstop.js').replace(/^import .*$/gm, '').replace(/^export /gm, '');
  const f = await import('../../web/admin/format.js');
  return new Function('esc', 'fmtDate', 'R', '$', 'S', 'full', 'run', 'toast', 'sentToSecond', 'pageCheck', 'twoStep', 'shareWa', 'kv', 'reasonHtml',
    `${src}; return { stopRows, stopAsk, stopDone, stopText, stopBox, stoppedNote, stoppedCard };`)(f.esc, f.fmtDate, f.R, null, { me, soc: { name: 'Demo Society', memberUrl: 'https://m.test/' } }, () => me.role === 'full',
    null, null, null, null, null, (t) => 'https://wa.me/?text=' + encodeURIComponent(t), (rows) => rows.filter((r) => r[1] !== '').map((r) => `${f.esc(r[0])}: ${f.esc(r[1])}`).join('\n'), null);
}
const req = { no: 'C-0005', bp: 'BP-0010', status: 'approved', callId: 'L-0009' };

test('the text for the group has no name, no reason and no admin, and says the money is safe', async () => {
  const { stopText, stoppedNote } = await admin(), t = stopText('L-0009', { name: 'Demo Society', memberUrl: 'https://m.test/' });
  assert.match(t, /^Demo Society: Contribution L-0009 was stopped\. Nobody owes it any more/);
  assert.match(t, /your money is safe.*money paid ahead/s);
  assert.doesNotMatch(t, /late |family|mistake|wrong|fraud|C-0005|admin|death/i);
  const x = { ...req, status: 'disputed', callId: null, person: 'Gogo Invented', stops: [{ callId: 'L-0009', at: new Date(NOW), by: 'Admin B', why: 'The certificate <was> not right' }] }, h = stoppedNote(x);
  assert.match(h, /The certificate &lt;was&gt; not right/);
  assert.doesNotMatch(decodeURIComponent(h.match(/text=([^"]+)/)[1]), /certificate|Invented|Admin B/, 'only the admins see why');
  assert.strictEqual(stoppedNote({ ...x, status: 'approved' }), '');
  assert.strictEqual(stoppedNote({ ...x, status: 'rejected' }), '');
});

test('it is offered to a full admin only, before any part is paid, and never for their own family', async () => {
  const a = await admin();
  assert.match(a.stopBox(req, 3), /data-cstop="3".*L-0009/s);
  assert.strictEqual(a.stopBox({ ...req, parts: [{ amount: 1 }] }, 0), '');
  assert.strictEqual(a.stopBox({ ...req, callId: null }, 0), '', 'one that waits in line is set back by one admin, as before');
  assert.strictEqual(a.stopBox({ ...req, status: 'pending' }, 0), '');
  assert.strictEqual((await admin({ role: 'full', bp: 'BP-0010' })).stopBox(req, 0), '');
  assert.strictEqual((await admin({ role: 'limited' })).stopBox(req, 0), '');
});

test('Needs your approval says how many members paid and how much moves', async () => {
  const { stopAsk, stopDone, stoppedCard } = await admin();
  const rows = stopAsk({ kind: 'stopCall', data: { members: 7, total: 480.5, givers: 2, gifts: 30, waiting: 1, pot: 80 } }).map((r) => r.join(': ')).join('\n');
  assert.match(rows, /7 members, R480\.50/); assert.match(rows, /R30 to 2 members/); assert.match(rows, /boost pot: R80/); assert.match(rows, /still to check: 1/);
  assert.deepStrictEqual(stopAsk({ kind: 'undoPayment', data: {} }), []);
  assert.match(stopDone({ no: 'C-0005', callId: 'L-0009', done: true, members: 1, total: 75 }), /L-0009 is stopped\. 1 member got R75 back/);
  assert.match(stopDone({ no: 'C-0005', callId: 'L-0009', done: false }), /goes on by itself/);
  const c = { id: 'L-0009', person: 'Gogo Invented', stopped: { at: new Date(NOW), no: 'C-0005', members: 7, total: 480.5, doneAt: null, stuck: [{ bp: 'BP-0012', why: 'x' }] } };
  assert.match(stoppedCard(c), /not finished.*BP-0012/s);
  assert.doesNotMatch(stoppedCard(c), /Invented/);
});

test('the pages use it: the request card, the approval card, Money, and the saved copy', () => {
  const items = file('admin/todoitems.js');
  for (const re of [/\.\.\.stopAsk\(x\)/, /\$\{stopBox\(x, i\)\}/, /\$\{stoppedNote\(x\)\}/, /return stopDone\(r\)/]) assert.match(items, re);
  assert.match(file('admin/todo.js'), /stopWire\(box, reopenRequests\)/);
  assert.match(file('admin/calls.js'), /if \(c\.stopped\) return stoppedCard\(c\)/);
  assert.match(file('admin/sw.js'), /'callstop\.js'/);
  // Approved again after a stop: the help of the stopped contribution is not shown as money for the family, and has no picture.
  assert.match(file('admin/payouts.js'), /if \(b && b\.callStopped\) return .*went back to them/);
  assert.match(file('admin/pictures.js'), /if \(b\.callStopped\) \{ toast/);
  assert.match(file('member/index.html'), /id="stopnote"/);
});

test('a member who paid is told once, only with an amount, and not months later', () => {
  const me = { callStops: [{ callId: 'L-0007', amount: 75, at: new Date(NOW - 90 * DAY) }, { callId: 'L-0009', amount: 30.5, at: new Date(NOW - DAY) }, { callId: 'L-0010', amount: 0, at: new Date(NOW) }] };
  assert.strictEqual(stopNews(me, '', msOf, NOW).callId, 'L-0009');
  assert.strictEqual(stopNews(me, 'L-0002 L-0009', msOf, NOW), null);
  assert.strictEqual(stopNews({}, '', msOf, NOW), null);
  assert.strictEqual(stopNews(null, '', msOf, NOW), null);
});

test('a stopped contribution never breaks "paid on time in a row", and its void hold is not shown', () => {
  const call = (id, d, x = {}) => ({ id, openedAt: new Date(NOW - d * DAY), due: new Date(NOW - (d - 5) * DAY), open: false, ...x });
  const me = { status: 'active', joinedAt: new Date(NOW - 300 * DAY), calls: { 'L-0008': 'credit' }, holds: [{ callId: 'L-0009', since: new Date(NOW - 3 * DAY), until: new Date(NOW - DAY), void: true }] };
  assert.strictEqual(onTimeStreak(me, [call('L-0008', 20), call('L-0009', 8)], [], msOf, NOW), 0);
  assert.strictEqual(onTimeStreak(me, [call('L-0008', 20), call('L-0009', 8, { stopped: true })], [], msOf, NOW), 1);
  assert.strictEqual(holdState(me, [], msOf, NOW), null);
});

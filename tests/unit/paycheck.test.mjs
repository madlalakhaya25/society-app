// 2.126.0, Payments to Check as a sorted list (web/admin/paycheck.js) and its page pieces (payone.js): which part of the list a payment is
// in, the reason on its row, the slip beside the app, and the order the arrows and the next payment follow. Made-up payments only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { GROUPS, compareSlip, lookAt, reasonsOf, groupOf, sortPays, ownWhy, keepOrder, nextAfter, samePlaces } from '../../web/admin/paycheck.js';
import { yr } from './year.mjs';
import { listHtml, headHtml, compareHtml, goneHtml } from '../../web/admin/payone.js';

const ME = 'me@example.com', ctx = { email: ME };
const P = (no, more = {}) => ({ no, bp: 'BP-0042', member: 'MADE UP', amount: 150, paidOn: '2026-11-25', receivedAt: '2026-11-25T09:12:00Z', method: 'EFT', recordedBy: '', file: 'slips/a.jpg', ...more });
const slip = (amounts, dates, refs = []) => ({ amounts, dates, refs, times: [] });
const good = { proofRead: slip([150], ['2026-11-25']) };
const key = (x, c = ctx) => groupOf(x, c).key;

test('"Slip and App Agree" only when the slip was read with the same amount and the same date, and nothing else is wrong', () => {
  assert.deepStrictEqual(groupOf(P('P-0001', good), ctx), { key: 'agree', why: `Sent 25 Nov${yr(2026)}` });
  assert.strictEqual(key(P('P-0001', { robotRead: { amount: 150, date: '2026-11-25', confidence: 'high' } })), 'agree', 'Claude read it');
  for (const [what, x, c] of [
    ['another amount', P('P-0001', { proofRead: slip([75], ['2026-11-25']) })], ['another date', P('P-0001', { proofRead: slip([150], ['2026-11-20']) })],
    ['no date found', P('P-0001', { proofRead: slip([150], []) })], ['no amount found', P('P-0001', { proofRead: slip([], ['2026-11-25']) })],
    ['another BP number', P('P-0001', { proofRead: slip([150], ['2026-11-25'], ['BP-0107']) })],
    ['Claude is not sure', P('P-0001', { robotRead: { amount: 150, date: '2026-11-25', confidence: 'low' } })],
    ['Claude read another amount than the phone', P('P-0001', { ...good, robotRead: { amount: 75, date: '2026-11-25', confidence: 'high' } })],
    ['the phone read another amount than Claude', P('P-0001', { proofRead: slip([75], ['2026-11-25']), robotRead: { amount: 150, date: '2026-11-25', confidence: 'high' } })],
    ['a possible double', P('P-0001', { ...good, doubles: [{ no: 'P-0009' }] })], ['held', P('P-0001', good), { ...ctx, held: ['P-0009'] }],
    ['a note of the server', P('P-0001', { ...good, checks: 'Paid by a buddy' })], ['the payer', P('P-0001', { ...good, payerCheck: { warn: true } })],
    ['deposit or EFT', P('P-0001', good), { ...ctx, kindAsk: true }], ['its history', P('P-0001', good), { ...ctx, warns: 1 }],
    ['nobody may confirm', P('P-0001', good), { ...ctx, nobody: true }], ['another admin has it', P('P-0001', good), { ...ctx, checking: true }],
    ['credit by hand', P('P-0001', { ...good, topUp: { hand: true } })], ['no slip', P('P-0001', { file: '' })],
  ]) assert.strictEqual(key(x, c), 'look', what);
});

test('a reading Claude was not sure of is "Not Sure", never the same; a clear reading of the phone beside it is enough', () => {
  const low = { amount: 150, date: '2026-11-25', confidence: 'low' }, state = (x) => compareSlip(x).slice(0, 2).map((r) => r.state);
  assert.deepStrictEqual(state(P('P-0001', { robotRead: low })), ['unsure', 'unsure']);
  assert.deepStrictEqual(state(P('P-0001', { ...good, robotRead: low })), ['same', 'same']);
  assert.deepStrictEqual(state(P('P-0001', { robotRead: { ...low, amount: 75 } })), ['differs', 'unsure']);
  assert.match(reasonsOf(P('P-0001', { robotRead: low }), ctx).find((r) => r.key === 'unsure').say[0], /Claude is not sure what it read/);
  assert.match(compareHtml(P('P-0001', { robotRead: low })), /Not Sure/);
  assert.doesNotMatch(compareHtml(P('P-0001', { robotRead: low })), />Same</);
});

test('the list and the warning box go by one list of reasons: every one says itself, or names the place on the card where it stands', () => {
  const x = P('P-0001', { proofRead: slip([75], ['2026-11-20'], ['BP-0107']), checks: 'Paid by a buddy', payerCheck: { warn: 'Somebody else' }, doubles: [{ no: 'P-0009' }] });
  const all = reasonsOf(x, { ...ctx, kindAsk: true, hist: { warnings: [{ text: 'Same slip on P-0008' }] } });
  assert.deepStrictEqual(all.map((r) => r.short).filter(Boolean), lookAt(x, { ...ctx, kindAsk: true, hist: { warnings: [{ text: 'Same slip on P-0008' }] } }));
  for (const r of all) assert.ok(r.say.length || r.own || r.double, r.key);
  assert.deepStrictEqual(all.find((r) => r.key === 'hist').say, ['Same slip on P-0008']);
  const bad = reasonsOf(P('P-0001', good), { ...ctx, hist: { error: 'x' } });
  assert.deepStrictEqual([bad.length, bad[0].again], [1, true], 'a history that could not be read is a reason too');
});

test('a slip nobody read is said to be not read, never that it agrees; one the phone could not read is looked at', () => {
  assert.deepStrictEqual(groupOf(P('P-0001'), ctx), { key: 'unread', why: `Sent 25 Nov${yr(2026)}` });
  assert.strictEqual(key(P('P-0001', { file: '', driveUrl: 'https://drive.google.com/x' })), 'unread');
  assert.match(groupOf(P('P-0001', { robotAsk: { by: 'B' } }), ctx).why, /Claude was asked to read it/);
  assert.deepStrictEqual(groupOf(P('P-0001', { read: { error: 'x' } }), ctx), { key: 'look', why: 'Slip could not be read' });
  assert.strictEqual(compareSlip(P('P-0001')), null);
});

test('seen in the bank: only what a person saw; one with a warning stays under Look Carefully', () => {
  const seen = { from: '2026-11-01', to: '2026-11-30', by: 'B' };
  assert.deepStrictEqual(groupOf(P('P-0001', { ...good, seenOnStatement: seen }), ctx), { key: 'bank', why: `Paid 25 Nov${yr(2026)}` });
  assert.deepStrictEqual(groupOf(P('P-0001', { file: '', seenOnStatement: seen }), ctx), { key: 'bank', why: `Paid 25 Nov${yr(2026)}, no slip` });
  assert.match(groupOf(P('P-0001', { ...good, seenOnStatement: { ...seen, robot: true } }), ctx).why, /Nobody checked Claude's bank match/);
  assert.strictEqual(key(P('P-0001', { ...good, seenOnStatement: { ...seen, robot: true, ok: { by: 'B' } } })), 'bank');
  assert.strictEqual(key(P('P-0001', { ...good, seenOnStatement: seen, doubles: [{ no: 'P-0009' }] })), 'look');
});

test('one this admin may not confirm is for a different admin, with why; a warning on it comes first; a super admin alone has none', () => {
  const x = P('P-0001', { file: '', recordedBy: 'ME@example.com' });
  assert.deepStrictEqual(groupOf(x, ctx), { key: 'other', why: 'You recorded it' });
  assert.strictEqual(key({ ...x, checks: 'Amount is more than owed' }), 'look');
  assert.strictEqual(key(x, { ...ctx, alone: true }), 'look', 'no slip');
  assert.strictEqual(ownWhy(ME, P('P-0001', { amountFixedBy: { byEmail: ME } })), 'You changed the amount');
  assert.strictEqual(ownWhy(ME, P('P-0001', { reopened: { byEmail: ME } })), 'You sent it back');
  assert.strictEqual(ownWhy(ME, P('P-0001', { payLinkBy: { byEmail: ME } })), 'You made its pay link');
});

test('the reason on the row: the two most important, the amount first, short, with no " · " and no long note', () => {
  const x = P('P-0001', { proofRead: slip([75], ['2026-11-25']), doubles: [{ no: 'P-0009' }], checks: 'Amount is more than owed. And more' });
  assert.strictEqual(groupOf(x, ctx).why, 'Slip says R75, may be a double of P-0009');
  assert.deepStrictEqual(lookAt(x, { ...ctx, warns: 2 }).slice(2), ['Amount is more than owed', '2 warnings in its history']);
  const long = lookAt(P('P-0001', { checks: 'word '.repeat(40) }), ctx)[0]; assert.ok(long.length <= 61 && long.endsWith('…'));
  assert.ok(!/ · /.test(groupOf(x, ctx).why));
});

test('every waiting payment is on the list once, in the order of the parts, and an empty part is not shown', () => {
  const list = [P('P-0001', good), P('P-0002'), P('P-0003', { doubles: [{ no: 'P-0009' }] }), P('P-0004', { recordedBy: ME, file: '' }), P('P-0005', { seenOnStatement: { by: 'B' } }), P('P-0006', { file: '' }), P('P-0007', {}), {}];
  const g = sortPays(list, () => ctx);
  assert.deepStrictEqual(g.map((x) => x.key), GROUPS.map((x) => x[0]));
  assert.deepStrictEqual(g.flatMap((x) => x.rows.map((r) => r.i)).sort(), list.map((x, i) => i));
  for (const r of g.flatMap((x) => x.rows)) assert.strictEqual(list[r.i], r.x, 'its place in the list is kept');
  assert.deepStrictEqual(sortPays([list[0]], () => ctx).map((x) => x.key), ['agree']);
  assert.deepStrictEqual(sortPays(null), []);
});

test('the slip beside the app: the same, different or not found; BP number only when the slip has a different one', () => {
  assert.deepStrictEqual(compareSlip(P('P-0001', good)).map((r) => [r.key, r.app, r.slip, r.state]), [['amount', 'R150', 'R150', 'same'], ['date', `25 Nov${yr(2026)}`, `25 Nov${yr(2026)}`, 'same']]);
  const other = compareSlip(P('P-0001', { proofRead: slip([75], [], ['BP-0107']) }));
  assert.deepStrictEqual(other.map((r) => [r.key, r.slip, r.state]), [['amount', 'R75', 'differs'], ['date', '', 'none'], ['ref', 'BP-0107', 'differs']]);
  const html = compareHtml(P('P-0001', { proofRead: slip([75], []) }));
  for (const bit of ['Different', 'Not Found', 'R150', 'R75', '#ic-x', '#ic-help']) assert.ok(html.includes(bit), `${bit}: a sign and a word, not colour alone`);
  assert.match(compareHtml(P('P-0001'), 'Look <at> it.', 'Slip Not Read'), /Slip Not Read.*Look &lt;at&gt; it\./);
});

test('the order: the one the admin saw stays while others confirm; new ones come last; next goes on, then to those skipped', () => {
  assert.deepStrictEqual(keepOrder(['c', 'a', 'b'], ['a', 'c', 'd']), ['c', 'a', 'd']);
  assert.deepStrictEqual(keepOrder([], ['a', 'b']), ['a', 'b']);
  assert.strictEqual(nextAfter(['a', 'b', 'c'], 'b'), 'c'); assert.strictEqual(nextAfter(['a', 'b', 'c'], 'c'), 'a');
  assert.strictEqual(nextAfter(['a', 'b', 'c'], 'a', (n) => n === 'b'), 'c', 'not one that waits for a different admin');
  assert.strictEqual(nextAfter(['a'], 'a'), ''); assert.strictEqual(nextAfter(['a', 'b'], 'a', () => true), '');
  assert.strictEqual(nextAfter(['a', 'b'], 'gone'), 'a');
});

test('the list read again under a page that was not drawn again: no button ever means another payment', () => {
  const was = [{ no: 'a' }, { no: 'b' }, { no: 'c' }], now = [{ no: 'n' }, { no: 'c', v: 2 }, { no: 'a', v: 2 }];
  assert.deepStrictEqual(samePlaces(was, now), [{ no: 'a', v: 2 }, { no: 'b', gone: true }, { no: 'c', v: 2 }, { no: 'n' }]);
});

test('the pages: a row opens its payment and escapes its words; the top says its place, with the arrows', () => {
  const g = sortPays([P('P-0001', { ...good, member: '<b>x' })], () => ctx), row = listHtml(g);
  assert.match(row, /class="fdoor good payrow" data-payno="P-0001"/); assert.ok(!row.includes('<b>x')); assert.match(row, /<h2 class="fsec" id="pg-agree">Slip and App Agree<\/h2>/);
  assert.match(listHtml(g, { row: () => ({ sel: { cur: true, cls: ' on' } }) }), /srow on" data-sel="0" aria-current="true".*<small>P-0001<\/small>/);
  assert.match(listHtml(g, { bank: '<i>go</i>' }), /^<div class="flist paybank"><i>go<\/i>/, 'the button is never lost when its part is empty');
  const head = headHtml({ n: 3, order: ['a', 'b', 'c'], no: 'a' });
  assert.match(head, /disabled aria-label="Previous payment"/); assert.match(head, /data-paystep="b" aria-label="Next payment"/); assert.match(head, /1 of 3/);
  assert.match(goneHtml('P-0001', 'P-0002'), /P-0001 Is Not Waiting Any More.*data-paystep="P-0002".*data-paylist/);
  assert.ok(!goneHtml('P-0001', '').includes('paystep'));
});

test('the slide: never beside Reject, and at the bottom of the screen only under everything to look at', () => {
  const src = (f) => readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8');
  const items = src('todoitems.js'), one = src('payone.js');
  const card = items.slice(items.indexOf('export function payCard('), items.indexOf('/** What the app and the slip say'));
  const at = (t) => { const i = card.indexOf(t); assert.ok(i > 0, t); return i; };
  for (const t of ['id="pl${i}"', 'kindAskHtml(', 'Held: it may be the same money', 'data-chk="', 'id="pw${i}"', 'topUpCardHtml(', "payerWarn ? payerCheckLine", 'aloneNote(']) assert.ok(at(t) < at('class="pact"'), `${t} is before the slide`);
  assert.ok(at('class="pact"') < at('data-payhist=') && at('data-payhist=') < at('id="ro${i}"'));
  assert.ok(!items.slice(items.indexOf('function payActions('), items.indexOf('2.82.0: "Withdraw my recording"')).includes('data-pay='), 'no Reject in the bar');
  assert.match(one, /if \(seen\.bottom \+ window\.scrollY > bar\.top - 4\) \{ act\.classList\.remove\('pin', 'away'\)/);
  assert.match(src('popup.js'), /const BLOCKS = '#botnav, #ap-bar, \.pact\.pin:not\(\.away\),/);
  for (const f of ['paycheck.js', 'payone.js']) assert.ok(src('sw.js').includes(`'${f}'`));
});

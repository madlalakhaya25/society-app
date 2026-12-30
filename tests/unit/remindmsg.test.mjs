// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.2: the WhatsApp reminder to one member (web/admin/remindmsg.js) and what the server sends for it: contributions kept owing from
// closed ones (member.arrears) are in the list and the total, and a member on hold reads when support is really back. Data made up.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { owedCalls } from '../../supabase/functions/api/lib/rules.js';
import { adminRoster } from '../../supabase/functions/api/lib/adminroster.js';
import { adminTodoMore } from '../../supabase/functions/api/lib/adminweek.js';
import { entry } from '../../supabase/functions/api/lib/roster.js';
import { remindMsg, feeMsg } from '../../web/admin/remindmsg.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY);
const soc = { name: 'Made Up Society', memberUrl: 'https://member.test.local/' };
const L7 = { id: 'L-0007', person: 'gogo testing', amount: 75 }, L8 = { id: 'L-0008', person: 'Made Up', amount: 75 };
const BACK = "Your family's support is on hold. Once everything late is paid and checked, it is back the day after the 72 hours end, counted from when your payment reaches us. If it reaches us on a Monday, it is back from Friday.";
const e = { n: 'thandi', bp: 'BP-0001', hold: false };

test('one contribution: as before; a member on hold also reads when support is back', () => {
  const m = remindMsg(soc, L7, e, null);
  assert.match(m, /^Sawubona Thandi\. A reminder from Made Up Society: the R75 bereavement contribution for the late Gogo Testing \(L-0007\) is due\.\n\nYour payment reference: BP-0001\nPay here: https:\/\/member\.test\.local\/\?go=pay\n\nTip:/);
  assert.ok(!/on hold/.test(m));
  const h = remindMsg(soc, L7, { ...e, hold: true }, [L7]);
  assert.ok(h.includes(BACK) && !/until/.test(h), h);
});

test('more than one: every contribution, the right total, and never "on hold until L-0007 is paid"', () => {
  const kept = { id: 'L-0003', person: 'Long Ago', amount: 50 }; // R75, R25 of it already paid
  const m = remindMsg(soc, L8, { ...e, hold: true }, [kept, L7, L8]);
  for (const x of ['you owe 3 contributions.', '• R50 for the late Long Ago (L-0003)\n• R75 for the late Gogo Testing (L-0007)\n• R75 for the late Made Up (L-0008)', 'Total: R200.', 'R50 pays L-0003 for the late Long Ago.', BACK]) assert.ok(m.includes(x), x);
  assert.ok(!/until L-/.test(m));
  assert.ok(!/on hold/.test(remindMsg(soc, L8, e, [L7, L8])));
});

const mem = (bp, more = {}) => ({ bp, name: 'Thandi', surname: 'Test', cell: '0710000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, ...more });
const arrears = { 'L-0004': { amount: 75, person: 'Second Kept', openedAt: ago(40) }, 'L-0003': { amount: 75, person: 'Long Ago', openedAt: ago(60) }, 'L-0002': { amount: 75, person: 'Paid Since', openedAt: ago(70) } };
const owing = { arrears, part: { 'L-0003': 25 }, calls: { 'L-0002': 'paid' } };
const KEPT = [{ id: 'L-0003', person: 'Long Ago', amount: 50 }, { id: 'L-0004', person: 'Second Kept', amount: 75 }];
const as = (data) => ({ auth: { uid: 'a', token: { email: 'one@test.local', email_verified: true } }, data: { sid: 'demo', ...data } });
function world() {
  const members = [mem('BP-0001', { ...owing, onHold: { since: ago(30), callId: 'L-0003' } }), mem('BP-0002'), mem('BP-0003', owing)];
  const docs = { [S]: { levy: 75, adminCount: 3 },
    [`${S}/admins/one@test.local`]: { name: 'Admin one', email: 'one@test.local', role: 'full', super: true, active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) } },
    [`${S}/calls/L-0007`]: { ...L7, open: true, openedAt: ago(3), due: ago(-2) },
    [`${S}/calls/L-0004`]: { id: 'L-0004', person: 'Second Kept', amount: 75, open: false, openedAt: ago(40), due: ago(35), keptOwing: ['BP-0001', 'BP-0003'] },
    [`${S}/stats/roster`]: { list: members.map(entry) }, ...Object.fromEntries(members.map((m) => [`${S}/members/${m.bp}`, m])) };
  env.db = memDb(docs); env.secret = () => 'made-up-pepper';
  return docs;
}

test('what a member owes: kept owing first, oldest first, less a part already paid, not what was paid since', () => {
  const open = [{ ...L7, open: true, openedAt: ago(3) }], soc75 = { levy: 75 };
  assert.deepStrictEqual(owedCalls(soc75, mem('BP-0001', owing), []), KEPT);
  assert.deepStrictEqual(owedCalls(soc75, mem('BP-0001', owing), open), [...KEPT, L7]);
  assert.deepStrictEqual(owedCalls(soc75, mem('BP-0002'), []), []);
});

test('2.55.6: a part already paid (or paid ahead) comes off, in the message too', () => {
  const m = remindMsg(soc, L7, e, [{ ...L7, amount: 35 }]);
  assert.match(m, /: R35 of the R75 bereavement contribution for the late Gogo Testing \(L-0007\) is still to pay\.\n/);
  assert.ok(!/is due/.test(m));
});

test('Money > Still to pay: each member who owes an open contribution comes with what they were kept owing', async () => {
  world();
  const { calls } = await adminRoster(as({ op: 'calls', ids: ['L-0007', 'L-0004'], owing: true }));
  assert.deepStrictEqual(calls['L-0007'].owe.map((x) => [x.bp, x.hold, x.owesCalls, x.sent]), [['BP-0001', true, [...KEPT, L7], undefined], ['BP-0002', false, [L7], undefined], ['BP-0003', false, [...KEPT, L7], undefined]]);
  const counts = await adminRoster(as({ op: 'calls', ids: ['L-0007'] }));
  assert.strictEqual(counts.calls['L-0007'].owe, undefined, 'only the counts without owing');
});

test('To do > Remind today: the same for a member who is not on hold (extra time on the closed one)', async () => {
  world();
  const { remind } = await adminTodoMore(as({}));
  assert.deepStrictEqual(remind.map((r) => [r.bp, r.owes, r.owesCalls]), [['BP-0002', ['L-0007'], [L7]], ['BP-0003', ['L-0003', 'L-0004', 'L-0007'], [...KEPT, L7]]]);
  // The day to pay by goes with it, as the page gets it (JSON), so the message can say it (with the year when that day is in another year).
  const x = JSON.parse(JSON.stringify(remind[0]));
  assert.match(remindMsg(soc, x.call, x, x.owesCalls), /is due\. Please pay by \w{3}, \d{1,2} \w{3}( \d{4})?\.\n/);
});

/* ---------- 2.55.6: payments waiting for a check ---------- */
const wait = (no, bp, amount, plan, items = plan.paid) => ({ [`${S}/payments/${no}`]: { no, bp, amount, items, plan, status: 'to-check', receivedAt: ago(1) } });
const FULL = { paid: ['L-0007'], took: { 'L-0007': 75 }, credit: 0 }, PART = { paid: [], took: { 'L-0007': 40 }, credit: 0 };
const LEFT = [{ ...L7, amount: 35 }];

test('Remind today: not a member whose waiting payment pays it; only the rest when it pays a part', async () => {
  const docs = world();
  Object.assign(docs, wait('P-0001', 'BP-0002', 75, FULL));
  assert.deepStrictEqual((await adminTodoMore(as({}))).remind.map((r) => r.bp), ['BP-0003']);
  Object.assign(docs, wait('P-0001', 'BP-0002', 40, PART, ['L-0007']));
  assert.deepStrictEqual((await adminTodoMore(as({}))).remind.map((r) => [r.bp, r.owesCalls])[0], ['BP-0002', LEFT]);
  delete docs[`${S}/payments/P-0001`];
  docs[`${S}/members/BP-0002`].part = { 'L-0007': 40 };
  assert.deepStrictEqual((await adminTodoMore(as({}))).remind.map((r) => [r.bp, r.owesCalls, r.call.amount])[0], ['BP-0002', LEFT, 75], 'R40 counted already');
});

test('Still to pay: a waiting payment that pays it is marked as sent; a part of it comes off', async () => {
  const docs = world(), rows = async () => (await adminRoster(as({ op: 'calls', ids: ['L-0007'], owing: true }))).calls['L-0007'].owe.map((x) => [x.bp, !!x.sent, x.owesCalls]);
  Object.assign(docs, wait('P-0001', 'BP-0002', 75, FULL), wait('P-0002', 'BP-0003', 125, { paid: ['L-0003', 'L-0004'], took: { 'L-0003': 50, 'L-0004': 75 }, credit: 0 }));
  assert.deepStrictEqual(await rows(), [['BP-0001', false, [...KEPT, L7]], ['BP-0002', true, []], ['BP-0003', false, [L7]]]);
  Object.assign(docs, wait('P-0001', 'BP-0002', 40, PART, ['L-0007']));
  assert.deepStrictEqual((await rows())[1], ['BP-0002', false, LEFT]);
});

test('the joining fee reminder: what is still to pay, and not a member who sent all of it', async () => {
  const docs = world();
  docs[S].regFee = 65;
  for (const [bp, more] of [['BP-0011', {}], ['BP-0012', { part: { REG: 40 } }], ['BP-0013', {}]]) docs[`${S}/members/${bp}`] = mem(bp, { regFee: { status: 'unpaid', due: ago(2) }, ...more });
  docs[`${S}/stats/roster`].list = Object.keys(docs).filter((k) => k.startsWith(`${S}/members/`)).map((k) => entry(docs[k]));
  Object.assign(docs, wait('P-0001', 'BP-0013', 65, { paid: ['REG'], took: { REG: 65 }, credit: 0 }));
  for (const filter of ['fee', 'paused']) assert.deepStrictEqual((await adminRoster(as({ op: 'find', filter, all: true }))).list.map((x) => [x.bp, x.left, x.sent]), [['BP-0011', 65, undefined], ['BP-0012', 25, undefined], ['BP-0013', 0, true]], filter);
  assert.strictEqual((await adminRoster(as({ op: 'find', filter: 'hold' }))).list[0].left, undefined, 'only on the lists about the fee');
  assert.match(feeMsg(soc, 65, { ...e, left: 65 }), /: the once-off R65 registration fee for BP-0001 is not paid yet\./);
  assert.match(feeMsg(soc, 65, { ...e, left: 25 }), /: R25 of the once-off R65 registration fee for BP-0001 is still to pay\./);
});

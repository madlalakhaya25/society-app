// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.2: the WhatsApp reminder to one member (web/admin/remindmsg.js) and what the server sends for it: contributions kept owing from
// closed ones (member.arrears) are in the list and the total, and a member on hold reads when support is really back. Data made up.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { keptOwed } from '../../supabase/functions/api/lib/rules.js';
import { adminRoster } from '../../supabase/functions/api/lib/adminroster.js';
import { adminTodoMore } from '../../supabase/functions/api/lib/adminweek.js';
import { entry } from '../../supabase/functions/api/lib/roster.js';
import { remindMsg } from '../../web/admin/remindmsg.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY);
const soc = { name: 'Made Up Society', memberUrl: 'https://member.test.local/' };
const L7 = { id: 'L-0007', person: 'gogo testing', amount: 75 }, L8 = { id: 'L-0008', person: 'Made Up', amount: 75 };
const BACK = "Your family's support is on hold. It is back the day after the 72 hours end, once everything late is paid: paid on Monday, back on Friday.";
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
}

test('what a member is kept owing: oldest first, less a part already paid, not what was paid since', () => {
  assert.deepStrictEqual(keptOwed(mem('BP-0001', owing)), KEPT);
  assert.deepStrictEqual([keptOwed(mem('BP-0002')), keptOwed(undefined)], [[], []]);
});

test('Money > Still to pay: each member who owes an open contribution comes with what they were kept owing', async () => {
  world();
  const { calls } = await adminRoster(as({ op: 'calls', ids: ['L-0007', 'L-0004'], owing: true }));
  assert.deepStrictEqual(calls['L-0007'].owe.map((x) => [x.bp, x.hold, x.owes, x.kept]), [['BP-0001', true, ['L-0007'], KEPT], ['BP-0002', false, ['L-0007'], undefined], ['BP-0003', false, ['L-0007'], KEPT]]);
  const counts = await adminRoster(as({ op: 'calls', ids: ['L-0007'] }));
  assert.strictEqual(counts.calls['L-0007'].owe, undefined, 'only the counts without owing');
});

test('To do > Remind today: the same for a member who is not on hold (extra time on the closed one)', async () => {
  world();
  const { remind } = await adminTodoMore(as({}));
  assert.deepStrictEqual(remind.map((r) => [r.bp, r.owes, r.owesCalls]), [['BP-0002', ['L-0007'], [L7]], ['BP-0003', ['L-0003', 'L-0004', 'L-0007'], [...KEPT, L7]]]);
});

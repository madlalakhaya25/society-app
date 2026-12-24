// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The way back (the owner, 24 Dec 2026), To do > On hold: the "answer with a number" WhatsApp, the order (one contribution late first,
// then two, then the rest), "Phone them" for members who never paid one, and the three answers an admin saves for the member:
// 1 a day (their own day: at most 14 days away), 2 needs help, 3 only a note (they ask to leave in the app themselves).
// Same limits as the member's own choice: one full admin, never their own membership, not during an open request or within 30 days
// of a death. Made-up names and data only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminPledge, pledgeRows, helpedOf, memberHold, memberChoose } from '../../supabase/functions/api/lib/pledge.js';
import { holdMsg } from '../../web/admin/remindmsg.js';
import { holdsToDo } from '../../web/admin/adminnav.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => new Date(NOW + d * DAY + 2 * 36e5).toISOString().slice(0, 10);
const society = { levy: 75, payout: 15000, adminCount: 2 };
let docs;
const admin = (data) => ({ auth: { uid: 'a', token: { email: 'one@test.local', email_verified: true } }, data: { sid: 'demo', ...data } });
const call = (n, d) => ({ id: `L-000${n}`, open: true, amount: 75, person: `Gogo Test${n}`, openedAt: ago(d), due: ago(d - 5) });
const M = (bp, x = {}) => ({ bp, name: 'Invented', surname: bp.slice(-2), cell: '07200000' + bp.slice(-2), status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, family: [], onHold: { since: ago(15), callId: 'L-0001' }, ...x });
const setup = (extra = {}) => {
  docs = { [S]: { ...society }, [`${S}/calls/L-0001`]: call(1, 20), [`${S}/calls/L-0002`]: call(2, 12), [`${S}/calls/L-0003`]: call(3, 9),
    [`${S}/admins/one@test.local`]: { name: 'Admin One', email: 'one@test.local', role: 'full', active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) } },
    [`${S}/members/BP-0001`]: M('BP-0001'), ...extra };
  env.db = memDb(docs);
};
const calls = () => [1, 2, 3].map((n) => docs[`${S}/calls/L-000${n}`]);
const member = (bp = 'BP-0001') => docs[`${S}/members/${bp}`], pledge = (bp = 'BP-0001') => docs[`${S}/pledges/${bp}`];
const rows = (list = [member()]) => pledgeRows('demo', society, list, calls(), NOW);

test('the order: one contribution late first, then two, then the rest; contacted ones last; "Phone them" when none was ever paid', async () => {
  setup();
  // Three made-up members, each on hold: three late (never paid any), one late (paid two before), two late (paid one before).
  const three = M('BP-0003'), one = M('BP-0007', { calls: { 'L-0001': 'paid', 'L-0002': 'paid' }, onHold: { since: ago(1), callId: 'L-0003' } }),
    two = M('BP-0005', { calls: { 'L-0001': 'paid' }, onHold: { since: ago(5), callId: 'L-0002' } });
  const r = await rows([three, one, two]);
  assert.deepStrictEqual(r.map((x) => [x.bp, x.owes, x.helped, x.amount]), [['BP-0007', 1, 2, 75], ['BP-0005', 2, 1, 150], ['BP-0003', 3, 0, 225]]);
  assert.strictEqual(r[0].levy, 75);
  docs[`${S}/pledges/BP-0007`] = { bp: 'BP-0007', toldAt: new Date(NOW), toldBy: 'Admin One', toldFor: 'silent' };
  assert.deepStrictEqual((await rows([three, one, two])).map((x) => x.bp), ['BP-0005', 'BP-0003', 'BP-0007'], 'the next one to contact is on top');
  assert.strictEqual(helpedOf({ calls: { 'L-0001': 'paid', 'L-0002': 'credit', 'L-0003': '' }, callStops: [{ callId: 'L-0002' }] }), 1, 'a stopped contribution helped no family');
});

test('the WhatsApp: answer with a number, with the amount, R75 at a time, the BP reference and when support is back', () => {
  const msg = holdMsg({ kind: 'silent', n: 'thandi invented', bp: 'BP-0007', amount: 150, owes: 2, helped: 2, levy: 75 });
  assert.strictEqual(msg, 'Sawubona Thandi, this is Busizwe Phuthuma. You helped 2 families. Thank you.\n\nR150 is still to pay, so your family\'s support is on hold. We would love you to stay. Just answer with a number:\n*1* I will pay. On which day? (in the next 14 days)\n*2* I need help\n*3* I want to leave (you must also ask in the app)\n\nYou can pay R75 at a time. Once everything late is paid and checked, support is back the day after the 72 hours end, counted from when your payment reaches us. Your payment reference: BP-0007. Only the admins know. Siyabonga.');
  assert.match(holdMsg({ kind: 'silent', n: 'Sipho', bp: 'BP-0003', amount: 75, owes: 1, helped: 1, levy: 75 }), /You helped 1 family\. Thank you\./);
  const never = holdMsg({ kind: 'silent', n: 'Sipho', bp: 'BP-0003', amount: 225, owes: 3, helped: 0, levy: 75 });
  assert.doesNotMatch(never, /You helped/, 'never paid one: no thank-you for helping');
  assert.match(holdMsg({ kind: 'passed', n: 'Sipho', bp: 'BP-0003', amount: 75, until: '2026-12-20' }), /^Sawubona Sipho.*hoped to pay R75/, 'the other kinds keep their own message');
  for (const m of [msg, never]) assert.doesNotMatch(m, /\b(a fine|fines|forfeit|claim|payout|cover|covered|insurance|guarantee)/i);
});

test('"1": their own day, at most 14 days away (an agreed day stays 28); it counts as their promise', async () => {
  setup();
  await assert.rejects(adminPledge(admin({ op: 'agree', bp: 'BP-0001', until: day(15), said: 1 })), /next 14 days/);
  await assert.rejects(adminPledge(admin({ op: 'agree', bp: 'BP-0001', until: day(-1), said: 1 })), /next 14 days/);
  assert.strictEqual(pledge(), undefined);
  await adminPledge(admin({ op: 'agree', bp: 'BP-0001', until: day(14), said: 1 }));
  assert.deepStrictEqual([pledge().choice, pledge().until, pledge().said, pledge().agreedBy, pledge().amount], ['stay', day(14), 1, 'Admin One', 225]);
  assert.strictEqual((await rows())[0].kind, 'stay');
  assert.ok(member().onHold, 'a promise never ends a hold');
  await adminPledge(admin({ op: 'agree', bp: 'BP-0001', until: day(28) })); // "Agree on a day" as before
  assert.deepStrictEqual([pledge().until, pledge().said], [day(28), undefined]);
});

test('"2": needs help, as if chosen in the app; it counts as contacted; the hold and what is owed do not change', async () => {
  setup();
  const before = JSON.stringify(member());
  await adminPledge(admin({ op: 'help', bp: 'BP-0001' }));
  assert.deepStrictEqual([pledge().choice, pledge().helpBy, pledge().toldFor], ['help', 'Admin One', 'help']);
  const r = await rows();
  assert.deepStrictEqual([r[0].kind, /^Admin One/.test(r[0].told), holdsToDo(r)], ['help', true, 0]);
  assert.strictEqual((await memberHold({ auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp: 'BP-0001' } }, data: {} })).choice.state, 'help', 'the member sees it on Home');
  assert.strictEqual(JSON.stringify(member()), before, 'the member record is not touched');
  await adminPledge(admin({ op: 'help', bp: 'BP-0001' })); // twice: nothing changes
  assert.strictEqual(pledge().choice, 'help');
});

test('"3": only a note; leaving is asked by the member in the app (7 days to change their mind), never saved for them', async () => {
  setup();
  await adminPledge(admin({ op: 'said3', bp: 'BP-0001' }));
  assert.strictEqual(pledge().choice, undefined, 'no choice saved');
  assert.strictEqual(pledge().leaveSaidBy, 'Admin One');
  let r = await rows();
  assert.deepStrictEqual([r[0].kind, /^Admin One, /.test(r[0].said3), /^Admin One/.test(r[0].told)], ['silent', true, true]);
  await assert.rejects(adminPledge(admin({ op: 'leave', bp: 'BP-0001' })), /no longer asks to leave/, 'an admin cannot confirm it');
  assert.strictEqual(member().status, 'active');
  await memberChoose({ auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp: 'BP-0001' } }, data: { choice: 'leave' } });
  r = await rows();
  assert.deepStrictEqual([r[0].kind, r[0].said3], ['leave', undefined], 'once asked in the app, the usual 7 days');
  await assert.rejects(adminPledge(admin({ op: 'said3', bp: 'BP-0001' })), /change their mind in the app first/);
  await assert.rejects(adminPledge(admin({ op: 'help', bp: 'BP-0001' })), /change their mind in the app first/);
});

test('the same limits: a full admin, not their own membership, not while the family mourns, nothing for a hold that ended', async () => {
  for (const op of [{ op: 'help' }, { op: 'said3' }, { op: 'agree', until: day(5), said: 1 }]) {
    setup({ [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', status: 'pending' } });
    await assert.rejects(adminPledge(admin({ ...op, bp: 'BP-0001' })), /waits/, `${op.op}: open request`);
    setup();
    member().family = [{ name: 'A', surname: 'B', deceasedAt: ago(5) }];
    await assert.rejects(adminPledge(admin({ ...op, bp: 'BP-0001' })), /waits/, `${op.op}: a death in the last 30 days`);
    setup();
    docs[`${S}/admins/one@test.local`].role = 'helper';
    await assert.rejects(adminPledge(admin({ ...op, bp: 'BP-0001' })), undefined, `${op.op}: full admins only`);
    setup();
    docs[`${S}/admins/one@test.local`].bp = 'BP-0001';
    await assert.rejects(adminPledge(admin({ ...op, bp: 'BP-0001' })), /your own membership/, `${op.op}: never their own`);
    setup();
    member().onHold = null;
    await assert.rejects(adminPledge(admin({ ...op, bp: 'BP-0001' })), /nothing late any more/, `${op.op}: not on hold`);
    assert.strictEqual(pledge(), undefined, `${op.op}: nothing saved`);
  }
  setup();
  await assert.rejects(adminPledge(admin({ op: 'leaveNow', bp: 'BP-0001' })), /Unknown action/);
});

test('an answer from an earlier hold does not show on a new one', async () => {
  setup({ [`${S}/pledges/BP-0001`]: { bp: 'BP-0001', leaveSaidAt: ago(20), leaveSaidBy: 'Admin One' } });
  assert.strictEqual((await rows())[0].said3, undefined);
});

test('a day that passed stays on record when an admin saves "2" or a day: the member cannot then choose a new day themselves (60 days)', async () => {
  const mine = { auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp: 'BP-0001' } } };
  for (const [op, more] of [['help', {}], ['agree', { until: day(10) }], ['agree', { until: day(10), said: 1 }]]) {
    setup({ [`${S}/pledges/BP-0001`]: { bp: 'BP-0001', choice: 'stay', until: day(-3), at: ago(10), items: ['L-0001'], amount: 75 } });
    assert.strictEqual((await memberHold({ ...mine, data: {} })).choice.state, 'passed');
    await adminPledge(admin({ op, bp: 'BP-0001', ...more }));
    assert.strictEqual(new Date(pledge().brokenAt).toISOString(), new Date(Date.parse(day(-3) + 'T23:59:59+02:00')).toISOString(), `${op}: the passed day is kept`);
    const c = (await memberHold({ ...mine, data: {} })).choice;
    assert.strictEqual(c.mayStay, false, `${op}: no new day of their own within 60 days`);
    if (op === 'help') await assert.rejects(memberChoose({ ...mine, data: { choice: 'stay', until: day(5) } }), /I need help/, 'their own new day is refused');
  }
});

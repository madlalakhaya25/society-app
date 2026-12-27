// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.51.0: what a member on hold chooses (stay, help, leave), what admins see and may do, and that nothing of it ever ends a hold.
// Made-up names and data only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { memberHold, memberChoose, adminPledge, pledgeRows, choiceOf, lateItems } from '../../supabase/functions/api/lib/pledge.js';
import { canRead } from '../../supabase/functions/api/lib/reads.js';
import { holdsToDo, noChoice, todoRows } from '../../web/admin/adminnav.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => new Date(NOW + d * DAY + 2 * 36e5).toISOString().slice(0, 10);
const society = { levy: 75, payout: 15000, adminCount: 2 };
let docs;
const me = (data = {}, extra = {}) => ({ auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp: 'BP-0001', ...extra } }, data });
const admin = (data) => ({ auth: { uid: 'a', token: { email: 'one@test.local', email_verified: true } }, data: { sid: 'demo', ...data } });
const call = (n, d) => ({ id: `L-000${n}`, open: true, amount: 75, person: `Gogo Test${n}`, openedAt: ago(d), due: ago(d - 5) });
const setup = (m = {}, extra = {}) => {
  docs = { [S]: { ...society }, [`${S}/calls/L-0001`]: call(1, 20), [`${S}/calls/L-0002`]: call(2, 12), [`${S}/calls/L-0003`]: call(3, 1),
    [`${S}/admins/one@test.local`]: { name: 'Admin One', email: 'one@test.local', role: 'full', active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) } },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Test', surname: 'Main', cell: '0720000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, family: [], onHold: { since: ago(15), callId: 'L-0001' }, ...m }, ...extra };
  env.db = memDb(docs);
};
const member = () => docs[`${S}/members/BP-0001`], pledge = () => docs[`${S}/pledges/BP-0001`];

test('late: only what is past its due time counts; a new contribution keeps its own time', () => {
  setup();
  const late = lateItems(society, member(), [1, 2, 3].map((n) => docs[`${S}/calls/L-000${n}`]), [], NOW);
  assert.deepStrictEqual(late.map((o) => o.no), ['L-0001', 'L-0002']);
});

test('I am staying: a day at most 14 days away; the hold and what is owed do not change', async () => {
  setup();
  assert.deepStrictEqual((({ state, amount, mayStay }) => ({ state, amount, mayStay }))((await memberHold(me())).choice), { state: 'none', amount: 150, mayStay: true });
  await assert.rejects(memberChoose(me({ choice: 'stay', until: day(15) })), /next 14 days/);
  await assert.rejects(memberChoose(me({ choice: 'stay', until: day(-1) })), /next 14 days/);
  const before = JSON.stringify(member());
  const r = await memberChoose(me({ choice: 'stay', until: day(14) }));
  assert.deepStrictEqual([r.choice.state, r.choice.until, r.choice.amount], ['stay', day(14), 150]);
  assert.strictEqual(JSON.stringify(member()), before, 'the member record is not touched');
});

test('the day passed: shown kindly, no new day by themselves for 60 days, an admin may agree on one up to 28 days away', async () => {
  setup({}, { [`${S}/pledges/BP-0001`]: { bp: 'BP-0001', choice: 'stay', at: ago(10), until: day(-2), items: ['L-0001', 'L-0002'], amount: 150 } });
  const c = (await memberHold(me())).choice;
  assert.deepStrictEqual([c.state, c.mayStay], ['passed', false]);
  assert.strictEqual((await memberChoose(me({ choice: 'help' }))).choice.state, 'help');
  await assert.rejects(memberChoose(me({ choice: 'stay', until: day(3) })), /new date with you/, 'also after asking for help');
  await assert.rejects(adminPledge(admin({ op: 'agree', bp: 'BP-0001', until: day(29) })), /next 28 days/);
  await adminPledge(admin({ op: 'agree', bp: 'BP-0001', until: day(28) }));
  assert.deepStrictEqual([pledge().choice, pledge().until, pledge().agreedBy], ['stay', day(28), 'Admin One']);
  assert.ok(member().onHold, 'still on hold');
});

test('I want to leave: 7 days to change their mind, then one full admin; the unpaid stays on record', async () => {
  setup({ credit: 40 });
  assert.strictEqual((await memberChoose(me({ choice: 'leave' }))).choice.confirmFrom, day(7));
  await assert.rejects(adminPledge(admin({ op: 'leave', bp: 'BP-0001' })), /still change their mind/);
  assert.strictEqual((await memberChoose(me({ choice: 'undo' }))).choice.state, 'none');
  await assert.rejects(adminPledge(admin({ op: 'leave', bp: 'BP-0001' })), /no longer asks/);
  assert.strictEqual(member().status, 'active');
  await memberChoose(me({ choice: 'leave' }));
  pledge().at = ago(8);
  docs[`${S}/requests/C-0001`] = { no: 'C-0001', bp: 'BP-0001', status: 'pending' };
  await assert.rejects(adminPledge(admin({ op: 'leave', bp: 'BP-0001' })), /Leaving waits/);
  delete docs[`${S}/requests/C-0001`];
  await adminPledge(admin({ op: 'leave', bp: 'BP-0001' }));
  assert.deepStrictEqual([member().status, member().credit, Object.keys(member().calls).length], ['left', 40, 0], 'money paid ahead waits for its refund');
  assert.ok(pledge().doneAt);
});

test('never shown with an open request or after a death, when nothing is late, or to someone else; viewing changes nothing', async () => {
  setup({}, { [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', status: 'approved' } });
  assert.strictEqual((await memberHold(me())).choice, null);
  await assert.rejects(memberChoose(me({ choice: 'leave' })), /speak to an admin/);
  setup({ family: [{ name: 'A', surname: 'B', deceasedAt: ago(5) }] });
  assert.strictEqual((await memberHold(me())).choice, null);
  setup({ onHold: null });
  assert.strictEqual((await memberHold(me())).choice, null);
  await assert.rejects(memberChoose(me({ choice: 'help' })), /not on hold any more/);
  setup();
  await assert.rejects(memberChoose(me({ choice: 'help' }, { viewAs: 'one@test.local' })), /read only/);
  assert.strictEqual(await canRead({ role: 'member', sid: 'demo', bp: 'BP-0001' }, `${S}/pledges/BP-0001`, {}), false, 'only through memberHold');
});

test('a payment that waits for a check: what it is for is not asked for again, by the app or by an admin', async () => {
  const pay = (items) => ({ [`${S}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', status: 'to-check', amount: 75, items } });
  setup({}, pay(['L-0001']));
  assert.strictEqual((await memberHold(me())).choice.amount, 75);
  setup({}, pay(['L-0001', 'L-0002']));
  assert.strictEqual((await memberHold(me())).choice, null);
  docs[`${S}/payments/P-0001`].plan = { paid: ['L-0001'] };
  assert.strictEqual((await memberHold(me())).choice.amount, 75, 'R75 sent for R150: the plan pays only the first');
  delete docs[`${S}/payments/P-0001`].plan;
  assert.deepStrictEqual(await pledgeRows('demo', society, [member()], [1, 2].map((n) => docs[`${S}/calls/L-000${n}`]), NOW), []);
});

test('a choice from an earlier hold does not count for a new one', () => {
  setup();
  const p = { choice: 'help', at: ago(40) };
  assert.strictEqual(choiceOf(member(), p, [{ no: 'L-0001', amount: 75 }], NOW).state, 'none');
});

test('the admins\' list: who needs them, contacted ones are not counted again', async () => {
  setup();
  const rows = () => pledgeRows('demo', society, [member()], [1, 2, 3].map((n) => docs[`${S}/calls/L-000${n}`]), NOW);
  await memberChoose(me({ choice: 'help' }));
  let r = await rows();
  assert.deepStrictEqual([r[0].kind, r[0].amount, holdsToDo(r)], ['help', 150, 1]);
  await adminPledge(admin({ op: 'told', bp: 'BP-0001', kind: 'help' }));
  r = await rows();
  assert.match(r[0].told, /^Admin One/);
  assert.strictEqual(holdsToDo(r), 0);
  assert.strictEqual(pledge().choice, 'help', 'contacting them does not change their choice');
  assert.strictEqual(holdsToDo([{ kind: 'stay' }, { kind: 'leave' }, { kind: 'silent' }, { kind: 'silent' }]), 0, '2.99.3: those who have not chosen are not in the number');
  assert.strictEqual(holdsToDo([{ kind: 'help' }, { kind: 'passed' }, { kind: 'leave', ready: true }, { kind: 'silent' }]), 3);
});

test('2.55.3: everyone on hold is on the list from the first day, with no choice made; mourning families and paid ones are not', async () => {
  const L1 = `${S}/calls/L-0001`, on = (n, extra = {}) => ({ ...member(), bp: `BP-000${n}`, onHold: { since: ago(0), callId: 'L-0001' }, ...extra });
  setup();
  const list = [on(3), on(2), on(4, { family: [{ name: 'A', surname: 'B', deceasedAt: ago(5) }] }), on(5), on(6, { calls: { 'L-0001': 'paid' } }), on(7, { onHold: null })];
  docs[`${S}/requests/C-0001`] = { no: 'C-0001', bp: 'BP-0005', status: 'pending' };
  const rows = () => pledgeRows('demo', society, list, [docs[L1]], NOW), todo = async () => todoRows({}, { more: { holds: await rows() } }, true).find((r) => r.key === 'talk'); // 2.93.0: On hold is a part of Talk to them today
  assert.deepStrictEqual((await rows()).map((r) => [r.bp, r.kind, r.amount]), [['BP-0002', 'silent', 75], ['BP-0003', 'silent', 75]]);
  assert.deepStrictEqual([(await todo()).n, (await todo()).quiet, noChoice(await rows())], [0, 2, 2], '2.99.3: not in the number; the row stays and says how many');
  assert.strictEqual((await todo()).sub, 'On hold: 2 not contacted yet'); // 2.56.1: in plain words
  docs[`${S}/pledges/BP-0002`] = { bp: 'BP-0002', toldAt: new Date(NOW + 1), toldBy: 'Admin One', toldFor: 'silent' };
  assert.deepStrictEqual((await rows()).map((r) => [r.bp, !!r.told]), [['BP-0003', false], ['BP-0002', true]], 'contacted ones come last');
  assert.strictEqual((await todo()).sub, 'On hold: 1 not contacted yet');
  assert.strictEqual(todoRows({}, { more: { holds: await rows() } }, false).some((r) => r.key === 'talk'), false, 'full admins only');
});

test('2.55.3: an admin saves an agreed day for a member who made no choice: at most 28 days, not while the family mourns', async () => {
  setup();
  const rows = () => pledgeRows('demo', society, [member()], [1, 2].map((n) => docs[`${S}/calls/L-000${n}`]), NOW);
  assert.strictEqual((await rows())[0].kind, 'silent');
  await assert.rejects(adminPledge(admin({ op: 'agree', bp: 'BP-0001', until: day(29) })), /next 28 days/);
  await assert.rejects(adminPledge(admin({ op: 'agree', bp: 'BP-0001', until: day(-1) })), /next 28 days/);
  docs[`${S}/requests/C-0001`] = { no: 'C-0001', bp: 'BP-0001', status: 'pending' };
  await assert.rejects(adminPledge(admin({ op: 'agree', bp: 'BP-0001', until: day(20) })), /Agreeing on a day waits/);
  delete docs[`${S}/requests/C-0001`];
  member().family = [{ name: 'A', surname: 'B', deceasedAt: ago(5) }];
  await assert.rejects(adminPledge(admin({ op: 'agree', bp: 'BP-0001', until: day(20) })), /Agreeing on a day waits/);
  member().family = [];
  docs[`${S}/admins/one@test.local`].role = 'helper';
  await assert.rejects(adminPledge(admin({ op: 'agree', bp: 'BP-0001', until: day(20) })));
  assert.strictEqual(pledge(), undefined, 'nothing saved so far');
  docs[`${S}/admins/one@test.local`].role = 'full';
  await adminPledge(admin({ op: 'agree', bp: 'BP-0001', until: day(28) }));
  assert.deepStrictEqual([pledge().choice, pledge().until, pledge().amount, pledge().agreedBy], ['stay', day(28), 150, 'Admin One']);
  const r = await rows();
  assert.deepStrictEqual([r[0].kind, r[0].until, holdsToDo(r)], ['stay', day(28), 0]);
  await adminPledge(admin({ op: 'agree', bp: 'BP-0001', until: day(9) })); // a wrong day is put right (Change the day)
  assert.strictEqual(pledge().until, day(9));
  assert.ok(member().onHold, 'still on hold');
});

test('support comes back only when everything late is paid: a closed contribution still owed keeps the hold', () => {
  const m = { calls: { 'L-0005': 'paid' }, arrears: { 'L-0002': { amount: 75 } }, onHold: { since: ago(3), callId: 'L-0005' } };
  assert.strictEqual(rules.holdPaid(m), false);
  m.calls['L-0002'] = 'paid';
  assert.strictEqual(rules.holdPaid(m), true);
  m.arrears = { 'L-0003': { amount: 75, extraUntil: new Date(NOW + DAY) } };
  assert.strictEqual(rules.holdPaid(m), true, 'extra time an admin gave still counts');
});

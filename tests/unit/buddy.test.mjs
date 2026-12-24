// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.52.0, the buddy link: a member on hold makes a private link; the person they chose pays for them once. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { memberBuddy, buddyInfo, buddyPay } from '../../supabase/functions/api/lib/buddy.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), today = new Date(NOW + 2 * 36e5).toISOString().slice(0, 10);
let docs, ups, failUpload = false;
const me = { auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp: 'BP-0001' } }, data: {} };
const anyone = (data) => ({ auth: null, data: { sid: 'demo', ...data } });
const call = (n, d) => ({ id: `L-000${n}`, open: true, amount: 75, person: `Gogo Test${n}`, openedAt: ago(d), due: ago(d - 5) });
const setup = (extra = {}) => {
  ups = []; failUpload = false;
  docs = { [S]: { levy: 75, name: 'Demo', bank: { bank: 'Test Bank', accountNumber: '000' } }, [`${S}/calls/L-0001`]: call(1, 20), [`${S}/calls/L-0002`]: call(2, 12),
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Jabu Test', surname: 'Main', cell: '0720000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, popia: { version: '1', acceptedAt: ago(90) }, calls: {}, family: [], onHold: { since: ago(15), callId: 'L-0001' } }, ...extra };
  env.db = memDb(docs); env.secret = async () => 'unit-test-pepper';
  env.files = { upload: async (p) => { if (failUpload) throw new Error('upload failed'); ups.push(p); } };
};
const slip = (n = 1) => ({ type: 'image/png', data: btoa('\x89PNG\r\n\x1a\nslip ' + n) }); // a PNG's first bytes (2.81.0)
const pays = () => Object.keys(docs).filter((p) => p.startsWith(`${S}/payments/`)).map((p) => docs[p]);

test('the link shows only what the buddy needs; only a hash of it is kept', async () => {
  setup();
  const { token, amount } = await memberBuddy(me);
  assert.strictEqual(amount, 150);
  assert.ok(!JSON.stringify(docs).includes(token));
  assert.deepStrictEqual(await buddyInfo(anyone({ token })), { name: 'Jabu', bp: 'BP-0001', amount: 150, late: true, levy: 75, bank: { bank: 'Test Bank', accountNumber: '000' }, society: 'Demo' });
});

test('one proof: the member\'s own payment, the oldest contribution first, waiting for an admin; the hold stays; then the link is dead', async () => {
  setup();
  const { token } = await memberBuddy(me), pay = (x) => buddyPay(anyone({ token, amount: 75, paidOn: today, from: 'Zanele Helper', file: slip(), ...x }));
  await assert.rejects(pay({ from: '' }), /type your name/);
  failUpload = true; await assert.rejects(pay({ rid: 'aaaaaaaaaaaaaaa1' }), /upload failed/); failUpload = false;
  const r = await pay({ rid: 'aaaaaaaaaaaaaaa2' }), p = docs[`${S}/payments/${r.payNo}`];
  assert.deepStrictEqual([p.bp, p.plan.paid, p.amount, p.status, p.buddy], ['BP-0001', ['L-0001'], 75, 'to-check', 'Zanele Helper']);
  assert.match(p.checks, /Paid by a buddy, Zanele Helper/);
  assert.ok(docs[`${S}/members/BP-0001`].onHold);
  assert.deepStrictEqual(await pay({ rid: 'aaaaaaaaaaaaaaa2' }), { payNo: r.payNo }, 'the same one sent again after a weak signal: the first answer');
  await assert.rejects(pay({ rid: 'aaaaaaaaaaaaaaa3' }), /does not work any more/);
  assert.strictEqual(pays().length, 1);
  await assert.rejects(memberBuddy(me), /last 6 months/);
  p.status = 'rejected';
  assert.ok((await memberBuddy(me)).token, 'a rejected payment does not use up the help');
});

test('two copies sent at once are one payment', async () => {
  setup();
  const { token } = await memberBuddy(me);
  const r = await Promise.allSettled([1, 2].map((n) => buddyPay(anyone({ token, amount: 75, paidOn: today, from: 'Zanele', file: slip(n), rid: 'r' + n }))));
  assert.strictEqual(r.filter((x) => x.status === 'fulfilled').length, 1);
  assert.strictEqual(pays().length, 1);
});

test('a new link replaces the old one; an old, wrong or expired link says the same; leaving: no link', async () => {
  setup();
  const a = await memberBuddy(me), b = await memberBuddy(me);
  for (const token of [a.token, 'x', 'a'.repeat(20)]) await assert.rejects(buddyInfo(anyone({ token })), /does not work any more/);
  const l = Object.keys(docs).find((k) => k.includes('/buddy/links/')); docs[l].exp = NOW - 1;
  await assert.rejects(buddyInfo(anyone({ token: b.token })), /does not work any more/);
  setup({ [`${S}/pledges/BP-0001`]: { choice: 'leave', at: ago(1), items: [] } });
  await assert.rejects(memberBuddy(me), /change your mind first/);
});

// 2.74.0 (the owner, 24 Dec 2026): a member who owes but is not on hold yet can ask a buddy too.
const owesNotLate = (extra = {}) => {
  setup(extra);
  delete docs[`${S}/calls/L-0001`]; delete docs[`${S}/calls/L-0002`]; delete docs[`${S}/members/BP-0001`].onHold;
  docs[`${S}/calls/L-0003`] = call(3, 1); // opened yesterday: owed, due in 4 days, not late
};

test('owes but not on hold: a link for what is owed, "late" is false; it pays the contribution and counts for the 6 months', async () => {
  owesNotLate();
  const r = await memberBuddy(me);
  assert.deepStrictEqual([r.amount, r.late], [75, false]);
  assert.deepStrictEqual(await buddyInfo(anyone({ token: r.token })), { name: 'Jabu', bp: 'BP-0001', amount: 75, late: false, levy: 75, bank: { bank: 'Test Bank', accountNumber: '000' }, society: 'Demo' });
  const { payNo } = await buddyPay(anyone({ token: r.token, amount: 75, paidOn: today, from: 'Zanele Helper', file: slip(), rid: 'bbbbbbbbbbbbbbb1' }));
  const p = docs[`${S}/payments/${payNo}`];
  assert.deepStrictEqual([p.plan.paid, p.status, p.buddy], [['L-0003'], 'to-check', 'Zanele Helper']);
  assert.ok(!docs[`${S}/members/BP-0001`].onHold, 'a buddy\'s payment never puts anyone on hold');
  docs[`${S}/calls/L-0004`] = call(4, 0); // a new contribution: still once in 6 months
  await assert.rejects(memberBuddy(me), /last 6 months/);
});

test('late but the hold check has not run yet: a link too, for everything owed', async () => {
  setup(); delete docs[`${S}/members/BP-0001`].onHold;
  const r = await memberBuddy(me);
  assert.deepStrictEqual([r.amount, r.late], [150, false]);
});

test('nothing owed, or a payment waiting for a check covers it: no link', async () => {
  owesNotLate();
  docs[`${S}/members/BP-0001`].calls = { 'L-0003': 'P-0009' };
  await assert.rejects(memberBuddy(me), /Nothing to pay right now/);
  owesNotLate({ [`${S}/payments/P-0010`]: { no: 'P-0010', bp: 'BP-0001', amount: 75, status: 'to-check', items: ['L-0003'], plan: { paid: ['L-0003'], took: {}, credit: 0 } } });
  await assert.rejects(memberBuddy(me), /Nothing to pay right now/);
});

test('not while the family is dealing with a death: an open request, or a death in the last 30 days; on hold or not', async () => {
  for (const held of [false, true]) {
    const go = held ? setup : owesNotLate;
    go({ [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', status: 'pending' } });
    await assert.rejects(memberBuddy(me), /speak to an admin/);
    go(); docs[`${S}/members/BP-0001`].family = [{ id: 'f1', name: 'Gogo Test', deceasedAt: ago(10) }];
    await assert.rejects(memberBuddy(me), /speak to an admin/);
    docs[`${S}/members/BP-0001`].family[0].deceasedAt = ago(40);
    assert.ok((await memberBuddy(me)).token, 'after 30 days the link can be made again');
  }
});

test('asked to leave: no link, also when nothing is late any more but something new is owed', async () => {
  setup({ [`${S}/pledges/BP-0001`]: { choice: 'leave', at: ago(1), items: ['L-0001', 'L-0002'] } });
  docs[`${S}/members/BP-0001`].calls = { 'L-0001': 'P-0001', 'L-0002': 'P-0002' };
  docs[`${S}/calls/L-0003`] = call(3, 1);
  await assert.rejects(memberBuddy(me), /change your mind first/);
  setup({ [`${S}/pledges/BP-0001`]: { choice: 'leave', at: ago(30), items: [] } }); // a choice from an earlier hold does not count
  assert.ok((await memberBuddy(me)).token);
});

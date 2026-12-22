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
const slip = (n = 1) => ({ type: 'image/png', data: btoa('slip ' + n) });
const pays = () => Object.keys(docs).filter((p) => p.startsWith(`${S}/payments/`)).map((p) => docs[p]);

test('the link shows only what the buddy needs; only a hash of it is kept', async () => {
  setup();
  const { token, amount } = await memberBuddy(me);
  assert.strictEqual(amount, 150);
  assert.ok(!JSON.stringify(docs).includes(token));
  assert.deepStrictEqual(await buddyInfo(anyone({ token })), { name: 'Jabu', bp: 'BP-0001', amount: 150, levy: 75, bank: { bank: 'Test Bank', accountNumber: '000' }, society: 'Demo' });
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

test('a new link replaces the old one; an old, wrong or expired link says the same; not on hold or leaving: no link', async () => {
  setup();
  const a = await memberBuddy(me), b = await memberBuddy(me);
  for (const token of [a.token, 'x', 'a'.repeat(20)]) await assert.rejects(buddyInfo(anyone({ token })), /does not work any more/);
  const l = Object.keys(docs).find((k) => k.includes('/buddy/links/')); docs[l].exp = NOW - 1;
  await assert.rejects(buddyInfo(anyone({ token: b.token })), /does not work any more/);
  setup({ [`${S}/pledges/BP-0001`]: { choice: 'leave', at: ago(1), items: [] } });
  await assert.rejects(memberBuddy(me), /change your mind first/);
  setup(); delete docs[`${S}/members/BP-0001`].onHold;
  await assert.rejects(memberBuddy(me), /not on hold any more/);
});

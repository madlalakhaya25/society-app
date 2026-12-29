// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.54.0, the boost pot: what fills it, what it gives, that late money repays it first, and that it is off until members voted.
// Made-up names and data only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { potNow, topUp, potOf, adminPot, potSeen } from '../../supabase/functions/api/lib/pot.js';
import { familyMoney, partRoom, releaseRoom } from '../../supabase/functions/api/lib/parts.js';
import { submitPayment } from '../../supabase/functions/api/lib/member.js';
import { adminPayoutPrepare, adminPayoutBanked } from '../../supabase/functions/api/lib/payout.js';
import { canRead } from '../../supabase/functions/api/lib/reads.js';

const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY), limit = 15000;
let docs;
const admin = (data, email = 'one@test.local') => ({ auth: { uid: 'a', token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) }, ...more });
/** paid: how many members paid each contribution ({ 'L-0001': 210, … }); a made-up member for each. */
const setup = (paid, extra = {}, society = {}) => {
  docs = { [S]: { levy: 75, payout: limit, adminCount: 2, payoutApprovers: [{ email: 'one@test.local', name: 'one' }, { email: 'two@test.local', name: 'two' }], ...society },
    [`${S}/admins/one@test.local`]: adm('one', { super: true }), [`${S}/admins/two@test.local`]: adm('two') };
  for (let n = 1; n <= Math.max(...Object.values(paid)); n++) {
    const bp = `BP-${String(n).padStart(4, '0')}`;
    docs[`${S}/members/${bp}`] = { bp, name: 'Test', surname: `Member${n}`, cell: '0720000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, family: [], calls: Object.fromEntries(Object.entries(paid).filter(([, k]) => n <= k).map(([id]) => [id, 'paid'])) };
  }
  for (const id of Object.keys(paid)) docs[`${S}/calls/${id}`] = { id, open: false, amount: 75, person: 'Gogo Test', openedAt: ago(20), closedAt: ago(10), due: ago(15) };
  Object.assign(docs, extra);
  env.db = memDb(docs); env.secret = () => 'made-up-pepper';
};
const pay = (id, from, to) => { for (let n = from; n <= to; n++) docs[`${S}/members/BP-${String(n).padStart(4, '0')}`].calls[id] = 'paid'; };
const request = (no, callId, more = {}) => ({ [`${S}/requests/${no}`]: { no, bp: 'BP-9000', callId, status: 'approved', person: 'Gogo Test', claimant: 'Sipho Test', ...more } });
const see = () => adminPot(admin({ op: 'see' }));
const ON = { op: 'on', why: 'WhatsApp poll, 5 to 12 January: 140 yes' };

test('the top-up: nothing below R1,000; the smallest of the gap, R1,000 and half the pot', () => {
  const t = (b, c) => topUp(b, { collected: c, limit });
  assert.deepStrictEqual([t(999, 12000), t(1000, 12000), t(1575, 12000), t(5000, 12000), t(5000, 14700), t(5000, 15000)], [0, 500, 787, 1000, 300, 0]);
});

test('late contributions repay the pot first, then the family gets more, up to the limit', () => {
  const top = { amount: 750, collected: 12000 }, f = (c) => familyMoney({ collected: c, limit, top });
  assert.deepStrictEqual([f(12000), f(12375), f(12750), f(13500), f(16000)], [12750, 12750, 12750, 13500, 15000]);
  assert.strictEqual(f(11850), 12600, 'undone money is off the family amount');
  assert.strictEqual(familyMoney({ collected: 16000, limit }), 16000, 'no help: as before');
  assert.deepStrictEqual([partRoom({ collected: f(12000), limit, ended: true }).room, releaseRoom({ collected: f(12375), limit, paid: 12250, held: 500 }).amount], [12750, 500]);
});

test('only R5 left over after everything the payment pays counts, and only while confirmed', () => {
  const p = (more) => potOf({ pot: 5, status: 'confirmed', applied: { roundup: 5 }, ...more });
  assert.deepStrictEqual([p(), p({ status: 'undone' }), p({ applied: { roundup: 0 } }), p({ pot: undefined }), p({ applied: { roundup: 2 } })], [5, 0, 0, 0, 2]);
});

test('off by default; only a super admin switches it on, with the vote written down; it starts at R0', async () => {
  setup({ 'L-0001': 210 }, request('C-0001', 'L-0001', { status: 'paid', paidAmount: 15000 }));
  const off = await see();
  assert.deepStrictEqual([off.on, off.balance, off.everOn], [false, 0, false]);
  await assert.rejects(adminPot(admin({ op: 'add', no: 'C-0001' })), /pot is off/);
  await assert.rejects(adminPot(admin({ op: 'on', why: 'yes' })), /how the members voted/);
  await assert.rejects(adminPot(admin(ON, 'two@test.local')), /Only a super admin/);
  await adminPot(admin(ON));
  assert.deepStrictEqual(docs[S].pot, { on: true }, 'members see only that it is on');
  assert.strictEqual((await see()).balance, 0, 'the R750 already above R15,000 stays with the society');
  pay('L-0001', 211, 210); docs[`${S}/members/BP-0211`] = { bp: 'BP-0211', calls: { 'L-0001': 'paid' } };
  assert.strictEqual((await see()).balance, 75);
  // Switched off: what comes in counts for the society; switched on again: the pot has what it had.
  await adminPot(admin({ op: 'off', why: 'Members asked for a break' }));
  docs[`${S}/members/BP-0212`] = { bp: 'BP-0212', calls: { 'L-0001': 'paid' } };
  assert.strictEqual((await see()).balance, 75);
  await adminPot(admin(ON));
  assert.strictEqual((await see()).balance, 75);
  docs[`${S}/members/BP-0213`] = { bp: 'BP-0213', calls: { 'L-0001': 'paid' } };
  assert.strictEqual((await see()).balance, 150);
  assert.strictEqual(canRead({ token: { role: 'member', sid: 'demo', bp: 'BP-0001' } }, `${S}/private/pot`) === true, false);
});

test('help for a family: worked out by the server, once, before the payment; the pot is never used twice', async () => {
  setup({ 'L-0001': 230, 'L-0002': 160, 'L-0003': 160 }, { ...request('C-0001', 'L-0001', { status: 'paid', paidAmount: 15000 }), ...request('C-0002', 'L-0002'), ...request('C-0003', 'L-0003'),
    [`${S}/private/pot`]: { on: true, base: { 'L-0001': 675 }, vote: 'x', v: 1 } }, { pot: { on: true } });
  const s = await see();
  assert.deepStrictEqual([s.balance, s.can], [1575, { 'C-0002': 787, 'C-0003': 787 }]);
  assert.strictEqual((await adminPot(admin({ op: 'add', no: 'C-0002' }))).amount, 787);
  assert.deepStrictEqual([(await see()).balance, (await see()).can], [788, {}], 'below R1,000 it gives nothing more');
  await assert.rejects(adminPot(admin({ op: 'add', no: 'C-0002' })), /already has help/);
  await assert.rejects(adminPot(admin({ op: 'add', no: 'C-0003' })), /opens at R1,000/);
  // The payment: R12,000 collected + R787 (2.119.0: nothing is held back).
  await assert.rejects(adminPayoutPrepare(admin({ no: 'C-0002', amount: 12788, paidTo: 'Sipho Test', account: 'FNB 62 0000 1111' })), /at most R12,787/);
  await adminPayoutPrepare(admin({ no: 'C-0002', amount: 12787, paidTo: 'Sipho Test', account: 'FNB 62 0000 1111' }));
  // Five late contributions repay R375 of it.
  pay('L-0002', 161, 165);
  assert.strictEqual((await see()).balance, 1163);
  // Taking it off clears the payment that was worked out with it.
  await adminPot(admin({ op: 'remove', no: 'C-0002' }));
  assert.deepStrictEqual([docs[`${S}/requests/C-0002`].potTop, docs[`${S}/requests/C-0002`].payout, (await see()).balance], [null, null, 1575]);
});

test('not while members still contribute, not when nothing is missing, not for your own family', async () => {
  setup({ 'L-0001': 230, 'L-0002': 100, 'L-0003': 200 }, { ...request('C-0001', 'L-0001', { status: 'paid', paidAmount: 15000 }), ...request('C-0002', 'L-0002'), ...request('C-0003', 'L-0003'),
    [`${S}/private/pot`]: { on: true, base: {}, vote: 'x', v: 1 } }, { pot: { on: true } });
  Object.assign(docs[`${S}/calls/L-0002`], { open: true, openedAt: ago(3) });
  await assert.rejects(adminPot(admin({ op: 'add', no: 'C-0002' })), /still contributing/);
  await assert.rejects(adminPot(admin({ op: 'add', no: 'C-0003' })), /nothing is missing/);
  docs[`${S}/calls/L-0002`].open = false; docs[`${S}/admins/one@test.local`].bp = 'BP-9000';
  await assert.rejects(adminPot(admin({ op: 'add', no: 'C-0002' })), /own/);
});

test('the bank check counts help from the pot only once that money was seen in the bank', async () => {
  setup({ 'L-0002': 2 }, { ...request('C-0002', 'L-0002', { potTop: { amount: 5, collected: 150 } }), [`${S}/private/pot`]: { on: true, base: {}, vote: 'x', v: 1 },
    [`${S}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', status: 'confirmed', items: ['L-0002'], amount: 80, pot: 5, applied: { paid: ['L-0002'], roundup: 5 } },
    [`${S}/payments/P-0002`]: { no: 'P-0002', bp: 'BP-0002', status: 'confirmed', items: ['L-0002'], amount: 75, applied: { paid: ['L-0002'], roundup: 0 }, seenOnStatement: { at: ago(1) } } }, { pot: { on: true } });
  const b = () => adminPayoutBanked(admin({ no: 'C-0002' }));
  assert.deepStrictEqual((({ collected, banked, pot }) => ({ collected, banked, pot }))(await b()), { collected: 155, banked: 75, pot: 5 });
  docs[`${S}/payments/P-0001`].seenOnStatement = { at: ago(1) };
  assert.strictEqual((await b()).banked, 155);
});

test('a member adds R5: only when they ticked it, only while the pot is on, and never instead of what they owe', async () => {
  const slip = (n) => ({ type: 'image/png', data: Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('made-up slip ' + n)]).toString('base64'), name: 's.png' });
  const send = (n, amount, more = {}) => submitPayment({ auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp: 'BP-0001' } }, data: { rid: `rid-made-up-${n}-0000`, amount, paidOn: new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10), method: 'EFT', file: slip(n), ...more } });
  for (const [k, on, amount, more, want] of [[1, true, 80, { pot: true }, 5], [2, true, 80, {}, undefined], [3, false, 80, { pot: true }, undefined], [4, true, 75, { pot: true }, undefined]]) {
    setup({ 'L-0001': 0, 'L-0002': 1 }, {}, { pot: { on } });
    docs[`${S}/calls/L-0001`].open = true;
    Object.assign(docs[`${S}/members/BP-0001`], { popia: { version: '1', acceptedAt: ago(30) }, popiaAt: ago(30), popiaVersion: '1' });
    env.files = { upload: async () => {} };
    const r = await send(k, amount, more), p = docs[`${S}/payments/${r.payNo}`];
    assert.deepStrictEqual([p.pot, p.items, p.plan.paid], [want, ['L-0001'], ['L-0001']], `case ${k}`);
    if (want) assert.match(p.checks, /boost pot/);
  }
});

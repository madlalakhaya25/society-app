// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// End-to-end test of the member side against the local Supabase stack (made-up data only).
import test from 'node:test';
import assert from 'node:assert';
import { readDoc, client, seed, codeHash, newSid, errOf, PDF } from './helpers.mjs';

const SID = newSid('member');
const M = client();

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Demo Society', regFee: 65, levy: 65, popiaVersion: '2026-11', supportOpen: true },
    [`societies/${SID}/members/BP-0001`]: {
      bp: 'BP-0001', name: 'Thandi', surname: 'Mokoena', cell: '0821234567', status: 'active', regFee: { status: 'unpaid' },
      family: [{ id: 'p1', name: 'Sipho Mokoena', role: 'Dependent', relationship: 'Child', addedAt: '2026-10-29T10:00:00Z' }],
    },
    [`societies/${SID}/members/BP-0002`]: { bp: 'BP-0002', name: 'Lindi', surname: 'Nkosi', cell: '0831112222', status: 'active', regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [] },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`societies/${SID}/private/codes/members/BP-0002`]: { hash: await codeHash(SID, 'BP-0002', '5678') },
    [`societies/${SID}/calls/L-0001`]: { open: true, person: 'J. Dlamini', amount: 65 },
  });
});

test('wrong details are refused with one message, and 5 wrong codes block only that member', async () => {
  const bad = { sid: SID, bp: 'BP-0002', cell: '0831112222', code: '0000' };
  for (let i = 0; i < 5; i++) assert.match(await errOf(M.call('memberSignIn', bad)), /could not match/);
  assert.match(await errOf(M.call('memberSignIn', { ...bad, code: '5678' })), /Too many wrong tries/);
  assert.match(await errOf(M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0829999999', code: '1234' })), /could not match/);
});

test('member signs in, reads only their own data, accepts privacy, pays, reports a death', async () => {
  const { token } = await M.call('memberSignIn', { sid: SID, bp: 'bp 1', cell: '082 123 4567', code: '1234' });
  M.asMember(token);
  const me = await M.read({ path: `societies/${SID}/members/BP-0001` });
  assert.strictEqual(me.data.name, 'Thandi');
  assert.match(await errOf(M.read({ path: `societies/${SID}/members/BP-0002` })), /permissions/);

  const pay0 = { items: ['REG'], amount: 65, paidOn: '2026-11-19', method: 'EFT', file: { type: 'application/pdf', data: PDF } };
  assert.match(await errOf(M.call('submitPayment', pay0)), /privacy notice/);
  assert.match(await errOf(M.call('acceptPopia', {})), /tick the box/, 'agreeing must be explicit');
  await M.call('acceptPopia', { agree: true });

  const pay = await M.call('submitPayment', { ...pay0, rid: 'r1', items: ['REG', 'L-0001'], amount: 120 });
  assert.match(pay.payNo, /^P-\d{4}$/);
  const again = await M.call('submitPayment', { ...pay0, rid: 'r1' });
  assert.strictEqual(again.payNo, pay.payNo, 'a retried send must not save twice');
  const mine = await M.read({ parent: `societies/${SID}/payments`, where: [['bp', '==', 'BP-0001']] });
  assert.strictEqual(mine.docs.length, 1);
  assert.strictEqual(mine.docs[0].data.checks, undefined, '2.55.6: the notes for the admins never reach the phone');
  assert.match((await readDoc(`societies/${SID}/payments/${pay.payNo}`)).checks, /R120 paid, R130 due: R10 short/);
  assert.match(await errOf(M.call('submitPayment', pay0)), /tick what you paid/);
  assert.match(await errOf(M.read({ parent: `societies/${SID}/payments` })), /permissions/, 'cannot list other members’ payments');

  assert.match(await errOf(M.call('submitRequest', { personId: 'p1', dateOfDeath: '2026-11-18', claimant: 'Thandi Mokoena', consent: true, file: { type: 'application/pdf', data: PDF } })), /registration fee/);
});

test('a paid-up member can report a death once; status check needs the right cellphone', async () => {
  await seed({ [`societies/${SID}/members/BP-0001`]: { regFee: { status: 'paid' } } }, true);
  const body = { personId: 'p1', dateOfDeath: '2026-11-18', claimant: 'Thandi Mokoena', consent: true, file: { type: 'application/pdf', data: PDF } };
  const req = await M.call('submitRequest', body);
  assert.match(req.requestNo, /^C-\d{4}$/);
  assert.match(await errOf(M.call('submitRequest', body)), /already received/);
  M.signOut();
  const st = await M.call('requestStatus', { sid: SID, no: req.requestNo, cell: '0821234567' });
  assert.match(st.status, /Received/);
  assert.match(await errOf(M.call('requestStatus', { sid: SID, no: req.requestNo, cell: '0800000000' })), /could not match/);
});

test('find my BP number by cellphone and surname (one typing mistake allowed)', async () => {
  const r = await M.call('findMyNumber', { sid: SID, cell: '0821234567', surname: 'Mokoen' });
  assert.deepStrictEqual(r.found, [{ bp: 'BP-0001', name: 'Thandi Mokoena' }]);
  assert.match(await errOf(M.call('findMyNumber', { sid: SID, cell: '0821234567', surname: 'Smith' })), /could not find/);
});

test('a forged or missing member token cannot act', async () => {
  M.asMember('m.eyJyb2xlIjoibWVtYmVyIiwic2lkIjoieCIsImJwIjoiQlAtMDAwMSJ9.AAAA');
  assert.match(await errOf(M.call('acceptPopia', {})), /sign in again/);
  M.signOut();
  assert.match(await errOf(M.read({ path: `societies/${SID}` })), /permissions/);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Money check: lines saved as dealt with come back in the figures (and can be put back), and waiting payments are included.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('mcheck');
const A = client(), L = client();
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, l: `l-${tag}@test.local` };

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Money Check Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11' },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Helper', role: 'limited' },
    [`societies/${SID}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', amount: 75, items: ['L-0001'], paidOn: '2026-12-01', method: 'EFT', status: 'to-check' },
  });
});

test('lines dealt with are remembered, and can be put back', async () => {
  for (const [who, e] of [[A, E.a], [L, E.l]]) { who.asAdmin(await adminToken(e)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  const KEY = 'L0123456789abcdef';
  assert.match(await errOf(L.call('adminSettleLines', { sid: SID, lines: [{ key: KEY, note: 'x' }] })), /Only full admins/);
  assert.match(await errOf(A.call('adminSettleLines', { sid: SID, lines: [{ key: 'bad', note: 'Kept by the fund' }] })), /Unknown line/);
  assert.match(await errOf(A.call('adminSettleLines', { sid: SID, lines: [{ key: KEY }] })), /Say what the line is/);
  await A.call('adminSettleLines', { sid: SID, lines: [{ key: KEY, d: '2026-12-01', desc: 'Cash Dep Testville', amount: 80, bp: 'BP-0002', note: 'BP-0002 R80, extra R5 kept by the fund' }, { key: 'pay-P-0001', note: 'EFT arrives tomorrow' }] });
  let f = await A.call('adminMoneyFigures', { sid: SID });
  assert.strictEqual(f.settled[KEY].note, 'BP-0002 R80, extra R5 kept by the fund');
  assert.strictEqual(f.settled[KEY].bp, 'BP-0002');
  assert.ok(f.settled['pay-P-0001']);
  assert.deepStrictEqual(f.waiting.map((p) => p.no), ['P-0001']);
  await A.call('adminSettleLines', { sid: SID, undo: KEY });
  f = await A.call('adminMoneyFigures', { sid: SID });
  assert.ok(!f.settled[KEY]);
});

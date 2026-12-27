// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-12b): the Money tab's row, Checks and the page say the same two sides (lib/banksides.js, adminBankSides). The page keeps
// what it worked out; a row that asks within 5 minutes gets it in one small read, and after that it is worked out again. Invented data.
import test from 'node:test';
import assert from 'node:assert';
import { as, bank, CASH, eft, kase, member, S, store } from './cases/build.mjs';
import '../../supabase/functions/api/lib/app.js';
import { adminBankGap, adminBankSides } from '../../supabase/functions/api/lib/adminbankgap.js';
import { SIDES_MS, sidesOf } from '../../supabase/functions/api/lib/banksides.js';

const row = async (more = {}) => (await adminBankSides(as('one', more))).sides;
const page = async (who = 'two') => (await adminBankGap(as(who, {}))).gap.sides;

test('the page, the row and Checks agree; what was kept is used for 5 minutes, then worked out again', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-25T08:00:00Z') });
  const b = bank([['2026-11-10', eft('BP-9001'), 75], ['2026-11-12', CASH, 225]]), docs = store(kase({ ...b, members: [member('BP-9001')] }));
  const p = await page(), kept = docs[`${S}/stats/bankSides`], r = await row();
  assert.deepStrictEqual([p.bankMore, p.appMore, r.bankMore, r.appMore, r.age], [30000, 0, 30000, 0, 0]);
  assert.deepStrictEqual(Object.keys(kept).sort(), ['apart', 'appMore', 'at', 'bankMore', 'from', 'id', 'to'], 'sums and dates only: no member, no line');
  // Something changes elsewhere: the row says the kept one for 5 minutes, unless the page or Run it now works it out again.
  docs[`${S}/statementLines/${b.lines[1].key}`] = { key: b.lines[1].key, d: b.lines[1].d, desc: '', amount: 225, payNos: [], note: 'An invented note' };
  t.mock.timers.tick(SIDES_MS - 1000); assert.deepStrictEqual([(await row()).bankMore, (await row()).age], [30000, SIDES_MS - 1000]);
  t.mock.timers.tick(1000); const now = await row(); assert.deepStrictEqual([now.bankMore, now.age], [(await page()).bankMore, 0]);
  assert.strictEqual(now.bankMore, 7500);
});

test('Run it now works it out again at once; only a full admin may ask', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-25T08:00:00Z') });
  const b = bank([['2026-11-10', CASH, 225]]), docs = store(kase({ ...b, members: [member('BP-9001')] }));
  docs[`${S}/stats/bankSides`] = { id: 'old', from: '2026-10-01', to: '2026-10-31', bankMore: 1, appMore: 1, apart: 0, at: new Date() };
  assert.strictEqual((await row()).bankMore, 1); assert.strictEqual((await row({ fresh: true })).bankMore, 22500);
  assert.strictEqual(sidesOf(null), null);
  await assert.rejects(adminBankSides(as('nobody', {})), /./);
});

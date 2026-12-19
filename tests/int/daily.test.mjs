// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The midnight check writes one activity-log line, changes no member, and does nothing twice in a day.
import test from 'node:test';
import assert from 'node:assert';
import { seed, readDoc, newSid, API, cronKey } from './helpers.mjs';

const SID = newSid('daily');
const late = new Date(Date.now() - 3600e3);

test('the daily check logs the paused members once and changes nobody', async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Daily Test', regFee: 65, regFeeLive: true, maxMembers: 10 },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'One', surname: 'Daily', status: 'active', regFee: { status: 'unpaid', due: late } },
    [`societies/${SID}/members/BP-0002`]: { bp: 'BP-0002', name: 'Two', surname: 'Daily', status: 'active', regFee: { status: 'paid' } },
    [`societies/${SID}/members/BP-0003`]: { bp: 'BP-0003', name: 'Three', surname: 'Daily', status: 'active', regFee: { status: 'unpaid', due: new Date(Date.now() + 86400e3) } },
  });
  const key = await cronKey();
  const post = (headers) => fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ fn: 'dailyCheck' }) });
  // 2.29.0: only the database's own job (which sends the cron key) runs the check; anyone else is refused and nothing happens.
  assert.strictEqual((await post({})).status, 403, 'no key: refused');
  assert.strictEqual((await post({ 'x-cron-key': 'not-the-key' })).status, 403, 'a wrong key: refused');
  const run = async () => (await (await post({ 'x-cron-key': key })).json()).result;
  const first = (await run()).find((x) => x.sid === SID);
  assert.strictEqual(first.paused, 1, 'only the unpaid member past the pay-by date');
  const again = (await run()).find((x) => x.sid === SID);
  assert.ok(!again, 'nothing happens twice in one day');
  assert.strictEqual((await readDoc(`societies/${SID}/members/BP-0001`)).status, 'active', 'no record is changed');
  assert.strictEqual((await readDoc(`societies/${SID}/stats/daily`)).paused, 1);
});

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

test('2.76.0: the night deletes the certificates of requests finished long enough ago, never of an open one', async () => {
  const CS = newSid('certs'), old = new Date(Date.now() - 200 * 86400e3), fresh = new Date(Date.now() - 86400e3);
  const file = (no) => `societies/${CS}/requests/${no}/made-up.pdf`;
  const req = (no, more) => ({ [`societies/${CS}/requests/${no}`]: { no, bp: 'BP-0001', person: 'Made Up', receivedAt: old, file: file(no), idLast4: '0000', ...more } });
  await seed({
    [`societies/${CS}`]: { name: 'Certificates Test', regFee: 65, maxMembers: 10, certMonths: 6 },
    ...req('C-0001', { status: 'paid', paidAt: old }), ...req('C-0002', { status: 'paid', paidAt: fresh }),
    ...req('C-0003', { status: 'rejected', rejectedAt: old }), ...req('C-0004', { status: 'rejected', rejectedAt: fresh }),
    ...req('C-0005', { status: 'pending' }), ...req('C-0006', { status: 'approved', approvedAt: old }),
  });
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-key': await cronKey() }, body: JSON.stringify({ fn: 'dailyCheck' }) });
  assert.strictEqual(r.status, 200);
  const left = [];
  for (const n of [1, 2, 3, 4, 5, 6]) left.push((await readDoc(`societies/${CS}/requests/C-000${n}`)).file ? 'kept' : 'deleted');
  assert.deepStrictEqual(left, ['deleted', 'kept', 'deleted', 'kept', 'kept', 'kept']);
  const gone = await readDoc(`societies/${CS}/requests/C-0003`);
  assert.deepStrictEqual([gone.status, gone.person, gone.idLast4, gone.fileDeletedAfter], ['rejected', 'Made Up', '0000', 6], 'the request and its details stay');
});

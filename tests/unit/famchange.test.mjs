// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// What an admin reads on a family change before approving it (web/admin/famchange.js), and that the pages use it. All names, numbers
// and dates are made up.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { changeCard, alsoRows, noWaitNow, sameNameRows, canPutBack, detailsText } from '../../web/admin/famchange.js';

const day = (n) => new Date(Date.now() - n * 864e5 + 2 * 36e5).toISOString().slice(0, 10);
const soc = { waitFrom: '2026-11-30' };
const read = (f) => readFileSync(new URL('../../web/admin/' + f, import.meta.url), 'utf8');

test('a baby on another list: the card never says "no waiting period", and names the way out', () => {
  const x = { kind: 'add', member: 'Nomsa Mokoena', person: { name: 'Lwazi Mokoena', relationship: 'Child', born: day(10), bornSeen: true } };
  assert.deepStrictEqual([noWaitNow(x), alsoRows(x, soc)], [true, []]);
  const y = { ...x, alsoOn: { since: day(4) } };
  assert.strictEqual(noWaitNow(y), false);
  assert.match(alsoRows(y, soc)[0][1], /this listing waits 30 days\. For a baby.*Move to a parent's list/);
  assert.deepStrictEqual(alsoRows(y, {}), [], 'no waiting period, nothing to say');
});

test('a correction shows old, new and what it does to the day they are supported from; a put back shows its history', () => {
  const c = changeCard({ kind: 'correct', bp: 'BP-0001', member: 'Nomsa Mokoena', addedAt: day(2), was: { relationship: 'Child' }, person: { name: 'Lwazi Mokoena', relationship: 'Child', born: day(10), bornSeen: true }, keyedBy: 'Admin: Admin A' }, { waitFrom: day(60) });
  const row = (k, card = c) => (card.rows.find((r) => r[0] === k) || [])[1];
  assert.strictEqual(row('Was'), 'Child, no date of birth');
  assert.strictEqual(row('Becomes'), detailsText({ relationship: 'Child', born: day(10), bornSeen: true }));
  assert.match(row('Supported from'), /\(now /);
  const p = changeCard({ kind: 'putback', bp: 'BP-0001', member: 'Nomsa Mokoena', addedAt: day(300), removedAt: day(1), removedBy: 'Admin A', removedWhy: 'Listed twice', reason: 'Removed by mistake', person: { name: 'Thandi Mokoena', relationship: 'Child' } }, soc);
  assert.match(row('Taken off', p), /by Admin A: Listed twice/);
  assert.strictEqual(row('Why put back', p), 'Removed by mistake');
  assert.strictEqual(changeCard({ kind: 'add', person: {} }, soc), null);
});

test('a person with the member\'s own name gets a note; only a plain removal can be put back', () => {
  assert.strictEqual(sameNameRows({ member: 'Nomsa Mokoena', person: { name: 'Mokoena Nomsa' } }).length, 1);
  assert.deepStrictEqual(sameNameRows({ member: 'Nomsa Mokoena', person: { name: 'Thandi Mokoena' } }), []);
  assert.deepStrictEqual([{ reason: 'Added by mistake' }, { reason: 'Merged a person listed twice: kept' }, { moved: true }, { reason: 'Replaced by X' }, { reason: 'x', requestNo: 'C-0001' }].map(canPutBack), [true, false, false, false, false]);
});

test('the pages use these words, and an admin\'s own membership has no buttons to change it', () => {
  const items = read('todoitems.js'), members = read('members.js');
  for (const w of ['changeCard(', 'alsoRows(', 'sameNameRows(', 'noWaitNow(']) assert.ok(items.includes(w), w);
  assert.ok(!/samePerson\(p\.name/.test(members) && members.includes('sameEntry(p, n)'), 'the same rule as the server for a spelling fix');
  assert.match(members, /const own = !!S\.me\.bp && bp === S\.me\.bp/);
  assert.ok(read('sw.js').includes("'famchange.js'"));
});

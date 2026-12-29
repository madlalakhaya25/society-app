// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.119.0, bank proof for money paid ahead that an admin added by hand and two admins tied to its own bank line (bankLines.handTie,
// private/handTies): it counts as seen in the bank for a family's payment, and in help to finish, up to the tied amount, once only, and not
// any more once the tie is put back. Made-up names and data only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { bankEvidence, bankedWith, bankedFor, creditUse, tiedOf } from '../../supabase/functions/api/lib/banked.js';
import { giftsSeen } from '../../supabase/functions/api/lib/boost.js';
import { creditEntryId } from '../../supabase/functions/api/lib/ledger.js';

const S = 'societies/demo', at = (d, h = 10) => new Date(`2026-12-${String(d).padStart(2, '0')}T${h}:00:00Z`), KEY = (n) => `L${String(n).repeat(16)}`;
const hand = (amount, d, more = {}) => ({ amount, at: at(d), reason: 'Advance payment', by: 'Admin one', ...more });
const use = (callId, amount, d) => ({ amount: -amount, at: at(d), reason: `Used for ${callId}`, by: 'The app' });
const gift = (amount, d) => ({ amount: -amount, at: at(d), reason: 'Help to finish L-0002 (C-0002)', by: 'The app' });
const id = (bp, d) => creditEntryId(bp, at(d).getTime());
let docs;
/** Two members, each with R75 added by hand on 1 December that paid L-0001 on 5 December; nothing of it is seen in the bank yet. */
function setup() {
  docs = {};
  for (const bp of ['BP-0001', 'BP-0002']) docs[`${S}/members/${bp}`] = { bp, calls: { 'L-0001': 'credit' }, creditLog: [hand(75, 1), use('L-0001', 75, 5)] };
  for (const n of [1, 2]) docs[`${S}/bankLines/${KEY(n)}`] = { key: KEY(n), d: '2026-12-01', in: 75, desc: `MADE UP ${n}` };
  env.db = memDb(docs);
}
/** As applyTieHand saves it: the line keeps the entry, and the entry keeps its line. */
function tie(n, bp, d = 1, more = {}) {
  docs[`${S}/bankLines/${KEY(n)}`].handTie = { entry: id(bp, d), bp, amount: 75, day: '2026-12-01', prop: `Q-000${n}`, at: at(6), ...more };
  const t = docs[`${S}/private/handTies`] || { ties: {} };
  docs[`${S}/private/handTies`] = { ties: { ...t.ties, [id(bp, d)]: { key: KEY(n), prop: `Q-000${n}`, at: at(6) } } };
}
const members = () => ['BP-0001', 'BP-0002'].map((bp) => docs[`${S}/members/${bp}`]);
const banked = async (list = members()) => bankedWith(await bankEvidence('demo'), { callId: 'L-0001', amount: 75, members: list }).banked;

test('tied to its own bank line by two admins: seen in the bank; put back: not any more', async () => {
  setup();
  assert.strictEqual(await banked(), 0);
  tie(1, 'BP-0001');
  assert.strictEqual(await banked(), 75);
  tie(2, 'BP-0002');
  assert.strictEqual(await banked(), 150);
  // Put back: the save takes it off both.
  docs[`${S}/bankLines/${KEY(1)}`].handTie = null;
  delete docs[`${S}/private/handTies`].ties[id('BP-0001', 1)];
  assert.strictEqual(await banked(), 75);
});

test('only when the line and the list of ties say the same', async () => {
  for (const spoil of [() => { docs[`${S}/bankLines/${KEY(1)}`].handTie = null; }, () => { docs[`${S}/bankLines/${KEY(1)}`].handTie.entry = id('BP-0001', 9); }, () => { delete docs[`${S}/bankLines/${KEY(1)}`]; }, () => { docs[`${S}/private/handTies`].ties = {}; }]) {
    setup(); tie(1, 'BP-0001'); spoil();
    assert.strictEqual(await banked(), 0, String(spoil));
  }
  // Other money in matched to its bank line (oth-…) is not a member's credit.
  setup(); docs[`${S}/private/handTies`] = { ties: { 'oth-M-0001': { key: KEY(1) } } };
  assert.deepStrictEqual((await bankEvidence('demo')).handTies, {});
});

test("another member's tie never proves this member's money", async () => {
  setup(); tie(1, 'BP-0002');
  assert.deepStrictEqual([await banked([members()[0]]), await banked([members()[1]])], [0, 75]);
  const m = members()[0], e = id('BP-0001', 1);
  assert.strictEqual(tiedOf(m, { [e]: { bp: 'BP-0002', amount: 75 } }).size, 0, 'an entry id with another member on it');
});

test('up to the tied amount, and one tie is one entry', async () => {
  setup(); tie(1, 'BP-0001', 1, { amount: 50 });
  assert.strictEqual(await banked(), 50);
  setup(); tie(1, 'BP-0001'); docs[`${S}/bankLines/${KEY(1)}`].in = 40;
  assert.strictEqual(await banked(), 40, "never more than the line's own money");
  // Two entries at the same moment have one ledger id: the tie proves one of them.
  setup(); tie(1, 'BP-0001');
  Object.assign(docs[`${S}/members/BP-0001`], { calls: { 'L-0001': 'credit', 'L-0003': 'credit' }, creditLog: [hand(75, 1), hand(75, 1), use('L-0001', 75, 5), use('L-0003', 75, 6)] });
  const u = async () => { const ev = await bankEvidence('demo'), m = members()[0]; return creditUse(m.creditLog, () => false, undefined, tiedOf(m, ev.handTies)); };
  assert.deepStrictEqual(await u(), { 'L-0001': { used: 75, banked: 75 }, 'L-0003': { used: 75, banked: 0 } });
});

test('an entry the bank line of a payment proves already is not counted twice', () => {
  // A R150 line: a R75 payment and R75 added by hand (2.48.0). The same entry is tied to another line too.
  const m = { bp: 'BP-0001', calls: { 'L-0001': 'credit', 'L-0003': 'credit' }, creditLog: [hand(75, 1), hand(75, 2, { reason: 'Advance payment again' }), use('L-0001', 75, 5), use('L-0003', 75, 6)] };
  const pay = { no: 'P-0001', bp: 'BP-0001', amount: 75, status: 'confirmed', paidOn: '2026-12-01', items: ['L-0000'] };
  const lines = [{ key: KEY(3), d: '2026-12-01', amount: 150, payNos: ['P-0001'] }], handTies = { [id('BP-0001', 1)]: { bp: 'BP-0001', amount: 75 } };
  const all = (x) => ['L-0001', 'L-0003'].reduce((t, callId) => t + bankedFor({ callId, amount: 75, members: [m], payments: [pay], lineNos: new Set(['P-0001']), lines, ...x }).banked, 0);
  assert.deepStrictEqual([all({}), all({ handTies })], [75, 75], 'one entry, once');
  assert.strictEqual(all({ lines: [], handTies }), 75);
});

test('help to finish given from that money is seen in the bank too', async () => {
  setup();
  docs[`${S}/members/BP-0001`] = { bp: 'BP-0001', calls: {}, creditLog: [hand(75, 1), gift(30, 6)] };
  const b = { no: 'C-0002', callId: 'L-0002', gifts: { 'BP-0001': { amount: 30 } } }, seen = async () => giftsSeen(await bankEvidence('demo'), [docs[`${S}/members/BP-0001`]], b);
  assert.strictEqual(await seen(), 0);
  tie(1, 'BP-0001');
  assert.strictEqual(await seen(), 30);
});

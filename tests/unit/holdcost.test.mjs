// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.65.0: what one hold check costs, on an invented society about the size of the real one: 400 members, 1,000 payments, two open
// contributions, 78 members with money paid ahead and 34 kept owing a closed contribution (with too little paid ahead to pay it).
// Counted on the in-memory store (countdb.mjs): round trips, documents read, transactions and documents written.
// Before 2.65.0 (measured on 2.63.0 with this same data): a full run with nothing due made 217 round trips and read 1,133 documents
// (5.6 MB: the roster each time), opened 68 transactions and wrote 205 documents (5.3 MB: each member, the roster and the society
// document, 68 times). Now: 6 round trips, 434 documents (143 KB), no transaction, one small note; a run with nothing changed: 1. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { countDb } from './countdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { maybeApplyHolds } from '../../supabase/functions/api/lib/adminmembers.js';
import * as roster from '../../supabase/functions/api/lib/roster.js';

const S = 'societies/demo', DAY = 864e5, H = 36e5, NOW = Date.UTC(2027, 0, 10, 8, 0);
const bp = (i) => `BP-${String(i).padStart(4, '0')}`;

/** The invented society. Members 1-300 paid both open contributions, 301-360 paid the first only (the second is not due yet), 361-400
 * did not pay the first (past due). 1-78 have R5 to R50 paid ahead; 1-34 were kept owing the closed L-0009 and are on hold for it. */
export function bigWorld() {
  const docs = { [S]: { name: 'Invented', levy: 75, regFee: 65, maxMembers: 400, payout: 15000 } };
  const open1 = { id: 'L-0010', open: true, amount: 75, person: 'Invented One', openedAt: new Date(NOW - 6 * DAY), due: new Date(NOW - DAY) };
  const open2 = { id: 'L-0011', open: true, amount: 75, person: 'Invented Two', openedAt: new Date(NOW - DAY), due: new Date(NOW + 4 * DAY) };
  docs[`${S}/calls/L-0010`] = open1; docs[`${S}/calls/L-0011`] = open2;
  for (let k = 1; k <= 9; k++) docs[`${S}/calls/L-000${k}`] = { id: `L-000${k}`, open: false, amount: 75, person: `Closed ${k}`, openedAt: new Date(NOW - (60 - k * 5) * DAY), due: new Date(NOW - (55 - k * 5) * DAY), closedAt: new Date(NOW - (52 - k * 5) * DAY) };
  for (let i = 1; i <= 400; i++) {
    const calls = i <= 300 ? { 'L-0010': 'paid', 'L-0011': 'paid' } : i <= 360 ? { 'L-0010': 'paid' } : {};
    const m = { bp: bp(i), name: 'Made', surname: `Up${i}`, cell: `07100${String(i).padStart(5, '0')}`, status: 'active', joinedAt: new Date('2026-10-01'),
      regFee: { status: 'paid' }, calls, family: [{ id: 'p1', name: 'Kin', surname: `Up${i}`, role: 'next-of-kin', addedAt: new Date('2026-10-01') }],
      credit: i <= 78 ? 5 + (i % 10) * 5 : 0, creditLog: [] };
    if (i <= 34) { m.arrears = { 'L-0009': { amount: 75, person: 'Closed 9', openedAt: new Date(NOW - 15 * DAY), due: new Date(NOW - 10 * DAY), closedAt: new Date(NOW - 7 * DAY) } }; m.onHold = { since: new Date(NOW - 10 * DAY), callId: 'L-0009', fromDue: true }; }
    if (i > 360) m.onHold = { since: new Date(NOW - DAY), callId: 'L-0010', fromDue: true };
    docs[`${S}/members/${m.bp}`] = m;
  }
  for (let i = 1; i <= 20; i++) docs[`${S}/members/${bp(400 + i)}`] = { bp: bp(400 + i), name: 'Left', surname: `Up${i}`, status: 'left', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, calls: {}, family: [] };
  for (let i = 1; i <= 1000; i++) {
    const no = `P-${String(i).padStart(4, '0')}`, who = bp(1 + (i % 400)), wait = i > 980;
    docs[`${S}/payments/${no}`] = { no, bp: who, amount: 75, items: ['L-0011'], status: wait ? 'to-check' : 'confirmed', receivedAt: new Date(NOW - (wait ? H : 30 * DAY)), paidOn: '2026-12-01' };
  }
  const list = Object.entries(docs).filter(([k]) => k.startsWith(`${S}/members/`)).map(([, m]) => roster.entry(m)).sort((a, b) => (a.bp < b.bp ? -1 : 1));
  docs[`${S}/stats/roster`] = { list, updatedAt: new Date(NOW - DAY) };
  return docs;
}

const show = (n) => `${n.reads} round trips, ${n.docsRead} documents read (${Math.round(n.kbRead)} KB), ${n.tx} transactions, ${n.writes} documents written (${Math.round(n.kbWritten)} KB)`;

test('the hold check with nothing due: each collection read once, no transaction, nothing written but its own note', async () => {
  const docs = bigWorld(), c = countDb(docs);
  env.db = c.db;
  await maybeApplyHolds('demo', NOW, 0); // the first run settles anything due on the invented data
  delete docs[`${S}/private/holdcheck`]; // so the next run is in full
  c.reset();
  assert.strictEqual(await maybeApplyHolds('demo', NOW + 15 * 60e3, 0), 0);
  console.log(`# a full hold check with nothing due: ${show(c.n)}`);
  assert.strictEqual(c.n.tx, 0, 'no transaction when nothing will change');
  assert.deepStrictEqual(Object.keys(c.n.written), [`${S}/private/holdcheck`], 'only the check\'s own note is written');
  // Reads: its own note, the contributions, the society, the line of deaths waiting, the members, the payments to check (and the stamp).
  assert.deepStrictEqual([c.n.reads, c.n.stamps], [6, 1]);
  assert.strictEqual(c.n.docsRead, 1 + 11 + 1 + 1 + 400 + 20);

  // 15 minutes later nothing has changed and nothing is due: the run is skipped after one small read and the stamp.
  c.reset();
  assert.strictEqual(await maybeApplyHolds('demo', NOW + 30 * 60e3, 0), 0);
  console.log(`# the next run, nothing changed: ${show(c.n)}`);
  assert.deepStrictEqual([c.n.reads, c.n.stamps, c.n.tx, c.n.writes], [1, 1, 0, 1]);
});

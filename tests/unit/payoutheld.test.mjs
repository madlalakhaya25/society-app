// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.77.0: the held amount's dates for To do (adminPayoutHeld) count what was collected from the roster instead of reading every member
// once for each contribution. The numbers are proved to be the same, through the real saves of members. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { countDb } from './countdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { withMember } from '../../supabase/functions/api/lib/adminauth.js';
import * as roster from '../../supabase/functions/api/lib/roster.js';
import { adminPayoutHeld, collectedFor, collectedSeen } from '../../supabase/functions/api/lib/payout.js';

const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY), A = 'one@test.local';
const as = (data) => ({ auth: { token: { email: A, email_verified: true } }, data: { sid: 'demo', ...data } });
const bp = (n) => `BP-${String(n).padStart(4, '0')}`;
const mem = (n, calls, more = {}) => ({ bp: bp(n), name: 'Test', surname: `Member ${n}`, status: 'active', regFee: { status: 'paid' }, calls, credit: 0, family: [], ...more });
const call = (id, amount, more = {}) => ({ id, amount, open: true, openedAt: ago(3), ...more });
const req = (no, callId, more = {}) => ({ no, callId, bp: 'BP-0001', status: 'approved', ...more });
let docs, c;
async function world() {
  docs = { [S]: { levy: 75, payout: 600, popiaVersion: '1' }, [`${S}/admins/${A}`]: { email: A, name: 'Admin One', role: 'full', popia: { version: '1' } },
    [`${S}/calls/L-0001`]: call('L-0001', 75, { open: false, closedAt: ago(2) }), [`${S}/calls/L-0002`]: call('L-0002', 100), [`${S}/calls/L-0003`]: call('L-0003', 75),
    [`${S}/requests/C-0001`]: req('C-0001', 'L-0001'), [`${S}/requests/C-0002`]: req('C-0002', 'L-0002'), [`${S}/requests/C-0003`]: req('C-0003', 'L-0003'),
    [`${S}/requests/C-0004`]: req('C-0004', 'L-0001', { heldBack: { amount: 500, from: ago(4) } }),
    [`${S}/payments/P-0001`]: { no: 'P-0001', status: 'undone', items: ['L-0001'], applied: { paid: ['L-0001'] }, undoneAt: ago(1) } };
  // Paid, from money paid ahead, left after paying, waiting, nothing paid, no calls at all.
  const ms = [mem(1, { 'L-0001': 'paid', 'L-0002': 'credit' }), mem(2, { 'L-0001': 'credit', 'L-0002': 'paid' }), mem(3, { 'L-0001': 'paid', 'L-0002': 'paid' }, { status: 'left' }),
    mem(4, { 'L-0002': 'paid' }, { status: 'waiting' }), mem(5, {}), mem(6), mem(7, { 'L-0002': 'paid' }), mem(8, { 'L-0002': 'paid', 'L-0003': 'paid' })];
  ms.forEach((m) => { docs[`${S}/members/${m.bp}`] = m; });
  c = countDb(docs); env.db = c.db; env.secret = () => 'x';
  await roster.rebuild('demo'); c.reset();
}
const IDS = ['L-0001', 'L-0002', 'L-0003', 'L-0099'];
const both = async () => {
  const seen = await collectedSeen('demo', IDS);
  for (const id of IDS) { const { members, collected, call: k } = await collectedFor('demo', id); assert.deepStrictEqual([seen[id].members, seen[id].collected, seen[id].call], [members, collected, k], id); }
  return IDS.map((id) => seen[id].members);
};

test('the numbers from the roster are the numbers from the members: left, waiting, paid ahead, and after a payment and its undo', async () => {
  await world();
  assert.deepStrictEqual(await both(), [3, 6, 1, 0]);
  await withMember('demo', bp(5), (m) => { m.calls = { ...m.calls, 'L-0003': 'paid' }; });
  assert.deepStrictEqual(await both(), [3, 6, 2, 0]);
  await withMember('demo', bp(1), (m) => { const { 'L-0001': _gone, ...rest } = m.calls; m.calls = rest; });
  assert.deepStrictEqual(await both(), [2, 6, 2, 0]);
  delete docs[`${S}/stats/roster`];
  assert.deepStrictEqual(await both(), [2, 6, 2, 0], 'no roster yet: counted from the members');
});

test('To do reads no member for it, and gives the same dates as counting the members did', async () => {
  await world();
  const near = (a, b) => Math.abs(a - b) < 60e3, nos = ['C-0001', 'C-0002', 'C-0003', 'C-0004'];
  const { held } = await adminPayoutHeld(as({ nos }));
  // Closed; the limit reached (6 x R100 = R600: from now); still collecting: no date; already held: from its own date.
  assert.deepStrictEqual(Object.keys(held), ['C-0001', 'C-0002', 'C-0004']);
  assert.ok(near(held['C-0001'].fromMs, ago(2).getTime()) && near(held['C-0001'].lastUndoMs, ago(1).getTime()));
  assert.ok(near(held['C-0002'].fromMs, Date.now()) && near(held['C-0004'].fromMs, ago(4).getTime()));
  assert.ok(c.n.docsRead < 12, `${c.n.docsRead} documents read`);
  assert.deepStrictEqual([c.n.writes, c.n.reads], [0, 4]);
  const now = c.n.docsRead;
  delete docs[`${S}/stats/roster`]; c.reset();
  const old = (await adminPayoutHeld(as({ nos }))).held;
  assert.deepStrictEqual(Object.keys(old), Object.keys(held));
  assert.ok(Object.keys(old).every((k) => near(old[k].fromMs, held[k].fromMs) && old[k].lastUndoMs === held[k].lastUndoMs));
  assert.ok(c.n.docsRead > now, 'the old way read the members');
});

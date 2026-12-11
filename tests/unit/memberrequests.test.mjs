// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Report a death > Your requests (2.11.0): a signed-in member reads only their own support requests, and only the safe fields
// (number, where it is, the step dates, what the family received, the first name of the person who passed away). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { memberRequestView } from '../../supabase/functions/api/lib/rules.js';
import { memberRequests } from '../../supabase/functions/api/lib/member.js';

// 2.20.0: whether the family's bank letter is on the request (when it was added, never the file) and whether it can still be changed.
const SAFE = ['amount', 'canLetter', 'checked', 'due', 'letter', 'no', 'paid', 'person', 'received', 'status'];
const D = (s) => new Date(s);
/** A request as an admin sees it, with everything a member must never get back. */
const full = (extra = {}) => ({
  no: 'C-0012', bp: 'BP-0001', member: 'Made Up Member', personId: 'f1', person: 'Thabo Madeup Sample', role: 'dependent', relationship: 'Son',
  dateOfDeath: '2026-12-01', claimant: 'Made Up Member', claimantCell: '0820000001', loginCell: '0820000002', file: 'societies/x/requests/C-0012/C-0012 BP-0001.pdf',
  certHash: 'abc', checks: 'Claimant cellphone differs', passed: 'Member is fully active', idHash: 'hash', idLast4: '0086', certName: 'Thabo Madeup Sample', certNo: 'B1234567',
  notes: ['Admin: phoned the family'], firstApproval: { by: 'Admin', reason: 'checked' }, robotRead: { idLast4: '0086' }, keyedBy: 'Member',
  status: 'pending', receivedAt: D('2026-12-02T08:00:00Z'), ...extra,
});

test('only the safe fields come back, and the first name only', () => {
  const v = memberRequestView(full(), null);
  assert.deepStrictEqual(Object.keys(v).sort(), SAFE);
  assert.deepStrictEqual(v, { no: 'C-0012', status: 'pending', person: 'Thabo', received: '2026-12-02T08:00:00.000Z', checked: '', due: '', paid: '', amount: 0, letter: '', canLetter: true });
  const text = JSON.stringify(memberRequestView(full({ status: 'paid', paidAmount: 15000, paidAt: D('2026-12-06T10:00:00Z'), payout: { account: 'Sample Bank 1234567890' } }), null));
  for (const secret of ['0086', '0820000001', '0820000002', 'B1234567', 'Madeup', 'Sample Bank', 'phoned', 'hash', 'BP-0001', 'Made Up Member']) assert.ok(!text.includes(secret), `left out: ${secret}`);
});

test('the steps: received, checked (approved), the date members pay by, and what the family received when paid', () => {
  const call = { id: 'L-0007', due: D('2026-12-08T10:00:00Z'), collected: 9000, expected: 200, paid: 120 };
  const ap = memberRequestView(full({ status: 'approved', approvedAt: D('2026-12-06T10:00:00Z'), callId: 'L-0007' }), call);
  assert.deepStrictEqual([ap.checked, ap.due, ap.paid, ap.amount], ['2026-12-06T10:00:00.000Z', '2026-12-08T10:00:00.000Z', '', 0]);
  assert.ok(!JSON.stringify(ap).includes('9000'), 'nothing about what was collected');
  const paid = memberRequestView(full({ status: 'paid', approvedAt: D('2026-12-06T10:00:00Z'), paidAt: D('2026-12-10T09:00:00Z'), paidAmount: 14999.6 }), call);
  assert.deepStrictEqual([paid.paid, paid.amount], ['2026-12-10T09:00:00.000Z', 15000]);
  // A first approval waiting for a second admin is still "pending"; rejected and disputed say nothing about the steps.
  assert.strictEqual(memberRequestView(full({ approvedAt: D('2026-12-06T10:00:00Z') }), call).checked, '');
  for (const s of ['rejected', 'disputed']) assert.deepStrictEqual([memberRequestView(full({ status: s, paidAmount: 5 }), call).status, memberRequestView(full({ status: s }), call).amount], [s, 0]);
  assert.strictEqual(memberRequestView(full({ status: 'something-new' }), null).status, 'pending');
  assert.strictEqual(memberRequestView(full({ no: 'P-0001' }), null).no, '', 'only request numbers');
});

/* The action, with a tiny in-memory store (where ==, limit, getAll). */
function memDb(docs) {
  const snap = (path) => ({ id: path.split('/').pop(), exists: path in docs, data: () => (path in docs ? structuredClone(docs[path]) : undefined), ref: { path } });
  const query = (path, filters = [], n = Infinity) => ({
    where: (f, op, v) => query(path, [...filters, [f, op, v]], n),
    limit: (k) => query(path, filters, k),
    get: async () => ({ docs: Object.keys(docs).filter((p) => p.startsWith(path + '/') && p.split('/').length === path.split('/').length + 1)
      .filter((p) => filters.every(([f, , v]) => docs[p][f] === v)).slice(0, n).map(snap) }),
  });
  return { doc: (path) => ({ path, get: async () => snap(path) }), collection: (path) => query(path), getAll: async (...refs) => refs.map((r) => snap(r.path)) };
}
const S = 'unit-own', P = `societies/${S}`;
function world() {
  return {
    [P]: { name: 'Unit', levy: 75, popiaVersion: '1' },
    [`${P}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', popia: { version: '1' } },
    [`${P}/members/BP-0002`]: { bp: 'BP-0002', name: 'Other', surname: 'Member', status: 'active', popia: { version: '1' } },
    [`${P}/members/BP-0003`]: { bp: 'BP-0003', name: 'Gone', surname: 'Member', status: 'left' },
    [`${P}/requests/C-0001`]: full({ no: 'C-0001', receivedAt: D('2026-11-20T08:00:00Z'), status: 'approved', approvedAt: D('2026-11-21T08:00:00Z'), callId: 'L-0001' }),
    [`${P}/requests/C-0002`]: full({ no: 'C-0002', bp: 'BP-0002', person: 'Someone Else', receivedAt: D('2026-11-25T08:00:00Z') }),
    [`${P}/requests/C-0003`]: full({ no: 'C-0003', receivedAt: D('2026-12-02T08:00:00Z') }),
    [`${P}/calls/L-0001`]: { id: 'L-0001', due: D('2026-11-23T08:00:00Z'), open: true },
  };
}
const as = (bp, extra = {}) => ({ auth: { token: { role: 'member', sid: S, bp, ...extra } }, data: { sid: 'another-society', bp: 'BP-0002', no: 'C-0002' } });

test('a member gets their own requests, newest first, whatever the page sends', async () => {
  env.db = memDb(world());
  const r = await memberRequests(as('BP-0001'));
  assert.deepStrictEqual(r.requests.map((x) => x.no), ['C-0003', 'C-0001']);
  assert.strictEqual(r.requests[1].due, '2026-11-23T08:00:00.000Z');
  assert.ok(r.requests.every((x) => Object.keys(x).sort().join() === SAFE.join()));
  const other = await memberRequests(as('BP-0002'));
  assert.deepStrictEqual(other.requests.map((x) => [x.no, x.person]), [['C-0002', 'Someone']]);
});

test('nobody else: not signed in, an admin, or a membership that ended', async () => {
  env.db = memDb(world());
  await assert.rejects(memberRequests({ auth: null, data: {} }), /sign in again/);
  await assert.rejects(memberRequests({ auth: { token: { email: 'admin@test.local' } }, data: { bp: 'BP-0001' } }), /sign in again/);
  await assert.rejects(memberRequests(as('BP-0003')), /membership has ended/);
  // A super admin viewing as the member (read only) sees the same list as the member.
  assert.deepStrictEqual((await memberRequests(as('BP-0001', { viewAs: 'owner@test.local' }))).requests.map((x) => x.no), ['C-0003', 'C-0001']);
});

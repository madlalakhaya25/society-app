// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.42.0, the owner's decision of 21 December 2026 ("pay out to families can be two admins"): a payment to a family (in one go, a
// part, or the release of the held amount) can be paid once any 2 different approvers on the list have approved that exact version.
// The same rule on the server (payout.js, with its own list check) and the admin site (parts.js, a copy). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import * as P from '../../supabase/functions/api/lib/parts.js';
import * as A from '../../web/admin/parts.js';
import { enoughApproved } from '../../supabase/functions/api/lib/payout.js';

const a = { name: 'Admin A', email: 'a@test.local' }, b = { name: 'Admin B', email: 'b@test.local' }, c = { name: 'Admin C', email: 'c@test.local' };
const THREE = [a, b, c], TWO = [a, b];
const ok = (who, version = 3) => ({ name: who.name, email: who.email, at: new Date('2026-12-21T08:00Z'), version });
const payout = (approvals, version = 3) => ({ version, part: 1, amount: 3000, approvals });

test('2 of 3 approvers is enough; 1 of 3 is not', () => {
  for (const f of [P.enoughApproved, A.enoughApproved, enoughApproved]) {
    assert.strictEqual(f(payout([ok(a), ok(c)]), THREE), true, '2 of 3');
    assert.strictEqual(f(payout([ok(b)]), THREE), false, '1 of 3');
    assert.strictEqual(f(payout([]), THREE), false, 'nobody yet');
    assert.strictEqual(f(payout([ok(a), ok(b), ok(c)]), THREE), true, 'all 3 still fine');
  }
  assert.strictEqual(P.APPROVALS_NEEDED, 2);
  assert.strictEqual(P.approvalsNeeded(THREE), 2);
  assert.deepStrictEqual(P.approvedBy(payout([ok(c), ok(a)]), THREE).map((x) => x.name), ['Admin A', 'Admin C']);
});

test('the same person twice counts once', () => {
  assert.strictEqual(P.enoughApproved(payout([ok(a), ok(a)]), THREE), false);
  assert.strictEqual(enoughApproved(payout([ok(a), ok(a)]), THREE), false);
  // Listed twice by mistake: still one person, so a list of "2" with one person never has enough.
  assert.strictEqual(P.enoughApproved(payout([ok(a)]), [a, { ...a }]), false);
  assert.strictEqual(enoughApproved(payout([ok(a)]), [a, { ...a }]), false, 'the server too');
  assert.strictEqual(P.approvalsNeeded([a, { ...a }]), 1);
  assert.strictEqual(enoughApproved(payout([ok(a)]), [a]), false, 'the server never pays on a list of fewer than 2');
});

test('approvals of another version never count', () => {
  assert.strictEqual(P.enoughApproved(payout([ok(a, 2), ok(b, 2)]), THREE), false, 'both approved version 2, this is version 3');
  assert.strictEqual(P.enoughApproved(payout([ok(a, 2), ok(b)]), THREE), false, 'one old, one new');
  assert.strictEqual(P.approvalOf(payout([ok(a, 2)]), a.email), null);
  // Approvals saved before 2.42.0 have no version: they were always cleared when the payout changed, so they are of this version.
  const old = (who) => ({ name: who.name, email: who.email, at: new Date('2026-12-20T08:00Z') });
  assert.strictEqual(P.enoughApproved(payout([old(a), old(b)]), THREE), true);
  assert.strictEqual(enoughApproved(payout([old(a), old(b)]), THREE), true);
});

test('a list of 2 still needs both', () => {
  for (const f of [P.enoughApproved, A.enoughApproved, enoughApproved]) {
    assert.strictEqual(f(payout([ok(a)]), TWO), false);
    assert.strictEqual(f(payout([ok(a), ok(b)]), TWO), true);
  }
  assert.strictEqual(P.approvalsNeeded(TWO), 2);
});

test('someone taken off the list no longer counts', () => {
  assert.strictEqual(P.enoughApproved(payout([ok(a), ok(b)]), [a, c]), false, 'B is not on the list now');
  assert.strictEqual(P.enoughApproved(payout([ok(a), ok(c)]), [a, c]), true);
  assert.strictEqual(P.enoughApproved(null, THREE), false);
  assert.strictEqual(P.enoughApproved(payout([ok(a), ok(b)]), []), false, 'no list, no payment');
});

test('the words the admins read', () => {
  assert.strictEqual(P.approversWords(THREE), '2 of the 3 approvers');
  assert.strictEqual(P.approversWords([a, b, c, { name: 'D', email: 'd@test.local' }]), '2 of the 4 approvers');
  assert.strictEqual(P.approversWords(TWO), 'both approvers');
});

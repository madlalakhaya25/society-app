// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Files kept in two places (the admin site and the server) must stay the same, or the phone and the server would disagree.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
for (const f of ['reconcile.js', 'slipfacts.js', 'fmt.js', 'names.js', 'parts.js', 'waiting.js', 'claim.js', 'payreasons.js', 'alone.js', 'holdspan.js', 'confirmby.js']) {
  test(`web/admin/${f} and the server's lib/${f} are the same`, () => {
    assert.strictEqual(read(`supabase/functions/api/lib/${f}`), read(`web/admin/${f}`), `copy web/admin/${f} to supabase/functions/api/lib/${f}`);
  });
}

// Dates and amounts read the same on both sites (fmt.js, 2.14.0).
test('the member and admin sites have the same fmt.js', () => {
  assert.strictEqual(read('web/admin/fmt.js'), read('web/member/fmt.js'), 'copy web/member/fmt.js to web/admin/fmt.js');
});

// The name check (2.18.0, names.js): the words the admin and member pages mark are marked by the server's own rule.
test('the member and admin sites have the same names.js', () => {
  assert.strictEqual(read('web/member/names.js'), read('web/admin/names.js'), 'copy web/admin/names.js to web/member/names.js');
});

// Why a payment was not accepted or was undone (2.55.6): the sentence the admin is shown is the one the member reads.
test('the member and admin sites have the same payreasons.js', () => {
  assert.strictEqual(read('web/member/payreasons.js'), read('web/admin/payreasons.js'), 'copy web/admin/payreasons.js to web/member/payreasons.js');
});

// The timeline of a support hold (2.94.0, holdline.js): the family and the admin see the same days.
test('the member and admin sites have the same holdline.js', () => {
  assert.strictEqual(read('web/member/holdline.js'), read('web/admin/holdline.js'), 'copy web/admin/holdline.js to web/member/holdline.js');
});

// 2.102.0: when a slip may be the payment recorded from the bank: Pay asks the member with the rules the server decides with.
test('the member site has the server\'s slipmatch.js', () => {
  assert.strictEqual(read('web/member/slipmatch.js'), read('supabase/functions/api/lib/slipmatch.js'), 'copy supabase/functions/api/lib/slipmatch.js to web/member/slipmatch.js');
});
// The waiting period (2.21.0, waiting.js): the "Supported from" date a member or admin sees is the date the server checks.
test('the member and admin sites have the same waiting.js', () => {
  assert.strictEqual(read('web/member/waiting.js'), read('web/admin/waiting.js'), 'copy web/admin/waiting.js to web/member/waiting.js');
});

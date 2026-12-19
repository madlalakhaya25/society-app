// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.27.1: the rules members accept say what the app really does when a contribution is late: extra time (2.26.0, the owner's
// decision of 19 Dec 2026) and the hold with its 72-hour gap (2.24.0). The old "a reminder, then a final notice, then removal" is
// gone: there is no final notice, the hold comes first, and removal is an admin's choice when the contribution closes
// (admindoubles.js adminCloseCall). The numbers in the box must match the code. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import * as r from '../../supabase/functions/api/lib/rules.js';
import { EXTRA_DEFAULTS } from '../../supabase/functions/api/lib/extratime.js';

const html = readFileSync(new URL('../../web/member/index.html', import.meta.url), 'utf8');
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const rulesBox = norm(html.slice(html.indexOf('<div id="rules-box"'), html.indexOf('<h2 class="sech">Your privacy</h2>')));
const items = [...rulesBox.matchAll(/<li>([^<]+)<\/li>/g)].map((m) => m[1]);
const EXTRA = items.find((x) => x.startsWith('Need more time to pay?'));
const HOLD = items.find((x) => x.startsWith('If a contribution is not paid in time'));
const WORDS = ['policy holder', 'premium', 'claim', 'payout', 'cover', 'covered', 'guaranteed', 'insurance', 'insured', 'fraud'];

test('the rules box has the extra-time line, with the owner\'s limits as the code keeps them', () => {
  assert.ok(EXTRA, 'the extra-time line is in the rules box');
  assert.strictEqual(EXTRA_DEFAULTS.maxDays, 3);
  assert.ok(EXTRA.includes(`up to ${EXTRA_DEFAULTS.maxDays} extra days`), 'the most days (extratime.js)');
  assert.match(EXTRA, /once per contribution/);
  assert.match(EXTRA, /before the due time and say why/, 'asked before the due time, with a reason (askBlock)');
  assert.match(EXTRA, /two admins agree before then/, 'a different full admin confirms, also before the due time (giveBlock)');
  assert.match(EXTRA, /does not go on hold during those days/, 'no hold until the new time (rules.memberDue, holdsDue)');
});

test('the hold line matches the 72-hour gap, and the old final notice is gone', () => {
  assert.ok(HOLD, 'the hold line is in the rules box');
  assert.ok(HOLD.includes(`a ${r.HOLD_GAP_HOURS}-hour gap after the payment reaches us`), 'rules.HOLD_GAP_HOURS');
  assert.match(HOLD, /A death in that time cannot be supported\./);
  assert.match(HOLD, /an admin may remove you/, 'removal is an admin\'s choice at closing, never automatic');
  assert.match(HOLD, /keep contributing for 24 months/);
  assert.doesNotMatch(rulesBox, /final notice/);
});

test('the new lines use none of the words we never use with members', () => {
  for (const line of [EXTRA, HOLD]) for (const w of WORDS) assert.ok(!new RegExp(`\\b${w}\\b`, 'i').test(line), w);
});

for (const code of ['zu', 'xh', 'st', 'tn']) {
  test(`${code}: the new rules lines are translated and keep the numbers (3 days, 72 hours, 24 months)`, async () => {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    assert.ok(d[EXTRA] && /3/.test(d[EXTRA]), `${code}: extra time`);
    assert.ok(d[HOLD] && /72/.test(d[HOLD]) && /24/.test(d[HOLD]), `${code}: hold`);
    assert.ok(!d['If a contribution is not paid, you get a reminder, then a final notice, then removal. If your family was helped, keep contributing for 24 months.'], 'the old line is not kept');
  });
}

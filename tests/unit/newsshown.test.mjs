// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.122.2 (the owner, 31 Dec 2026): a thank-you on the member's Home (a payment confirmed, help given) goes once it was seen
// on this phone. What a member must still know (being checked, not accepted, undone) does not go through it. Made-up numbers only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { newsShown } from '../../web/member/memberux.js';

const HOUR = 36e5, DAY = 864e5, T = Date.UTC(2026, 11, 31, 8);
const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');

test('told once: it stays while the member is on that page, and is gone after it', () => {
  const key = 'BP-0901 pay P-0901', a = newsShown('', key, T - HOUR, new Set(), T);
  assert.strictEqual(a.show, true);
  assert.deepStrictEqual(newsShown(a.raw, key, T - HOUR, new Set([key]), T + HOUR), { show: true, raw: a.raw }, 'the same page drawn again');
  for (const later of [1, HOUR, DAY, 100 * DAY]) assert.strictEqual(newsShown(a.raw, key, T - HOUR, new Set(), T + later).show, false);
});

test('seen late: still told once within a week of it happening, not after', () => {
  assert.strictEqual(newsShown('', 'k', T - 6 * DAY, null, T).show, true);
  assert.deepStrictEqual(newsShown('', 'k', T - 7 * DAY, null, T), { show: false, raw: '' }, 'and nothing is kept for it');
});

test('money given back is new news; one member or payment does not hide another', () => {
  const a = newsShown('', 'BP-0901 help C-0901 20 0 giving', T, null, T);
  const b = newsShown(a.raw, 'BP-0901 help C-0901 20 5 giving', 0, null, T + 9 * DAY);
  assert.strictEqual(b.show, true, 'no date known: told when it is first seen');
  assert.strictEqual(newsShown(b.raw, 'BP-0902 help C-0901 20 0 giving', T + 9 * DAY, null, T + 9 * DAY).show, true);
  assert.strictEqual(newsShown(b.raw, 'BP-0901 help C-0901 20 0 giving', T, null, T + 9 * DAY).show, false, 'the first one stays gone');
});

test('a damaged note on the phone starts again, and old ones are dropped', () => {
  for (const raw of ['{', 'null', '[1]', '7']) assert.strictEqual(newsShown(raw, 'k', T, null, T).show, true, raw);
  assert.deepStrictEqual(Object.keys(JSON.parse(newsShown(JSON.stringify({ old: T - 201 * DAY, near: T - DAY }), 'k', T, null, T).raw)), ['near', 'k']);
});

test('Home and Your payments ask it for good news only: a payment waiting, not accepted or undone is told as before', () => {
  const line = app.slice(app.indexOf('function payStatLine('), app.indexOf('\n}\n', app.indexOf('function payStatLine(')));
  assert.match(line, /if \(p\.status === 'confirmed'\) return p\.topUp && newsOn\(/); // 2.123.0: "Last payment" always says it is confirmed
  assert.ok(!app.includes("t('Thank you! Payment {no} (R{amount}) is confirmed.'"), 'no such line on Home any more');
  assert.match(line, /was not accepted/);
  assert.match(app, /const freshNews = \(p\) => p\.status === 'to-check' \|\| \(p\.status === 'confirmed' && newsOn\(/);
  assert.match(app, /BOOST\.checking \|\| \[\]\)\.map\(checking\)/, 'help being checked is always said');
  assert.match(app, /BOOST\.mine\.filter\(\(m\) => newsOn\(/);
});

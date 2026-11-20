// Copyright (c) 2026 Khaya Madlala. All rights reserved.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const c = require('../src/codes');

test('normBp pads and prefixes', () => {
  assert.strictEqual(c.normBp('bp 12'), 'BP-0012');
  assert.strictEqual(c.normBp('BP-0341'), 'BP-0341');
  assert.strictEqual(c.normBp(''), '');
});

test('normCell accepts SA formats', () => {
  assert.strictEqual(c.normCell('082 123 4567'), '0821234567');
  assert.strictEqual(c.normCell('+27 82 123 4567'), '0821234567');
  assert.strictEqual(c.normCell('12345'), '');
});

test('hash is stable and depends on society, member and code', () => {
  const h = c.hashCode('pepper', 'busizwe-phuthuma', 'BP-0001', '1234');
  assert.strictEqual(h, c.hashCode('pepper', 'busizwe-phuthuma', 'BP-0001', ' 1234 '));
  assert.notStrictEqual(h, c.hashCode('pepper', 'busizwe-phuthuma', 'BP-0002', '1234'));
  assert.notStrictEqual(h, c.hashCode('pepper', 'other-society', 'BP-0001', '1234'));
  assert.ok(c.sameHash(h, h));
  assert.ok(!c.sameHash(h, c.hashCode('pepper', 'busizwe-phuthuma', 'BP-0001', '1235')));
});

test('blocks after 5 wrong tries in an hour, or 15 in six hours', () => {
  const now = Date.now();
  assert.ok(!c.isBlocked([now, now, now, now], now));
  assert.ok(c.isBlocked([now, now, now, now, now], now));
  const spread = Array.from({ length: 15 }, (_, i) => now - (i + 1) * 20 * 60e3).filter((t) => now - t < 6 * c.HOUR);
  assert.ok(c.isBlocked(spread.concat(Array(15 - spread.length).fill(now - 5 * c.HOUR)), now));
  assert.ok(!c.isBlocked([now - 2 * c.HOUR, now - 2 * c.HOUR], now));
});

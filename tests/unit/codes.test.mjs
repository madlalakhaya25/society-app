// Copyright (c) 2026 Khaya Madlala. All rights reserved.
import test from 'node:test';
import assert from 'node:assert';
import * as c from '../../supabase/functions/api/lib/codes.js';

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

test('hash is stable and depends on society, member and code', async () => {
  const h = await c.hashCode('pepper', 'busizwe-phuthuma', 'BP-0001', '1234');
  assert.strictEqual(h, await c.hashCode('pepper', 'busizwe-phuthuma', 'BP-0001', ' 1234 '));
  assert.notStrictEqual(h, await c.hashCode('pepper', 'busizwe-phuthuma', 'BP-0002', '1234'));
  assert.notStrictEqual(h, await c.hashCode('pepper', 'other-society', 'BP-0001', '1234'));
  assert.ok(c.sameHash(h, h));
  assert.ok(!c.sameHash(h, await c.hashCode('pepper', 'busizwe-phuthuma', 'BP-0001', '1235')));
  // Same result as the standard HMAC-SHA256, so codes hashed anywhere else still match.
  const node = (await import('node:crypto')).createHmac('sha256', 'pepper').update('busizwe-phuthuma|BP-0001|1234').digest('hex');
  assert.strictEqual(h, node);
});

test('blocks after 5 wrong tries in an hour, or 15 in six hours', () => {
  const now = Date.now();
  assert.ok(!c.isBlocked([now, now, now, now], now));
  assert.ok(c.isBlocked([now, now, now, now, now], now));
  const spread = Array.from({ length: 15 }, (_, i) => now - (i + 1) * 20 * 60e3).filter((t) => now - t < 6 * c.HOUR);
  assert.ok(c.isBlocked(spread.concat(Array(15 - spread.length).fill(now - 5 * c.HOUR)), now));
  assert.ok(!c.isBlocked([now - 2 * c.HOUR, now - 2 * c.HOUR], now));
});

test('invite links carry only the BP number', () => {
  assert.strictEqual(c.memberLink('https://members.example.org', 'BP-0101'), 'https://members.example.org/?bp=0101');
  assert.strictEqual(c.memberLink('https://members.example.org/', 'bp 12'), 'https://members.example.org/?bp=0012');
  assert.strictEqual(c.memberLink('', 'BP-0101'), '');
  assert.strictEqual(c.memberLink('https://members.example.org', 'nonsense'), 'https://members.example.org');
  assert.ok(!/cell|code|\d{10}/.test(c.memberLink('https://members.example.org', 'BP-0101')), 'no cellphone or secret code');
});

test('weakCode refuses codes that are easy to guess', () => {
  assert.strictEqual(c.weakCode('482915', '0821230000'), '');
  // 2.29.0: a code a member chooses now has 6 digits (codes of 4 given before still sign in: signin.memberSignIn).
  assert.match(c.weakCode('7305', '0821230000'), /must be 6 digits/);
  assert.match(c.weakCode('12', ''), /must be 6 digits/);
  assert.match(c.weakCode('12a456', ''), /must be 6 digits/);
  assert.match(c.weakCode('1234567', ''), /must be 6 digits/);
  assert.match(c.weakCode('777777', ''), /repeat one digit/);
  assert.match(c.weakCode('123456', ''), /digits in a row/);
  assert.match(c.weakCode('987654', ''), /digits in a row/);
  assert.match(c.weakCode('591230', '082 123 1230'), /end of your cellphone/);
  assert.strictEqual(c.NEW_CODE_DIGITS, 6);
});

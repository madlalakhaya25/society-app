// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Member secret codes and wrong-code limits.
'use strict';
const crypto = require('crypto');

/** Hash a member's secret code. The pepper is a server secret, so a leaked database alone is not enough. */
function hashCode(pepper, sid, bp, code) {
  return crypto.createHmac('sha256', String(pepper)).update(`${sid}|${bp}|${String(code).trim()}`).digest('hex');
}

/** Constant-time comparison of two hex strings. */
function sameHash(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

const HOUR = 3600e3;
const LIMITS = { perHour: 5, perSixHours: 15, alertAt: [30, 100, 300] };

/**
 * Decide whether a member is blocked, given their recent wrong-code timestamps (ms).
 * Only the member being guessed is blocked; the society stays open for everyone else.
 */
function isBlocked(fails, now) {
  const lastHour = fails.filter((t) => now - t < HOUR).length;
  const lastSix = fails.filter((t) => now - t < 6 * HOUR).length;
  return lastHour >= LIMITS.perHour || lastSix >= LIMITS.perSixHours;
}

/** Keep only the timestamps that still matter (last 6 hours). */
function pruneFails(fails, now) {
  return fails.filter((t) => now - t < 6 * HOUR).slice(-50);
}

/** Normalise a South African cellphone number to 10 digits (0821234567). */
function normCell(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.startsWith('27') && d.length === 11) d = '0' + d.slice(2);
  return d.length === 10 && d.startsWith('0') ? d : '';
}

/** Normalise a BP number: "bp 12" -> "BP-0012". */
function normBp(s) {
  const m = String(s || '').toUpperCase().match(/(\d{1,4})/);
  return m ? 'BP-' + m[1].padStart(4, '0') : '';
}

module.exports = { hashCode, sameHash, isBlocked, pruneFails, normCell, normBp, LIMITS, HOUR };

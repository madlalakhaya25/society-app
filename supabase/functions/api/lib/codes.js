// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Member secret codes and wrong-code limits.
// Standard web crypto only, so the same code runs on the server and in tests.
const te = new TextEncoder();
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

/** Hash a member's secret code (HMAC-SHA256). The pepper is a server secret kept in the database vault. */
async function hashCode(pepper, sid, bp, code) {
  const key = await crypto.subtle.importKey('raw', te.encode(String(pepper)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, te.encode(`${sid}|${bp}|${String(code).trim()}`)));
}

/** Hex digest of a string, e.g. digestHex('SHA-256', 'abc'). */
async function digestHex(alg, s) { return hex(await crypto.subtle.digest(alg, te.encode(String(s)))); }

/** Uniform random whole number from 0 to max-1. */
function randomInt(max) {
  const limit = Math.floor(0x100000000 / max) * max;
  for (;;) { const x = crypto.getRandomValues(new Uint32Array(1))[0]; if (x < limit) return x % max; }
}

/** Constant-time comparison of two hex strings. */
function sameHash(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const HOUR = 3600e3;
/**
 * Wrong tries. perHour / perSixHours: for one member (or one admin's PIN). ipPerHour (2.29.0): wrong tries from one internet address
 * across every member in an hour. societyPerHour (2.29.0): wrong secret codes across the whole society in an hour; past it, signing
 * in with a code waits until the hour is over (a sign-in link still works), so nobody can try codes for every member at once.
 */
const LIMITS = { perHour: 5, perSixHours: 15, alertAt: [30, 100, 300], ipPerHour: 20, societyPerHour: 600 };
/** 2.29.0: new secret codes have 6 digits. Codes of 4 or 5 digits given before keep working for signing in. */
const NEW_CODE_DIGITS = 6;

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

/** The member page address for an invite: ".../?bp=0101". Only the BP number goes in the link, never the cellphone or the secret code. */
function memberLink(site, bp) {
  const base = String(site || '').trim().replace(/\/+$/, '');
  const n = (normBp(bp).match(/\d+/) || [''])[0];
  return base && n ? `${base}/?bp=${n}` : base;
}

/** Wrong tries from one internet address in the last hour (timestamps in ms), after pruning; blocked at LIMITS.ipPerHour. */
function ipBlocked(fails, now) { return fails.filter((t) => now - t < HOUR).length >= LIMITS.ipPerHour; }

/** The same digit over and over; a run of digits going up or down (123456, 654321). */
const oneDigit = (c) => /^(\d)\1+$/.test(c);
function inARow(c) {
  const d = [...c].map(Number);
  return d.every((x, i) => i === 0 || x === d[i - 1] + 1) || d.every((x, i) => i === 0 || x === d[i - 1] - 1);
}
/** Why a PIN an admin chose may not be used ('' when it is fine): the same rules as a member's code, for 6 to 8 digits (2.55.6). */
function weakPin(pin) {
  const p = String(pin || '');
  if (!/^\d{6,8}$/.test(p)) return 'Use 6 to 8 digits.';
  if (oneDigit(p)) return 'That PIN is too easy to guess. Please do not repeat one digit.';
  if (inARow(p)) return 'That PIN is too easy to guess. Please do not use digits in a row, like 123456.';
  return '';
}

/**
 * Why a secret code a member chose is too easy to guess ('' when it is fine): not 6 digits (2.29.0; it was 4 to 6), the same digit
 * over and over, a run of digits going up or down (123456, 654321), or ending in the last 4 digits of their own cellphone number
 * (the sign-in link asks for those).
 */
function weakCode(code, cell) {
  const c = String(code || '');
  if (!/^\d{6}$/.test(c)) return 'Your secret code must be 6 digits.';
  if (oneDigit(c)) return 'That code is too easy to guess. Please do not repeat one digit.';
  if (inARow(c)) return 'That code is too easy to guess. Please do not use digits in a row, like 1234.';
  const last4 = String(cell || '').replace(/\D/g, '').slice(-4);
  if (last4 && (c === last4 || c.endsWith(last4))) return 'That code is too easy to guess. Please do not use the end of your cellphone number.';
  return '';
}

export { weakCode, weakPin, ipBlocked, NEW_CODE_DIGITS, hashCode, digestHex, randomInt, sameHash, isBlocked, pruneFails, normCell, normBp, memberLink, LIMITS, HOUR };

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.91.1: the reason for undoing confirmed other money, checked on the page as the server checks it (supabase/functions/api/lib/otherundo.js
// undoWhyOf), so the box says what is wrong before anything is sent. Pure (no page access): tests/unit/otherundo.test.mjs checks the two agree.

/** The reason, as the server checks it (otherundo.js undoWhyOf): '' when it is fine, or why not. Pure: the unit tests check it. */
export function undoWhyError(v) {
  const why = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  if (why.length < 3) return 'Say why, in at least 3 letters (it is kept in the log).';
  if (why.length > 160) return 'Say why in at most 160 letters.';
  if (/\d{9,}/.test(why.replace(/[\s-]/g, ''))) return 'Never a cellphone, ID or account number in the reason. Say it in words.';
  return '';
}

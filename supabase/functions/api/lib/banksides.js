// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-12b), the two sides of the newest statement as they are now, for the Money tab's row and Checks. Both used to say the last
// nightly check's numbers, so after a fix they said something else than the page. Now the page, the row and Checks say the same: the page
// keeps what it worked out here (stats/bankSides: sums and dates only, no member, no line), and a row that asks within 5 minutes gets
// that in one small read. After 5 minutes it is worked out again, by the same function as the page (adminbankgap.js gapOn).
// It is a copy to show, never used to decide or to save anything about money.
import { db } from './core.js';

/** How long the two sides are shown before they are worked out again. */
export const SIDES_MS = 5 * 60e3;
const ref = (sid) => db().doc(`societies/${sid}/stats/bankSides`);
const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v ? Date.parse(v) || 0 : 0);

/** What is shown of one statement (pure): { id, from, to, bankMore, appMore, apart } in cents, or null. */
export const sidesOf = (gap) => (gap && gap.sides ? { id: gap.id, from: gap.from, to: gap.to, bankMore: gap.sides.bankMore, appMore: gap.sides.appMore, apart: gap.apart } : null);
/** Kept for the rows. Best effort: the page is shown all the same when it cannot be kept. */
export async function keepSides(sid, sides, now = Date.now()) {
  if (!sides) return;
  try { await ref(sid).set({ ...sides, at: new Date(now) }); } catch (e) { console.error('stats/bankSides', e && e.message); }
}
/** What was kept, with its age in milliseconds, or null when there is none or it is older than SIDES_MS. */
export async function keptSides(sid, now = Date.now()) {
  const d = (await ref(sid).get()).data();
  if (!d || !d.id) return null;
  const age = Math.max(0, now - ms(d.at));
  return age < SIDES_MS ? { id: d.id, from: d.from, to: d.to, bankMore: Number(d.bankMore) || 0, appMore: Number(d.appMore) || 0, apart: Number(d.apart) || 0, age } : null;
}

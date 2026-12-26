// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Shared by the server and the admin site (identical copy in supabase/functions/api/lib and web/admin; CI checks they match). 2.94.0:
// a member's holds as stretches of time, so the family (rules.holdDates) and the admins (holds.js deathHold) are told the same dates.
// Holds are kept one per contribution, and one can begin before another ended (a hold put on later counts from its own due day), so
// the day one of them ended is not the day support came back. What stops a request is not decided here (rules.holdStops).

const DAY = 864e5;
const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10); // South African date (UTC+2, no daylight saving)

/**
 * Holds that overlap or touch, as one: [{ since, until, of: [the holds in it] }], oldest first. list: [{ since, until }] in ms, until 0
 * for a hold still on; no void ones. A stretch is still on (until 0) when any hold in it is, else it ends when the last of them ended.
 */
export function holdStretches(list) {
  const out = [];
  for (const h of (list || []).filter((x) => x && x.since > 0).sort((a, b) => a.since - b.since)) {
    const until = h.until ? Math.max(h.until, h.since) : 0, last = out[out.length - 1];
    if (last && (!last.until || h.since <= last.until)) {
      last.until = last.until && until ? Math.max(last.until, until) : 0;
      last.of.push(h);
    } else out.push({ since: h.since, until, of: [h] });
  }
  return out;
}

/**
 * The stretch to show for a death on died (yyyy-mm-dd), or null when none stops it: the last one that does. { since, until, of, again,
 * also }: again: when the next stretch began, if that was before support was back (else 0); also: the earlier stretches that stop
 * it too. gapMs: the gap after a hold ends (rules.HOLD_GAP_MS). The days are the server's own (rules.holdWindow; a unit test compares).
 */
export function deathStretch(list, died, gapMs) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(died || ''))) return null;
  const all = holdStretches(list), hit = all.filter((s) => died >= saDay(s.since) && (!s.until || died <= saDay(s.until + gapMs)));
  if (!hit.length) return null;
  const s = hit[hit.length - 1], next = all[all.indexOf(s) + 1];
  return { ...s, again: next && saDay(next.since) <= saDay(s.until + gapMs + DAY) ? next.since : 0, also: hit.slice(0, -1) };
}

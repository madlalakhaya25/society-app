// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.23.0: a member's support holds as the admins read them, on the member page and on a death request card: "On hold 12 Dec to
// 16 Dec 09:08 for L-0003" (the end is when the payment reached the app), "… (lifted by the app)" for a hold the app took off
// itself (it never stops a death), and "On hold since 12 Dec 20:21 for L-0003 (still on hold)". South African time, as the server
// writes it (rules.saShort). Plain functions, no page access, so the unit tests check them.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A stored time as ms: a Date, a stored timestamp ({ toMillis }, { $date }), an ISO text or ms. 0 when none. */
export function msOf(v) {
  if (!v) return 0;
  if (typeof v === 'number') return v;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  if (v.$date) return Date.parse(v.$date) || 0;
  return Date.parse(v) || 0;
}
/** "12 Dec", or "16 Dec 09:08" with the time (South African time), with the year when it is not this year. */
export function holdDay(ms, time = false, now = Date.now()) {
  const d = new Date(ms + 2 * 36e5), y = new Date(now + 2 * 36e5).getUTCFullYear(), p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${d.getUTCFullYear() !== y ? ' ' + d.getUTCFullYear() : ''}${time ? ` ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}` : ''}`;
}
const ids = (h) => [h.callId, ...(Array.isArray(h.also) ? h.also : [])].filter(Boolean).join(', ') || 'a contribution';
/** One hold in words. h: { callId, also?, since, until, void?, now? } (member.holds, member.onHold or a request's holds). */
export function holdText(h, now = Date.now()) {
  const s = msOf(h && h.since), u = msOf(h && h.until);
  if (!s) return '';
  if (h.now || !u) return `On hold since ${holdDay(s, true, now)} for ${ids(h)} (still on hold)`;
  return `On hold ${holdDay(s, false, now)} to ${holdDay(u, true, now)} for ${ids(h)}${h.void ? ' (lifted by the app)' : ''}`;
}
/** The member's holds, oldest first: the past ones (member.holds) and the current one (member.onHold). */
export function memberHolds(m) {
  const past = (m && Array.isArray(m.holds) ? m.holds : []).slice().sort((a, b) => msOf(a.since) - msOf(b.since));
  return m && m.onHold && m.onHold.since ? past.concat([{ ...m.onHold, now: true }]) : past;
}
/** The holds as a short list (newest first, at most `max`), with esc for the page. '' when there are none. */
export function holdsList(list, esc, max = 8, now = Date.now()) {
  const lines = (list || []).map((h) => ({ h, t: holdText(h, now) })).filter((x) => x.t).reverse();
  if (!lines.length) return '';
  const more = lines.length > max ? `<li class="muted">and ${lines.length - max} earlier</li>` : '';
  return `<ul class="holds">${lines.slice(0, max).map(({ h, t }) => `<li${h.void ? ' class="muted"' : ''}>${esc(t)}</li>`).join('')}${more}</ul>`;
}
/** The red line on a request with a hold stop (holdClash, 2.23.0), first in its ✗ list. */
export const CLASH_TOP = 'Support was on hold on the date of death, or the hold ended less than 72 hours before the death. This cannot be approved.'; // 2.32.0: was "Hold clash"

/**
 * Repair tools > Past holds (2.23.0, super admins): what the rebuild found (adminRebuildHolds), in lines. r: its answer; counts only.
 */
export function rebuildText(r) {
  if (!r) return [];
  const n = (k) => Number(r[k] || 0);
  const lines = [
    `${n('found')} holds in the activity log: ${n('already')} already kept, ${n('current')} still on hold.`,
    `${r.dryRun ? 'To add' : 'Added'}: ${n('added')} past holds for ${n('members')} members (${n('void')} lifted by the app, which never stop a death).`,
  ];
  if (n('unsure')) lines.push(`${n('unsure')} with no end found: not added. Check those members by hand.`);
  lines.push(`Open support requests: ${n('flagged')} ${r.dryRun ? 'would get' : 'now have'} a "Hold clash"${n('cleared') ? `, ${n('cleared')} ${r.dryRun ? 'would lose it' : 'no longer have one'}` : ''}.`);
  if (n('approvedClash')) lines.push(`${n('approvedClash')} approved or paid requests would clash. They are not changed: look at them with the owner.`);
  if (r.dryRun) lines.push('Nothing was saved. Save to add them.');
  return lines;
}

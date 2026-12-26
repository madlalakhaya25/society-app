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
/** The red line on a request with a hold stop (holdClash, 2.23.0) when nothing on it says which hold (badLines says it when it does). */
export const CLASH_TOP = 'Support was on hold on the date of death, or the hold ended less than 72 hours before the death. This cannot be approved.'; // 2.32.0: was "Hold clash"
const NEVER = 'This cannot be approved.';
/** The server's own lines (rules.js holdStops and waitReview), as they are kept in a request's checks. */
const HOLD_LINE = /^SUPPORT WAS ON HOLD\b/, WAIT_LINE = /^Waiting period: /;
/**
 * The red box on a support request: [{ t, top }] in the order shown, top in bold (2.93.4: each stop is said once). Page only.
 * - A hold stop (holdClash): one line per hold, with its contribution and dates, "This cannot be approved." after the last one. The
 *   lines the server marked it with (holdClash.lines) come first: they are written again when a hold is put back, the checks are not.
 *   Without the dates in either, CLASH_TOP.
 * - A death in the waiting period (waitBlock): the line in the checks (it has the reasons too) when its day is still the one marked,
 *   else waitText, the page's own words from waitBlock.
 * - Names that do not match (nameHold), then every other check in the order it was kept. Without a mark the checks stay as they are.
 */
export function badLines(x, waitText = '') {
  const checks = x.checks ? x.checks.split('; ') : [], dated = (list) => [...new Set((list || []).filter((c) => HOLD_LINE.test(c) && /\(.+\)/.test(c)))];
  let holds = [];
  if (x.holdClash) {
    const own = dated(x.holdClash.lines), found = own.length ? own : dated(checks);
    holds = found.length ? found.map((c, k) => c.replace(HOLD_LINE, 'Support was on hold') + (k === found.length - 1 ? `. ${NEVER}` : '')) : [CLASH_TOP];
  }
  const kept = x.waitBlock && checks.find((c) => WAIT_LINE.test(c) && c.includes(`supported from ${x.waitBlock.from} `));
  const wait = x.waitBlock ? [kept ? `${kept}. ${NEVER}` : waitText] : [];
  const names = x.nameHold ? ['Names on the certificate do not match the family list (see below)'] : [];
  const rest = checks.filter((c) => !(x.holdClash && HOLD_LINE.test(c)) && !(x.waitBlock && WAIT_LINE.test(c)));
  const stops = [...holds, ...wait, ...names];
  return [...stops.map((t, k) => ({ t, top: !k || k < holds.length })), ...rest.map((t) => ({ t, top: false }))];
}

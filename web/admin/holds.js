// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.23.0: a member's support holds as the admins read them, on the member page and on a death request card: "On hold 12 Dec to
// 16 Dec 09:08 for L-0003" (the end is when the payment reached the app), "… (lifted by the app)" for a hold the app took off
// itself (it never stops a death), and "On hold since 12 Dec 20:21 for L-0003 (still on hold)". South African time, as the server
// writes it (rules.saShort). Plain functions, no page access, so the unit tests check them.
// 2.94.0: and what stops a support request from being approved, with the timeline of the hold (holdline.js).
import { holdLine, holdLineHtml, saDay, GAP_HOURS } from './holdline.js';
import { deathStretch } from './holdspan.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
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
/** What a request with a hold stop (holdClash, 2.23.0) says when nothing on it says which hold (badLines says it when it does). */
export const CLASH_TOP = 'Support was on hold on the date of death, or the hold ended less than 72 hours before the death.'; // 2.32.0: was "Hold clash"
/** The server's own lines (rules.js holdStops and waitReview), as they are kept in a request's checks. */
const HOLD_LINE = /^SUPPORT WAS ON HOLD\b/, WAIT_LINE = /^Waiting period: /;
/** The other checks no admin can approve past (rules.js requestReview, stop; a unit test compares). They have no mark of their own. */
const HARD_LINE = /^(Date of death is (on or before the day (this person was listed|the main member joined) \(|before the group went live|while (the member had left|this person was off the family list))|Joining fee not paid$)/;
/**
 * Every ✗ on a support request, each said once: [{ t, kind }] in the order shown. Page only. kind: what stops it from being approved
 * ('hold', 'wait' the waiting period, 'names', 'hard' another check the server never lets through), or '' for one to look at (a second
 * full admin approves it too). The stops go under one red bar, "This cannot be approved" (2.94.0), so the lines do not say it again.
 * - A hold stop (holdClash): one line per hold, with its contribution and dates. The lines the server marked it with
 *   (holdClash.lines) come first: they are written again when a hold is put back, the checks are not. Without the dates in either,
 *   CLASH_TOP. (The card shows the timeline instead when the request has the hold's own times, deathHold.)
 * - A death in the waiting period (waitBlock): the line in the checks (it has the reasons too) when its day is still the one marked,
 *   else waitText, the page's own words from waitBlock.
 * - Names that do not match (nameHold), then the other stops, then every other check, in the order they were kept. Without a mark a
 *   hold or waiting period check is only one to look at, as is every check once the request was approved.
 */
export function badLines(x, waitText = '') {
  const checks = x.checks ? x.checks.split('; ') : [], dated = (list) => [...new Set((list || []).filter((c) => HOLD_LINE.test(c) && /\(.+\)/.test(c)))];
  let holds = [];
  if (x.holdClash) {
    const own = dated(x.holdClash.lines), found = own.length ? own : dated(checks);
    holds = found.length ? found.map((c) => c.replace(HOLD_LINE, 'Support was on hold')) : [CLASH_TOP];
  }
  const kept = x.waitBlock && checks.find((c) => WAIT_LINE.test(c) && c.includes(`supported from ${x.waitBlock.from} `));
  const wait = x.waitBlock ? [kept || waitText] : [];
  const names = x.nameHold ? ['Names on the certificate do not match the family list (see below)'] : [];
  const rest = checks.filter((c) => !(x.holdClash && HOLD_LINE.test(c)) && !(x.waitBlock && WAIT_LINE.test(c)));
  const fresh = !x.approvedAt && !x.callId, hard = (c) => fresh && HARD_LINE.test(c);
  const as = (kind) => (t) => ({ t, kind });
  return [...holds.map(as('hold')), ...wait.map(as('wait')), ...names.map(as('names')), ...rest.filter(hard).map(as('hard')), ...rest.filter((c) => !hard(c)).map(as(''))];
}

/**
 * 2.94.0: when support was on hold, to draw for a request a hold stopped, from the times kept on the request (x.holds, written with
 * holdClash), or null: then the words are shown. { line: holdLine, since, until (ms, 0: still on), of: [the holds in it], also: [the
 * earlier stretches that stop it too], said: [the holds whose own dates the box shows] }. Picked as for the family (holdspan.js,
 * rules.holdDates). A hold still on is drawn to the day the request was marked: the times on it are from then.
 */
export function deathHold(x, now = Date.now()) {
  if (!x || !x.holdClash) return null;
  const list = (Array.isArray(x.holds) ? x.holds : []).filter((h) => h && !h.void && msOf(h.since) && (h.now || msOf(h.until)))
    .map((h) => ({ h, since: msOf(h.since), until: h.now ? 0 : msOf(h.until) }));
  const s = deathStretch(list, x.dateOfDeath, GAP_HOURS * 36e5); if (!s) return null;
  const at = Math.max(msOf(x.holdClash.at) || msOf(x.receivedAt) || now, s.since), line = holdLine(s, x.dateOfDeath, at);
  return line && { line, at, died: x.dateOfDeath, since: s.since, until: s.until, of: s.of, also: s.also, said: [s, ...s.also].filter((o) => o.of.length === 1).map((o) => o.of[0].h) };
}
const idsOf = (list) => [...new Set(list.map((o) => ids(o.h)))].join(', ');
/**
 * "Support was on hold on the date of death (L-0003)." (the holds that were on that day, or whose gap it was in), that holds which
 * overlap are drawn as one, and a line for an earlier time on hold that stops it too.
 */
export function deathHoldWords(d, now = Date.now()) {
  const gap = d.line.state === 'gap', on = idsOf(d.of.filter((o) => (holdLine({ since: o.since, until: o.until }, d.died, d.at) || {}).state === d.line.state));
  return [gap ? `The death was in the 72-hour gap after a hold (${on}).` : `Support was on hold on the date of death (${on}).`,
    ...(d.of.length > 1 ? [`These holds overlap, so the timeline shows them as one: ${idsOf(d.of)}.`] : []),
    ...d.also.map((o) => `Also stopped by the hold ${holdSpan(o, now)} (${idsOf(o.of)}).`)];
}
/** "12 Dec to 16 Dec, 09:08", or "12 Dec, 08:10 to 15:00" on one day. o: { since, until } in ms. */
function holdSpan(o, now) {
  const s = o.since, u = Math.max(o.until, s), time = (t) => holdDay(t, true, now).slice(-5), from = holdDay(s, false, now), to = holdDay(u, false, now);
  return from === to ? `${from}, ${time(s)} to ${time(u)}` : `${from} to ${to}, ${time(u)}`;
}
/** The timeline of that hold (holdline.js), in the admins' words. esc: for the page. */
export function deathHoldHtml(d, died, esc, now = Date.now()) {
  const l = d.line, noon = (day) => Date.parse(day + 'T12:00:00+02:00'), day = (v) => holdDay(noon(v), false, now), short = (v) => holdDay(noon(v), false, noon(v));
  const long = (v) => `${WEEK[new Date(noon(v)).getUTCDay()]}, ${day(v)}`;
  const span = l.still ? `since ${holdDay(d.since, true, now).replace(/ (\d\d:\d\d)$/, ', $1')}, still on hold on ${day(saDay(d.at))}` : holdSpan(d, now);
  const rows = [{ kind: 'hold', name: 'On hold', text: span }];
  if (!l.still) {
    rows.push({ kind: 'gap', name: '72-hour gap', text: `to the end of ${day(l.last)}` });
    rows.push(l.next.kind === 'again' ? { kind: 'again', name: 'On hold again', text: `from ${long(l.next.day)}` } : { kind: 'back', name: 'Support back', text: `from ${long(l.next.day)}` });
  }
  const label = `Timeline: on hold ${/^since/.test(span) ? span : 'from ' + span}. ${rows.slice(1).map((r) => `${r.name} ${r.text}. `).join('')}The death on ${day(died)} is in the ${l.state === 'gap' ? '72-hour gap' : 'hold'}.`;
  return holdLineHtml(l, { label, death: `Death, ${short(died)}`, tick: short, rows }, esc);
}

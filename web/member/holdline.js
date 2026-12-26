// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Shared by both sites (identical copy in web/member and web/admin; CI checks they match). 2.94.0, the timeline of a support hold that
// stopped a support request (the owner, 26 Dec 2026): support on hold, the 72-hour gap, support back, with a line on the day of the
// death. holdLine works out the days and where things go, by the server's own rule (rules.js holdFrom and holdWindow, holdtext.js
// backFrom; a unit test checks they agree); holdLineHtml draws it with the words each site gives. Nothing here decides anything.

/** The gap after a hold ends, in hours (rules.HOLD_GAP_HOURS). */
export const GAP_HOURS = 72;
const DAY = 864e5, SA = 2 * 36e5, GAP = GAP_HOURS * 36e5;
/** The South African day of a time (yyyy-mm-dd; UTC+2, no daylight saving). */
export const saDay = (ms) => new Date(ms + SA).toISOString().slice(0, 10);
const startOf = (day) => Date.parse(day + 'T00:00:00Z') - SA;
const within = (n, lo, hi) => Math.min(Math.max(n, lo), hi);
const round = (n) => Math.round(n * 10) / 10;

/**
 * One hold and a death it stopped, or null when it did not stop that death.
 *   hold: { since, until, again } in ms. until: when the hold ended (0: still on). again: when the member's next hold began (0: none);
 *   it counts only when it began before support was back, which then never came back in between.
 *   died: the date of death (yyyy-mm-dd)   now: ms, the time the hold was looked at (a hold still on runs to that day)
 * Returns { state: 'hold' (the death was on a day with the hold on, the day it ended too) or 'gap', still, from, ended, last (the last
 * day of the gap), next: { kind: 'back' or 'again', day } or null, parts: [{ kind, pct }], mark (the day of the death, %),
 * ticks: [{ day, at }] }.
 * The scale is kept inside bounds: the hold always has 40 to 60% of the line and what comes after the gap 10 to 14%, so a hold of an
 * hour or of a year leaves every part and its date readable on a small phone. The line on the death is right inside its own part.
 */
export function holdLine(hold, died, now) {
  const since = Number((hold && hold.since) || 0), until = Number((hold && hold.until) || 0), d = String(died || '');
  if (!since || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const still = !until, from = saDay(since), end = Math.max(still ? now : until, since), ended = saDay(end);
  const last = still ? '' : saDay(end + GAP), back = still ? '' : saDay(end + GAP + DAY);
  if (d < from || (still ? d > ended : d > last)) return null;
  const a = startOf(from), state = d <= ended ? 'hold' : 'gap';
  // Where the day of the death falls in a part from x to y: the middle of what the two share.
  const mid = (x, y) => (Math.max(x, startOf(d)) + Math.min(y, startOf(d) + DAY)) / 2;
  if (still) {
    const stop = startOf(ended) + DAY;
    return { state, still, from, ended: '', last, next: null, parts: [{ kind: 'hold', pct: 100 }], mark: round(within((mid(a, stop) - a) / (stop - a) * 100, 1, 99)),
      ticks: [{ day: from, at: 0 }, ...(ended === from ? [] : [{ day: ended, at: 100 }])] };
  }
  const againAt = Number(hold.again || 0), again = againAt > end && saDay(againAt) <= back ? againAt : 0;
  const next = again ? { kind: 'again', day: saDay(again) } : { kind: 'back', day: back };
  const gapEnd = Math.min(again || Infinity, startOf(back)), whole = gapEnd - a + DAY;
  const h = within((end - a) / whole * 100, 40, 60), after = within(DAY / whole * 100, 10, 14), g = 100 - h - after;
  const mark = state === 'hold' ? (mid(a, end) - a) / Math.max(end - a, 1) * h : h + within((mid(end, gapEnd) - end) / Math.max(gapEnd - end, 1), 0, 1) * g;
  const ticks = [{ day: from, at: 0 }, { day: ended, at: round(h) }, { day: next.day, at: round(h + g) }];
  return { state, still, from, ended, last, next, parts: [{ kind: 'hold', pct: round(h) }, { kind: 'gap', pct: round(g) }, { kind: next.kind, pct: round(after) }],
    mark: round(within(mark, 1, 99)), ticks: ticks.filter((x, i) => !i || x.day !== ticks[i - 1].day) };
}

/**
 * The timeline as markup (theme.css .hline). say: { label: the whole line in one sentence (read out in place of the picture), death:
 * the words over the line on the death, tick: (day) => "12 Dec", rows: [{ kind, name, text }] under the picture }.
 * The words are pushed to their place by spacers that give way (half a word is about .27em a letter), so on a small phone or with
 * bigger writing they move closer but never lie over each other or go outside the box.
 */
export function holdLineHtml(line, say, esc) {
  const wide = (s) => String(s).length * 0.54;
  const push = (pct, em) => `<i style="flex-basis:calc(${round(pct)}% - ${em.toFixed(2)}em)"></i>`;
  let at = 0, half = 0;
  const ticks = line.ticks.map((x, i) => {
    const text = say.tick(x.day), w = wide(text);
    if (!i) { half = w; return `<span>${esc(text)}</span>`; }
    const html = push(x.at - at, half + w / 2) + `<span>${esc(text)}</span>`;
    at = x.at; half = w / 2;
    return html;
  }).join('');
  return `<div class="hline"><div role="img" aria-label="${esc(say.label)}"><div class="hl-d">${push(line.mark, wide(say.death) / 2)}<b>${esc(say.death)}</b></div>`
    + `<div class="hl-b">${line.parts.map((p) => `<span class="hl-${p.kind}" style="width:${p.pct}%"></span>`).join('')}<i style="left:${line.mark}%"></i></div><div class="hl-t">${ticks}</div></div>`
    + `<ul>${say.rows.map((r) => `<li><i class="hl-${r.kind}"></i><span><b>${esc(r.name)}</b>${esc(r.text)}</span></li>`).join('')}</ul></div>`;
}

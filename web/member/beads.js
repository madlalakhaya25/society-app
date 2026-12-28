// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The bead work (2.79.0, "Quiet Home and bead cloth", the owner's yes of 24 Dec 2026): ONE shared drawing for every bead detail, so
// they look the same everywhere. Drawn in code, no image files. The same file is in web/member and web/admin (a unit test checks).
// House rule (2.80.0, the owner's choice B): bead ICONS (beadIcon) say what a thing is, so they are allowed on tiles and rows.
// DECORATION (cloth, band, mark, own beads, a large icon over a heading) stays one bead detail on a screen. Line icons stay for
// navigation, forms and money lists; done, caution and error have the bead SIGNS (the owner, 28 Dec 2026). A grieving family's screens (quiet Home, after a death is reported, the
// after-death picture) have the muted candle only: nothing cheerful.
// Colours: the SVG only names them (classes bd-n, bd-b, …, set in theme.css per look); canvas pictures use HEX below.
//   n navy, b blue, s silver-blue, g gold, o orange, k green; the soft shapes inside an icon (2.95.0): t blue, c cream, m green, f flame

/** The colours of the logo for a picture drawn on a canvas (the WhatsApp pictures are the same in every look). */
export const HEX = { n: '#002F57', b: '#2B70A4', s: '#A7D0ED', g: '#EBB963', o: '#CC842C', k: '#146C3C', t: '#D5E4F1', c: '#F8DFB4', m: '#D3E9D9', f: '#F8DA98' };

/** The diamond pattern of the cloth (the owner's choice): the top five rows of ten; the next five mirror them, then it repeats. */
const PATTERN = ['nbsbnnbsbn', 'bsbnggnbsb', 'sbngoognbs', 'bngonnognb', 'ngonssnogn'];
/** The colour of the bead at column col, row row. */
export function beadColour(col, row) {
  const r = row % 10;
  return PATTERN[r < 5 ? r : 9 - r][col % 10];
}

/**
 * How many beads the cloth has and how many are filled: one bead is one contribution (each), and the cloth is full at the limit.
 * Whole beads only, rounded down; never more than full. 15000 / 75 = 200 beads. Worked in cents, so no rounding slips.
 */
export function beadCount(collected, limit, each) {
  const c = (n) => Math.max(0, Math.round((Number(n) || 0) * 100));
  const l = c(limit), e = c(each), got = c(collected);
  if (!l || !e) return { total: 0, filled: 0 };
  const total = Math.ceil(l / e);
  return { total, filled: got >= l ? total : Math.min(total, Math.floor(got / e)) };
}

/** Twenty beads across, as on the owner's picture; wider only when there would be very many rows. */
export const clothCols = (total) => (total > 400 ? Math.ceil(Math.sqrt(total * 2)) : 20);

/** Every bead of the cloth, row by row: { col, row, colour, filled }. */
export function clothBeads(total, filled) {
  const cols = clothCols(total);
  return Array.from({ length: total }, (_, i) => ({ col: i % cols, row: Math.floor(i / cols), colour: beadColour(i % cols, Math.floor(i / cols)), filled: i < filled }));
}

// One bead at (x, y) with radius r: its colour and a small light on it, or an empty ring.
const dot = (x, y, r, colour) => (colour
  ? `<circle class="bd-${colour}" cx="${x}" cy="${y}" r="${r}"/><circle class="bd-hl" cx="${x - r * 0.3}" cy="${y - r * 0.3}" r="${r * 0.22}"/>`
  : `<circle class="bd-e" cx="${x}" cy="${y}" r="${r - 0.6}"/>`);
// hidden: a decoration, not read out. label: read out as a picture.
const svg = (cls, w, h, body, label) => `<svg class="beadsvg ${cls}" viewBox="0 0 ${w} ${h}" ${label ? `role="img" aria-label="${String(label).replace(/[&<>"]/g, '')}"` : 'aria-hidden="true" focusable="false"'}>${body}</svg>`;

/** The cloth: the filled beads in the pattern, the rest as empty rings. */
export function clothSvg(total, filled, label) {
  const cols = clothCols(total), rows = Math.ceil(total / cols);
  return svg('cloth', cols * 10, rows * 10, clothBeads(total, filled).map((b) => dot(b.col * 10 + 5, b.row * 10 + 5, 4.5, b.filled ? b.colour : '')).join(''), label);
}

/** The thin band under the motto: four rows from the middle of the pattern. */
export function bandSvg(cols = 40) {
  let body = '';
  for (let row = 0; row < 4; row += 1) for (let col = 0; col < cols; col += 1) body += dot(col * 10 + 5, row * 10 + 5, 4.8, beadColour(col, row + 3));
  return svg('band', cols * 10, 40, body);
}

/** The small diamond of thirteen beads ("All paid", "Payment sent", the joining steps, "All done"). empty: not reached yet. */
const MARK = [['n'], ['n', 'g', 'n'], ['n', 'g', 'o', 'g', 'n'], ['n', 'g', 'n'], ['n']];
export function markSvg(empty = false) {
  let body = '';
  MARK.forEach((row, y) => row.forEach((c, i) => { body += dot((5 - row.length) * 5 + i * 10 + 5, y * 10 + 5, 4.8, empty ? '' : c); }));
  return svg('mark', 50, 50, body);
}
/** 2.80.0, the loading picture: the same diamond as rings, its beads filling one after another (theme.css .ld-beads). */
export function fillSvg() {
  let body = '', i = 0;
  MARK.forEach((row, y) => row.forEach((c, x) => {
    const cx = (5 - row.length) * 5 + x * 10 + 5, cy = y * 10 + 5;
    body += `${dot(cx, cy, 4.6, '')}<circle class="bd-${c} ldb" style="animation-delay:${(i * 0.12).toFixed(2)}s" cx="${cx}" cy="${cy}" r="4.8"/>`;
    i += 1;
  }));
  return svg('ldx', 50, 50, body);
}

/**
 * The families this member helped, as contribution numbers, oldest first: paid, never one that was stopped (as pledge.js helpedOf), and
 * never one for the member's own family (calls: the contributions as read; the server marks those `own`, reads.js).
 */
export function helpedCalls(m, calls) {
  const own = new Set((calls || []).filter((c) => c && c.own).map((c) => c.id));
  return Object.keys((m && m.calls) || {}).filter((id) => m.calls[id] && !own.has(id) && !(m.callStops || []).some((x) => x && x.callId === id))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}
/** The colour of the member's n-th own bead (0 is the first). */
export const ownColour = (i) => ['n', 'b', 'o', 'g'][i % 4];

/**
 * The rows of "Your own beads": six to a string, as { from, to, helper }. 2.112.0: a helper bead hangs from the middle of the last string
 * when there is room beside it (at most four beads, two on each side, also on a 320px phone), else from a short string of its own.
 */
export function ownRows(count, helper = false) {
  const rows = [];
  for (let i = 0; i < count; i += 6) rows.push({ from: i, to: Math.min(i + 6, count), helper: false });
  if (!helper) return rows;
  const last = rows[rows.length - 1];
  if (last && last.to - last.from <= 4) last.helper = true; else rows.push({ from: count, to: count, helper: true });
  return rows;
}

/* ---------- the helper bead (2.112.0) ---------- */
/**
 * "Two hands", the owner's choice of 28 Dec 2026: a gold bead with two hands lifting a heart, in a ring of twenty small beads. There is an
 * edition for each month members gave help to finish in. Only the ring changes: one fixed look for each calendar month, the ring's colour
 * and its small beads in turn (two colours). They differ in light and dark or in the pattern, not only in colour (a unit test checks).
 * December is the one the owner chose: a navy ring with gold and cream beads.
 */
export const HELPER_RINGS = [['s', 'ng'], ['o', 'cccn'], ['b', 'ggss'], ['g', 'nc'], ['n', 'sssso'], ['s', 'oonn'], ['b', 'cn'], ['o', 'nnss'], ['n', 'ooss'], ['g', 'bbbbn'], ['b', 'nnnng'], ['n', 'gc']];
/** The helper bead of a month ('2026-12'). Its size comes from the CSS; the name is on the button around it. */
export function helperSvg(ym) {
  const [ring, beads] = HELPER_RINGS[Number(String(ym).slice(5, 7)) - 1], id = `hb${ym}`, n = (v) => Number(v.toFixed(2));
  let body = `<defs><radialGradient id="${id}" cx=".36" cy=".3" r=".8"><stop class="h1" offset="0"/><stop class="h2" offset=".35"/><stop class="h3" offset=".75"/><stop class="h4" offset="1"/></radialGradient></defs><circle class="bd-${ring}" cx="50" cy="50" r="49"/>`;
  for (let i = 0; i < 20; i += 1) {
    const a = (2 * Math.PI * i) / 20, x = 50 + 43.2 * Math.sin(a), y = 50 - 43.2 * Math.cos(a);
    body += `<circle class="bd-${beads[i % beads.length]}" cx="${n(x)}" cy="${n(y)}" r="4.6"/><circle class="bd-hl" cx="${n(x - 1.38)}" cy="${n(y - 1.38)}" r="1.1"/>`;
  }
  return svg('helper', 100, 100, `${body}<circle fill="url(#${id})" cx="50" cy="50" r="36"/>`
    + '<g class="hh" transform="translate(20.5 21.5) scale(1.34)"><path d="M7.5 13.5C4 15 4.5 24 7 29C9 33 13.5 34.5 13.5 39H20V32C20 27.5 16 25 12.5 24C10.5 20 11 13 7.5 13.5Z"/><path d="M36.5 13.5C40 15 39.5 24 37 29C35 33 30.5 34.5 30.5 39H24V32C24 27.5 28 25 31.5 24C33.5 20 33 13 36.5 13.5Z"/></g>'
    + '<path class="hw" d="M50 53C41 46.5 37.5 42.5 37.5 37.8a6.5 6.5 0 0 1 12.5-2.5a6.5 6.5 0 0 1 12.5 2.5C62.5 42.5 59 46.5 50 53Z"/><ellipse class="hw" fill-opacity=".55" cx="36" cy="25" rx="9" ry="4" transform="rotate(-32 36 25)"/>');
}

/* ---------- bead icons (2.80.0; beads on a thread since 2.95.0) ---------- */
// The owner's choice of 26 Dec 2026: small, even beads strung along the real outline of the shape, over a soft filled shape, with a
// few gold beads (before: beads on a square grid, which looked like blurry pixels at 36px). Every drawing is 44 x 44.
// fill: [colour, SVG path], under the beads. beads: [colour, 'x,y x,y …', radius (THREAD when left out)], one string of beads each.
// The places are worked out once, evenly along each line, and fixed here; no two beads of an icon touch (tests/unit/beadicons.test.mjs).
const THREAD = 1.45;
export const ICONS = {
  candle: { fill: [['t', 'M15.4 19.6H28.6V39H15.4Z'], ['f', 'M22 2.8C18.7 6.8 17.4 8.6 17.4 10.8a4.6 4.6 0 0 0 9.2 0C26.6 8.6 25.3 6.8 22 2.8Z']], beads: [
    ['o', '22,2.8 19.9,5.4 18.1,8.2 17.4,11.4 19,14.2 22,15.4 24.1,5.4 25.9,8.2 26.6,11.4 25,14.2'],
    ['n', '15.4,19.6 18.7,19.6 22,19.6 25.3,19.6 28.6,19.6 15.4,39 15.4,35.8 15.4,32.5 15.4,29.3 15.4,26.1 15.4,22.8 28.6,39 28.6,35.8 28.6,32.5 28.6,29.3 28.6,26.1 28.6,22.8 18.7,39 22,39 25.3,39 12,39 8.7,39 32,39 35.3,39'],
    ['g', '22,29', 2.6]] },
  'candle-muted': { fill: [['t', 'M15.4 19.6H28.6V39H15.4Z'], ['f', 'M22 2.8C18.7 6.8 17.4 8.6 17.4 10.8a4.6 4.6 0 0 0 9.2 0C26.6 8.6 25.3 6.8 22 2.8Z']], beads: [
    ['g', '22,2.8 19.9,5.4 18.1,8.2 17.4,11.4 19,14.2 22,15.4 24.1,5.4 25.9,8.2 26.6,11.4 25,14.2'],
    ['b', '15.4,19.6 18.7,19.6 22,19.6 25.3,19.6 28.6,19.6 15.4,39 15.4,35.8 15.4,32.5 15.4,29.3 15.4,26.1 15.4,22.8 28.6,39 28.6,35.8 28.6,32.5 28.6,29.3 28.6,26.1 28.6,22.8 18.7,39 22,39 25.3,39 12,39 8.7,39 32,39 35.3,39']] },
  'helping-hands': { fill: [['t', 'M7.5 13.5C4 15 4.5 24 7 29C9 33 13.5 34.5 13.5 39H20V32C20 27.5 16 25 12.5 24C10.5 20 11 13 7.5 13.5Z'], ['c', 'M36.5 13.5C40 15 39.5 24 37 29C35 33 30.5 34.5 30.5 39H24V32C24 27.5 28 25 31.5 24C33.5 20 33 13 36.5 13.5Z']], beads: [
    ['n', '7.5,12.6 5.2,15 4.4,18.2 4.5,21.6 5,24.9 6.1,28 7.8,30.9 10.1,33.3 12.3,35.9 13.4,39 10.1,14.7 11.1,18.1 11.9,21.5 14,23.9 17,25.8 19.2,28.5 20,31.9 20,35.5 20,39 16.7,39'],
    ['o', '36.5,12.6 38.8,15 39.6,18.2 39.5,21.6 39,24.9 37.9,28 36.2,30.9 33.9,33.3 31.7,35.9 30.6,39 33.9,14.7 32.9,18.1 32.1,21.5 30,23.9 27,25.8 24.8,28.5 24,31.9 24,35.5 24,39 27.3,39'],
    ['g', '22,6.5 17.4,12 26.6,12 22,17.5', 2.6]] },
  heart: { fill: [['c', 'M22 38C8 28 4.5 22 4.5 15.5a9 9 0 0 1 17.5 -2.5a9 9 0 0 1 17.5 2.5C39.5 22 36 28 22 38Z']], beads: [
    ['o', '22,13 20.3,10.1 17.7,8 14.4,7 11.1,7.3 8,8.8 5.8,11.3 4.6,14.5 4.7,17.9 5.6,21.1 7.1,24.2 9.2,26.9 11.5,29.4 14,31.7 16.6,33.9 19.3,36 22,38 23.7,10.1 26.3,8 29.6,7 32.9,7.3 36,8.8 38.2,11.3 39.4,14.5 39.3,17.9 38.4,21.1 36.9,24.2 34.8,26.9 32.5,29.4 30,31.7 27.4,33.9 24.7,36'],
    ['g', '22,23', 2.6]] },
  family: { fill: [['t', 'M9 19L22 7.5L35 19V38H9Z']], beads: [
    ['n', '22,5.5 19.5,7.6 17,9.8 14.5,11.9 12,14.1 9.5,16.2 7,18.4 4.5,20.5 24.5,7.6 27,9.8 29.5,11.9 32,14.1 34.5,16.2 37,18.4 39.5,20.5 9,38 9,34.4 9,30.8 9,27.2 9,23.6 35,38 35,34.4 35,30.8 35,27.2 35,23.6 12.7,38 16.4,38 20.1,38 23.9,38 27.6,38 31.3,38'],
    ['o', '22,23.4 19.2,21.7 16.2,22.9 15.5,26.1 16.9,29.1 19.3,31.5 22,33.6 24.8,21.7 27.8,22.9 28.5,26.1 27.1,29.1 24.7,31.5']] },
  coin: { fill: [['c', 'M22 5a17 17 0 1 0 0.01 0Z']], beads: [
    ['o', '22,5 18.6,5.3 15.3,6.4 12.3,8 9.7,10.3 7.6,13 6.1,16.1 5.2,19.4 5,22.9 5.5,26.3 6.7,29.5 8.6,32.4 10.9,34.9 13.8,36.9 16.9,38.2 20.3,38.9 23.7,38.9 27.1,38.2 30.3,36.9 33.1,34.9 35.5,32.4 37.3,29.5 38.5,26.3 39,22.9 38.8,19.4 37.9,16.1 36.4,13 34.3,10.3 31.7,8 28.7,6.4 25.4,5.3'],
    ['n', '17,31 17,27.3 17,23.6 17,19.8 17,16.1 17,12.4 20.4,12.4 23.8,12.6 26.5,14.4 27.6,17.6 26.5,20.8 23.8,22.6 20.4,22.8 23.6,25.9 25.6,28.5 27.6,31']] },
  check: { fill: [['m', 'M22 5a17 17 0 1 0 0.01 0Z']], beads: [
    ['k', '22,5 18.6,5.3 15.3,6.4 12.3,8 9.7,10.3 7.6,13 6.1,16.1 5.2,19.4 5,22.9 5.5,26.3 6.7,29.5 8.6,32.4 10.9,34.9 13.8,36.9 16.9,38.2 20.3,38.9 23.7,38.9 27.1,38.2 30.3,36.9 33.1,34.9 35.5,32.4 37.3,29.5 38.5,26.3 39,22.9 38.8,19.4 37.9,16.1 36.4,13 34.3,10.3 31.7,8 28.7,6.4 25.4,5.3 19.5,28.2 16.5,25.2 13.5,22.2 21.8,25.8 24.1,23.3 26.4,20.9 28.7,18.4 31,16']] },
  hourglass: { fill: [['t', 'M12 9.5C12 16.5 19.2 18 19.2 22C19.2 26 12 27.5 12 34.5H32C32 27.5 24.8 26 24.8 22C24.8 18 32 16.5 32 9.5Z'], ['f', 'M14 34.5C15 30.5 19 29 22 29C25 29 29 30.5 30 34.5Z']], beads: [
    ['n', '8.4,6 11.8,6 15.2,6 18.6,6 22,6 25.4,6 28.8,6 32.2,6 35.6,6 8.4,38 11.8,38 15.2,38 18.6,38 22,38 25.4,38 28.8,38 32.2,38 35.6,38'],
    ['b', '12,9.6 12.7,13.2 14.8,16.2 17.4,18.8 19,22 17.4,25.2 14.8,27.8 12.7,30.8 12,34.4 32,9.6 31.3,13.2 29.2,16.2 26.6,18.8 25,22 26.6,25.2 29.2,27.8 31.3,30.8 32,34.4'],
    ['g', '22,14.4 22,27.4 18.7,32.6 25.3,32.6', 2.2]] },
  calendar: { fill: [['t', 'M5.5 9H38.5V38.5H5.5Z']], beads: [
    ['n', '5.5,9 5.5,12.7 5.5,16.4 5.5,20.1 5.5,23.8 5.5,27.4 5.5,31.1 5.5,34.8 5.5,38.5 9.2,9 12.8,9 16.5,9 20.2,9 23.8,9 27.5,9 31.2,9 34.8,9 38.5,9 38.5,12.7 38.5,16.4 38.5,20.1 38.5,23.8 38.5,27.4 38.5,31.1 38.5,34.8 38.5,38.5 9.2,38.5 12.8,38.5 16.5,38.5 20.2,38.5 23.8,38.5 27.5,38.5 31.2,38.5 34.8,38.5 9.2,16.4 12.8,16.4 16.5,16.4 20.2,16.4 23.8,16.4 27.5,16.4 31.2,16.4 34.8,16.4'],
    ['o', '13.5,4.6 30.5,4.6', 2.2],
    ['b', '13.5,23.4 22,23.4 30.5,23.4 13.5,31 22,31'],
    ['g', '30.5,31', 2.6]] },
  bell: { fill: [['t', 'M22 6c-7.5 0 -11.5 5.5 -11.5 12c0 7.5 -2.5 9.5 -5 13H38.5c-2.5 -3.5 -5 -5.5 -5 -13c0 -6.5 -4 -12 -11.5 -12Z']], beads: [
    ['n', '22,6 18.4,6.5 15.1,8.1 12.6,10.7 11,14 10.5,17.6 10.3,21.3 9.4,24.8 7.7,28.1 5.5,31 25.6,6.5 28.9,8.1 31.4,10.7 33,14 33.5,17.6 33.7,21.3 34.6,24.8 36.3,28.1 38.5,31 9.2,31 12.8,31 16.5,31 20.2,31 23.8,31 27.5,31 31.2,31 34.8,31'],
    ['g', '22,36.6', 2.6]] },
  people: { fill: [['t', 'M11.5 38c0 -9 4 -15 10.5 -15s10.5 6 10.5 15ZM22 6.2a5.8 5.8 0 1 0 0.01 0ZM2.5 38c0 -7 2 -12 7.2 -12L12.5 30L11 38ZM41.5 38c0 -7 -2 -12 -7.2 -12L31.5 30L33 38ZM8 13.8a4.1 4.1 0 1 0 0.01 0ZM36 13.8a4.1 4.1 0 1 0 0.01 0Z']], beads: [
    ['n', '22,6.2 18.6,7.3 16.5,10.2 16.5,13.8 18.6,16.7 22,17.8 25.4,16.7 27.5,13.8 27.5,10.2 25.4,7.3 22,22.8 18.6,23.3 15.6,25.1 13.5,27.9 12.3,31.1 11.7,34.5 11.5,38 25.4,23.3 28.4,25.1 30.5,27.9 31.7,31.1 32.3,34.5 32.5,38 15,38 18.5,38 22,38 25.5,38 29,38'],
    ['b', '8,13.8 5.1,15 3.9,17.9 5.1,20.8 8,22 10.9,20.8 12.1,17.9 10.9,15 36,13.8 33.1,15 31.9,17.9 33.1,20.8 36,22 38.9,20.8 40.1,17.9 38.9,15 2.5,38 2.6,34.8 3.2,31.7 4.4,28.8 6.6,26.7 9.7,26 41.5,38 41.4,34.8 40.8,31.7 39.6,28.8 37.4,26.7 34.3,26 5.5,38 8.5,38 38.5,38 35.5,38'],
    ['g', '22,31.2', 2.6]] },
  person: { fill: [['t', 'M7 38c0 -9 6 -13.5 15 -13.5s15 4.5 15 13.5Z'], ['t', 'M22 5.5a7.2 7.2 0 1 0 0.01 0Z']], beads: [
    ['n', '22,5.5 18.7,6.3 16.1,8.6 14.9,11.8 15.3,15.3 17.2,18.1 20.3,19.7 23.7,19.7 26.8,18.1 28.7,15.2 29.2,11.8 27.9,8.6 25.3,6.3 22,24 18.7,24.2 15.4,25 12.4,26.4 9.9,28.6 8.2,31.5 7.3,34.7 7,38 25.3,24.2 28.6,25 31.6,26.4 34.1,28.6 35.8,31.5 36.7,34.7 37,38 10.3,38 13.7,38 17,38 20.3,38 23.7,38 27,38 30.3,38 33.7,38'],
    ['g', '22,31.4', 2.6]] },
  document: { fill: [['t', 'M9 5H26.5L35 13.5V39H9Z']], beads: [
    ['n', '26,5 22.6,5 19.2,5 15.8,5 12.4,5 9,5 28.3,7.3 30.5,9.5 32.8,11.8 35,14 35,17.6 35,21.1 35,24.7 35,28.3 35,31.9 35,35.4 35,39 9,8.4 9,11.8 9,15.2 9,18.6 9,22 9,25.4 9,28.8 9,32.2 9,35.6 9,39 12.7,39 16.4,39 20.1,39 23.9,39 27.6,39 31.3,39'],
    ['b', '15.5,16 19.8,16 24,16 15.5,22.5 18.8,22.5 22.1,22.5 25.4,22.5 28.7,22.5 15.5,29 18.9,29 22.3,29'],
    ['g', '28,31.8', 2.6]] },
  bank: { fill: [['t', 'M4 17L22 5.5L40 17ZM8.5 17H35.5V35.5H8.5Z']], beads: [
    ['n', '22,5.5 19,7.4 16,9.3 13,11.3 10,13.2 7,15.1 4,17 25,7.4 28,9.3 31,11.3 34,13.2 37,15.1 40,17 10,17 13,17 16,17 19,17 22,17 25,17 28,17 31,17 34,17 10,20.4 10,23.8 10,27.2 10,30.6 10,34 22,20.4 22,23.8 22,27.2 22,30.6 22,34 34,20.4 34,23.8 34,27.2 34,30.6 34,34'],
    ['o', '4.5,38 8,38 11.5,38 15,38 18.5,38 22,38 25.5,38 29,38 32.5,38 36,38 39.5,38']] },
  chat: { fill: [['t', 'M10 6.5H34a5 5 0 0 1 5 5V26a5 5 0 0 1 -5 5H20L12 38.5V31H10a5 5 0 0 1 -5 -5V11.5a5 5 0 0 1 5 -5Z']], beads: [
    ['n', '12,31 8.6,30.8 5.8,28.8 5,25.5 5,22 5,18.5 5,15.1 5,11.6 6.1,8.4 9,6.6 12.4,6.5 15.9,6.5 19.3,6.5 22.8,6.5 26.3,6.5 29.7,6.5 33.2,6.5 36.5,7.2 38.7,9.8 39,13.2 39,16.7 39,20.2 39,23.6 38.9,27.1 37.1,29.9 33.9,31 30.4,31 26.9,31 23.5,31 20,31 12,38.3 12,34.7 17.5,33.3 15,35.7'],
    ['g', '14.5,18.8 22,18.8 29.5,18.8', 2.6]] },
};
/** An icon ready to draw: its width and height, the soft shapes [{ colour, d }] and the beads [{ x, y, r, colour }]. */
export function iconBeads(name) {
  const { fill, beads } = ICONS[name];
  return { w: 44, h: 44, fill: fill.map(([colour, d]) => ({ colour, d })),
    beads: beads.flatMap(([colour, places, r = THREAD]) => places.split(' ').map((p) => { const [x, y] = p.split(',').map(Number); return { x, y, r, colour }; })) };
}
/**
 * One bead icon as SVG; its size comes from the CSS. big: drawn large (over a heading), so each bead has its small light; on a tile
 * the beads have none, so the line stays clear. cls: an extra class.
 */
export function beadIcon(name, { big = false, cls = '' } = {}) {
  const { w, h, fill, beads } = iconBeads(name), n = (v) => Number(v.toFixed(2));
  const body = fill.map((f) => `<path class="bd-${f.colour}" d="${f.d}"/>`).join('') + beads.map((b) => `<circle class="bd-${b.colour}" cx="${b.x}" cy="${b.y}" r="${b.r}"/>${
    big ? `<circle class="bd-hl" cx="${n(b.x - b.r * 0.3)}" cy="${n(b.y - b.r * 0.3)}" r="${n(b.r * 0.22)}"/>` : ''}`).join('');
  return svg(`bico bi-${name}${cls ? ' ' + cls : ''}`, w, h, body);
}
/** The quiet Home's candle: the muted candle, large. It is the only candle and the only bead work on that screen. */
export const candleSvg = () => beadIcon('candle-muted', { big: true, cls: 'candle' });

/* ---------- stages on a thread (2.116.0, the owner's choice of 28 Dec 2026) ---------- */
/**
 * Where something is, as beads on a thread. steps: [{ label, state, day, got, need, more }], in order; state is 'done', 'now', 'held'
 * (it waits, "!") or '' (not reached). label, day and more are ready HTML (the page has escaped and translated them); more is for screen
 * readers. The words are always a real list, with aria-current on the step it is at, so the drawing is never the only thing that says it.
 */
export const stageAt = (steps) => { const i = steps.findIndex((s) => s.state === 'now' || s.state === 'held'); return i >= 0 ? i : steps.map((s) => s.state).lastIndexOf('done'); };
const stageItems = (steps) => steps.map((s, i) => `<li class="${s.state}"${i === stageAt(steps) ? ' aria-current="step"' : ''}><i>${s.state === 'held' ? '!' : ''}</i><span>${s.label}${s.more || ''}</span>${s.day ? `<small>${s.day}</small>` : ''}</li>`).join('');
/**
 * The calm one, for a grieving family: down the card, blue, the day beside each step. No gold, no tick, no movement (theme.css .calm).
 * calm: false is the same list in the colours of a payment, for a language whose words are too long to stand side by side on a phone.
 */
export const stageList = (steps, { cls = '', calm = true } = {}) => `<ol class="${cls ? `${cls} ` : ''}bsl down${calm ? ' calm' : ''}">${stageItems(steps)}</ol>`;
const STAGE_TICK = (x, y) => `<path class="tk" d="M${x - 4.6} ${y + 0.4}l3.2 3.2 6-6.8"/>`;
/** A bead filled from the left for got of need people, with the count in it (the same colours in every look, so the count is readable). */
function shareBead(x, y, r, got, need) {
  const f = Math.max(0, Math.min(1, got / need)), dx = r * (2 * f - 1), h = Math.sqrt(r * r - dx * dx), n = (v) => Number(v.toFixed(2));
  const part = f <= 0 ? '' : f >= 1 ? `<circle class="bd-g" cx="${x}" cy="${y}" r="${r}"/>` : `<path class="bd-g" d="M${n(x + dx)} ${n(y - h)}A${r} ${r} 0 ${f > 0.5 ? 1 : 0} 0 ${n(x + dx)} ${n(y + h)}Z"/>`;
  return `<circle class="sh" cx="${x}" cy="${y}" r="${r}"/>${part}<circle class="so" cx="${x}" cy="${y}" r="${r}"/><text class="st" x="${x}" y="${y + 4.2}" text-anchor="middle">${got}/${need}</text>`;
}
/**
 * Side by side, for a payment and for paying a family (admins): a sagging thread, green beads with a tick for what is done, a gold one in
 * a ring for where it is now, small beads half way to the next. All done: the last bead is gold in its ring, with its tick. A step that
 * needs more than one person fills by its share (got of need). go: the small beads come one after the other, once (theme.css).
 */
export function stageLine(steps, { cls = '', colours = 'gsgb', go = false } = {}) {
  const n = steps.length, gap = 300 / n, r = n > 3 ? 11 : 12, y = 22, sag = gap * 0.09, at = (i) => gap * (i + 0.5), all = steps.every((s) => s.state === 'done');
  const v = (a) => Number(a.toFixed(2)), ringed = (i) => steps[i].state === 'now' || (all && i === n - 1);
  let thread = '', big = '', k = 0;
  steps.forEach((s, i) => {
    const x = at(i);
    if (i < n - 1) {
      const reach = steps[i + 1].state ? 1 : s.state === 'now' ? 0.5 : 0, count = Math.round(gap / 7.6);
      thread += `<path class="th${reach ? '' : ' off'}" d="M${v(x)} ${y}Q${v(x + gap / 2)} ${v(y + 2 * sag)} ${v(x + gap)} ${y}"/>`;
      for (let j = 1; j < count; j += 1) {
        const f = j / count;
        if (f > reach || f * gap < r + (ringed(i) ? 9 : 3) || (1 - f) * gap < r + (ringed(i + 1) ? 9 : 3)) continue;
        thread += `<g class="sb"${go ? ` style="animation-delay:${k * 40}ms"` : ''}>${dot(v(x + gap * f), v(y + 4 * sag * f * (1 - f)), 2.9, colours[k % colours.length])}</g>`; k += 1;
      }
    }
    if (ringed(i) && !(s.need > 1)) big += `<circle class="rg" cx="${v(x)}" cy="${y}" r="${r + 6}" pathLength="30" stroke-dasharray=".001 .999"/>`;
    big += s.state === 'now' && s.need > 1 ? shareBead(v(x), y, r + 3.5, s.got, s.need)
      : s.state === 'held' ? `<circle class="sh" cx="${v(x)}" cy="${y}" r="${r}"/><circle class="so" cx="${v(x)}" cy="${y}" r="${r}"/><text class="st" x="${v(x)}" y="${y + 5}" text-anchor="middle">!</text>`
        : ringed(i) ? dot(v(x), y, r, 'g') + (all ? STAGE_TICK(v(x), y).replace('"tk"', '"tk ink"') : '')
          : s.state === 'done' ? dot(v(x), y, r, 'k') + STAGE_TICK(v(x), y) : `<circle class="em" cx="${v(x)}" cy="${y}" r="${r - 1}"/>`;
  });
  return `<div class="bst${n > 3 ? ' four' : ''}${go ? ' go' : ''}">${svg('stages', 300, 44, thread + big)}<ol class="${cls ? `${cls} ` : ''}bsl">${stageItems(steps)}</ol></div>`;
}

/**
 * 2.113.0, the signs of a message (the owner, 28 Dec 2026: the tick, the caution and the error are beads on a thread too): the pop-ups,
 * the message boxes and the "could not load" card. One colour, the message's own (currentColor), so they read as well as before.
 * Each line is [SVG path, beads, bead width, closed]: the beads are the round dots of a dashed line, evenly spaced from end to end.
 */
const RING = ['M22 3.4a18.6 18.6 0 1 0 .01 0', 34, 2.8, 1];
export const SIGNS = Object.freeze({
  check: [RING, ['M12.8 22.6L19.6 29.4L31.6 15.6', 8, 4]],
  info: [RING, ['M22 20.6V32', 4, 3.8], ['M22 13V13.1', 1, 4.6]],
  mark: [RING, ['M16.4 16.8a5.6 5.6 0 1 1 8.6 4.7q-3 1.7-3 4.6', 7, 3.6], ['M22 32V32.1', 1, 4.6]],
  clock: [RING, ['M22 10.6V22L30.4 26.8', 6, 3.9]],
  stop: [RING, ['M12.8 22H31.2', 6, 3.9]],
  warn: [['M22 4.4L40.6 37.8H3.4Z', 32, 3, 1], ['M22 16V26.2', 4, 3.7], ['M22 32V32.1', 1, 4.6]],
  lock: [['M8.6 19.4H35.4V39.4H8.6Z', 28, 2.9, 1], ['M13.8 15.4V12.6a8.2 8.2 0 0 1 16.4 0V15.4', 10, 2.9], ['M22 27V31.8', 2, 4]],
  send: [['M39.6 4.6L4 17.2L18.6 25.4L26.8 40Z', 32, 3, 1], ['M22.4 21.6L33.6 10.4', 5, 3]],
  hand: [['M14.6 11.4V23.4', 4, 3.9], ['M20.4 6.4V22.6', 5, 3.9], ['M26.2 7.4V22.8', 5, 3.9], ['M32 12.4V23.6', 4, 3.9], ['M7.2 21.4L10.6 27.4L15.4 33.4L22 37.4L28.8 34.8L32 28', 9, 3.9],
    ['M18.4 28.2H26.4', 3, 3.9]],
  nosignal: [['M12.4 38V34', 2, 3.8], ['M20.4 38V26', 4, 3.8], ['M28.4 38V18', 6, 3.8], ['M36.4 38V10', 8, 3.8], ['M5.6 6.6L17.6 18.6', 5, 3.6], ['M17.6 6.6L14.6 9.6', 2, 3.6], ['M8.6 15.6L5.6 18.6', 2, 3.6]],
});
/** The lines of one sign. pathLength counts in beads, so they end on a bead; a dash of (almost) nothing with a round end is one bead. */
const signLines = (name) => SIGNS[name].map(([d, n, w, closed]) => `<path d="${d}" stroke-width="${w}"${n > 1 ? ` pathLength="${closed ? n : n - 1}" stroke-dasharray=".001 .999"` : ''}/>`).join('');
const SIGN_LINE = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
/** A sign in the page, in the colour of its words. cls: an extra class. */
export const beadSign = (name, cls = '') => svg(`bsign${cls ? ' ' + cls : ''}`, 44, 44, `<g ${SIGN_LINE} stroke="currentColor">${signLines(name)}</g>`);
/** The same sign as a picture for CSS (theme.css draws the message boxes with a mask). */
export const signMask = (name) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><g ${SIGN_LINE} stroke="black">${signLines(name)}</g></svg>`)}")`;

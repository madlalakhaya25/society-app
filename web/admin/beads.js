// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The bead work (2.79.0, "Quiet Home and bead cloth", the owner's yes of 24 Dec 2026): ONE shared drawing for every bead detail, so
// they look the same everywhere. Drawn in code, no image files. The same file is in web/member and web/admin (a unit test checks).
// At most one bead detail on a screen, and never on money lists, forms, errors, warnings or a grieving family's screens (the quiet
// Home's candle is its own drawing, the one thing on that screen).
// Colours: the SVG only names them (classes bd-n, bd-b, …, set in theme.css per look); canvas pictures use HEX below.
//   n navy, b blue, s silver-blue, g gold, o orange, c cream, w white

/** The colours of the logo for a picture drawn on a canvas (the WhatsApp pictures are the same in every look). */
export const HEX = { n: '#002F57', b: '#2B70A4', s: '#A7D0ED', g: '#EBB963', o: '#CC842C' };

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
 * The quiet Home's candle: a flame, the candle with a small diamond on it, and its base, all of beads. Positions as on the owner's
 * picture (a bead every 10 across).
 */
export function candleSvg() {
  const flame = [['c'], ['f', 'f'], ['g', 'c', 'g'], ['g', 'c', 'c', 'g'], ['o', 'o', 'o'], ['o', 'o']];
  const body = ['wwwww', 'wwwww', 'ggggg', 'bgwgb', 'gwowg', 'bgwgb', 'ggggg', 'wwwww', 'wwwww', 'wwwww'];
  let out = '';
  flame.forEach((row, y) => row.forEach((c, i) => { out += `<circle class="bd-${c}" cx="${45 - (row.length - 1) * 5 + i * 10}" cy="${5 + y * 9}" r="4.6"/>`; }));
  out += '<circle class="bd-s" cx="45" cy="61" r="2.4"/>';
  body.forEach((row, y) => [...row].forEach((c, i) => { out += `<circle class="bd-${c}" cx="${25 + i * 10}" cy="${70 + y * 9.6}" r="4.6"/>`; }));
  for (let i = 0; i < 9; i += 1) out += `<circle class="bd-o" cx="${5 + i * 10}" cy="166" r="4.6"/>`;
  return svg('candle', 90, 171, out);
}

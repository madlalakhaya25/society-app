// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The bead work (2.79.0, "Quiet Home and bead cloth", the owner's yes of 24 Dec 2026): ONE shared drawing for every bead detail, so
// they look the same everywhere. Drawn in code, no image files. The same file is in web/member and web/admin (a unit test checks).
// House rule (2.80.0, the owner's choice B): bead ICONS (beadIcon) say what a thing is, so they are allowed on tiles and rows.
// DECORATION (cloth, band, mark, own beads, a large icon over a heading) stays one bead detail on a screen. Line icons stay for
// navigation, forms, money lists, errors and warnings. A grieving family's screens (quiet Home, after a death is reported, the
// after-death picture) have the muted candle only: nothing cheerful.
// Colours: the SVG only names them (classes bd-n, bd-b, …, set in theme.css per look); canvas pictures use HEX below.
//   n navy, b blue, s silver-blue, g gold, o orange, c cream, f flame, k green, w white

/** The colours of the logo for a picture drawn on a canvas (the WhatsApp pictures are the same in every look). */
export const HEX = { n: '#002F57', b: '#2B70A4', s: '#A7D0ED', g: '#EBB963', o: '#CC842C', c: '#FFF3D6', f: '#F8DA98', k: '#146C3C', w: '#F4F8FC' };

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

/* ---------- bead icons (2.80.0) ---------- */
// One character is one bead (its colour above), '.' is empty. The owner's designs of 24 Dec 2026.
const grid = (s) => s.split(' ');
export const ICONS = {
  candle: grid('....g.... ...ggg... ..ggfgg.. ..gfcfg.. ..ogfgo.. ...ooo... ....n.... ..bbbbb.. ..bsgsb.. ..bgogb.. ..bsgsb.. ..bbbbb.. nnnnnnnnn'),
  'candle-muted': grid('....g.... ...ggg... ..ggfgg.. ..gfcfg.. ..ggfgg.. ...ggg... ....n.... ..sssss.. ..sssss.. ..ssgss.. ..sssss.. ..sssss.. bbbbbbbbb'),
  'helping-hands': grid('.....o..... ....ogo.... .....o..... ........... n.........g nn.......gg nn.n...g.gg nn.nn.gg.gg nnn.n.g.ggg .nnnn.gggg. ..nnn.ggg.. ..bbb.sss..'),
  heart: grid('.oo...oo. oooo.oooo ooooooooo ooogggooo .ogggggo. ..ogggo.. ...ogo... ....o....'),
  family: grid('......n...... ....nnnnn.... ..nnn...nnn.. nnn.......nnn .b.........b. .b...ggg...b. .b...ggg...b. .b.........b. .b.o.ggg.o.b. .booogggooob. .bbbbbbbbbbb.'),
  coin: grid('...ooooo... ..o.....o.. .o.nnnn..o. o..n...n..o o..n...n..o o..nnnn...o o..n.n....o o..n..n...o .o.n...n.o. ..o.....o.. ...ooooo...'),
  check: grid('...kkkkk... .kkkkkkkkk. .kkkkkkkkk. kkkkkkkkwkk kkkkkkkwwkk kkwkkkwwkkk kkwwkwwkkkk kkkwwwkkkkk .kkkwkkkkk. .kkkkkkkkk. ...kkkkk...'),
  hourglass: grid('nnnnnnnnn .b.....b. .bgggggb. ..bgggb.. ...bgb... ....b.... ...b.b... ..b.o.b.. .b.ooo.b. .booooob. nnnnnnnnn'),
  calendar: grid('..o.....o.. nnonnnnnonn nnnnnnnnnnn b.........b b.s.s.s.s.b b....ggg..b b.s..gog..b b....ggg..b b.s.s.s.s.b b.........b bbbbbbbbbbb'),
  bell: grid('....n.... ...ooo... ..ooooo.. ..ooooo.. ..ooooo.. .ogggggo. .ooooooo. ooooooooo nnnnnnnnn ......... ...nnn...'),
  people: grid('....nnn.... .bb.nnn.bb. .bb.nnn.bb. ........... ....ggg.... .bb.ggg.bb. bbbgggggbbb bbbgggggbbb bbbgggggbbb'),
  person: grid('...nnn... ..nnnnn.. ..nnnnn.. ...nnn... ......... ..bbbbb.. .bbbgbbb. bbbgggbbb bbbbgbbbb'),
  document: grid('nnnnnn... n....nn.. n....nnn. n.sss..n. n......n. n.ssss.n. n......n. n.s..ggg. n....gog. n....ggg. nnnnno.o.'),
  bank: grid('.....n..... ...nnnnn... .nnnngnnnn. nnnnnnnnnnn ........... .b..b.b..b. .b..b.b..b. .b..b.b..b. ........... ooooooooooo nnnnnnnnnnn'),
  chat: grid('.bbbbbbbbb. bb.......bb b.ggggggg.b b.........b b.ggggg...b bb.......bb .bbbbbbbbb. ..bb....... ..b........'),
};
/** An icon's beads: [{ x, y, colour }], with its width and height in beads. */
export function iconBeads(name) {
  const g = ICONS[name], beads = [];
  g.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') beads.push({ x, y, colour: ch }); }));
  return { w: g[0].length, h: g.length, beads };
}
/**
 * One bead icon as SVG; its size comes from the CSS. big: drawn large (over a heading), so each bead has its small light; on a tile
 * the beads are a little fuller and have none, so the shape holds. cls: an extra class.
 */
export function beadIcon(name, { big = false, cls = '' } = {}) {
  const { w, h, beads } = iconBeads(name), r = big ? 4.7 : 5.2;
  const body = beads.map((b) => {
    const x = b.x * 10 + 5, y = b.y * 10 + 5;
    return `<circle class="bd-${b.colour}" cx="${x}" cy="${y}" r="${r}"/>${big ? `<circle class="bd-hl" cx="${x - 1.4}" cy="${y - 1.4}" r="1"/>` : ''}`;
  }).join('');
  return svg(`bico bi-${name}${cls ? ' ' + cls : ''}`, w * 10, h * 10, body);
}
/** The quiet Home's candle: the muted candle, large. It is the only candle and the only bead work on that screen. */
export const candleSvg = () => beadIcon('candle-muted', { big: true, cls: 'candle' });

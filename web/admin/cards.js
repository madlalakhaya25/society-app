// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Pictures admins share on WhatsApp: a death notice, a contribution progress card and (2.61.0) Help to finish progress (1080 x 1350, PNG).
// Drawn on this phone from the details on the screen; nothing is sent to a server.
import { nameCase } from './names.js';
import { rand } from './fmt.js'; // 2.79.0: amounts as in the app ("R8,550"), on every picture
import { beadCount, clothBeads, clothCols, HEX } from './beads.js';

const W = 1080, H = 1350;
const NAVY = '#0B1F45', NAVY2 = '#1B3F7A', GOLD = '#EBB963', GOLD2 = '#EBB963', CREAM = '#F6F0E6', INK = '#1B2B40', MUTED = '#4A5468', WHITE = '#FFFFFF';
const SERIF = 'Georgia, "Noto Serif", "Times New Roman", serif';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

/** 2.20.2: the names on a picture with capitals per word, the same as on the screen and in the WhatsApp text, however typed. */
const named = (d) => ({ ...d, person: nameCase(d.person), member: nameCase(d.member) });
const loadImg = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
/** Text in lines no wider than w. Parts are [text, bold] so a sentence can mix bold and plain words. Returns the y below the last line. */
function flow(g, parts, x, y, w, size, lh, color, family = SANS, align = 'left') {
  const words = [];
  parts.forEach(([t, b]) => String(t).split(/(\s+)/).filter((s) => s !== '').forEach((s) => words.push([s, b])));
  const font = (b) => `${b ? 700 : 400} ${size}px ${family}`;
  const lines = [[]]; let lw = 0;
  for (const [s, b] of words) {
    g.font = font(b); const sw = g.measureText(s).width;
    if (/^\s+$/.test(s)) { if (lines[lines.length - 1].length) { lines[lines.length - 1].push([' ', b, sw]); lw += sw; } continue; }
    if (lw + sw > w && lines[lines.length - 1].length) { const l = lines[lines.length - 1]; while (l.length && l[l.length - 1][0] === ' ') l.pop(); lines.push([]); lw = 0; }
    lines[lines.length - 1].push([s, b, sw]); lw += sw;
  }
  g.fillStyle = color; g.textBaseline = 'alphabetic';
  for (const l of lines) {
    const tw = l.reduce((a, p) => a + p[2], 0);
    let cx = align === 'center' ? x + (w - tw) / 2 : x;
    for (const [s, b, sw] of l) { g.font = font(b); g.fillText(s, cx, y); cx += sw; }
    y += lh;
  }
  return y;
}
function spaced(g, text, x, y, size, color, gap, align = 'left') {
  g.font = `700 ${size}px ${SANS}`; g.fillStyle = color;
  const chars = [...text], widths = chars.map((c) => g.measureText(c).width), tw = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
  let cx = align === 'center' ? x - tw / 2 : x;
  chars.forEach((c, i) => { g.fillText(c, cx, y); cx += widths[i] + gap; });
}
function fit(g, text, weight, family, max, w) { let s = max; do { g.font = `${weight} ${s}px ${family}`; s -= 2; } while (g.measureText(text).width > w && s > 20); return s + 2; }
async function logo(g, x, y, d) {
  const img = await loadImg('logo.jpg');
  g.save(); g.beginPath(); g.arc(x + d / 2, y + d / 2, d / 2 + 6, 0, Math.PI * 2); g.fillStyle = GOLD; g.fill();
  g.beginPath(); g.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2); g.fillStyle = WHITE; g.fill(); g.clip();
  if (img) g.drawImage(img, x, y, d, d);
  g.restore();
}
const canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
export const fmtDay = (d) => { const t = d ? new Date(d) : null; return t && !isNaN(t) ? t.toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; };

/** "the Nombela and Ngcobo families" from the surnames of the member and the person who passed away. */
export function familiesLine(memberName, personName) {
  const last = (n) => String(n || '').trim().split(/\s+/).pop() || '';
  const a = last(memberName), b = last(personName);
  return !a ? '' : !b || a.toLowerCase() === b.toLowerCase() ? `the ${a} family` : `the ${a} and ${b} families`;
}

/**
 * Death notice. d: { society, motto, person, born, died, member, bp, main (the main member passed away), families }.
 * Returns a canvas.
 */
export async function deathNotice(d0) {
  const d = named(d0);
  const c = canvas(), g = c.getContext('2d');
  const bg = g.createRadialGradient(W * 0.3, 0, 100, W * 0.5, H * 0.4, H); bg.addColorStop(0, NAVY2); bg.addColorStop(1, NAVY);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  await logo(g, 76, 62, 104);
  g.fillStyle = WHITE; g.font = `700 ${fit(g, d.society, 700, SERIF, 50, 780)}px ${SERIF}`; g.fillText(d.society, 214, 115);
  if (d.motto) { g.fillStyle = GOLD2; g.font = `italic 600 30px ${SERIF}`; g.fillText(`“${d.motto}”`, 214, 156); }
  const line = g.createLinearGradient(70, 0, W - 70, 0); line.addColorStop(0, 'rgba(235,185,99,0)'); line.addColorStop(0.5, GOLD); line.addColorStop(1, 'rgba(235,185,99,0)');
  g.fillStyle = line; g.fillRect(70, 214, W - 140, 3);
  // The body is drawn twice: once to measure it, then centred in the space below the heading.
  const drawBody = (g, top) => {
    spaced(g, 'DEATH NOTICE', W / 2, top, 28, GOLD, 9, 'center');
    // The name, on one or two lines.
    let y = top + 98; const size = Math.min(96, fit(g, d.person.split(' ').reduce((a, w) => (w.length > a.length ? w : a), ''), 700, SERIF, 96, 900));
    y = flow(g, [[d.person, true]], 90, y, 900, size, size * 1.02, WHITE, SERIF, 'center');
    const dates = d.born ? `${fmtDay(d.born)} – ${fmtDay(d.died)}` : fmtDay(d.died);
    g.font = `500 32px ${SANS}`; g.fillStyle = '#C9D6EA'; g.textAlign = 'center'; g.fillText(dates, W / 2, y - 10);
    g.font = `italic 600 34px ${SERIF}`; g.fillStyle = GOLD2; g.fillText('Lala ngoxolo · Rest in peace', W / 2, y + 44); g.textAlign = 'left';
    // The sentence in a box.
    const bx = 70, by = y + 96, bw = W - 140;
    const parts = d.main
      ? [['With sadness we share that our member ', false], [d.person, true], [' has passed away.', false]]
      : [['With sadness we share that our member ', false], [d.member, true], [' has lost a loved one on the family list, ', false], [d.person, true], ['.', false]];
    g.font = `400 34px ${SANS}`;
    const tmp = document.createElement('canvas').getContext('2d'); const endY = flow(tmp, parts, bx + 48, by + 78, bw - 96, 34, 50, WHITE);
    const bh = endY - by + 6;
    rr(g, bx, by, bw, bh, 26); g.fillStyle = 'rgba(255,255,255,.07)'; g.fill(); g.strokeStyle = 'rgba(235,185,99,.45)'; g.lineWidth = 2; g.stroke();
    flow(g, parts, bx + 48, by + 78, bw - 96, 34, 50, WHITE);
    // Two facts. 2.55.6: the member's name, never their BP number (the picture goes to the group and is shared on).
    const fy = by + bh + 34, fw = (bw - 22) / 2;
    [['PASSED AWAY', fmtDay(d.died)], ['MEMBER', d.main ? d.person : d.member]].forEach(([k, v], i) => {
      const fx = bx + i * (fw + 22);
      rr(g, fx, fy, fw, 126, 22); g.fillStyle = CREAM; g.fill();
      spaced(g, k, fx + 28, fy + 44, 21, '#8A5512', 3);
      g.fillStyle = INK; g.font = `700 ${fit(g, v, 700, SERIF, 44, fw - 56)}px ${SERIF}`; g.fillText(v, fx + 28, fy + 100);
    });
    // Checked by the admins.
    const cy = fy + 126 + 60;
    g.beginPath(); g.arc(bx + 24, cy, 24, 0, Math.PI * 2); g.fillStyle = '#146C3C'; g.fill();
    g.strokeStyle = WHITE; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(bx + 13, cy + 1); g.lineTo(bx + 21, cy + 9); g.lineTo(bx + 36, cy - 7); g.stroke();
    g.font = `400 31px ${SANS}`; g.fillStyle = '#D8E2F0'; g.fillText('The death has been verified and checked by our admins.', bx + 66, cy + 11);
    g.fillStyle = 'rgba(235,185,99,.45)'; g.fillRect(70, cy + 64, W - 140, 2);
    if (d.families) { g.textAlign = 'center'; g.fillStyle = GOLD2; g.font = `italic 700 ${fit(g, `Our thoughts are with ${d.families}.`, 'italic 700', SERIF, 38, W - 140)}px ${SERIF}`; g.fillText(`Our thoughts are with ${d.families}.`, W / 2, cy + 136); g.textAlign = 'left'; }
    return d.families ? cy + 150 : cy + 80;
  };
  const scratch = canvas().getContext('2d');
  const used = drawBody(scratch, 0);
  drawBody(g, Math.max(290, 270 + (H - 270 - used) / 2));
  return c;
}

/** The gold dotted band of the progress pictures (a line of navy dots on gold). */
function band(g, y) {
  const bg2 = g.createLinearGradient(0, 0, W, 0); bg2.addColorStop(0, '#C9822F'); bg2.addColorStop(1, GOLD2); g.fillStyle = bg2; g.fillRect(0, y, W, 18);
  g.fillStyle = NAVY; for (let x = 11; x < W; x += 22) { g.beginPath(); g.arc(x, y + 9, 2.6, 0, Math.PI * 2); g.fill(); }
}
/** The light page with the progress pictures' header: navy with dots, the logo and the society's name, and the gold band under it. */
async function letterhead(g, society) {
  g.fillStyle = '#F2F6FA'; g.fillRect(0, 0, W, H);
  const hg = g.createLinearGradient(0, 0, W, 230); hg.addColorStop(0, '#1F5A93'); hg.addColorStop(1, '#0B2A55');
  g.fillStyle = hg; g.fillRect(0, 0, W, 230);
  g.fillStyle = 'rgba(255,255,255,.08)'; for (let x = 10; x < W; x += 22) for (let yy = 10; yy < 230; yy += 22) { g.beginPath(); g.arc(x, yy, 1.6, 0, Math.PI * 2); g.fill(); }
  band(g, 230);
  await logo(g, 62, 40, 164);
  spaced(g, 'BURIAL SOCIETY', 252, 72, 26, GOLD2, 4);
  const words = String(society).split(' '), half = Math.ceil(words.length / 2);
  g.fillStyle = WHITE; g.font = `800 60px ${SANS}`;
  if (g.measureText(society).width < 760) g.fillText(society, 252, 150); else { g.fillText(words.slice(0, half).join(' '), 252, 134); g.fillText(words.slice(half).join(' '), 252, 196); }
}
/** The motto footer: the gold band, then the navy strip with "Izandla Ziyagezana. Thank you." */
function footer(g, motto) {
  g.fillStyle = '#0B2A55'; g.fillRect(0, H - 96, W, 96); band(g, H - 114); g.fillStyle = '#0B2A55'; g.fillRect(0, H - 96, W, 96);
  g.textAlign = 'center'; g.font = `800 36px ${SANS}`; g.fillStyle = GOLD2; g.fillText(`${motto ? motto + '. ' : ''}Thank you.`, W / 2, H - 36); g.textAlign = 'left';
}
/** "Wednesday 30 December, 20:51" in the phone's own time, as on the contribution picture's due date. */
export function longWhen(v) {
  const dd = new Date(v);
  return `${dd.toLocaleDateString('en-ZA', { weekday: 'long' })} ${dd.getDate()} ${dd.toLocaleDateString('en-ZA', { month: 'long' })}, ${String(dd.getHours()).padStart(2, '0')}:${String(dd.getMinutes()).padStart(2, '0')}`;
}

/** What members are shown: never more than the limit (anything over it is for admins only), and whether it is reached. */
export function progressShown(collected, limit) {
  const l = Number(limit || 0), got = Math.max(0, Number(collected || 0));
  return l > 0 && got >= l ? { amount: l, reached: true } : { amount: got, reached: false };
}

/**
 * The words and beads of the contribution progress picture (pure, so a test can read them). d: { person, collected, limit,
 * each (one contribution: one bead), due (date), site (the member page's address) }. Members see at most the limit; once it is reached the beadwork is full and the
 * picture thanks everyone. Amounts and the late person's name only: never who paid, or how many.
 */
export function progressPictureText(d) {
  const sh = progressShown(d.collected, d.limit), limit = Number(d.limit) || 0, each = Number(d.each) || 0;
  const beads = beadCount(sh.amount, limit, each);
  return { reached: sh.reached, beads,
    title: sh.reached ? 'Together we filled it' : each > 0 ? `Every ${rand(each)} adds a bead` : 'Thank you to everyone who has contributed',
    sub: `For the late ${d.person}`,
    big: rand(sh.amount),
    after: sh.reached ? 'for the family' : 'collected so far',
    note: sh.reached ? 'Thank you to everyone who contributed. If you have not paid yet, please still pay.'
      : `The beadwork is full at ${rand(limit)}. The family receives what is collected, up to ${rand(limit)}.`,
    due: !sh.reached && d.due ? longWhen(d.due) : '',
    how: sh.reached ? [] : ['Type your BP number as the reference when you pay.', 'Then send your proof in the app (Pay) or to an admin.', d.site || ''].filter(Boolean) };
}

/** The bead cloth on a canvas, at (x, y), w wide: beads in the pattern, the rest as empty rings. Returns the y below it. */
function cloth(g, total, filled, x, y, w, maxH) {
  const cols = clothCols(total), rows = Math.ceil(total / cols), cell = Math.min(w / cols, rows ? maxH / rows : w / cols);
  const left = x + (w - cell * cols) / 2, r = cell * 0.43;
  for (const b of clothBeads(total, filled)) {
    const cx = left + (b.col + 0.5) * cell, cy = y + (b.row + 0.5) * cell;
    g.beginPath(); g.arc(cx, cy, b.filled ? r : r - 1.5, 0, Math.PI * 2);
    if (!b.filled) { g.strokeStyle = '#B9C6D3'; g.lineWidth = 2.5; g.stroke(); continue; }
    g.fillStyle = HEX[b.colour]; g.fill();
    g.beginPath(); g.arc(cx - r * 0.3, cy - r * 0.3, r * 0.22, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,.55)'; g.fill();
  }
  return y + rows * cell;
}

/** Contribution progress (1080 x 1350), 2.79.0: the bead cloth. d: { society, motto, id, person, collected, limit, due, each, site }. */
export async function progressCard(d0) {
  const d = named(d0), t = progressPictureText(d);
  const c = canvas(), g = c.getContext('2d');
  g.fillStyle = '#F2F6FA'; g.fillRect(0, 0, W, H);
  g.fillStyle = HEX.n; g.fillRect(0, 0, W, 156);
  band(g, 156);
  await logo(g, 66, 26, 104);
  g.fillStyle = WHITE; g.font = `800 ${fit(g, d.society, 800, SANS, 52, 800)}px ${SANS}`; g.fillText(d.society, 204, 96);
  // Title and who it is for.
  let y = flow(g, [[t.title, true]], 70, 260, W - 140, 56, 62, HEX.n);
  g.font = `400 34px ${SANS}`; g.fillStyle = MUTED; g.fillText(t.sub, 70, y - 8);
  y = cloth(g, t.beads.total, t.beads.filled, 70, y + 22, W - 140, t.how.length ? 400 : 470); // shorter: room for how to pay
  // The amount, with its few words beside it.
  g.font = `800 ${fit(g, t.big, 800, SANS, 120, 560)}px ${SANS}`; g.fillStyle = HEX.n; g.fillText(t.big, 66, y + 132);
  const bw = g.measureText(t.big).width;
  g.font = `400 36px ${SANS}`; g.fillStyle = MUTED; g.fillText(t.after, 66 + bw + 24, y + 132);
  y = flow(g, [[t.note, false]], 70, y + (t.reached ? 210 : 192), W - 140, t.reached ? 40 : 30, t.reached ? 54 : 42, '#33405A');
  if (t.due) {
    rr(g, 70, y - 8, W - 140, 90, 20); g.fillStyle = HEX.n; g.fill();
    g.font = `500 30px ${SANS}`; g.fillStyle = WHITE; g.fillText('Please pay by', 104, y + 48);
    g.textAlign = 'right'; g.fillStyle = GOLD2; g.font = `800 ${fit(g, t.due, 800, SANS, 40, 600)}px ${SANS}`; g.fillText(t.due, W - 104, y + 50); g.textAlign = 'left';
    y += 82;
  }
  t.how.forEach((line, i) => flow(g, [[line, !!d.site && line === d.site]], 70, y + 44 + i * 38, W - 140, 28, 38, '#33405A'));
  footer(g, d.motto);
  return c;
}

/**
 * 2.61.0, Help to finish progress: what the family has toward the limit from what members contributed (collected) and what members
 * gave to help finish (given), the figures adminBoost 'see' returns. Never negative; has is never above the limit (as progressShown:
 * anything over it is for admins only), and missing is what is left of the limit, never below 0.
 *   { collected (at most the limit), given, has, missing, reached }
 */
export function boostShown(collected, given, limit) {
  const num = (v) => Math.max(0, Number(v) || 0), l = num(limit), c = num(collected), g = num(given), both = c + g;
  return { collected: l > 0 ? Math.min(c, l) : c, given: g, has: l > 0 ? Math.min(both, l) : both, missing: l > 0 ? Math.max(0, l - both) : 0, reached: l > 0 && both >= l };
}

/**
 * The words on the Help to finish picture (pure, so a test can read them). d: { id (the contribution), person, collected, given, limit,
 * each (what each member is asked), closesAt, open (members can still give) }. Only amounts and the late person's name: never how many
 * members helped or were asked, and never a promise that the family will get the full amount ("help the family reach R15 000").
 */
export function boostPictureText(d) {
  const sh = boostShown(d.collected, d.given, d.limit), asking = !!d.open && !sh.reached;
  return { sh, asking,
    chip: `Help to finish · ${d.id}`,
    title: sh.reached ? 'Together we reached the full amount' : asking ? `Help the family reach ${rand(d.limit)}` : 'Thank you to everyone who helped',
    sub: `For the family of the late ${d.person}`,
    label: sh.reached ? 'For the family' : 'For the family so far',
    big: rand(sh.has),
    right: sh.reached ? 'The full amount ✓' : `of the ${rand(d.limit)} limit`,
    tiles: [['HELP GIVEN SO FAR', rand(sh.given)], ['STILL MISSING', sh.reached ? 'Nothing' : `about ${rand(sh.missing)}`]],
    until: asking && d.closesAt ? longWhen(d.closesAt) : '',
    cta: asking ? [['Your choice: ', true], ['tap ', false], [`Give ${rand(d.each)}`, true], [' on Home. Still owe a contribution? Pay that first.', false]]
      : [[sh.reached ? 'Help to finish for this family is closed: nothing is missing.' : 'Help to finish for this family is closed.', false]],
    thanks: 'Thank you to everyone who helped.' };
}

/** Help to finish progress (1080 x 1350, the house style of progressCard). d: { society, motto, ...boostPictureText's d }. */
export async function boostProgressCard(d0) {
  const d = named(d0), t = boostPictureText(d), sh = t.sh;
  const c = canvas(), g = c.getContext('2d');
  await letterhead(g, d.society);
  // Chip, title and who it is for.
  g.font = `700 30px ${SANS}`; const cw = Math.min(W - 140, g.measureText(t.chip).width + 52);
  rr(g, 70, 284, cw, 56, 28); g.fillStyle = '#FBEFD9'; g.fill(); g.fillStyle = '#8A5512'; g.fillText(t.chip, 96, 323);
  let y = flow(g, [[t.title, true]], 70, 396, 900, 50, 56, INK);
  g.font = `400 32px ${SANS}`; g.fillStyle = MUTED; g.fillText(t.sub, 70, y - 6);
  // What the family has, and the bar: gold for what members contributed, navy for the help given.
  const by = y + 30;
  rr(g, 70, by, W - 140, 290, 26); g.fillStyle = WHITE; g.fill(); g.strokeStyle = '#D7E1EA'; g.lineWidth = 2; g.stroke();
  g.font = `500 32px ${SANS}`; g.fillStyle = MUTED; g.fillText(t.label, 116, by + 60);
  g.font = `800 ${fit(g, t.big, 800, SANS, 120, 840)}px ${SANS}`; g.fillStyle = INK; g.fillText(t.big, 112, by + 170);
  const bx = 116, bw = W - 232, l = Number(d.limit) || 0, part = (v) => (l > 0 ? Math.max(0, Math.min(1, v / l)) : 0);
  const pc = part(sh.collected), ph = Math.max(0, part(sh.has) - pc);
  rr(g, bx, by + 192, bw, 40, 20); g.fillStyle = '#D8E1EA'; g.fill();
  g.save(); rr(g, bx, by + 192, bw, 40, 20); g.clip();
  if (pc > 0) { const pg = g.createLinearGradient(bx, 0, bx + bw * pc, 0); pg.addColorStop(0, '#C9822F'); pg.addColorStop(1, GOLD2); g.fillStyle = pg; g.fillRect(bx, by + 192, bw * pc, 40); }
  if (ph > 0) { g.fillStyle = '#1F5A93'; g.fillRect(bx + bw * pc, by + 192, Math.max(8, bw * ph), 40); }
  g.restore();
  g.font = `700 28px ${SANS}`; g.fillStyle = INK; g.fillText(t.big, bx, by + 270);
  g.font = `500 28px ${SANS}`; g.fillStyle = MUTED; g.textAlign = 'right'; g.fillText(t.right, bx + bw, by + 270); g.textAlign = 'left';
  // Two facts: the help given (navy, as in the bar) and what is still missing (grey, the empty part of the bar).
  const fy = by + 290 + 26, fw = (W - 140 - 22) / 2;
  t.tiles.forEach(([k, v], i) => {
    const fx = 70 + i * (fw + 22);
    rr(g, fx, fy, fw, 120, 22); g.fillStyle = CREAM; g.fill();
    g.beginPath(); g.arc(fx + 36, fy + 36, 9, 0, Math.PI * 2); g.fillStyle = i ? '#B9C6D3' : '#1F5A93'; g.fill();
    spaced(g, k, fx + 56, fy + 45, 21, '#8A5512', 3);
    g.fillStyle = INK; g.font = `700 ${fit(g, v, 700, SERIF, 46, fw - 56)}px ${SERIF}`; g.fillText(v, fx + 28, fy + 98);
  });
  // Open until (while members can still give).
  let dy = fy + 120 + 26;
  if (t.until) {
    rr(g, 70, dy, W - 140, 90, 20); g.fillStyle = '#0B2A55'; g.fill();
    g.font = `500 28px ${SANS}`; g.fillStyle = WHITE; g.fillText('Open until', 104, dy + 56);
    g.textAlign = 'center'; g.fillStyle = GOLD2; g.font = `800 ${fit(g, t.until, 800, SANS, 40, 560)}px ${SANS}`; g.fillText(t.until, W / 2 + 60, dy + 60); g.textAlign = 'left';
    dy += 90 + 50;
  } else dy += 24;
  y = flow(g, t.cta, 70, dy, W - 140, 30, 42, '#33405A');
  flow(g, [[t.thanks, true]], 70, y + 14, W - 140, 32, 42, INK);
  footer(g, d.motto);
  return c;
}

/** The amount a thank-you picture shows: what the family received, never more than the payout limit (anything over it is for admins). */
export function thanksAmount(paid, limit) {
  const l = Number(limit || 0), p = Number(paid || 0);
  return p > 0 ? (l > 0 ? Math.min(p, l) : p) : l;
}

/**
 * Thank-you to the members after a support payment. d: { society, motto, id, person, amount, first (the first official support
 * payment), from }. Gentle words: "support payment", "in support for the family", thanks for paying and for trying.
 */
export async function thanksCard(d0) {
  const d = named(d0);
  const c = canvas(), g = c.getContext('2d');
  g.fillStyle = '#F2F6FA'; g.fillRect(0, 0, W, H);
  const hg = g.createLinearGradient(0, 0, W, 230); hg.addColorStop(0, '#1F5A93'); hg.addColorStop(1, '#0B2A55');
  g.fillStyle = hg; g.fillRect(0, 0, W, 230);
  g.fillStyle = 'rgba(255,255,255,.08)'; for (let x = 10; x < W; x += 22) for (let yy = 10; yy < 230; yy += 22) { g.beginPath(); g.arc(x, yy, 1.6, 0, Math.PI * 2); g.fill(); }
  const band = (y) => { const bg2 = g.createLinearGradient(0, 0, W, 0); bg2.addColorStop(0, '#C9822F'); bg2.addColorStop(1, GOLD2); g.fillStyle = bg2; g.fillRect(0, y, W, 18); g.fillStyle = NAVY; for (let x = 11; x < W; x += 22) { g.beginPath(); g.arc(x, y + 9, 2.6, 0, Math.PI * 2); g.fill(); } };
  band(230);
  await logo(g, 62, 40, 150);
  spaced(g, 'BURIAL SOCIETY', 252, 72, 26, GOLD2, 4);
  g.fillStyle = WHITE; g.font = `800 ${fit(g, d.society, 800, SANS, 60, 760)}px ${SANS}`; g.fillText(d.society, 252, 150);
  // Chip, headline and who it was for.
  const chip = `${d.first ? 'Our first official support payment' : 'Support payment'}${d.id ? ' · ' + d.id : ''}`;
  g.font = `700 30px ${SANS}`; const cw = Math.min(W - 140, g.measureText(chip).width + 52);
  rr(g, 70, 290, cw, 58, 29); g.fillStyle = '#FBEFD9'; g.fill(); g.fillStyle = '#8A5512'; g.fillText(chip, 96, 330);
  g.font = `800 62px ${SANS}`;
  let y = flow(g, [[`Siyabonga. Thank you, ${d.society} family`, true]], 70, 440, W - 140, 62, 68, INK);
  if (d.person) y = flow(g, [[`Together we stood with the family of the late ${d.person}.`, false]], 70, y + 4, W - 140, 33, 44, MUTED);
  // The amount, with a heart.
  const by = y + 24;
  rr(g, 70, by, W - 140, 186, 26); g.fillStyle = WHITE; g.fill(); g.strokeStyle = '#D7E1EA'; g.lineWidth = 2; g.stroke();
  const hx = 116 + 59, hy = by + 93, hgd = g.createLinearGradient(hx - 59, hy - 59, hx + 59, hy + 59); hgd.addColorStop(0, '#C9822F'); hgd.addColorStop(1, GOLD2);
  g.beginPath(); g.arc(hx, hy, 59, 0, Math.PI * 2); g.fillStyle = hgd; g.fill();
  g.save(); g.translate(hx, hy + 4); g.scale(2.6, 2.6); g.fillStyle = WHITE; g.beginPath();
  g.moveTo(0, 9); g.bezierCurveTo(-7, 4, -11, 0, -11, -4); g.bezierCurveTo(-11, -9, -5, -11, 0, -6); g.bezierCurveTo(5, -11, 11, -9, 11, -4); g.bezierCurveTo(11, 0, 7, 4, 0, 9); g.fill(); g.restore();
  g.fillStyle = INK; g.font = `800 ${fit(g, rand(d.amount), 800, SANS, 96, 600)}px ${SANS}`; g.fillText(rand(d.amount), 270, by + 100);
  g.font = `400 30px ${SANS}`; g.fillStyle = MUTED; g.fillText('in support for the family, from all of us', 270, by + 146);
  // The thank-you.
  y = flow(g, [['This was our ', false], [d.first ? 'first official support payment' : 'support payment', true], [', and it happened because of you. Every contribution counted, and so did every proof sent, every question asked and every effort made to pay on time, even when it was hard.', false]], 70, by + 250, W - 140, 31, 45, '#33405A');
  y = flow(g, [['When one of us loses someone, none of us stands alone. ', false], ['Siyabonga kakhulu.', true]], 70, y + 18, W - 140, 31, 45, '#33405A');
  g.font = `italic 400 30px ${SANS}`; g.fillStyle = MUTED; g.fillText(`From ${d.from || `the ${d.society} admins`}`, 70, Math.min(y + 30, H - 152));
  // Footer.
  band(H - 114); g.fillStyle = '#0B2A55'; g.fillRect(0, H - 96, W, 96);
  g.textAlign = 'center'; g.font = `800 38px ${SANS}`; g.fillStyle = GOLD2; g.fillText(`${d.motto ? d.motto + '. ' : ''}Thank you.`, W / 2, H - 36); g.textAlign = 'left';
  return c;
}

/** Share the picture (WhatsApp from the phone's share sheet), or download it where sharing files is not possible. */
export async function sharePicture(c, name) {
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const file = new File([blob], name + '.png', { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return 'shared'; } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name + '.png'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'downloaded';
}

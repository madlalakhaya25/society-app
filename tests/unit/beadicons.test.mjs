// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.80.0: the bead icons and the bead screens: the drawings, the muted candle for grief, when support is "back", and the words on the
// after-death picture. Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { ICONS, HEX, beadIcon, iconBeads, candleSvg } from '../../web/member/beads.js';
import { backAgain, holdState, BACK_SHOW_DAYS } from '../../web/member/holdtext.js';
import { thanksText } from '../../web/admin/cards.js';

const read = (p) => readFileSync(new URL(`../../web/${p}`, import.meta.url), 'utf8');

test('every icon is a full grid of known beads, drawn without colour codes and hidden from screen readers', () => {
  for (const [name, rows] of Object.entries(ICONS)) {
    assert.strictEqual(new Set(rows.map((r) => r.length)).size, 1, `${name}: rows of one width`);
    for (const b of iconBeads(name).beads) assert.ok(HEX[b.colour], `${name}: ${b.colour}`);
    for (const svg of [beadIcon(name), beadIcon(name, { big: true })]) {
      assert.match(svg, /^<svg class="beadsvg bico bi-[\w-]+" viewBox="0 0 \d+ \d+" aria-hidden="true"/);
      assert.doesNotMatch(svg, /#[0-9A-Fa-f]{6}|style=/);
    }
  }
  const css = read('member/theme.css');
  for (const c of Object.keys(HEX)) assert.match(css, new RegExp(`\\.beadsvg \\.bd-${c}\\{fill:var\\(--bd-${c}\\)\\}`), `bd-${c} follows the look`);
});

test('no shield, and the candle for grief is the muted one', () => {
  for (const f of ['member/index.html', 'member/app.js', 'member/ui.js', 'admin/ui.js', 'admin/index.html']) assert.doesNotMatch(read(f), /i-cover|shield:|i-shield/, f);
  assert.ok(candleSvg().includes('bi-candle-muted'));
  assert.match(read('admin/cards.js'), /beadsOn\(g, 'candle-muted'/);
  assert.match(read('member/app.js'), /joy \? 'hourglass' : 'candle-muted'/);
  assert.match(read('admin/todo.js'), /requests: 'candle-muted'/);
  // The five Home tiles; the quiet Home keeps line icons, so its one candle is the large one.
  const html = read('member/index.html');
  assert.deepStrictEqual([...html.matchAll(/class="tic" aria-hidden="true" data-bead="([\w-]+)"><svg class="i only-quiet">/g)].map((m) => m[1]), ['coin', 'family', 'candle-muted', 'chat', 'person']);
  assert.match(read('member/app.js'), /beadIcon\(e\.dataset\.bead, \{ cls: 'not-quiet' \}\)/);
  assert.match(read('member/style.css'), /body\.quiet #help-band[,{]/, 'no bead band on Help for a grieving family');
});

test('support is "back" for a week after a paid hold’s 72 hours, never while on hold or for a hold the app took back', () => {
  const msOf = (v) => (v ? Date.parse(v) || 0 : 0);
  const at = (s) => Date.parse(`${s}T12:00:00+02:00`);
  const hold = (x = {}) => ({ callId: 'L-0001', since: '2026-12-10T08:00:00Z', until: '2026-12-21T08:00:00Z', endedBy: 'payment', ...x });
  const me = (x) => ({ holds: [hold(x)] });
  // Paid on Monday 21 December: back from Friday 25 December (holdState says the 72 hours until then).
  assert.strictEqual(holdState(me(), [], msOf, at('2026-12-24')).kind, 'gap');
  assert.strictEqual(backAgain(me(), msOf, at('2026-12-24')), '');
  assert.strictEqual(backAgain(me(), msOf, at('2026-12-25')), '2026-12-25');
  assert.strictEqual(backAgain(me(), msOf, at('2026-12-31')), '2026-12-25');
  assert.strictEqual(BACK_SHOW_DAYS, 7);
  assert.strictEqual(backAgain(me(), msOf, at('2027-01-01')), '');
  assert.strictEqual(backAgain(me({ endedBy: 'credit' }), msOf, at('2026-12-26')), '2026-12-25');
  for (const x of [{ void: true }, { endedBy: 'stopped', void: true }, { endedBy: 'not-due' }, { endedBy: '' }]) assert.strictEqual(backAgain(me(x), msOf, at('2026-12-26')), '', JSON.stringify(x));
  assert.strictEqual(backAgain({ ...me(), onHold: { since: '2026-12-26T08:00:00Z' } }, msOf, at('2026-12-26')), '');
  assert.strictEqual(backAgain({}, msOf, at('2026-12-26')), '');
});

test('the after-death picture: calm words, the day when known, never an insurance word', () => {
  const d = { society: 'Sample Society', person: 'Gladys Sample', amount: 14250, paidOn: '2027-01-04T10:00:00Z', first: false, from: '' };
  const t = thanksText(d);
  assert.deepStrictEqual([t.title, t.sub, t.big], ['What we did together', 'For the late Gladys Sample', 'R14,250']);
  assert.match(t.after, /^given to the family on Mon, 4 Jan( 2027)?$/);
  assert.strictEqual(t.note, 'Thank you to everyone who contributed. When one of us loses someone, none of us stands alone.');
  assert.strictEqual(t.from, 'From the Sample Society admins');
  assert.strictEqual(thanksText({ ...d, paidOn: '' }).after, 'given to the family');
  assert.strictEqual(thanksText({ ...d, paidOn: { toMillis: () => Date.parse(d.paidOn) } }).after, t.after);
  assert.match(thanksText({ ...d, first: true }).note, /This was our first official support payment\.$/);
  assert.doesNotMatch(JSON.stringify([t, thanksText({ ...d, first: true })]), /payout|claim|cover|insurance|premium|guarantee|together we filled/i);
});

test('the payment screens say "send it again", never "pay again": a part payment may still owe', () => {
  const app = read('member/app.js'), card = app.slice(app.indexOf('function receiptCard('), app.indexOf('/* ---------- Every payment'));
  assert.ok(card.length > 0);
  assert.doesNotMatch(card, /pay again/);
  assert.match(card, /appliedTxt\(p\)/, 'what is still to pay is kept on a confirmed payment');
  assert.match(app, /newest && freshNews\(newest\) && !\(await grieving\(\)\)/, 'no tick for a grieving family');
});

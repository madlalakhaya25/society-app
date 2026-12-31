// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.80.0: the bead icons and the bead screens: the drawings, the muted candle for grief, when support is "back", and the words on the
// after-death picture. Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { ICONS, HEX, SIGNS, beadIcon, beadSign, signMask, iconBeads, candleSvg } from '../../web/member/beads.js';
import { backAgain, holdState, paymentNews, BACK_SHOW_DAYS } from '../../web/member/holdtext.js';
import { thanksText, familyPaidDay } from '../../web/admin/cards.js';
import { zeroApartHtml } from '../../web/admin/bankfix.js';

const read = (p) => readFileSync(new URL(`../../web/${p}`, import.meta.url), 'utf8');

test('every icon the pages ask for is there, and no other', () => {
  const names = ['candle', 'candle-muted', 'helping-hands', 'heart', 'family', 'coin', 'check', 'hourglass', 'calendar', 'bell', 'people', 'person', 'document', 'bank', 'chat'];
  assert.deepStrictEqual(Object.keys(ICONS), names);
  const asked = [...read('admin/todo.js').match(/const ICON = \{([^}]*)\}/)[1].matchAll(/: '([\w-]+)'/g), ...read('member/index.html').matchAll(/data-bead="([\w-]+)"/g),
    ...['member/app.js', 'admin/todo.js', 'admin/nightcheck.js', 'admin/storage.js'].flatMap((f) => [...read(f).matchAll(/beadIcon\('([\w-]+)'/g)])].map((m) => m[1]);
  assert.ok(asked.length > 15);
  for (const n of asked) assert.ok(ICONS[n], n);
});

test('beads on a thread (2.95.0): small even beads inside the drawing, none touching another, over a soft fill', () => {
  for (const name of Object.keys(ICONS)) {
    const { w, h, fill, beads } = iconBeads(name);
    assert.ok(beads.length >= 25 && beads.length <= 65, `${name}: ${beads.length} beads`);
    beads.forEach((b, i) => {
      assert.ok(HEX[b.colour] && b.r >= 1.4 && b.r <= 2.7, `${name}: ${JSON.stringify(b)}`);
      assert.ok(b.x - b.r >= 0 && b.y - b.r >= 0 && b.x + b.r <= w && b.y + b.r <= h, `${name}: inside the drawing ${JSON.stringify(b)}`);
      for (const o of beads.slice(i + 1)) assert.ok(Math.hypot(b.x - o.x, b.y - o.y) >= b.r + o.r, `${name}: ${b.x},${b.y} and ${o.x},${o.y} touch`);
    });
    assert.ok(beads.filter((b) => b.r < 2).length > beads.length * 0.8, `${name}: only a few larger beads`);
    assert.ok(fill.length > 0, `${name}: a soft fill`);
    for (const f of fill) assert.ok('tcmf'.includes(f.colour) && /^M[-\d. a-zA-Z]+Z$/.test(f.d), `${name}: ${f.d}`);
  }
});

test('the icons are drawn without colour codes, follow the look and are hidden from screen readers', () => {
  for (const name of Object.keys(ICONS)) {
    for (const svg of [beadIcon(name), beadIcon(name, { big: true })]) {
      assert.match(svg, /^<svg class="beadsvg bico bi-[\w-]+" viewBox="0 0 44 44" aria-hidden="true"/);
      assert.doesNotMatch(svg, /#[0-9A-Fa-f]{6}|style=|NaN|undefined/);
    }
  }
  const css = read('member/theme.css');
  for (const c of Object.keys(HEX)) assert.match(css, new RegExp(`\\.beadsvg \\.bd-${c}\\{fill:var\\(--bd-${c}\\)\\}`), `bd-${c} follows the look`);
});

test('no shield, and the candle for grief is the muted one', () => {
  for (const f of ['member/index.html', 'member/app.js', 'member/ui.js', 'admin/ui.js', 'admin/index.html']) assert.doesNotMatch(read(f), /i-cover|shield:|i-shield/, f);
  assert.ok(candleSvg().includes('bi-candle-muted'));
  // Muted: blue and gold only (no navy, no orange, no gold bead on the candle); its flame is a flame, filled soft gold.
  assert.deepStrictEqual([...new Set(iconBeads('candle-muted').beads.map((b) => `${b.colour}${b.r}`))].sort(), ['b1.45', 'g1.45']);
  for (const n of ['candle', 'candle-muted']) assert.ok(iconBeads(n).fill.some((f) => f.colour === 'f'), n);
  assert.match(read('admin/cards.js'), /beadsOn\(g, 'candle-muted'/);
  assert.match(read('member/app.js'), /joy \? 'hourglass' : 'candle-muted'/);
  assert.match(read('admin/todo.js'), /requests: 'candle-muted'/);
  // The five Home tiles; the quiet Home keeps line icons, so its one candle is the large one.
  const html = read('member/index.html');
  assert.deepStrictEqual([...html.matchAll(/class="tic" aria-hidden="true" data-bead="([\w-]+)"><svg class="i only-quiet">/g)].map((m) => m[1]), ['coin', 'family', 'candle-muted', 'chat', 'person']);
  assert.match(read('member/app.js'), /beadIcon\(e\.dataset\.bead, \{ cls: 'not-quiet' \}\)/);
  assert.match(read('member/style.css'), /body\.quiet #help-band[,{]/, 'no bead band on Help for a grieving family');
  assert.match(read('member/app.js'), /grieving\(\)\.then\(\(g\) => band\.classList\.toggle\('hide', g\)\)/);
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
  assert.match(app, /calm = !!newest && await grieving\(\), beads = newest && freshNews\(newest\) && !calm;/, 'no tick for a grieving family');
});

test('"supported again" gives way to a payment being checked or held, or one not accepted or undone this week', () => {
  const msOf = (v) => (v ? Date.parse(v) || 0 : 0), now = Date.parse('2026-12-28T12:00:00Z'), at = '2026-12-26T08:00:00Z', old = '2026-12-10T08:00:00Z';
  assert.strictEqual(paymentNews([], msOf, now), false);
  assert.strictEqual(paymentNews([{ status: 'confirmed', decidedAt: at }, { status: 'rejected', decidedAt: old }, { status: 'undone', undoneAt: old, decidedAt: at }], msOf, now), false);
  for (const p of [{ status: 'to-check' }, { status: 'to-check', held: true }, { status: 'rejected', decidedAt: at }, { status: 'undone', undoneAt: at, decidedAt: old }]) assert.strictEqual(paymentNews([p], msOf, now), true, JSON.stringify(p));
  assert.match(read('member/app.js'), /!paymentNews\(s\.payments, msOf\) && !!backAgain\(ME, msOf\)/);
});

test('Bank vs app says "agree" only when nothing apart and nothing to fix', () => {
  const g = { bank: 100, app: 100 }, money = (c) => `R${c}`;
  const ok = zeroApartHtml(g, 0, money, '<svg/>'), fix = zeroApartHtml(g, 2, money, '');
  assert.match(ok, /<svg\/><h2>Bank and app agree<\/h2>/);
  assert.match(fix, /R0\.00 apart, 2 to fix/);
  assert.match(fix, /Bank <b>R100<\/b> · App <b>R100<\/b>/);
  assert.doesNotMatch(fix, /agree|bgagree|<svg/);
});

test('the picture dates the money by the last part, not by a later change to the contribution', () => {
  const part = (amount, paidAt) => ({ amount, paidAt });
  const c = { paidAt: '2027-02-20T10:00:00Z', partsPaid: 2 };
  assert.deepStrictEqual(familyPaidDay(c, { parts: [part(3000, '2027-01-04T10:00:00Z'), part(11000, '2027-01-11T10:00:00Z')] }), { paidOn: '2027-01-11T10:00:00Z', paidLast: true });
  assert.deepStrictEqual(familyPaidDay(c, { parts: [part(3000, '2027-01-04T10:00:00Z')] }), { paidOn: '2027-01-04T10:00:00Z', paidLast: false });
  assert.deepStrictEqual(familyPaidDay({ paidAt: 'x' }, { paidAt: 'x' }), { paidOn: 'x', paidLast: false });
  assert.strictEqual(familyPaidDay(c, null).paidOn, '', 'paid in parts and the request not read: no day');
  const d = { society: 'Sample Society', amount: 14000, paidOn: '2027-01-11T10:00:00Z', paidLast: true };
  assert.match(thanksText(d).after, /^given to the family, last paid on Mon, 11 Jan( 2027)?$/);
  assert.strictEqual(thanksText({ ...d, paidOn: '' }).after, 'given to the family');
});

test('2.113.0: the message signs are beads on a thread: every sign asked for is there, the beads never touch, and grief keeps the plain line', () => {
  assert.strictEqual(read('member/beads.js'), read('admin/beads.js'));
  for (const [name, lines] of Object.entries(SIGNS)) {
    for (const svg of [beadSign(name), decodeURIComponent(signMask(name))]) assert.doesNotMatch(svg, /NaN|undefined|#[0-9A-Fa-f]{6}/, name);
    assert.match(beadSign(name), /aria-hidden="true".*stroke="currentColor"/);
    for (const [d, n, w] of lines) assert.ok(/^M/.test(d) && n >= 1 && w >= 2.6 && w <= 4.6, `${name}: ${d}`);
  }
  const pops = [...read('admin/popup.js').match(/const ICON = \{([^}]*)\}/)[1].matchAll(/: '([\w-]+)'/g)].map((m) => m[1]);
  const fails = [...read('member/ui.js').match(/FAIL_WORDS = [^]*?\}\);/)[0].matchAll(/: \['([\w-]+)'/g)].map((m) => m[1]);
  const masks = [...read('member/ui.js').match(/SIGN_MASKS = \[([^\]]*)\]/)[1].matchAll(/'([\w-]+)'/g)].map((m) => m[1]);
  assert.ok(pops.length === 6 && fails.length === 5 && masks.length === 6);
  for (const n of [...pops, ...fails, ...masks]) assert.ok(SIGNS[n], n);
  const css = read('member/theme.css'), used = css.split('\n').filter((l) => l.includes('--ib-'));
  assert.ok(used.length === 8);
  for (const l of used) { assert.ok(masks.includes(l.match(/--ib-([a-z]+)/)[1]), l); assert.match(l, /body:not\(\.quiet\).*#v-report \*,#ok-icon\.calm~\*,\.heldmsg/); }
});

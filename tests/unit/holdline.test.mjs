// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.94.0, the timeline of a support hold on a request it stopped (holdline.js, the owner, 26 Dec 2026): its days are the server's own
// (rules.js holdStops and holdWindow, holdtext.js backFrom), and every part stays readable. All names, numbers and dates are made up.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { backFrom } from '../../web/member/holdtext.js';
import { holdLine, holdLineHtml, saDay, GAP_HOURS } from '../../web/admin/holdline.js';
import { deathHold, deathHoldWords, deathHoldHtml } from '../../web/admin/holds.js';

const SA = (s) => Date.parse(s.replace(' ', 'T') + ':00+02:00'), DAY = 864e5;
const ON = SA('2026-12-12 20:21'), PAID = SA('2026-12-16 09:08'), NOW = SA('2026-12-20 10:00');
const line = (since, until, died, o = {}) => holdLine({ since, until, again: o.again || 0 }, died, o.now || NOW);
const esc = (s) => String(s);

test('as drawn: on hold 12 to 16 Dec, the gap to the end of 19 Dec, support back 20 Dec, the death on 14 Dec', () => {
  assert.deepStrictEqual(line(ON, PAID, '2026-12-14'), { state: 'hold', still: false, from: '2026-12-12', ended: '2026-12-16', last: '2026-12-19', next: { kind: 'back', day: '2026-12-20' },
    parts: [{ kind: 'hold', pct: 48.7 }, { kind: 'gap', pct: 40.2 }, { kind: 'back', pct: 11.1 }], mark: 27.8,
    ticks: [{ day: '2026-12-12', at: 0 }, { day: '2026-12-16', at: 48.7 }, { day: '2026-12-20', at: 88.9 }] });
});

test('the same days as the server, whatever the times: which deaths are stopped, the last day, and the day support is back', () => {
  assert.strictEqual(GAP_HOURS, rules.HOLD_GAP_HOURS);
  let n = 0;
  for (const start of ['2026-12-12 00:00', '2026-12-12 20:21', '2026-12-29 23:59', '2027-02-26 12:00']) for (const long of [0, 1, 36e5, 14 * 36e5, DAY, 3.5 * DAY, 9 * DAY, 200 * DAY]) {
    const since = SA(start), until = since + long, member = { holds: [{ callId: 'L-0003', since, until }] }, w = rules.holdWindow(member.holds[0]);
    for (let t = since - 2 * DAY; t < until + 6 * DAY; t += DAY) {
      const died = saDay(t), l = line(since, until, died);
      assert.strictEqual(!!l, rules.holdStops(member, died, NOW).length > 0, `${start} + ${long}: ${died}`);
      assert.strictEqual(!!l, !!rules.holdDates(member, died), 'and the family is sent it on the same days');
      if (!l) continue;
      n++;
      assert.deepStrictEqual([l.from, l.last, l.next.day], [w.from, w.to, backFrom(until)]);
      assert.strictEqual(l.state, died <= saDay(until) ? 'hold' : 'gap', 'the day the hold ended counts as the hold');
    }
  }
  assert.ok(n > 200);
});

test('every part keeps room, the marker is inside its own part, and the dates are in order, for a hold of any length', () => {
  for (const long of [0, 36e5, 5 * 36e5, DAY, 4 * DAY, 20 * DAY, 400 * DAY]) for (let t = ON; t < ON + long + 4 * DAY; t += Math.max(DAY, long / 9)) {
    const l = line(ON, ON + long, saDay(t)); if (!l) continue;
    const [h, g, b] = l.parts.map((p) => p.pct);
    assert.ok(h >= 40 && h <= 60 && g >= 26 && b >= 10 && b <= 14 && Math.abs(h + g + b - 100) < 0.2, `${long}: ${h} ${g} ${b}`);
    assert.ok(l.state === 'hold' ? l.mark >= 1 && l.mark <= h : l.mark >= h && l.mark <= h + g, `${long} ${l.state}: ${l.mark}`);
    assert.strictEqual(new Set(l.ticks.map((x) => x.day)).size, l.ticks.length, 'a day is written once');
    assert.deepStrictEqual(l.ticks.map((x) => x.at), [...l.ticks.map((x) => x.at)].sort((x, y) => x - y));
  }
});

test('still on hold: one part to today, no day support is back', () => {
  const l = line(ON, 0, '2026-12-14');
  assert.deepStrictEqual([l.still, l.state, l.ended, l.last, l.next, l.parts, l.ticks], [true, 'hold', '', '', null, [{ kind: 'hold', pct: 100 }], [{ day: '2026-12-12', at: 0 }, { day: '2026-12-20', at: 100 }]]);
  assert.strictEqual(line(ON, 0, '2026-12-11'), null);
  assert.strictEqual(line(ON, 0, '2026-12-12', { now: ON + 6e4 }).ticks.length, 1, 'put on hold today');
});

test('on hold again before support was back: that day, not a day support came back', () => {
  const l = line(ON, PAID, '2026-12-14', { again: SA('2026-12-18 09:00') });
  assert.deepStrictEqual([l.next, l.parts.map((p) => p.kind), l.last], [{ kind: 'again', day: '2026-12-18' }, ['hold', 'gap', 'again'], '2026-12-19']);
  assert.strictEqual(line(ON, PAID, '2026-12-14', { again: SA('2026-12-21 09:00') }).next.kind, 'back');
});

test('nothing to draw: no start, no date of death, a death the hold did not stop', () => {
  for (const a of [[0, PAID, '2026-12-14'], [ON, PAID, ''], [ON, PAID, '2026-12-20'], [ON, PAID, '2026-12-11']]) assert.strictEqual(line(...a), null);
  assert.strictEqual(holdLine(null, '2026-12-14', NOW), null);
});

test('the markup: one sentence for a screen reader, the words escaped, a name beside every colour', () => {
  const html = holdLineHtml(line(ON, PAID, '2026-12-14'), { label: 'A "label" & more', death: 'Death, 14 Dec', tick: (d) => d.slice(8), rows: [{ kind: 'hold', name: '<b>', text: 'x' }] }, (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'));
  assert.match(html, /role="img" aria-label="A &quot;label&quot; &amp; more"/);
  assert.match(html, /<li><i class="hl-hold"><\/i><span><b>&lt;b><\/b>x<\/span>/);
});

/* ---------- the admin's red box ---------- */

const past = { callId: 'L-0003', since: new Date(ON), until: new Date(PAID) };
const req = (extra = {}) => ({ dateOfDeath: '2026-12-14', receivedAt: new Date(NOW), holdClash: { lines: [], at: new Date(NOW) }, holds: [past], ...extra });
const words = (x) => { const d = deathHold(x, NOW); return d && deathHoldWords(d, NOW); };
const text = (x) => deathHoldHtml(deathHold(x, NOW), x.dateOfDeath, esc, NOW).replace(/<[^>]*>/g, '|');

test('the admin reads which hold, its contribution and its times', () => {
  assert.deepStrictEqual(words(req()), ['Support was on hold on the date of death (L-0003).']);
  assert.deepStrictEqual(words(req({ dateOfDeath: '2026-12-18' })), ['The death was in the 72-hour gap after a hold (L-0003).']);
  const all = text(req());
  for (const w of ['Death, 14 Dec', '12 Dec to 16 Dec, 09:08', 'to the end of 19 Dec', 'from Sun, 20 Dec']) assert.ok(all.includes(w), w);
  const still = text(req({ holds: [{ callId: 'L-0003', since: new Date(ON), now: true }] }));
  assert.match(still, /since 12 Dec, 20:21, still on hold on 20 Dec/);
  assert.doesNotMatch(still, /Support back|gap/);
});

test('two holds that both stop it: the last one drawn, a line for the other; a void hold is nothing', () => {
  const second = { callId: 'L-0004', since: new Date(SA('2026-12-18 09:00')), until: new Date(SA('2026-12-18 15:00')) };
  assert.deepStrictEqual(words(req({ dateOfDeath: '2026-12-18', holds: [second, past] })), ['Support was on hold on the date of death (L-0004).', 'Also stopped by the hold 12 Dec to 16 Dec, 09:08 (L-0003).']);
  assert.match(text(req({ dateOfDeath: '2026-12-18', holds: [second, past] })), /18 Dec, 09:00 to 15:00/);
  assert.strictEqual(words(req({ holds: [{ ...past, void: true }] })), null);
});

test('no times on the request, or no hold stop: the words are shown, not a timeline', () => {
  for (const x of [req({ holds: [] }), req({ holds: undefined }), req({ holdClash: null }), req({ dateOfDeath: '' }), null]) assert.strictEqual(deathHold(x, NOW), null);
});

/* ---------- the member's card ---------- */

test('the member page: navy, calm, no contribution number, and none of the words we do not use', () => {
  const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8'), from = app.indexOf('const holdOf = '), card = app.slice(from, app.indexOf('/** The chosen person as kept', from));
  assert.ok(from > 0 && card.length > 500);
  assert.match(card, /<section class="hbox"><h3>\$\{icon\('mark'\)\}/, 'not the red bar');
  const said = [...card.matchAll(/t\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]);
  assert.ok(said.length >= 20);
  for (const s of said) assert.doesNotMatch(s, /\bcover|claim|payout|guarantee|fraud|L-\d|R\{/i, s);
  assert.match(app, /if \(quietState\(r, Date\.now\(\), msOf\) === 'hold-stop'\) return head \+ holdStopHtml\(r\);/);
});

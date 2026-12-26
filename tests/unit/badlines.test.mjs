// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.93.4, the red box on a support request (To do > Support requests): each stop is said once (the owner, 26 Dec 2026: the same hold
// showed twice, the general line and the server's own). The page's words only: the server's lines, the stored checks and what can be
// approved are as before (2.94.0: the red bar says "This cannot be approved" once, so no line does), so the lines here come from the server's rules. All names, numbers and dates are made up.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { badLines, CLASH_TOP } from '../../web/admin/holds.js';

const SA = (s) => new Date(s.replace(' ', 'T') + ':00+02:00');
const NOW = SA('2026-12-20 10:00').getTime();
const PAST = { callId: 'L-0003', since: SA('2026-12-12 20:21'), until: SA('2026-12-16 09:08') };
const holdsOn = (member, dod) => rules.holdStops(member, dod, NOW);
const CELL = 'Claimant cellphone differs from login cellphone', LATE = 'Reported 95 days after the death (more than 90)';
const NAMES = 'Names on the certificate do not match the family list (see below)';
/** A request as it is reported: the hold lines in the checks, with other checks around them, and in holdClash. */
const reported = (lines) => ({ checks: [LATE, ...lines, CELL].join('; '), holdClash: { lines } });
const texts = (list) => list.map((l) => l.t), kinds = (list) => list.map((l) => l.kind);
const ONE = 'Support was on hold on the date of death, or the hold ended less than 72 hours before the death (L-0003: on hold 12 Dec to 16 Dec 09:08)';

test('one past hold: one line first, with its dates, and the other checks after it in their order', () => {
  const got = badLines(reported(holdsOn({ holds: [PAST] }, '2026-12-18')));
  assert.deepStrictEqual(texts(got), [ONE, LATE, CELL]);
  assert.deepStrictEqual(kinds(got), ['hold', '', '']);
});

test('a hold still on', () => {
  const got = badLines(reported(holdsOn({ onHold: PAST }, '2026-12-14')));
  assert.deepStrictEqual(texts(got), ['Support was on hold on the date of death (L-0003: on hold since 12 Dec 20:21, still on hold)', LATE, CELL]);
});

test('two holds: a line each', () => {
  const lines = holdsOn({ onHold: { callId: 'L-0004', since: SA('2026-12-18 09:00') }, holds: [PAST] }, '2026-12-18');
  assert.strictEqual(lines.length, 2);
  const got = badLines(reported(lines));
  assert.deepStrictEqual(texts(got), ['Support was on hold on the date of death (L-0004: on hold since 18 Dec 09:00, still on hold)', ONE, LATE, CELL]);
  assert.deepStrictEqual(kinds(got), ['hold', 'hold', '', '']);
});

test('the dates come from the checks when the mark has none, and from the mark when it is newer than the checks', () => {
  const past = holdsOn({ holds: [PAST] }, '2026-12-14'), still = holdsOn({ onHold: PAST }, '2026-12-14');
  for (const holdClash of [true, { lines: [] }, { by: 'made up' }]) assert.deepStrictEqual(texts(badLines({ checks: past.join('; '), holdClash })), [ONE]);
  // Reported while on hold, marked again after the payment (a rebuild or restore writes holdClash only): one hold, one line, as it is now.
  assert.deepStrictEqual(texts(badLines({ checks: [...still, CELL].join('; '), holdClash: { lines: past } })), [ONE, CELL]);
  assert.deepStrictEqual(texts(badLines({ checks: CELL, holdClash: { lines: past } })), [ONE, CELL], 'a hold found only after the report');
});

test('the general line only when nothing says which hold', () => {
  for (const x of [{ holdClash: true }, { holdClash: {}, checks: '' }, { holdClash: { lines: ['SUPPORT WAS ON HOLD …'] }, checks: 'SUPPORT WAS ON HOLD …' }]) {
    assert.deepStrictEqual(badLines(x), [{ t: CLASH_TOP, kind: 'hold' }]);
  }
  assert.deepStrictEqual(texts(badLines({ holdClash: true, checks: CELL })), [CLASH_TOP, CELL]);
});

test('no stop: the checks as they were kept, none a stop; no checks: nothing', () => {
  assert.deepStrictEqual(badLines({ checks: `${LATE}; ${CELL}` }), [{ t: LATE, kind: '' }, { t: CELL, kind: '' }]);
  assert.deepStrictEqual(badLines({ checks: '' }), []);
  // A mark taken off again (holdClash null): the old check is not made a stop.
  const [old] = holdsOn({ holds: [PAST] }, '2026-12-14');
  assert.deepStrictEqual(badLines({ checks: old, holdClash: null }), [{ t: old, kind: '' }]);
});

test('order: the hold, the waiting period, the names, then the rest', () => {
  const wait = 'Waiting period: added on 3 Dec 2026 (page)', stops = { waitBlock: { from: '2027-01-02', listed: '2026-12-03' }, nameHold: { why: 'made up' } };
  const all = badLines({ ...reported(holdsOn({ holds: [PAST] }, '2026-12-14')), ...stops }, wait);
  assert.deepStrictEqual(texts(all), [ONE, wait, NAMES, LATE, CELL]);
  assert.deepStrictEqual(kinds(all), ['hold', 'wait', 'names', '', '']);
  const two = badLines({ checks: CELL, ...stops }, wait);
  assert.deepStrictEqual([texts(two), kinds(two)], [[wait, NAMES, CELL], ['wait', 'names', '']]);
  assert.deepStrictEqual(badLines({ nameHold: {}, checks: CELL }), [{ t: NAMES, kind: 'names' }, { t: CELL, kind: '' }]);
});

test('the waiting period is said once: a request reported with that check and then marked (waitBlock)', () => {
  const person = { id: 'p1', name: 'Made Up', role: 'Dependant', addedAt: SA('2026-12-03 10:00') };
  const { warn } = rules.requestReview({ member: { status: 'active', cell: '0820000000' }, person, dod: '2026-12-14', claimantCell: '0820000001', society: { waitFrom: '2026-11-30' }, now: NOW });
  const line = warn.find((w) => w.startsWith('Waiting period: '));
  assert.ok(line && warn.length > 1, warn.join('; '));
  const x = { checks: warn.join('; '), waitBlock: { from: '2027-01-02', listed: '2026-12-03' } }, others = warn.filter((w) => w !== line);
  assert.deepStrictEqual(texts(badLines(x, 'page words')), [line, ...others]);
  // The day was fixed after the report: the mark is newer than the check, so the page's words from the mark show, still once.
  assert.deepStrictEqual(texts(badLines({ ...x, waitBlock: { from: '2026-12-31', listed: '2026-12-01' } }, 'page words')), ['page words', ...others]);
  assert.deepStrictEqual(texts(badLines({ checks: x.checks })), warn, 'not marked: as kept');
});

test('2.94.0: every check the server never lets through is a stop, no other check is; none once it was approved', () => {
  const fam = { id: 'p1', name: 'Made Up', role: 'Dependant', addedAt: SA('2026-10-03 10:00') }, main = { id: 'main', role: 'Main member', name: 'Made Up' };
  const review = (o) => rules.requestReview({ member: { status: 'active', cell: '0820000000', ...o.member }, person: o.person || fam, dod: o.dod || '2026-12-14', claimantCell: '0820000001', society: o.society || {}, now: NOW });
  const cases = {
    listed: { person: { ...fam, addedAt: SA('2026-12-14 08:00') } }, joined: { person: main, member: { joinedAt: SA('2026-12-15 08:00') } }, group: { society: { coverFrom: '2026-12-20' } },
    fee: { society: { regFee: 50 } }, late: { dod: '2026-09-01', person: { ...fam, addedAt: SA('2026-01-03 10:00') } }, fixed: { person: { ...fam, correctedAt: SA('2026-12-16 10:00') } },
    off: { person: { ...fam, offList: [{ removedAt: SA('2026-12-10 08:00'), backAt: SA('2026-12-16 08:00') }] } },
    // The start of the waiting period and the hold have their own mark on the request, so they are left out here.
    left: { member: { leftAt: SA('2026-12-10 08:00'), rejoinedAt: SA('2026-12-16 08:00'), awayOver: [{ leftAt: SA('2026-12-10 08:00'), backAt: SA('2026-12-16 08:00') }] } },
  };
  const seen = new Set();
  for (const [k, o] of Object.entries(cases)) {
    const r = review(o), got = badLines({ checks: r.warn.join('; ') });
    assert.deepStrictEqual(got.filter((l) => l.kind === 'hard').map((l) => l.t).sort(), [...r.stop].sort(), k);
    if (r.stop.length) seen.add(k);
    for (const done of [{ approvedAt: SA('2026-12-15 08:00') }, { callId: 'L-0009' }]) assert.ok(badLines({ checks: r.warn.join('; '), ...done }).every((l) => l.kind === ''), k);
  }
  for (const k of ['listed', 'joined', 'group', 'fee', 'off']) assert.ok(seen.has(k), `${k}: a stop was checked`);
  // The words of the last one, straight from the rules (a member who had left).
  const src = readFileSync(new URL('../../supabase/functions/api/lib/rules.js', import.meta.url), 'utf8');
  assert.match(src, /noNew\(`Date of death is while the member had left \(left on /);
  assert.strictEqual(badLines({ checks: 'Date of death is while the member had left (left on 2026-12-10, came back on 2026-12-16), so it is never supported' })[0].kind, 'hard');
  assert.strictEqual(badLines({ checks: 'Date of death is the day the member left (2026-12-10): check that they had not left yet' })[0].kind, '');
});

test('the card uses it, the line above the buttons does not say the hold again, and the box keeps its padding', () => {
  const read = (p) => readFileSync(new URL(`../../web/admin/${p}`, import.meta.url), 'utf8'), card = read('todoitems.js');
  assert.match(card, /badLines\(x, x\.waitBlock \? waitBlockText\(x\) : ''\)/);
  assert.match(card, /x\.holdClash && st !== 'approved' \? '<p class="msg err lock lockln">Locked: Approved is not possible\. Support was on hold \(see the red box above\)\. The app checks again when you save\.<\/p>'/);
  assert.strictEqual(card.split('<span>This cannot be approved</span>').length, 2, 'said in one place, the red bar');
  // 2.97.0: names that do not match are said by their own box, there on every name hold, so the red bar leaves them out (and is not there when they are the only stop).
  assert.match(card, /bar = stops\.filter\(\(c\) => c\.kind !== 'names'\)/); assert.match(card, /return `\$\{bar\.length \? `<section class="hbox bad">/);
  assert.match(card, /\$\{rejectAskHtml\(x, i\)\}\$\{nameHoldHtml\(x, i\)\}/); assert.match(card, /return clearStop\('bad', 'Names do not match', `<p>It cannot be approved until this is sorted\.<\/p>/);
  assert.match(card, /open && !stops\.length \? '<p class="muted">Two different/, 'with only the names as a stop, the page does not say two admins may approve it');
  assert.match(card, /Two different full admins must approve this one\./, 'a check to look at still needs two admins');
  assert.match(read('style.css'), /\n\.checks\.il\{padding:8px 12px\}/);
});

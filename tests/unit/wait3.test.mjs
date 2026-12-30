// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.115.0 (the owner, 28 December 2026): the waiting period is three calendar months, not 30 days, when it counts from the society's
// wait3From or later. Month ends and leap years, both sides of the date for everyone who waits, nothing changed while it is not set,
// one place that works it out, and the words of both sites. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as w from '../../supabase/functions/api/lib/waiting.js';
import * as r from '../../supabase/functions/api/lib/rules.js';
import { SWAPS, JOIN_WAIT, ALL_WAIT_WORDS, waitPhase, wordsFor, rulesTexts } from '../../web/member/waitwords.js';
import { waitBar } from '../../web/member/memberux.js';
import { alsoRows, changeCard } from '../../web/admin/famchange.js';

const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const ON = '2026-11-30', THREE = '2027-01-01', OLD = { waitFrom: ON }, SOC = { waitFrom: ON, wait3From: THREE };
const at = (day) => new Date(`${day}T10:00:00+02:00`), NOW = at('2027-01-20').getTime();
const p = (day, x = {}) => ({ id: 'd1', name: 'Lwazi Mokoena', role: 'dependent', relationship: 'Sibling', addedAt: at(day), ...x });

test('three calendar months: the same day, or the last day of a month without it, leap years too', () => {
  for (const [from, to] of [['2027-01-05', '2027-04-05'], ['2027-01-01', '2027-04-01'], ['2026-11-30', '2027-02-28'], ['2027-11-30', '2028-02-29'], ['2027-11-29', '2028-02-29'], ['2027-11-28', '2028-02-28'],
    ['2027-01-31', '2027-04-30'], ['2027-03-31', '2027-06-30'], ['2027-08-31', '2027-11-30'], ['2027-10-31', '2028-01-31'], ['2027-12-31', '2028-03-31'], ['2028-02-29', '2028-05-29'], ['2099-11-30', '2100-02-28']])
    assert.strictEqual(w.addMonths(from, 3), to, from);
});

test('the day the wait counts from decides: 30 days before the date, three months on it and after', () => {
  assert.strictEqual(w.supportedFrom(p('2026-12-31'), SOC), '2027-01-30');
  assert.strictEqual(w.supportedFrom(p('2027-01-01'), SOC), '2027-04-01');
  assert.strictEqual(w.supportedFrom(p('2027-01-05'), SOC), '2027-04-05');
  assert.strictEqual(w.supportedFrom(p('2026-11-29'), SOC), '2026-11-29', 'before the waiting period: no wait');
  // The South African day counts: 23:30 on 31 December and 00:30 on 1 January.
  assert.strictEqual(w.supportedFrom(p('x', { addedAt: new Date('2026-12-31T21:30:00Z') }), SOC), '2027-01-30');
  assert.strictEqual(w.supportedFrom(p('x', { addedAt: new Date('2026-12-31T22:30:00Z') }), SOC), '2027-04-01');
  assert.deepStrictEqual([w.waitFor(p('2026-12-31'), SOC, NOW).three, w.waitFor(p('2027-01-01'), SOC, NOW).three, w.waitFor(p('2026-11-01'), SOC, NOW).three], [false, true, false]);
});

test('a death: the day before support is a stop, the day itself is not; the admins read which wait it was', () => {
  assert.strictEqual(w.waitStop(p('2027-01-05'), '2027-04-04', SOC), '2027-04-05');
  assert.strictEqual(w.waitStop(p('2027-01-05'), '2027-04-05', SOC), '');
  assert.strictEqual(w.waitStop(p('2026-12-31'), '2027-02-10', SOC), '', 'already told 30 days');
  const lines = (person, dod, society) => { const x = r.requestReview({ member: { status: 'active', cell: '0820000000' }, person, dod, claimantCell: '0820000001', society }); return [...x.warn, ...(x.stop || [])].join('\n'); };
  assert.match(lines(p('2027-01-05'), '2027-02-20', SOC), /supported from 2027-04-05 \(three months\)/);
  assert.match(lines(p('2026-12-20'), '2027-01-10', SOC), /supported from 2027-01-19 \(30 days\)/);
  assert.doesNotMatch(lines(p('2027-01-05'), '2027-02-20', { waitFrom: null, wait3From: THREE }), /Waiting period/, 'approved before: nothing waits');
});

test('new main members, members who come back with their family, and the next of kin who takes over', () => {
  const joined = (d) => w.mainEntry({ name: 'Zola', surname: 'Mokoena', joinedAt: at(d) });
  assert.deepStrictEqual([w.supportedFrom(joined('2026-12-31'), SOC), w.supportedFrom(joined('2027-01-31'), SOC)], ['2027-01-30', '2027-04-30']);
  const again = w.mainEntry({ joinedAt: at('2026-01-05'), rejoinedAt: at('2027-01-10') });
  assert.strictEqual(w.supportedFrom(again, SOC), '2027-04-10');
  assert.strictEqual(w.supportedFrom(w.mainEntry({ joinedAt: at('2026-01-05'), mainSince: at('2026-12-10') }), SOC), '2027-01-09', 'their own date on the list');
  const [back] = w.markBack([p('2026-10-01')], at('2027-01-10'));
  const f = w.waitFor(back, SOC, NOW);
  assert.deepStrictEqual([f.from, f.back, f.three, f.waiting], ['2027-04-10', '2027-01-10', true, true]);
  const early = w.waitFor(w.markBack([p('2026-10-01')], at('2026-12-20'))[0], SOC, NOW);
  assert.deepStrictEqual([early.from, early.three], ['2027-01-19', false], 'came back before the date: 30 days');
  // Added on 1 January (three months), came back on an earlier day: the later of the two stays.
  assert.strictEqual(w.supportedFrom(p('2027-01-01', { backAt: at('2026-12-20') }), SOC), '2027-04-01');
});

test('asked earlier, the same person on a second list, a newborn, and a baby moved between lists', () => {
  const asked = p('2027-01-04', { askedOn: '2026-12-29' });
  assert.strictEqual(w.supportedFrom(asked, SOC), '2027-04-04', 'not verified: the day added');
  const ok = w.waitFor({ ...asked, askedVerified: true }, SOC, NOW);
  assert.deepStrictEqual([ok.from, ok.three], ['2027-01-28', false], 'verified: 30 days from the day asked');
  assert.strictEqual(w.supportedFrom(p('2027-01-04', { alsoOn: { since: '2026-10-01' } }), SOC), '2027-04-04');
  const baby = { relationship: 'Child', born: '2027-01-02', bornSeen: true };
  assert.strictEqual(w.supportedFrom(p('2027-01-10', baby), SOC), '2027-01-10', 'a parent’s newborn: no wait');
  assert.strictEqual(w.supportedFrom(p('2027-01-10', { ...baby, relationship: 'Grandchild' }), SOC), '2027-04-10');
  assert.strictEqual(w.supportedFrom(p('2027-01-10', { ...baby, alsoOn: { since: '2027-01-03' } }), SOC), '2027-04-10');
  const moved = w.waitFor(p('2027-04-10', { relationship: 'Child', born: '2026-12-01', bornSeen: true, movedFrom: p('2026-12-20', { relationship: 'Grandchild' }) }), SOC, NOW);
  assert.strictEqual(moved.from, '2027-01-19', 'a move never makes support start later');
  assert.strictEqual(w.MAX_NEW, 2); assert.strictEqual(w.FIRST_DAYS, 7);
  assert.strictEqual(w.newThisYear({ family: [p('2026-12-01'), p('2027-01-05', { id: 'd2' }), p('2027-01-06', { id: 'd3' })] }, ON, NOW), 0 + w.newThisYear({ family: [p('2026-12-01'), p('2027-01-05'), p('2027-01-06')] }, w.waitOn(SOC), NOW), 'the limit does not change');
});

test('not set, not a date, or the waiting period off: exactly as before, for every day of a year', () => {
  for (const soc of [OLD, { ...OLD, wait3From: null }, { ...OLD, wait3From: 'soon' }, { ...OLD, wait3From: '2027-02-30' }]) {
    assert.strictEqual(w.threeOn(soc), '');
    for (let d = '2026-11-20'; d < '2027-12-01'; d = w.addDays(d, 1)) {
      const want = d < ON ? d : w.addDays(d, 30);
      assert.strictEqual(w.supportedFrom(p(d), soc), want); assert.strictEqual(w.supportedFrom(p(d), ON), want, 'the start date as text');
      assert.strictEqual(w.waitFor(p(d), soc, NOW).three, false);
    }
    assert.deepStrictEqual([w.waitSay(soc, NOW), r.rulesNow(soc).version, r.rulesNow(soc).isNew], ['30 days', r.RULES_VERSION, r.RULES_NEW]);
  }
  assert.strictEqual(w.supportedFrom(p('2027-01-05'), { wait3From: THREE }), '2027-01-05', 'no waiting period: nobody waits');
  assert.strictEqual(w.supportedFrom(p('2027-01-05'), {}), '2027-01-05'); assert.strictEqual(w.supportedFrom(p('2027-01-05'), null), '2027-01-05');
  assert.strictEqual(w.threeOn({ waitFrom: '2027-02-01', wait3From: THREE }), '2027-02-01', 'never before the waiting period itself');
});

test('one place works it out: the society goes to supportedFrom, waitFor and waitStop, and nobody else adds the days', () => {
  const files = ['supabase/functions/api/lib', 'web/member', 'web/admin'].flatMap((d) => readdirSync(new URL('../../' + d, import.meta.url)).filter((f) => f.endsWith('.js') && f !== 'waiting.js').map((f) => `${d}/${f}`));
  for (const f of files) {
    const src = read(f);
    assert.doesNotMatch(src, /\b(supportedFrom|waitFor|waitStop|waitEnd)\([^\n;]*waitOn\(/, `${f}: pass the society, not waitOn(society)`);
    assert.doesNotMatch(src, /add(Days|Months)\([^\n;]*WAIT_/, `${f}: use waitEnd`);
  }
  for (const s of ['web/member', 'web/admin']) assert.strictEqual(read(`${s}/waiting.js`), read('supabase/functions/api/lib/waiting.js'), `${s}/waiting.js is the server's`);
});

test('the setting: a super admin asks, a second admin approves, today or later, never in code; members never see who set it', () => {
  const src = read('supabase/functions/api/lib/adminsuper.js'), ask = src.slice(src.indexOf('export const adminSetWait3From'), src.indexOf('export async function setWait3From'));
  assert.match(ask, /if \(!admin\.super\) throw/); assert.match(ask, /askFix\(sid, admin, \{ kind: 'wait3From'/); assert.match(ask, /day < now/); assert.match(ask, /was && was <= now/);
  assert.match(src.slice(src.indexOf('export async function setWait3From')), /^[^\n]*\n  const day = wait3Day\(society, wait3From\)/, 'checked again when it is approved');
  assert.match(read('supabase/functions/api/lib/fixes.js'), /TWO_ADMIN_FIXES = [^\n]*'wait3From'/);
  assert.match(read('supabase/functions/api/lib/reads.js'), /const \{ owners, migrators, waitSet, wait3Set,/);
  assert.match(read('web/admin/super.js'), /hint = !cur && SUGGESTED_THREE >= now/, 'the date is only suggested, while it is today or later');
});

test('admins read the rule in force', () => {
  const day = (d) => at(d).getTime();
  assert.deepStrictEqual([w.waitSay(SOC, day('2026-12-28')), w.waitSay(SOC, day('2027-01-01'))], ['30 days (three months from 2027-01-01)', 'three months']);
  assert.match(alsoRows({ alsoOn: { since: '2026-10-01' }, person: {} }, OLD)[0][1], /this listing waits 30 days$/);
  const c = changeCard({ kind: 'correct', bp: 'BP-0001', member: 'Nomsa Mokoena', addedAt: at('2027-01-10'), was: { relationship: 'Child', born: '2027-01-02', bornSeen: true }, person: { name: 'Lwazi Mokoena', relationship: 'Grandchild', born: '2027-01-02', bornSeen: true }, keyedBy: 'Admin: A' }, SOC);
  assert.match(c.rows.find((x) => x[0] === 'Supported from')[1], /10 Apr/);
  assert.strictEqual(waitBar(w.waitFor(p('2027-01-05'), SOC, NOW), '2027-01-20').left, 75);
});

/* ---------- the words on the member page ---------- */
const html = read('web/member/index.html'), LANGS = ['zu', 'xh', 'st', 'tn'];
const dicts = Object.fromEntries(await Promise.all(LANGS.map(async (c) => [c, (await import(`../../web/member/lang/${c}.js`)).default])));

test('every text that is swapped is on the page once, and no other text on it says 30 days about the wait', () => {
  const left = SWAPS.reduce((s, x) => { assert.strictEqual(html.split(`>${x.was}<`).length, 2, x.was); return s.replace(x.was, ''); }, html);
  assert.doesNotMatch(left, /30 days/);
  assert.deepStrictEqual([waitPhase('', '2027-01-01'), waitPhase(THREE, '2026-12-31'), waitPhase(THREE, THREE)], ['', 'soon', 'on']);
  for (const x of SWAPS) {
    assert.strictEqual(wordsFor(x, ''), '', 'no date set: the page as it is');
    assert.match(wordsFor(x, 'on'), /three months/i);
    if (wordsFor(x, 'soon')) assert.match(wordsFor(x, 'soon'), /30 days[\s\S]*\{date\}[\s\S]*three months/, 'before the date: both');
  }
  // 2.122.0: Join has its own line (joinlink.test.mjs); without the society's figures it says only that there is a wait, never how long.
  assert.match(html, /id="jn-wait">There is a waiting period[^<]*You pay contributions while you wait\.</);
  assert.match(JOIN_WAIT.none, /30 days/); assert.match(JOIN_WAIT.soon, /30 days[\s\S]*\{date\}: three months/);
  for (const k of ['on', 'day']) { assert.match(JOIN_WAIT[k], /three months/); assert.doesNotMatch(JOIN_WAIT[k], /30 days/); }
  for (const t of ALL_WAIT_WORDS) assert.doesNotMatch(t, /\b(cover|covered|claim|insurance|insured|policy|premium|payout|guaranteed)\b/i);
  assert.match(read('web/member/sw.js'), /'waitwords\.js'/);
});

for (const c of LANGS) test(`${c}: the texts with three months are translated and keep their values and numbers`, () => {
  const slots = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const en of ALL_WAIT_WORDS) {
    const x = dicts[c][en];
    assert.ok(x, en); assert.strictEqual(slots(x), slots(en), en);
    for (const n of en.match(/\d+/g) || []) assert.match(x, new RegExp(`(^|\\D)${n}(\\D|$)`), `${n}: ${en}`);
  }
});

test('the rules with three months are a version of their own, asked for only when a super admin says so', () => {
  assert.ok(w.RULES_THREE > r.RULES_VERSION); assert.strictEqual(w.RULES_BEFORE_THREE, r.RULES_VERSION);
  const box = html.slice(html.indexOf('<div id="rules-box"'), html.indexOf('<h2 class="sech">Your privacy</h2>'));
  const texts = rulesTexts([...box.matchAll(/>([^<>]+)</g)].map((m) => m[1].replace(/\s+/g, ' ').trim()).filter((t) => /[A-Za-z]{2}/.test(t)));
  const hash = createHash('sha256').update(JSON.stringify([texts, ...LANGS.map((c) => texts.map((t) => dicts[c][t] || ''))])).digest('hex').slice(0, 16);
  assert.strictEqual(hash, r.RULES_THREE_HASH, `The rules box with three months changed. Once members have accepted it, it needs a new version; before that, set RULES_THREE_HASH to '${hash}'.`);
  assert.strictEqual(r.rulesNow(SOC).version, w.RULES_THREE); assert.match(r.rulesNow(SOC).isNew, /three months[\s\S]*2027-01-01/);
  const m = { popia: { version: '1' }, rules: { version: r.RULES_VERSION } }, soc = { ...SOC, popiaVersion: '1', rulesVersion: r.RULES_VERSION };
  assert.ok(r.popiaOk(m, soc), 'setting the date asks nobody again');
  assert.strictEqual(r.rulesSeen(w.RULES_THREE, soc), w.RULES_THREE, 'who accepts now is recorded against what they read');
  const asked = { ...soc, rulesVersion: w.RULES_THREE };
  assert.ok(!r.popiaOk(m, asked)); assert.strictEqual(r.rulesSeen(r.RULES_VERSION, asked), 'old');
  // The date taken back before it came: the page shows the older rules again, and nobody is locked out.
  const cleared = { ...asked, wait3From: null };
  assert.ok(r.popiaOk(m, cleared)); assert.strictEqual(r.rulesSeen(r.RULES_VERSION, cleared), r.RULES_VERSION);
});

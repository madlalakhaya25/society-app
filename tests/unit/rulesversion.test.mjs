// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The rules box members accept ("Our updated rules" on the privacy and rules screen) and its version (rules.RULES_VERSION).
// 2.27.0: the box gained the 30-day waiting period. 2.28.0: the box the owner checked on 19 December 2026 (holds, the 72-hour gap,
// the waiting period line by line; no final notice, removal or 24 months), a guard so the box cannot change without a new version,
// and members are recorded against the version the page showed them. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { JOIN_WAIT } from '../../web/member/waitwords.js';
import * as r from '../../supabase/functions/api/lib/rules.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const html = read('../../web/member/index.html');
const app = read('../../web/member/app.js');
const more = read('../../web/admin/more.js');
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const boxHtml = html.slice(html.indexOf('<div id="rules-box"'), html.indexOf('<h2 class="sech">Your privacy</h2>'));
const rulesBox = norm(boxHtml);
/** Every text in the box, in order (the heading, the "From …" line and the rules). */
const boxTexts = [...boxHtml.matchAll(/>([^<>]+)</g)].map((m) => norm(m[1])).filter((t) => /[A-Za-z]{2}/.test(t));
const LINES = [...boxHtml.matchAll(/<li>([^<]+)<\/li>/g)].map((m) => norm(m[1]));
const LANGS = ['zu', 'xh', 'st', 'tn'];
const dicts = Object.fromEntries(await Promise.all(LANGS.map(async (c) => [c, (await import(`../../web/member/lang/${c}.js`)).default])));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "2026-12-19" as the box writes it: "19 December 2026". */
const longDate = (d) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

/**
 * The hash of the box: its English text and every translation of it. When this test fails, the box changed: add a new version
 * (today's date) at the end of rules.RULES_VERSIONS, set data-version on the box and the "From …" date to it, and set
 * rules.RULES_HASH to the new hash. Never change the hash of a version members may already have accepted.
 */
const boxHash = () => createHash('sha256').update(JSON.stringify([boxTexts, ...LANGS.map((c) => boxTexts.map((t) => dicts[c][t] || ''))])).digest('hex').slice(0, 16);
/** The boxes members have been shown, by version (the 2026-12-17 box is from 2.27.0). */
const EARLIER = { '2026-12-17': 'bacf1c70a41e3e86' };

// The rules box as the owner decided it on 19 December 2026 (fact-checked against the code).
const BOX = [
  'Busizwe Phuthuma is a community bereavement support group. It does not sell insurance and does not promise an amount.',
  'When a death is approved, every fully active member pays R75 within 5 days. The family receives what is collected, up to R15,000.',
  'Money left over after the family stays in the group’s bank account and is recorded.',
  'After every death, you are told how much was collected and how much the family received.',
  'If a contribution is not paid within 5 days, your family’s support goes on hold until you pay it.',
  'We cannot support a death that happens while you are on hold, or before support is back after your hold ends.',
  'Your hold ends once an admin has checked your payment. The gap is counted from the day your payment reaches the app: support is back after 72 hours, from the next day. If it reaches us on a Monday, support is back from Friday.',
  'New people on your family list are supported 30 days after the day they are added. This is the same for every cause of death. There is no exception for accidents.',
  'A new member is supported 30 days after joining, once an admin has confirmed the joining fee. Someone who comes back after leaving is supported 30 days after they come back.',
  'If the same person is added to another member’s family list, that new listing waits 30 days from its own date.',
  'After your first family list, you can add at most 2 new people in any 12 months. To add more, please speak to an admin.',
  'Your own baby, added within 60 days of birth with the birth certificate, is supported straight away.',
  'This applies from 30 November 2026. People who joined or were added before then do not wait.',
];
const NEW_LINE = 'New: the waiting period, holds and the 72-hour gap are now in the rules.';
// 2.33.0: the questions are only in Help (no longer on the signed-out front page), each one folded.
const FAQ = '<details class="small"><summary>When does support start?</summary><p>30 days after you join, once an admin has confirmed your joining fee. People on your family list are supported 30 days after they are added. Your own baby, added within 60 days of birth with the birth certificate, does not wait.</p></details>';

test('the rules version is the newest date, and the box, its data-version and its "From" line agree', () => {
  assert.strictEqual(r.RULES_VERSION, '2026-12-19');
  assert.strictEqual(r.RULES_VERSIONS[r.RULES_VERSIONS.length - 1], r.RULES_VERSION);
  assert.deepStrictEqual([...r.RULES_VERSIONS].sort(), r.RULES_VERSIONS, 'oldest first');
  for (const v of r.RULES_VERSIONS) assert.match(v, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(boxHtml, new RegExp(`<div id="rules-box" class="hide" data-version="${r.RULES_VERSION}">`));
  assert.ok(rulesBox.includes(`<p>From ${longDate(r.RULES_VERSION)}. The full rules are shared in the members’ WhatsApp group, and an admin can send you a copy.</p>`));
  assert.strictEqual(longDate(r.RULES_VERSION), '19 December 2026');
});

test('guard: the rules box (English and every translation) cannot change without a new RULES_VERSION', () => {
  const now = boxHash();
  assert.strictEqual(now, r.RULES_HASH, `The rules box changed. Add a new date to rules.RULES_VERSIONS (and data-version and "From …" on the box), then set RULES_HASH to '${now}'.`);
  for (const [v, h] of Object.entries(EARLIER)) {
    assert.ok(v < r.RULES_VERSION, `${v} is older than the box now`);
    assert.notStrictEqual(h, now, `the box is the same as the ${v} box: it needs no new version`);
  }
});

test('the rules box has exactly the 13 checked lines, and nothing about removal, a final notice or 24 months', () => {
  assert.deepStrictEqual(LINES, BOX);
  assert.doesNotMatch(rulesBox, /removal|removed|final notice|24 months|run the group/i);
  for (const w of ['cover', 'covered', 'insured', 'claim', 'premium', 'payout', 'guaranteed', 'fraud']) assert.doesNotMatch(rulesBox, new RegExp(`\\b${w}\\b`, 'i'), w);
  assert.ok(rulesBox.includes(longDate(r.RULES_WAIT_FROM)), 'the box names the day the waiting period applies from');
  assert.strictEqual(r.RULES_WAIT_FROM, '2026-11-30');
});

test('the old lines and their translations are gone', () => {
  for (const old of ['If a contribution is not paid, you get a reminder, then a final notice, then removal. If your family was helped, keep contributing for 24 months.',
    'Money left over after the family stays in the group’s bank account, is used to run the group, and is recorded.',
    'From 27 November 2026. The full rules are shared in the members’ WhatsApp group, and an admin can send you a copy.']) {
    assert.ok(!html.includes(old));
    for (const c of LANGS) assert.strictEqual(dicts[c][old], undefined, `${c}: "${old.slice(0, 40)}" is no longer used`);
  }
});

test('other member text agrees with the box: no removal or final notice; support starts after 30 days', () => {
  assert.doesNotMatch(html + app, /final notice|then removal|24 months/i);
  assert.strictEqual(html.split(FAQ).length - 1, 1, 'Help says it, once');
  assert.ok(html.includes('<b>Support starts after 30 days</b>'), 'the join steps (beads that fill, 2.79.0)');
  // 2.122.0: Join's line comes from waitwords.js once the society's figures are read (joinlink.test.mjs).
  assert.strictEqual(JOIN_WAIT.none, 'Support starts 30 days after you join. People you add to your family list are supported 30 days after they are added.', 'the rules on the Join screen');
  assert.ok(html.includes('<details class="small"><summary>What if I miss a contribution?</summary><p>Your family\'s support is on hold until everything late is paid and checked. Support is back the day after the 72 hours end, counted from when your payment reaches us. If it reaches us on a Monday, support is back from Friday. An admin may send you a reminder first, but please do not wait for it.</p></details>'));
  // 2.33.0: the family receives up to R15,000 (it said "up to the most shown above", which Help never showed).
  assert.ok(html.includes('<p>What the members contribute for that death, up to R15,000. After every death you are told how much was collected and how much the family received.</p>'));
  assert.ok(!html.includes('up to the most shown above'));
  assert.ok(!/no waiting period|cover starts/i.test(html + app));
});

test('the re-ask screen says in one line what is new, only for the rules it was written for', () => {
  assert.ok(html.includes(`<p class="msg ntc hide" id="rules-new" data-for="${r.RULES_VERSION}">${NEW_LINE}</p>`));
  assert.match(app, /function rulesChanged\(\) \{[^\n]*v < rulesShown\(\) && \$\('rules-new'\)\.dataset\.for === rulesShown\(\)/);
});

test('admins: what is new comes with the version (no date written into the admin page)', () => {
  assert.ok(!more.includes("'2026-12-17'"), 'the old hard-coded "New in these rules" is gone');
  assert.match(more, /r\.latestNew/);
  assert.ok(r.RULES_NEW.length > 40 && /waiting period/.test(r.RULES_NEW) && /72-hour gap/.test(r.RULES_NEW));
});

for (const code of LANGS) {
  test(`${code}: every line of the box and the "New" line is translated and keeps its numbers (72, 2, 30, 60, 2026, …) and Friday`, () => {
    const d = dicts[code];
    for (const en of [...boxTexts, NEW_LINE]) {
      assert.ok(d[en] && String(d[en]).trim(), `${code}: "${en.slice(0, 40)}" is translated`);
      for (const n of en.match(/\d[\d,]*/g) || []) assert.match(d[en], new RegExp(`(^|[^\\d])${n.replace(',', '\\,')}([^\\d]|$)`), `${code}: ${n} in "${en.slice(0, 40)}"`);
    }
    const hold = BOX[6];
    for (const n of ['72']) assert.match(d[hold], new RegExp(n));
    assert.match(d[BOX[10]], /(^|[^\d])2([^\d]|$)/, 'at most 2 new people');
    assert.match(d[hold], { zu: /ngoLwesihlanu/, xh: /ngoLwesihlanu/, st: /Labohlano/, tn: /Labotlhano/ }[code], 'Friday, as in 2.24.0');
    for (const [en, ns] of [[BOX[7], ['30']], [BOX[11], ['60']], [BOX[12], ['30', '2026']]]) for (const n of ns) assert.match(d[en], new RegExp(n));
    assert.ok(!d['Once your joining fee is confirmed by an admin.'], 'the old answer is not kept');
  });
}

test('a member who accepted the old rules is asked again once the new version is saved, and not before', () => {
  const member = { status: 'active', popia: { version: '2026-11-20' }, rules: { version: '2026-11-27' } };
  const before = { popiaVersion: '2026-11-20', rulesVersion: '2026-11-27' };
  assert.ok(r.popiaOk(member, before), 'nothing changes until a super admin saves the new version');
  const after = { ...before, rulesVersion: r.RULES_VERSION };
  assert.ok(!r.popiaOk(member, after), 'asked again');
  assert.ok(r.popiaOk({ ...member, rules: { version: r.RULES_VERSION } }, after), 'accepted the new rules');
});

test('a member is recorded against the rules the page showed them, not the older ones the society still asks for', () => {
  const soc = { popiaVersion: '2026-11-20', rulesVersion: '2026-11-27' };
  assert.strictEqual(r.rulesSeen(r.RULES_VERSION, soc), r.RULES_VERSION, 'before the super admin asks everyone: the version the page shows');
  assert.strictEqual(r.rulesSeen('2026-12-17', soc), '2026-12-17', 'a page with the 2026-12-17 box');
  assert.strictEqual(r.rulesSeen(r.RULES_VERSION, { ...soc, rulesVersion: r.RULES_VERSION }), r.RULES_VERSION);
  assert.strictEqual(r.rulesSeen(undefined, soc), '2026-11-27', 'a page from before 2.28.0 sends none: as before');
  assert.strictEqual(r.rulesSeen('2099-01-01', soc), '2026-11-27', 'a version the member page never showed is not recorded');
  assert.strictEqual(r.rulesSeen('nonsense', soc), '2026-11-27');
  assert.strictEqual(r.rulesSeen('2026-11-27', { ...soc, rulesVersion: r.RULES_VERSION }), 'old', 'a page left open with older rules: open it again');
  assert.strictEqual(r.rulesSeen(r.RULES_VERSION, { popiaVersion: '1' }), null, 'no rules asked for: none recorded');
  // Recorded against the newer rules, the member has accepted what the society asks for now, and is not asked again when the
  // super admin saves the version they read.
  const m = { status: 'active', popia: { version: '2026-11-20' }, rules: { version: r.rulesSeen(r.RULES_VERSION, soc) } };
  assert.ok(r.popiaOk(m, soc));
  assert.ok(r.popiaOk(m, { ...soc, rulesVersion: r.RULES_VERSION }));
  assert.ok(!r.popiaOk({ ...m, rules: { version: '2026-12-17' } }, { ...soc, rulesVersion: r.RULES_VERSION }), 'older rules: asked again');
  assert.ok(!r.rulesAccepted({ rules: { version: '9' } }, soc), 'only a real version counts');
  assert.ok(r.rulesAccepted({}, { rulesVersion: null }));
});

test('the server says what is still to accept: the rules, the privacy notice, or both', () => {
  const src = read('../../supabase/functions/api/lib/member.js');
  const load = src.slice(src.indexOf('async function load('), src.indexOf('/** Next number in a series'));
  for (const m of ['Please accept the updated rules first.', 'Please accept the updated rules and the privacy notice first.', 'Please accept the privacy notice first.']) assert.ok(load.includes(`fail('${m}')`), m);
  assert.match(src, /const seen = rules\.rulesSeen\(req\.data\?\.rulesVersion, society\);/, 'acceptPopia records the version the page showed');
  assert.ok(app.includes('rulesVersion: rulesShown()'), 'the page sends the version it shows');
});

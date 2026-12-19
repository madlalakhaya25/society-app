// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.27.0: the rules members accept include the 30-day waiting period (agreed on 30 November 2026), and the wrong "support starts
// once your joining fee is confirmed" text is gone. A new rules version (rules.RULES_VERSION) asks every member to accept again,
// but only once a super admin saves it on the society. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import * as r from '../../supabase/functions/api/lib/rules.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const html = read('../../web/member/index.html');
const app = read('../../web/member/app.js');
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const rulesBox = norm(html.slice(html.indexOf('<div id="rules-box"'), html.indexOf('<h2 class="sech">Your privacy</h2>')));
const LINE = 'New people on your family list are supported 30 days after they are added, and a new member 30 days after joining. Your own baby, added within 60 days of birth with the birth certificate, is supported straight away. This applies from 30 November 2026; people added before then do not wait.';
const FAQ = '<p><b>When does support start?</b><br>30 days after you join, once an admin has confirmed your joining fee. People on your family list are supported 30 days after they are added. Your own baby, added within 60 days of birth with the birth certificate, does not wait.</p>';

test('the rules version is new and is a date', () => {
  assert.strictEqual(r.RULES_VERSION, '2026-12-19'); // 2.27.2: extra time and the hold (rulesbox.test.mjs)
  assert.ok(r.RULES_VERSION > '2026-12-17', 'newer than the 2.27.0 rules box, so every member is asked again once it is saved');
});

test('a member who accepted the old rules is asked again once the new version is saved, and not before', () => {
  const member = { status: 'active', popia: { version: '2026-11-20' }, rules: { version: '2026-11-27' } };
  const before = { popiaVersion: '2026-11-20', rulesVersion: '2026-11-27' };
  assert.ok(r.popiaOk(member, before), 'nothing changes until a super admin saves the new version');
  const after = { ...before, rulesVersion: r.RULES_VERSION };
  assert.ok(!r.popiaOk(member, after), 'asked again');
  assert.ok(r.popiaOk({ ...member, rules: { version: r.RULES_VERSION } }, after), 'accepted the new rules');
});

test('the rules box has the waiting-period line, in the same style as the other rules', () => {
  assert.ok(rulesBox.includes(`<li>${LINE}</li>`), 'the waiting period is one plain line in the list of rules');
  assert.match(rulesBox, /From 27 November 2026\./);
  for (const w of ['cover', 'covered', 'insurance', 'insured', 'claim', 'premium']) assert.ok(!new RegExp(`\\b${w}\\b`, 'i').test(LINE), w);
});

test('the old "support starts once your joining fee is confirmed" answers are gone, on the front page and in Help', () => {
  assert.ok(!html.includes('Once your joining fee is confirmed by an admin.'));
  assert.strictEqual(html.split(FAQ).length - 1, 2, 'the front page and Help say the same');
  assert.ok(html.includes('<li><i></i>Support starts after 30 days</li>'), 'the join steps');
  assert.ok(html.includes('<li>Support starts 30 days after you join. People you add to your family list are supported 30 days after they are added.</li>'), 'the rules on the Join screen');
  assert.ok(!/no waiting period|cover starts/i.test(html + app));
  assert.ok(!app.includes("t('Support starts when an admin confirms your joining fee. Open your account to pay it and add your family.')"));
  assert.ok(app.includes("t('Support starts {days} days after you join, once an admin confirms your joining fee. People you add to your family list are supported {days} days after they are added. Open your account to pay the fee and add your family.', { days: WAIT_DAYS })"));
});

for (const code of ['zu', 'xh', 'st', 'tn']) {
  test(`${code}: the new waiting-period lines keep the numbers (30 days, 60 days, 30 November 2026)`, async () => {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    const faq = FAQ.replace(/^.*<br>/, '').replace('</p>', '');
    for (const en of [LINE, faq]) {
      assert.ok(d[en], `${code}: "${en.slice(0, 40)}" is translated`);
      assert.match(d[en], /30/);
      assert.match(d[en], /60/);
    }
    assert.match(d[LINE], /2026/, 'the day the rule was agreed');
    assert.ok(!d['Once your joining fee is confirmed by an admin.'], 'the old answer is not kept');
  });
}

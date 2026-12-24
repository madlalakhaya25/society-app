// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.59.3: every member text that says when support is back after a hold says the check too. The hold stays until everything late is
// paid AND an admin has checked it (member.onHold ends only when a payment is confirmed); the 72 hours count from when the payment
// reached the app (rules.holdEndAt), and support is back the day after they end (holdtext.backFrom). "72 hours after you pay" alone
// was wrong twice over: it left out the check and the day after.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { remindMsg } from '../../web/admin/remindmsg.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const app = read('../../web/member/app.js'), html = read('../../web/member/index.html');
const LANGS = ['zu', 'xh', 'st', 'tn'];
const FRIDAY = { zu: /ngoLwesihlanu/, xh: /ngoLwesihlanu/, st: /Labohlano/, tn: /Labotlhano/ };

// What the member page says about a hold that is not over (the 'gap' line, "Thank you for paying…", is after the check).
const holdLines = [...app.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1])
  .filter((s) => /on hold/.test(s) && /72|is back/.test(s) && !/^Thank you for paying/.test(s));

test('the member page: every line about when support is back while on hold says it is checked', () => {
  assert.ok(holdLines.length >= 5, `found ${holdLines.length}`);
  for (const s of holdLines) assert.match(s, /checked/, s);
  assert.doesNotMatch(app, /on hold until you pay\b/, 'not "until you pay" alone');
  assert.doesNotMatch(app + html, /for 72 hours after the payment reaches us|back the day after the 72 hours end: paid on Monday/);
  const faq = html.match(/<summary>What if I miss a contribution\?<\/summary><p>([^<]*)<\/p>/)[1];
  assert.match(faq, /until everything late is paid and checked\. Support is back the day after the 72 hours end, counted from when your payment reaches us\./);
});

// 2.59.3: the owner kept the pay-by day and the pay-ahead tip. 2.78.0 (the owner, 24 Dec 2026): the tip is dropped for a member on hold
// only (what is late comes first); a member not on hold still gets it.
test('the WhatsApp reminder: on hold, back once everything late is paid and checked, the day after the 72 hours; pay-by kept, no pay-ahead tip', () => {
  const c = { id: 'L-0007', person: 'made up', amount: 75, due: new Date(Date.now() + 2 * 864e5) };
  const m = remindMsg({ name: 'Made Up Society' }, c, { n: 'thandi', bp: 'BP-0001', hold: true }, [c]);
  assert.ok(m.includes('Once everything late is paid and checked, it is back the day after the 72 hours end, counted from when your payment reaches us.'), m);
  assert.ok(/Please pay by /.test(m), 'the owner kept the pay-by day');
  assert.doesNotMatch(m, /Tip: you can pay ahead|pay ahead/, 'on hold: no pay-ahead tip (the owner, 24 Dec 2026)');
  assert.doesNotMatch(m, /until/);
  assert.match(m, /Pay here|Pay on the member page/);
  assert.match(m, /\n\nThank you!$/);
});

test('2.78.0: a member not on hold still gets the pay-ahead tip; one on hold never does, with one or several contributions owed', () => {
  const c = { id: 'L-0007', person: 'made up', amount: 75, due: new Date(Date.now() + 2 * 864e5) }, d = { id: 'L-0006', person: 'also made up', amount: 75 };
  const soc = { name: 'Made Up Society' }, tip = 'Tip: you can pay ahead for up to 6 contributions in the app, and they are paid for you automatically.';
  const free = remindMsg(soc, c, { n: 'thandi', bp: 'BP-0001', hold: false }, [c]);
  assert.ok(free.includes(`\n\n${tip}\n\nThank you!`), free);
  assert.doesNotMatch(free, /on hold/);
  for (const owes of [[c], [d, c]]) assert.doesNotMatch(remindMsg(soc, c, { n: 'thandi', bp: 'BP-0001', hold: true }, owes), /pay ahead/);
});

for (const code of LANGS) {
  test(`${code}: the hold lines are translated, keep 72 and Friday, and none says the old words`, async () => {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    const faq = html.match(/<summary>What if I miss a contribution\?<\/summary><p>([^<]*)<\/p>/)[1];
    for (const en of [...holdLines, faq]) {
      assert.ok(d[en], `${code}: "${en.slice(0, 50)}"`);
      if (/72/.test(en)) assert.match(d[en], /72/, `${code}: 72 in "${en.slice(0, 50)}"`);
      if (/Friday/.test(en)) assert.match(d[en], FRIDAY[code], `${code}: Friday in "${en.slice(0, 50)}"`);
    }
    for (const k of Object.keys(d)) assert.doesNotMatch(k, /on hold until you pay\.|for 72 hours after the payment reaches us|72 hours end: paid on Monday/, k);
  });
}

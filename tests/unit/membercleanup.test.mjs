// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.33.0, the member site cleanup (layout and words only): each amount once on Home, the hold in full on Home and in one short
// line on Pay and My family, "joining fee" for "registration fee", Help with WhatsApp first and folded questions, the date and the
// bank letter folded, and "Report another death". The name check, the rules box and the privacy notice are the same. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const html = read('../../web/member/index.html');
const app = read('../../web/member/app.js');
const LANGS = ['zu', 'xh', 'st', 'tn'];
const dicts = Object.fromEntries(await Promise.all(LANGS.map(async (c) => [c, (await import(`../../web/member/lang/${c}.js`)).default])));
const section = (id) => { const i = html.indexOf(`id="${id}"`); return html.slice(i, html.indexOf('</section>', i)).replace(/<!--[\s\S]*?-->/g, ''); };
const fn = (name) => { const i = app.indexOf(`function ${name}(`); assert.ok(i >= 0, name); return app.slice(i, app.indexOf('\n}\n', i)); };

test('signed out, Home has Join once, no questions, and one row of Help, Find my BP number and Check a request', () => {
  const home = section('v-home');
  assert.strictEqual((home.match(/data-go="join"/g) || []).length, 1, 'only the Join button');
  assert.ok(!home.includes('Questions people ask') && !home.includes('Other help') && !home.includes('tiles other'));
  const row = home.slice(home.indexOf('class="linkrow only-out"'), home.indexOf('</div>', home.indexOf('class="linkrow only-out"')));
  assert.deepStrictEqual([...row.matchAll(/data-go="(\w+)"/g)].map((m) => m[1]), ['help', 'find', 'status']);
  assert.ok(home.includes('How we use your information'), 'the privacy fold stays');
  // Add to home screen sits under the tiles and, once closed, stays closed (My details keeps the button).
  assert.ok(home.indexOf('id="inst"') > home.indexOf('id="tile-me"'));
  assert.match(app, /const instClosed = \(\) => \{ try \{ return !!localStorage\.getItem\('bp-inst-x'\); \}/);
});

test('Help: WhatsApp an admin first, then each question folded, then the videos in one row; the family receives up to R15,000', () => {
  const help = section('v-help');
  assert.ok(help.indexOf('id="help-wa"') < help.indexOf('class="faq"') && help.indexOf('class="faq"') < help.indexOf('id="help-vids"') && help.indexOf('id="help-vids"') < help.indexOf('id="how-list"'));
  assert.strictEqual((help.match(/<details class="small"><summary>/g) || []).length, 7);
  assert.ok(help.includes('What the members contribute for that death, up to R15,000.'));
  assert.ok(!html.includes('up to the most shown above'));
  for (const c of LANGS) assert.match(dicts[c]['What the members contribute for that death, up to R15,000. After every death you are told how much was collected and how much the family received.'], /R15,000/, c);
});

test('the hold: the whole explanation on Home only; Pay and My family say it in one short line', () => {
  assert.match(fn('homeCard'), /statusNotes\(st, hold, w, paused, holdLine\(s\.payments\)\)/);
  assert.match(fn('renderPay'), /holdLine\(myAcct\(\)\.payments, true\)/);
  assert.match(fn('famHouse'), /holdLine\(\(myAcct\(\) \|\| \{\}\)\.payments \|\| \[\], true\)/);
  const line = fn('holdLine');
  // Accurate: on hold until everything late is paid and checked (2.59.3), the 72-hour gap, and back from the day after (Monday, Friday).
  assert.ok(line.includes("t('Your family’s support is on hold until everything late is paid and checked. There is a 72-hour gap: if your payment reaches us on a Monday, support is back from Friday.')"));
  assert.ok(line.includes('A death before then cannot be supported.'));
  for (const w of ['claim', 'payout', 'cover', 'covered', 'insurance', 'premium', 'fraud']) assert.doesNotMatch(line, new RegExp(`\\b${w}\\b`, 'i'), w);
});

test('Home: each thing owed is one line with its amount and its date (2.123.0, the status list); no vague "Pay by the date" line; no fee row twice', () => {
  const card = fn('homeCard'), line = fn('oweWords');
  assert.ok(!app.includes('Pay by the date so your family'), 'the line with no date is gone');
  assert.ok(!app.includes("t('R{amount} for the late {name} is due"), 'the countdown does not say the amount again');
  assert.match(card, /s\.owed\.map\(oweWords\)/, 'every one of them, none left out');
  assert.match(line, /t\('R\{amount\} to pay by \{when\}', \{ amount, when \}\)/);
  assert.match(line, /t\('R\{amount\} is late', \{ amount \}\), who, due && due < Date\.now\(\) \? dueWords\(due\)\.replace\(shortDay\(due\), oneLine\) : ''/);
  assert.match(line, /t\('You have until \{when\} for the late \{name\}\.'/, 'extra time (2.27.2)');
  // A contribution's due time comes in ms (streak.js dueFor), which msOf alone reads as no date: the date would go missing.
  assert.match(fn('dueWords'), /const d = typeof due === 'number' \? due : msOf\(due\);/);
  // 2.30.0 stays: "R70 already paid" and "R70 from your money paid ahead", once, with the line.
  // 2.55.6: the words are in partWords, shared with Pay, with what was sent and waits for a check.
  assert.match(line, /partWords\(o\)/);
  for (const x of ["t('R{n} already paid'", "t('R{n} sent, being checked'", "t('R{n} from your money paid ahead'"]) assert.ok(app.includes(x), x);
  assert.doesNotMatch(fn('checklist'), /fee/i, 'the joining fee is in the money card, not in the checklist too');
});

test('"Joining fee" in member text (the privacy notice is not changed), translated in every language with the words already used', () => {
  const popia = section('v-popia');
  const rest = html.replace(popia, '');
  assert.doesNotMatch(rest, /registration fee/i);
  const said = [...app.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]);
  assert.deepStrictEqual(said.filter((s) => /registration/i.test(s)), []);
  assert.doesNotMatch(app.slice(app.indexOf('function renderReport'), app.indexOf('function paintMyRequests')), /registration fee/);
  const word = { zu: /yokujoyina/i, xh: /yokujoyina/i, st: /ho kena/i, tn: /go tsen(a|ela)\b/i };
  for (const c of LANGS) {
    for (const k of said.filter((s) => /joining fee/i.test(s))) assert.match(dicts[c][k] || '', word[c], `${c}: ${k}`);
    assert.match(dicts[c]['Joining fee'], word[c]);
  }
});

test('Pay: no "who" line or extra notes; the date folded; the reference, the bank warning and the proof stay', () => {
  const pay = section('v-pay');
  assert.ok(!pay.includes('pay-who') && !pay.includes('pay-other'));
  assert.match(pay, /<details class="small" id="pay-datebox"><summary id="pay-datesum">Paid today\. Change<\/summary>/);
  assert.ok(pay.includes('<b>Our bank account never changes.</b>') && pay.includes('name="pay-how"') && pay.includes('data-pick="pay-cam"'));
  assert.match(fn('renderPay'), /quick\.length < 2 \? ''/);
  // 2.35.0: the total is said once, big, at the top of step 1 (no "Total to pay" bar under the list as well).
  assert.ok(!pay.includes('pay-total') && !pay.includes('Total to pay'));
  // 2.55.14: payTop draws it ("You owe R75"; with the help or the R5 ticked "Pay R100" and the parts; only helping "Help R20").
  assert.match(fn('payTop'), /kind === 'owe' \? t\('You owe R\{amount\}'\) : kind === 'pay' \? t\('Pay R\{amount\}'\) : t\('Help R\{amount\}'\)/);
  assert.match(fn('payTop'), /\$\('pay-big'\)\.innerHTML = kind \? `<p class="big">\$\{bigAmt\(tpl, /);
  assert.match(fn('renderPay'), /payTop\(\); said\(\);/);
});

test('My family: no "who" line, no 30-day footer (each person keeps "Supported from"), Report a death is a text link', () => {
  const fam = section('v-family');
  assert.ok(!fam.includes('fam-who'));
  assert.match(fam, /<button class="link" type="button" data-go="report">Report a Death<\/button>/);
  assert.ok(!app.includes('New people are supported {days} days after they are added.'));
  assert.ok(app.includes("t('Supported from {date}'"));
});

test('Report a death: every step and check stays; the bank letter is folded; with requests, the button in the card above them opens the form', () => {
  const rep = section('v-report');
  // The name check before the certificate (2.18.0), word for word, and its tick.
  assert.ok(rep.includes('<p class="nct">Check the certificate before you upload</p>'));
  assert.ok(rep.includes('<p class="hint">If the names are different, talk to an admin before you upload.</p>'));
  assert.ok(rep.includes('<span>I checked: the names on the certificate are the same</span>'));
  for (const id of ['rep-s1', 'rep-s2', 'rep-s3', 'rep-namechk', 'rep-namesok', 'rep-ok', 'b-report', 'rep-wait']) assert.ok(rep.includes(`id="${id}"`), id);
  assert.match(rep, /<details class="small" id="bank-fold"><summary>Add a bank confirmation letter \(optional\)<\/summary>/);
  assert.ok(rep.indexOf('id="rep-cell"') < rep.indexOf('id="bank-fold"') && rep.indexOf('id="bank-fold"') < rep.indexOf('id="rep-ok"'));
  assert.ok(rep.indexOf('id="rep-another"') < rep.indexOf('id="rep-mine"') && rep.indexOf('id="rep-mine"') < rep.indexOf('id="rep-form"')); // 2.125.0: the button first
  // The form is never there while support is closed or the joining fee is not paid: the card says why, with no button.
  assert.match(fn('renderReport'), /\$\('rep-another'\)\.classList\.toggle\('hide', REP_BLOCKED\);/);
  assert.match(fn('repFormShown'), /\$\('rep-top'\)\.classList\.toggle\('hide', open \|\| one \|\| !\(REP_LIST \|\| REP_BLOCKED\)\);/);
  assert.match(fn('drawRequests'), /repFormShown\(REP_OPEN \|\| !list\.length\);/);
  assert.match(fn('repFormShown'), /const open = form && !REP_BLOCKED, one = !open && !!REP_NO;/);
  // 2.55.14: Your requests are hidden while the form is open, so the step is at the top.
  assert.match(fn('repFormShown'), /\$\('rep-mine'\)\.classList\.toggle\('hide', !REP_LIST \|\| open \|\| one\);/);
});

test('2.49.0: My details is five short rows (the own beads since 2.123.0); Pay has one row for past payments; one Back per page and no repeated titles', () => {
  const me = section('v-me');
  assert.deepStrictEqual([...me.matchAll(/<(?:details|button) class="merow(?: hide)?"/g)].length, 5);
  for (const id of ['me-oldcode', 'me-newcode2', 'b-me-code', 'me-id', 'b-me-id', 'me-big', 'lookpick', 'signout']) assert.ok(me.includes(`id="${id}"`), id);
  assert.ok(!/<details[^>]*open/.test(me), 'the rows start closed');
  assert.match(fn('paymentsBox'), /data-go="history"/);
  assert.match(fn('renderHistory'), /trackCard\(newest, calm\)/);
  assert.strictEqual((html.match(/>Back to start</g) || []).length, 1, 'only on the "received" screen, which has no Back at the top');
  assert.ok(!html.includes('<p class="prog">My details</p>') && !html.includes('<p class="prog">My family</p>') && !html.includes('<p class="prog">Join</p>'));
});

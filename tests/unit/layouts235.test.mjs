// 2.35.0, the owner's layouts of 19 December 2026 (member half): Home says what is owed in one big card with one big button, and
// Pay is one step per screen (Step 1 of 3: the amount and our bank account; 2: how much, how and when; 3: the proof and Send), with
// Back going to the step before. Only the layout changes: every check on Send, the amounts (R75 exactly, SHORT_OK 0), the bank
// warning and the hold are the same. The admin half is in adminnav.test.mjs. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { SHORT_OK } from '../../web/member/money.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const html = read('../../web/member/index.html');
const app = read('../../web/member/app.js');
const LANGS = ['zu', 'xh', 'st', 'tn'];
const dicts = Object.fromEntries(await Promise.all(LANGS.map(async (c) => [c, (await import(`../../web/member/lang/${c}.js`)).default])));
const section = (id) => { const i = html.indexOf(`id="${id}"`); return html.slice(i, html.indexOf('</section>', i)).replace(/<!--[\s\S]*?-->/g, ''); };
const fn = (name) => { const i = app.indexOf(`function ${name}(`); assert.ok(i >= 0, name); return app.slice(i, app.indexOf('\n}\n', i)); };
const part = (pay, id) => { const i = pay.indexOf(`id="${id}"`); assert.ok(i >= 0, id); const j = pay.indexOf('<div id="pay-s', i + 1); return pay.slice(i, j < 0 ? undefined : j); };

test('Pay: three steps in order, each with what belongs on it', () => {
  const pay = section('v-pay');
  for (const id of ['pay-bar', 'pay-step', 'pay-s1', 'pay-s2', 'pay-s3']) assert.ok(pay.includes(`id="${id}"`), id);
  assert.ok(pay.indexOf('id="pay-s1"') < pay.indexOf('id="pay-s2"') && pay.indexOf('id="pay-s2"') < pay.indexOf('id="pay-s3"'));
  const s1 = part(pay, 'pay-s1'), s2 = part(pay, 'pay-s2'), s3 = part(pay, 'pay-s3');
  // 1: the amount big, what it is for, our bank account with Copy, the warning, and "I have paid. Next".
  for (const id of ['pay-big', 'pay-owed', 'pay-bank']) assert.ok(s1.includes(`id="${id}"`), id);
  assert.ok(s1.includes('<b>Our bank account never changes.</b> Never pay into any other account, even if someone sends you new details.'));
  assert.match(s1, /<button class="btn" type="button" id="pay-next1">I have paid\. Next<\/button>/);
  // 2: how much (quick amounts and the box), where the money goes, the folded date, how it was paid, and Next.
  for (const id of ['pay-quick', 'pay-amt', 'pay-plan', 'pay-datebox', 'e-pay2', 'pay-next2']) assert.ok(s2.includes(`id="${id}"`), id);
  assert.deepStrictEqual([...s2.matchAll(/name="pay-how" value="([^"]+)"/g)].map((m) => m[1]), ['EFT', 'Cash deposit', 'Cash to an admin']);
  // 3: the proof (Take a photo, Choose from phone) and Send.
  for (const id of ['pay-cam', 'pay-file', 'pay-prev', 'e-pay', 'b-pay']) assert.ok(s3.includes(`id="${id}"`), id);
  assert.ok(s3.includes('data-pick="pay-cam"') && s3.includes('data-pick="pay-file"'));
  // Said once: no "Total to pay" bar, no "What you owe" heading under the big amount.
  assert.ok(!pay.includes('Total to pay') && !pay.includes('What you owe'));
});

test('Pay: each step is a history entry, so Back (top and phone) goes to the step before, keeping what was typed', () => {
  const go = fn('payGo');
  // 2.55.14: the entry is added by stepPush (it also notes the screen of each depth, for Back after "Payment received").
  assert.match(go, /if \(push && !POPPING\) stepPush\(\{ v: 'pay', ps: n \}\);/);
  assert.match(fn('stepPush'), /history\.pushState\(\{ \.\.\.state, d: DEPTH \}/);
  assert.match(go, /t\('Step \{n\} of 3', \{ n \}\)/);
  // popstate: while Pay is on screen, a Pay entry only changes the step (no new render, nothing typed is lost).
  const pop = app.slice(app.indexOf("window.addEventListener('popstate'"), app.indexOf('function fail('));
  assert.match(pop, /if \(st\.v === 'pay' && !\$\('v-pay'\)\.classList\.contains\('hide'\)\) \{ payGo\(st\.ps \|\| 1, false\); return; \}/);
  assert.ok(pop.indexOf('payGo(') < pop.indexOf('POPPING = true'));
  // A fresh Pay starts at step 1, and does not add a history entry of its own for it.
  const render = fn('renderPay');
  assert.match(render, /payGo\(1, false\);/);
  assert.match(render, /history\.state\.ps > 1\) history\.replaceState/);
  // The Back button at the top goes back in the phone's history (the same as the phone's Back button).
  assert.ok(app.includes("if (t.hasAttribute('data-back') && DEPTH > 0) { history.back(); return; }"));
});

test('Pay: step 2 checks what Send checks; Send still checks everything itself', () => {
  const two = fn('payStep2Problem');
  assert.ok(two.includes("t('Type the amount you paid.')") && two.includes("'Please choose the date you paid.'") && two.includes("'Please choose how you paid.'"));
  // 2.55.14: a very large amount is asked about once in between (a question, never a stop: Next again goes on).
  assert.match(app, /\$\('pay-next2'\)\.onclick = \(\) => \{\s*const bad = payStep2Problem\(\);\s*if \(bad\) \{ fail\('e-pay2', new Error\(bad\)\); return; \}[^}]*askBig\([^\n]*return; \}\s*payBigAsk\(false\);\s*payGo\(3\);/);
  const send = app.slice(app.indexOf("$('b-pay').onclick"), app.indexOf('/* ---------- Payments waiting for signal'));
  for (const s of ["throw new Error(t('Type the amount you paid.'))", "throw new Error('Please choose the date you paid.')", "throw new Error(t('Please choose how you paid.'))", "await readFile('pay')"]) assert.ok(send.includes(s), s);
  // The money rules are the same: nothing short counts as paid in full.
  assert.strictEqual(SHORT_OK, 0);
});

test('Home: something owed is said in the header, with one big button and no Pay tile as well; nothing owed is the calm "Your family is supported"', () => {
  const card = fn('homeCard');
  assert.match(fn('statusHead'), /owe: \(\) => t\('You owe R\{amount\}', \{ amount: num\(s\.total\) \}\)/);
  assert.match(card, /<button class="btn\$\{main \? '' : ' btn2'\}" type="button" data-go="pay"\$\{more\}>/);
  assert.match(card, /btn\(!ends, '', t\('Pay R\{amount\} now', \{ amount: num\(s\.total\) \}\)\)/); // which one is first, and filled: status.test.mjs
  assert.ok(app.includes("t('All paid. Your family is supported.')"));
  // The Pay tile is hidden only while the card's own Pay button is there, so Pay can always be reached.
  const acct = fn('renderAcct');
  assert.match(acct, /payTile\(!box\.querySelector\('#owecard \[data-go="pay"\]'\)\);/);
  // Signed out, and when the card cannot be drawn (no signal, a refused sign-in), the tile is shown; it is never hidden early.
  assert.strictEqual((acct.match(/payTile\(true\)/g) || []).length, 3);
  assert.ok(!acct.includes("$('tile-pay').classList.remove('hide')"), 'no show-then-hide flicker while the card loads');
  // The big amount (on Pay) keeps its translation: the template is split only to make the amount bigger.
  assert.match(fn('bigAmt'), /<span class="amt">/);
  // The hold is still explained in full on Home (2.33.0).
  assert.match(card, /holdLine\(s\.payments\)/);
});

test('2.35.0 member words are translated in every language', () => {
  for (const k of ['Open your bank app, then come back here.', 'I have paid. Next', 'Step {n} of 3', 'You owe R{amount}', 'All paid. Your family is supported.']) {
    for (const c of LANGS) assert.ok(dicts[c][k], `${c}: ${k}`);
  }
  for (const c of LANGS) assert.ok(dicts[c]['Step {n} of 3'].includes('{n}'), c);
});

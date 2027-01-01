// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.14, the hands-on review of the member page: Report a death one step per screen with Back, a proof checked when it is chosen,
// Pay's big line ("Help R20", "Pay R100") and "Give R20" on Home, "was due" on late rows, names instead of contribution numbers, the
// large-amount question, empty boxes named before the server is asked, thousands with a comma, and isiZulu (and the other languages)
// for every new sentence and the day and month names. Made-up names, numbers and data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { proofProblem, PROOF_MAX, readAmount, askBig, ASK_ABOVE, payBigLine, helpButton, bigSplit, dateWords, DATE_WORDS, rowDated, callPerson, firstEmpty, askOwnPhone, repStepOf } from '../../web/member/memberux.js';
import { rand } from '../../web/member/fmt.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const app = read('../../web/member/app.js');
const html = read('../../web/member/index.html');
const LANGS = ['zu', 'xh', 'st', 'tn'];
const dicts = Object.fromEntries(await Promise.all(LANGS.map(async (c) => [c, (await import(`../../web/member/lang/${c}.js`)).default])));
const fn = (name) => { const i = app.indexOf(`function ${name}(`); assert.ok(i >= 0, name); return app.slice(i, app.indexOf('\n}\n', i)); };
const MB = 1024 * 1024;

test('Report a death: each step is a history entry, so Back (top and phone) goes to the step before, keeping what was typed', () => {
  const go = fn('repGo');
  assert.match(go, /function repGo\(n, push = true\)/);
  assert.match(go, /if \(push && !POPPING\) stepPush\(\{ v: 'report', rs: n \}\);/);
  // popstate: while Report a death is on screen, a Report entry only changes the step (nothing typed is lost).
  const pop = app.slice(app.indexOf("window.addEventListener('popstate'"), app.indexOf('function fail('));
  assert.match(pop, /if \(st\.v === 'report' && !\$\('v-report'\)\.classList\.contains\('hide'\)\) \{ repBack\(repStepOf\(st\), st\.rq\); return; \}/);
  assert.ok(pop.indexOf('repBack(') < pop.indexOf('POPPING = true'));
  // Step 0 is the screen as it opened: Your requests when there are some, else step 1.
  assert.strictEqual(repStepOf({ v: 'report', rs: 2, d: 4 }), 2);
  assert.strictEqual(repStepOf({ v: 'report', d: 3 }), 0);
  assert.strictEqual(repStepOf({ v: 'pay', ps: 2 }), 0);
  assert.strictEqual(repStepOf({ v: 'report', rs: 7 }), 0);
  assert.strictEqual(repStepOf(null), 0);
  // A fresh Report draws step 1 without a history entry of its own; the button in the card adds one.
  assert.match(fn('renderReport'), /repGo\(1, false\);/);
  assert.match(fn('renderReport'), /history\.state\.rs\) history\.replaceState/);
  assert.match(app, /const repForm = \(\) => \{ REP_OPEN = true; REP_NO = ''; repFormShown\(true\); repGo\(1\); \};\n\$\('rep-another'\)\.onclick = repForm;/);
  assert.match(app, /closest\('\[data-again\]'\)\) repForm\(\);/); // and from a request not accepted for the names
  // One Back per page: the "Back" link at the bottom of the form is gone.
  assert.ok(!html.includes('id="rep-back"') && !app.includes("$('rep-back')"));
  // 2.125.0: one request, and one person in My Family, have a history entry of their own; Back closes them and nothing else.
  assert.match(fn('repReq'), /if \(push && !POPPING\) stepPush\(\{ v: 'report', rq: no \}\);/);
  assert.match(fn('famOne'), /if \(push && !POPPING\) stepPush\(\{ v: 'family', fp \}\);/);
  assert.match(pop, /famOne\(st\.fp, false\)/); assert.ok(pop.indexOf('famOne(') < pop.indexOf('POPPING = true'));
  assert.match(app, /addEventListener\('cancel', \(ev\) => \{ ev\.preventDefault\(\); famBack\(\); \}\)/);
  // What was typed stays while the member moves between screens; a new member, a sent request or signing out starts it empty.
  const render = fn('renderReport');
  assert.match(render, /if \(REP_FOR !== ME\.bp\) \{\s*repForget\(\); REP_FOR = ME\.bp;/);
  assert.ok(!/^\s*clearPick\('rep'\); clearPick\('bank'\);/m.test(render.split('if (REP_FOR')[0]), 'the files are not dropped on each visit');
  assert.match(app, /repForget\(\); \/\/ the next report starts empty/);
  assert.match(fn('dropSignIn'), /forgetMember\(ended\);/); assert.match(fn('forgetMember'), /if \(keep\) HELD = who; else forgetForms\(who\);[\s\S]*ownPhoneAsk\(null\);/); assert.match(fn('forgetForms'), /repForget\(\); clearPick\('pay'\);/);
  // The step is at the top: Your requests are hidden while the form is open.
  assert.match(fn('repFormShown'), /\$\('rep-mine'\)\.classList\.toggle\('hide', !REP_LIST \|\| open \|\| one\);/);
});

test('after "Payment received" or "Request received", Back goes to where the member was before (Home), not to the steps sent', () => {
  assert.match(fn('done'), /const back = doneBack\(\);\s*show\('done'\);\s*DONE_BACK = back;/);
  const pop = app.slice(app.indexOf("window.addEventListener('popstate'"), app.indexOf('function fail('));
  assert.match(pop, /DONE_BACK >= 0 && DEPTH > DONE_BACK\) \{ SKIP_TO = DONE_BACK; DONE_BACK = -1; history\.go\(SKIP_TO - DEPTH\); return; \}/);
  assert.match(fn('doneBack'), /\['pay', 'report', 'done'\]\.includes\(AT\[d\]\)/);
});

test('a proof is checked when it is chosen: the kind of file, and the size the server takes', () => {
  const f = (type, size) => ({ type, size });
  assert.strictEqual(proofProblem(f('image/jpeg', 9 * MB), 'pay'), '', 'photos are made smaller on the phone');
  assert.strictEqual(proofProblem(f('application/pdf', 2 * MB), 'pay'), '');
  assert.strictEqual(proofProblem(f('application/pdf', 4 * MB), 'pay'), 'size', 'a slip: 3 MB at most (member.js MAX_PAY_BYTES)');
  assert.strictEqual(proofProblem(f('application/pdf', 4 * MB), 'bud'), 'size');
  assert.strictEqual(proofProblem(f('application/pdf', 4 * MB), 'rep'), '', 'a certificate: 8 MB at most (MAX_CERT_BYTES)');
  assert.strictEqual(proofProblem(f('application/pdf', 9 * MB), 'rep'), 'size');
  assert.strictEqual(proofProblem(f('application/pdf', 9 * MB), 'bank'), 'size');
  assert.strictEqual(proofProblem(f('image/heic', 4 * MB), 'pay'), 'size', 'HEIC is not made smaller on the phone');
  assert.strictEqual(proofProblem(f('application/msword', 1000), 'pay'), 'type');
  assert.strictEqual(proofProblem(f('', 1000), 'rep'), 'type');
  assert.deepStrictEqual(PROOF_MAX, { pay: 3 * MB, bud: 3 * MB, rep: 8 * MB, bank: 8 * MB, rql: 8 * MB });
  // The page says it in the server's own words, and a good file clears the old message.
  const use = fn('usePick'), why = fn('pickTrouble');
  assert.match(use, /if \(bad\) \{ clearPick\(pre\); fail\(PICK_ERR\[pre\], new Error\(bad\)\);/);
  assert.match(use, /if \(box0\) \{ box0\.textContent = '';/);
  for (const s of ["t('Please use a photo or a PDF file.')", "t('The file is too large (3 MB at most). Please send a photo of the slip instead.')", "t('The file is too large. Please take a new photo of the certificate.')", "t('The bank letter is too large. Please take a new photo of it, or use a smaller PDF.')"]) assert.ok(why.includes(s), s);
  const server = read('../../supabase/functions/api/lib/member.js');
  for (const s of ['The file is too large (3 MB at most). Please send a photo of the slip instead.', 'The file is too large. Please take a new photo of the certificate.', 'Please use a photo or a PDF file.']) assert.ok(server.includes(s), `the server says: ${s}`);
});

test('Pay\'s big line: "You owe R75", "Pay R100" with the parts, "Help R20" when only helping; Home says "Give R20" when nothing is owed', () => {
  assert.strictEqual(payBigLine({ owed: 75, extra: 0, helpOnly: false }), 'owe');
  assert.strictEqual(payBigLine({ owed: 75, extra: 25, helpOnly: false }), 'pay');
  assert.strictEqual(payBigLine({ owed: 0, extra: 20, helpOnly: true }), 'help');
  assert.strictEqual(payBigLine({ owed: 0, extra: 0, helpOnly: false }), '', 'paying ahead: no big line, as before');
  assert.strictEqual(payBigLine({ owed: 0, extra: 5, helpOnly: false }), '');
  assert.strictEqual(helpButton(false), 'give');
  assert.strictEqual(helpButton(true), 'add');
  assert.match(fn('paintBoost'), /helpButton\(HOME_OWES\) === 'give' \? t\('Give R\{amount\}', \{ amount: num\(a\.amount\) \}\) : t\('Add it to a payment'\)/);
  assert.match(fn('drawAcct'), /HOME_OWES = s\.owed\.length > 0;/);
  const top = fn('payTop');
  assert.match(top, /boostTicked\(\)\.map\(\(a\) => row\(a\.amount, t\('Help to finish for the late \{name\}', \{ name: lateName\(a\.person\) \}\)\)\)/); // 2.62.0: a row for each family
  assert.match(top, /t\('The boost pot'\)/);
});

test('Help to finish on Home: a short card per family, how it works said once, folded', () => {
  const b = fn('paintBoost');
  assert.match(b, /t\('Help the family of the late \{name\}: R\{amount\}'/);
  assert.match(b, /t\('Your choice\. It helps the family reach R15,000\.'\)/);
  assert.match(b, /<details class="small boosthow"><summary>\$\{esc\(t\('How it works'\)\)\}<\/summary>/);
  assert.match(b, /BOOST\.asks\.map\(ask\)\.join\(''\) \+ all \+ how \+/); // 2.62.0: "Give R35 to both families" between
  assert.ok(!b.includes("t('Help finish for the late {name}: R{amount}'"));
});

test('the big amount: only "R75" is big, the words joined to it stay small (isiZulu "u-R75")', () => {
  assert.deepStrictEqual(bigSplit('You owe R{amount}'), ['You owe ', '']);
  assert.deepStrictEqual(bigSplit(dicts.zu['You owe R{amount}']), ['Ukweleta u-', '']);
  assert.deepStrictEqual(bigSplit('Help R{amount}'), ['Help ', '']);
  assert.strictEqual(bigSplit('Nothing'), null);
});

test('several things owed: the one due next and every row already late say when ("was due …")', () => {
  const now = Date.UTC(2026, 11, 23);
  assert.strictEqual(rowDated({ no: 'L-0007', dueMs: now - 864e5 }, 'L-0008', now), true, 'late: was due');
  assert.strictEqual(rowDated({ no: 'L-0008', dueMs: now + 864e5 }, 'L-0008', now), true, 'the one due next');
  assert.strictEqual(rowDated({ no: 'L-0009', dueMs: now + 2 * 864e5 }, 'L-0008', now), false);
  assert.strictEqual(rowDated({ no: 'REG', dueMs: 0 }, 'L-0008', now), false);
  assert.match(fn('payTop'), /rowDated\(\{ no: o\.no, dueMs: dueMsOf\(o\.due\) \}, '', Date\.now\(\)\)/);
});

test('contributions are named after the person ("the late Mavis N."), with the number small and grey', () => {
  const owed = [{ no: 'L-0007', person: 'Mavis Ndlovu' }], calls = [{ id: 'L-0003', person: 'Thabo Mokoena' }];
  assert.strictEqual(callPerson('L-0007', owed, calls), 'Mavis Ndlovu');
  assert.strictEqual(callPerson('L-0003', owed, calls), 'Thabo Mokoena');
  assert.strictEqual(callPerson('L-0099', owed, calls), '');
  assert.strictEqual(callPerson('L-0003', undefined, null, calls), 'Thabo Mokoena');
  assert.match(app, /: lateCall\(x\)\)\)/, 'the receipt: "R75 for the late Mavis N."');
  assert.match(app, /esc\(t\('For the late \{name\}', \{ name: callWho\(n\) \}\)\) \+ codeTag\(n\)/, 'Your payments');
  assert.match(app, /const codeTag = \(id\) => \(id \? ` <small class="muted code">\$\{esc\(id\)\}<\/small>` : ''\);/);
  const plan = fn('payPlanLines');
  for (const s of ["t('R{amount} for the late {name}'", "t('R{amount} towards the late {name}: R{rest} still to pay'", "t('The late {name}: not paid yet, R{rest} still to pay'"]) assert.ok(plan.includes(s), s);
  assert.ok(!plan.includes('({id})'), 'the number is not in the sentence');
  for (const c of LANGS) for (const k of ['R{amount} for the late {name}', 'The late {name}: not paid yet, R{rest} still to pay']) assert.ok(dicts[c][k] && !dicts[c][k].includes('{id}'), `${c}: ${k}`);
});

test('a very large amount is asked about once (a question, never a stop)', () => {
  assert.strictEqual(ASK_ABOVE, 7);
  assert.strictEqual(askBig(5000, 75, 75), true, 'R5,000 for R75 owed');
  assert.strictEqual(askBig(525, 0, 75), false, '7 contributions is not asked about');
  assert.strictEqual(askBig(600, 0, 75), true, 'more than 7');
  assert.strictEqual(askBig(900, 900, 75), false, 'what is owed is never asked about');
  assert.strictEqual(askBig(5000, 75, 0), false, 'no levy known: nothing is asked');
  const next = app.slice(app.indexOf("$('pay-next2').onclick"), app.indexOf("$('b-pay').onclick"));
  assert.match(next, /const a = payAmount\(\), sure = \$\('pay-next2'\)\.dataset\.sure === String\(a\);/);
  assert.match(next, /if \(!sure && askBig\(/);
  assert.match(fn('payBigAsk'), /t\('Yes, R\{amount\} is right', \{ amount: num\(a\) \}\)/);
  assert.match(fn('payBigAsk'), /t\('You typed R\{amount\}\. Is that right\?', \{ amount: num\(a\) \}\)/);
  assert.ok(html.includes('<p class="msg warn hide" id="pay-bigask" role="alert"></p>'));
});

test('amounts: "1,500" typed is fifteen hundred; "75,50" is still R75.50; thousands are written with a comma', () => {
  assert.strictEqual(readAmount('1,500'), 1500);
  assert.strictEqual(readAmount('R1,500.50'), 1500.5);
  assert.strictEqual(readAmount('1 500'), 1500);
  assert.strictEqual(readAmount('75,50'), 75.5);
  assert.strictEqual(readAmount('75'), 75);
  assert.strictEqual(readAmount(''), 0);
  assert.match(app, /const payAmount = \(\) => readAmount\(\$\('pay-amt'\)\.value\);/);
  assert.strictEqual(rand(15000), 'R15,000');
});

test('an empty box is named on the phone before the server is asked', () => {
  assert.strictEqual(firstEmpty([['in-bp', 'BP-0104'], ['in-cell', ' '], ['in-code', '']]), 'in-cell');
  assert.strictEqual(firstEmpty([['in-bp', 'BP-0104'], ['in-code', '123456']]), '');
  const signIn = app.slice(app.indexOf("$('b-signin').onclick"), app.indexOf('let OWNQ'));
  assert.match(signIn, /if \(emptyBox\(\[\.\.\.\(kept \? \[\] : \[\['in-bp', t\('Please type your BP number\.'\)\], \['in-cell', t\('Please type your cellphone number\.'\)\]\]\), \['in-code', t\('Please type your secret code\.'\)\]\]\)\) return;/);
  assert.match(app, /emptyBox\(\[\['st-no', t\('Please type the request number\.'\)\], \['st-cell', t\('Please type your cellphone number\.'\)\]\]\)/);
  assert.match(app, /emptyBox\(\[\['fd-cell', t\('Please type your cellphone number\.'\)\], \['fd-sur', t\('Please type your surname\.'\)\]\]\)/);
  assert.match(fn('emptyBox'), /fieldError\(\$\(id\), /);
  // The first family list names a missing first name or surname too.
  assert.match(app, /t\('Please type their first names\.'\)\] : !v\('surname'\)\.value\.trim\(\) \? \['surname', t\('Please type their surname\.'\)\]/);
});

test('the first family list: the surname starts empty, with "Same surname as me"; all first names, as on the ID', () => {
  const row = fn('famRow');
  assert.match(row, /data-f="surname" autocomplete="off">/);
  assert.ok(!/data-f="surname" value=/.test(row), 'not filled in with the member\'s surname');
  assert.match(row, /t\('Same surname as me'\)/);
  assert.match(row, /t\('First names \(all, as on the ID\)'\)/);
  assert.match(read('../../web/member/style.css'), /\.frow\{display:grid;grid-template-columns:minmax\(0,1fr\);/);
});

test('"Is this your own phone?" is asked once after signing in without the box ticked; never while an admin views a page', () => {
  assert.strictEqual(askOwnPhone({ ticked: false, viewing: false }), true);
  assert.strictEqual(askOwnPhone({ ticked: true, viewing: false }), false);
  assert.strictEqual(askOwnPhone({ ticked: false, viewing: true }), false);
  const ask = fn('ownPhoneAsk');
  assert.match(ask, /run\('memberSignIn', \{ \.\.\.w, trusted: true \}/);
  assert.match(ask, /member\.set\(r\.token, true\);/);
  assert.match(ask, /setTimeout\(\(\) => ownPhoneAsk\(null\), 10 \* 60e3\)/, 'the details are forgotten after 10 minutes');
  assert.ok(html.includes('<div class="msg note ownq hide" id="ownq" role="status"></div>'));
});

test('dates in the member\'s language, Home drawn once the language is loaded, My details easy to find, and a <main>', () => {
  const zu = (w) => dicts.zu[w];
  assert.strictEqual(dateWords('Sun, 27 Dec, 09:16', zu), 'Son, 27 Dis, 09:16');
  assert.strictEqual(dateWords('Tue, 5 May', (w) => dicts.st[w]), 'Bed, 5 Mot');
  assert.strictEqual(dateWords('Sun, 27 Dec', () => ''), 'Sun, 27 Dec', 'a missing name stays English');
  assert.match(app, /const shortDay = \(v\) => \(v \? inLang\(fmtDay\(v, 'en-ZA'\)\) : ''\);/);
  assert.ok(!app.includes('locale()'), 'no date is written with the phone\'s own language list');
  assert.match(fn('drawAcct'), /await LANG_READY;/);
  assert.match(fn('needMember'), /await LANG_READY;/);
  assert.strictEqual((app.match(/LANGS\.map\(\(\[c, n\]\) =>/g) || []).length, 1, 'the language is set up once');
  assert.match(fn('mePill'), /icon\('user'\)/);
  assert.match(fn('mePill'), /t\('My details, \{bp\}', \{ bp \}\)/);
  assert.ok(html.includes('<main class="wrap">') && html.includes('</main>'));
  assert.match(app, /\$\('st-out'\)\.innerHTML = `<p>\$\{esc\(t\('Request \{no\} for \{who\}', \{ no: r\.no, who: mask\(r\.person\) \}\)\)\}<\/p>/);
});

test('every new sentence, the day and month names and the colours have isiZulu, isiXhosa, Sesotho and Setswana', () => {
  const said = ['Give R{amount}', 'Help R{amount}', 'Pay R{amount}', 'Help the family of the late {name}: R{amount}', 'Your choice. It helps the family reach R15,000.', 'How it works',
    'Is this your own phone?', 'Yes, my own phone', 'Same surname as me', 'First names (all, as on the ID)', 'You typed R{amount}. Is that right?', 'Yes, R{amount} is right',
    'Please type your BP number.', 'Please type your cellphone number.', 'Please type your secret code.', 'Please type the request number.', 'Please type your surname.',
    'Please type their first names.', 'Please type their surname.', 'the late {name}', 'My details, {bp}', 'Hide', 'Other', 'Close', 'Shweshwe navy', 'Shweshwe gold', 'Night sky',
    'Secret code, writing size, sign out', 'Use the society\'s colours', ...DATE_WORDS];
  for (const c of LANGS) {
    for (const k of said) assert.ok(dicts[c][k], `${c}: ${k}`);
    for (const k of said) for (const v of k.match(/\{\w+\}/g) || []) assert.ok(dicts[c][k].includes(v), `${c}: ${k} keeps ${v}`);
    assert.ok(dicts[c]['Your choice. It helps the family reach R15,000.'].includes('R15,000'), c);
  }
  // The society's words: "joining fee" and "society" outside the rules box.
  const page = html.replace(/<div id="rules-box"[\s\S]*?<h2 class="sech">Your privacy<\/h2>/, '');
  assert.ok(!/registration fee/.test(page), 'joining fee');
  assert.ok(!/Join the group|the group’s admins|outside the group|to the group\.|Your group chooses|the group's colours/.test(page), 'society');
});

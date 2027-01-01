// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.96.0: the admin site's one pop-up message (web/admin/popup.js): its four kinds, its words, how long it stays, what is shown
// together, when "Try again" is offered, where it goes, and that every call on the admin site says a right kind.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { KINDS, wordsKind, kindOf, popWords, popTime, failWords, reachWords, savesNothing, stackWith, notLoaded, leftBehind, placeOf, shownOf, roomOf, pressOn, guarded, TWO_ADMIN } from '../../web/admin/popup.js';
import { onlyReads } from '../../web/admin/todowaves.js';

const DIR = new URL('../../web/admin/', import.meta.url);
const read = (f) => readFileSync(new URL(f, DIR), 'utf8');
const net = (read) => Object.assign(new Error('We could not reach the system. Please check your internet connection and try again.'), { network: true, read });

test('the kind the words say: a finished action is done, also the words the old green missed', () => {
  for (const m of ['P-0412 confirmed.', 'Moved.', 'Put back.', 'Deleted.', 'Changed.', 'Saved', '3 confirmed', 'Removed', 'Unparked.', 'Copied. Paste it in WhatsApp.', 'P-0412 is now a cash deposit. Saved.']) assert.strictEqual(wordsKind(m), 'done', m);
  for (const m of ['Tick at least one.', 'Type the amount they paid.', 'Say why it is rejected.', 'Choose who passed away.', 'Nothing was added.']) assert.strictEqual(wordsKind(m), 'hint', m);
  for (const m of ['Sent to a second admin. Nothing has changed yet.', 'P-0500 recorded for BP-0101 (R75). A different admin confirms it in To do.', 'P-0500 saved. Another admin (not you) confirms it.']) assert.strictEqual(wordsKind(m), 'sent', m);
});

test('a failure is never done, and words that say nothing for certain are never green', () => {
  for (const m of ['Not saved: open P-0412 again.', 'Could not copy.', '2 confirmed, 1 not done', 'Something went wrong. Nothing was saved.']) assert.strictEqual(wordsKind(m), 'problem', m);
  assert.strictEqual(wordsKind('BP-0101'), '');
  assert.strictEqual(kindOf('BP-0101'), 'hint');
});

test('two lines: the first sentence is bold, a long one goes whole under a short heading, and no word is lost', () => {
  assert.deepStrictEqual(popWords('P-0412 confirmed.', 'done'), { title: 'P-0412 confirmed', sub: '' });
  assert.deepStrictEqual(popWords('Copied. Paste it in WhatsApp.', 'done'), { title: 'Copied', sub: 'Paste it in WhatsApp.' });
  assert.deepStrictEqual(popWords('P-0412 confirmed\nR75 · Thandi Test', 'done'), { title: 'P-0412 confirmed', sub: 'R75 · Thandi Test' });
  assert.deepStrictEqual(popWords('Not saved: open P-0412 again.', 'problem'), { title: 'Not saved', sub: 'Open P-0412 again.' });
  const long = 'This payment was already decided by another admin a moment ago, and the list shows it as it was before that';
  assert.deepStrictEqual(popWords(long, 'problem'), { title: 'Not done', sub: long });
  // R1,250.50 and "P-0123" are not the end of a sentence
  assert.strictEqual(popWords('P-0412 is now R1,250.50.', 'done').title, 'P-0412 is now R1,250.50');
});

test('it stays long enough to read', () => {
  assert.strictEqual(popTime('Saved'), 4000);
  assert.ok(popTime('x'.repeat(120)) >= 10000);
});

test('Try again: only a read that got no answer; a save that did not come back says to check first', () => {
  const r = failWords(net(true), { canAgain: true });
  assert.deepStrictEqual([r.kind, r.again, r.icon, r.sub], ['problem', true, 'nosignal', 'It did not load. Check your data or Wi-Fi.']);
  assert.strictEqual(failWords(net(true)).again, false, 'no button without something to run');
  for (const e of [net(false), net(undefined)]) {
    const w = failWords(e, { canAgain: true });
    assert.strictEqual(w.again, false);
    assert.strictEqual(w.title, 'We could not reach the system', 'the same words as the member site');
    assert.strictEqual(w.sub, 'It may already be saved. Check before you try again.');
  }
  assert.strictEqual(failWords(net(false), { about: 'Confirming P-0412' }).sub, 'Confirming P-0412: it may already be saved. Check before you try again.');
  const half = Object.assign(new Error('Something went wrong on our side. Please try again.'), { network: true, status: 503, read: false });
  assert.match(failWords(half, { canAgain: true }).sub, /may already be saved/);
  assert.strictEqual(failWords(half, { canAgain: true }).again, false);
  // The same answer every time it is asked (a pattern with the g flag remembers where it was).
  const told = Object.assign(new Error(`P-0412: ${net(false).message}`), { code: 'x', read: false });
  assert.deepStrictEqual([1, 2, 3, 4].map(() => failWords(told).icon), Array(4).fill('nosignal'));
  assert.doesNotMatch(read('popup.js'), /\/g\)?\.test\(|UNREACHED = \//);
  const refused = Object.assign(new Error('This payment was already decided.'), { code: 'failed-precondition', read: false });
  assert.deepStrictEqual([failWords(refused, { canAgain: true }).again, failWords(refused).title], [false, 'This payment was already decided']);
  assert.strictEqual(reachWords(`P-0412: ${net(false).message}`), 'P-0412: no answer from the server. Check before you try again.');
});

test('what saves nothing: reads and dry runs only, never a money action', () => {
  for (const n of ['adminDecidePayment', 'adminRecordPayment', 'adminTopUp', 'adminPayoutPaid', 'adminUndoPayment', 'adminBoost', 'adminFixDecide', 'adminAddCredit']) assert.strictEqual(savesNothing(n, { no: 'P-0412' }, onlyReads), false, n);
  assert.strictEqual(savesNothing('adminAddCredit', { dryRun: true }, onlyReads), true);
  assert.strictEqual(savesNothing('adminAddCredit', { dryRun: 'yes' }, onlyReads), false);
  assert.strictEqual(savesNothing('read', {}), true);
  assert.strictEqual(savesNothing('adminLedger', {}, onlyReads), true, 'opening the money ledger');
  // The one place that says so, and the pages that ask for the button: only lists and pages that are opened.
  assert.match(read('shell.js'), /x\.read = savesNothing\(name, data, onlyReads\)/);
  const offers = readdirSync(DIR).filter((f) => f.endsWith('.js') && !['popup.js', 'shell.js'].includes(f)).flatMap((f) => [...read(f).matchAll(/notLoaded\((\w+), \w+, ([^\n]*)/g)].map((m) => { assert.match(m[1], /^(here|still)$/, f); assert.match(read(f), /here = stillHere\(\)|readAll\(\(\) => S\.cur === 'inbox' && S\.apPaint === mine\)/, f); return `${f}: ${m[2].split(/[;}] /)[0]}`; }));
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.js') && x !== 'popup.js')) assert.doesNotMatch(read(f), /\{ again: \(?\w*\)? ?=>|'problem', \{ again/, `${f}: Try again goes through notLoaded`);
  assert.ok(offers.length >= 6, offers.join('\n'));
  for (const o of offers) assert.doesNotMatch(o, /run\(|admin[A-Z]\w+'|send|save|decide/i, o);
});

test('Try again never draws the page they left over the one they went to', () => {
  let page = 1; const drawn = [], said = [];
  const hereAt = (n) => () => page === n, say = (e, kind, o) => { said.push([e, kind]); return o.again; };
  const again = notLoaded(hereAt(1), 'x', () => drawn.push('list'), say);
  again(); assert.deepStrictEqual(drawn, ['list'], 'still on the page: it reads again');
  page = 2; again(); assert.deepStrictEqual(drawn, ['list'], 'on another page: only the card closes');
  assert.strictEqual(notLoaded(hereAt(1), 'y', () => drawn.push('late'), say), 0, 'it failed after they left: nothing is said');
  assert.deepStrictEqual(said, [['x', 'problem']]);
  // And the card itself goes when another page is drawn; a save with no answer stays (shell.js view).
  assert.match(read('shell.js'), /export function view\(html\) \{\n  dropLoads\(\);/);
  const old = { id: 1, load: true, here: hereAt(1) }, now = { id: 2, load: true, here: hereAt(2) }, save = { id: 3, title: 'It may already be saved' };
  assert.deepStrictEqual(leftBehind([old, now, save]).map((x) => x.id), [1], 'the page being drawn now read first and failed: its card stays');
});

test('a different admin must confirm: calm, never red', () => {
  const f = failWords(Object.assign(new Error('You recorded this payment, so a different admin must confirm it.'), { code: 'permission-denied' }));
  assert.deepStrictEqual([f.kind, f.stay], ['hint', true]);
  assert.ok(TWO_ADMIN.test('A different full admin must confirm it.'));
});

test('a small message never takes away a waiting Undo or an open problem', () => {
  const undo = { id: 1, slot: 'undo', title: 'Confirming P-0412', sub: '' }, bad = { id: 2, slot: 'stay', title: 'Not saved', sub: 'P-0410' };
  let l = stackWith(stackWith([], undo), bad);
  l = stackWith(l, { id: 3, slot: 'small', title: 'New items to check', sub: '' });
  assert.deepStrictEqual(l.map((x) => x.id), [2, 1, 3], 'the newest is nearest the bottom');
  l = stackWith(l, { id: 4, slot: 'small', title: 'Saved', sub: '' });
  assert.deepStrictEqual(l.map((x) => x.id), [2, 1, 4], 'only the small one is replaced');
  l = stackWith(l, { id: 5, slot: 'undo', title: 'Confirming P-0413', sub: '' });
  assert.deepStrictEqual(l.map((x) => x.id), [2, 5, 4], 'and an Undo only by an Undo');
});

test('problems: each its own card, the same one once, and none is ever dropped', () => {
  const p = (id, sub) => ({ id, slot: 'stay', title: 'Not saved', sub });
  let l = [p(1, 'a'), p(2, 'b')].reduce(stackWith, []);
  assert.deepStrictEqual(stackWith(l, p(3, 'a')).map((x) => x.id), [2, 3]);
  l = [p(4, 'c'), p(5, 'd')].reduce(stackWith, l);
  assert.deepStrictEqual(l.map((x) => x.id), [1, 2, 4, 5]);
});

test('only the newest problem in full, with a button that opens the others; closing one shows the next', () => {
  const p = (id, kind = 'problem') => ({ id, slot: 'stay', kind, title: `P${id}`, sub: '' }), undo = { id: 8, slot: 'undo' }, small = { id: 9, slot: 'small' };
  const ids = (s) => s.cards.map((x) => x.id);
  let l = [p(1), p(2), p(3), undo, small].reduce(stackWith, []);
  let s = shownOf(l);
  assert.deepStrictEqual([ids(s), s.more, s.label], [[3, 8, 9], 2, '2 more problems'], 'the Undo and the small message stay as they are');
  s = shownOf(l, true);
  assert.deepStrictEqual([ids(s), s.label], [[1, 2, 3, 8, 9], 'Show only the newest']);
  l = l.filter((x) => x.id !== 3); s = shownOf(l);
  assert.deepStrictEqual([ids(s), s.label], [[2, 8, 9], '1 more problem']);
  l = l.filter((x) => x.id !== 2); s = shownOf(l);
  assert.deepStrictEqual([ids(s), s.label], [[1, 8, 9], '']);
  assert.strictEqual(shownOf([p(1, 'hint'), p(2)]).label, '1 more message', 'a calm one is not called a problem');
  // Every one of twenty is still reached, one after the other.
  l = Array.from({ length: 20 }, (_, i) => p(i + 1)).reduce(stackWith, []);
  const read = []; while (l.length) { const c = shownOf(l).cards.pop(); read.push(c.id); l = l.filter((x) => x !== c); }
  assert.strictEqual(new Set(read).size, 20);
});

test('a list that did not load never hides a save that may have gone through', () => {
  assert.strictEqual(failWords(net(true)).load, true);
  assert.ok(!failWords(net(false)).load);
  const save = { id: 1, slot: 'stay', kind: 'problem', title: 'We could not reach the system', sub: 'It may already be saved.' }, load = { id: 2, slot: 'stay', kind: 'problem', title: 'We could not reach the system', sub: 'It did not load.', load: true };
  const s = shownOf([save, load].reduce(stackWith, []));
  assert.deepStrictEqual([s.cards.map((x) => x.id), s.label], [[1], '1 more problem']);
});

test('the page gets room at its end as high as the cards, and does not jump when they go', () => {
  // A phone 740 high with a menu of 66, cards from 600: scrolled to the end, the content must end at 588.
  const o = { low: 740, pad: 66, end: 1500, scrolled: 0 };
  const h = roomOf({ ...o, cards: 600 });
  assert.strictEqual(h, 86); assert.strictEqual(740 - 66 - h, 588);
  assert.strictEqual(roomOf({ ...o, cards: 500, had: h }), 186, 'higher cards, more room');
  assert.strictEqual(roomOf({ ...o, cards: null, had: 86 }), 0, 'the end is not on the screen: it goes at once');
  assert.strictEqual(roomOf({ ...o, cards: null, had: 86, end: 588, scrolled: 912 }), 86, 'scrolled to the end: it stays');
  assert.strictEqual(roomOf({ ...o, cards: null, had: 86, end: 640, scrolled: 860 }), 34, 'and goes as they scroll up');
  assert.strictEqual(roomOf({ ...o, cards: null, had: 0, end: 300 }), 0, 'never more than there was');
  assert.strictEqual(roomOf({ ...o, cards: 600, end: 400 }), 0, 'a short page that ends above the cards needs none');
});

test('a press just after a card came up or moved', () => {
  const r = (left, top, right, bottom) => ({ left, top, right, bottom }), old = r(12, 600, 348, 668), up = r(12, 520, 348, 588);
  assert.strictEqual(pressOn(100, 550, [old], [old]), 'page', 'a new card over the page: the page gets it');
  assert.strictEqual(pressOn(100, 630, [old], []), 'nothing', 'the card there closed or moved: no button of the page under it is pressed');
  assert.strictEqual(pressOn(100, 550, [old, up], [up]), 'card', 'a card that stayed where it was works at once');
  // Slide right after Undo: the payment is back where the Undo card was, and the slide must count (only a full slide confirms, a tap does nothing).
  // A message without a button ("Downloaded") that goes or moves leaves nothing behind that takes a press.
  assert.deepStrictEqual(guarded([{ ...old, button: true }, { ...up, button: false }]).map((s) => s.top), [old.top]);
  assert.match(read('popup.js'), /const guard = guarded\(spots\);/);
  assert.strictEqual(pressOn(100, 630, [old], [], true), 'page', 'the grip of a slider always gets the press');
  assert.strictEqual(pressOn(100, 550, [old, up], [up], true), 'card', 'but never through a card that is there');
  assert.match(read('popup.js'), /ev\.target\.closest\('\.swk'\)/);
  assert.match(read('todo.js'), /class="swk"/);
  const undo = read('todo.js').split('export function doUndo() {')[1].split('\n}')[0];
  assert.match(undo, /sayOnly\(/); assert.doesNotMatch(undo, /toast\(/, 'no card over the slider that came back');
});

test('where it goes: above the menu, a bar or a dialog; at the top when a dialog fills the screen', () => {
  const o = { height: 70, from: 60, to: 800 };
  assert.strictEqual(placeOf(o).bottom, 788);
  assert.strictEqual(placeOf({ ...o, blocks: [{ top: 736, bottom: 800 }] }).bottom, 724);
  assert.strictEqual(placeOf({ ...o, blocks: [{ top: 736, bottom: 800 }, { top: 680, bottom: 736 }] }).bottom, 668, 'above both, in any order');
  assert.strictEqual(placeOf({ ...o, to: 480 }).bottom, 468, 'above the keyboard');
  assert.strictEqual(placeOf({ ...o, blocks: [{ top: 30, bottom: 800, dialog: true }] }).top, 8);
});

/* ---------- every call ---------- */
/** The arguments of the call whose bracket opens at i: split at the top level, strings and templates kept whole. */
function argsAt(src, i) {
  const out = ['']; const stack = []; let q = '';
  for (let k = i + 1; k < src.length; k++) {
    const c = src[k], top = stack[stack.length - 1];
    if (q === "'" || q === '"') { out[out.length - 1] += c; if (c === '\\') out[out.length - 1] += src[++k]; else if (c === q) q = ''; continue; }
    if (top === '`') { out[out.length - 1] += c; if (c === '\\') { out[out.length - 1] += src[++k]; } else if (c === '`') stack.pop(); else if (c === '$' && src[k + 1] === '{') { out[out.length - 1] += src[++k]; stack.push('}'); } continue; }
    if (c === "'" || c === '"') { q = c; out[out.length - 1] += c; continue; }
    if (c === '`') { stack.push('`'); out[out.length - 1] += c; continue; }
    if (c === '(' || c === '[' || c === '{') { stack.push(c === '(' ? ')' : c === '[' ? ']' : '}'); out[out.length - 1] += c; continue; }
    if (c === ')' && !stack.length) return out.map((x) => x.trim());
    if (c === top) { stack.pop(); out[out.length - 1] += c; continue; }
    if (c === ',' && !stack.length) { out.push(''); continue; }
    out[out.length - 1] += c;
  }
  throw new Error('no closing bracket');
}
const CALLS = readdirSync(DIR).filter((f) => f.endsWith('.js') && f !== 'popup.js').flatMap((f) => {
  const src = read(f); return [...src.matchAll(/(?<![\w])toast\(/g)].map((m) => ({ at: `${f}:${src.slice(0, m.index).split('\n').length}`, args: argsAt(src, m.index + 5) }));
});

test('every pop-up says its kind: one of the four, or an error passed whole', () => {
  assert.ok(CALLS.length > 300, `${CALLS.length} calls found`);
  for (const { at, args } of CALLS) {
    const [m, kind] = args;
    if (m.startsWith('...')) continue; // passed on as it came
    if (!kind) { assert.match(m, /^(e|e2|err|x|r|ex|er)\w?$/, `${at}: say the kind of ${m.slice(0, 80)}`); continue; }
    assert.doesNotMatch(kind, /'(ok|err|info)'/, at);
    assert.ok(KINDS.some((k) => kind.includes(`'${k}'`)) || kind === 'kind', `${at}: ${kind}`);
  }
});

test('the kind and the plain words of a call never say the opposite', () => {
  for (const { at, args: [m, kind] } of CALLS) {
    const lit = m.match(/^'((?:[^'\\]|\\.)*)'$/), k = kind && kind.match(/^'(\w+)'$/); if (!lit || !k) continue;
    const says = wordsKind(lit[1]);
    if (says === 'done') assert.ok(k[1] === 'done' || k[1] === 'sent' || /^(nothing|only|already)/i.test(lit[1]), `${at}: "${lit[1]}" is ${k[1]}`);
    if (k[1] === 'done') assert.notStrictEqual(says, 'problem', `${at}: "${lit[1]}"`);
    if (says === 'problem') assert.strictEqual(k[1], 'problem', `${at}: "${lit[1]}"`);
  }
});

test('what was caught is a failure: never shown as done, sent or what to do first', () => {
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.js') && x !== 'popup.js')) for (const l of read(f).split('\n')) {
    assert.doesNotMatch(l, /catch \((\w+)\) \{[^}]*toast\([^}]*'(done|sent|hint)'/, `${f}: ${l.trim().slice(0, 120)}`);
  }
});

test('one pop-up system: the strip, the Undo bar and the note are gone; the page has both places to read from', () => {
  for (const f of ['index.html', 'style.css', 'theme.css', 'todo.js', 'shell.js']) assert.doesNotMatch(read(f), /#(toast|undo|failnote)\b(?!\.js)|id="(toast|undo|failnote)"/, f);
  assert.match(read('index.html'), /<div id="pops"><div class="popz" role="alert"><\/div><div class="popz" role="status" aria-live="polite"><\/div><\/div>/);
  const todo = read('todo.js');
  assert.match(todo, /U = \{ msg, commit, undo, nos, t: setTimeout\(flushUndo, 5000\) \}/, 'still 5 seconds');
  assert.doesNotMatch(todo, /queueUndo\([^\n]*(confirmed|approved|rejected)`/, 'nothing is called done before it is saved');
  assert.match(read('style.css'), /\.pop\.undo::after\{[^}]*animation:unw 5s linear/);
  assert.match(read('app.js'), /function loginView\(msg\) \{\n\s*clearPops\(\)/);
});

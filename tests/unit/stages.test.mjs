// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.116.0: stages as beads on a thread (beads.js stageLine and stageList): a member's payment, a family's request (calm, blue) and
// paying a family (web/admin/paystages.js). Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { stageAt, stageLine, stageList } from '../../web/member/beads.js';
import { quietState, quietSteps } from '../../web/member/quiet.js';
import { sentences } from '../../web/member/status.js';
import { payLine, payStages } from '../../web/admin/paystages.js';

const read = (p) => readFileSync(new URL(`../../web/${p}`, import.meta.url), 'utf8');
const app = read('member/app.js'), css = read('member/theme.css'), payouts = read('admin/payouts.js');
const cut = (name) => { const i = app.search(new RegExp(`^(?:const ${name} =|function ${name}\\()`, 'm')); assert.ok(i >= 0, name); const s = app.slice(i); return s.slice(0, s.startsWith('function') ? s.indexOf('\n}\n') + 2 : s.search(/;\n/) + 1); };
const count = (h, re) => (h.match(re) || []).length;
/** The list as [state, words, day], and which step says it is the current one. */
const items = (h) => [...h.matchAll(/<li class="(\w*)"( aria-current="step")?>(.*?)<\/li>/g)].map((m) => [m[1], m[3].replace(/<small>.*/, '').replace(/<[^>]+>/g, ''), (/<small>(.*?)<\/small>/.exec(m[3]) || [])[1] || '', !!m[2]]);
const now = (h) => items(h).filter((x) => x[3]).map((x) => x[1]);

const T0 = Date.parse('2026-12-05T08:00Z'), msOf = (v) => (v ? Date.parse(v) : 0);
/** The page's own functions, with made-up helpers. */
function page(lang = 'en', ME = {}, REP_BLOCKED = false) {
  const t = (s, v = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
  const names = ['payThread', 'trackCard', 'quietStepsHtml', 'twoNames', 'requestCard', 'finalWords', 'heldCard', 'repAgain'];
  const env = { ME, REP_BLOCKED, t, esc: (x) => String(x ?? ''), rand: (n) => `R${n}`, num: (n) => String(n), forHtml: () => 'for the late Example', shortDay: (v) => (v ? `day ${String(v).slice(8, 10)}` : ''), getLang: () => lang, msOf, nameCase: (x) => x,
    beadIcon: (n) => `<svg data-icon="${n}"></svg>`, stageLine, stageList, quietState: (r) => quietState(r, T0, msOf), quietSteps, sentences, notCounted: () => 'NOT COUNTED', sentHtml: () => '', letterHtml: () => '', nameMismatchHtml: () => 'NAMES DIFFER', holdStopHtml: () => 'HOLD', Date: { now: () => T0 } };
  return new Function(...Object.keys(env), `${names.map(cut).join('\n')}\nreturn { trackCard, requestCard, quietStepsHtml, payThread };`)(...Object.values(env));
}
const pay = (status) => ({ no: 'P-9001', amount: 75, status });
const CHEER = /bd-g|bd-k|class="tk|animation|class="rg"|\bgo\b/; // gold, green, a tick, movement, a ring

test('a payment being checked: a tick, then gold in a ring, small beads half way on, the last one empty', () => {
  const h = page().trackCard(pay('to-check'));
  assert.deepStrictEqual(items(h).map((x) => x.slice(0, 2)), [['done', 'Sent'], ['now', 'Being checked'], ['', 'Confirmed']]);
  assert.deepStrictEqual(now(h), ['Being checked']);
  assert.deepStrictEqual([count(h, /class="tk"/g), count(h, /class="rg"/g), count(h, /class="em"/g)], [1, 1, 1]);
  const xs = [...h.matchAll(/<g class="sb"[^>]*><circle class="bd-\w" cx="([\d.]+)"/g)].map((m) => Number(m[1]));
  assert.ok(xs.some((x) => x > 150) && Math.max(...xs) <= 200, 'half way from 150 to 250, no further');
  assert.match(h, /<ol class="steps bsl">/);
});

test('a confirmed payment: the last bead is gold in its ring with a tick, and the thread is full', () => {
  const h = page().trackCard(pay('confirmed'));
  assert.ok(items(h).every((x) => x[0] === 'done')); assert.deepStrictEqual(now(h), ['Confirmed']);
  assert.deepStrictEqual([count(h, /class="tk"/g), count(h, /class="tk ink"/g), count(h, /class="rg"/g), count(h, /class="em"/g), count(h, /th off/g)], [2, 1, 1, 0, 0]);
  assert.strictEqual(page().trackCard(pay('rejected')), 'NOT COUNTED');
});

test('the small beads come once, one after the other, and only where the phone allows movement', () => {
  assert.match(page().trackCard(pay('to-check')), /class="bst go"/);
  assert.match(css, /@media \(prefers-reduced-motion:no-preference\)\{\.bst\.go \.sb\{animation:stbead \.3s [^}]*both\}\}/);
  assert.strictEqual(count(css, /animation:stbead/g), 1);
  assert.ok(!/stbead[^}]*infinite/.test(css));
  assert.ok(!/ldpulse/.test(read('member/style.css').split('\n').filter((l) => /steps/.test(l)).join('')), 'the old pulse is gone');
});

test('long words: in zu, xh, st and tn a payment goes down the card, still in its own colours', () => {
  const h = page('zu').trackCard(pay('to-check'));
  assert.match(h, /<ol class="steps bsl down">/); assert.ok(!/calm|<svg/.test(h));
  assert.deepStrictEqual(now(h), ['Being checked']);
});

test('a grieving family: their payment is calm too', () => {
  for (const st of ['to-check', 'confirmed']) { const h = page().trackCard(pay(st), true); assert.match(h, /bsl down calm/); assert.doesNotMatch(h, CHEER, st); }
  assert.match(app, /receiptCard\(newest\) : trackCard\(newest, calm\)/);
});

test('a family\'s request: the steps and words as before, the day beside each, nothing cheerful', () => {
  const base = { no: 'C-9001', person: 'Example Person', received: '2026-12-01', checked: '2026-12-02' };
  const at = (r) => page().requestCard({ ...base, ...r });
  const pending = at({ status: 'pending', checked: '' }), paying = at({ status: 'approved', due: '2026-12-07' }), waits = at({ status: 'approved', opens: '2026-12-09' }), paid = at({ status: 'paid', paid: '2026-12-10' });
  assert.deepStrictEqual(items(pending), [['done', 'Received', 'day 01', false], ['now', 'Checked', '', true], ['', 'Members paying', '', false], ['', 'Family receives', '', false]]);
  assert.deepStrictEqual(items(paying), [['done', 'Received', 'day 01', false], ['done', 'Checked', 'day 02', false], ['now', 'Members paying', 'until day 07', true], ['', 'Family receives', '', false]]);
  assert.deepStrictEqual(items(waits).map((x) => [x[0], x[2]]), [['done', 'day 01'], ['done', 'day 02'], ['now', ''], ['', '']]);
  assert.deepStrictEqual(items(paid).map((x) => x[0]), ['done', 'done', 'done', 'done']); assert.deepStrictEqual(items(paid)[3].slice(1), ['Family receives', 'day 10', true]);
  for (const h of [pending, paying, waits, paid]) { assert.match(h, /<ol class="steps bsl down calm">/); assert.doesNotMatch(h, CHEER); assert.ok(!h.includes('<svg')); }
});

test('names being checked: Checked is held with "!"; rejected and disputed cards have no steps', () => {
  const p = page(), held = p.requestCard({ no: 'C-9002', person: 'Example', status: 'pending', why: 'name-hold', received: '2026-12-01', listName: 'A B', certName: 'C D' });
  assert.deepStrictEqual(items(held).map((x) => [x[0], x[1], x[3]]), [['done', 'Received', false], ['held', '!Checked', true], ['', 'Members paying', false], ['', 'Family receives', false]]);
  assert.ok(held.includes('Names being checked') && held.includes('The names do not match yet')); assert.doesNotMatch(held, CHEER);
  for (const r of [{ status: 'rejected' }, { status: 'disputed' }, { status: 'disputed', again: true }, { status: 'rejected', why: 'name' }, { status: 'rejected', why: 'hold', hold: {} }]) assert.strictEqual(items(p.requestCard({ no: 'C-9003', ...r })).length, 0, JSON.stringify(r));
});

test('2.125.0: no bead picture on Report a Death, whatever the request says; every one has a WhatsApp button, filled when something is asked', () => {
  const p = page(), r = { no: 'C-9001', person: 'Example', status: 'pending', received: '2026-12-01' };
  for (const more of [{}, { why: 'name-hold', listName: 'A B', certName: 'C D' }, { status: 'approved' }, { status: 'approved', sent: 100 }, { status: 'paid', amount: 9000, paid: '2026-12-03' }, { status: 'disputed' }, { status: 'rejected' }, { status: 'rejected', why: 'name' }, { status: 'rejected', why: 'hold', hold: {} }]) {
    const h = p.requestCard({ ...r, ...more }), asks = more.why === 'name-hold' || more.why === 'name';
    assert.doesNotMatch(h, /<svg|candle/, JSON.stringify(more)); assert.doesNotMatch(h, CHEER);
    assert.ok(h.includes(`<a class="btn${asks ? '' : ' btn2'} hide" id="rqwa-C-9001"`), JSON.stringify(more)); assert.strictEqual(count(h, /Request C-9001/g), 1);
  }
  // Not accepted for the names: reporting again is the filled button, WhatsApp the second one. When it cannot be reported again, WhatsApp is the filled one.
  const no = 'C-9001', bad = { ...r, status: 'rejected', why: 'name' }, card = (me, blocked) => page('en', me, blocked).requestCard(bad), wa = '<a class="btn hide" id="rqwa-C-9001"';
  for (const me of [{ family: [{ nameRejectedNo: no }] }, { family: [{ requestNo: no }] }, { mainNameRejectedNo: no }]) { const h = card(me); assert.match(h, /<button class="btn" type="button" data-again>Report a Death<\/button>/, JSON.stringify(me)); assert.ok(!h.includes(wa)); }
  const again = { family: [{ nameRejectedNo: no }] }; assert.ok(!card(again, true).includes('data-again') && card(again, true).includes(wa), 'reporting is blocked');
  // Nobody found: that person is no longer on the list, or this is an older request (the server keeps only the newest refused number).
  for (const me of [{}, { family: [{ nameRejectedNo: 'C-9002' }] }, { family: [{ nameRejectedNo: no, requestNo: 'C-9002' }] }, { family: [{ nameRejectedNo: no, deceasedAt: '2026-11-30' }] }, { mainNameRejectedNo: no, mainRequestNo: 'C-9002' }]) assert.ok(!card(me).includes('data-again') && card(me).includes(wa), JSON.stringify(me));
  assert.doesNotMatch(p.requestCard({ ...r, status: 'rejected' }), /data-again/);
  const q = p.quietStepsHtml({ ...r, received: '2026-12-01' }, 'checking');
  assert.match(q, /<ol class="qsteps bsl down calm">/); assert.doesNotMatch(q, /svg/); assert.doesNotMatch(q, CHEER);
  assert.strictEqual(p.quietStepsHtml(r, 'rejected'), '');
});

test('the calm colours: blue only, no gold, no tick and no movement', () => {
  const rules = css.split('\n').filter((l) => /\.calm li|\.calm li:/.test(l)).join('\n');
  assert.ok(rules.length > 100); assert.doesNotMatch(rules, /bd-g|bd-o|bd-k|gold|tickmark\)|animation/);
  assert.match(css, /\.calm li\.done i\{background:var\(--bd-b\)/);
});

/* ---------- paying a family (admins) ---------- */
const LIST = ['a', 'b', 'c'].map((n) => ({ name: `Admin ${n}`, email: `${n}@example.com` }));
const yes = (...who) => who.map((n) => ({ email: `${n}@example.com`, version: 1 }));
const req = (approvals, more = {}) => ({ no: 'C-9001', payout: { version: 1, amount: 2000, approvals, ...more } });
const states = (x, o) => payStages(x, { list: LIST, ...o }).map((s) => s.state);
const say = (x, o) => items(payLine(x, { list: LIST, ...o })).map((i) => i[1]);

test('0, 1 and 2 approvals: the bead is empty, half and whole, with the count in it', () => {
  const none = payLine(req([]), { list: LIST }), one = payLine(req(yes('a')), { list: LIST }), two = payLine(req(yes('a', 'b')), { list: LIST });
  assert.deepStrictEqual(states(req([])), ['done', 'now', '', '']); assert.match(none, />0\/2<\/text>/); assert.ok(!/class="bd-g" d="M/.test(none));
  assert.match(one, />1\/2<\/text>/); assert.match(one, /class="bd-g" d="M112\.5 /, 'filled to the middle of the bead');
  assert.deepStrictEqual(say(req(yes('a'))), ['Fill in (done)', 'Approve: 1 of 2 approved', 'Pay', 'Proof']);
  assert.deepStrictEqual(states(req(yes('a', 'b'))), ['done', 'done', 'now', '']); assert.ok(!two.includes('</text>'));
  assert.deepStrictEqual([now(one), now(two)], [['Approve: 1 of 2 approved'], ['Pay']]);
});

test('only what the server counts: this version, people on the list, each once; one person is never enough', () => {
  const got = (a, list = LIST) => payStages(req(a), { list })[1].got;
  assert.strictEqual(got([...yes('a'), { email: 'b@example.com', version: 0 }]), 1);
  assert.strictEqual(got([...yes('a'), ...yes('a')]), 1);
  assert.strictEqual(got(yes('a', 'z')), 1);
  assert.deepStrictEqual(states(req(yes('a')), { list: LIST.slice(0, 1) }), ['done', 'now', '', ''], 'a super admin alone never makes it whole');
  assert.ok(!/superAdmin|confirmsAlone|superAlone/.test(read('admin/paystages.js')));
});

test('approved but it may not be paid now: Pay waits with "!"', () => {
  assert.deepStrictEqual(states(req(yes('a', 'b')), { stop: true }), ['done', 'done', 'held', '']);
  const h = payLine(req(yes('a', 'b')), { list: LIST, stop: true }); assert.match(h, />!<\/text>/); assert.deepStrictEqual(now(h), ['!Pay (waiting)']);
});

test('parts and the release: the proof of the part before comes first, then the next one starts again', () => {
  const part = (n, proof, more) => ({ n, amount: 2000, ...(proof ? { proof: { file: 'x' } } : {}), ...more });
  assert.strictEqual(payStages({}, { list: LIST }), null); assert.strictEqual(payLine({}, { list: LIST }), '');
  assert.deepStrictEqual(states({}, { canFill: true }), ['now', '', '', '']);
  assert.deepStrictEqual(states({ parts: [part(1)] }, { canFill: true }), ['done', 'done', 'done', 'now']);
  assert.deepStrictEqual(states({ parts: [part(1, true)] }, { canFill: true }), ['now', '', '', '']);
  assert.deepStrictEqual(states({ parts: [part(1, true)] }), ['done', 'done', 'done', 'done']);
  assert.deepStrictEqual(states({ parts: [part(1, true)], ...req(yes('a')) }), ['done', 'now', '', '']);
  assert.deepStrictEqual(states({ parts: [part(1, true, { final: true }), part(2, false, { release: true })] }), ['done', 'done', 'done', 'now']);
});

test('the admins\' page shows it and keeps every step; the new file is kept on the phone', () => {
  assert.strictEqual(count(payouts, /payLine\(x/g), 3);
  assert.match(payouts, /if \(ownFamily\(x\)\) return head \+/);
  assert.doesNotMatch(payLine(req(yes('a')), { list: LIST }), /bst go|animation/, 'no movement on the admins\' death screens');
  assert.match(read('admin/sw.js'), /const SHELL = \[[^\]]*'paystages\.js'/);
});

test('the words are a list in HTML, the drawing is hidden from screen readers, and Big and clear keeps plain steps', () => {
  const h = stageLine([{ label: 'One', state: 'done' }, { label: 'Two', state: '' }]);
  assert.match(h, /<svg class="beadsvg stages"[^>]*aria-hidden="true"/); assert.ok(!/One|Two/.test(h.split('</svg>')[0]));
  assert.doesNotMatch(h, /#[0-9A-Fa-f]{3,6}\b/);
  assert.strictEqual(stageAt([{ state: 'done' }, { state: 'done' }, { state: '' }]), 1);
  assert.match(css, /:root\[data-look="clear"\] \.bst>\.beadsvg\{display:none\}/);
  assert.strictEqual(css, read('admin/theme.css')); assert.strictEqual(read('member/beads.js'), read('admin/beads.js'));
});

test('2.120.0: a family that took an earlier payment as its last one reads that it was the final payment', () => {
  const r = { no: 'C-9001', status: 'paid', amount: 9000, received: '2026-11-20', checked: '2026-11-21', paid: '2026-12-03' }, last = /This was the final payment, as agreed with your family\. We are keeping you in our thoughts\./;
  assert.doesNotMatch(page().requestCard(r), last);
  const h = page().requestCard({ ...r, final: true });
  assert.match(h, last); assert.match(h, /9000/); assert.doesNotMatch(h, /so far/);
  assert.doesNotMatch(page().requestCard({ ...r, status: 'approved', final: true }), last);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.122.0: the join link (/join and /?go=join), the preview WhatsApp shows with a link to the member site, and "Know before you join" on
// the Join page (the day support starts and the costs, from the society's own figures). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import vm from 'node:vm';
import { readFileSync, statSync } from 'node:fs';
import * as w from '../../supabase/functions/api/lib/waiting.js';
import { joinFrom, JOIN_WAIT } from '../../web/member/waitwords.js';

const at = (p) => new URL('../../' + p, import.meta.url), read = (p) => readFileSync(at(p), 'utf8');
const app = read('web/member/app.js'), html = read('web/member/index.html'), member = JSON.parse(read('firebase.json')).hosting.find((h) => h.target === 'member');
const AVOID = /\b(polic(y|ies)|premiums?|claims?|payouts?|cover(ed|s)?|guaranteed?|insured)\b/i;

/* ---------- the address ---------- */
test('/join opens the start page (no second copy), and is asked for again like it', () => {
  const [r, ...more] = member.rewrites; assert.deepStrictEqual(more, []);
  assert.deepStrictEqual(r, { source: '/@(join|Join|JOIN)', destination: '/index.html' });
  assert.deepStrictEqual(member.headers.find((h) => h.source === r.source).headers, [{ key: 'Cache-Control', value: 'no-cache' }]);
  assert.strictEqual(JSON.parse(read('firebase.json')).hosting.find((h) => h.target === 'admin').rewrites, undefined);
});

test('every file the page loads is found from /join: no address starts with a folder or goes up', () => {
  for (const m of html.matchAll(/<(?:link|script|img|source)\b[^>]*?\s(?:href|src)="([^"]+)"/g)) assert.doesNotMatch(m[1], /^(\.\.|[^#/]+\/)/, m[1]);
  assert.match(read('web/member/ui.js'), /register\('sw\.js'\)/);
});

/** Runs the join link's own code from app.js as a phone would: where it lands, and the address left behind. */
async function open(address, { token = '', viewing = '', tapped = false } = {}) {
  const src = app.slice(app.indexOf('(async () => {', app.indexOf('* 2.122.0, the join link')), app.indexOf('/*\n * "Pay here" link'));
  const u = new URL(address, 'https://site.test'), out = { shown: '', url: address, state: null };
  const c = { URLSearchParams, location: { search: u.search, pathname: u.pathname, hash: u.hash }, member: { token, viewing }, ASKED: 0, LANG_READY: null, JOIN_PATH: vm.runInNewContext(app.match(/const JOIN_PATH = ([^;]+);/)[1]),
    history: { state: { v: 'home', d: 0 }, replaceState: (s, _, to) => { out.state = s; out.url = to; } }, show: (v) => { out.shown = v; }, $: () => ({ classList: { contains: () => false } }) };
  if (tapped) c.LANG_READY = { then: (ok) => { c.ASKED += 1; ok(); } }; // another page was opened while the language loaded
  await vm.runInNewContext(src, c);
  await new Promise((ok) => setTimeout(ok, 0));
  return out;
}
test('the join link opens the Join form and leaves a clean address; the society in the address stays', async () => {
  for (const [from, to] of [['/join', '/'], ['/Join', '/'], ['/JOIN', '/'], ['/?go=join', '/'], ['/join?s=test-society', '/?s=test-society'], ['/?s=test-society&go=join', '/?s=test-society'], ['/member/?go=join', '/member/']]) {
    const r = await open(from); assert.deepStrictEqual([r.shown, r.url], ['join', to], from);
    assert.strictEqual(r.state.v, 'home', 'Back goes to Home');
  }
});
test('signed in, or viewing as a member: their own Home, and the address is cleaned all the same', async () => {
  for (const who of [{ token: 't' }, { viewing: 'BP-0101' }]) { const r = await open('/join', who); assert.deepStrictEqual([r.shown, r.url], ['', '/']); }
  assert.strictEqual((await open('/join', { tapped: true })).shown, '', 'never over a page opened meanwhile');
});
test('every other address is left alone by it: pay links, buddy links, sign-in links, "Pay here", a shared proof', async () => {
  for (const x of ['/', '/?pay=abc', '/?buddy=abc', '/?bp=0101&k=abc', '/?go=pay', '/?share=1', '/?s=test-society', '/joining', '/join/more']) { const r = await open(x); assert.deepStrictEqual([r.shown, r.url, r.state], ['', x, null], x); }
});

/* ---------- the saved copy ---------- */
test('/join opens from the copy on the phone, offline too, and is never kept as a page of its own', async () => {
  const src = read('web/member/sw.js');
  for (const v of ['c1', 'dev']) {
    const kept = new Map([['https://site.test/', 'the start page']]), asked = [], on = {}, put = [];
    const abs = (r) => new URL(r.url || r, 'https://site.test/').href;
    let off = false;
    const cache = { match: async (r) => { const x = kept.get(abs(r)); return x && new Response(x); }, put: async (r) => { put.push(abs(r)); } };
    vm.runInNewContext(src.replace("const V = 'dev';", `const V = '${v}';`), { self: { location: { origin: 'https://site.test' }, addEventListener: (k, f) => { on[k] = f; } }, caches: { open: async () => cache }, URL, Response, fetch: async (r) => { asked.push(r.url); if (off) throw new TypeError('offline'); return new Response('from the server'); } });
    const go = (path) => new Promise((ok, bad) => on.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://site.test' + path }, respondWith: (p) => p.then((r) => r.text()).then(ok, bad) }));
    assert.strictEqual(await go('/join'), v === 'dev' ? 'from the server' : 'the start page'); assert.strictEqual(asked.length, v === 'dev' ? 1 : 0);
    off = true; for (const p of ['/join', '/Join', '/join?s=test-society']) assert.strictEqual(await go(p), 'the start page', p);
    assert.deepStrictEqual(put, []);
  }
});

/* ---------- the preview ---------- */
const og = (k) => (html.match(new RegExp(`<meta (?:property|name)="${k}" content="([^"]*)">`)) || [])[1];
test('the preview is in the page itself (WhatsApp runs no scripts), honest, and fine beside a private link', () => {
  assert.ok(html.indexOf('og:title') < html.indexOf('</head>'));
  assert.deepStrictEqual([og('og:type'), og('og:locale'), og('twitter:card')], ['website', 'en_ZA', 'summary_large_image']);
  assert.strictEqual(og('og:title'), 'Busizwe Phuthuma Burial Society');
  const words = og('og:description'); assert.ok(words.length <= 125, 'short enough for a phone');
  assert.match(words, /R65 once to join, then R75 only when a death happens\. Not insurance\.$/);
  for (const x of [og('og:title'), words, og('og:image:alt'), read('tools/posts/share.html').replace(/^[\s\S]*<\/head>/, '')]) assert.doesNotMatch(x, AVOID);
  // One address for every link would send people who open it there, away from the pay link or the join link.
  assert.strictEqual(og('og:url'), undefined);
});
test('the preview picture: a full address, 1200 x 630, a JPG small enough for WhatsApp, and never downloaded by the app', () => {
  const file = og('og:image').replace('https://society-app-a8c32.web.app/', ''); assert.strictEqual(file, 'share.jpg');
  const b = readFileSync(at('web/member/' + file)); assert.ok(statSync(at('web/member/' + file)).size < 250 * 1024);
  assert.strictEqual(b.readUInt16BE(0), 0xffd8);
  let i = 2; while (![0xc0, 0xc2].includes(b[i + 1])) i += 2 + b.readUInt16BE(i + 2);
  assert.deepStrictEqual([b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)], [1200, 630]);
  assert.deepStrictEqual([og('og:image:width'), og('og:image:height')], ['1200', '630']);
  assert.ok(!read('web/member/sw.js').includes('share.jpg'));
});

/* ---------- Know before you join ---------- */
test('the day support starts is the server’s own rule for someone who joins that day', () => {
  const three = '2026-12-29', soc = { waitFrom: '2026-11-30', wait3From: three };
  for (const [day, from] of [['2026-12-30', '2027-03-30'], ['2027-01-05', '2027-04-05'], ['2027-01-31', '2027-04-30'], ['2027-11-30', '2028-02-29']]) {
    assert.strictEqual(joinFrom(three, day), from);
    assert.strictEqual(w.supportedFrom(w.mainEntry({ joinedAt: new Date(day + 'T08:00:00Z') }), soc), from, 'and what the member then reads on Home');
  }
  assert.deepStrictEqual([joinFrom(three, '2026-12-28'), joinFrom('', '2027-01-05')], ['', ''], 'no day before the three months, or without them');
  assert.doesNotMatch(app.slice(app.indexOf('function paintKnow'), app.indexOf('async function paintJoin')), /addMonths|864e5|setUTC/, 'no second copy of the rule');
});

const card = html.slice(html.indexOf('id="jn-know"'), html.indexOf('id="jn-n"'));
/** The card as app.js paints it with these figures: { shown: the ids not hidden, text: { id: words } }. */
async function paint(j, day = '2026-12-30') {
  const els = {}, $ = (id) => (els[id] ||= { hidden: / hide"/.test((html.match(new RegExp(`<[^>]*id="${id}"[^>]*>`)) || [''])[0]), textContent: null, classList: { toggle: (_, on) => { els[id].hidden = on; }, remove: () => { els[id].hidden = false; } } });
  const from = (n) => app.match(new RegExp(`const ${n} = [^\\n]*`))[0];
  const c = { $, SOC: null, JINFO: j, joinFrom, JOIN_WAIT, waitPhase: (await import('../../web/member/waitwords.js')).waitPhase, threeOn: w.threeOn, today: () => day, joinFacts: async () => j || {}, paintWait: () => {}, beadIcon: () => '', esc: (x) => x,
    t: (s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]), fmtDay: (v) => v, inLang: (x) => x };
  await vm.runInNewContext(`${from('threeDay')}\n${from('threeDate')}\n${from('yearDay')}\n${from('joinPhase')}\n${app.slice(app.indexOf('function paintKnow'), app.indexOf('// While Join is greyed out'))}\npaintJoin()`, c);
  return els;
}
const J = { regFee: 65, levy: 75, payout: 15000, family: 14, open: true, max: 400, full: false, three: '2026-12-29' };

test('the card says the day and the society’s own amounts', async () => {
  const e = await paint({ ...J, regFee: 80, levy: 90 });
  assert.ok(!e['jn-from'].hidden); assert.strictEqual(e['jn-day'].textContent, 'Join today: supported from 2027-03-30');
  assert.strictEqual(e['jn-cost'].textContent, 'Joining fee: R80, paid once');
  assert.strictEqual(e['jn-levy'].textContent, 'R90 each time a death is approved, due within 5 days. You pay while you wait too.');
  assert.strictEqual(e['jn-wait'].textContent, JOIN_WAIT.day); assert.ok(e['jn-full'].hidden);
  assert.ok((await paint({ ...J, regFee: 0 }))['jn-cost'].hidden, 'no fee in use: no line about one');
});
test('the figures could not be read: the page’s own words, with no amount, no date and no length of the wait', async () => {
  const e = await paint(null); assert.deepStrictEqual([e['jn-from'], e['jn-levy'], e['jn-wait'], e['jn-day']], [undefined, undefined, undefined, undefined], 'left as they stand');
  assert.match(card, /class="kfrom hide" id="jn-from"/); assert.doesNotMatch(card.replace(/<!--[\s\S]*?-->/g, ''), /R\d|30 days|three months/);
});
test('no day while the list is full or joining is closed, and that is said first; before the three months, both waits', async () => {
  const full = await paint({ ...J, full: true, waiting: 5 }); assert.ok(full['jn-from'].hidden); assert.match(full['jn-full'].innerHTML, /All 400 places are taken[\s\S]*number 6/); assert.strictEqual(full['jn-wait'].textContent, JOIN_WAIT.on);
  const shut = await paint({ ...J, open: false }); assert.ok(shut['jn-from'].hidden); assert.ok(!shut['jn-full'].hidden); assert.strictEqual(shut['jn-full'].textContent, 'Joining is closed at the moment. Please speak to an admin.');
  const soon = await paint({ ...J, three: '2027-02-01' }); assert.ok(soon['jn-from'].hidden); assert.match(soon['jn-wait'].textContent, /30 days[\s\S]*From 2027-02-01: three months/);
  const none = await paint({ ...J, three: undefined }); assert.ok(none['jn-from'].hidden); assert.strictEqual(none['jn-wait'].textContent, JOIN_WAIT.none);
});
test('the card stands before the form, says "not insurance" and nothing a member may not read; the tick for the rules is as it was', () => {
  assert.ok(html.indexOf('id="jn-know"') < html.indexOf('id="jn-n"'));
  const words = [...card.matchAll(/>([^<>]+)</g)].map((m) => m[1]).join(' ');
  assert.match(words, /This is not insurance: what a family receives depends on members paying\./);
  for (const x of [words.replace('not insurance', ''), ...Object.values(JOIN_WAIT)]) { assert.doesNotMatch(x, AVOID); assert.doesNotMatch(x, /insurance/i); }
  assert.match(html, /<input type="checkbox" id="jn-ok"><span>I accept the rules\.<\/span>/);
});

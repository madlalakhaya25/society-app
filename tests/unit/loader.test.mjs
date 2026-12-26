// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.60.0: the loader (the moving picture while a page loads) is a society setting only a super admin changes, with six choices and
// the bead one as the default (2.80.0: the diamond filling in turn, in place of the ring). Both sites carry the same pieces and draw every choice. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminSetLoader } from '../../supabase/functions/api/lib/adminsuper.js';
import { LOADERS as SERVER_LOADERS, DEFAULT_LOADER as SERVER_DEFAULT } from '../../supabase/functions/api/lib/rules.js';
import { LOADERS, DEFAULT_LOADER, LOADER_INNER, currentLoader, loaderSvg } from '../../web/member/ui.js';

const web = (p) => readFileSync(new URL(`../../web/${p}`, import.meta.url), 'utf8');
const S = 'societies/demo';
const admin = (n, role = 'full', extra = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role, popia: { version: '1' }, ...extra });
const as = (n, data) => ({ auth: { token: { email: `${n}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
let docs;
test.beforeEach(() => {
  docs = {
    [S]: { name: 'Demo', look: 'shweshwe' },
    [`${S}/admins/boss@test.local`]: admin('boss', 'full', { super: true }),
    [`${S}/admins/full@test.local`]: admin('full'),
    [`${S}/admins/lim@test.local`]: admin('lim', 'limited', { super: true }), // super on a limited admin counts for nothing
  };
  env.db = memDb(docs);
});
const logs = () => Object.keys(docs).filter((p) => p.startsWith(`${S}/log/`)).map((p) => docs[p]);

test('the nine loaders, the same on the server and both sites, with Beads filling as the default', () => {
  assert.deepStrictEqual(SERVER_LOADERS, ['beads', 'comet', 'draw', 'ripple', 'hands', 'shine', 'circle', 'gold', 'motto']);
  assert.deepStrictEqual(LOADERS.map(([k]) => k), SERVER_LOADERS);
  assert.deepStrictEqual(LOADERS.map(([, n]) => n), ['Beads filling (today)', 'Comet orbit', 'Drawing ring', 'Heartbeat ripple', 'Three hands', 'Shine and bar', 'Community circle', 'Gathering gold', 'Motto ring']);
  assert.strictEqual(SERVER_DEFAULT, 'beads');
  assert.strictEqual(DEFAULT_LOADER, 'beads');
  assert.strictEqual(currentLoader(), 'beads', 'nothing remembered on this phone: Beads filling');
  assert.strictEqual(web('member/ui.js'), web('admin/ui.js'));
});

test('only a super admin saves the loader; full and limited admins are refused and nothing changes', async () => {
  await assert.rejects(adminSetLoader(as('full', { loader: 'comet' })), /Only a super admin/);
  await assert.rejects(adminSetLoader(as('lim', { loader: 'comet' })), /Only full admins/);
  await assert.rejects(adminSetLoader({ data: { sid: 'demo', loader: 'comet' } }), /sign in/);
  assert.strictEqual(docs[S].loader, undefined);
  assert.deepStrictEqual(logs(), []);
  assert.deepStrictEqual(await adminSetLoader(as('boss', { loader: 'comet' })), { ok: true, loader: 'comet' });
  assert.strictEqual(docs[S].loader, 'comet');
  assert.strictEqual(docs[S].look, 'shweshwe', 'the rest of the society is kept');
  assert.deepStrictEqual(logs().map((l) => [l.admin, l.action, l.details]), [['Admin boss', 'Set the loading picture', 'comet']]);
});

test('only the nine names are saved', async () => {
  for (const bad of ['', 'sunrise', 'COMET', 'comet ', null, 3, ['comet'], '<b>x</b>']) {
    await assert.rejects(adminSetLoader(as('boss', { loader: bad })), /Choose one of the loaders/, String(bad));
  }
  assert.strictEqual(docs[S].loader, undefined);
  for (const k of SERVER_LOADERS) {
    await adminSetLoader(as('boss', { loader: k }));
    assert.strictEqual(docs[S].loader, k);
  }
});

test('both sites have the same loader pieces inside .ldlogo, and the class is put on #loader as soon as ui.js runs', () => {
  for (const site of ['member', 'admin']) {
    const html = web(`${site}/index.html`);
    assert.ok(html.includes(`<div class="ldlogo" aria-hidden="true">${LOADER_INNER}</div>`), `${site}: .ldlogo has the pieces`);
    assert.match(html, /<p id="loadtxt">Loading…<\/p>/, `${site}: "Loading…" stays (read out on every loader)`);
    assert.match(web(`${site}/style.css`), /\.ldlogo\{[^}]*font-size:\d+px/, `${site}: the logo's size is the em the loaders are drawn in`);
  }
  const ui = web('member/ui.js');
  assert.match(ui, /\napplyLoader\(\);\n/, 'applied when the file loads, from what the phone remembered (before signing in)');
  assert.match(ui, /LS\.set\('loader-soc'/);
  assert.match(web('member/app.js'), /setSocietyLoader\(SOC\.loader\)/);
  assert.match(web('admin/app.js'), /setSocietyLoader\(S\.soc\.loader\)/);
  assert.match(web('admin/formembers.js'), /superAdmin\(\) && \['loader', 'Loading picture'/); // 2.91.2: in Society settings, still super admins only
});

test('theme.css (the same on both sites) draws every loader, with its movements, and stands still for less motion', () => {
  const css = web('member/theme.css');
  assert.strictEqual(css, web('admin/theme.css'));
  const frames = new Set([...css.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]));
  const motion = css.slice(css.lastIndexOf('@media (prefers-reduced-motion:reduce){\n'));
  for (const k of SERVER_LOADERS.filter((x) => x !== 'beads')) {
    const rules = [...css.matchAll(new RegExp(`\\.ld-${k} [^{]*\\{([^}]*)\\}`, 'g'))];
    assert.ok(rules.length >= 2, `${k}: drawn`);
    for (const [, body] of rules) for (const m of body.matchAll(/animation:([\w-]+)/g)) if (m[1] !== 'none') assert.ok(frames.has(m[1]), `${k}: @keyframes ${m[1]}`);
    assert.ok(motion.includes(`.ld-${k} `), `${k}: no movement when the phone asks for less`);
    assert.match(css, new RegExp(`\\.ld-${k} \\.ldlogo\\{margin:`), `${k}: room between its rings and "Loading…"`);
  }
  assert.match(css, /\.ld-shine #loadtxt\{position:absolute;width:1px;height:1px/, 'shine: the words are hidden from the eye only');
  assert.match(css, /\.ldlogo>i,\.ldlogo>svg\{display:none\}/, 'Bead ring: the new pieces stay hidden');
  assert.match(css, /\.ldp \.ldlogo\{width:56px;height:56px;margin:0;font-size:56px\}/, 'the picker shows the logo at 56px');
  assert.match(css, /\.look\{[^}]*min-height:44px/, 'each choice is at least 44px tall');
});

test('2.63.0: Community circle, Gathering gold and Motto ring bring their own drawing, inside the stage, and the super admin can save them', async () => {
  for (const k of ['circle', 'gold', 'motto']) {
    assert.deepStrictEqual(await adminSetLoader(as('boss', { loader: k })), { ok: true, loader: k });
    const svg = loaderSvg(k, 'x');
    assert.match(svg, /^<svg class="ldx" viewBox="0 0 148 148" aria-hidden="true"/, `${k}: one svg on the 148 stage, hidden from screen readers`);
    // Every centre and path start stays at least 4 units inside the stage's edge (the largest piece is 6 units across).
    const nums = [...svg.matchAll(/\b(?:cx|cy)="([\d.]+)"|M([\d.]+),([\d.]+)/g)].flatMap((m) => m.slice(1).filter(Boolean).map(Number));
    for (const n of nums) assert.ok(n >= 4 && n <= 144, `${k}: ${n} inside the stage`);
  }
  assert.strictEqual((loaderSvg('circle').match(/class="pp /g) || []).length, 8, 'eight people');
  assert.strictEqual((loaderSvg('gold').match(/class="spk /g) || []).length, 16, 'sixteen specks');
  assert.match(loaderSvg('motto', 'p'), /<path id="ldmpp"[^>]*\/><text><textPath href="#ldmpp"[^>]*>IZANDLA ZIYAGEZANA · BUSIZWE PHUTHUMA ·<\/textPath>/, 'the motto as real words on a path, with its own id');
  assert.notStrictEqual(loaderSvg('motto', ''), loaderSvg('motto', 'p'), 'the loader and the preview never share an id');
  for (const k of ['comet', 'draw', 'ripple', 'hands', 'shine', 'nope']) assert.strictEqual(loaderSvg(k), '', `${k}: no extra drawing`);
  // 2.80.0: the default draws the bead diamond: thirteen rings, their beads filling one after another; still under less motion.
  const fill = loaderSvg('beads');
  assert.match(fill, /^<svg class="beadsvg ldx" viewBox="0 0 50 50" aria-hidden="true"/);
  assert.deepStrictEqual([(fill.match(/class="bd-e"/g) || []).length, (fill.match(/class="bd-[ngo] ldb"/g) || []).length], [13, 13]);
  assert.match(web('member/theme.css'), /\.ld-beads \.ldb\{animation:none;opacity:1\}/);
  const ui = web('member/ui.js');
  assert.match(ui, /box\.insertAdjacentHTML\('afterbegin', loaderSvg\(l\)\)/, 'only the chosen one is put in the page, before the logo');
  assert.match(ui, /<span class="ldlogo">\$\{loaderSvg\(k, 'p'\)\}\$\{LOADER_INNER\}<\/span>/, 'each preview gets its own');
  const css = web('member/theme.css');
  assert.match(css, /\.ldlogo>svg\.ldx\{position:absolute;left:-\.3043em;top:-\.3043em;width:1\.6087em;height:1\.6087em;overflow:hidden\}/, 'the stage is 148/92 of the logo, centred on it, and clips');
  assert.match(css, /\.ldp\.ld-motto \.ldlogo\{width:72px;height:72px;font-size:72px\}/, 'the motto preview is big enough to read');
  assert.match(css, /\.ld-circle \.ldx \*,\.ld-gold \.ldx \*,\.ld-motto \.ldx \*\{animation:none\}/, 'a still frame for less motion');
  for (const k of ['circle', 'gold', 'motto']) assert.doesNotMatch(css.match(new RegExp(`\\.ld-${k} [^{]*\\{[^}]*\\}`, 'g')).join(''), /#[0-9a-f]{3,6}\b/i, `${k}: colours from the look only`);
});

// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.60.0: the loader (the moving picture while a page loads) is a society setting only a super admin changes, with six choices and
// Bead ring (the one the app always had) as the default. Both sites carry the same pieces and draw every choice. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminSetLoader } from '../../supabase/functions/api/lib/adminsuper.js';
import { LOADERS as SERVER_LOADERS, DEFAULT_LOADER as SERVER_DEFAULT } from '../../supabase/functions/api/lib/rules.js';
import { LOADERS, DEFAULT_LOADER, LOADER_INNER, currentLoader } from '../../web/member/ui.js';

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

test('the six loaders, the same on the server and both sites, with Bead ring (today\'s) as the default', () => {
  assert.deepStrictEqual(SERVER_LOADERS, ['beads', 'comet', 'draw', 'ripple', 'hands', 'shine']);
  assert.deepStrictEqual(LOADERS.map(([k]) => k), SERVER_LOADERS);
  assert.deepStrictEqual(LOADERS.map(([, n]) => n), ['Bead ring (today)', 'Comet orbit', 'Drawing ring', 'Heartbeat ripple', 'Three hands', 'Shine and bar']);
  assert.strictEqual(SERVER_DEFAULT, 'beads');
  assert.strictEqual(DEFAULT_LOADER, 'beads');
  assert.strictEqual(currentLoader(), 'beads', 'nothing remembered on this phone: Bead ring');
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

test('only the six names are saved', async () => {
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
  assert.match(web('admin/pictures.js'), /superAdmin\(\) \? `<div class="card"><h2>Loading picture<\/h2>/);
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

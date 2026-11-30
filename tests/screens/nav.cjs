// Back navigation check: every inner screen has a Back button, and the phone's Back button returns to the screen before.
// Nothing talks to the real server: mock.cjs answers every call.
//
// Run from the repo root (same server as the screens check):
//   (cd web && python3 -m http.server 8770 --bind 127.0.0.1) &
//   NODE_PATH=$(npm root -g) node tests/screens/nav.cjs
// Exit code 1 when something fails.
const { chromium } = require('playwright');
const handle = require('./mock.cjs');
const BASE = process.env.BASE || 'http://127.0.0.1:8770';
const fails = [];
const ok = (cond, msg) => { if (!cond) { fails.push(msg); console.log('FAIL: ' + msg); } else console.log('ok: ' + msg); };

const go = (pg, v) => pg.evaluate((v) => {
  const b = document.createElement('button'); b.dataset.go = v; b.style.display = 'none';
  document.body.appendChild(b); b.click(); b.remove();
}, v);
const seen = (pg, sel) => pg.waitForSelector(sel, { timeout: 4000 }).then(() => true, () => false);

(async () => {
  const browser = await chromium.launch();
  const issues = [];
  const make = async (init, arg) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: 'block', hasTouch: true, isMobile: true });
    await ctx.route('http://127.0.0.1:54321/**', (r) => (r.request().method() === 'OPTIONS'
      ? r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
      : handle(r, issues)));
    await ctx.addInitScript(init, arg);
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => fails.push('pageerror: ' + e.message));
    return pg;
  };

  // Member, signed out: Pay asks for sign-in; Back returns to the start page.
  const m = await make(() => {});
  await m.goto(`${BASE}/member/index.html`); await m.waitForTimeout(800);
  await go(m, 'pay'); ok(await seen(m, '#v-signin:not(.hide)'), 'member: Pay shows the sign-in screen when signed out');
  await m.click('#v-signin .backtop'); ok(await seen(m, '#v-home:not(.hide)'), 'member: Back on the sign-in screen returns to the start page');

  // Member, signed in.
  const tok = 'e30.' + Buffer.from(JSON.stringify({ bp: 'BP-0101', role: 'member' })).toString('base64url') + '.s';
  const s = await make((t) => { sessionStorage.setItem('memberToken', JSON.stringify(t)); }, tok);
  await s.goto(`${BASE}/member/index.html`); await s.waitForTimeout(1200);
  for (const v of ['pay', 'family', 'report', 'find', 'join', 'status']) {
    await go(s, v); await s.waitForTimeout(500);
    ok(await s.$(`#v-${v} .backtop`) !== null, `member: ${v} screen has a Back button`);
    await go(s, 'home');
  }
  await go(s, 'family'); await seen(s, '#v-family:not(.hide)');
  await s.click('#v-family .backtop'); ok(await seen(s, '#v-home:not(.hide)'), 'member: the Back button on Your family returns to the start page');
  await go(s, 'pay'); await seen(s, '#v-pay:not(.hide)');
  await s.goBack(); ok(await seen(s, '#v-home:not(.hide)'), "member: the phone's Back button on the pay screen returns to the start page");

  // Admin, signed in.
  const a = await make(() => { localStorage.setItem('adminSession', JSON.stringify({ access: 'x', refresh: 'y', exp: Date.now() + 864e5, email: 'owner@example.com' })); });
  await a.goto(`${BASE}/admin/index.html`); await a.waitForTimeout(1200);
  for (const v of ['todo', 'find', 'calls', 'quick', 'report', 'log', 'add', 'admins', 'send', 'week', 'dups', 'deposits', 'errors', 'usage', 'ideas', 'pin', 'popiastats', 'bank', 'notice', 'tools']) {
    await go(a, v); await a.waitForTimeout(500);
    ok(await a.$('#app .back') !== null, `admin: ${v} page has a Back button`);
  }
  await go(a, 'home'); await a.waitForTimeout(400);
  await go(a, 'find'); await a.waitForSelector('#fq', { timeout: 4000 }).catch(() => {});
  await go(a, 'calls'); await a.waitForTimeout(500);
  await a.goBack(); ok(await seen(a, '#fq'), "admin: the phone's Back button returns from Contributions to Find");
  await a.goBack(); ok(await seen(a, '#hq'), "admin: the phone's Back button returns from Find to Home");

  await browser.close();
  if (fails.length) { console.log(`\n${fails.length} failed`); process.exit(1); }
  console.log('\nBack navigation: all ok');
})();

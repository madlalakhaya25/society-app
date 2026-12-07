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
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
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
  for (const v of ['pay', 'family', 'report', 'history', 'me', 'find', 'join', 'status', 'help']) {
    await go(s, v); await s.waitForTimeout(500);
    ok(await s.$(`#v-${v} .backtop`) !== null, `member: ${v} screen has a Back button`);
    await go(s, 'home');
  }
  // The old how-to videos screen (2.9.0) opens Help, where the videos now are.
  await go(s, 'how'); ok(await seen(s, '#v-help:not(.hide) #how-list details.how'), 'member: an old link to the how-to videos opens Help with the videos'); await go(s, 'home');
  // Signed in, Join and Find my BP number are not on the start page.
  ok(!(await s.isVisible('#tile-join')) && !(await s.isVisible('#tile-find')), 'member: Join and Find my BP number are hidden when signed in');
  await go(s, 'family'); await seen(s, '#v-family:not(.hide)');
  await s.click('#v-family .backtop'); ok(await seen(s, '#v-home:not(.hide)'), 'member: the Back button on Your family returns to the start page');
  await go(s, 'pay'); await seen(s, '#v-pay:not(.hide)');
  await s.goBack(); ok(await seen(s, '#v-home:not(.hide)'), "member: the phone's Back button on the pay screen returns to the start page");

  // Admin, signed in.
  const a = await make(() => { localStorage.setItem('adminSession', JSON.stringify({ access: 'x', refresh: 'y', exp: Date.now() + 864e5, email: 'owner@example.com' })); });
  await a.goto(`${BASE}/admin/index.html`); await a.waitForTimeout(1200);
  for (const v of ['todo', 'find', 'calls', 'quick', 'report', 'log', 'add', 'admins', 'dups', 'deposits', 'ledger', 'usage', 'pin', 'popiastats', 'notice', 'tools', 'reconcile', 'look', 'how', 'more']) {
    await go(a, v); await a.waitForTimeout(500);
    ok(await a.$('#app .back') !== null, `admin: ${v} page has a Back button`);
  }
  // Screens taken away in 2.9.0 still open the nearest screen, so old links and Back keep working.
  for (const [v, sel, what] of [['send', '#fq', 'Find'], ['week', '#ins-prob', 'Insights'], ['errors', '#ins-prob', 'Insights'], ['ideas', '#out', 'More'], ['bank', '#mc-f', 'Money check']]) {
    await go(a, v); ok(await a.waitForSelector(sel, { state: 'attached', timeout: 4000 }).then(() => true, () => false), `admin: the old ${v} screen opens ${what}`);
  }
  // More is a bottom-bar button with the menu in groups, and Sign out at the end.
  await go(a, 'home'); await a.waitForTimeout(400);
  await a.click('#botnav [data-go="more"]'); ok(await seen(a, '#app h2.mg') && await seen(a, '#out'), 'admin: More opens from the bottom bar, in groups, with Sign out');
  await a.click('#app [data-go="pin"]'); await seen(a, '#pn-go'); await a.click('#app .back'); ok(await seen(a, '#app h2.mg'), 'admin: Back on a screen opened from More returns to More');
  await go(a, 'home'); await a.waitForTimeout(400);
  await go(a, 'find'); await a.waitForSelector('#fq', { timeout: 4000 }).catch(() => {});
  await go(a, 'calls'); await a.waitForTimeout(500);
  await a.goBack(); ok(await seen(a, '#fq'), "admin: the phone's Back button returns from Contributions to Find");
  await a.goBack(); ok(await seen(a, '#hq'), "admin: the phone's Back button returns from Find to Home");

  // Money check: a made-up statement (read by a stand-in for the PDF reader) against the made-up app figures.
  const ROWS = [
    'Opening Balance:  R0.00', 'Closing Balance:  R229.00',
    '10/11/2026  Payment Received: Bp 0101  Payment Received  65.00  65.00',
    '11/11/2026  Payment Received: Sipho Dlamini  Payment Received  65.00  130.00',
    '28/11/2026  Payment Received: Bp 0103  Payment Received  75.00  205.00',
    '29/11/2026  Payment Received: Bp 0106  Payment Received  75.00  280.00',
    '30/11/2026  Banking App Immediate Payment: Costs  Digital Payment  -50.00  -1.00  229.00',
  ];
  const mc = await make((rows) => {
    localStorage.setItem('adminSession', JSON.stringify({ access: 'x', refresh: 'y', exp: Date.now() + 864e5, email: 'owner@example.com' }));
    const items = [];
    rows.forEach((r, i) => r.split('  ').forEach((s, j) => items.push({ str: s, transform: [1, 0, 0, 1, 20 + j * 120, 700 - i * 14] })));
    window.pdfjsLib = { GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: async () => ({ getTextContent: async () => ({ items }) }) }) }) };
  }, ROWS);
  await mc.goto(`${BASE}/admin/index.html`); await mc.waitForTimeout(1200);
  await go(mc, 'reconcile'); await mc.waitForSelector('#mc-f', { state: 'attached', timeout: 4000 });
  await mc.setInputFiles('#mc-f', { name: 'statement.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
  ok(await seen(mc, '#mc-out .urow'), 'money check: the statement is read and the comparison is shown');
  const txt = await mc.textContent('#mc-out').catch(() => '');
  ok(/Everything received/.test(txt) && /Balance when cover started/.test(txt), 'money check: shows what came in and the balance when cover started');
  ok(/In the bank, member known, not in the app\s*1 /.test(txt), 'money check: a bank payment the app does not have is listed');
  ok(/In the app, not found in the bank\s*1 /.test(txt), 'money check: an app payment with no bank line is listed');
  ok(/Save this check \(3 matched lines\)/.test(await mc.textContent('#mc-seen').catch(() => '')), 'money check: three matched lines can be saved as dealt with');
  await mc.screenshot({ path: require('path').join(__dirname, 'out', 'nav-money-check.png'), fullPage: true });

  await browser.close();
  if (fails.length) { console.log(`\n${fails.length} failed`); process.exit(1); }
  console.log('\nBack navigation: all ok');
})();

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

const go = (pg, v, extra = {}) => pg.evaluate(([v, extra]) => {
  const b = document.createElement('button'); b.dataset.go = v; Object.assign(b.dataset, extra); b.style.display = 'none';
  document.body.appendChild(b); b.click(); b.remove();
}, [v, extra]);
const seen = (pg, sel) => pg.waitForSelector(sel, { timeout: 4000 }).then(() => true, () => false);
/** 2.95.1: waits until fn (run on the page) is true: what is put back after Back comes a moment after the page. */
const until = (pg, fn, arg) => pg.waitForFunction(fn, arg, { timeout: 5000 }).then(() => true, () => false);

/**
 * 2.95.1 (the owner, 26 Dec 2026: Back went to the main screen and not to the screen before): real journeys. Back, on the page or the
 * phone's, goes to the page before; its button says that page's name; the page is as it was left; a refresh stays on the page.
 */
async function backJourneys(make, tok) {
  const adminPage = async () => {
    const calls = [], pg = await make(() => { localStorage.setItem('adminSession', JSON.stringify({ access: 'x', refresh: 'y', exp: Date.now() + 864e5, email: 'owner@example.com' })); });
    pg.on('request', (r) => { if (r.method() === 'POST') { try { calls.push(JSON.parse(r.postData()).fn); } catch (e) { /* not a call */ } } });
    await pg.goto(`${BASE}/admin/index.html`); await seen(pg, '#todorows .today, #todorows .nextup, #todorows .alldone');
    return { pg, calls };
  };
  const h1 = (pg, words) => until(pg, (w) => ((document.querySelector('#app h1') || {}).textContent || '').startsWith(w), words);
  const label = (pg) => pg.evaluate(() => { const b = document.querySelector('#app .back'); return b ? b.getAttribute('aria-label') || b.textContent.trim() : ''; });
  /** Open inner from outer; Back must say outer's name and go there. */
  const pair = async (pg, outer, head, inner, name) => {
    await go(pg, outer); await h1(pg, head); await go(pg, inner); await pg.waitForFunction((n) => [...document.querySelectorAll('#app .back')].some((b) => (b.getAttribute('aria-label') || b.textContent.trim()).endsWith(n)), name, { timeout: 4000 }).catch(() => {});
    const says = await label(pg); await pg.evaluate(() => document.querySelector('#app .back').click());
    ok(says.endsWith(name) && await h1(pg, head), `admin: ${inner} opened from ${outer}: Back says "${name}" and goes there (it says "${says}")`);
  };
  const { pg: a, calls } = await adminPage();
  await pair(a, 'inbox', 'Approvals', 'payers', 'Approvals'); // was Money
  await pair(a, 'ledger', 'Money ledger', 'quick', 'Money ledger'); // was Money
  await pair(a, 'bankgap', 'Bank and app', 'fixmoney', 'Bank and app'); // was Money
  await pair(a, 'more', 'More', 'log', 'More');
  // Back twice: on the page, then the phone's. The second one never goes forward again.
  await go(a, 'find'); await seen(a, '#fq'); await go(a, 'calls'); await h1(a, 'Money'); await go(a, 'ledger'); await h1(a, 'Money ledger');
  await a.click('#app .back'); await until(a, () => document.querySelector('#app h1').textContent === 'Money'); await a.goBack();
  ok(await seen(a, '#fq'), 'admin: the Back button and then the phone\'s Back go two pages back');
  // Find: the same words and results.
  await a.fill('#fq', 'mok'); await a.waitForSelector('#fres [data-bp]', { timeout: 4000 }).catch(() => {});
  await a.click('#fres [data-bp]'); await seen(a, '#app .back'); await a.click('#app .back');
  ok(await until(a, () => (document.getElementById('fq') || {}).value === 'mok' && !!document.querySelector('#fres [data-bp]')), 'admin: Back on a member returns to Find with the same words and results');
  // 2.124.0: the member page's tabs: a page opened from the More tab, then Back, comes back to More; the arrow keys go through the tabs.
  await a.click('#fres [data-bp]'); await seen(a, '#mt-more'); await a.click('#mt-more'); await a.click('#mp-more [data-go="payers"]', { timeout: 4000 }).catch(() => {}); await until(a, () => !document.getElementById('mt-more')); await a.goBack();
  ok(await seen(a, '#mt-more[aria-selected="true"]') && await seen(a, '#mp-more:not([hidden])'), 'admin: Back on a page opened from More returns to the same tab of the member');
  await a.press('#mt-more', 'ArrowRight'); ok(await seen(a, '#mp-pay:not([hidden])') && await a.evaluate(() => document.activeElement.id === 'mt-pay'), 'admin: the arrow keys go through the tabs');
  // Money: the same scroll place.
  await go(a, 'calls'); await h1(a, 'Money'); await a.waitForTimeout(500); await a.evaluate(() => window.scrollTo(0, 400)); await go(a, 'ledger'); await h1(a, 'Money ledger'); await a.click('#app .back');
  ok(await until(a, () => document.querySelector('#app h1').textContent === 'Money' && Math.abs(scrollY - 400) < 3), 'admin: Back returns to the same place on Money');
  // A picture page can be come back to, and a contribution that was closed is not.
  await a.evaluate(() => document.querySelector('#app [data-prog]').click()); await h1(a, 'Progress picture'); await go(a, 'find'); await seen(a, '#fq'); await a.goBack();
  ok(await h1(a, 'Progress picture'), "admin: the phone's Back returns to a picture page");
  await go(a, 'calls'); await h1(a, 'Money'); await a.evaluate(() => document.querySelector('#app [data-close]').click()); await h1(a, 'Close ');
  for (let i = 0; i < 2; i += 1) { await a.click('#cl-go').catch(() => {}); await a.waitForTimeout(500); }
  ok(await h1(a, 'Money'), 'admin: a contribution closed goes to Money');
  await a.goBack(); ok(await h1(a, 'Progress picture'), 'admin: Back after closing a contribution never returns to its Close page');
  // Approvals: the same tab; coming back never asks for a row's slip or bank line again (that call counts as opening it).
  await go(a, 'inbox'); await seen(a, '#ap .aptabs'); await a.click('#ap [data-apopen="undo:P-0421"]'); await a.waitForTimeout(500);
  const asked = () => calls.filter((c) => c === 'adminApprovalOpen').length, one = asked();
  await go(a, 'ledger'); await h1(a, 'Money ledger'); await a.click('#app .back'); await seen(a, '#ap [data-apopen]'); await a.waitForTimeout(600);
  ok(one === 1 && asked() === 1, 'admin: coming back to an Approvals row does not count as opening it');
  await a.click('[data-aptab="others"]'); await go(a, 'proposals'); await h1(a, 'Society settings'); await a.click('#app .back'); // 2.106.0: a part of Society settings
  ok(await until(a, () => (document.querySelector('.aptabs .on') || { dataset: {} }).dataset.aptab === 'others'), 'admin: Back returns to the same tab of Approvals');
  // A refresh stays on the page, and Back still works.
  await go(a, 'calls'); await h1(a, 'Money'); await go(a, 'ledger'); await h1(a, 'Money ledger'); await a.reload();
  ok(await h1(a, 'Money ledger') && (await label(a)) === 'Money', 'admin: a refresh stays on the page, and Back still names the page before');
  await a.click('#app .back'); ok(await until(a, () => document.querySelector('#app h1').textContent === 'Money'), 'admin: Back works after a refresh');
  // No page before this one (a link opened it): Back opens the page it belongs to, in its place, and never leaves the site.
  const { pg: b } = await adminPage();
  await b.evaluate(() => history.replaceState({ v: 'ledger', d: 0 }, '')); await b.reload(); await h1(b, 'Money ledger'); await b.click('#app .back');
  ok(await until(b, () => document.querySelector('#app h1').textContent === 'Money') && b.url().startsWith(BASE), 'admin: Back with no page before it opens Money and stays on the site');

  const memberPage = async () => { const pg = await make((t) => { sessionStorage.setItem('memberToken', JSON.stringify(t)); }, tok); await pg.goto(`${BASE}/member/index.html`); await pg.waitForTimeout(1200); return pg; };
  const s = await memberPage();
  await go(s, 'help'); await seen(s, '#v-help:not(.hide)'); await s.evaluate(() => { document.querySelectorAll('#v-help details')[2].open = true; window.scrollTo(0, 300); });
  await go(s, 'family'); await seen(s, '#v-family:not(.hide)'); await s.click('#v-family .backtop');
  ok(await until(s, () => !document.getElementById('v-help').classList.contains('hide') && document.querySelectorAll('#v-help details')[2].open && Math.abs(scrollY - 300) < 3), 'member: Back returns to Help at the same place, with the row open');
  await go(s, 'family'); await seen(s, '#v-family:not(.hide)'); await s.reload();
  ok(await seen(s, '#v-family:not(.hide)'), 'member: a refresh stays on Your family'); await s.click('#v-family .backtop'); ok(await seen(s, '#v-help:not(.hide)'), 'member: Back works after a refresh');
  // Pay, sent: Back and a refresh both go to the screen before Pay, never to its steps.
  for (const how of ['Back', 'a refresh']) {
    const p = await memberPage(); await go(p, 'help'); await seen(p, '#v-help:not(.hide)'); await go(p, 'pay'); await seen(p, '#pay-s1:not(.hide)'); await p.click('#pay-next1'); await seen(p, '#pay-s2:not(.hide)');
    await p.fill('#pay-amt', '75'); await p.click('#v-pay .choice:has(input[value="EFT"])'); await p.click('#pay-next2'); await seen(p, '#pay-s3:not(.hide)');
    await p.setInputFiles('#pay-file', require('path').join(__dirname, 'slip.png')); await p.waitForTimeout(2000); await p.click('#b-pay'); await seen(p, '#v-done:not(.hide)');
    if (how === 'Back') await p.goBack(); else await p.reload();
    ok(await seen(p, '#v-help:not(.hide)'), `member: ${how} on "Payment received" goes to the screen before Pay`);
  }
}

/**
 * 2.98.0, on a laptop: a list with the opened one beside it. Back closes the member and keeps the words, the results and the list's own
 * scroll place; an Approvals row that was open is never asked for again, and a payment is only shown again, never claimed by itself.
 */
async function laptopBack(make) {
  const calls = [], a = await make(() => { localStorage.setItem('adminSession', JSON.stringify({ access: 'x', refresh: 'y', exp: Date.now() + 864e5, email: 'owner@example.com' })); }, null, { viewport: { width: 1280, height: 640 }, hasTouch: false, isMobile: false });
  a.on('request', (r) => { if (r.method() === 'POST') { try { calls.push(JSON.parse(r.postData()).fn); } catch (e) { /* not a call */ } } });
  const asked = (fn) => calls.filter((c) => c === fn).length, h1 = (words) => until(a, (w) => ((document.querySelector('#app h1') || {}).textContent || '') === w, words);
  await a.goto(`${BASE}/admin/index.html`); await seen(a, '#todorows .wcols');
  await go(a, 'find'); await a.fill('#fq', 'BP-01'); await seen(a, '#fres [data-bp]'); await a.evaluate(() => { document.querySelector('.slist').scrollTop = 120; });
  const rows = await a.evaluate(() => document.querySelectorAll('#fres [data-bp]').length), at = await a.evaluate(() => document.querySelector('.slist').scrollTop);
  await a.evaluate(() => document.querySelectorAll('#fres [data-bp]')[2].click()); ok(await seen(a, '#fpane [data-mbp] h1') && await seen(a, '#fres .on'), 'laptop: a member opens beside the list');
  await a.goBack();
  ok(await until(a, ([n, y]) => !document.querySelector('#fpane [data-mbp]') && (document.getElementById('fq') || {}).value === 'BP-01' && document.querySelectorAll('#fres [data-bp]').length === n && Math.abs(document.querySelector('.slist').scrollTop - y) < 4, [rows, at]), 'laptop: Back closes the member, with the same words, results and place in the list');
  await go(a, 'inbox'); await seen(a, '#ap-pane .aphead'); await a.click('#ap [data-apopen="undo:P-0421"]'); await seen(a, '#ap-pane .apev'); const one = asked('adminApprovalOpen');
  await go(a, 'ledger'); await h1('Money ledger'); await a.click('#app .back'); await seen(a, '#ap-pane .aphead'); await a.waitForTimeout(600);
  ok(one === 1 && asked('adminApprovalOpen') === 1, 'laptop: coming back to Approvals opens nothing by itself');
  await go(a, 'todo', { tab: 'payments' }); await seen(a, '#pay-open'); await a.click('.srow[data-sel="1"]'); await seen(a, '.sdetail .card.pay'); await go(a, 'ledger'); await h1('Money ledger');
  const was = asked('adminChecking') + asked('adminFileLink'); await a.click('#app .back');
  ok(await seen(a, '.srow.on.shown[data-sel="1"]') && await seen(a, '#pay-open') && asked('adminChecking') + asked('adminFileLink') === was, 'laptop: Back to Payments to check shows the same payment, not claimed and its slip not read');
}

(async () => {
  const browser = await chromium.launch();
  const issues = [];
  const make = async (init, arg, size = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, reducedMotion: 'reduce', ...size });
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
  ok(!(await s.isVisible('#front [data-go="join"]')) && !(await s.isVisible('#tile-find')), 'member: Join and Find my BP number are hidden when signed in');
  await go(s, 'family'); await seen(s, '#v-family:not(.hide)');
  await s.click('#v-family .backtop'); ok(await seen(s, '#v-home:not(.hide)'), 'member: the Back button on Your family returns to the start page');
  await go(s, 'pay'); await seen(s, '#v-pay:not(.hide)');
  await s.goBack(); ok(await seen(s, '#v-home:not(.hide)'), "member: the phone's Back button on the pay screen returns to the start page");
  // 2.35.0: Pay is one step per screen. Back (the phone's, and the Back button at the top) goes to the step before, then Home.
  await go(s, 'pay'); await seen(s, '#pay-s1:not(.hide)');
  await s.click('#pay-next1'); await seen(s, '#pay-s2:not(.hide)');
  await s.fill('#pay-amt', '75'); await s.click('#v-pay .choice:has(input[value="EFT"])'); await s.click('#pay-next2'); await seen(s, '#pay-s3:not(.hide)'); // 2.75.0: nothing is ticked by itself
  await s.goBack(); ok(await seen(s, '#pay-s2:not(.hide)') && (await s.inputValue('#pay-amt')) === '75', "member: the phone's Back button on Pay step 3 returns to step 2, with the amount kept");
  await s.click('#v-pay .backtop'); ok(await seen(s, '#pay-s1:not(.hide)'), 'member: the Back button at the top of Pay step 2 returns to step 1');
  await s.goBack(); ok(await seen(s, '#v-home:not(.hide)'), "member: the phone's Back button on Pay step 1 returns to the start page");
  // 2.11.0: five tiles and no "Other help" when signed in; every payment is opened from Pay, and Back returns to Pay.
  ok(!(await s.isVisible('#v-home .tiles.other')) && await s.isVisible('#tile-help') && await s.isVisible('#tile-me'), 'member: signed in, Home has Help and My details tiles and no Other help');
  await go(s, 'pay'); await seen(s, '#pay-mine [data-go="history"]');
  await s.click('#pay-mine [data-go="history"]'); ok(await seen(s, '#v-history:not(.hide)'), 'member: "See all" on Pay opens every payment');
  await s.click('#v-history .backtop'); ok(await seen(s, '#v-pay:not(.hide)'), 'member: Back on every payment returns to Pay');
  await go(s, 'home');
  // 2.55.14: Report a death is one step per screen too. Back (the phone's, and the Back button at the top) goes to the step before
  // with the person still chosen, then to Your requests, then Home; there is no second Back link at the bottom.
  // 2.125.0: one request, and one person in My Family, each have a place of their own: Back (the phone's and the page's) closes only that.
  const focus = () => s.evaluate(() => (document.activeElement && (document.activeElement.dataset.rq || document.activeElement.dataset.fp)) || '');
  await go(s, 'report'); await seen(s, '#rep-mine:not(.hide)'); const rq = await s.getAttribute('#rep-mine [data-rq] >> nth=0', 'data-rq'); await s.click('#rep-mine [data-rq] >> nth=0');
  ok(await seen(s, '#rep-req:not(.hide)') && !(await s.isVisible('#rep-mine')), 'member: a tap on a request opens it');
  await s.goBack(); ok(await seen(s, '#rep-mine:not(.hide)') && await focus() === rq, "member: the phone's Back button goes to the list, on the same request");
  await s.click('#rep-mine [data-rq] >> nth=0'); await seen(s, '#rep-req:not(.hide)'); await s.click('#v-report .backtop'); ok(await seen(s, '#rep-mine:not(.hide)'), 'member: the Back button at the top of a request goes to the list');
  await go(s, 'home'); await go(s, 'family'); await seen(s, '#v-family:not(.hide)'); await s.click('#fam-list [data-fp] >> nth=0');
  ok(await seen(s, '#fam-one[open]'), 'member: a tap on a person opens their card'); await s.keyboard.press('Escape');
  await s.waitForTimeout(300); ok(!(await s.isVisible('#fam-one')) && await s.isVisible('#v-family') && await focus() === 'main', 'member: Escape closes it and the focus is on the circle again');
  await s.click('#fam-list [data-fp] >> nth=0'); await seen(s, '#fam-one[open]'); await s.goBack(); await s.waitForTimeout(300); ok(!(await s.isVisible('#fam-one')) && await s.isVisible('#v-family'), "member: the phone's Back button closes only the card");
  await go(s, 'home');
  await go(s, 'report'); await seen(s, '#v-report:not(.hide)');
  if (await s.isVisible('#rep-another')) { await s.click('#rep-another'); ok(!(await s.isVisible('#rep-mine')), 'member: Your requests are hidden while the form is open'); }
  await seen(s, '#rep-s1:not(.hide)');
  await s.check('input[name="rep-person"][value="main"]'); await s.click('#rep-next1');
  ok(await seen(s, '#rep-s2:not(.hide)'), 'member: Next on Report a death step 1 opens step 2');
  ok(!(await s.$('#rep-back')), 'member: Report a death has no second Back link at the bottom');
  await s.goBack(); ok(await seen(s, '#rep-s1:not(.hide)') && await s.isChecked('input[name="rep-person"][value="main"]'), "member: the phone's Back button on Report a death step 2 returns to step 1, with the person kept");
  await s.click('#rep-next1'); await seen(s, '#rep-s2:not(.hide)');
  await s.click('#v-report .backtop'); ok(await seen(s, '#rep-s1:not(.hide)'), 'member: the Back button at the top of Report a death step 2 returns to step 1');
  await s.goBack(); ok(await seen(s, '#rep-mine:not(.hide)') || await seen(s, '#v-home:not(.hide)'), "member: the phone's Back button on Report a death step 1 returns to Your requests");
  await go(s, 'home');
  // The group message's "Pay here" link (/?go=pay) still opens Pay.
  const gp = await make((t) => { sessionStorage.setItem('memberToken', JSON.stringify(t)); }, tok);
  await gp.goto(`${BASE}/member/index.html?go=pay`); ok(await seen(gp, '#v-pay:not(.hide)'), 'member: the /?go=pay link opens Pay');

  // Admin, signed in: lands on To do (2.10.0: there is no Home). To do, Find, Money and More are the bottom bar and have no
  // Back button; every list and inner screen has one.
  const a = await make(() => { localStorage.setItem('adminSession', JSON.stringify({ access: 'x', refresh: 'y', exp: Date.now() + 864e5, email: 'owner@example.com' })); });
  await a.goto(`${BASE}/admin/index.html`);
  ok(await seen(a, '#todorows .today, #todorows .nextup, #todorows .alldone'), 'admin: signing in lands on To do, with its rows');
  ok(await a.$('#botnav [data-nav="home"]') === null, 'admin: there is no Home button on the bottom bar');
  // 2.11.2: a confirmed payment is taken as received, so To do has no "Not found in the bank" row, and the old list name opens
  // the rows. The bank statement check still lists app payments with no bank line (section E, checked below).
  ok(await a.$('#todorows [data-tab="notseen"]') === null, 'admin: To do has no "Not found in the bank" row');
  await go(a, 'todo', { tab: 'notseen' }); ok(await seen(a, '#todorows .today, #todorows .nextup, #todorows .alldone'), 'admin: the old notseen list opens the To do rows');
  // 2.32.0: 8 groups; the old list names (credits, onward, phone, copies) open their group at that part. 2.34.0: Confirm with one
  // tap instead of Check these.
  for (const t of ['payments', 'approvals', 'requests', 'second', 'confirm', 'doubles', 'codes', 'remind', 'credits', 'onward', 'phone', 'copies']) {
    await go(a, 'todo', { tab: t }); await a.waitForTimeout(500);
    ok(await a.$('#app .back') !== null && await a.$('#todonext') !== null, `admin: the To do list ${t} has a Back button and the next-list button`);
  }
  // 2.47.0: othertasks opens Confirm with one tap; Other tools is a page of its own (super admins).
  for (const v of ['quick', 'log', 'add', 'admins', 'ledger', 'thisweek', 'society', 'topay', 'payers', 'pin', 'popiastats', 'notice', 'fixmoney', 'proposals', 'inbox', 'othertools', 'reconcile', 'bankgap', 'cash', 'joinfees', 'reftip', 'look', 'how', 'othertasks', 'problems', 'storage', 'health']) { // 2.64.0: problems (Errors and slow calls); 2.70.0: reftip; 2.84.0: proposals; 2.91.2: health (App health)
    await go(a, v); await a.waitForTimeout(500);
    ok(await a.$('#app .back') !== null, `admin: ${v} page has a Back button`);
  }
  // A row on To do opens its list; Back on the list returns to the rows.
  await go(a, 'todo'); await seen(a, '#todorows .today, #todorows .nextup, #todorows .alldone');
  await a.click('#todorows [data-tab="payments"]'); ok(await seen(a, '#todolist .payrow'), 'admin: a To do row opens its list');
  // 2.126.0: list, one payment, its history: Back goes the same way, one step each; the arrows add no step.
  const nth = () => a.evaluate(() => (document.querySelector('#payhead h1') || {}).textContent), rowNo = await a.evaluate(() => document.querySelectorAll('.payrow')[1].dataset.payno);
  await a.click('.payrow >> nth=1'); ok(await seen(a, '#todolist .card.payone') && /^Payment 2 of \d+$/.test(await nth()), 'admin: a row of Payments to Check opens that payment');
  await a.click('[data-payhist]'); ok(await seen(a, '#todolist .phist') && await nth() === 'Payment History', 'admin: Payment History opens as its own page');
  await a.goBack(); ok(await seen(a, '#todolist .card.payone') && /^Payment 2 of /.test(await nth()), 'admin: Back from the history returns to the same payment');
  await a.click('#payhead [aria-label="Next payment"]'); await a.waitForTimeout(300); await a.click('#payhead [aria-label="Previous payment"]'); await a.waitForTimeout(300); ok(/^Payment 2 of /.test(await nth()), 'admin: next and previous stay in the order of the list');
  await a.click('#app .back'); ok(await seen(a, '#todolist .payrow') && await a.evaluate((no) => document.activeElement.dataset.payno === no, rowNo), 'admin: Back from a payment returns to the list, on its row');
  await a.click('#app .back'); ok(await seen(a, '#todorows .today, #todorows .nextup, #todorows .alldone'), 'admin: Back on a To do list returns to the rows');
  // A new secret code: its card with the WhatsApp button stays after the last request is answered (2.10.0 hid it as "All done").
  await a.click('#todorows [data-tab="codes"]'); await seen(a, '[data-codesend]');
  await a.click('[data-codesend]', { timeout: 4000 }).catch(() => {});
  ok(await seen(a, '#todolist .btn.wa'), 'admin: after Send sign-in link, the button to send it on WhatsApp shows');
  // Old screen names (2.9.0 and 2.10.0) still open the place where that job is now, so old links and Back keep working.
  // tools comes after ideas (More draws at once): after money, Money draws when its data comes and would cover Fix the money.
  for (const [v, sel, what] of [['home', '#todorows', 'To do'], ['send', '#fq', 'Find'], ['week', '#wk-tiles', 'This week'], ['errors', '#hl-problems[open]', 'App health at Errors and slow calls (2.91.2)'], ['usage', '#hl-numbers[open]', 'App health at the owner\'s numbers (2.91.2)'],
    ['problems', '#hl-problems[open]', 'App health at Errors and slow calls'], ['storage', '#hl-storage[open]', 'App health at Storage and backups'], ['notice', '#fm-notice[open]', 'Society settings at Member notice (2.91.2)'], ['helpcell', '#fm-help[open]', 'Society settings at Help number (2.91.2)'], ['proposals', '#fm-claude[open] #qp [data-qpkind]', 'Society settings at Claude\'s proposals (2.106.0)'], ['waiting', '#wf-go', 'Society settings'], ['ideas', '#out', 'More'], ['tools', '#fm', 'Fix the money (2.41.0, was Repair tools)'],
    ['nightcheck', '#fm .ckhead #fm-run', 'Checks on all records, with Run it now (2.92.6: the Nightly check page is folded in)'], ['othertools', '#fm-tools[open] #t-ro', 'the Other tools fold on Checks on all records (2.92.6)'],
    ['bank', '#mc-fold[open]', 'Bank and app at Totals and Excel (2.92.4)'], ['moneycheck', '#mc-fold[open]', 'Bank and app at Totals and Excel (2.92.4)'], ['reg', '.chip2.on[data-filter="fee"]', 'Find with Joining Fee Not Paid on'], ['nofam', '.chip2.on[data-filter="nofam"]', 'Find with No Family List on'],
    ['paused', '.chip2.on[data-filter="paused"]', 'Find with Paused on'], ['dups', '#todolist h2.sec, #todolist .empty', 'Possible doubles'], ['deposits', '#od[open]', 'the old deposits typed by hand, on This statement (2.92.8)'],
    ['report', '#lg-month:not(.hide)', 'the ledger by month'], ['money', '.curcall, #app h1', 'Money']]) {
    await go(a, v); ok(await a.waitForSelector(sel, { state: 'attached', timeout: 4000 }).then(() => true, () => false), `admin: the old ${v} screen opens ${what}`);
  }
  // 2.99.5: Money ledger, Other money: only the M- entries, with Undo; then Entries again.
  await go(a, 'ledger'); await a.click('[data-lv="other"]');
  ok(await seen(a, '#lg-other:not(.hide) [data-ou="M-0002"]') && (await a.$$('#lg-other .apline')).length === 1 && !!(await a.$('#lg-entries.hide')), 'admin: Other money in the Money ledger shows only the M- entry, with its Undo');
  await a.click('[data-lv="entries"]'); ok(await seen(a, '#lg-entries:not(.hide)') && !!(await a.$('#lg-other.hide')), 'admin: Entries shows the whole ledger again');
  // More is a bottom-bar button with the menu in groups, and Sign out at the end.
  await go(a, 'todo'); await a.waitForTimeout(400);
  await a.click('#botnav [data-go="more"]'); ok(await seen(a, '#app h2.mg') && await seen(a, '#out'), 'admin: More opens from the bottom bar, in groups, with Sign out');
  await a.click('#app [data-go="pin"]'); await seen(a, '#pn-go'); await a.click('#app .back'); ok(await seen(a, '#app h2.mg'), 'admin: Back on a screen opened from More returns to More');
  // 2.47.0: More > Confirm with one tap opens the list itself; Back returns to More. Needs your approval goes back to To do.
  // 2.91.0: both are the one Approvals page (#ap).
  // 2.106.0: Confirm with one tap is a part of Approvals, not in More; its old name still opens it there.
  ok(!(await a.$('#app [data-go="othertasks"]')), 'admin: More has no Confirm with one tap'); await go(a, 'othertasks');
  ok(await seen(a, '#ap #apsec-one'), 'admin: the old Confirm with one tap opens that part of Approvals');
  await a.click('#app .back'); ok(await seen(a, '#app h2.mg'), 'admin: Back on Confirm with one tap returns to More');
  // 2.106.0: What Claude did, on Bank and app: a link opens it, a member opened from a row comes back to it, still open.
  await go(a, 'bankgap', { tab: 'did' }); ok(await seen(a, '#bg-did[open] .didr'), 'admin: a link opens What Claude did on Bank and app');
  await a.click('.didr summary'); await a.click('.didr [data-bp]'); await a.waitForTimeout(700); await a.click('#app .back');
  ok(await seen(a, '#bg-did[open] .didr'), 'admin: Back from a member returns to What Claude did, still open');
  await go(a, 'more'); await seen(a, '#app h2.mg');
  // 2.95.1: Back is one step back, so it is opened from To do here (it was opened from More, and went to To do all the same).
  await go(a, 'todo'); await seen(a, '#todorows .today, #todorows .nextup, #todorows .alldone');
  await go(a, 'todo', { tab: 'second' }); await seen(a, '#ap .aptabs'); await a.click('#app .back'); ok(await seen(a, '#todorows'), 'admin: Back on Needs your approval, opened from To do, returns to To do');
  // 2.91.0: a family payment on Approvals is a door to its card in Families to pay; Back returns to Approvals.
  await go(a, 'inbox'); await a.click('#ap .apdoor', { timeout: 4000 }).catch(() => {}); ok(await seen(a, '#todolist details.req[open]'), 'admin: a family payment on Approvals opens its card in Families to pay');
  await a.goBack(); ok(await seen(a, '#ap .aptabs'), "admin: the phone's Back returns to Approvals");
  // The phone's Back button: To do, then Find, then Money; Back returns to Find, then to To do.
  await go(a, 'todo'); await seen(a, '#todorows');
  await a.click('#botnav [data-go="find"]'); await a.waitForSelector('#fq', { timeout: 4000 }).catch(() => {});
  await a.click('#botnav [data-go="calls"]'); await a.waitForTimeout(500);
  await a.goBack(); ok(await seen(a, '#fq'), "admin: the phone's Back button returns from Money to Find");
  await a.goBack(); ok(await seen(a, '#todorows'), "admin: the phone's Back button returns from Find to To do");

  await backJourneys(make, tok);
  await laptopBack(make);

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
  await go(mc, 'reconcile'); await mc.waitForSelector('#bg-f', { state: 'attached', timeout: 4000 });
  // The page is drawn again when the statement is kept: the box there before is marked, so the totals read below are the new page's.
  await mc.evaluate(() => { document.getElementById('mc-out').dataset.before = '1'; });
  await mc.setInputFiles('#bg-f', { name: 'statement.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
  // 2.92.4 (one statement, one list): the statement is kept and This statement is its one list; Totals and Excel (open: the old
  // check's name) has the totals of the saved statement and the work list. No second list and no "Save this check".
  ok(await seen(mc, '#bg-out .bghead'), 'statement upload: This statement shows the kept statement');
  ok(await seen(mc, '#mc-out #mc-csv'), 'Totals and Excel: the work list for Excel');
  await mc.waitForFunction(() => { const b = document.getElementById('mc-out'); return !!b && !b.dataset.before && /Everything received/.test(b.textContent); }, null, { timeout: 8000 }).catch(() => {});
  const txt = await mc.textContent('#mc-out').catch(() => '');
  ok(/Everything received/.test(txt) && /Balance when the society went live/.test(txt), 'Totals and Excel: what came in, bank against the app, and the balance when the society went live');
  ok(!/\b(cover|claim|advance|calls)\b/i.test(txt), 'Totals and Excel: the society\'s words (never cover, claim, advance or calls)');
  ok(!(await mc.$('#mc-seen')) && !(await mc.$('[data-mcgrp]')), 'Totals and Excel: no second list and no "Save this check"');
  // Old names of This statement's groups open the action group they are in now, and Back comes back to it.
  await go(mc, 'bankgap', { tab: 'twice' }); ok(await seen(mc, '[data-bxsec="out"][open]'), 'the old group name twice opens Money out');
  await go(mc, 'bankgap', { tab: 'find' }); ok(await seen(mc, '[data-bxsec="right"][open]'), 'the old group name find opens Put right');
  await go(mc, 'bankgap', { tab: 'noted' }); ok(await seen(mc, '#bg-exp[open]'), 'a group of Explained opens Explained');
  await mc.screenshot({ path: require('path').join(__dirname, 'out', 'nav-money-check.png'), fullPage: true });

  // 2.99.0: the member site on a computer.
  await require('./navwide.cjs')({ browser, handle, BASE, ok, seen, go, fails });

  await browser.close();
  if (fails.length) { console.log(`\n${fails.length} failed`); process.exit(1); }
  console.log('\nBack navigation: all ok');
})();

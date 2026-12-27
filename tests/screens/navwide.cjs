// The member site on a computer (2.99.0): the menu in the header, Pay's three steps side by side, dropping a slip, Back and refresh.
// nav.cjs calls it (so it runs in the same check). Made-up members only; mock.cjs answers every call.
const fs = require('fs'), path = require('path');
const SLIP = fs.readFileSync(path.join(__dirname, 'slip.png')).toString('base64');

module.exports = async ({ browser, handle, BASE, ok, seen, go, fails }) => {
  const open = async (bp, width = 1280, url = '/member/index.html') => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await ctx.route('http://127.0.0.1:54321/**', (r) => (r.request().method() === 'OPTIONS'
      ? r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
      : handle(r, [])));
    await ctx.addInitScript((t) => { if (t) sessionStorage.setItem('memberToken', JSON.stringify(t)); }, bp ? 'e30.' + Buffer.from(JSON.stringify({ bp, role: 'member' })).toString('base64url') + '.s' : '');
    const pg = await ctx.newPage(); pg.on('pageerror', (e) => fails.push('pageerror (wide): ' + e.message));
    await pg.goto(BASE + url); await pg.waitForTimeout(1000);
    return pg;
  };
  const marked = (pg) => pg.evaluate(() => [...document.querySelectorAll('header [aria-current="page"]')].map((b) => b.dataset.go).join());
  const steps = (pg) => pg.evaluate(() => [1, 2, 3].map((n) => { const s = document.getElementById('pay-s' + n); return s.classList.contains('hide') ? 'hidden' : s.inert ? 'waits' : 'open'; }).join(' '));
  const drop = (pg, sel, name, type) => pg.evaluate(([sel, name, type, b64]) => {
    const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type }));
    const e = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }); document.querySelector(sel).dispatchEvent(e); return e.defaultPrevented;
  }, [sel, name, type, SLIP]);
  const next = async (pg) => { await pg.click('#pay-next1'); await pg.click('#v-pay .choice:has(input[value="EFT"])'); await pg.click('#pay-next2'); await pg.waitForTimeout(200); };

  // The menu: who has it, the keyboard, and the open page marked.
  const out = await open('');
  ok(!(await out.isVisible('#topnav')), 'wide: no menu when signed out');
  ok(await out.evaluate(() => document.querySelector('#v-home .tiles').getBoundingClientRect().left > document.getElementById('front').getBoundingClientRect().right), 'wide: the signed-out page has two columns');
  // 2.99.6: the admin sign-in is in the middle of a big screen, and its boxes and buttons are as wide as each other.
  for (const width of [900, 1440, 1920]) {
    const lg = await open('', width, '/admin/index.html');
    const box = await lg.evaluate(() => {
      const w = document.body.getBoundingClientRect().width, r = (q) => document.querySelector(q).getBoundingClientRect(), off = (q) => Math.abs(r(q).left - (w - r(q).right));
      return { off: Math.max(...['.lgcard', '.lghero img', '.motto2', '#lpin', '#lpingo', '#lgo'].map(off)), card: r('.lgcard').width };
    });
    ok(box.off <= 2 && box.card <= 480, `wide: the admin sign-in is in the middle at ${width}px (off by ${box.off}, card ${box.card})`);
    await lg.context().close();
  }
  const quiet = await open('BP-0103');
  ok(await quiet.evaluate(() => document.body.classList.contains('quiet')) && !(await quiet.isVisible('#topnav')), 'wide: a family dealing with a death has no menu');
  const p = await open('BP-0108');
  ok(await p.isVisible('#topnav') && await marked(p) === 'home', 'wide: the menu shows, with Home marked as the open page');
  await p.focus('#topnav [data-go="home"]'); await p.keyboard.press('Tab');
  ok(await p.evaluate(() => document.activeElement.dataset.go) === 'pay', 'wide: Tab goes along the menu');
  await p.keyboard.press('Enter'); ok(await seen(p, '#v-pay:not(.hide)') && await marked(p) === 'pay', 'wide: Enter opens Pay, now marked as the open page');
  ok(await p.evaluate(() => { const o = document.querySelector('#acct').getBoundingClientRect(); return o.width === 0; }), 'wide: Home is closed while Pay is open');

  // Pay: a later step waits, and the checks at each Next are the same.
  await p.waitForTimeout(400);
  ok(await steps(p) === 'open waits waits', 'wide: Pay shows three steps, 2 and 3 waiting');
  ok(await p.evaluate(() => { document.getElementById('pay-amt').focus(); return document.activeElement.id !== 'pay-amt'; }), 'wide: a waiting step cannot be typed in');
  ok(await drop(p, '#pay-drop', 'slip.png', 'image/png') && !(await p.isVisible('#pay-prev')), 'wide: a slip dropped while step 3 waits is not taken, and does not replace the page');
  await p.click('#pay-next1'); ok(await steps(p) === 'open open waits', 'wide: Next opens step 2 only');
  await p.click('#pay-next2'); ok(await steps(p) === 'open open waits' && /choose how you paid/.test(await p.textContent('#e-pay2')), 'wide: Next without a way of paying is refused, as on a phone');
  await p.setViewportSize({ width: 1000, height: 900 }); await p.waitForTimeout(200); const thin = await p.textContent('#e-pay2'); await p.setViewportSize({ width: 1280, height: 900 }); await p.waitForTimeout(200);
  ok(/choose how you paid/.test(thin) && /choose how you paid/.test(await p.textContent('#e-pay2')), 'wide: the message stays when the window is made narrower and wider');
  await p.click('#v-pay .choice:has(input[value="EFT"])'); await p.click('#pay-next2'); await p.waitForTimeout(200);
  ok(await steps(p) === 'open open open', 'wide: Next with everything filled in opens step 3');
  await drop(p, '#pay-drop', 'letter.docx', 'application/msword');
  ok(!(await p.isVisible('#pay-prev')) && /photo or a PDF/.test(await p.textContent('#e-pay')), 'wide: a dropped file that is not a photo or PDF is refused, as when choosing');
  ok(await drop(p, '#v-pay h1', 'slip.png', 'image/png') && !(await p.isVisible('#pay-prev')), 'wide: a file dropped beside the box does nothing');
  await drop(p, '#pay-drop', 'slip.png', 'image/png'); ok(await seen(p, '#pay-prev:not(.hide)'), 'wide: a slip dropped on the box is taken');
  await p.fill('#pay-amt', '5000'); ok(await steps(p) === 'open open waits', 'wide: a changed amount closes step 3 again');
  await p.click('#pay-next2'); await p.waitForTimeout(200);
  ok(await steps(p) === 'open open waits' && /R5,000/.test(await p.textContent('#pay-bigask')), 'wide: a very large amount is asked about, and step 3 stays closed');

  // Each card is as tall as its own content; the first two stay in view while the last is scrolled, but only when they fit.
  const cards = () => p.evaluate(() => { window.scrollTo(0, 0); const at = () => ['.pay-owe', '.pay-acct', '.pay-send'].map((q) => document.querySelector(q).getBoundingClientRect());
    const a = at(); window.scrollTo(0, a[2].top + 120); const b = at(); window.scrollTo(0, 0);
    return { top: a.every((r) => Math.abs(r.top - a[0].top) < 2), short: a[0].height < a[2].height - 100, stay: b.map((r) => r.top >= 0), fit: a.map((r) => r.height + 32 <= innerHeight) }; });
  let cd = await cards();
  ok(cd.top && cd.short && cd.stay[0] === cd.fit[0] && cd.stay[1] === cd.fit[1] && cd.fit[0] && !cd.stay[2], 'wide: the cards are as tall as their content, and what you owe stays in view: ' + JSON.stringify(cd));
  await p.setViewportSize({ width: 1280, height: 420 }); await p.waitForTimeout(200); cd = await cards();
  ok(!cd.fit[1] && !cd.stay[1], 'wide: in a low window the bank card scrolls away, so its Next is never hidden: ' + JSON.stringify(cd));
  await p.setViewportSize({ width: 1280, height: 900 });

  // Narrower: one step per screen again, with what was typed. Back leaves Pay; the menu and refresh work.
  await p.setViewportSize({ width: 1000, height: 900 }); await p.waitForTimeout(200);
  ok(await steps(p) === 'hidden open hidden' && await p.inputValue('#pay-amt') === '5000', 'wide: a narrower window shows one step, with the amount kept');
  await p.setViewportSize({ width: 1280, height: 900 }); await p.waitForTimeout(200); ok(await steps(p) === 'open open waits', 'wide: and wider, the three steps again');
  await p.click('#topnav [data-go="pay"]'); ok(await p.inputValue('#pay-amt') === '5000', 'wide: Pay in the menu while Pay is open keeps what was typed');
  await p.goBack(); ok(await seen(p, '#v-home:not(.hide)') && await marked(p) === 'home', "wide: the browser's Back leaves Pay for Home");
  await go(p, 'family'); await p.waitForTimeout(300); ok(await marked(p) === 'family', 'wide: My family is marked in the menu');
  await go(p, 'history'); await p.waitForTimeout(300); ok(await marked(p) === 'pay', 'wide: every payment belongs to Pay in the menu');
  const link = await open('BP-0108', 1280, '/member/index.html?go=pay');
  ok(await seen(link, '#v-pay:not(.hide)') && await marked(link) === 'pay', 'wide: the /?go=pay link opens Pay, marked');
  await link.reload(); await link.waitForTimeout(1000); ok(await link.isVisible('#topnav') && (await marked(link)) !== '', 'wide: after a refresh the menu is there, with the open page marked');

  // Back and refresh (2.95.1) with this layout: a page is as it was left; Pay side by side is one step back, and starts at its first step.
  const b = await open('BP-0108'), until = (fn) => b.waitForFunction(fn, null, { timeout: 5000 }).then(() => true, () => false);
  await b.setViewportSize({ width: 1280, height: 500 }); await b.click('#topnav [data-go="help"]'); await seen(b, '#v-help:not(.hide)');
  await b.evaluate(() => { document.querySelectorAll('#v-help details')[2].open = true; window.scrollTo(0, 300); });
  await go(b, 'pay'); await seen(b, '#pay-s1:not(.hide)'); await b.waitForTimeout(400); await next(b);
  ok(await steps(b) === 'open open open', 'wide: Pay opened from Help, at its last step');
  await go(b, 'history'); await seen(b, '#v-history:not(.hide)'); await b.goBack(); ok(await seen(b, '#v-pay:not(.hide)'), "wide: Back from every payment goes to Pay");
  await b.waitForTimeout(500); ok(await steps(b) === 'open waits waits', 'wide: and Pay starts at its first step, the later ones waiting');
  await b.reload(); ok(await seen(b, '#v-pay:not(.hide)') && await marked(b) === 'pay', 'wide: a refresh stays on Pay, marked in the menu');
  await b.waitForTimeout(500); ok(await steps(b) === 'open waits waits', 'wide: after a refresh Pay is at its first step');
  await b.click('#v-pay .backtop'); ok(await seen(b, '#v-help:not(.hide)') && await marked(b) === 'help', 'wide: the Back button on Pay goes to the page before it, Help');
  await b.goBack(); await seen(b, '#v-home:not(.hide)'); await b.click('#topnav [data-go="help"]'); await seen(b, '#v-help:not(.hide)');
  await b.evaluate(() => { document.querySelectorAll('#v-help details')[2].open = true; window.scrollTo(0, 300); });
  await b.click('#topnav [data-go="family"]').catch(() => {}); await seen(b, '#v-family:not(.hide)'); await b.evaluate(() => document.querySelector('#v-family .backtop').click());
  ok(await until(() => !document.getElementById('v-help').classList.contains('hide') && document.querySelectorAll('#v-help details')[2].open), 'wide: Back returns to Help with the row open');
  // The place, to the pixel, with the browser's own scroll anchoring on, as people have it (2.99.1: keepplace.js switches it off only
  // while it puts the page back). The wait: the browser has settled after the row opened, so 300 is where the page is left.
  await b.waitForTimeout(300); await b.mouse.wheel(0, 1); await b.waitForTimeout(200); await b.evaluate(() => window.scrollTo(0, 300)); await b.waitForTimeout(150);
  await go(b, 'family'); await seen(b, '#v-family:not(.hide)'); await b.goBack();
  ok(await until(() => !document.getElementById('v-help').classList.contains('hide') && Math.abs(scrollY - 300) < 3), 'wide: Back returns to the same place on the page');
  ok(await b.evaluate(() => document.documentElement.style.overflowAnchor) === 'none', 'wide: no scroll anchoring while the page is put back');
  await b.mouse.wheel(0, 1); ok(await until(() => document.documentElement.style.overflowAnchor === ''), 'wide: and it is on again when the person scrolls');

  // 2.99.1: Pay that cannot load is only the card with Try again; once loaded, no signal never clears a payment begun.
  const f = await open('BP-0108'); let off = true; await f.route('http://127.0.0.1:54321/**', (r) => (off ? r.abort() : r.fallback()));
  const card = '#pay-fail [data-fail]', only = async () => await seen(f, card) && !(await f.isVisible('#pay-body')) && !(await f.isVisible('#pay-hold'));
  const again = async () => { await f.click(card); await f.waitForSelector('#loader.hide', { state: 'attached', timeout: 9000 }); await f.waitForTimeout(200); };
  await go(f, 'pay'); ok(await only(), 'wide: Pay that cannot load shows only the card');
  await f.setViewportSize({ width: 1000, height: 900 }); await f.waitForTimeout(200); await f.setViewportSize({ width: 1280, height: 900 }); await f.waitForTimeout(200);
  ok(await only() && !(await f.evaluate(() => document.getElementById('v-pay').classList.contains('side'))), 'wide: and still after the window changes');
  await again(); ok(await only(), 'wide: Try again with no signal: the card again');
  off = false; await again(); ok(!(await f.isVisible(card)) && await steps(f) === 'open waits waits' && await f.inputValue('#pay-amt') === '140', 'wide: Try again with signal opens Pay at its first step');
  await go(f, 'home'); await seen(f, '#v-home:not(.hide)'); off = true; await go(f, 'pay'); await seen(f, card);
  ok(await f.isVisible('#pay-bank') && await steps(f) === 'open waits waits', 'wide: Pay loaded before keeps its steps with no signal');
  await next(f); await f.fill('#pay-amt', '75'); await f.click('#pay-next2'); await f.setInputFiles('#pay-file', path.join(__dirname, 'slip.png')); await seen(f, '#pay-prev:not(.hide)');
  const typed = async () => await f.inputValue('#pay-amt') === '75' && await f.isVisible('#pay-prev') && await steps(f) === 'open open open';
  await again(); ok(await f.isVisible(card) && await typed(), 'wide: Try again with no signal keeps the payment begun');
  off = false; await again(); ok(!(await f.isVisible(card)) && await typed(), 'wide: and with signal only the card goes');

  // What is sent is what the page says, and "Is this a cash deposit slip?" (2.75.0, a photo taken here) changes the way of paying
  // without closing step 3.
  const sent = await open('BP-0108'); let body = '';
  sent.on('request', (r) => { const d = r.postData() || ''; if (/"paidOn"/.test(d)) body = d; });
  await go(sent, 'pay'); await sent.waitForTimeout(500); await next(sent);
  await sent.setInputFiles('#pay-cam', path.join(__dirname, 'slip.png')); await sent.waitForTimeout(300);
  await sent.click('#b-pay'); ok(await seen(sent, '#pay-kindyes'), 'wide: a photo taken here: the deposit slip question is asked');
  await sent.click('#pay-kindyes'); await sent.waitForTimeout(300);
  ok(await sent.isVisible('#v-done') || await steps(sent) === 'open open open', 'wide: its answer does not close step 3');
  if (!(await sent.isVisible('#v-done'))) await sent.click('#b-pay');
  ok(await seen(sent, '#v-done:not(.hide)'), 'wide: the proof is sent and the thank-you page opens');
  await sent.goBack(); ok(await seen(sent, '#v-home:not(.hide)'), 'wide: Back on the thank-you page goes to the screen before Pay');
  ok(/"amount":140\b/.test(body) && /"method":"Cash deposit"/.test(body), 'wide: the amount and the way of paying sent are those on the page: ' + ((body.match(/"(amount|method)":[^,}]*/g)) || []).join(' '));
  for (const pg of [out, quiet, p, link, b, f, sent]) await pg.context().close();
};

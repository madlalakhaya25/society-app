// Screens check: opens every member and admin page at phone width with made-up data (fixture.js), takes
// full-page screenshots and checks the mobile rules. Nothing talks to the real server.
//
// Run from the repo root:
//   (cd web && python3 -m http.server 8770 --bind 127.0.0.1) &
//   NODE_PATH=$(npm root -g) W=360 node tests/screens/shoot.cjs
// Screenshots go to tests/screens/out/ (not committed). Exit code 1 when a rule is broken.
//
// Rules checked on every screen:
//   - no sideways scrolling (nothing wider than the screen)
//   - button labels fit on one line, never more than two (badges and grey descriptions are not counted)
//   - tap targets at least 40px tall
//   - the page itself throws no error (a 'clientIssue' report counts as an error)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const handle = require('./mock.cjs');
{ // 2.54.0: the boost pot is off everywhere (and in the demo videos); here it is on, so its box, card and switch are checked too.
  const fx = require('./fixture.cjs'), C6 = `${fx.P}/requests/C-0006`;
  fx.docs[fx.P].pot = { on: true };
  fx.docs[C6].potTop = { amount: 500, collected: 225, by: 'Admin Two', at: new Date('2026-11-28T09:00Z') };
  // 2.55.0: help to finish on too (made up): Home's card and line, the Pay box, the ledger card and the settings switch are checked.
  const D = (s) => Date.parse(s);
  fx.docs[fx.P].boost = { on: true };
  fx.actions.memberBoost = { asks: [{ no: 'C-0005', person: 'Thandi S.', amount: 20, until: D('2026-12-30T10:00Z'), credit: true }], mine: [{ no: 'C-0004', person: 'Sipho Z.', gave: 30, back: 12.5, state: 'giving' }],
    beads: ['2026-10', '2026-11', '2026-12'] }; // 2.112.0: three helper beads
  fx.actions.adminBoost = { on: true, everOn: true, vote: 'WhatsApp poll, 5 to 12 January: 140 yes, 9 no', by: 'Owner', at: D('2026-11-20T09:00Z'), can: {},
    list: [{ no: 'C-0005', callId: 'L-0006', short: 1500, asked: 150, each: 10, opensAt: D('2026-11-21T10:00Z'), closesAt: D('2026-11-28T10:00Z'), state: 'days', given: 900, givers: 90, back: 450, off: 0, done: '', by: 'Owner', at: D('2026-11-21T10:00Z'), stopped: null, room: 0, backUntil: D('2027-02-19T10:00Z'), collected: 14100, limit: 15000 },
      // 2.61.0: an open one on the approved request (made up; a real family has the pot or help to finish, never both), so its progress
      // bar, line and picture button are checked on Families to pay, and the picture is drawn.
      { no: 'C-0006', callId: 'L-0007', person: 'Mavis Ndlovu', short: 2750, asked: 150, each: 20, opensAt: D('2026-11-30T10:00Z'), closesAt: D('2026-12-07T10:00Z'), state: 'open', given: 1240, givers: 62, back: 0, off: 0, done: '', by: 'Owner', at: D('2026-11-30T10:00Z'), stopped: null, room: 1510, backUntil: D('2027-02-28T10:00Z'), collected: 12250, limit: 15000 }] };
  // 2.75.0, cash deposit slips (made up): a cash deposit whose slip was read (time, place, depositor), and an EFT whose slip reads as a
  // cash deposit slip, so the payment card asks "This looks like a cash deposit slip. Is it?".
  // Members whose Home the member checks look at (BP-0101, 0102, 0105, 0108, 0110) get no payment here.
  const dep = (no, bp, member, method, proofRead, at) => { fx.docs[`${fx.P}/payments/${no}`] = { no, bp, member, items: ['L-0007'], amount: 75, paidOn: at.slice(0, 10), method, from: member, recordedBy: '', file: 'slips/x.jpg', checks: '', status: 'to-check', receivedAt: { $date: at }, proofRead }; };
  dep('P-0457', 'BP-0107', 'Ayanda Ndlovu', 'Cash deposit', { amounts: [75], dates: ['2026-11-26'], times: ['14:32'], time: '14:32', ref: 'BP0107', kind: 'deposit', where: 'ATM S1234', depositor: 'A Ndlovu' }, '2026-11-26T15:00:00.000Z');
  dep('P-0458', 'BP-0109', 'Zanele Cele', 'EFT', { amounts: [75], dates: ['2026-11-26'], times: ['09:05'], time: '09:05', ref: '', kind: 'deposit', where: 'Branch Maponya Mall', depositor: 'Z Cele' }, '2026-11-26T16:00:00.000Z');
  fx.actions.adminPot = { on: true, balance: 1130, into: 1500, gave: 130, gifts: 26, out: 500, lines: [{ id: 'L-0006', no: 'C-0005', in: 1500, out: 0 }, { id: 'L-0007', no: 'C-0006', in: 0, out: 500 }], can: {}, vote: 'WhatsApp poll, 5 to 12 January: 140 yes, 9 no', by: 'Owner', at: new Date('2026-11-20T09:00Z'), everOn: true };
}

// 2.122.0: the three months are on, so Join shows the day support starts ("Join today: supported from …"), its longest form.
require('./fixture.cjs').actions.joinInfo.three = '2026-12-29';

let famBad = false, payBad = false;
const W = Number(process.env.W || 360);
const LANG_CODE = process.env.LANG_CODE || '';
const LOOK = process.env.LOOK || ''; // LOOK=night shows every screen in that look
const HARV = new Set();
const OUT = path.join(__dirname, 'out');
const BASE = process.env.BASE || 'http://127.0.0.1:8770';
fs.mkdirSync(OUT, { recursive: true });

const go = (pg, v, extra = {}) => pg.evaluate(([v, extra]) => {
  const b = document.createElement('button'); b.dataset.go = v; Object.assign(b.dataset, extra); b.style.display = 'none';
  document.body.appendChild(b); b.click(); b.remove();
}, [v, extra]);

// 2.94.0: what is wrong with the one timeline of a hold in `where` ('' when right): its words stay inside the box and never
// over each other.
const lineBad = (pg, where) => pg.evaluate((w) => {
  const all = [...document.querySelectorAll(w + ' .hline')].filter((e) => e.offsetParent); if (all.length !== 1) return `${all.length} timelines`;
  const box = all[0].getBoundingClientRect(), rows = [...all[0].querySelectorAll('.hl-d,.hl-t')].map((r) => [...r.querySelectorAll('b,span')].map((e) => e.getBoundingClientRect()));
  if (rows.flat().some((r) => r.left < box.left || r.right > box.right || r.height > 60)) return 'words outside the box';
  return rows.some((r) => r.some((x, i) => i && x.left < r[i - 1].right + 2)) ? 'words over each other' : '';
}, where);
// Runs inside the page: what breaks the mobile rules on this screen.
function audit() {
  const w = innerWidth;
  const skip = (n) => n.parentElement && n.parentElement.closest('.badge,.nudge,.tc,small,p,.sub,.ts,.muted,[data-desc],[aria-hidden=true],.sr-only'); // .sr-only: read out, never drawn, so it is no line on the screen
  const labelLines = (e) => {
    const tops = new Set();
    const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent.trim() || skip(n)) continue;
      const r = document.createRange(); r.selectNodeContents(n);
      for (const x of r.getClientRects()) if (x.width > 2) tops.add(Math.round(x.top / 6));
    }
    return tops.size;
  };
  // Wider than the screen is fine inside a box that scrolls sideways on purpose (a number strip, a table).
  const scrollsX = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return true; return false; };
  const visible = (e) => e.offsetParent !== null && e.getBoundingClientRect().width > 0;
  const btns = [...document.querySelectorAll('button, a.btn, a.tile, .tile, summary')].filter(visible);
  const long = btns.map((e) => [labelLines(e), (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50)]).filter(([n]) => n > 1);
  const wide = [...document.querySelectorAll('body *')].filter((e) => visible(e) && e.getBoundingClientRect().right > w + 1 &&
    getComputedStyle(e).position !== 'fixed' && !scrollsX(e)).slice(0, 3).map((e) => e.tagName.toLowerCase() + '.' + e.className);
  const small = btns.concat([...document.querySelectorAll('input,select')].filter(visible))
    .filter((e) => { const r = e.getBoundingClientRect(); if (r.width <= 2 || e.type === 'checkbox' || e.type === 'radio') { const l = e.closest('label'); return l ? l.getBoundingClientRect().height < 44 : (r.width <= 2 ? false : r.height < 40); } return r.height < 40; }).map((e) => (e.textContent || e.name || e.id || '').trim().slice(0, 30));
  // A tick or choice box must stay a small box (a box stretched across the row pushes its text away).
  for (const e of document.querySelectorAll('input[type=checkbox],input[type=radio]')) { const r = e.getBoundingClientRect(); if (visible(e) && r.width > 2 && r.width > 44) wide.push('tick box is too wide: ' + (e.id || e.name || '?')); }
  // Nothing may sit on top of something else: two buttons, links, fields or labels whose boxes overlap (unless one is inside the other, or it is a count badge or a fixed bar).
  {
    const label = (e) => (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : '')) + ':' + (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 18);
    const els = [...document.querySelectorAll('button,a,input,select,textarea,label,summary')].filter((e) => visible(e) && !e.closest('.badge,.nudge,.nb,[aria-hidden=true],.sr,.sr-only') && getComputedStyle(e).position !== 'fixed' && !e.closest('#botnav,#pops,#ap-bar') && !(e.tagName === 'SUMMARY' ? (e.parentElement && e.parentElement.parentElement && e.parentElement.parentElement.closest('details:not([open])')) : e.closest('details:not([open])')) && !e.classList.contains('pwbtn') && e.getBoundingClientRect().width > 2 && e.getBoundingClientRect().height > 2);
    // What is scrolled out of a box that scrolls (2.98.0: the list beside the opened one, on a laptop) is not on the screen: only the part that shows counts.
    const seenBox = (e) => { const r = e.getBoundingClientRect(), o = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) { const q = p.getBoundingClientRect(); o.top = Math.max(o.top, q.top); o.bottom = Math.min(o.bottom, q.bottom); }
      return o; };
    const rects = els.map(seenBox);
    const OVER = '#ask,#lb,dialog:modal'; // 2.125.0: also a <dialog> opened over the page (one person on My Family): nothing behind it can be tapped
    let found = 0;
    for (let i = 0; i < els.length && found < 3; i++) for (let j = i + 1; j < els.length && found < 3; j++) {
      if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
      if (els[i].closest(OVER) !== els[j].closest(OVER)) continue; // a pop-up sheet sits over the page by design; two things inside one still may not overlap
      const A = rects[i], B = rects[j];
      const w = Math.min(A.right, B.right) - Math.max(A.left, B.left), h = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
      if (w > 4 && h > 4) { wide.push('overlap: ' + label(els[i]) + ' with ' + label(els[j])); found++; }
    }
  }
  // The admin bar must not cover the page: at the bottom (phones) the page needs bottom padding at least as tall as the bar;
  // down the left side (computers) it needs left padding at least as wide.
  const nav = document.getElementById('botnav');
  if (nav && !nav.classList.contains('hide')) {
    const cs = getComputedStyle(document.body), side = nav.offsetHeight > innerHeight / 2;
    if (side ? parseFloat(cs.paddingLeft) < nav.offsetWidth : parseFloat(cs.paddingBottom) < nav.offsetHeight) wide.push(side ? 'side menu covers the page' : 'bottom bar covers the end of the page');
  }
  return { long, wide, small, height: document.documentElement.scrollHeight };
}

(async () => {
  const browser = await chromium.launch();
  const issues = [], report = [];
  const make = async (init, arg) => {
    const ctx = await browser.newContext({ viewport: { width: W, height: 740 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    await ctx.route('http://127.0.0.1:54321/**', (r) => (r.request().method() === 'OPTIONS'
      ? r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
      : handle(r, issues)));
    if (LANG_CODE) await ctx.addInitScript((c) => { try { sessionStorage.setItem('bp-lang-preview', c); } catch (e) { /* ignore */ } }, LANG_CODE); // run the member pages in another language (the picker is off, so this is the preview switch)
    if (LOOK) await ctx.addInitScript((l) => { try { localStorage.setItem('look', l); } catch (e) { /* ignore */ } }, LOOK);
    await ctx.addInitScript(init, arg);
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => issues.push('pageerror: ' + e.message));
    return pg;
  };
  const shot = async (pg, name) => {
    await pg.waitForTimeout(500);
    const a = await pg.evaluate(audit);
    report.push({ name, ...a });
    if (process.env.HARVEST) (await pg.evaluate(() => (globalThis.__i18nMissing ? globalThis.__i18nMissing() : []))).forEach((t) => HARV.add(t)); // member texts that have no translation yet
    await pg.screenshot({ path: path.join(OUT, `${W}${LANG_CODE ? '-' + LANG_CODE : ''}-${name}.png`), fullPage: true });
  };

  // Admin, signed out: the sign-in screen.
  const lg = await make(() => {});
  await lg.goto(`${BASE}/admin/index.html`); await lg.waitForTimeout(1200); await shot(lg, 'a-login');

  // Admin, signed in as a full admin (the session is fake; every server call is answered by mock.js).
  const a = await make(() => { localStorage.setItem('adminSession', JSON.stringify({ access: 'x', refresh: 'y', exp: Date.now() + 864e5, email: 'owner@example.com' })); });
  // 2.10.0: signing in lands on To do (the rows); Home is gone. reg, nofam and paused are Find filters, report is the ledger
  // "By month", deposits are in Bank and fixes, Checks on all records (2.90.0): the old names still open those places.
  await a.goto(`${BASE}/admin/index.html`); await a.waitForTimeout(1200); await shot(a, 'a-todo');
  // 2.35.0: To do is the money line, one "Next thing to do" card with one button and "Also waiting". 2.47.0: Needs your approval is
  // one row above the card, and what this admin asked for is a quiet row at the end. 2.91.0: that row opens Approvals, With others.
  // 2.91.2 (the quick wins): one door to Approvals, its number the page's own For me count; Needs your approval and With another admin
  // are in it, not rows of their own.
  const td = await a.evaluate(() => ({ next: document.querySelectorAll('#todorows .nextup .nxgo, #todorows .alldone').length, also: [...document.querySelectorAll('#todorows h2.sec')].map((h) => h.textContent).join('|'),
    appr: document.querySelectorAll('#todorows [data-tab="second"]').length, door: document.querySelectorAll('#todorows .tdtop [data-go="inbox"]').length,
    n: ((document.querySelector('#todorows .tdtop [data-go="inbox"] .badge') || {}).textContent || ''), quiet: [...document.querySelectorAll('#todorows .othert')].map((b) => b.dataset.tab || '').join('|') }));
  if (td.next !== 1 || td.appr || td.door !== 1 || !td.n || /others/.test(td.quiet)) { payBad = true; console.log('TO DO (2.91.2): expected one next card and one Approvals door with a number, and no Needs your approval or With another admin rows; got ' + JSON.stringify(td)); }
  else console.log('ok: To do: ' + JSON.stringify(td));
  await go(a, 'todo', { tab: 'second' }); await a.waitForTimeout(500); await shot(a, 'a-approval');
  { const forMe = await a.evaluate(() => ((document.querySelector('#ap [data-aptab="me"] .tc') || {}).textContent || ''));
    if (forMe !== td.n) { payBad = true; console.log(`APPROVALS (2.91.2): To do says ${td.n}, the page's For me tab says ${forMe}: they must be the same`); } }
  // 2.91.0: it is the one Approvals page. The family payment is a door only (no tick box, nothing to approve in it), and one fix opens
  // to its own card with Approve; what this admin asked for is under With others.
  const ap = await a.evaluate(() => ({ doors: document.querySelectorAll('#ap .apdoor[data-go="topay"]').length, tick: document.querySelectorAll('#apsec-family + .card [data-aptick], #apsec-family + .card input').length,
    fixes: [...document.querySelectorAll('#ap [data-apopen^="fix:"]')].map((b) => b.dataset.apopen),
    // 2.92.6: Claude's seen marks and other money waiting are rows here, not on other pages. A seen mark needs two admins (the owner,
    // 26 Dec 2026), so it is never under One admin is enough.
    seen: !!document.querySelector('#apsec-records + .card [data-apopen="seen:P-0452"]') && !document.querySelector('#apsec-one + .card [data-apopen^="seen:"]'), other: !!document.querySelector('#apsec-money + .card [data-apopen="other:M-0003"]') }));
  if (!ap.seen || !ap.other) { payBad = true; console.log('APPROVALS (2.92.6): expected Claude\'s seen mark and other money waiting as rows; got ' + JSON.stringify(ap)); }
  // 2.93.3: several seen marks at once: the ones to accept and the ones to confirm have their own links and their own button in the bar.
  for (const g of ['accept', 'confirm']) await a.click(`#ap [data-aptickall="seen:${g}"]`, { timeout: 4000 }).catch(() => {});
  const mk = await a.evaluate(() => ({ accept: (document.getElementById('ap-accept') || {}).textContent, confirm: (document.getElementById('ap-confirm') || {}).textContent, all: (document.querySelector('#ap [data-apacceptkind="seen:accept"]') || {}).textContent, down: (document.getElementById('ap-downgo') || {}).hidden }));
  if (mk.accept !== 'Accept 2' || mk.confirm !== 'Confirm 2' || mk.all !== 'Accept all 2' || !mk.down) { payBad = true; console.log('APPROVALS (2.93.3): expected 2 seen marks to accept and 2 to confirm, ticked apart; got ' + JSON.stringify(mk)); }
  await shot(a, 'a-approval-seen'); for (const g of ['accept', 'confirm']) await a.click(`#ap [data-aptickall="seen:${g}"]`, { timeout: 4000 }).catch(() => {});
  await a.click('#ap [data-apopen="other:M-0003"]').catch(() => {}); await a.waitForTimeout(200);
  if (!(await a.$('#ap [data-apother="M-0003"][data-step="confirm"]')) || !(await a.$('#ap [data-apother="M-0003"][data-step="reject"]'))) { payBad = true; console.log('APPROVALS (2.92.6): other money opens with Confirm and Reject'); }
  await shot(a, 'a-approval-othermoney'); await a.click('#ap [data-apopen="other:M-0003"]').catch(() => {});
  if (ap.fixes[0]) await a.click(`#ap [data-apopen="${ap.fixes[0]}"]`);
  ap.approve = await a.evaluate(() => document.querySelectorAll('#ap [data-fix][data-ok="1"]').length); await shot(a, 'a-approval-fix');
  await a.click('#ap [data-aptab="others"]'); ap.mine = await a.evaluate(() => !!document.getElementById('apsec-mine')); await shot(a, 'a-approval-others');
  await a.click('#ap [data-aptab="done"]'); await shot(a, 'a-approval-done');
  if (ap.doors < 1 || ap.tick || ap.approve !== 1 || !ap.mine) { payBad = true; console.log('APPROVALS (2.91.0): expected the family payment as a door without a tick box, one fix to approve, and my own under With others; got ' + JSON.stringify(ap)); }
  // 2.32.0: thisweek (with Insights), society (Society settings) and topay (Families to pay, in Money) are new screens.
  for (const v of ['find', 'reg', 'nofam', 'paused', 'calls', 'topay', 'quick', 'report', 'log', 'add', 'admins', 'deposits', 'ledger', 'thisweek', 'society', 'pin', 'popiastats', 'notice', 'fixmoney', 'proposals', 'inbox', 'othertools', 'reconcile', 'bankgap', 'cash', 'joinfees', 'payers', 'reftip', 'look', 'how', 'more', 'othertasks', 'health']) { // 2.91.2: health (App health: problems and storage are its parts; notice is in society); 2.56.0: bankgap; 2.90.0: bankgap and reconcile are Bank and fixes, cash (Cash paid in together); 2.64.0: problems (Errors and slow calls)
    await go(a, v); await a.waitForTimeout(700); await shot(a, 'a-' + v);
  }
  // 2.87.0: Approvals with one line opened (its slip and bank line shown in place) and two ticked.
  await go(a, 'inbox'); await a.waitForTimeout(700);
  // 2.98.0: on a laptop the first row is only shown on the right: its evidence is not asked for, so it is never kept as opened by itself.
  if (W >= 1100) {
    const sh = await a.evaluate(() => ({ pane: !!document.querySelector('#ap-pane .aphead'), ev: document.querySelectorAll('#ap .apev:not([hidden])').length, cur: document.querySelectorAll('#ap [data-apopen][aria-current="true"]').length, tick: document.querySelectorAll('#ap-pane input').length, btns: document.querySelectorAll('#ap-pane button').length }));
    if (!sh.pane || sh.ev || sh.cur || sh.tick || sh.btns !== 1) { payBad = true; console.log('SHOWN IS NOT OPENED (2.98.0): expected the first row of Approvals only shown, with nothing opened; got ' + JSON.stringify(sh)); }
  }
  await a.click('#ap [data-apopen="undo:P-0421"]').catch(() => {}); await a.click('#ap [data-aptick="undo:P-0421"]').catch(() => {}); await a.click('#ap [data-aptickall]').catch(() => {}); await a.waitForTimeout(500); await shot(a, 'a-inbox-open');
  // 2.91.2: This week, four numbers first, then the summary with Share and Copy; the owner's numbers (was "More numbers", Insights)
  // are in App health, with Errors and slow calls and Storage and backups.
  await go(a, 'thisweek'); await a.waitForSelector('#wk-tiles', { timeout: 5000 }).catch(() => {});
  const wk = await a.evaluate(() => ({ share: ((document.getElementById('wk-wa') || {}).href || '').startsWith('https://wa.me/'), copy: !!document.getElementById('wk-copy'), more: !!document.getElementById('wk-more'), tiles: [...document.querySelectorAll('#wk-tiles .wk .wkl:first-child')].map((e) => e.textContent), top: (document.querySelector('#wk .card pre.week') || {}).textContent || '' }));
  if (!wk.share || !wk.copy || wk.more || !wk.top || wk.tiles.join('|') !== 'Money in|Payments waiting|On hold|Sign-in problems') { payBad = true; console.log('THIS WEEK (2.91.2): expected the four numbers, then the summary with Share and Copy, and no More numbers fold; got ' + JSON.stringify(wk)); }
  await go(a, 'usage'); await a.waitForSelector('#hl-numbers-box #ins-prob', { timeout: 5000 }).catch(() => {});
  await a.evaluate(() => { const d = document.getElementById('ins-prob'); if (d) d.open = true; }); await shot(a, 'a-health-numbers');
  if (!(await a.$('#hl-numbers-box .ring-row'))) { payBad = true; console.log('APP HEALTH (2.91.2): the owner\'s numbers did not load'); }
  await go(a, 'problems'); await a.waitForSelector('#hl-problems-box .card', { timeout: 5000 }).catch(() => {}); await shot(a, 'a-health-problems');
  const prob = !!(await a.$('#hl-problems-box .card'));
  await go(a, 'storage'); await a.waitForSelector('#hl-storage-box .strows', { timeout: 5000 }).catch(() => {}); await shot(a, 'a-health-storage');
  const hl = await a.evaluate(() => ({ parts: [...document.querySelectorAll('#app details[id^="hl-"]')].map((d) => d.id), store: !!document.querySelector('#hl-storage-box .strows') })); hl.prob = prob;
  if (hl.parts.join('|') !== 'hl-problems|hl-storage|hl-numbers' || !hl.prob || !hl.store) { payBad = true; console.log('APP HEALTH (2.91.2): expected Errors and slow calls, Storage and backups and the owner\'s numbers, loaded when opened; got ' + JSON.stringify(hl)); }
  // 2.91.2: Society settings starts with what members see: Member notice, Help number and Loading picture (a super admin here).
  await go(a, 'notice'); await a.waitForTimeout(500); await shot(a, 'a-society-notice');
  const fm = await a.evaluate(() => [...document.querySelectorAll('#app details[id^="fm-"]')].map((d) => d.id + (d.open ? ':open' : '')));
  if (fm.join('|') !== 'fm-notice:open|fm-help|fm-loader|fm-claude') { payBad = true; console.log('SOCIETY SETTINGS (2.91.2): expected Member notice (open), Help number, Loading picture and (2.106.0) Claude\'s proposals, closed; got ' + JSON.stringify(fm)); }
  // Fix the money (2.41.0, was Repair tools; the old name opens it). 2.47.0: one line per problem, opened with a tap; approving is in
  // To do only, and the tools used once in a while are on Other tools.
  await go(a, 'tools'); await a.waitForTimeout(700);
  const fmx = await a.evaluate(() => ({ rows: document.querySelectorAll('#fm details.fmrow').length, open: document.querySelectorAll('#fm details.fmrow[open]').length, waiting: document.querySelectorAll('#fm [data-go="todo"][data-tab="second"]').length, approve: document.querySelectorAll('#fm [data-fmok]').length }));
  if (!fmx.rows || fmx.open || fmx.waiting !== 1 || fmx.approve) { payBad = true; console.log('FIX THE MONEY (2.47.0): expected closed lines and one row to To do for what waits; got ' + JSON.stringify(fmx)); }
  else console.log('ok: Fix the money: ' + fmx.rows + ' lines');
  // 2.92.6, checks made simple: the nightly checks are a few lines; a line that failed is closed with what is wrong, the count, the amount
  // and one button; opened, one line per thing found, each with its own button, and its facts behind "Facts". What passed is one line.
  const ck = await a.evaluate(() => ({ lines: [...document.querySelectorAll('#fm .ckline')].map((l) => l.dataset.fmrow).join('|'), go: document.querySelectorAll('#fm [data-fmrow="c-bank"] .ckgo button').length,
    fine: ((document.querySelector('#fm-fine summary') || {}).textContent || '').trim(), run: !!document.getElementById('fm-run') }));
  if (ck.lines !== 'c-credit|c-statement|c-bank' || ck.go !== 1 || !/^13 of 16 fine$/.test(ck.fine) || !ck.run) { payBad = true; console.log('CHECKS (2.92.6): expected 3 lines that failed (credit, statement, bank), one button on a closed line, "13 of 16 fine" and Run it now; got ' + JSON.stringify(ck)); }
  await shot(a, 'a-checks-closed');
  await a.click('#fm [data-fmrow="c-bank"] details.fmrow > summary').catch(() => {}); await a.waitForTimeout(200); await shot(a, 'a-fixmoney-check');
  await a.click('#fm [data-fmrow="c-bank"] .ckitem details.ckfacts > summary').catch(() => {}); await a.waitForTimeout(200); await shot(a, 'a-checks-facts');
  const fc = await a.evaluate(() => ({ items: document.querySelectorAll('#fm [data-fmrow="c-bank"] .ckitem').length, buttons: document.querySelectorAll('#fm [data-fmrow="c-bank"] .ckitem .mcact button').length, facts: document.querySelectorAll('#fm .ckfacts[open] .cfacts > div').length, grey: document.querySelectorAll('#fm [data-fmrow="c-bank"] .ckgrey').length }));
  if (fc.items !== 2 || fc.buttons !== 2 || !fc.facts || fc.grey > 1) { payBad = true; console.log('CHECKS (2.92.6): expected 2 things found, each with its own button, facts behind Facts, and at most one grey line; got ' + JSON.stringify(fc)); }
  await a.click('#fm [data-fmrow="t-moneyOut"] summary').catch(() => {}); await a.click('#fm [data-fmcheck="moneyOut"]').catch(() => {}); await a.waitForTimeout(500); await shot(a, 'a-fixmoney-moneyout');
  if (!(await a.$('#fmr-moneyOut #fms-moneyOut'))) { payBad = true; console.log('FIX THE MONEY (2.41.0): Check on Money out did not show the list and Send for approval'); }
  // 2.71.0: bulk ticking on the money fix screens. Bank vs app: Tick all above the likely ties with the count on the button; the "In
  // the bank" lines' button appears once a line is ticked, with the count. The money check: "Dealt with N ticked…" in a group. Payments
  // recorded twice: Tick all and "Undo N ticked".
  await go(a, 'bankgap'); await a.waitForTimeout(900);
  // 2.106.0 (WO-12a): it opens on Do next, one list, the largest effect first; a row opens to one card with one filled button and, where
  // the server can work it out, "If you do this". On a phone it opens in place, one at a time.
  // On a laptop the list stays on the left and the row's card is on the right (beside.js).
  await a.click('#bg-next .bxnext > summary:has-text("Record R150")').catch(() => {}); await a.waitForTimeout(400);
  const nx = await a.evaluate((wide) => { const o = [...document.querySelectorAll(wide ? '#bg-next .bxnext > summary[aria-current="true"]' : '#bg-next .bxnext[open]')], b = wide ? [...document.querySelectorAll('#bspane .nxcard')].find((e) => e.offsetParent) : o[0]; return { rows: document.querySelectorAll('#bg-next .bxnext').length, n: (document.getElementById('bg-n') || {}).textContent, state: (document.getElementById('bg-state') || {}).textContent, open: o.length, filled: b ? b.querySelectorAll('.bxacts .btn:not(.alt)').length : 0, eff: b ? (b.querySelector('.nxeff') || {}).textContent : '', beads: document.querySelectorAll('#bg-next .beadsvg').length, sum: (document.getElementById('bg-sum') || {}).open }; }, W >= 1100);
  await shot(a, 'a-bankgap-next');
  if (nx.n !== `Do next (${nx.rows})` || !nx.rows || nx.open !== 1 || nx.filled !== 1 || !/If you do this/.test(nx.eff) || !/owes R0 \(was R75\)/.test(nx.eff) || !/^Not balanced yet\. To close this month, R[\d,.]+ and R[\d,.]+ must each be R50 or less\.$/.test(nx.state) || nx.beads || nx.sum) { payBad = true; console.log('BANK AND APP (2.106.0): expected Do next with its count, one row open with one filled button and what it does, no beads, and the sum folded; got ' + JSON.stringify(nx)); }
  else console.log(`ok: Bank and app: ${nx.n}, one row open, what it does is said`);
  // 2.106.0: What Claude did, its first rows open: one with Put back, one written in the database (no Put back), one put back.
  const did = await a.evaluate(() => { const f = document.getElementById('bg-did'); if (f) f.open = true; document.querySelectorAll('#bg-did .didr details').forEach((d, i) => { if (i < 4) d.open = true; });
    return { rows: document.querySelectorAll('#cd-out>.didr').length, back: document.querySelectorAll('#bg-did [data-qpputback]').length, n: (f ? f.querySelector('summary').textContent : '') }; });
  await a.waitForTimeout(200); await shot(a, 'a-bankgap-did');
  if (did.rows !== 5 || did.back !== 1 || !/What Claude did \(5\)/.test(did.n)) { payBad = true; console.log('WHAT CLAUDE DID (2.106.0): expected 5 rows, one with Put back; got ' + JSON.stringify(did)); }
  await a.evaluate(() => { document.getElementById('bg-did').open = false; });
  await a.click('[data-bxview="kind"]').catch(() => {}); await a.waitForTimeout(200); // the headings and tick boxes, as before
  await a.click('[data-bxsec="match"] > summary').catch(() => {}); await a.click('[data-bxsec="who"] > summary').catch(() => {}); await a.waitForTimeout(200); // 2.90.0: each section is closed at first
  const tie = async () => a.evaluate(() => ({ bar: (document.querySelector('[data-tickbar="likely"] .tbn') || {}).textContent || '', btn: (document.getElementById('bg-tieall') || {}).textContent || '', off: !!(document.getElementById('bg-tieall') || {}).disabled, boxes: document.querySelectorAll('[data-bgtie]').length }));
  const t0 = await tie();
  await a.click('[data-tickall="likely"]').catch(() => {}); await a.waitForTimeout(100);
  const t1 = await tie(); if (t1.btn === `Tie ${t1.boxes} ticked`) { await a.click('[data-tickall="likely"]').catch(() => {}); await a.waitForTimeout(100); }
  const t2 = await tie();
  if (!/^\d+ of \d+ ticked$/.test(t0.bar) || t0.btn !== `Tie ${t0.bar.split(' ')[0]} ticked` || t2.btn !== 'Tie the ticked ones' || !t2.off || t2.bar !== 'None ticked') { payBad = true; console.log('BANK VS APP (2.71.0): expected Tick all above the likely ties and the count on the button; got ' + JSON.stringify({ t0, t1, t2 })); }
  else console.log('ok: Bank vs app: Tick all and "Tie N ticked" on the likely ties');
  const rec0 = await a.evaluate(() => [...document.querySelectorAll('[data-bgticked]')].filter((b) => !b.classList.contains('hide')).length);
  await a.click('[data-tickall="unknown"]').catch(() => {}); await a.waitForTimeout(100);
  const rec1 = await a.evaluate(() => { const b = document.querySelector('[data-bggrp="unknown"] [data-bgticked]'); return b ? { text: b.textContent, hide: b.classList.contains('hide'), each: !document.querySelector('[data-bggrp="unknown"] [data-bgeach]').classList.contains('hide') } : null; });
  await a.evaluate(() => document.querySelector('[data-bggrp="unknown"]').scrollIntoView()); await shot(a, 'a-bankgap-ticked');
  if (rec0 || !rec1 || rec1.hide || rec1.text !== 'Record 2 ticked as one payment' || rec1.each) { payBad = true; console.log('BANK VS APP (2.71.0): expected the record button hidden until a line is ticked, then "Record 2 ticked as one payment" (no "each" without members); got ' + JSON.stringify({ rec0, rec1 })); }
  // 2.90.0: Bank and fixes. The list says it adds up to the gap; a row opens in place with one filled button, one row at a time; the
  // money in and money out buttons only hide lines. Money: a contribution is one closed row that opens to its card with the bead cloth.
  await go(a, 'bankgap'); await a.waitForTimeout(900); await a.click('[data-bxview="kind"]').catch(() => {}); await a.waitForTimeout(200);
  await a.evaluate(() => ['who', 'right'].forEach((x) => { document.querySelector(`[data-bxsec="${x}"]`).open = true; })); await a.waitForTimeout(200); // 2.92.4: Put right (was find)
  await a.click('[data-bgrow="unknown:0"] summary').catch(() => {}); await a.click('[data-bgrow="notSeen:0"] summary').catch(() => {}); await a.waitForTimeout(200);
  const bx = await a.evaluate(() => { const o = [...document.querySelectorAll('.bxd[open]')]; return { sum: !!document.getElementById('bg-sum') && !document.querySelector('#bg-sum .msg.err'), open: o.length, filled: o[0] ? o[0].querySelectorAll('.bxacts .btn:not(.alt)').length : 0, secs: document.querySelectorAll('[data-bxsec]:not([data-bxsec="olddeps"])').length }; });
  await shot(a, 'a-bankgap-row'); await a.click('[data-bxdir="out"]').catch(() => {});
  bx.out = await a.evaluate(() => [...document.querySelectorAll('[data-bxsec]')].filter((e) => !e.hidden).map((e) => e.dataset.dir).join('|'));
  // 2.92.4 (one statement, one list): 6 action groups: Confirm, Say who paid, Match, Put right, Money out (one, for both money-out
  // groups), then Explained, folded. Say who paid shows the old check's hints ("Paid twice?", "Odd amount"); Explained a note with Take the note off.
  // 2.92.8: the old deposits typed by hand are their own group, right after Say who paid, while some are open (not one of the 6).
  bx.names = await a.evaluate(() => [...document.querySelectorAll('[data-bxsec]:not([data-bxsec="olddeps"]) > summary .bxt')].map((e) => e.firstChild.textContent.trim()).join('|'));
  bx.old = await a.evaluate(() => { const w = document.querySelector('[data-bxsec="who"]'); return !!(w && w.nextElementSibling && w.nextElementSibling.dataset.bxsec === 'olddeps'); });
  bx.hints = await a.evaluate(() => [...document.querySelectorAll('[data-bggrp="unrecorded"] .chip.warn')].map((e) => e.textContent).join('|'));
  bx.unnote = await a.evaluate(() => document.querySelectorAll('#bg-exp [data-bgunnote]').length);
  if (!bx.sum || bx.open !== 1 || bx.filled !== 1 || bx.secs !== 5 || bx.out !== 'out' || bx.names !== 'Confirm|Say who paid|Match|Put right|Money out' || bx.hints !== 'Paid twice?|Odd amount' || bx.unnote !== 1 || !bx.old) { payBad = true; console.log('BANK AND FIXES (2.92.4, 2.92.8: old deposits after Say who paid): expected a list that adds up in 5 action groups and Explained, one row open with one filled button, one Money out, the hints and a note to take off; got ' + JSON.stringify(bx)); }
  // 2.107.0 (WO-13), close a month: one that can be closed, one that waits for this admin's approval, and a closed one, whose lines have no
  // button and no tick box but say why, with the quiet hint about "Super admin confirms alone" and its button to that setting.
  const month = async (id, name) => {
    await go(a, 'bankgap'); await a.waitForTimeout(500); await a.waitForSelector('#bg-st'); await a.selectOption('#bg-st', id); // the wait: the page before may be this same one, with its own list
    await a.waitForFunction((v) => (document.getElementById('bg-st') || {}).value === v && !!document.getElementById('bg-close'), id, { timeout: 5000 }).catch(() => {});
    await a.click('#bg-next .bxnext > summary').catch(() => {}); await a.waitForTimeout(300);
    const r = await a.evaluate(() => { const card = [...document.querySelectorAll('.nxcard')].find((e) => e.offsetParent); return { state: (document.getElementById('bg-state') || {}).textContent, main: [...document.querySelectorAll('#bg-close .btn')].map((b) => b.textContent).join('|'), wait: (document.querySelector('#bg-close .apchip') || {}).textContent || '',
      row: card ? card.querySelectorAll('.bxacts button').length : -1, why: card ? (card.querySelector('.bxshut') || {}).textContent || '' : '', hint: !!document.querySelector('.clhint [data-tab="alone"]'), beads: document.querySelectorAll('.bghead .beadsvg').length }; });
    await shot(a, name); return r;
  };
  const cm = [await month('2026-11-01_2026-11-30', 'a-month-ready'), await month('2026-10-01_2026-10-31', 'a-month-waiting'), await month('2026-09-01_2026-09-30', 'a-month-closed')];
  if (cm[0].main !== 'Close this month' || !cm[0].row || cm[1].main !== 'Approve' || cm[1].wait !== 'Waiting for a second admin to close it' || !/^Balanced and closed on /.test(cm[2].state) || cm[2].main !== 'Re-open it' || cm[2].row !== 0
    || cm[2].why !== 'No buttons here: 1 Sep to 30 Sep 2026 is closed. Re-open it first (two admins).' || !cm[2].hint || cm.some((x) => x.beads)) { payBad = true; console.log('CLOSE A MONTH (2.107.0): got ' + JSON.stringify(cm)); }
  else console.log('ok: close a month: ready, waiting and closed');
  await go(a, 'society', { tab: 'alone' }); await a.waitForTimeout(400);
  if (!(await a.evaluate(() => (document.getElementById('ss-alone') || {}).open))) { payBad = true; console.log('CLOSE A MONTH (2.107.0): "Open that setting" did not open Super admin confirms alone'); }
  await go(a, 'calls'); await a.waitForTimeout(900);
  const mt = await a.evaluate(() => { const d = document.querySelector('.mcall'), was = !!d && d.open; if (d) d.open = true; return { was, parts: [...document.querySelectorAll('#app h2.sec')].map((h) => h.textContent).filter((t) => /^(Money in|Families|Bank and app|Books)$/.test(t)).join('|'), cloth: !!(d && d.querySelector('.curcall .beadsvg.cloth')) }; });
  await shot(a, 'a-calls-open');
  if (mt.was || mt.parts !== 'Money in|Families|Bank and app|Books' || !mt.cloth) { payBad = true; console.log('MONEY (2.90.0): expected four parts and a closed contribution that opens to its bead cloth; got ' + JSON.stringify(mt)); }
  // 2.92.4 (one statement, one list): the old line by line check's name opens This statement at Totals and Excel: the work list for
  // Excel at once, and the totals of the saved statement once it is open. No second list, no "Dealt with…", no "Save this check".
  await go(a, 'reconcile'); await a.waitForTimeout(700);
  await a.waitForFunction(() => /Everything received/.test((document.getElementById('mc-out') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  const mc = await a.evaluate(() => ({ open: !!(document.getElementById('mc-fold') || {}).open, csv: !!document.getElementById('mc-csv'), totals: /Everything received/.test((document.getElementById('mc-out') || {}).textContent || ''),
    old: document.querySelectorAll('[data-mcgrp], #mc-seen, [data-mcdone], #mc-recall').length }));
  await a.evaluate(() => { const f = document.getElementById('mc-fold'); if (f) f.scrollIntoView(); }); await shot(a, 'a-reconcile-totals');
  if (!mc.open || !mc.csv || !mc.totals || mc.old) { payBad = true; console.log('TOTALS AND EXCEL (2.92.4): expected the fold open with the Excel button and the totals, and none of the old check\'s lists or buttons; got ' + JSON.stringify(mc)); }
  else console.log('ok: Totals and Excel: the totals and the work list, no second list');
  // Payments recorded twice (made up; only on this screen, so To do's other counts stay as they are).
  const dbl = require('./fixture.cjs').actions.adminDoubles;
  dbl.copies = [{ no: 'P-0461', bp: 'BP-0104', member: 'Jabu Nkosi', amount: 75, paidOn: '2026-11-27', items: ['L-0007'], copyOf: 'P-0459', copy: { no: 'P-0459', amount: 75, paidOn: '2026-11-27', status: 'confirmed' }, line: { date: '2026-11-27', amount: 75, bal: 3120 }, reason: 'Same bank line recorded twice', by: 'Claude for Owner', at: Date.parse('2026-11-28T02:00Z'), block: '', step: 'undo', notYou: '', accepted: { by: 'Admin B', at: Date.parse('2026-11-28T06:00Z'), you: false } },
    { no: 'P-0466', bp: 'BP-0105', member: 'Nandi Khumalo', amount: 150, paidOn: '2026-11-28', items: ['L-0007'], copyOf: 'P-0464', copy: { no: 'P-0464', amount: 150, paidOn: '2026-11-28', status: 'confirmed' }, line: { date: '2026-11-28', amount: 150, bal: 3270 }, reason: 'Same slip sent twice', by: 'Claude for Owner', at: Date.parse('2026-11-29T02:00Z'), block: '', step: 'undo', notYou: '', accepted: { by: 'Admin B', at: Date.parse('2026-11-29T06:00Z'), you: false } }];
  await go(a, 'todo', { tab: 'copies' }); await a.waitForSelector('#cpy-go', { timeout: 5000 }).catch(() => {});
  const cp = async () => a.evaluate(() => ({ bar: (document.querySelector('[data-tickbar="cpy"] .tbn') || {}).textContent || '', btn: (document.getElementById('cpy-go') || {}).textContent || '', off: !!(document.getElementById('cpy-go') || {}).disabled }));
  const c0 = await cp(); await a.click('[data-tickall="cpy"]').catch(() => {}); await a.waitForTimeout(100); const c1 = await cp();
  await a.evaluate(() => { const b = document.getElementById('cpy-go'); if (b) b.scrollIntoView(); }); await shot(a, 'a-copies');
  await a.click('[data-tickall="cpy"]').catch(() => {});
  delete dbl.copies;
  if (c0.bar !== '2 of 2 ticked' || c0.btn !== 'Undo 2 ticked' || c1.btn !== 'Accept or undo the ticked ones' || !c1.off) { payBad = true; console.log('PAYMENTS RECORDED TWICE (2.71.0): expected Tick all and "Undo 2 ticked"; got ' + JSON.stringify({ c0, c1 })); }
  else console.log('ok: Payments recorded twice: Tick all and "Undo 2 ticked"');
  // Record a payment: search, pick a member, the form appears.
  await go(a, 'quick'); await a.waitForTimeout(500); await a.fill('#qk-q', '101'); await a.waitForTimeout(200);
  await a.click('[data-qk]').catch(() => {}); await a.waitForTimeout(300); await shot(a, 'a-quick-form');
  // Record a payment from a slip (made-up, tests/screens/slip.png): read on the page, the member suggested, the form filled in.
  await go(a, 'quick'); await a.waitForTimeout(500); await a.setInputFiles('#qk-f', require('path').join(__dirname, 'slip.png'));
  await a.waitForSelector('#qk-x', { timeout: 60000 }).catch(() => {}); await a.waitForTimeout(300); await shot(a, 'a-quick-slip');
  await a.click('[data-qkyes]').catch(() => {}); await a.waitForTimeout(600); await shot(a, 'a-quick-slip-form');
  // 2.98.0: on a laptop the first payment is only shown beside the list: no slip read, nothing claimed for this admin, no button to
  // confirm or reject, until they open it (the same card as a phone's then).
  const asked = []; const note = (q) => { try { const b = JSON.parse(q.postData() || '{}'); asked.push(b.fn); } catch (e) { /* not a call */ } };
  a.on('request', note);
  await go(a, 'todo', { tab: 'payments' }); await a.waitForTimeout(600);
  if (W >= 900) {
    const sh = await a.evaluate(() => ({ shown: document.querySelectorAll('.sdetail .pshown').length, card: document.querySelectorAll('.sdetail .card.pay,.sdetail .pthumb,.sdetail .swipe').length, btn: !!document.getElementById('pay-open') }));
    sh.calls = asked.filter((f) => f === 'adminChecking' || f === 'adminFileLink');
    await shot(a, 'a-payments-shown');
    if (sh.shown !== 1 || sh.card || !sh.btn || sh.calls.length) { payBad = true; console.log('SHOWN IS NOT OPENED (2.98.0): expected the first payment only shown, no slip and no claim before it is opened; got ' + JSON.stringify(sh)); }
    await a.click('#pay-open').catch(() => {}); await a.waitForTimeout(300);
    if (!asked.includes('adminChecking')) { payBad = true; console.log('SHOWN IS NOT OPENED (2.98.0): opening the payment did not claim it'); }
  }
  a.off('request', note);
  // 2.126.0: on a phone the list comes first (every payment once, none opened, so no slip is read); a tap opens one.
  if (W < 900) {
    const li = await a.evaluate(() => ({ rows: [...document.querySelectorAll('.payrow')].map((r) => r.dataset.payno), groups: document.querySelectorAll('.paygrp').length, card: document.querySelectorAll('.card.pay,.pthumb').length }));
    await shot(a, 'a-payments');
    if (li.rows.length < 5 || new Set(li.rows).size !== li.rows.length || li.groups < 2 || li.card || asked.includes('adminFileLink')) { payBad = true; console.log('PAYMENTS TO CHECK (2.126.0): expected every payment once in its part, and nothing opened; got ' + JSON.stringify(li)); }
    await a.click('[data-payno="P-0452"]').catch(() => {}); await a.waitForTimeout(500);
  }
  // What an admin sees before deciding (the slip, the comparison, every warning) and the slide must fit on one screen, and the picture must load.
  // The picture loads after the page (a few at a time), so wait for it rather than for a fixed time; slow CI machines need longer.
  await a.waitForSelector('.pthumb img', { timeout: 8000 }).catch(() => {});
  await a.waitForSelector('.swipe', { timeout: 8000 }).catch(() => {}); // 2.126.0: the slide comes once the payment history has answered
  // The made-up payment is of 2026. From 2027 on its days carry their year, which wraps the slip's line; the limit is for a payment of this
  // year, as one waiting for its check nearly always is, so the year is taken out before measuring (the picture shows the page as it is).
  await a.evaluate(() => { const w = document.createTreeWalker(document.querySelector('.card.pay') || document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) w.currentNode.data = w.currentNode.data.replace(/( Nov| Dec) 2026\b/g, '$1'); });
  const payCard = await a.evaluate(() => { const c = (document.querySelector('.pthumb') || document.querySelector('.card.pay') || {}).closest ? (document.querySelector('.pthumb') || document.querySelector('.card.pay')).closest('.card.pay') : null; return c ? { h: Math.round(c.querySelector('.pseen').getBoundingClientRect().height + c.querySelector('.pact').getBoundingClientRect().height), img: !!c.querySelector('.pthumb img'), swipe: !!c.querySelector('.swipe'), reject: !!c.querySelector('.prows [data-pay]') && !c.querySelector('.pact [data-pay]') } : null; });
  console.log(`payment card: ${payCard ? payCard.h : '?'}px (at most 700)`);
  if (!payCard || payCard.h > 700 || !payCard.img || !payCard.swipe || !payCard.reject) { payBad = true; console.log('PAYMENT CARD: expected at most 700px to the slide, the proof picture, the slide, and Reject away from it; got ' + JSON.stringify(payCard)); }
  // On a laptop, payments show as a list and the chosen one; arrow keys move, R rejects (with the 5-second undo).
  if (W >= 900) {
    const k = await a.evaluate(() => ({ rows: document.querySelectorAll('.srow').length, order: [...document.querySelectorAll('.srow')].map((r) => r.dataset.sel), on: (document.querySelector('.srow.on') || {}).dataset?.sel }));
    await a.keyboard.press('ArrowDown'); await a.waitForTimeout(150);
    const moved = await a.evaluate(() => (document.querySelector('.srow.on') || {}).dataset?.sel);
    await a.keyboard.press('r'); await a.waitForSelector('#ask-w', { timeout: 3000 }).catch(() => {}); // 2.55.6: the reason the member reads, first
    await a.selectOption('#ask-w', 'slip').catch(() => {}); await shot(a, 'a-reject-why'); await a.click('#ask-ok').catch(() => {}); await a.waitForTimeout(200);
    const after = await a.evaluate(() => ({ rows: document.querySelectorAll('.srow').length, undo: !!document.querySelector('#pops .pop.undo') }));
    await a.click('[data-undo]').catch(() => {}); await a.waitForTimeout(200);
    const back = await a.evaluate(() => document.querySelectorAll('.srow').length);
    if (!(k.rows >= 2 && k.on === k.order[0] && moved === k.order[1] && after.rows === k.rows - 1 && after.undo && back === k.rows)) { payBad = true; console.log('LAPTOP KEYS: expected rows, arrow to move, R to reject with Undo; got ' + JSON.stringify({ k, moved, after, back })); }
    else console.log('ok: laptop payments: list and chosen payment, arrow keys, R with undo');
    // 2.104.0: a saved statement covers the paid date: C asks for the bank line first (lineask.js). Cancel: nothing is confirmed.
    await a.evaluate(() => { const r = [...document.querySelectorAll('.srow')].find((x) => /P-0454/.test(x.textContent)); if (r) r.click(); }); await a.waitForTimeout(150);
    await a.click('#pay-open', { timeout: 1000 }).catch(() => {}); // when a row only shows it
    await a.waitForSelector('.phist .phl', { timeout: 5000 }).catch(() => {}); await a.keyboard.press('c'); await a.waitForSelector('#ask .laline', { timeout: 3000 }).catch(() => {});
    const la = await a.evaluate(() => ({ lines: document.querySelectorAll('#ask .laline [data-la]').length, none: !!document.getElementById('ask-none'), undo: !!document.querySelector('#pops .pop.undo') }));
    await a.click('#ask-none').catch(() => {}); await shot(a, 'a-bank-line'); await a.click('#ask-no').catch(() => {}); await a.waitForTimeout(200);
    const kept = await a.evaluate(() => document.querySelectorAll('.srow').length);
    if (la.lines !== 2 || !la.none || la.undo || kept !== k.rows) { payBad = true; console.log('BANK LINE AT THE CONFIRM (2.104.0): expected two lines to choose from, "No bank line: say why" and nothing confirmed on Cancel; got ' + JSON.stringify({ ...la, kept, rows: k.rows })); }
  }
  // 2.75.0: a cash deposit's card says "Cash deposit" and what its slip says (time, place, depositor); an EFT whose slip reads as a cash
  // deposit slip asks "This looks like a cash deposit slip. Is it?".
  if (W < 900) {
    const cards = [], card = () => a.evaluate(() => ({ chip: document.querySelectorAll('.card.pay .cdchip').length, line: [...document.querySelectorAll('.card.pay .cdline')].map((x) => x.textContent), ask: document.querySelectorAll('.card.pay .kindask [data-paykind]').length }));
    // 2.126.0: the slide is at the bottom of the screen only while every warning is on the screen above it; it never covers one.
    const where = () => a.evaluate(() => { const act = document.querySelector('.pact'), box = act.getBoundingClientRect(), seen = document.querySelector('.pseen').getBoundingClientRect(), nav = document.querySelector('#botnav').getBoundingClientRect(); return { no: document.querySelector('.ptop .muted').textContent, pin: act.classList.contains('pin'), fits: seen.bottom + scrollY + box.height <= nav.top + 1, over: seen.bottom > box.top + 1, nav: box.bottom > nav.top + 1 }; });
    for (const no of ['P-0452', 'P-0454', 'P-0457', 'P-0458']) {
      if (no !== 'P-0452') { await a.click('#app .back'); await a.waitForSelector(`[data-payno="${no}"]`, { timeout: 4000 }).catch(() => {}); await a.click(`[data-payno="${no}"]`).catch(() => {}); await a.waitForTimeout(500); }
      const w = await where(); if (w.no !== no || w.over || (w.pin && (!w.fits || w.nav))) { payBad = true; console.log('SLIDE (2.126.0): expected it under every warning, above the menu; got ' + JSON.stringify(w)); }
      if (no === 'P-0457') { await shot(a, 'a-pay-deposit'); cards.push(await card()); } else if (no === 'P-0458') cards.push(await card());
    }
    const cd = cards.reduce((t, c) => ({ chip: t.chip + c.chip, line: t.line.concat(c.line), ask: t.ask + c.ask }));
    if (cd.chip < 1 || !cd.line.some((x) => /^Deposit slip: paid at 14:32, ATM S1234, ref "BP0107", depositor "A Ndlovu"$/.test(x)) || cd.ask !== 2) { payBad = true; console.log('CASH DEPOSIT CARD (2.75.0): expected the Cash deposit label, the slip line and the question with two answers; got ' + JSON.stringify(cd)); }
  }
  // The contribution tools sit under each card's folds ("See who still owes" since 2.10.0): open them before clicking.
  const openFolds = (pg) => pg.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  // Pictures to share: the death notice (approved request C-0006) and the contribution progress card.
  await go(a, 'todo', { tab: 'requests' }); await a.waitForTimeout(600);
  // 2.20.2: Support requests in folds: the groups in the order of the work, with their counts, open; each request a closed row
  // with its number, name (capitals per word), BP number and status label. 2.32.0: only the requests to check (Names do not
  // match, Pending, Disputed); Approved, Paid and Rejected are on Families to pay, in Money.
  const foldsOf = () => a.evaluate(() => ({
    groups: [...document.querySelectorAll('#todolist details.acc.grp')].map((d) => `${d.dataset.fold}:${d.open ? 'open' : 'closed'}:${d.querySelector('summary').textContent.replace(/\s+/g, ' ').trim()}`),
    rows: [...document.querySelectorAll('#todolist details.acc.req')].map((d) => `${d.open ? 'open' : 'closed'}:${d.querySelector('summary').textContent.replace(/\s+/g, ' ').trim()}`),
    chev: getComputedStyle(document.querySelector('#todolist details.acc.req>summary'), '::after').content }));
  const folds = await foldsOf();
  const wantG = ['g:hold:open:Names do not match · 1', 'g:pending:open:Pending · 2'];
  const wantR = ['closed:C-0009 · Florence Sample Names do not match BP-0104', 'closed:C-0007 · Sipho Zulu Pending BP-0103', 'closed:C-0013 · Nomsa Example Support was on hold Pending BP-0105'];
  if (folds.groups.join('|') !== wantG.join('|') || folds.rows.join('|') !== wantR.join('|') || folds.chev !== '""') { payBad = true; console.log('SUPPORT FOLDS (2.20.2): expected ' + JSON.stringify({ wantG, wantR, chev: '""' }) + ', got ' + JSON.stringify(folds)); }
  else console.log('ok: support requests in folds: groups in order with counts, work open, short rows');
  // 2.32.0: Phone the family comes first on Support requests, above the requests to check. 2.56.1: a request on a name hold that is
  // still open (C-0009) is there no more: it shows once, under Names do not match, with the family's answers in step 1.
  // 2.98.0: with the opened one beside the list (from 1100 px) it is the list's first row, its card on the right.
  const pre = await a.evaluate(() => [...document.querySelectorAll('#todopre > .card h2, #todolist .slist > .srow > b')].map((h) => h.textContent.slice(0, 6)).sort().join('|'));
  if (pre !== 'C-0012') { payBad = true; console.log('PHONE THE FAMILY (2.56.1): expected only the rejected request\'s phone card first on Support requests (the open hold shows once, below), got ' + JSON.stringify(pre)); }
  await shot(a, 'a-todo-support-folds');
  // 2.32.0: Families to pay (Money): the approved request, then the finished ones closed.
  await go(a, 'topay'); await a.waitForTimeout(600);
  const pay = await foldsOf();
  const wantPG = ['g:approved:open:Approved · 1', 'g:paid:closed:Paid · 1', 'g:rejected:closed:Rejected · 1'];
  const wantPR = ['closed:C-0006 · Mavis Ndlovu Waiting for 2 approvals (1 of 2): you BP-0107', 'closed:C-0005 · Thandi Sample Paid BP-0102', 'closed:C-0012 · Thandiwe Sample Rejected BP-0108'];
  if (pay.groups.join('|') !== wantPG.join('|') || pay.rows.join('|') !== wantPR.join('|')) { payBad = true; console.log('FAMILIES TO PAY (2.32.0): expected ' + JSON.stringify({ wantPG, wantPR }) + ', got ' + JSON.stringify(pay)); }
  else console.log('ok: Families to pay: approved first, paid and rejected closed');
  await shot(a, 'a-topay-folds');
  // 2.97.0: the two clear stops on a payment that waits (made up): not enough seen in the bank, and the bank account changed: last 4
  // digits only inside the stop, and one button to phone the family.
  { const act = require('./fixture.cjs').actions; act.adminPayoutBanked = (d) => ({ ok: true, no: d.no, capped: true, banked: 150, collected: 225, notSeen: 75, paidSoFar: 0, waiting: 225, most: 150, over: true, bypass: null, unseen: [{ no: 'P-0431', bp: 'BP-0103', amount: 75, how: 'EFT', paidOn: '2026-11-29' }] });
    await a.reload(); await a.waitForTimeout(1200); await go(a, 'topay'); await a.waitForTimeout(700);
    await a.evaluate(() => document.querySelectorAll('#todolist details.acc').forEach((d) => { d.open = true; })); await a.waitForTimeout(200); await shot(a, 'a-topay-stops');
    const ts = await a.evaluate(() => ({ bank: !!document.querySelector('.ppbank.warn .hline [role="img"]'), acct: (document.querySelector('.ppchg') || {}).textContent || '', tel: document.querySelectorAll('.ppchg a[href^="tel:"]').length }));
    delete act.adminPayoutBanked; await a.reload(); await a.waitForTimeout(1200); await go(a, 'topay'); await a.waitForTimeout(600);
    if (!ts.bank || !/1111/.test(ts.acct) || !/7890/.test(ts.acct) || /5550001111|1234567890/.test(ts.acct) || ts.tel !== 1) { payBad = true; console.log('FAMILIES TO PAY, CLEAR STOPS (2.97.0): expected the bar of the money seen in the bank, and the changed account by its last 4 digits with one phone button; got ' + JSON.stringify(ts)); }
    else console.log('ok: Families to pay: not enough seen, and the account changed, each a clear stop');
  }
  // Money: a closed contribution's fold has the same drawn chevron, not a typed arrow.
  await go(a, 'calls'); await a.waitForTimeout(800); await a.evaluate(() => { const d = document.getElementById('closedcalls'); if (d) d.open = true; });
  const mchev = await a.evaluate(() => { const s = [...document.querySelectorAll('details.card.fold>summary')].find((e) => /^L-0006/.test(e.textContent.trim())); return s ? getComputedStyle(s, '::after').content + '|' + getComputedStyle(s).listStyleType + '|' + s.textContent.replace(/\s+/g, ' ').trim() : ''; });
  if (mchev !== '""|none|L-0006 · Thandi Sample Closed') { payBad = true; console.log('MONEY FOLD (2.20.2): expected the drawn chevron on "L-0006 · Thandi Sample Closed", got ' + JSON.stringify(mchev)); }
  // The rows open to the full cards (the folds are remembered from here on, so the screens below show the cards).
  await go(a, 'topay'); await a.waitForTimeout(600);
  await a.evaluate(() => document.querySelectorAll('#todolist details.acc').forEach((d) => { d.open = true; })); await a.waitForTimeout(200);
  await a.click('[data-notice]'); await a.waitForTimeout(1200); await shot(a, 'a-deathnotice');
  const savePic = async (n) => { const u = await a.evaluate(() => (document.getElementById('pic-img') || {}).src || ''); if (u.startsWith('data:image/png')) fs.writeFileSync(path.join(OUT, `pic-${n}.png`), Buffer.from(u.split(',')[1], 'base64')); else { payBad = true; console.log('PICTURE: no ' + n + ' picture was drawn'); } };
  await savePic('notice');
  // 2.61.0: Help to finish progress on the approved request: the bar, the line and the picture.
  await go(a, 'topay'); await a.waitForTimeout(600);
  await a.evaluate(() => document.querySelectorAll('#todolist details.acc').forEach((d) => { d.open = true; })); await a.waitForTimeout(200);
  const bpl = await a.evaluate(() => { const c = document.querySelector('.ppboost'); return c ? { bar: !!c.querySelector('.bar'), line: (c.querySelector('.ppbline') || {}).textContent || '', btn: !!c.querySelector('[data-bprog]') } : null; });
  if (!bpl || !bpl.bar || !/^Help given R.* · still missing R.* · open until /.test(bpl.line) || !bpl.btn) { payBad = true; console.log('HELP TO FINISH PROGRESS (2.61.0): expected the bar, "Help given … · still missing … · open until …" and the picture button; got ' + JSON.stringify(bpl)); }
  await a.click('[data-bprog]'); await a.waitForTimeout(1200); await shot(a, 'a-boostprogress'); await savePic('boostprogress');
  await go(a, 'calls'); await a.waitForTimeout(800); await openFolds(a); await a.click('[data-prog]'); await a.waitForTimeout(1200); await shot(a, 'a-progress'); await savePic('progress');
  await go(a, 'calls'); await a.waitForTimeout(800); await openFolds(a); await a.click('[data-thanks]'); await a.waitForTimeout(1500); await shot(a, 'a-thanks'); await savePic('thanks');
  // Closing a contribution members still owe: they are kept owing (2.55.6: closing never removes anyone).
  await go(a, 'calls'); await a.waitForTimeout(800); await openFolds(a); await a.click('[data-close]'); await a.waitForTimeout(600); await shot(a, 'a-close-call');
  // Each To do list on its own (a row on To do opens it; the button at the end opens the next list).
  // 2.32.0: credits opens its group at Money paid ahead, onward at Family payment proof. 2.34.0: credits is in Confirm with one tap
  // (asked before 2.34.0), onward under Support requests; Check these is gone.
  for (const [t, n] of [['approvals', 'family'], ['requests', 'support'], ['codes', 'codes'], ['second', 'second'], ['confirm', 'confirm'], ['credits', 'credits'], ['onward', 'onward']]) { await go(a, 'todo', { tab: t }); await a.waitForTimeout(600); await shot(a, 'a-todo-' + n); }
  // 2.17.1: a request on a name hold shows the names once, in one "Names to check" panel: no separate robot flag or red name
  // lines, one Phone button (inside the panel), and the two choices folded so the card stays short.
  await go(a, 'todo', { tab: 'requests' }); await a.waitForTimeout(600);
  await a.evaluate(() => document.querySelectorAll('#todolist details.acc').forEach((d) => { d.open = true; })); // 2.20.2: open the rows
  if (W >= 1100) await a.click('#todolist [data-fold="r:C-0009"] > summary').catch(() => {}); // 2.98.0: beside the list, one at a time
  const held = await a.evaluate(() => {
    const c = [...document.querySelectorAll('#todolist .card')].find((e) => /^C-0009/.test((e.querySelector('h2') || {}).textContent || '')); if (!c) return null;
    const txt = c.innerText;
    return { panels: c.querySelectorAll('.namehold').length, certTimes: (txt.match(/ZODWA FLORRA/g) || []).length, redName: c.querySelectorAll('.namecheck').length,
      flag: /Name may not match|Name does not match/.test(txt), phones: c.querySelectorAll('a[href^="tel:"]').length, folded: c.querySelectorAll('details.nhopt:not([open])').length,
      boxes: [...c.querySelectorAll('input[id^="hs"],input[id^="hrs"]')].filter((e) => !e.closest('details:not([open])')).length, h: Math.round(c.getBoundingClientRect().height),
      // 2.17.2: "The family sent a new certificate" (third choice) and the card's "Replace the death certificate" fold, closed.
      pick: c.querySelectorAll('[data-rcopen]').length, rcFolded: c.querySelectorAll('details.rcfold:not([open])').length,
      rcBoxes: [...c.querySelectorAll('input[id^="rc"]')].filter((e) => !e.closest('details:not([open])')).length,
      // 2.18.0: the red "Name hold" label, the hold first in the red box above the green one, and each word marked.
      pill: c.querySelectorAll('h2 .pill').length, first: ((c.querySelector('.hbox') || {}).className || '') + '|' + ((c.querySelector('.hbox .hbin p') || {}).textContent || ''), // 2.94.0: the red box
      red: c.querySelectorAll('.namehold .nw-no').length, green: c.querySelectorAll('.namehold .nw-ok').length };
  });
  console.log(`held request card: ${held ? held.h : '?'}px`);
  if (!held || held.pill !== 1 || !/^hbox bad namehold\|It cannot be approved until this is sorted/.test(held.first) || held.red !== 3 || held.green !== 2) { payBad = true; console.log('NAME HOLD (2.18.0): expected the red label, the names box as the only red stop (2.97.0: not said in a bar above it too), 3 red and 2 green words; got ' + JSON.stringify(held)); }
  if (!held || held.panels !== 1 || held.certTimes !== 1 || held.redName || held.flag || held.phones !== 1 || held.folded !== 2 || held.boxes || held.pick !== 1 || held.rcFolded !== 1 || held.rcBoxes) { payBad = true; console.log('NAME HOLD: expected one panel with the certificate names once, one Phone button, two folded choices, "The family sent a new certificate" and a closed "Replace the death certificate"; got ' + JSON.stringify(held)); }
  else console.log('ok: name hold: the names shown once, one Phone button, two folded choices, a third choice and the replace fold closed');
  // 2.94.0: the request a support hold stopped (C-0013): one red box that says it once, its timeline, the other check in gold and the
  // passed ones folded.
  if (W >= 1100) await a.click('#todolist [data-fold="r:C-0013"] > summary').catch(() => {}); // 2.98.0: opened beside the list, so its timeline is measured on the screen
  const hd = await a.evaluate(() => { const c = [...document.querySelectorAll('#todolist .card')].find((e) => /^C-0013/.test((e.querySelector('h2') || {}).textContent || '')); if (!c) return null;
    c.id = 'c13'; return { bar: c.querySelectorAll('.hbox.bad h3').length, said: (c.innerText.match(/This cannot be approved/g) || []).length, look: c.querySelectorAll('.pchk p').length, fine: (c.querySelector('.okchk summary') || {}).textContent || '' }; });
  const hdLine = await lineBad(a, '#c13');
  if (!hd || hd.bar !== 1 || hd.said !== 1 || hd.look !== 1 || hd.fine !== '4 checks are fine' || hdLine) { payBad = true; console.log('HOLD (2.94.0): expected one red bar, one timeline that fits, one check to look at and "4 checks are fine"; got ' + JSON.stringify([hd, hdLine])); }
  else console.log('ok: a request a hold stopped: said once, with its timeline');
  if (W >= 1100) await a.click('#todolist [data-fold="r:C-0009"] > summary').catch(() => {});
  // The third choice opens the replace fold (file, the names as printed, why).
  await a.evaluate(() => { const b = [...document.querySelectorAll('[data-rcopen]')][0]; if (b) b.click(); }); await a.waitForTimeout(500);
  const rcOpen = await a.evaluate(() => { const d = document.querySelector('details.rcfold[open]'); return d ? d.querySelectorAll('input').length : 0; });
  if (rcOpen !== 4) { payBad = true; console.log('REPLACE CERTIFICATE: "The family sent a new certificate" should open the fold with 4 boxes; got ' + rcOpen); }
  await shot(a, 'a-todo-replace-cert');
  // 2.18.0: Phone the family on a hold: the words marked, what to say, and three answers instead of "Done".
  await go(a, 'todo', { tab: 'phone' }); await a.waitForTimeout(600); // 2.32.0: opens Support requests, Phone the family first
  // 2.19.1: both kinds of card (the hold C-0009 and C-0012, not accepted) have one green WhatsApp button under Phone, opening
  // WhatsApp in a new tab with the message ready; the hold card shows the WhatsApp already sent; the rejected card keeps "Done".
  // 2.56.1: the hold's answers are on its request card (under Names do not match), opened here; the rejected one stays in Phone the family.
  const ph = await a.evaluate(() => {
    document.querySelectorAll('#todolist details.acc').forEach((d) => { d.open = true; });
    const card = (no, where) => [...document.querySelectorAll(where)].find((e) => ((e.querySelector('h2') || {}).textContent || '').startsWith(no));
    const h = card('C-0009', '#todolist .card'), r = card('C-0012', '#todopre > .card, #bspane .card');
    const waBtn = (c) => (c ? [...c.querySelectorAll('a.btn.wagreen[data-fwa]')].filter((x) => x.href.startsWith('https://wa.me/27') && x.target === '_blank' && /noopener/.test(x.rel)) : []);
    const msg = (c) => (waBtn(c)[0] ? decodeURIComponent(waBtn(c)[0].href.split('?text=')[1] || '') : '');
    return { answers: h ? h.querySelectorAll('[data-fcall]').length : 0, say: !!(h && h.querySelector('.card.say')), words: h ? h.querySelectorAll('.nhcmp .nw-no,.nhcmp .nw-ok').length : 0, done: h ? h.querySelectorAll('[data-phoned]').length : -1,
      wa: waBtn(h).length, sent: !!h && /WhatsApp sent .*\(Admin Two\)\./.test(h.innerText), hmsg: msg(h).includes('the death certificate says ZODWA FLORRA SAMPLE'),
      rwa: waBtn(r).length, rdone: r ? r.querySelectorAll('[data-phoned]').length : 0, rsent: !r || /WhatsApp sent/.test(r.innerText), rmsg: msg(r).includes('(NOMVULA THANDI SAMPLE)') };
  });
  if (ph.answers !== 3 || !ph.say || !ph.words || ph.done) { payBad = true; console.log('PHONE THE FAMILY: expected 3 answers, "What to say" and the marked names, got ' + JSON.stringify(ph)); }
  if (ph.wa !== 1 || !ph.sent || !ph.hmsg || ph.rwa !== 1 || ph.rdone !== 1 || ph.rsent || !ph.rmsg) { payBad = true; console.log('PHONE THE FAMILY (2.19.1): expected one WhatsApp button with the message on each card, "WhatsApp sent" on the hold only, and Done on the rejected card; got ' + JSON.stringify(ph)); }
  else console.log('ok: Phone the family: a WhatsApp button with the message ready on both cards');
  await shot(a, 'a-todo-phone');
  // Possible doubles (money twice, people on two lists, possibly the same person): the pair side by side, then the undo
  // question (what changes, why, a screenshot).
  await go(a, 'todo', { tab: 'doubles' }); await a.waitForTimeout(700); await shot(a, 'a-todo-doubles');
  await a.evaluate(() => { const b = document.querySelector('[data-dundo="P-0433:P-0431"]'); if (b) b.click(); }); await a.waitForTimeout(600);
  if (!(await a.$('#ask'))) console.log('UNDO: the undo question did not open'); await shot(a, 'a-undo');
  await a.click('#ask-no').catch(() => {}); await a.waitForTimeout(200);
  // 2.22.3: the waiting payment of a pair has its own Reject, with a question first ("Same money as P-…" filled in).
  if (!(await a.$('[data-dreject="P-0438:P-0436"]'))) { payBad = true; console.log('DOUBLES (2.22.3): no Reject button on the waiting payment'); }
  await a.evaluate(() => { const b = document.querySelector('[data-dreject="P-0438:P-0436"]'); if (b) { b.scrollIntoView(); b.click(); } }); await a.waitForTimeout(400);
  if (!(await a.$('#ask'))) { payBad = true; console.log('DOUBLES (2.22.3): the reject question did not open'); } await shot(a, 'a-dbl-reject');
  await a.click('#ask-no').catch(() => {}); await a.waitForTimeout(200);
  await a.evaluate(() => { const f = document.querySelector('details.fold'); if (f) { f.open = true; f.scrollIntoView(); } }); await a.waitForTimeout(300);
  if (!(await a.$('[data-dproof]'))) console.log('DOUBLES: no Add proof button in Done'); await shot(a, 'a-doubles-done');
  await a.evaluate(() => { const b = document.createElement('button'); b.dataset.bp = 'BP-0101'; document.body.appendChild(b); b.click(); b.remove(); });
  await a.waitForTimeout(800); await shot(a, 'a-member');
  // 2.32.0: the member page: what they owe now. 2.124.0: on the name card, and the rest is in four tabs, with the first one open.
  const mp = await a.evaluate(() => ({ owes: (document.getElementById('m-owes') || {}).textContent || '', tabs: [...document.querySelectorAll('.mtabs [role=tab]')].map((t) => t.id + (t.getAttribute('aria-selected') === 'true' ? '*' : '')).join(' '), open: [...document.querySelectorAll('[role=tabpanel]')].filter((p) => p.offsetParent).map((p) => p.id).join(' '), more: !!document.querySelector('#mp-more #ln-go'), link: [...document.querySelectorAll('#ln-go')].map((b) => b.textContent).join('') }));
  if (!/^Owes R\d|^All Paid/.test(mp.owes) || !mp.more || mp.tabs !== 'mt-pay* mt-fam mt-req mt-more' || mp.open !== 'mp-pay' || mp.link !== 'Send Sign-in Link') { payBad = true; console.log('MEMBER PAGE (2.124.0): expected what they owe, the four tabs with Payments open, and "Send Sign-in Link" in More; got ' + JSON.stringify(mp)); }
  await a.click('#mt-more').catch(() => {}); await a.waitForTimeout(200); await shot(a, 'a-member-more');
  // 2.106.0: a member on hold: Check first, under what they owe; nothing of it on the page of a member who is not on hold (above).
  const free = await a.evaluate(() => document.querySelectorAll('[data-clue]').length);
  await a.evaluate(() => { const b = document.createElement('button'); b.dataset.bp = 'BP-0105'; document.body.appendChild(b); b.click(); b.remove(); });
  await a.waitForSelector('[data-clue="BP-0105"] .msg', { timeout: 5000 }).catch(() => {}); await shot(a, 'a-member-hold');
  const clue = await a.evaluate(() => (document.querySelector('[data-clue="BP-0105"]') || {}).textContent || '');
  if (free || !/^Check first: a bank line of R75 may be theirs\./.test(clue) || !/P-0398/.test(clue)) { payBad = true; console.log('CHECK FIRST (2.106.0): expected the bank line and the undone payment on the member on hold only; got ' + free + ' ' + JSON.stringify(clue)); }
  await a.evaluate(() => { const b = document.createElement('button'); b.dataset.bp = 'BP-0101'; document.body.appendChild(b); b.click(); b.remove(); }); await a.waitForTimeout(800);
  // Record a payment (amount first): the form near the top of the member page, with quick amounts and where the money goes.
  await a.click('#rec-go').catch(() => {}); await a.waitForTimeout(500);
  await a.click('.qbtns .mini >> nth=1').catch(() => {}); await a.waitForTimeout(200); await shot(a, 'a-member-record');
  // 2.92.8: the old deposits typed by hand, on This statement under Say who paid: a certain line, a pick of possible lines, and none.
  await go(a, 'deposits'); await a.waitForTimeout(900);
  await a.click('[data-odrow="od2"] summary').catch(() => {}); await a.waitForTimeout(200); await a.evaluate(() => { const e = document.getElementById('od'); if (e) e.scrollIntoView(); }); await shot(a, 'a-old-deposits');
  // A member with 14 people: the family list shows rows (no buttons), collapsed to 5 until "Show all 14"; tapping a row opens the sheet.
  await go(a, 'todo'); await a.waitForTimeout(500);
  await a.evaluate(() => { const b = document.createElement('button'); b.dataset.bp = 'BP-0102'; document.body.appendChild(b); b.click(); b.remove(); });
  await a.waitForTimeout(800);
  await a.click('#mt-fam').catch(() => {}); await a.waitForTimeout(200); // 2.124.0: the Family tab
  const famInfo = await a.evaluate(() => ({ rows: document.querySelectorAll('.frow').length, shown: [...document.querySelectorAll('.frow')].filter((r) => r.offsetParent).length, minis: document.querySelectorAll('#famrows .mini').length, places: (document.getElementById('ap-places') || {}).textContent, form: !!document.getElementById('ap-rows') }));
  if (famInfo.places !== '14 of 14, full' || famInfo.form) { famBad = true; console.log('PLACES: a full list should say "14 of 14, full" and hide the form, got ' + JSON.stringify(famInfo)); }
  if (famInfo.rows !== 14 || famInfo.shown !== 5 || famInfo.minis) { famBad = true; console.log('FAMILY LIST: expected 14 rows (5 shown) and no buttons, got ' + JSON.stringify(famInfo)); }
  await shot(a, 'a-member-14');
  await a.click('#fam-all'); await a.waitForTimeout(200);
  await a.click('.frow'); await a.waitForTimeout(300); await shot(a, 'a-member-sheet');
  await a.keyboard.press('Escape');

  // Member, signed out.
  const m = await make(() => {});
  await m.goto(`${BASE}/member/index.html`); await m.waitForTimeout(1000); await shot(m, 'm-home-out');
  for (const v of ['join', 'find', 'status', 'privacy', 'pay', 'signin', 'newcode', 'help']) { await go(m, v); await m.waitForTimeout(500); await shot(m, 'm-' + v + '-out'); await go(m, 'home'); }
  // Joining: the secret code on the screen at once; then the same page when the main list is full (waiting list).
  const fx = require('./fixture.cjs').actions;
  const joinAs = async (pg) => { await go(pg, 'join'); await pg.waitForTimeout(400); await pg.fill('#jn-n', 'Nomsa'); await pg.fill('#jn-s', 'Dube'); await pg.fill('#jn-c', '072 555 0142'); await pg.check('#jn-ok'); };
  await joinAs(m); await m.click('#b-join'); await m.waitForTimeout(400); await shot(m, 'm-join-done'); await go(m, 'home');
  Object.assign(fx.joinInfo, { full: true, waiting: 5 }); Object.assign(fx.joinSociety, { status: 'waiting', place: 6 });
  const mf = await make(() => {});
  await mf.goto(`${BASE}/member/index.html`); await mf.waitForTimeout(800);
  await joinAs(mf); await shot(mf, 'm-join-full'); await mf.click('#b-join'); await mf.waitForTimeout(400); await shot(mf, 'm-join-waiting');
  Object.assign(fx.joinInfo, { full: false }); delete fx.joinInfo.waiting; Object.assign(fx.joinSociety, { status: 'active' }); delete fx.joinSociety.place;

  // Member, signed in as BP-0101 (a fake token: the mock never checks it).
  const tok = 'e30.' + Buffer.from(JSON.stringify({ bp: 'BP-0101', role: 'member' })).toString('base64url') + '.s';
  const s = await make((t) => { sessionStorage.setItem('memberToken', JSON.stringify(t)); }, tok);
  await s.goto(`${BASE}/member/index.html`); await s.waitForTimeout(1200); await shot(s, 'm-home-in');
  // 2.11.0: "Sawubona, Thandi", one calm card when nothing is owed (BP-0101 has paid; a payment is being checked), and five tiles.
  // 2.123.0: the card is the status list: a header and three rows, and nothing of the own beads on Home (they are on My details).
  const home = await s.evaluate(() => ({ h: document.getElementById('home-h').textContent, ok: !!document.querySelector('#acct #okcard'), owe: !!document.querySelector('#acct #owecard'),
    tiles: [...document.querySelectorAll('#v-home .tile')].filter((e) => e.offsetParent).map((e) => e.querySelector('.ti').innerText.trim()), big: ((document.querySelector('#okcard .sc-h h2') || {}).textContent || '').trim(), rows: [...document.querySelectorAll('#okcard .sc-r .lb')].map((e) => e.textContent).join('|'), own: !!document.querySelector('#v-home #ownbeads'),
    beads: [...document.querySelectorAll('#v-home .tile .tic .bico')].filter((e) => e.getBoundingClientRect().width >= 30).length })); // 2.80.0: each tile's bead icon
  if (home.h !== 'Sawubona, Thandi' || !home.ok || home.owe || !home.big || home.own || (!LANG_CODE && home.rows !== 'Contributions|Family support|Last payment') || home.tiles.join('|') !== 'Pay|My family|Report a death|Help|My details' || home.beads !== 5) { famBad = true; console.log('HOME: expected "Sawubona, Thandi", the calm status list with three rows, no own beads, and five tiles, got ' + JSON.stringify(home)); }
  // 2.112.0: the helper beads: the newest hangs from the string, older ones under it; no bead over another or outside the card.
  await go(s, 'me'); await s.waitForTimeout(300); await s.evaluate(() => { document.getElementById('me-r-beads').open = true; }); await s.waitForTimeout(200);
  const hb = await s.evaluate(() => {
    const card = document.querySelector('#me-r-beads:not(.hide) #ownbeads'); if (!card) return null;
    const c = card.getBoundingClientRect(), r = [...card.querySelectorAll('.ob')].map((e) => e.getBoundingClientRect());
    return { said: [...card.querySelectorAll('[data-edition]')].map((e) => e.getAttribute('aria-label').replace(/\u00a0/g, ' ')).join('|'), big: card.querySelectorAll('.obh').length, note: card.querySelector('.obnote').textContent.replace(/\u00a0/g, ' '),
      bad: r.some((x, i) => x.left < c.left || x.right > c.right || r.some((y, j) => j > i && x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1)) };
  });
  if (!hb || hb.bad || hb.big !== 1 || (!LANG_CODE && (hb.said !== 'Helper bead, December 2026|Helper bead, November 2026|Helper bead, October 2026' || hb.note !== 'Helper bead, December 2026For the extra help you gave.'))) { famBad = true; console.log('HELPER BEADS (2.112.0): got ' + JSON.stringify(hb)); }
  await go(s, 'home'); await s.waitForTimeout(300);
  // 2.120.1: a super admin viewing this member (read only) sees the same helper beads; giving from money paid ahead is refused in the page.
  const tokV = 'e30.' + Buffer.from(JSON.stringify({ bp: 'BP-0101', role: 'member', viewAs: 'owner@example.com', exp: Date.now() + 36e5 })).toString('base64url') + '.s';
  const va = await make(() => {});
  await va.goto(`${BASE}/member/index.html#viewas=${encodeURIComponent(tokV)}`); await va.waitForTimeout(1200); await shot(va, 'm-home-viewas');
  const use = await va.$('[data-boostuse]'); if (use) { await use.click(); await use.click(); await va.waitForTimeout(200); }
  const vw = await va.evaluate(() => ({ bar: !document.getElementById('viewas').classList.contains('hide'), beads: document.querySelectorAll('#me-r-beads:not(.hide) [data-edition]').length, err: (document.querySelector('#homeboost [role="alert"]:not(.hide)') || {}).textContent || '' }));
  if (!vw.bar || vw.beads !== 3 || !/read only/.test(vw.err)) { famBad = true; console.log('VIEW AS A MEMBER (2.120.1): expected the bar, three helper beads and "read only" on giving, got ' + JSON.stringify(vw)); }
  // 2.70.0: the BP number as the bank reference: the card says it once, with a big Copy button and Got it (which hides it).
  const rt = await s.evaluate(() => ({ text: ((document.querySelector('#homeref .reftip p') || {}).textContent || '').trim(), copy: ((document.querySelector('#homeref .reftip .btn') || {}).textContent || '').trim(), ok: !!document.getElementById('reftip-ok') }));
  if (rt.text !== 'Please use BP-0101 as the reference when you pay. It lets us find your payment in the bank straight away.' || rt.copy !== 'Copy BP-0101' || !rt.ok) { famBad = true; console.log('HOME REFERENCE CARD (2.70.0): expected the sentence, "Copy BP-0101" and Got it, got ' + JSON.stringify(rt)); }
  await shot(s, 'm-home-reftip');
  await s.click('#reftip-ok'); await s.waitForTimeout(200);
  if (await s.$('#homeref .reftip')) { famBad = true; console.log('HOME REFERENCE CARD (2.70.0): Got it did not hide the card'); }
  await s.evaluate(() => localStorage.removeItem('bp-reftip'));
  for (const v of ['pay', 'family', 'report', 'history', 'me', 'help']) { await go(s, v); await s.waitForTimeout(700); await shot(s, 'm-' + v + '-in'); await go(s, 'home'); }
  // 2.49.0: My details is short rows: every row open.
  await go(s, 'me'); await s.waitForTimeout(300); await s.evaluate(() => document.querySelectorAll('#v-me details.merow').forEach((d) => { d.open = true; })); await shot(s, 'm-me-open'); await go(s, 'home');
  // 2.33.0: Help starts with WhatsApp an admin (under the 2.80.0 bead band) and each question is a fold (one open here); Pay folds the date ("Paid today. Change").
  await go(s, 'help'); await s.waitForTimeout(500);
  const hp = await s.evaluate(() => ({ first: (document.querySelector('#v-help > :not(.backtop):not(h1):not(#help-band)') || {}).id || '', folds: document.querySelectorAll('#v-help .faq details').length, r15: /up to R15,000/.test(document.getElementById('v-help').textContent) }));
  if (hp.first !== 'help-wa' || hp.folds !== 7 || !hp.r15) { famBad = true; console.log('HELP (2.33.0): expected WhatsApp an admin first, 7 folded questions and "up to R15,000", got ' + JSON.stringify(hp)); }
  await s.evaluate(() => { const d = document.querySelector('#v-help .faq details'); if (d) d.open = true; }); await shot(s, 'm-help-question'); await go(s, 'home');
  // 2.35.0: Pay is one step per screen: 1 the amount and our bank details, 2 how much, how and when, 3 the proof and Send.
  // 2.99.0: from 1100px the three are side by side, and a step not reached yet waits (inert): on() is "can the member use this step".
  await s.evaluate(() => { window.on = (n) => { const e = document.getElementById('pay-s' + n); return !e.classList.contains('hide') && !e.inert; }; });
  await go(s, 'pay'); await s.waitForTimeout(700);
  const ps1 = await s.evaluate(() => ({ step: (document.getElementById('pay-step') || {}).textContent || '', s2: on(2), s3: on(3), side: ['.pay-acct', '#pay-s2', '#pay-s3'].every((q) => document.querySelector(q).getClientRects().length > 0), warn: /Our bank account never changes/.test(document.getElementById('pay-s1').textContent) }));
  await s.click('#pay-next1'); await s.waitForTimeout(300);
  const ps2 = await s.evaluate(() => ({ step: document.getElementById('pay-step').textContent, s1: on(1), s2: on(2), s3: on(3) }));
  await shot(s, 'm-pay-2');
  await s.evaluate(() => { const d = document.getElementById('pay-datebox'); if (d) d.open = true; }); await shot(s, 'm-pay-date');
  // 2.75.0: no way of paying is ticked; Next asks the member to choose (then EFT is chosen for the rest of the steps).
  const howNone = await s.evaluate(() => document.querySelectorAll('input[name="pay-how"]:checked').length);
  await s.click('#pay-next2'); await s.waitForTimeout(200); await shot(s, 'm-pay-choice');
  const howSaid = await s.evaluate(() => ({ err: document.getElementById('e-pay2').textContent, s2: on(2) && !on(3), cash: /Cash deposit at the bank or ATM/.test(document.getElementById('pay-s2').textContent) }));
  if (howNone !== 0 || !/choose how you paid/.test(howSaid.err) || !howSaid.s2 || !howSaid.cash) { payBad = true; console.log('PAY CHOICE (2.75.0): expected nothing ticked, "Please choose how you paid." on step 2 and "Cash deposit at the bank or ATM"; got ' + JSON.stringify({ howNone, howSaid })); }
  await s.click('#v-pay .choice:has(input[value="EFT"])');
  // 2.55.14: a very large amount is asked about once ("You typed R5,000. Is that right?"); the amount is put back after.
  const amt0 = await s.inputValue('#pay-amt');
  await s.fill('#pay-amt', '5000'); await s.click('#pay-next2'); await s.waitForTimeout(300); await shot(s, 'm-pay-bigask');
  const bigask = await s.evaluate(() => ({ said: document.getElementById('pay-bigask').textContent, s2: on(2) && !on(3) }));
  if (!/R5,000/.test(bigask.said) || !bigask.s2) { payBad = true; console.log('LARGE AMOUNT (2.55.14): expected the question on step 2, got ' + JSON.stringify(bigask)); }
  await s.fill('#pay-amt', amt0);
  await s.click('#pay-next2'); await s.waitForTimeout(300);
  const ps3 = await s.evaluate(() => ({ step: document.getElementById('pay-step').textContent, s3: on(3), send: !!document.querySelector('#pay-s3 #b-pay') }));
  await shot(s, 'm-pay-3');
  // 2.75.0: EFT chosen, and a photo taken here: "Is this a cash deposit slip?" before anything is sent.
  await s.setInputFiles('#pay-cam', path.join(__dirname, 'slip.png')); await s.waitForTimeout(200);
  await s.click('#b-pay'); await s.waitForTimeout(300); await shot(s, 'm-pay-kindask');
  const ka = await s.evaluate(() => ({ shown: !document.getElementById('pay-kindask').classList.contains('hide'), text: document.getElementById('pay-kindask').textContent, yes: !!document.getElementById('pay-kindyes'), no: !!document.getElementById('pay-kindno'), s3: !document.getElementById('pay-s3').classList.contains('hide') }));
  if (!ka.shown || !/Is this a cash deposit slip\?/.test(ka.text) || !ka.yes || !ka.no || !ka.s3) { payBad = true; console.log('DEPOSIT SLIP QUESTION (2.75.0): expected "Is this a cash deposit slip?" with two answers on step 3; got ' + JSON.stringify(ka)); }
  const wide = W >= 1100, stepSaid = (n) => (wide ? '' : `Step ${n} of 3`); // side by side each card has its number instead
  if (ps1.step !== stepSaid(1) || ps1.side !== wide || ps1.s2 || ps1.s3 || !ps1.warn || ps2.step !== stepSaid(2) || ps2.s1 !== wide || !ps2.s2 || ps2.s3 || ps3.step !== stepSaid(3) || !ps3.s3 || !ps3.send) { famBad = true; console.log('PAY STEPS (2.35.0; 2.99.0 side by side from 1100px): expected step 1 with the bank warning, then 2, then 3 with Send, never a later step before Next; got ' + JSON.stringify({ ps1, ps2, ps3 })); }
  await go(s, 'home');
  // Report a death, steps 2 and 3 (a person, a date and a certificate filled in). 2.33.0: BP-0101 has requests, so the form opens
  // with the button in the card above Your Requests.
  await go(s, 'report'); await s.waitForTimeout(700);
  await s.click('#rep-another'); await s.waitForTimeout(300); await shot(s, 'm-report-another');
  await s.click('#rep-people .choice:not(:has(input[disabled]))'); await s.click('#rep-next1'); await s.click('#v-report .choice:has(input[value="yesterday"])');
  // 2.18.0: the name on the list with the two rules, and "I checked" before the certificate is added.
  const nc = await s.evaluate(() => ({ name: (document.getElementById('rep-ncname') || {}).textContent || '', rules: document.querySelectorAll('#rep-ncrules li').length }));
  if (!/[A-Z]{2,}$/.test(nc.name) || nc.rules < 1) { famBad = true; console.log('NAME CHECK: expected the family-list name with the surname in capitals and the rules, got ' + JSON.stringify(nc)); }
  await s.check('#rep-namesok');
  await s.setInputFiles('#rep-file', { name: 'certificate.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') }); await shot(s, 'm-report-2');
  await s.click('#rep-next2'); await s.waitForTimeout(300); await shot(s, 'm-report-3');
  // 2.33.0: the optional bank letter is folded; open, it shows the two picture buttons.
  await s.evaluate(() => { const d = document.getElementById('bank-fold'); if (d) d.open = true; }); await shot(s, 'm-report-3-letter'); await go(s, 'home');
  // Report a death shows the member's own requests with their steps (2.11.0); Pay shows "Your payments" under the steps.
  await go(s, 'report'); await s.waitForTimeout(700);
  // 2.125.0: a card with one button, one line for each request (the one that asks something first, by a sign and by words), no form.
  const reqs = await s.evaluate(() => ({ rows: [...document.querySelectorAll('#rep-mine .rql [data-rq]')].map((e) => e.dataset.rq).join(), act: [...document.querySelectorAll('#rep-mine .act')].map((e) => e.textContent).join('|'), signs: document.querySelectorAll('#rep-mine .rql .dot svg').length,
    another: !document.getElementById('rep-another').classList.contains('hide') && !document.getElementById('rep-top').classList.contains('hide'), form: !document.getElementById('rep-form').classList.contains('hide') }));
  if (reqs.rows !== 'C-0010,C-0008,C-0011,C-0004' || !/^Names being checked\. See what to do\.$/.test(reqs.act) || reqs.signs !== 4 || !reqs.another || reqs.form) { famBad = true; console.log('YOUR REQUESTS (2.125.0): expected the card with its button, 4 lines with a sign (the names being checked first, with "See what to do.") and the form closed, got ' + JSON.stringify(reqs)); }
  // Each request on its own: 4 steps for the three with steps, none for the one not approved; the heading says who it is for.
  const openReq = async (no) => { await s.click(`#rep-mine [data-rq="${no}"]`); await s.waitForTimeout(300); return s.evaluate((n) => ({ h: document.getElementById('rep-h').textContent, list: !document.getElementById('rep-mine').classList.contains('hide'), steps: document.querySelectorAll('#rep-req .steps li').length, held: document.querySelectorAll('#rep-req .steps li.held').length,
    head: (document.querySelector('#rep-req .rqnow h2') || {}).textContent || '', names: document.querySelectorAll('#rep-req .namecmp p').length, wa: !!document.getElementById('rqwa-' + n) }), no); };
  const toList = async () => { await s.click('#v-report .backtop'); await s.waitForTimeout(300); };
  // 2.18.0: the request on a name hold: what is wrong, Checked held, both names, and the WhatsApp button.
  const hq = await openReq('C-0010'); await shot(s, 'm-report-names');
  if (hq.head !== 'The names do not match yet' || hq.held !== 1 || hq.steps !== 4 || hq.names !== 2 || !hq.wa || hq.list || !/Zodwa/.test(hq.h)) { famBad = true; console.log('NAME HOLD (member): expected what is wrong first, Checked held, both names and WhatsApp, got ' + JSON.stringify(hq)); }
  await toList(); const app4 = await openReq('C-0008'); await toList(); const paid4 = await openReq('C-0004'); await shot(s, 'm-report-received'); await toList();
  if (app4.steps !== 4 || paid4.steps !== 4 || !app4.wa || !paid4.wa) { famBad = true; console.log('YOUR REQUESTS: expected 4 steps and WhatsApp for the approved and the paid one, got ' + JSON.stringify({ app4, paid4 })); }
  // 2.94.0: not approved because of a hold: the navy bar, the timeline with its dates inside the box, and the WhatsApp button.
  const rj = await openReq('C-0011');
  const hs = await s.evaluate(() => { const b = document.querySelector('#rep-req .hbox'); return { bar: b ? b.querySelector('h3').textContent.trim() : '', red: !!b && b.classList.contains('bad'), wa: !!document.getElementById('rqwa-C-0011') }; });
  if (hs.bar !== 'We could not approve this request' || hs.red || !hs.wa || rj.steps || (await lineBad(s, '#rep-req'))) { famBad = true; console.log('HOLD (member, 2.94.0): expected the navy bar, one timeline that fits and WhatsApp, got ' + JSON.stringify(hs)); }
  await shot(s, 'm-report-held');
  await go(s, 'pay'); await s.waitForTimeout(700);
  // 2.80.0: the newest payment (being checked here) is the bead screen with the hourglass.
  const mine = await s.evaluate(() => ({ row: (document.querySelector('#pay-mine [data-go="history"]') || {}).textContent || '', trk: !!document.querySelector('#v-history .receipt-bead .beadsvg.bi-hourglass') }));
  if (!/^Your paymentsP-/.test(mine.row) || !mine.trk) { famBad = true; console.log('YOUR PAYMENTS (2.80.0): expected one row on Pay with the newest payment, and its bead screen on the page it opens, got ' + JSON.stringify(mine)); }
  await go(s, 'home');
  // An invite link (/?bp=0101) shows the sign-in screen with BP-0101 filled in, and the address is cleaned.
  const lk = await make(() => {});
  await lk.goto(`${BASE}/member/index.html?bp=0101`); await lk.waitForTimeout(900);
  const linked = await lk.evaluate(() => ({ bp: document.getElementById('in-bp').value, url: location.search, shown: !document.getElementById('v-signin').classList.contains('hide') }));
  if (linked.bp !== 'BP-0101' || linked.url || !linked.shown) { famBad = true; console.log('INVITE LINK: expected BP-0101 filled in, sign-in shown and no ?bp in the address, got ' + JSON.stringify(linked)); }
  await shot(lk, 'm-invite-link');
  // The one-time link from the invite message (/?bp=0101&k=...) opens the "type the last 4 digits" screen and cleans the address.
  const lk2 = await make(() => {});
  await lk2.goto(`${BASE}/member/index.html?bp=0101&k=abcdefghjkmnpqrstuvw`); await lk2.waitForTimeout(900);
  const linked2 = await lk2.evaluate(() => ({ url: location.search, shown: !document.getElementById('v-link').classList.contains('hide'), bp: document.getElementById('lk-bp').textContent }));
  if (!linked2.shown || linked2.url || linked2.bp !== 'BP-0101') { famBad = true; console.log('SIGN-IN LINK: expected the last-4-digits screen for BP-0101 and a clean address, got ' + JSON.stringify(linked2)); }
  await shot(lk2, 'm-signin-link');
  // 2.22.5: a kept sign-in the server refuses (BP-0990: a new secret code was given). My details tapped on the way: the sign-in
  // form with why, never "You do not have access to that", and the saved sign-in is gone.
  const tokS = 'e30.' + Buffer.from(JSON.stringify({ bp: 'BP-0990', role: 'member', trusted: true })).toString('base64url') + '.s';
  const staleAt = async (q) => { const pg = await make((t) => { localStorage.setItem('memberToken', JSON.stringify(t)); }, tokS); await pg.goto(`${BASE}/member/index.html${q}`); return pg; };
  const stState = (pg) => pg.evaluate(() => ({ signin: !document.getElementById('v-signin').classList.contains('hide'), link: !document.getElementById('v-link').classList.contains('hide'),
    home: !document.getElementById('v-home').classList.contains('hide'), in: document.body.classList.contains('in'), tok: localStorage.getItem('memberToken') || sessionStorage.getItem('memberToken'),
    why: (document.querySelector('#v-signin .ended') || {}).textContent || '', whyHome: (document.querySelector('#v-home .ended') || {}).textContent || '', whyLink: (document.querySelector('#v-link .ended') || {}).textContent || '',
    bp: document.getElementById('in-bp').value, lk: document.getElementById('lk-bp').textContent, noAccess: /do not have access/.test(document.body.innerText), url: location.search }));
  const WHY = 'Your secret code was changed, so this phone was signed out. Please sign in with your new secret code.';
  const st1 = await staleAt(''); await st1.waitForTimeout(150); await st1.evaluate(() => document.getElementById('mebtn').click()); await st1.waitForTimeout(1800);
  const s1 = await stState(st1);
  if (!s1.signin || s1.in || s1.tok || s1.why !== WHY || s1.noAccess) { famBad = true; console.log('STALE SIGN-IN, MY DETAILS: expected the sign-in form with why, signed out, no "no access", got ' + JSON.stringify(s1)); }
  await shot(st1, 'm-signin-stale');
  const st2 = await staleAt(''); await st2.waitForTimeout(1800);
  const s2 = await stState(st2);
  if (!s2.home || s2.in || s2.tok || s2.whyHome !== WHY) { famBad = true; console.log('STALE SIGN-IN, HOME: expected the signed-out home with why, got ' + JSON.stringify(s2)); }
  await shot(st2, 'm-home-stale');
  // The same refused sign-in opening the invite link for the same member (/?bp=0990), and the one-time link (/?bp=0990&k=…).
  const st3 = await staleAt('?bp=0990'); await st3.waitForTimeout(1800);
  const s3 = await stState(st3);
  if (!s3.signin || s3.in || s3.tok || s3.bp !== 'BP-0990' || s3.why !== WHY || s3.url) { famBad = true; console.log('STALE SIGN-IN, INVITE LINK: expected the sign-in with BP-0990 and why, got ' + JSON.stringify(s3)); }
  const st4 = await staleAt('?bp=0990&k=abcdefghjkmnpqrstuvw'); await st4.waitForTimeout(1800);
  const s4 = await stState(st4);
  if (!s4.link || s4.in || s4.tok || s4.lk !== 'BP-0990' || s4.whyLink !== WHY || s4.url) { famBad = true; console.log('STALE SIGN-IN, ONE-TIME LINK: expected the last-4-digits screen for BP-0990 with why, got ' + JSON.stringify(s4)); }
  await shot(st4, 'm-signin-link-stale');
  // A working sign-in (BP-0101) and the invite link of another member (BP-0102): asked which one, then "Sign out and use BP-0102".
  const ob = await make((t) => { sessionStorage.setItem('memberToken', JSON.stringify(t)); }, tok);
  await ob.goto(`${BASE}/member/index.html?bp=0102`); await ob.waitForTimeout(1200);
  const o1 = await ob.evaluate(() => ({ shown: !document.getElementById('otherbp').classList.contains('hide'), text: (document.querySelector('#otherbp p') || {}).textContent || '',
    btns: [...document.querySelectorAll('#otherbp button')].map((b) => b.textContent), in: document.body.classList.contains('in'), url: location.search }));
  if (!o1.shown || o1.text !== 'This phone is signed in as BP-0101. The link is for BP-0102.' || o1.btns.join('|') !== 'Sign out and use BP-0102|Stay as BP-0101' || !o1.in || o1.url) { famBad = true; console.log('OTHER MEMBER\'S LINK: expected the question with both buttons, still signed in, got ' + JSON.stringify(o1)); }
  await shot(ob, 'm-home-otherbp');
  await ob.click('#ob-out'); await ob.waitForTimeout(500);
  const o2 = await ob.evaluate(() => ({ signin: !document.getElementById('v-signin').classList.contains('hide'), bp: document.getElementById('in-bp').value, tok: sessionStorage.getItem('memberToken') || localStorage.getItem('memberToken'), in: document.body.classList.contains('in') }));
  if (!o2.signin || o2.bp !== 'BP-0102' || o2.tok || o2.in) { famBad = true; console.log('OTHER MEMBER\'S LINK, SIGN OUT: expected the sign-in with BP-0102 and signed out, got ' + JSON.stringify(o2)); }
  // The link of the member already signed in: Home as before, nothing asked.
  const same = await make((t) => { sessionStorage.setItem('memberToken', JSON.stringify(t)); }, tok);
  await same.goto(`${BASE}/member/index.html?bp=0101`); await same.waitForTimeout(1200);
  const o3 = await same.evaluate(() => ({ asked: !document.getElementById('otherbp').classList.contains('hide'), in: document.body.classList.contains('in'), card: !!document.querySelector('#acct #okcard') }));
  if (o3.asked || !o3.in || !o3.card) { famBad = true; console.log('OWN LINK: expected Home signed in with the card and no question, got ' + JSON.stringify(o3)); }
  // A member on hold (fee paid, family listed) must be told support is on hold, never "fully active".
  const tokH = 'e30.' + Buffer.from(JSON.stringify({ bp: 'BP-0105', role: 'member' })).toString('base64url') + '.s';
  const hm = await make((t) => { sessionStorage.setItem('memberToken', JSON.stringify(t)); }, tokH);
  await hm.goto(`${BASE}/member/index.html`); await hm.waitForTimeout(1200); await shot(hm, 'm-home-hold');
  const holdLine = await hm.evaluate(() => (document.querySelector('#acct .scard') || {}).textContent || '');
  if (!/on hold/i.test(holdLine) || /fully active/i.test(holdLine)) { famBad = true; console.log('ON HOLD: the status line should say support is on hold, got ' + JSON.stringify(holdLine)); }
  // 2.74.0: on hold, the buddy link stays inside the three choices (I need help), not under the money card.
  if (await hm.$('#homebud details')) { famBad = true; console.log('BUDDY ON HOLD (2.74.0): the fold under the money card is only for a member not on hold'); }
  // 2.79.0: a family dealing with a death (BP-0103, a request on a name hold) gets the quiet Home: no "All paid", no tips or asks.
  const tokQ = 'e30.' + Buffer.from(JSON.stringify({ bp: 'BP-0103', role: 'member' })).toString('base64url') + '.s';
  const qh = await make((t) => { sessionStorage.setItem('memberToken', JSON.stringify(t)); }, tokQ);
  await qh.goto(`${BASE}/member/index.html`); await qh.waitForTimeout(1200); await shot(qh, 'm-home-quiet');
  const quiet = await qh.evaluate(() => ({ h: document.getElementById('home-h').textContent, rest: /Lala ngoxolo/.test(document.getElementById('acct').textContent),
    words: [...document.querySelectorAll('#acct .qcard h2')].map((e) => e.textContent), see: !!document.querySelector('#acct .qcard [data-go="report"]'),
    cheer: !!document.querySelector('#acct .scard, #me-r-beads:not(.hide), #acct #homeboost .card, #homeref .reftip'),
    beads: [...document.querySelectorAll('#v-home .beadsvg')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.getAttribute('class')).join(','), // 2.80.0: one candle only
    tiles: [...document.querySelectorAll('#v-home .tile')].filter((e) => e.offsetParent).map((e) => e.querySelector('.ti').innerText.trim()) }));
  if (!/^We are sorry for your loss, /.test(quiet.h) || !quiet.rest || !quiet.words.includes('Names being checked') || !quiet.see || quiet.cheer || quiet.beads !== 'beadsvg bico bi-candle-muted candle' || quiet.tiles.join('|') !== 'Pay|My family|Report another death|Help|My details') { famBad = true; console.log('QUIET HOME (2.79.0): expected the sorry greeting, "Lala ngoxolo", "Names being checked" with "See my request", nothing cheerful and "Report another death", got ' + JSON.stringify(quiet)); }
  // Member who owes the registration fee: the "Pay now" card must be visible without scrolling.
  const tok5 = 'e30.' + Buffer.from(JSON.stringify({ bp: 'BP-0108', role: 'member' })).toString('base64url') + '.s';
  const o = await make((t) => { sessionStorage.setItem('memberToken', JSON.stringify(t)); }, tok5);
  await o.goto(`${BASE}/member/index.html`); await o.waitForTimeout(1200); await shot(o, 'm-home-owes');
  if (await o.evaluate(() => !!document.querySelector('#acct #ownbeads'))) { famBad = true; console.log('OWN BEADS (2.123.0): still on Home'); }
  // The one card says the total and each item (registration fee R65 and L-0007 R75), and the membership is paused; Pay stands out.
  const owes = await o.evaluate(() => ({ big: (document.querySelector('#owecard .sc-h h2') || {}).textContent, lines: document.querySelectorAll('#owecard .sc-r li:first-child .ln').length, btn: (document.querySelector('#owecard .btn') || {}).textContent, paused: /paused/.test((document.getElementById('owecard') || {}).textContent || ''), tile: !document.getElementById('tile-pay').classList.contains('hide') }));
  // 2.35.0: the big button is the way to Pay: no Pay tile as well while something is owed.
  if (owes.big !== 'You owe R140' || owes.lines !== 2 || owes.btn !== 'Pay R140 now' || !owes.paused || owes.tile) { famBad = true; console.log('OWE CARD: expected "You owe R140", 2 lines, "Pay R140 now", paused and no Pay tile, got ' + JSON.stringify(owes)); }
  // A member who only owes a contribution (BP-0102): 2.33.0: one line with its date and no amount (the amount is the big line and
  // the button), and no vague "Pay by the date…" line.
  const tokC = 'e30.' + Buffer.from(JSON.stringify({ bp: 'BP-0102', role: 'member' })).toString('base64url') + '.s';
  const oc = await make((t) => { sessionStorage.setItem('memberToken', JSON.stringify(t)); }, tokC);
  await oc.goto(`${BASE}/member/index.html`); await oc.waitForTimeout(1200); await shot(oc, 'm-home-owes-call');
  const one = await oc.evaluate(() => ({ lines: document.querySelectorAll('#owecard .sc-r li:first-child .ln').length, one: ((document.querySelector('#owecard .sc-r .ln') || {}).innerText || '').replace(/\s+/g, ' ').trim(), vague: /Pay by the date/.test((document.getElementById('owecard') || {}).textContent || '') }));
  if (one.lines !== 1 || !/^R75 (is late For the late .+ was due |to pay by .+ For the late )/.test(one.one) || / · /.test(one.one) || one.vague) { famBad = true; console.log('ONE THING OWED (2.33.0): expected one line "R75 is late" or "R75 to pay by …" with who it is for, and no "Pay by the date", got ' + JSON.stringify(one)); }
  // 2.74.0: owing but not on hold: "Ask someone you trust to help", folded right under the money card, with "what you owe" (never "late").
  const bud = await oc.evaluate(() => { const d = document.querySelector('#homebud details'); if (d) d.open = true; return { sum: d ? d.querySelector('summary').textContent : '', text: d ? d.textContent : '', btn: !!document.getElementById('pk-budgo'), after: !!document.querySelector('#owecard + #homebud') }; });
  if (bud.sum !== 'Ask someone you trust to help' || !/what you owe/.test(bud.text) || /late/.test(bud.text) || !bud.btn || !bud.after) { famBad = true; console.log('BUDDY BEFORE A HOLD (2.74.0): expected the fold under the money card with "what you owe" and Make my link, got ' + JSON.stringify(bud)); }
  await oc.waitForTimeout(200); await shot(oc, 'm-home-owes-buddy');
  // 2.97.0: what is wrong, why and what to do (made up; a page of its own, and the fixture is put back after). Your payments: a slip we
  // could not read, with the steps and one button. My Family: the bar of a wait, on the person's own card. Then no signal: the calm card with Try again, never a
  // red box, and on Home the payment kept on this phone with Try now.
  { const fxs = require('./fixture.cjs'), D = (ms) => ({ $date: new Date(ms).toISOString() }), pn = `${fxs.P}/payments/P-0498`, mk = `${fxs.P}/members/BP-0102`, wasM = fxs.docs[mk], wasS = fxs.docs[fxs.P];
    fxs.docs[pn] = { no: 'P-0498', bp: 'BP-0102', member: 'Sipho Dlamini', items: ['L-0007'], amount: 75, paidOn: '2026-11-28', method: 'EFT / app', from: 'Sipho Dlamini', recordedBy: '', file: 'slips/x.jpg', checks: '', status: 'rejected', memberWhy: 'slip', receivedAt: D(Date.now() - 36e5) };
    fxs.docs[fxs.P] = { ...wasS, waitFrom: '2026-11-30' };
    fxs.docs[mk] = { ...wasM, family: [wasM.family[0], { id: 'w1', name: 'Zanele Sample', role: 'dependent', relationship: 'Child', cell: '', addedAt: D(Date.now() - 10 * 864e5), keyedBy: 'Member' }] };
    const cs = await make((t) => { sessionStorage.setItem('memberToken', JSON.stringify(t)); }, tokC);
    await cs.goto(`${BASE}/member/index.html`); await cs.waitForTimeout(1200);
    await go(cs, 'history'); await cs.waitForTimeout(600); await shot(cs, 'm-pay-notaccepted');
    const na = await cs.evaluate(() => ({ stop: !!document.querySelector('#hist-new .hbox.warn'), steps: document.querySelectorAll('#hist-new .hsteps li').length, go: !!document.querySelector('#hist-new button[data-go="pay"]') }));
    // 2.125.0: something late keeps every circle grey, never "Supported"; all paid, the one who waits says from when, and a tap shows the bar.
    await go(cs, 'family'); await cs.waitForTimeout(600); await shot(cs, 'm-family-off');
    const off = await cs.evaluate(() => ({ on: document.querySelectorAll('#fam-list .fp.on').length, off: document.querySelectorAll('#fam-list .fp.off svg').length, why: document.getElementById('fam-hold').textContent }));
    const lateM = fxs.docs[mk]; fxs.docs[mk] = { ...lateM, calls: { 'L-0007': 'paid' }, holds: [], onHold: null };
    await cs.reload(); await cs.waitForTimeout(1200); await go(cs, 'family'); await cs.waitForTimeout(600); await shot(cs, 'm-family-wait');
    const from = await cs.evaluate(() => (document.querySelector('#fam-list .fp.wait') || {}).innerText || ''); await cs.click('#fam-list .fp.wait'); await cs.waitForTimeout(300); await shot(cs, 'm-family-person');
    const wt = await cs.evaluate(() => ({ bars: document.querySelectorAll('#fam-one[open] .hwait [role="img"]').length, said: document.querySelectorAll('#fam-one[open] .hwait .hl-t span').length }));
    if (off.on || off.off < 3 || !off.why || !/From \d/.test(from)) { famBad = true; console.log('MY FAMILY (2.125.0): expected no green circle and a reason while something is late, and "From <day>" under who waits, got ' + JSON.stringify({ off, from })); }
    await cs.keyboard.press('Escape'); await cs.waitForTimeout(200); fxs.docs[mk] = lateM; await cs.reload(); await cs.waitForTimeout(1200);
    await cs.route('http://127.0.0.1:54321/**', (r) => r.abort());
    await go(cs, 'history'); await cs.waitForTimeout(800); await shot(cs, 'm-nosignal');
    const ns = await cs.evaluate(() => ({ card: document.querySelectorAll('#hist-list .failc').length, btn: !!document.querySelector('#hist-list [data-fail="again"]'), red: document.querySelectorAll('#hist-list .msg.err').length }));
    await cs.evaluate(() => localStorage.setItem('bp-outbox', JSON.stringify([{ bp: 'BP-0102', at: Date.now(), data: { rid: 'made-up-1', amount: 75, items: ['L-0007'], paidOn: '2026-11-28' } }])));
    await cs.reload(); await cs.waitForTimeout(1000); await shot(cs, 'm-kept');
    const kp = await cs.evaluate(() => ({ kept: !document.getElementById('kept').classList.contains('hide'), left: JSON.parse(localStorage.getItem('bp-outbox') || '[]').length, card: !!document.querySelector('#acct .failc') }));
    delete fxs.docs[pn]; fxs.docs[mk] = wasM; fxs.docs[fxs.P] = wasS;
    if (!na.stop || na.steps !== 3 || !na.go || wt.bars !== 1 || wt.said !== 2 || ns.card !== 1 || !ns.btn || ns.red || !kp.kept || kp.left !== 1 || !kp.card) { famBad = true; console.log('WHAT IS WRONG AND WHAT TO DO (2.97.0): expected the amber stop with 3 steps and Send the slip again, one bar of a wait, the calm card with Try again, and the kept payment; got ' + JSON.stringify({ na, wt, ns, kp })); }
    else console.log('ok: not accepted, the wait, no signal and kept on this phone each say what is wrong and what to do');
  }
  // 2.81.0: the member's own pay link (?pay=…): no sign-in, the link leaves the address bar, first name, amount, reference, the proof
  // and the two WhatsApp buttons; then the proof sent.
  const pl = await make(() => {});
  await pl.goto(`${BASE}/member/index.html?pay=abcdefghjkmnpqrstuvwxyz23456789a`); await pl.waitForTimeout(1200);
  const plv = await pl.evaluate(() => ({ shown: !document.getElementById('v-paylink').classList.contains('hide'), who: document.getElementById('pl-who').textContent, url: location.search,
    ref: (document.querySelector('#pl-bank .refbig b') || {}).textContent, later: !document.getElementById('pl-later').classList.contains('hide'), in: document.body.classList.contains('in') }));
  if (!plv.shown || plv.who !== 'Sawubona Jabu. You owe R150.' || plv.url || plv.ref !== 'BP-0104' || !plv.later || plv.in) { famBad = true; console.log('PAY LINK (2.81.0): expected the page with "Sawubona Jabu. You owe R150.", BP-0104, the WhatsApp buttons, an empty address and nobody signed in, got ' + JSON.stringify(plv)); }
  await shot(pl, 'm-paylink');
  await pl.setInputFiles('#pl-file', path.join(__dirname, 'slip.png')); await pl.click('#pl-go'); await pl.waitForTimeout(600);
  const plok = await pl.evaluate(() => document.getElementById('pl-ok').textContent);
  if (plok !== 'Thank you, Jabu. We have your proof (P-0998). An admin will check it.') { famBad = true; console.log('PAY LINK SENT (2.81.0): got ' + JSON.stringify(plok)); }
  await shot(pl, 'm-paylink-sent');
  // Member who has not accepted the updated rules: the privacy and rules screen.
  const tok6 = 'e30.' + Buffer.from(JSON.stringify({ bp: 'BP-0110', role: 'member' })).toString('base64url') + '.s';
  const ru = await make((t) => { sessionStorage.setItem('memberToken', JSON.stringify(t)); }, tok6);
  await ru.goto(`${BASE}/member/index.html`); await ru.waitForTimeout(1200); await shot(ru, 'm-rules');
  const payBottom = await o.evaluate(() => { const b = document.querySelector('#owecard button'); const r = b && !b.closest('.hide') ? b.getBoundingClientRect() : null; return r ? r.bottom : -1; });
  await browser.close();

  let bad = (famBad ? 1 : 0) + (payBad ? 1 : 0);
  if (payBottom < 0 || payBottom > 740) { bad++; console.log(`PAY NOW NOT VISIBLE without scrolling at ${W}x740 (button bottom: ${payBottom})`); }
  for (const r of report) {
    const over2 = r.long.filter(([n]) => n > 2), two = r.long.filter(([n]) => n === 2);
    if (r.wide.length || over2.length) bad++;
    const parts = [];
    if (r.wide.length) parts.push('TOO WIDE: ' + r.wide.join(', '));
    if (over2.length) parts.push('LABEL >2 LINES: ' + over2.map(([n, t]) => `"${t}" (${n})`).join('; '));
    if (two.length) parts.push('2-line labels: ' + two.map(([, t]) => `"${t}"`).join('; '));
    if (r.small.length) parts.push(`small targets: ${r.small.length} (${r.small.map((t) => `"${t || "?"}"`).join(", ")})`);
    console.log(`${r.name.padEnd(16)} ${String(r.height).padStart(5)}px  ${parts.join(' | ') || 'ok'}`);
  }
  const errs = issues.filter((x) => /clientIssue|pageerror/.test(x));
  if (errs.length) { bad++; console.log('\nPAGE ERRORS:\n' + [...new Set(errs)].join('\n')); }
  const unknown = [...new Set(issues.filter((x) => !/clientIssue|pageerror/.test(x)))];
  if (unknown.length) console.log('\nServer actions answered with {ok:true} by default (add them to fixture.js if a screen needs real data): ' + unknown.join(' '));
  console.log(`\n${report.length} screens at ${W}px, ${bad ? bad + ' with problems' : 'all ok'}. Screenshots: ${OUT}`);
  if (HARV.size) console.log('\nUNTRANSLATED:\n' + [...HARV].map((t) => '  ' + JSON.stringify(t)).join('\n'));
  process.exit(bad ? 1 : 0);
})();

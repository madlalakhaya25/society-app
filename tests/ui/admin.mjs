// Browser walk-through of the admin site against the local Supabase stack (made-up data). Saves screenshots.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { wipe, seed, adminToken } from '../int/helpers.mjs';
import { serve, launchOptions } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const SID = 'busizwe-phuthuma';
(async () => {
  await wipe(SID);
  const names = [['Thandi', 'Testone'], ['Sipho', 'Testtwo'], ['Lindi', 'Testthree'], ['Ayanda', 'Testfour']];
  const docs = {
    [`societies/${SID}`]: { name: 'Busizwe Phuthuma (TEST)', regFee: 65, levy: 65, payout: 15000, maxMembers: 400, popiaVersion: '2026-11', supportOpen: true, owners: ['a@test.local'] },
    [`societies/${SID}/admins/a@test.local`]: { email: 'a@test.local', name: 'Khaya (test)', role: 'full', legacyPinHash: createHash('sha256').update('bp-admin-2026|1357').digest('hex') },
    [`societies/${SID}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', member: 'Thandi Testone', items: ['REG'], amount: 65, paidOn: '2026-11-19', method: 'EFT', from: '0820000010', file: '', checks: '', status: 'to-check', receivedAt: new Date() },
    [`societies/${SID}/payments/P-0002`]: { no: 'P-0002', bp: 'BP-0002', member: 'Sipho Testtwo', items: ['REG'], amount: 65, paidOn: '2026-11-01', method: 'EFT', from: '0820000011', file: '', driveUrl: 'https://drive.google.com/file/d/TESTONLY/view', checks: '', status: 'to-check', receivedAt: new Date(Date.now() - 864e5) },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', person: 'Test Person', amount: 65, open: true, openedAt: new Date(), due: new Date(Date.now() + 5 * 864e5), requestNo: 'C-0001', reminded: {} },
    [`societies/${SID}/payments/P-0000`]: { no: 'P-0000', bp: 'BP-0002', member: 'Sipho Testtwo', items: ['REG'], amount: 65, paidOn: '2026-10-05', method: 'EFT', file: '', status: 'confirmed', receivedAt: new Date('2026-10-05'), decidedAt: new Date('2026-10-06') },
    [`societies/${SID}/approvals/a1`]: { id: 'a1', bp: 'BP-0002', member: 'Sipho Testtwo', kind: 'add', person: { name: 'Nomsa Testtwo', relationship: 'Daughter', role: 'dependent' }, keyedBy: 'Member', keyedByEmail: '', status: 'waiting', submittedAt: new Date() },
  };
  for (let i = 0; i < names.length; i++) {
    const bp = 'BP-000' + (i + 1);
    docs[`societies/${SID}/members/${bp}`] = { bp, name: names[i][0], surname: names[i][1], cell: '08200000' + (10 + i), status: 'active', joinedAt: new Date('2026-10-01'),
      regFee: { status: i % 2 ? 'paid' : 'unpaid' }, calls: {}, family: i === 3 ? [] : [{ id: 'p' + i, name: 'Child ' + (i === 2 ? 'Testone' : names[i][1]), role: 'next-of-kin', relationship: 'Son' }] };
  }
  await seed(docs);
  await adminToken('a@test.local'); // creates the local test sign-in
  const site = await serve('admin', 5010);
  const b = await chromium.launch(launchOptions());
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); global.P = p;
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('dialog', (dl) => dl.accept(dl.type() === 'prompt' ? 'a@test.local' : undefined));
  fs.mkdirSync('shots', { recursive: true });
  const shot = (n) => p.screenshot({ path: `shots/a${n}.png`, fullPage: true });
  const t0 = Date.now(), log = (s) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's ' + s);
  await p.goto('http://127.0.0.1:5010/'); await p.waitForTimeout(1200); await shot('1-login');
  await p.waitForSelector('#lname option:nth-child(2)', { state: 'attached' }); await p.selectOption('#lname', 'Khaya (test)'); await p.fill('#lpin', '1357'); await shot('1b-pin');
  await p.click('#lpingo'); await p.waitForSelector('#pok'); await shot('2-popia'); await p.check('#pchk'); await p.click('#pok');
  // 2.10.0: signing in lands on To do (a row per list with what is waiting); there is no Home.
  await p.waitForSelector('#todorows .today, #todorows .nextup, #todorows .alldone', { timeout: 20000 }); await p.waitForTimeout(800); await shot('3-todo'); log('to do rows: ' + await p.textContent('#todowait'));
  // 2.126.0: Payments to Check is a sorted list; a tap on a row opens that payment, with the one before and after it.
  await p.click('[data-tab="payments"][data-go="todo"]'); await p.waitForSelector('.payrow'); await shot('4-todo');
  const rows = (await p.$$('.payrow')).length; if (rows !== 2) throw new Error(`the list shows ${rows} payments, not 2`);
  await p.click('.payrow'); await p.waitForSelector('.card.pay [data-pay]'); await shot('4a-one');
  if (!/Payment 1 of 2/.test(await p.textContent('#payhead h1'))) throw new Error('the open payment does not say its place');
  for (let i = 0; i < 2 && !(await p.$('a.btn[href^="https://drive.google.com/"]')); i += 1) await p.click('#payhead .icob:not([disabled])');
  if (!(await p.$('a.btn[href^="https://drive.google.com/"]'))) throw new Error('old-app slip has no View proof of payment button');
  // swipe to confirm (real mouse drag), then Undo, then swipe again and let the 5 seconds run out
  // Slide to Confirm comes once the payment history has answered. It is at the bottom of the screen, or after the warnings when they do not all fit: scroll to it first then.
  const drag = async () => { await p.waitForSelector('.swipe'); await (await p.$('.swipe')).scrollIntoViewIfNeeded(); const k = await (await p.$('.swipe .swk')).boundingBox(), w = await (await p.$('.swipe')).boundingBox(); await p.mouse.move(k.x + 20, k.y + 20); await p.mouse.down(); await p.mouse.move(k.x + w.width / 2, k.y + 20, { steps: 5 }); await shot('4b-dragging'); await p.mouse.move(k.x + w.width, k.y + 20, { steps: 5 }); await p.mouse.up(); };
  await drag(); await p.waitForSelector('#pops .pop.undo'); await shot('4c-undo');
  await p.click('[data-undo]'); await p.waitForFunction(() => /of 2$/.test(document.querySelector('#payhead h1').textContent)); await p.waitForSelector('.swipe'); if ((await p.$$('[data-pay][data-d="rejected"]')).length !== 1) throw new Error('undo did not bring the payment back');
  log('undo works');
  await drag(); await p.waitForSelector('#pops .pop.undo'); await p.waitForSelector('.thanks', { timeout: 20000 }); await shot('5-confirmed'); log('swiped, confirmed after undo window, thanks card shown');
  if (await p.title().then((t) => !/Admin/.test(t))) throw new Error('tab title');
  log('tab title: ' + await p.title());
  await p.click('#botnav [data-go="todo"]'); await p.waitForSelector('#todorows .today, #todorows .nextup, #todorows .alldone');
  await p.click('#todorows [data-go="todo"][data-tab="approvals"]'); await p.waitForSelector('.swipe'); await p.keyboard.press('c'); await p.waitForSelector('#pops .pop.undo'); await p.waitForTimeout(5600); log('approved with the C shortcut');
  await p.click('#botnav [data-go="more"]'); await p.waitForSelector('#inst-adm', { state: 'attached' }); await shot('3b-more'); log('more, with the install item');
  await p.click('#botnav [data-go="todo"]'); await p.waitForSelector('#todorows'); await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.press('/'); await p.waitForSelector('#fq'); await p.waitForTimeout(100); if ((await p.evaluate(() => document.activeElement.id)) !== 'fq') throw new Error('/ shortcut');
  await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('?'); await p.waitForSelector('#kbhelp'); await shot('3c-keys'); await p.keyboard.press('Escape');
  // Find: the row Joining Fee Not Paid (was the Registration fees list on Home) with its count, Download for Excel and Remind all.
  await p.click('#botnav [data-go="find"]'); await p.waitForFunction(() => /\d/.test((document.getElementById('fc-fee') || {}).textContent || '')); const feeSays = await p.textContent('#fc-fee');
  await p.click('[data-filter="fee"]'); await p.waitForSelector('[data-bp]'); await p.waitForSelector('#f-all'); await shot('3d-filter');
  log('filter: ' + (await p.$$('[data-bp]')).length + ' with fee not paid (the row says ' + feeSays + ')');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#f-csv')]); const csv = fs.readFileSync(await dl.path(), 'utf8'); if (!/BP number,Name/.test(csv)) throw new Error('csv');
  await p.click('#f-all'); await p.waitForSelector('#rq #rq-go'); await shot('7b-remind'); await p.click('#rq-stop'); log('fee not paid: Excel download (' + (csv.split('\n').length - 1) + ' rows) and remind-all');
  await p.click('[data-filter="fee"]'); await p.fill('#fq', 'testtwo'); await p.waitForSelector('[data-bp]'); await p.click('[data-bp]');
  await p.waitForSelector('#ap-go', { state: 'attached' }); await p.waitForTimeout(500); await shot('6-member'); log('member page: ' + await p.textContent('h1'));
  // Add a member is at the top of Find (2.124.0; was at the end of it).
  await p.click('#botnav [data-go="find"]'); await p.waitForSelector('#fq'); await p.click('#app [data-go="add"]'); await p.fill('#nm-n', 'Peter'); await p.fill('#nm-s', 'Testfive'); await p.fill('#nm-c', '0830000099'); await p.click('#nm-go'); await p.waitForSelector('#nm-ask:not(.hide)'); await p.click('#nm-go'); await p.waitForSelector('#nm-out .ok', { timeout: 20000 }); await shot('8-added'); log('added: ' + await p.textContent('#nm-out .ok'));
  await p.click('#botnav [data-go="more"]'); await p.click('#app [data-go="log"]'); await p.waitForTimeout(800); await shot('9-log'); log('log');
  // This week (2.91.2): four numbers, then the summary with its Share on WhatsApp button. The owner's numbers (the weekly sign-in
  // boxes and the problems list; were "More numbers") are in More > App health.
  await p.click('#botnav [data-go="more"]'); await p.click('#app [data-go="thisweek"]'); await p.waitForSelector('#wk-wa');
  if (!(await p.getAttribute('#wk-wa', 'href')).startsWith('https://wa.me/?text=')) throw new Error('This week has no WhatsApp share link');
  if ((await p.$$('#wk-tiles .wk')).length !== 4) throw new Error('This week does not have its four numbers');
  await shot('11-thisweek');
  await p.click('#botnav [data-go="more"]'); await p.click('#app [data-go="health"]'); await p.click('#hl-numbers summary');
  await p.waitForSelector('#hl-numbers-box .wkgrid .wk', { timeout: 20000 }); await p.waitForSelector('#ins-prob', { state: 'attached' });
  await shot('11b-health'); log('this week with four numbers and the summary, App health with the owner\'s numbers ok');
  // People listed twice are a section of Possible doubles in To do (2.10.0).
  await p.click('#botnav [data-go="todo"]'); await p.waitForSelector('#todorows [data-tab="doubles"]', { timeout: 20000 }); await p.click('#todorows [data-tab="doubles"]');
  await p.waitForSelector('.dupact'); await shot('12-dups'); log('possible doubles: people on two lists ok');
  await p.click('#botnav [data-go="calls"]'); await p.click('.mcall > summary'); await p.waitForSelector('.curcall .beadsvg.cloth'); await shot('13-calls'); log('money: open contribution with its bead cloth ok');
  // The Monthly report is the money ledger "By month" (2.10.0).
  await p.click('#app [data-go="ledger"]'); await p.waitForSelector('[data-lv="month"]'); await p.click('[data-lv="month"]'); await p.waitForSelector('#lg-month .t, #lg-month .empty'); await shot('14-report'); log('ledger by month ok');
  // 2.91.2: Member notice is a part of Society settings.
  await p.click('#botnav [data-go="more"]'); await p.click('#app [data-go="society"]'); await p.click('#fm-notice summary'); await p.fill('#nt-t', 'Members meeting on Sunday at 14:00.'); await p.click('#nt-go'); await p.waitForSelector('#fm-notice .ntc'); await shot('15-notice'); log('notice saved');
  await p.click('#botnav [data-go="find"]'); await p.click('[data-filter="gA"]'); await p.waitForSelector('[data-bp]'); log('group A: ' + (await p.$$('[data-bp]')).length);
  console.log('ERRORS', JSON.stringify(errs.filter((e) => !/favicon/.test(e))));
  await b.close(); site.close();
})().catch(async (e) => { console.error('FAILED', e.message); try { await global.P.screenshot({ path: 'shots/afail.png', fullPage: true }); console.error('PAGE', (await global.P.textContent('main')).slice(0, 400)); } catch (x) {} process.exit(1); });

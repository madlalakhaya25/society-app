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
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', person: 'Test Person', amount: 65, open: true, openedAt: new Date(), due: new Date(Date.now() + 2 * 864e5), requestNo: 'C-0001', reminded: {} },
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
  await p.waitForSelector('#hq', { timeout: 20000 }); await p.waitForTimeout(800); await shot('3-home'); log('home');
  await p.click('[data-tab="payments"][data-go="todo"]'); await p.waitForSelector('[data-pay]'); await shot('4-todo');
  if (!(await p.$('a.btn[href^="https://drive.google.com/"]'))) throw new Error('old-app slip has no View proof of payment button');
  // swipe to confirm (real mouse drag), then Undo, then swipe again and let the 5 seconds run out
  const drag = async () => { const k = await (await p.$('.swipe .swk')).boundingBox(), w = await (await p.$('.swipe')).boundingBox(); await p.mouse.move(k.x + 20, k.y + 20); await p.mouse.down(); await p.mouse.move(k.x + w.width / 2, k.y + 20, { steps: 5 }); await shot('4b-dragging'); await p.mouse.move(k.x + w.width, k.y + 20, { steps: 5 }); await p.mouse.up(); };
  await drag(); await p.waitForSelector('#undo'); await shot('4c-undo');
  await p.click('[data-undo]'); await p.waitForSelector('.swipe'); if ((await p.$$('[data-pay][data-d="rejected"]')).length !== 2) throw new Error('undo did not bring the payment back');
  log('undo works');
  await drag(); await p.waitForSelector('#undo'); await p.waitForSelector('.thanks', { timeout: 20000 }); await shot('5-confirmed'); log('swiped, confirmed after undo window, thanks card shown');
  if (await p.title().then((t) => !/Admin/.test(t))) throw new Error('tab title');
  log('tab title: ' + await p.title());
  await p.click('#bankbtn'); await p.waitForSelector('#bk-t');
  await p.fill('#bk-t', 'Posting Date,Description,Money In,Balance\n2026-11-19,BP1 T TESTONE,65.00,1 365.00\n2026-11-15,Airtime,-130.00,1 300.00');
  await p.click('#bk-go'); await p.waitForSelector('.bkm.sure'); await shot('5b-bank'); log('bank statement: ' + (await p.textContent('.bkm.sure .chip')));
  await p.click('[data-go="todo"]'); await p.waitForSelector('.tabs');
  await p.click('.tabs [data-tab="approvals"]'); await p.waitForSelector('.swipe'); await p.keyboard.press('c'); await p.waitForSelector('#undo'); await p.waitForTimeout(5600); log('approved with the C shortcut');
  await p.click('[data-go="home"]'); await p.waitForSelector('#charts .ring'); if (!(await p.$('#inst-home'))) throw new Error('install link missing'); await shot('3b-charts'); log('home charts');
  await p.keyboard.press('/'); await p.waitForTimeout(100); if ((await p.evaluate(() => document.activeElement.id)) !== 'hq') throw new Error('/ shortcut');
  await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('?'); await p.waitForSelector('#kbhelp'); await shot('3c-keys'); await p.keyboard.press('Escape');
  await p.click('[data-go="find"]'); await p.click('[data-filter="fee"]'); await p.waitForSelector('[data-bp]'); await shot('3d-filter'); log('filter: ' + (await p.$$('[data-bp]')).length + ' with fee not paid');
  await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.fill('#hq', 'testtwo'); await p.click('#hqgo'); await p.waitForSelector('[data-bp]'); await p.click('[data-bp]');
  await p.waitForSelector('#ap-go', { state: 'attached' }); await p.waitForTimeout(500); await shot('6-member'); log('member page: ' + await p.textContent('h1'));
  await p.click('[data-go="find"]'); await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.click('[data-go="reg"]'); await p.waitForSelector('#lv-all'); await shot('7-reg');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#lv-csv')]); const csv = fs.readFileSync(await dl.path(), 'utf8'); if (!/BP number,Name/.test(csv)) throw new Error('csv');
  await p.click('#lv-all'); await p.waitForSelector('#rq #rq-go'); await shot('7b-remind'); await p.click('#rq-stop'); log('reg list, Excel download (' + (csv.split('\n').length - 1) + ' rows) and remind-all');
  await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.click('details.more summary'); await p.click('details.more [data-go="add"]'); await p.fill('#nm-n', 'Peter'); await p.fill('#nm-s', 'Testfive'); await p.fill('#nm-c', '0830000099'); await p.click('#nm-go'); await p.waitForSelector('#nm-out .ok', { timeout: 20000 }); await shot('8-added'); log('added: ' + await p.textContent('#nm-out .ok'));
  await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.click('details.more summary'); await p.click('[data-go="log"]'); await p.waitForTimeout(800); await shot('9-log'); log('log');
  await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.click('details.more summary'); await p.click('details.more [data-go="send"]'); await p.click('#sd-go'); await p.waitForTimeout(1200); await shot('10-send'); log('send list: ' + (await p.textContent('#sd-box')).slice(0, 50));
  await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.click('details.more summary'); await p.click('details.more [data-go="week"]'); await p.waitForSelector('.wkgrid .wk'); await shot('11-week'); log('weekly ok');
  await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.click('details.more summary'); await p.click('details.more [data-go="dups"]'); await p.waitForTimeout(1000); await shot('12-dups'); if (!(await p.$('.dupact'))) throw new Error('duplicate pair not shown'); log('duplicates ok');
  await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.click('[data-go="calls"]'); await p.waitForSelector('.ring'); await shot('13-calls'); log('contributions ring ok');
  await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.click('details.more summary'); await p.click('details.more [data-go="report"]'); await p.waitForSelector('.chart'); await shot('14-report'); log('report charts ok');
  await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.click('details.more summary'); await p.click('details.more [data-go="notice"]'); await p.fill('#nt-t', 'Members meeting on Sunday at 14:00.'); await p.click('#nt-go'); await p.waitForSelector('.ntc'); await shot('15-notice'); log('notice saved');
  await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.click('[data-go="find"]'); await p.click('[data-filter="gA"]'); await p.waitForSelector('[data-bp]'); log('group A: ' + (await p.$$('[data-bp]')).length);
  console.log('ERRORS', JSON.stringify(errs.filter((e) => !/favicon/.test(e))));
  await b.close(); site.close();
})().catch(async (e) => { console.error('FAILED', e.message); try { await global.P.screenshot({ path: 'shots/afail.png', fullPage: true }); console.error('PAGE', (await global.P.textContent('main')).slice(0, 400)); } catch (x) {} process.exit(1); });

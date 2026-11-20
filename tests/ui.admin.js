// Browser walk-through of the admin site against the emulators (made-up data). Saves screenshots.
'use strict';
const { chromium } = require('playwright');
const crypto = require('crypto');
const fs = require('fs'); const path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc } = require('firebase/firestore');
const SID = 'busizwe-phuthuma', PEPPER = 'emulator-test-pepper';
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'demo-society', firestore: { host: '127.0.0.1', port: 8080, rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') } });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, `societies/${SID}`), { name: 'Busizwe Phuthuma (TEST)', regFee: 65, levy: 65, payout: 15000, maxMembers: 400, popiaVersion: '2026-11', supportOpen: true, owners: ['a@test.local'] });
    await setDoc(doc(d, `societies/${SID}/admins/a@test.local`), { email: 'a@test.local', name: 'Khaya (test)', role: 'full' });
    const names = [['Thandi', 'Testone'], ['Sipho', 'Testtwo'], ['Lindi', 'Testthree'], ['Ayanda', 'Testfour']];
    for (let i = 0; i < names.length; i++) {
      const bp = 'BP-000' + (i + 1);
      await setDoc(doc(d, `societies/${SID}/members/${bp}`), { bp, name: names[i][0], surname: names[i][1], cell: '08200000' + (10 + i), status: 'active', joinedAt: new Date('2026-10-01'),
        regFee: { status: i % 2 ? 'paid' : 'unpaid' }, calls: {}, family: i === 3 ? [] : [{ id: 'p' + i, name: 'Child ' + names[i][1], role: 'next-of-kin', relationship: 'Son' }] });
    }
    await setDoc(doc(d, `societies/${SID}/payments/P-0001`), { no: 'P-0001', bp: 'BP-0001', member: 'Thandi Testone', items: ['REG'], amount: 65, paidOn: '2026-11-19', method: 'EFT', from: '0820000010', file: '', checks: '', status: 'to-check', receivedAt: new Date() });
    await setDoc(doc(d, `societies/${SID}/approvals/a1`), { id: 'a1', bp: 'BP-0002', member: 'Sipho Testtwo', kind: 'add', person: { name: 'Nomsa Testtwo', relationship: 'Daughter', role: 'dependent' }, keyedBy: 'Member', keyedByEmail: '', status: 'waiting', submittedAt: new Date() });
  });
  const u = new URL(process.env.HTTPS_PROXY);
  const b = await chromium.launch({ proxy: { server: u.protocol + '//' + u.host, username: decodeURIComponent(u.username), password: decodeURIComponent(u.password), bypass: '127.0.0.1,localhost' } });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); global.P = p;
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('dialog', (dl) => dl.accept(dl.type() === 'prompt' ? 'a@test.local' : undefined));
  fs.mkdirSync('shots', { recursive: true });
  const shot = (n) => p.screenshot({ path: `shots/a${n}.png`, fullPage: true });
  const t0 = Date.now(), log = (s) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's ' + s);
  await p.goto('http://127.0.0.1:5010/?emu=1'); await p.waitForTimeout(1200); await shot('1-login');
  await p.click('#lgo'); await p.waitForSelector('#pok'); await shot('2-popia'); await p.click('#pok');
  await p.waitForSelector('#hq', { timeout: 20000 }); await p.waitForTimeout(800); await shot('3-home'); log('home');
  await p.click('[data-tab="payments"][data-go="todo"]'); await p.waitForSelector('[data-pay]'); await shot('4-todo');
  await p.click('[data-pay="0"][data-d="confirmed"]'); await p.click('[data-pay="0"][data-d="confirmed"]');
  await p.waitForSelector('.thanks', { timeout: 20000 }); await shot('5-confirmed'); log('confirmed, thanks card shown');
  await p.click('.tabs [data-tab="approvals"]'); await p.click('[data-app="0"][data-ok="1"]'); await p.click('[data-app="0"][data-ok="1"]'); await p.waitForTimeout(2500); log('approved');
  await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.fill('#hq', 'testtwo'); await p.click('#hqgo'); await p.waitForSelector('[data-bp]'); await p.click('[data-bp]');
  await p.waitForSelector('#ap-go', { state: 'attached' }); await p.waitForTimeout(500); await shot('6-member'); log('member page: ' + await p.textContent('h1'));
  await p.click('[data-go="find"]'); await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.click('[data-go="reg"]'); await p.waitForTimeout(500); await shot('7-reg'); log('reg list');
  await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.click('[data-go="add"]'); await p.fill('#nm-n', 'Peter'); await p.fill('#nm-s', 'Testfive'); await p.fill('#nm-c', '0830000099'); await p.click('#nm-go'); await p.waitForSelector('#nm-out .ok', { timeout: 20000 }); await shot('8-added'); log('added: ' + await p.textContent('#nm-out .ok'));
  await p.click('[data-go="home"]'); await p.waitForSelector('#hq'); await p.click('summary'); await p.click('[data-go="log"]'); await p.waitForTimeout(800); await shot('9-log'); log('log');
  console.log('ERRORS', JSON.stringify(errs.filter((e) => !/favicon/.test(e))));
  await b.close(); await env.cleanup();
})().catch(async (e) => { console.error('FAILED', e.message); try { await global.P.screenshot({ path: 'shots/afail.png', fullPage: true }); console.error('PAGE', (await global.P.textContent('main')).slice(0, 400)); } catch (x) {} process.exit(1); });

// Browser walk-through of the member site against the emulators (made-up data). Saves screenshots.
'use strict';
const { chromium } = require('playwright');
const crypto = require('crypto');
const fs = require('fs'); const path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc } = require('firebase/firestore');
const SID = 'busizwe-phuthuma', PEPPER = 'emulator-test-pepper';
const hash = (bp, code) => crypto.createHmac('sha256', PEPPER).update(`${SID}|${bp}|${code}`).digest('hex');
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'demo-society', firestore: { host: '127.0.0.1', port: 8080, rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') } });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, `societies/${SID}`), { name: 'Busizwe Phuthuma (TEST)', regFee: 65, levy: 65, popiaVersion: '2026-11', supportOpen: true,
      bank: { bank: 'Capitec', accountName: 'Test Society', accountNumber: '0000000000', branchCode: '470010' } });
    await setDoc(doc(d, `societies/${SID}/members/BP-0001`), { bp: 'BP-0001', name: 'Thandi', surname: 'Testmember', cell: '0821234567', status: 'active', regFee: { status: 'unpaid' },
      family: [{ id: 'p1', name: 'Sipho Testmember', role: 'next-of-kin', relationship: 'Son' }, { id: 'p2', name: 'Ayanda Testmember', role: 'dependent', relationship: 'Daughter' }] });
    await setDoc(doc(d, `societies/${SID}/private/codes/members/BP-0001`), { hash: hash('BP-0001', '1234') });
    await setDoc(doc(d, `societies/${SID}/calls/L-0001`), { open: true, person: 'J. Example', amount: 65 });
  });
  const u = new URL(process.env.HTTPS_PROXY);
  const b = await chromium.launch({ proxy: { server: u.protocol + '//' + u.host, username: decodeURIComponent(u.username), password: decodeURIComponent(u.password), bypass: '127.0.0.1,localhost' } });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const shot = (n) => p.screenshot({ path: `shots/${n}.png`, fullPage: true });
  fs.mkdirSync('shots', { recursive: true });
  const t0 = Date.now(), log = (s) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's ' + s);
  await p.goto('http://127.0.0.1:5000/?emu=1'); await p.waitForTimeout(1500); await shot('1-home'); log('home');
  await p.click('[data-go="family"]'); await p.fill('#in-bp', 'bp1'); await p.fill('#in-cell', '082 123 4567'); await p.fill('#in-code', '1234'); await shot('2-signin');
  await p.click('#b-signin'); await p.waitForSelector('#v-popia:not(.hide)'); log('signed in'); await shot('3-popia');
  await p.click('#b-popia'); await p.waitForSelector('#v-family:not(.hide)'); log('family'); await shot('4-family');
  await p.click('#v-family [data-go="home"]'); await p.click('[data-go="pay"]'); await p.waitForSelector('#v-pay:not(.hide)'); await p.waitForTimeout(800); log('pay'); await shot('5-pay');
  fs.writeFileSync('/tmp/slip.pdf', '%PDF-1.4 test slip');
  await p.setInputFiles('#pay-file', '/tmp/slip.pdf'); await p.click('#b-pay'); await p.waitForSelector('#pay-done:not(.hide)', { timeout: 30000 }); log('paid ' + await p.textContent('#pay-done .receipt')); await shot('6-paid');
  await p.click('#v-pay [data-go="home"]'); await p.click('[data-go="pay"]'); await p.waitForTimeout(1200); await shot('7-pay-again'); log('pay again: ' + (await p.textContent('#pay-owed')).slice(0, 60));
  await p.click('#v-pay [data-go="home"]'); await p.click('[data-go="report"]'); await p.waitForTimeout(600); await shot('8-report'); log('report: ' + (await p.textContent('#rep-block')).slice(0, 60));
  await p.click('#v-report [data-go="home"]'); await p.click('[data-go="find"]'); await p.fill('#fd-cell', '0821234567'); await p.fill('#fd-sur', 'testmember'); await p.click('#b-find'); await p.waitForSelector('#fd-out:not(.hide)'); log('find: ' + await p.textContent('#fd-out')); await shot('9-find');
  console.log('ERRORS', JSON.stringify(errs));
  await b.close(); await env.cleanup();
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });

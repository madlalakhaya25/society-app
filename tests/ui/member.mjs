// Browser walk-through of the member site against the local Supabase stack (made-up data). Saves screenshots.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { wipe, seed, codeHash } from '../int/helpers.mjs';
import { serve, launchOptions } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const SID = 'busizwe-phuthuma';
// 2.35.0: while something is owed, Pay opens from the big "Pay R… now" button (no Pay tile as well); with nothing owed, the tile.
const PAY = '#owecard [data-go="pay"]:visible, #tile-pay:visible';
(async () => {
  await wipe(SID);
  await seed({
    [`societies/${SID}`]: { name: 'Busizwe Phuthuma (TEST)', regFee: 65, levy: 65, popiaVersion: '2026-11', supportOpen: true, notice: { text: 'Members meeting on Sunday at 14:00.', at: new Date(), by: 'Test' }, counts: { active: 4, fullyActive: 2, waiting: 0 },
      bank: { bank: 'Capitec', accountName: 'Test Society', accountNumber: '0000000000', branchCode: '470010' } },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'Thandi', surname: 'Testmember', cell: '0821234567', status: 'active', regFee: { status: 'unpaid' },
      family: [{ id: 'p1', name: 'Sipho Testmember', role: 'next-of-kin', relationship: 'Son' }, { id: 'p2', name: 'Ayanda Testmember', role: 'dependent', relationship: 'Daughter' }] },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`societies/${SID}/private/limits/members/BP-0001`]: { fails: [] },
    [`societies/${SID}/calls/L-0001`]: { open: true, person: 'J. Example', amount: 65 },
  });
  const site = await serve('member', 5005);
  const b = await chromium.launch(launchOptions());
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const shot = (n) => p.screenshot({ path: `shots/${n}.png`, fullPage: true });
  fs.mkdirSync('shots', { recursive: true });
  const t0 = Date.now(), log = (s) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's ' + s);
  await p.goto('http://127.0.0.1:5005/'); await p.waitForTimeout(1500); await shot('1-home'); if (!(await p.isVisible('#front [data-go="join"]')) || !(await p.isVisible('#tile-find'))) throw new Error('Join and Find my BP number missing when signed out'); log('home');
  await p.click('[data-go="family"]'); await p.fill('#in-bp', 'bp1'); await p.fill('#in-cell', '082 123 4567'); await p.fill('#in-code', '1234'); await p.check('#in-keep'); await shot('2-signin');
  await p.click('#b-signin'); await p.waitForSelector('#v-popia:not(.hide)'); log('signed in'); await shot('3-popia');
  await p.check('#popia-ok'); await p.click('#b-popia'); await p.waitForSelector('#v-family:not(.hide)'); log('family'); await shot('4-family');
  await p.click('#v-family [data-go="home"]'); await p.waitForSelector('#acct:not(.hide) #owecard, #acct:not(.hide) #okcard, #acct:not(.hide) .st'); await p.click(PAY); await p.waitForSelector('#v-pay:not(.hide)'); await p.waitForTimeout(800); log('pay'); await shot('5-pay');
  fs.writeFileSync('/tmp/slip.pdf', '%PDF-1.4 test slip');
  // 2.35.0: Pay is one step per screen: the bank details and "I have paid. Next", then how much and how, then the proof and Send.
  await p.click('#pay-next1'); await p.waitForSelector('#pay-s2:not(.hide)');
  await p.click('#v-pay .choice:has(input[value="EFT"])'); await p.click('#pay-next2'); await p.waitForSelector('#pay-s3:not(.hide)');
  await p.setInputFiles('#pay-file', '/tmp/slip.pdf'); await p.click('#b-pay');
  await p.waitForSelector('#v-done:not(.hide)', { timeout: 30000 }); log('paid: ' + await p.textContent('#ok-box')); await shot('6-paid');
  if (!(await p.getAttribute('#ok-wa', 'href')).startsWith('https://wa.me/?text=')) throw new Error('no WhatsApp share link');
  await p.click('#v-done [data-go="home"]'); await p.waitForFunction(() => /being checked/i.test(document.getElementById('acct').textContent), null, { timeout: 15000 }); if (!(await p.isVisible('#notice'))) throw new Error('notice missing'); if (await p.$('#socard')) throw new Error('the society card is for admins only');
  // 2.11.0: one card at the top of Home ("Sawubona, Thandi"); the payments are on Pay under "Your payments".
  if (!(await p.$('#acct .st, #acct .owecard, #acct .okcard'))) throw new Error('the status card is missing');
  if (!/Sawubona, Thandi/.test(await p.textContent('#home-h'))) throw new Error('the title should greet the member');
  if (!/arrived and is being checked/.test(await p.textContent('#acct'))) throw new Error('the card should say the payment arrived');
  log('account summary: ' + (await p.textContent('#acct')).replace(/\s+/g, ' ').slice(0, 90)); await shot('6b-home-signed-in'); await p.click(PAY); await p.waitForTimeout(1200); await p.waitForSelector('#pay-mine .trk .steps'); await shot('7-pay-again'); if (!(await p.$('[data-copy]'))) throw new Error('no copy button'); log('pay again: ' + (await p.textContent('#pay-mine')).replace(/\s+/g, ' ').slice(0, 60));
  { const goTo = (v) => p.evaluate((v) => { const b = document.createElement('button'); b.dataset.go = v; document.body.appendChild(b); b.click(); b.remove(); }, v); await goTo('history'); } // the old "My payments" screen name still opens every payment
  await p.waitForSelector('#v-history:not(.hide) .prow'); await shot('7b-history'); log('history: ' + (await p.textContent('#hist-list')).replace(/\s+/g, ' ').slice(0, 60));
  await p.click('#mebtn'); await p.waitForSelector('#v-me:not(.hide)'); if (!/BP-0001/.test(await p.textContent('#me-kv'))) throw new Error('My details does not show the BP number'); await shot('7c-me');
  await p.click('#v-me > button.link[data-go="home"]'); await p.click('#tile-report'); await p.waitForTimeout(600); await shot('8-report'); log('report: ' + (await p.textContent('#rep-block')).slice(0, 60));
  if (await p.isVisible('#rep-mine')) throw new Error('Your requests should be hidden for a member with no requests');
  await p.click('#v-report [data-go="home"]'); if ((await p.isVisible('#front [data-go="join"]')) || (await p.isVisible('#tile-find'))) throw new Error('Join and Find my BP number should be hidden when signed in');
  await p.click('#tile-help'); await p.waitForSelector('#v-help:not(.hide) #how-list details.how'); await shot('9a-help'); log('help with the videos');
  await p.click('#v-help [data-go="status"]'); await p.waitForSelector('#v-status:not(.hide)'); await p.click('#v-status [data-go="home"]');
  // Find my BP number and Join are only on the signed-out start page; open them directly (signing out here would end the own-phone check below).
  const goTo = (v) => p.evaluate((v) => { const b = document.createElement('button'); b.dataset.go = v; document.body.appendChild(b); b.click(); b.remove(); }, v);
  await goTo('find'); await p.fill('#fd-cell', '0821234567'); await p.fill('#fd-sur', 'testmember'); await p.click('#b-find'); await p.waitForSelector('#fd-out:not(.hide)'); log('find: ' + await p.textContent('#fd-out')); await shot('9-find');
  await p.click('#v-find [data-go="home"]'); await goTo('join'); await p.fill('#jn-n', 'Zodwa'); await p.fill('#jn-s', 'Testjoin'); await p.fill('#jn-c', '0839876543'); await p.check('#jn-ok');
  await p.click('#b-join'); await p.waitForSelector('#jn-done:not(.hide)'); if (!/^\d{6}$/.test(await p.textContent('#jn-code'))) throw new Error('no 6-digit secret code shown after joining'); /* 6 digits since 2.29.0 */ log('join: ' + (await p.textContent('#jn-hi')).slice(0, 60) + ' (code shown)'); await shot('10-join');
  { const p2 = await p.context().newPage(); await p2.goto('http://127.0.0.1:5005/'); await p2.click('[data-go="family"]'); await p2.waitForSelector('#v-family:not(.hide)'); await p2.screenshot({ path: 'shots/13-stays-signed-in.png', fullPage: true }); log('stays signed in on this phone (own-phone tick)'); await p2.close(); }
  console.log('ERRORS', JSON.stringify(errs));
  await b.close(); site.close();
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });

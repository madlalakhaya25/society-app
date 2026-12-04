// How-to videos: drives the real member and admin pages with the made-up data of the screens check (tests/screens/fixture.cjs),
// records each task as a short video with a caption bar and a ring on every tap, and saves them in web/member/how/ and web/admin/how/.
// Nothing talks to the real server, and no real member appears.
//
// Run from the repo root (rerun after a screen changes, then commit the videos):
//   (cd web && python3 -m http.server 8770 --bind 127.0.0.1) &
//   NODE_PATH=$(npm root -g) node tests/demos/record.cjs            (all)
//   NODE_PATH=$(npm root -g) ONLY=m-pay node tests/demos/record.cjs (one)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const handle = require('../screens/mock.cjs');
const { docs } = require('../screens/fixture.cjs');
// In the made-up data the family lists are already closed; for the videos they are still open.
for (const [p, d] of Object.entries(docs)) if (p.split('/').length === 2 && d.familyLockAt) delete d.familyLockAt;

const BASE = process.env.BASE || 'http://127.0.0.1:8770';
const ROOT = path.join(__dirname, '..', '..', 'web');
const TMP = path.join(__dirname, 'tmp');
const W = 360, H = 720;
const memberTok = (bp) => 'e30.' + Buffer.from(JSON.stringify({ bp, role: 'member' })).toString('base64url') + '.s';

/** In the page: a caption bar at the bottom and a ring where the next tap lands. */
function overlay() {
  const css = document.createElement('style');
  css.textContent = `#demo-cap{position:fixed;left:8px;right:8px;top:8px;z-index:99999;background:rgba(0,30,60,.92);color:#fff;font:700 17px/1.35 system-ui,sans-serif;
    padding:12px 14px;border-radius:14px;box-shadow:0 6px 20px rgba(0,0,0,.3);transition:opacity .25s}#demo-cap:empty{opacity:0}
    #demo-cap small{display:block;font-weight:600;font-size:13px;opacity:.75;margin-bottom:2px}
    .demo-ring{position:fixed;z-index:99998;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:4px solid #EBB963;background:rgba(235,185,99,.25);pointer-events:none;animation:demo-ring .7s ease-out forwards}
    html{scroll-padding-top:110px;scroll-padding-bottom:20px}
    @keyframes demo-ring{from{transform:scale(.4);opacity:1}to{transform:scale(1.4);opacity:0}}`;
  const add = () => { document.head.appendChild(css); const c = document.createElement('div'); c.id = 'demo-cap'; document.body.appendChild(c); };
  if (document.body) add(); else addEventListener('DOMContentLoaded', add);
  window.__cap = (step, text) => { const c = document.getElementById('demo-cap'); c.innerHTML = text ? (step ? `<small>${step}</small>` : '') + text : ''; };
  window.__ring = (x, y) => { const r = document.createElement('div'); r.className = 'demo-ring'; r.style.left = x + 'px'; r.style.top = y + 'px'; document.body.appendChild(r); setTimeout(() => r.remove(), 800); };
}

function demo(pg, clock, clips, voice) {
  let n = 0;
  /** Show a caption; with VOICE=1 it is read aloud and the step lasts at least as long as she speaks. */
  const voiced = async (cap, text, hold) => {
    const v = VOICE ? speak(text, voice) : null;
    await pg.evaluate(([s, t]) => window.__cap(s, t), [cap, text]);
    if (v) clips.push({ at: clock(), ...v });
    await pg.waitForTimeout(Math.max(hold, v ? v.d * 1000 + 450 : 0));
  };
  return {
    pg,
    wait: (ms) => pg.waitForTimeout(ms),
    /** A caption, held long enough to read (about 14 characters a second, at least 1.8 s). */
    async say(text, hold) { n += 1; await voiced(`Step ${n}`, text, hold || Math.max(1800, text.length * 70)); },
    async tap(sel) {
      const el = pg.locator(sel).first();
      await el.scrollIntoViewIfNeeded(); await pg.waitForTimeout(250);
      const b = await el.boundingBox();
      if (b) await pg.evaluate(([x, y]) => window.__ring(x, y), [b.x + b.width / 2, b.y + b.height / 2]);
      await pg.waitForTimeout(350); await el.click(); await pg.waitForTimeout(700);
    },
    async type(sel, text) { const el = pg.locator(sel).first(); await el.scrollIntoViewIfNeeded(); await el.click(); await el.fill(''); await el.pressSequentially(text, { delay: 60 }); await pg.waitForTimeout(250); },
    async down(px) { await pg.evaluate((y) => scrollBy({ top: y, behavior: 'smooth' }), px); await pg.waitForTimeout(700); },
    async top() { await pg.evaluate(() => scrollTo(0, 0)); await pg.waitForTimeout(400); },
    async scroll(sel) { await pg.locator(sel).first().scrollIntoViewIfNeeded(); await pg.waitForTimeout(500); },
    async file(sel, name) { await pg.setInputFiles(sel, { name, mimeType: name.endsWith('.pdf') ? 'application/pdf' : 'image/png', buffer: name.endsWith('.pdf') ? Buffer.from('%PDF-1.4 demo') : PNG }); await pg.waitForTimeout(800); },
    async go(v) { await pg.evaluate((v) => { const b = document.createElement('button'); b.dataset.go = v; b.style.display = 'none'; document.body.appendChild(b); b.click(); b.remove(); }, v); await pg.waitForTimeout(800); },
    async end(text) { await voiced('', text, 2600); await pg.waitForTimeout(VOICE ? 600 : 0); },
  };
}
/* Voiceover (VOICE=1): each caption read aloud and mixed in at the moment it appears.
   - Member videos, with BOTLHALE_API_KEY set (a Botlhale refresh token): Botlhale's South African English voice Seroki (api.botlhale.ai).
     The key is swapped once per run for a 24-hour access token; the key and token go to curl on stdin, never on the command line.
     Botlhale charges per clip, so clips are cached (see below) and each caption is paid for only once.
   - Admin videos (and member videos without the key): Microsoft's South African English voice Leah (en-ZA-LeahNeural), using the free Edge read-aloud voice through the
     edge-tts tool (pip install edge-tts; EDGE_TTS=path to it if it is not on the PATH).
   Clips are kept in tests/demos/voice/ (named by a hash of the voice and the text), so a rerun only asks for captions that changed. */
const VOICE = process.env.VOICE === '1';
const EDGE_TTS = process.env.EDGE_TTS || 'edge-tts';
const VDIR = path.join(__dirname, 'voice');
const { spawnSync } = require('child_process');
const CA = '/root/.ccr/ca-bundle.crt';
const BOTLHALE = !!process.env.BOTLHALE_API_KEY;
let voiceMisses = 0, paidClips = 0, botToken = null;
const clipFile = (voice, text) => path.join(VDIR, require('crypto').createHash('sha1').update(voice + '|' + text).digest('hex').slice(0, 16) + '.mp3');
/** curl with its options given on stdin (a curl config), so no secret shows in the process list. Returns the body. */
function curl(opts, out) {
  const q = (v) => '"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  const cfg = Object.entries(opts).flatMap(([k, v]) => [].concat(v).map((x) => `${k} = ${q(x)}`)).join('\n');
  const r = spawnSync('curl', ['-sS', '--fail-with-body', '-m', '90', ...(fs.existsSync(CA) ? ['--cacert', CA] : []), ...(out ? ['-o', out] : []), '-K', '-'], { input: cfg });
  if (r.status !== 0) throw new Error('voice: ' + (String(r.stdout).slice(0, 200) || String(r.stderr).trim()));
  return String(r.stdout);
}
function botlhale(text, f) {
  if (!botToken) {
    botToken = JSON.parse(curl({ url: 'https://api.botlhale.ai/auth/generate', header: 'Content-Type: application/json',
      'data-binary': JSON.stringify({ refresh_token: process.env.BOTLHALE_API_KEY }) })).token;
    if (!botToken) throw new Error('voice: Botlhale gave no access token');
  }
  paidClips += 1;
  const r = JSON.parse(curl({ url: 'https://api.botlhale.ai/tts', header: ['Content-Type: application/json', 'Authorization: Bearer ' + botToken],
    'data-binary': JSON.stringify({ text, language_code: 'en' }) }));
  if (!r.speech_url) throw new Error('voice: Botlhale gave no speech_url');
  curl({ url: r.speech_url }, f); // a signed link to the mp3, valid for an hour
}
function edgeTts(text, f) {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  // Behind a proxy with its own certificate (cloud sessions), run edge-tts through edge-tts-ca.py so it trusts that certificate.
  const ca = fs.existsSync(CA) && !process.env.EDGE_TTS;
  const [cmd, pre] = ca ? [process.env.EDGE_PY || 'python3', [path.join(__dirname, 'edge-tts-ca.py')]] : [EDGE_TTS, []];
  const r = spawnSync(cmd, [...pre, ...(proxy ? ['--proxy', proxy] : []), '--voice', 'en-ZA-LeahNeural', '--rate=-4%', '--text', text, '--write-media', f],
    { env: { ...process.env, ...(fs.existsSync(CA) ? { SSL_CERT_FILE: CA } : {}) } });
  if (r.status !== 0) throw new Error('voice: ' + String(r.stderr || r.error).trim().split('\n').pop());
}
function speak(text, voice) {
  const clean = String(text).replace(/<[^>]+>/g, '').replace(/[“”]/g, '"');
  const f = clipFile(voice, clean);
  if (!fs.existsSync(f)) {
    fs.mkdirSync(VDIR, { recursive: true }); voiceMisses += 1;
    try { (voice === 'leah1' ? edgeTts : botlhale)(clean, f); if (!fs.statSync(f).size) throw new Error('voice: empty clip'); }
    catch (e) { try { fs.unlinkSync(f); } catch (x) { /* none */ } throw e; }
  }
  const d = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).stdout.toString().trim()) || 0;
  return { f, d };
}

/** For the money check video: a made-up bank statement, handed to the page instead of reading a real PDF. */
function statementReader() {
  const rows = ['Opening Balance:  R1 400.00', 'Closing Balance:  R1 629.00',
    '10/11/2026  Payment Received: Bp 0101  Payment Received  65.00  1465.00',
    '11/11/2026  Payment Received: Sipho Dlamini  Payment Received  65.00  1530.00',
    '28/11/2026  Payment Received: Bp 0103  Payment Received  75.00  1605.00',
    '29/11/2026  Payment Received: Bp 0106  Payment Received  75.00  1680.00',
    '30/11/2026  Banking App Immediate Payment: Costs  Digital Payment  -50.00  -1.00  1629.00'];
  const items = [];
  rows.forEach((r, i) => r.split('  ').forEach((s, j) => items.push({ str: s, transform: [1, 0, 0, 1, 20 + j * 120, 700 - i * 14] })));
  window.pdfjsLib = { GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: async () => ({ getTextContent: async () => ({ items }) }) }) }) };
}

// A small made-up proof-of-payment picture.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/* ---------------- the videos ---------------- */
const MEMBER = {
  'm-join': { title: 'Join the society', start: 'home', run: async (d) => {
    await d.say('New members start on the home page.');
    await d.tap('[data-go="join"]');
    await d.say('Type your names and your cellphone number. Use a number that is on WhatsApp.');
    await d.type('#jn-n', 'Nomsa'); await d.type('#jn-s', 'Dube'); await d.type('#jn-c', '072 555 0142');
    await d.say('Read the rules, then tick that you accept them.'); await d.tap('#jn-ok');
    await d.tap('#b-join'); await d.top();
    await d.say('You get your BP number and your secret code straight away.', 3200);
    await d.say('Save the code on your own WhatsApp now. It is shown only once.'); await d.scroll('#jn-wa');
    await d.say('Then open your account to pay the joining fee and add your family.'); await d.scroll('#b-jn-in');
    await d.end('Cover starts when an admin confirms your joining fee.');
  } },
  'm-signin': { title: 'Sign in', start: 'home', run: async (d) => {
    await d.say('Tap Sign in on the home page.'); await d.tap('#signbtn');
    await d.say('Type your BP number. Just the number is fine.'); await d.type('#in-bp', '101');
    await d.say('Your cellphone number, then your secret code.'); await d.type('#in-cell', '072 123 4560'); await d.type('#in-code', '4821');
    await d.say('On your own phone, tick this to stay signed in.'); await d.tap('#in-keep');
    await d.tap('#b-signin');
    await d.say('You see what you have paid and what is still due.', 3000);
    await d.end('Forgot your code? Tap "I forgot my secret code" on the sign-in page.');
  } },
  'm-pay': { title: 'Pay and send proof', member: 'BP-0108', start: 'home', run: async (d) => {
    await d.say('Signed in, tap Pay a contribution.'); await d.tap('#tile-pay');
    await d.say('What you owe is at the top. Pay it at the bank or with your banking app.', 3000);
    await d.scroll('#v-pay [data-copy]'); await d.say('Use your BP number as the reference. Copy buttons help.');
    await d.scroll('#pay-quick'); await d.say('Then tap how much you paid, or type the amount.'); await d.tap('#pay-quick .mini');
    await d.say('These lines show what it pays. Extra is kept for your next contribution.', 3400);
    await d.say('Add the proof: a photo or the PDF from your bank.'); await d.file('#pay-file', 'proof.png');
    await d.tap('#b-pay');
    await d.say('Sent. An admin checks it against the bank statement.', 3000);
    await d.end('You can follow it in My payments.');
  } },
  'm-family': { title: 'Add your family', member: 'BP-0104', start: 'home', run: async (d) => {
    await d.say('Signed in, tap My family.'); await d.tap('#tile-family');
    await d.say('Add your next of kin first, then the people you want covered. 14 people at most.', 3400);
    await d.scroll('#fam-rows');
    await d.type('#fam-rows [data-f="name"]', 'Sipho'); await d.pg.selectOption('#fam-rows [data-f="relationship"]', 'Brother'); await d.wait(600);
    await d.say('Fill in each person. Tap "Add another person" for more.'); await d.scroll('#fam-more');
    await d.say('Tick that the information is true, then save.'); await d.tap('#fam-ok'); await d.scroll('#b-fam');
    await d.end('Changes after your list is saved go to an admin to check.');
  } },
  'm-report': { title: 'Report a death', member: 'BP-0101', start: 'home', run: async (d) => {
    await d.say('We are sorry for your loss. Tap Report a death.'); await d.go('report');
    await d.say('Choose who passed away.'); await d.tap('#rep-people .choice:not(:has(input[disabled]))'); await d.tap('#rep-next1');
    await d.say('Choose the date of death.'); await d.tap('#v-report .choice:has(input[value="yesterday"])');
    await d.say('Add a photo or PDF of the death certificate.'); await d.file('#rep-file', 'certificate.pdf'); await d.tap('#rep-next2');
    await d.say('Check the details, then type your name and cellphone number.', 2800);
    await d.type('#rep-name', 'Thabo Dube'); await d.type('#rep-cell', '072 999 0000');
    await d.tap('#rep-ok'); await d.scroll('#rep-ok');
    await d.end('An admin phones you. Check a request shows how it is going.');
  } },
};
const ADMIN = {
  'a-payment': { title: 'Check a payment', run: async (d) => {
    await d.say('To do shows the payments members sent.'); await d.go('todo');
    await d.say('Open the proof. Check the amount, date and reference against the bank statement.', 3600);
    await d.scroll('.card.pay .swipe');
    await d.say('Right: slide to confirm. Wrong: tap Reject and say why.', 3200);
    await d.end('Confirmed payments go into the money ledger by themselves.');
  } },
  'a-cash': { title: 'Record a payment', run: async (d) => {
    await d.say('Home, Money: tap Record proofs. On a member page it is Record a payment.'); await d.go('quick');
    await d.say('Find the member by BP number or name.'); await d.type('#qk-q', '101'); await d.tap('[data-qk]');
    await d.say('The app shows what they owe. Tap an amount, or type what they paid.', 3000); await d.tap('.qbtns .mini >> nth=1');
    await d.down(220); await d.say('These lines show where the money goes: registration first, then the oldest contribution. Extra is kept for later.', 4200);
    await d.down(260); await d.say('Choose how they paid, and add the proof they sent.', 2800);
    await d.down(300); await d.say('Save. A different admin then confirms it.', 2400);
    await d.end('Only use "Change what it\'s for" when the member asked for something else.');
  } },
  'a-slip': { title: 'Record a proof from WhatsApp', startUrl: '/demo/chat.html', run: async (d) => {
    await d.say('A member sends you their proof of payment on WhatsApp.', 3000);
    await d.say('Tap the picture to open it.'); await d.tap('#slip');
    await d.say('Tap Share.'); await d.tap('#share');
    await d.say('Choose Admin, our admin app. On Android, add the admin app to your home screen first, so it shows here.', 4400); await d.tap('#adminapp');
    await d.pg.waitForSelector('#qk-slip', { timeout: 15000 });
    await d.say('The app opens Record proofs with the slip, and reads it on this phone.', 3600);
    await d.pg.waitForSelector('#qk-x', { timeout: 90000 });
    await d.scroll('.qk-sug'); await d.say('It reads the amount, date and name, and asks: is this the same person?', 3800);
    await d.tap('[data-qkyes]');
    await d.scroll('.rec-seen'); await d.say('Yes fills in the form. Check the amount and date against the picture.', 3600);
    await d.scroll('#qk-form .btn'); await d.say('Not them? Search for the member. Not our payment? Close this slip.', 3800);
    await d.say('Save. A different admin then confirms it.', 2600);
    await d.say('Admin not in the Share list (some Samsung and Huawei phones)? Tap the three dots on the picture, then Save.', 4600);
    await d.end('Then open Admin, Money, Record proofs, and choose the slip from your Gallery. The same works on an iPhone or a computer.');
  } },
  'a-money': { title: 'Save a money check', init: statementReader, run: async (d) => {
    await d.say('Once a month, download the bank statement as a PDF from the banking app.', 3400);
    await d.say('Home, Money: tap Money check.'); await d.go('reconcile');
    await d.scroll('#mc-f'); await d.say('Choose the statement PDF. It is read on this phone and not kept.', 3400);
    const el = d.pg.locator('#mc-f'); const [chooser] = await Promise.all([d.pg.waitForEvent('filechooser'), d.pg.locator('label[for="mc-f"]').click()]);
    await chooser.setFiles({ name: 'statement.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 demo') }); void el;
    await d.pg.waitForSelector('#mc-out .urow', { timeout: 15000 });
    await d.say('The app compares the bank with the payments in the app.', 3000);
    await d.scroll('h2.sec:has-text("Money in")'); await d.say('Bank and app should match. A difference says which side has more.', 3800);
    await d.scroll('#mc-seen'); await d.say('Each group below says what to do. When you are done, tap Save this check.', 3800);
    await d.tap('#mc-seen'); await d.pg.waitForSelector('#ask'); await d.tap('#ask-ok'); await d.wait(900);
    await d.scroll('#mc-out .warnbox'); await d.say('The app keeps the dates and balances. Here the opening balance does not match last month\'s closing balance.', 5000);
    await d.end('A missing or changed statement shows here. Confirmed payments not found in the bank show on Home.');
  } },
  'a-family': { title: 'Approve a family change', run: async (d) => {
    await d.go('todo'); await d.say('To do, Family: changes keyed in by another admin.');
    await d.tap('.tabs button:nth-child(2)');
    await d.say('Check the person against what the member asked for.', 2800);
    await d.end('Approve, or decline with a reason. You cannot approve your own change.');
  } },
  'a-code': { title: 'Send a member a new code', run: async (d) => {
    await d.go('todo'); await d.say('To do, Codes: members who asked for a new secret code.');
    await d.tap('.tabs button:nth-child(4)');
    await d.say('Tap Make a new code. The old code stops working.'); await d.tap('[data-codesend]');
    await d.say('Send it on WhatsApp. It goes to the number we have on file.', 3000);
    await d.end('Never send a code to a different number.');
  } },
  'a-payout': { title: 'Pay a family', run: async (d) => {
    await d.go('todo'); await d.say('To do, Support: an approved request has a Pay the family part.');
    await d.tap('.tabs button:nth-child(3)');
    await d.scroll('h2.sec:has-text("Pay the family")'); await d.say('1. One admin fills in the amount and the bank details.', 3000);
    await d.down(280); await d.say('2. Every approver approves. A change clears the approvals.', 3000);
    await d.end('3. Pay at the bank, then record the bank reference.');
  } },
};

(async () => {
  const browser = await chromium.launch();
  const only = process.env.ONLY || '';
  fs.mkdirSync(TMP, { recursive: true });
  const issues = [];
  const record = async (side, name, v) => {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true, recordVideo: { dir: TMP, size: { width: W, height: H } } });
    await ctx.route('http://127.0.0.1:54321/**', async (r) => {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      const fn = (JSON.parse(r.request().postData() || '{}') || {}).fn;
      const fake = { submitPayment: { payNo: 'P-0455', amount: 140 }, adminSaveStatement: { ok: true, warnings: ['Opening balance R1400.00 does not match the closing balance R1500.00 of the statement to 2026-10-31'] } }[fn];
      if (fake) return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ result: fake }) });
      if (fn === 'memberSignIn') return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ result: { token: memberTok('BP-0101') } }) });
      return handle(r, issues);
    });
    // The chat look-alike for the share video (tests/demos/share/), on the same address as the app so the shared picture can be handed over.
    await ctx.route(`${BASE}/demo/**`, (r) => { const f = path.basename(new URL(r.request().url()).pathname);
      const file = f === 'slip.png' ? path.join(__dirname, '..', 'screens', 'slip.png') : path.join(__dirname, 'share', f);
      return fs.existsSync(file) ? r.fulfill({ path: file }) : r.fulfill({ status: 404, body: '' }); });
    await ctx.addInitScript(overlay);
    if (v.init) await ctx.addInitScript(v.init);
    if (side === 'admin') await ctx.addInitScript(() => { localStorage.setItem('adminSession', JSON.stringify({ access: 'x', refresh: 'y', exp: Date.now() + 864e5, email: 'owner@example.com' })); });
    if (v.member) await ctx.addInitScript((t) => { sessionStorage.setItem('memberToken', JSON.stringify(t)); try { localStorage.setItem('bp-welcome-seen', '1'); } catch (e) { /* ignore */ } }, memberTok(v.member));
    const opened = Date.now();
    const pg = await ctx.newPage();
    pg.setDefaultTimeout(8000); // a step that cannot be done fails fast instead of hanging
    pg.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
    await pg.goto(v.startUrl ? BASE + v.startUrl : `${BASE}/${side}/index.html`); await pg.waitForTimeout(1500);
    await pg.evaluate(() => ['welcome-x', 'inst-x'].forEach((id) => { const b = document.getElementById(id); if (b && b.offsetParent) b.click(); }));
    const t0 = (Date.now() - opened) / 1000;
    const clips = [], clock = () => (Date.now() - opened) / 1000 - Math.max(0, t0 - 0.3);
    try { await v.run(demo(pg, clock, clips, side === 'member' && BOTLHALE ? 'botlhale-seroki-en' : 'leah1')); } catch (e) { issues.push(`${name}: ${e.message.split('\n')[0]}`); }
    const endAt = clock() + 0.8; // stop the video just after the last step (closing the browser adds dead seconds)
    const vid = pg.video(); await ctx.close();
    const out = path.join(ROOT, side, 'how', name + '.mp4');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const raw = path.join(TMP, name + '.raw.webm');
    await vid.saveAs(raw); await vid.delete();
    // Small files for members on prepaid data: skip the loading at the start and compress. MP4 (H.264) plays on every phone.
    // With a voiceover each clip is placed at the moment its caption appeared (adelay), then mixed into one quiet-free track.
    const ins = clips.flatMap((c) => ['-i', c.f]);
    const mix = clips.length ? ['-filter_complex', clips.map((c, k) => `[${k + 1}:a]adelay=${Math.round(c.at * 1000)}:all=1[a${k}]`).join(';') + ';' + clips.map((c, k) => `[a${k}]`).join('') + `amix=inputs=${clips.length}:normalize=0[aout]`,
      '-map', '0:v', '-map', '[aout]', '-c:a', 'aac', '-b:a', '40k', '-ac', '1'] : ['-an'];
    const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, t0 - 0.3)), '-i', raw, ...ins, '-c:v', 'libx264', '-crf', '32', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', ...mix, '-t', endAt.toFixed(2), out]);
    if (ff.status !== 0) throw new Error('ffmpeg failed (is it installed?): ' + String(ff.stderr).slice(0, 300));
    const kb = (f) => (fs.existsSync(f) ? (fs.statSync(f).size / 1024).toFixed(0) : '-').padStart(5);
    console.log(`${name.padEnd(12)} ${kb(out)} KB  ${v.title}`);
  };
  // A clip fetched for the first time pauses the recording for a moment, so a video with new clips is recorded once more.
  const go = async (side, n, v) => { voiceMisses = 0; await record(side, n, v); if (voiceMisses) { console.log('  (new voice clips: recording again)'); await record(side, n, v); } };
  for (const [n, v] of Object.entries(MEMBER)) if (!only || only === n) await go('member', n, v);
  for (const [n, v] of Object.entries(ADMIN)) if (!only || only === n) await go('admin', n, v);
  await browser.close();
  if (paidClips) console.log(`Botlhale clips fetched: ${paidClips}`);
  fs.rmSync(TMP, { recursive: true, force: true });
  const bad = issues.filter((x) => x.includes(': ')); if (bad.length) { console.log('\nPROBLEMS:\n' + [...new Set(bad)].join('\n')); process.exit(1); }
})();

module.exports = { MEMBER, ADMIN };

// How-to videos: drives the real member and admin pages with the made-up data of the screens check (tests/screens/fixture.cjs),
// records each task as a short video with a caption bar and a ring on every tap, and saves them in web/member/how/ and web/admin/how/.
// Nothing talks to the real server, and no real member appears.
//
// Run from the repo root (rerun after a screen changes, then commit the videos):
//   (cd web && python3 -m http.server 8770 --bind 127.0.0.1) &
//   NODE_PATH=$(npm root -g) node tests/demos/record.cjs            (all)
//   NODE_PATH=$(npm root -g) ONLY=m-pay node tests/demos/record.cjs (one; several of these can run at the same time)
//   SHOTS=<folder> also saves a picture at every caption (and where a script stopped), to look at a script without watching the video.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const handle = require('../screens/mock.cjs');
const { docs, P, actions } = require('../screens/fixture.cjs');
const ADMINS = { 'owner@example.com': 'Owner', 'two@example.com': 'Admin Two' };
let me = 'owner@example.com'; // the made-up admin signed in now (d.as changes it)
docs[P] = { ...docs[P], waitFrom: docs[P].waitFrom || '2026-11-30', wait3From: '2026-12-29' }; // 2.115.0: three months' waiting, as in the real society
actions.joinInfo = { ...actions.joinInfo, three: '2026-12-29' }; // the Join and Help pages read the same day before signing in
const SENT = `${P}/payments/P-0455`; // the payment the Pay video sends (made up), so Your payments shows it

const BASE = process.env.BASE || 'http://127.0.0.1:8770';
const ROOT = path.join(__dirname, '..', '..', 'web');
const TMP = path.join(__dirname, 'tmp', String(process.pid)); // its own folder, so several videos can be recorded at the same time (one ONLY each)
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

/** Bring an element into view; when it sits under the caption or the admin bottom bar, move it to the middle of the screen. */
async function show(pg, el) {
  await el.scrollIntoViewIfNeeded();
  await el.evaluate((e) => { const r = e.getBoundingClientRect(); if (r.top < 110 || r.bottom > innerHeight - 80) e.scrollIntoView({ block: 'center' }); });
}
function demo(pg, clock, clips, name) {
  let n = 0, shot = 0;
  /** Show a caption; with VOICE=1 Leah reads it and the step lasts at least as long as she speaks. */
  const voiced = async (cap, text, hold) => {
    const v = VOICE ? speak(text) : null;
    await pg.evaluate(([s, t]) => window.__cap(s, t), [cap, text]);
    if (v) clips.push({ at: clock(), ...v });
    if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, `${name}-${String(shot += 1).padStart(2, '0')}.png`) });
    await pg.waitForTimeout(Math.max(hold, v ? v.d * 1000 + 450 : 0));
  };
  return {
    pg,
    wait: (ms) => pg.waitForTimeout(ms),
    /** A caption, held long enough to read (about 14 characters a second, at least 1.8 s). */
    async say(text, hold) { n += 1; await voiced(`Step ${n}`, text, hold || Math.max(1800, text.length * 70)); },
    async tap(sel, opt) {
      const el = pg.locator(sel).first();
      await show(pg, el); await pg.waitForTimeout(250);
      const b = await el.boundingBox();
      if (b) await pg.evaluate(([x, y]) => window.__ring(x, y), [b.x + b.width / 2, b.y + b.height / 2]);
      await pg.waitForTimeout(350);
      // A label for a hidden file input: the ring shows the tap, and the made-up statement is handed to the input.
      if (opt && opt.files) await pg.setInputFiles(opt.files, { name: 'statement.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 demo') });
      else await el.click();
      await pg.waitForTimeout(700);
    },
    async type(sel, text) { const el = pg.locator(sel).first(); await el.scrollIntoViewIfNeeded(); await el.click(); await el.fill(''); await el.pressSequentially(text, { delay: 60 }); await pg.waitForTimeout(250); },
    /** Choose in a list (its own menu cannot be recorded, so the ring shows the tap and the answer appears). */
    async pick(sel, value) { await show(pg, pg.locator(sel).first()); await this.point(sel); await pg.selectOption(sel, value); await pg.waitForTimeout(500); },
    async down(px) { await pg.evaluate((y) => scrollBy({ top: y, behavior: 'smooth' }), px); await pg.waitForTimeout(700); },
    async top() { await pg.evaluate(() => scrollTo(0, 0)); await pg.waitForTimeout(400); },
    /** Room at the top of the page, so the caption does not hide the first line (px; 0 takes it away); under: room at the end of it, to scroll further. */
    async room(px, under) { await pg.evaluate(([p, u]) => { document.body.style.paddingTop = p ? p + 'px' : ''; document.body.style.paddingBottom = u ? u + 'px' : ''; }, [px, under]); await pg.waitForTimeout(300); },
    async scroll(sel) { await show(pg, pg.locator(sel).first()); await pg.waitForTimeout(500); },
    /** Put an element just under the caption (a tall block that should be read from its first line). */
    async see(sel) { await pg.locator(sel).first().evaluate((e) => scrollBy({ top: e.getBoundingClientRect().top - 128, behavior: 'smooth' })); await pg.waitForTimeout(700); },
    /** The caption at the bottom of the screen (true), for a sheet whose first lines are what it explains; false puts it back. */
    async low(on) { await pg.evaluate((x) => { const c = document.getElementById('demo-cap').style; c.top = x ? 'auto' : ''; c.bottom = x ? '8px' : ''; }, on); },
    /** A ring on a button without tapping it (a link that leaves the page, such as WhatsApp). */
    async point(sel) { const el = pg.locator(sel).first(), b = await el.boundingBox(); if (b) await pg.evaluate(([x, y]) => window.__ring(x, y), [b.x + b.width / 2, b.y + b.height / 2]); await pg.waitForTimeout(700); },
    /** Two-step buttons: the first tap asks, the second one does it. */
    async twice(sel) { await this.tap(sel); await this.tap(sel); },
    /** Another admin signs in (made up), so a video can show both sides of a two-admin step. */
    async as(email) { me = email; await pg.evaluate((e) => localStorage.setItem('adminSession', JSON.stringify({ access: 'x', refresh: 'y', exp: Date.now() + 864e5, email: e })), email);
      // Someone else's phone: it starts on To do, not on the page this one had open (keepplace.js).
      await pg.goto('about:blank'); await pg.goto(`${BASE}/admin/index.html`); await pg.waitForTimeout(1500); },
    async file(sel, name) { await pg.setInputFiles(sel, { name, mimeType: name.endsWith('.pdf') ? 'application/pdf' : 'image/png', buffer: name.endsWith('.pdf') ? Buffer.from('%PDF-1.4 demo') : PNG }); await pg.waitForTimeout(800); },
    async go(v) { await pg.evaluate((v) => { const b = document.createElement('button'); b.dataset.go = v; b.style.display = 'none'; document.body.appendChild(b); b.click(); b.remove(); }, v); await pg.waitForTimeout(800); },
    async end(text) { await voiced('', text, 2600); await pg.waitForTimeout(VOICE ? 600 : 0); },
  };
}
/* Voiceover (VOICE=1): each caption read by Microsoft's South African English voice Leah (en-ZA-LeahNeural), using the free
   Edge read-aloud voice through the edge-tts tool (pip install edge-tts; EDGE_TTS=path to it if it is not on the PATH).
   Clips are kept in tests/demos/voice/ (named by a hash of the text), so a rerun only asks for captions that changed.
   isiZulu words (ZULU) are read by the isiZulu voice Thando (zu-ZA-ThandoNeural) and joined with Leah's words. */
const VOICE = process.env.VOICE === '1';
const EDGE_TTS = process.env.EDGE_TTS || 'edge-tts';
const VDIR = path.join(__dirname, 'voice');
const { spawnSync } = require('child_process');
let voiceMisses = 0;
const ZULU = /((?:Sawubona|Siyabonga(?: kakhulu)?|Izandla Ziyagezana|Busizwe Phuthuma|Phuthuma)(?:[,. ]+(?:Siyabonga(?: kakhulu)?|Izandla Ziyagezana|Busizwe Phuthuma))*[.,!]?)/;
/** A number in words (up to the millions), so the voice reads R15,000 as "fifteen thousand rand", not digit by digit. */
function words(n) {
  const ones = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const small = (x) => (x < 20 ? ones[x] : tens[Math.floor(x / 10)] + (x % 10 ? '-' + ones[x % 10] : ''));
  const hundreds = (x) => (x >= 100 ? ones[Math.floor(x / 100)] + ' hundred' + (x % 100 ? ' and ' + small(x % 100) : '') : small(x));
  const parts = [];
  for (const [size, name] of [[1e6, 'million'], [1e3, 'thousand']]) if (n >= size) { parts.push(hundreds(Math.floor(n / size)) + ' ' + name); n %= size; }
  if (n || !parts.length) parts.push((parts.length && n < 100 ? 'and ' : '') + hundreds(n));
  return parts.join(' ');
}
/** Amounts as they are said: R15,000 -> "fifteen thousand rand", R1,500 -> "one thousand five hundred rand", R20.50 -> "twenty rand fifty". */
const sayAmounts = (s) => s.replace(/\bR\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d\d))?\b/g, (_, r, c) => words(Number(r.replace(/,/g, ''))) + ' rand' + (c && Number(c) ? ' ' + words(Number(c)) : ''));
function speak(text) {
  const clean = sayAmounts(String(text).replace(/<[^>]+>/g, '').replace(/[“”]/g, '"'));
  const f = path.join(VDIR, require('crypto').createHash('sha1').update('leah1|' + clean).digest('hex').slice(0, 16) + '.mp3');
  return ZULU.test(clean) ? joined(clean.split(ZULU).map((s) => s.trim()).filter((s) => /[a-z]/i.test(s))) : clip(clean, f, 'en-ZA-LeahNeural', '-4%');
}
/** The parts one after the other in one clip, the silence around each cut so it sounds like one sentence. */
function joined(parts) {
  const id = require('crypto').createHash('sha1').update('mix1|' + parts.join('|')).digest('hex').slice(0, 16), f = path.join(VDIR, id + '.mp3');
  if (!fs.existsSync(f)) {
    const cut = 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,aresample=24000,loudnorm=I=-18:TP=-2:LRA=7,aresample=24000';
    const tmp = parts.map((p, i) => { const t = path.join(VDIR, `${id}-${i}.tmp.mp3`); clip(p, t, ZULU.test(p) ? 'zu-ZA-ThandoNeural' : 'en-ZA-LeahNeural', ZULU.test(p) ? '-8%' : '-4%'); return t; });
    const fx = tmp.map((_, i) => `[${i}]${cut},apad=pad_dur=${/[.!?]$/.test(parts[i]) ? 0.4 : 0.12}[a${i}]`).join(';') + ';' + tmp.map((_, i) => `[a${i}]`).join('') + `concat=n=${tmp.length}:v=0:a=1`;
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...tmp.flatMap((t) => ['-i', t]), '-filter_complex', fx, '-ac', '1', '-b:a', '48k', f]);
    tmp.forEach((t) => fs.unlinkSync(t));
    if (r.status !== 0) throw new Error('voice: ' + String(r.stderr).trim().split('\n').pop());
  }
  return clip('', f);
}
/** One clip in one voice, made when it is not kept yet; with how long it lasts. */
function clip(clean, f, voice, rate) {
  if (!fs.existsSync(f)) {
    fs.mkdirSync(VDIR, { recursive: true }); voiceMisses += 1;
    const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
    // Behind a proxy with its own certificate (cloud sessions), run edge-tts through edge-tts-ca.py so it trusts that certificate.
    const ca = fs.existsSync('/root/.ccr/ca-bundle.crt') && !process.env.EDGE_TTS;
    const [cmd, pre] = ca ? [process.env.EDGE_PY || 'python3', [path.join(__dirname, 'edge-tts-ca.py')]] : [EDGE_TTS, []];
    const r = spawnSync(cmd, [...pre, ...(proxy ? ['--proxy', proxy] : []), '--voice', voice, `--rate=${rate}`, '--text', clean, '--write-media', f],
      { env: { ...process.env, ...(fs.existsSync('/root/.ccr/ca-bundle.crt') ? { SSL_CERT_FILE: '/root/.ccr/ca-bundle.crt' } : {}) } });
    if (r.status !== 0 || !fs.existsSync(f) || !fs.statSync(f).size) { try { fs.unlinkSync(f); } catch (e) { /* none */ } throw new Error('voice: ' + String(r.stderr || r.error).trim().split('\n').pop()); }
  }
  const d = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).stdout.toString().trim()) || 0;
  return { f, d };
}

/** In the page: a stand-in for the PDF reader that returns a short made-up Capitec statement (the same as tests/screens/nav.cjs). */
function statementReader() {
  const rows = ['Opening Balance:  R0.00', 'Closing Balance:  R229.00',
    '10/11/2026  Payment Received: Bp 0101  Payment Received  65.00  65.00',
    '11/11/2026  Payment Received: Sipho Dlamini  Payment Received  65.00  130.00',
    '28/11/2026  Payment Received: Bp 0103  Payment Received  75.00  205.00',
    '29/11/2026  Payment Received: Bp 0106  Payment Received  75.00  280.00',
    '30/11/2026  Banking App Immediate Payment: Costs  Digital Payment  -50.00  -1.00  229.00'];
  const items = [];
  rows.forEach((r, i) => r.split('  ').forEach((t, j) => items.push({ str: t, transform: [1, 0, 0, 1, 20 + j * 120, 700 - i * 14] })));
  window.pdfjsLib = { GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: async () => ({ getTextContent: async () => ({ items }) }) }) }) };
}

// A small made-up proof-of-payment picture.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/* ---------------- the videos ---------------- */
// 2.11.0 member page: signed in, Home is one card (what you owe and "Pay R… now") and the tiles (2.35.0: no Pay tile while owing); Pay ends with Your payments;
// Report a death starts with Your requests. 2.10.0 admin: To do is the first screen; the bottom bar is To do · Find · Money · More.
const MEMBER = {
  'm-join': { title: 'Join the society', start: 'home', run: async (d) => {
    await d.say('New members start on the home page.');
    await d.tap('[data-go="join"]');
    await d.say('Type your names and your cellphone number. Use a number that is on WhatsApp.');
    await d.type('#jn-n', 'Nomsa'); await d.type('#jn-s', 'Dube'); await d.type('#jn-c', '072 555 0142');
    await d.say('Read the rules, then tick that you accept them.'); await d.tap('#jn-ok');
    await d.tap('#b-join'); await d.top();
    await d.room(130, 300);
    await d.say('You get your BP number and your secret code straight away.', 3200);
    await d.say('Save the code on your own WhatsApp now. It is shown only once.'); await d.point('#jn-wa');
    await d.see('#jn-next'); await d.say('Then open your account to pay the joining fee and add your family.');
    await d.end('Support starts three months after you join, once an admin confirms your joining fee.');
  } },
  'm-signin': { title: 'Sign in', start: 'home', signinAs: 'BP-0108', run: async (d) => {
    await d.say('Tap Sign in on the home page.'); await d.tap('#signbtn');
    await d.say('Type your BP number. Just the number is fine.'); await d.type('#in-bp', '108');
    await d.say('Your cellphone number, then your secret code.'); await d.type('#in-cell', '072 123 4560'); await d.type('#in-code', '4821');
    await d.say('On your own phone, tick this to stay signed in. Then tap Continue.'); await d.tap('#in-keep');
    await d.tap('#b-signin'); await d.top(); await d.room(70);
    await d.say('Home greets you by name. One card shows what you owe, with one button to pay it.', 3600);
    await d.scroll('#tile-me'); await d.say('Under it are smaller tiles: My family, Report a death, Help and My details.', 3600);
    await d.end('Forgot your code? On the sign-in page, tap "Forgot your secret code?" An admin sends you a sign-in link on WhatsApp.');
  } },
  'm-pay': { title: 'Pay and send proof', member: 'BP-0108', start: 'home', docs: () => LINE_DOCS(), run: async (d) => {
    await d.say('Home shows what you owe. You have 5 days to pay a contribution. Tap the Pay button.'); await d.tap('#owecard [data-go="pay"]:not([data-first])');
    // 2.35.0: one step per screen (Step 1 of 3, 2 of 3, 3 of 3).
    await d.say('Step 1 shows what you owe, big, and our bank account. Pay it at the bank or with your banking app.', 3400);
    await d.scroll('#v-pay [data-copy]'); await d.say('Use your BP number as the reference. Copy buttons help.');
    await d.scroll('#v-pay .bankwarn'); await d.say('Our bank account never changes. Never pay into any other account.', 3200);
    await d.say('When you have paid, tap I have paid. Next.'); await d.tap('#pay-next1');
    // 2.33.0: the quick amounts show only when there is a choice (one amount: the box is already filled with it).
    await d.say('Step 2: check how much you paid, and choose how you paid.'); if (await d.pg.$('#pay-quick .mini')) await d.tap('#pay-quick .mini');
    await d.tap('#v-pay .choice:has(input[value="EFT"])'); await d.tap('#pay-next2');
    await d.say('Step 3: add the proof, a photo or the PDF from your bank.'); await d.file('#pay-file', 'proof.png');
    await d.tap('#b-pay');
    await d.say('Sent. An admin checks it against the bank statement.', 3000);
    await d.tap('#v-done [data-go="home"]'); await d.tap('#owecard [data-go="pay"]:not([data-first]):visible, #tile-pay:visible');
    await d.scroll('#pay-mine'); await d.end('Then open Pay again. Your payments, at the end, shows where each payment is.');
  } },
  // 2.55.5: family lists are locked (society.familyLockAt), so a new member saves their first list once; after that an admin adds people.
  'm-family': { title: 'Add your family', member: 'BP-0104', start: 'home', docs: () => FAM_DOCS(), actions: { memberSaveFamily: (x) => saveFamily(x) }, run: async (d) => {
    await d.say('New member? Tap My family.'); await d.tap('#tile-family'); await d.top(); await d.room(60);
    await d.see('#fam-once'); await d.say('You can save your list only once, so add everyone now. At most 14 people.', 3000);
    await d.see('#fam-rows'); await d.say('Start with your next of kin.', 1800); await d.type('#fam-0-name', 'Zanele Grace');
    await d.say('Type all the names exactly as on the ID or birth certificate.', 2600);
    // 2.55.14: the surname box starts empty; "Same surname as me" fills it in one tap.
    await d.say('Then the surname. If it is the same as yours, tap Same surname as me.', 3000); await d.tap('#fam-rows [data-sn="fam-0-surname"]');
    await d.say('Choose how they are related to you.', 1800); await d.pick('#fam-0-rel', 'Spouse');
    await d.see('#fam-rows [data-row="1"]'); await d.say('Then add the others in the same way.', 1800);
    await d.type('#fam-1-name', 'Lwazi'); await d.tap('#fam-rows [data-sn="fam-1-surname"]'); await d.pick('#fam-1-rel', 'Son');
    await d.scroll('#b-fam'); await d.say('Tick that it is true, then tap Save My Family List.', 2400); await d.tap('#fam-ok'); await d.tap('#b-fam');
    await d.scroll('#b-fam'); await d.say('Check how many people you are saving. Then tap again.', 2800); await d.tap('#b-fam'); await d.top();
    await d.say('Saved. Most people are supported three months after they are added.', 2800);
    await d.scroll('#fam-locked'); await d.say('To add someone later, tap Change My List and WhatsApp an admin. A different admin approves it.', 3000); await d.point('#fam-wa');
    await d.end('After your first list, usually at most 2 new people in any 12 months.');
  } },
  'm-report': { title: 'Report a death', member: 'BP-0101', start: 'home', run: async (d) => {
    await d.say('We are sorry for your loss. Tap Report a death.'); await d.tap('#tile-report');
    await d.scroll('#rep-mine'); await d.say('Your Requests has one line for each. Tap one to see where it is now.', 3000);
    // 2.125.0: with requests already, the button in the card at the top opens the form.
    await d.scroll('#rep-another'); await d.say('To report a death, tap the button at the top, then choose who passed away.', 3400); await d.tap('#rep-another'); await d.see('#rep-people'); await d.wait(900);
    await d.tap('#rep-people .choice:not(:has(input[disabled])) >> nth=1'); await d.tap('#rep-next1');
    await d.see('#v-report .choice:has(input[name="rep-when"])'); await d.say('Choose the date of death.'); await d.tap('#v-report .choice:has(input[value="yesterday"])');
    // 2.18.0: "I checked: the names on the certificate are the same" comes before the certificate.
    await d.see('#rep-namechk'); await d.say('Compare the names on the certificate with your family list. If they are the same, tick the box.', 4000); await d.tap('#rep-namesok');
    await d.say('If they are different, talk to an admin before you upload.', 2800);
    await d.see('#rep-l'); await d.say('Add a photo or PDF of the death certificate.'); await d.file('#rep-file', 'certificate.pdf'); await d.tap('#rep-next2');
    await d.see('#rep-sum'); await d.say('Check the details, then type your name and cellphone number.', 2800);
    await d.type('#rep-name', 'Thabo Dube'); await d.type('#rep-cell', '072 999 0000');
    await d.scroll('#bank-fold'); await d.say('You can add a letter from the bank, now or later. It helps us pay the right account.', 3400);
    await d.scroll('#b-report'); await d.say('Tick that the information is true, then tap Send Request. An admin will phone you.', 3400); await d.tap('#rep-ok'); await d.wait(900);
  } },
};
/** 2.50.0: the made-up data with two approved deaths: one contribution running (3 days left), the next waiting its turn. */
const at = (days) => ({ $date: new Date(Date.now() + days * 864e5).toISOString() });
const LINE_DOCS = () => ({
  [`${P}/calls/L-0007`]: { ...docs[`${P}/calls/L-0007`], openedAt: at(-2), due: at(3) },
  [`${P}/requests/C-0013`]: { no: 'C-0013', bp: 'BP-0104', member: 'Jabu Nkosi', person: 'Bongani Sample', relationship: 'Parent', dateOfDeath: new Date(Date.now() - 4 * 864e5).toISOString().slice(0, 10), claimant: 'Jabu Nkosi', claimantCell: '0721110000',
    status: 'approved', approvedBy: 'Admin Two', inLine: { at: at(-1) }, passed: 'Member is fully active', phoned: true, file: 'certs/x.jpg', receivedAt: at(-2) },
});
const LINE_ACTIONS = { adminLine: { line: [{ no: 'C-0013', opens: Date.now() + 3 * 864e5 }] } };
/** 2.51.0: made-up members on hold: Jabu chooses on Home, and the admins' list. */
const inDays = (n) => new Date(Date.now() + n * 864e5 + 2 * 36e5).toISOString().slice(0, 10);
const PICK = { amount: 75, mayStay: true, today: inDays(0), last: inDays(14) };
let promised = ''; // the day BP-0104 promised in the video (memberChoose), so Home shows it again after Pay
const HOLD_DOCS = () => { promised = ''; const d = { ...LINE_DOCS(), ...PAID_UP() }, m = `${P}/members/BP-0104`; d[m] = { ...d[m], onHold: { since: new Date(Date.now() - 864e5), callId: 'L-0007' } }; d[`${P}/calls/L-0007`] = { ...d[`${P}/calls/L-0007`], openedAt: new Date(Date.now() - 6 * 864e5), due: new Date(Date.now() - 864e5) }; return d; };
// As pledge.js answers: not chosen yet, then (once a day is promised) 'stay' with that day, on Home and after Pay.
const HOLD_ACTIONS = { memberHold: () => ({ choice: promised ? { state: 'stay', until: promised, ...PICK } : { state: 'none', ...PICK } }),
  memberChoose: (x) => { promised = x.until || inDays(7); return { choice: { state: 'stay', until: promised, ...PICK } }; } };
let agreed = []; // the days saved in the video: those members move to "Promised a day"
const QUIET = ['Anele Sample', 'Busi Sample', 'Dumisani Test', 'Gugu Sample', 'Kagiso Test', 'Lwazi Sample', 'Mpho Test', 'Neo Sample', 'Sizwe Test', 'Thembi Sample', 'Zanele Test', 'Zodwa Sample'];
const HOLDS = { adminPledge: (x) => { if (x.op === 'agree') agreed.push([x.bp, x.until]); return { ok: true }; },
  adminTodoMore: () => ({ payerLinks: [], payerTidy: {}, extra: [], remind: [], holds: [
    { bp: 'BP-0103', n: 'Sipho', s: 'Zulu', c: '0720000003', kind: 'leave', amount: 150, until: '', credit: 75, confirmFrom: inDays(3), ready: false },
    { bp: 'BP-0104', n: 'Jabu', s: 'Nkosi', c: '0720000004', kind: 'help', amount: 75, until: '', credit: 0 },
    { bp: 'BP-0106', n: 'Lerato', s: 'Sample', c: '0720000006', kind: 'passed', amount: 150, until: inDays(-2), credit: 0 },
    // 2.55.3: everyone else on hold, from the first day (more than 10, so the search box shows); the ones contacted come last.
    ...QUIET.map((w, i) => { const [n, s] = w.split(' '); return { bp: `BP-02${10 + i}`, n, s, c: `07200000${10 + i}`, kind: 'silent', amount: i % 3 ? 75 : 150, until: '', credit: 0, ...(i > 9 ? { told: 'Admin Two' } : {}) }; }),
    { bp: 'BP-0107', n: 'Peter', s: 'Test', c: '0720000007', kind: 'stay', amount: 75, until: inDays(9), credit: 0 }]
    .map((r) => { const a = agreed.find(([bp]) => bp === r.bp); return a ? { ...r, kind: 'stay', until: a[1] } : r; }) }) };
/** BP-0104 as a new member: joined yesterday, joining fee paid, nobody on the family list yet (lists are locked, as now). */
const FAM_DOCS = () => { const m = `${P}/members/BP-0104`, u = PAID_UP(); return { ...u, [P]: { ...docs[P], waitFrom: '2026-11-30' }, [m]: { ...u[m], joinedAt: at(-1), family: [] } }; };
/** What the server does when BP-0104 saves the list: everybody added today (record puts the member back afterwards). */
const saveFamily = (x) => { const m = `${P}/members/BP-0104`; docs[m] = { ...docs[m], family: x.people.map((p, i) => ({ id: `f${i}`, name: `${p.name} ${p.surname}`, relationship: p.relationship, role: p.role, addedAt: at(0), firstList: true })) }; return { ok: true, added: x.people.length }; };
/** BP-0104 with the joining fee paid, a family list and no payment waiting, so Home shows only the contribution. */
const PAID_UP = () => ({ [`${P}/members/BP-0104`]: { ...docs[`${P}/members/BP-0104`], regFee: { status: 'paid' }, family: docs[`${P}/members/BP-0101`].family.map((p) => { const { requestNo, ...rest } = p; return rest; }) },
  ...Object.fromEntries(Object.entries(docs).filter(([k, d]) => k.startsWith(`${P}/payments/`) && d.bp === 'BP-0104').map(([k, d]) => [k, { ...d, bp: 'BP-0109' }])) });
/**
 * 2.55.0, help to finish (made up). 2.55.11: the member video shows help only (the owner, 23 Dec 2026: it goes mainly to members who
 * are all paid, and help mixed with a contribution or money paid ahead may confuse them). BP-0104 owes nothing and is asked R20 for
 * the late Mavis N. (C-0006, whose contribution ended below R15,000). Pay opens with only the R20 help, ticked, the slip is sent in
 * the app, then an admin confirms it (faked: the page is opened again on the confirmed data).
 */
const BOOST_SENT = { items: [], amount: 20, boost: 'C-0006', plan: { boost: 20, paid: [], took: {}, credit: 0, roundup: 0, short: {} } };
const BOOST_DOCS = () => {
  const d = { ...PAID_UP(), [P]: { ...docs[P], boost: { on: true }, notice: null } }, m = `${P}/members/BP-0104`; // no admins' notice about L-0007: it is not this story
  d[m] = { ...d[m], calls: { ...(d[m].calls || {}), 'L-0007': 'paid' }, credit: 0 };
  return d;
};
/** What has happened in the video so far: 'ask' (R20 asked), 'sent' (the slip waits for a check), 'done' (an admin confirmed it). */
let boostAt = 'ask';
const MAVIS = { no: 'C-0006', person: 'Mavis N.', amount: 20, until: Date.now() + 6 * 864e5 };
const BOOST_MEMBER = {
  memberBoost: () => {
    if (boostAt === 'sent') return { asks: [], checking: [{ no: 'C-0006', person: 'Mavis N.', amount: 20 }], mine: [] };
    if (boostAt === 'done') return { asks: [], checking: [], mine: [{ no: 'C-0006', person: 'Mavis N.', gave: 20, back: 0, state: 'giving' }] };
    return { asks: [{ ...MAVIS, credit: false }], checking: [], mine: [] };
  },
  submitPayment: () => { boostAt = 'sent'; return { payNo: 'P-0455', amount: 20, items: [], boost: 20 }; }, // as the server answers (member.js saveSlip): the help counted
};
/** The page opened again (as after the first start: the welcome and install notes closed). */
async function reopen(d) {
  await d.pg.reload(); await d.wait(1500);
  await d.pg.evaluate(() => ['welcome-x', 'inst-x'].forEach((id) => { const b = document.getElementById(id); if (b && b.offsetParent) b.click(); }));
}
/** An admin confirmed the payment (made up): the R20 was given. The page is opened again to read it. */
async function boostConfirmed(d) {
  boostAt = 'done';
  docs[SENT] = { ...docs[SENT], status: 'confirmed' };
  await reopen(d);
}
let boosted = 0; // when the video started it (the started card is shown after Start)
const BOOST_ADMIN = {
  adminBoost: (x) => {
    if (x.op === 'check') { boosted = 0; return { short: 750, asked: 150, each: 5, most: 750, opensAt: Date.now(), closesAt: Date.now() + 7 * 864e5, waits: '', monthAsked: 0 }; }
    if (x.op === 'start') { boosted = Date.now(); return { ok: true, short: 750, asked: 150, each: 5 }; }
    return boosted ? { on: true, everOn: true, can: {}, list: [{ no: 'C-0006', callId: 'L-0007', short: 750, asked: 150, each: 5, opensAt: boosted, closesAt: boosted + 7 * 864e5, state: 'open', given: 0, givers: 0,
      back: 0, off: 0, done: '', by: 'Owner', at: boosted, stopped: null, room: 750, backUntil: boosted + 90 * 864e5 }] } : { on: true, everOn: true, list: [], can: { 'C-0006': { short: 750, asked: 150, each: 5 } } };
  },
  // R14,250 collected (190 members at R75), collection ended 7 days after it opened.
  adminRoster: async (x) => {
    const r = await actions.adminRoster(x);
    if (x.op === 'calls' && r.calls && r.calls['L-0007']) r.calls['L-0007'] = { ...r.calls['L-0007'], collected: 190, open: false, openedMs: Date.now() - 12 * 864e5 };
    return r;
  },
};
/**
 * The four below are made twice: in the app's Help (MEMBER, m-…) and as clips to share on WhatsApp (SHARE, s-…, saved in
 * tools/posts/out/, left out of git). Only the first caption differs: on WhatsApp it is news.
 */
const TWICE = {
  'buddy': { title: 'Ask someone you trust to help', member: 'BP-0104', start: 'home', docs: HOLD_DOCS, actions: { ...HOLD_ACTIONS, memberBuddy: { token: 'abcdefghjkmnpqrstuvw', amount: 75 }, buddyInfo: { name: 'Jabu', bp: 'BP-0104', amount: 75, levy: 75, bank: { bank: 'Sample Bank', accountName: 'Sample Society', accountNumber: '0000000000', branchCode: '000000' } } }, first: ['Is your support on hold, and money tight? You can ask one person you trust to help.'], run: async (d, first) => {
    await d.say(first, 3600);
    await d.tap('[data-pick="help"]'); await d.tap('#pk-bud summary'); await d.say('Make your own private link. Only you choose who gets it.', 3000);
    await d.tap('#pk-budgo'); await d.wait(400); await d.scroll('#pk-bud .btn'); await d.say('Send it on WhatsApp to that one person. It works for 14 days, for one payment.', 3400);
    await d.pg.goto(d.pg.url().split('?')[0] + '?buddy=abcdefghjkmnpqrstuvw'); await d.wait(900);
    await d.say('They see your first name, BP number, what is late and our bank details. They do not need to sign in.', 4000);
    await d.scroll('#bud-from'); await d.say('They pay, then add their name and the proof. An admin checks it, as always.', 3400);
    await d.say('You settle it between yourselves. The society cannot give this money back.', 3200);
    await d.end('Siyabonga. Izandla Ziyagezana. Hands wash each other.');
  } },
  // 2.59.1: re-recorded on today's Home: why support is on hold, the three choices, a day promised and what Home shows after it,
  // then I need help and I want to leave, and paying as usual (pledge.js: STAY_DAYS 14, LEAVE_DAYS 7).
  'hold': { title: 'Your support is on hold: choose one', member: 'BP-0104', start: 'home', locale: 'en-ZA' /* the date box in South African order */, docs: () => ({ ...HOLD_DOCS(), [P]: { ...docs[P], notice: null } }), actions: HOLD_ACTIONS,
    first: ['Your support is on hold because R75 is late. Pay all that is late and send your proof. Once checked, support is back the day after the 72 hours end: proof sent on Monday, back on Friday.', 'Is your support on hold because R75 is late? Pay all that is late and send your proof. Once checked, support is back the day after the 72 hours end: proof sent on Monday, back on Friday.'], run: async (d, first) => {
    await d.room(200); await d.say(first, 6400); await d.room(110); // room for the long first caption
    await d.see('#holdpick .pick'); await d.say('Under what you owe, choose one. Only our admins see your answer.', 2800);
    await d.see('#holdpick .pk-tabs'); await d.tap('[data-pick="stay"]'); await d.say('I am staying: choose a day to pay what is late, at most 14 days away.', 3000); // the way back: each choice opens when tapped
    await d.point('#pk-date'); await d.pg.fill('#pk-date', inDays(5)); await d.wait(400); await d.tap('#pk-go'); await d.wait(300);
    await d.see('#holdpick .pick'); await d.say('Home shows your day. The hold stays until everything late is paid and checked.', 3000);
    await d.say('If the day passes, there is no fine, and you are not removed for missing it. Please pay, or talk to us.', 4000);
    await d.tap('#pk-other'); await d.see('#holdpick .pk-tabs');
    await d.say('I need help: an admin contacts you privately, and can agree a later day. Or ask someone you trust to pay, once in 6 months.', 4400);
    await d.tap('[data-pick="leave"]');
    await d.say('I want to leave: you have 7 days to change your mind.', 2600);
    await d.top(); await d.tap('#owecard [data-go="pay"]:not([data-first])'); await d.see('#pay-bank .refbig');
    await d.say('To pay, use your BP number as the reference, as always.', 2400);
    await d.end('Siyabonga. Izandla Ziyagezana.');
  } },
  // 2.55.11: help only, for a member who owes nothing (about 70 seconds); each caption short, so the voice decides how long a step lasts.
  'boost': { title: 'Help to finish', member: 'BP-0104', start: 'home', docs: () => { boostAt = 'ask'; return BOOST_DOCS(); }, actions: BOOST_MEMBER, sent: BOOST_SENT,
    first: ['When a contribution ends below R15,000, members can help the family finish.', 'Members voted yes. When a contribution ends below R15,000, members can help the family finish.'], run: async (d, first) => {
    await d.say(first, 4000);
    await d.say('It is a small amount, and your choice. It never puts you on hold.', 2600);
    await d.see('#homeboost .boost'); await d.say('Home shows the family and the small amount. Tap Give R20.', 2600);
    await d.tap('[data-boostpay]'); await d.room(0, 500); // room under the short Pay steps, so each can be read from its own first line
    await d.see('#pay-boostbox'); await d.say('Pay just the R20 in your bank app. Use your BP number as the reference.', 2600);
    await d.tap('#pay-next1');
    await d.see('#pay-amt'); await d.wait(1600); // the R20, and where it goes: seen, not read out
    await d.tap('#v-pay .choice:has(input[value="EFT"])'); await d.tap('#pay-next2'); await d.see('#pay-s3'); await d.file('#pay-file', 'proof.png'); await d.tap('#b-pay'); // 2.75.0: the member chooses how
    await d.say('Send the slip here in the app. A slip sent to an admin does not count as help.', 2600);
    await d.tap('#v-done [data-go="home"]');
    await boostConfirmed(d); await d.see('#homeboost');
    await d.say('Once an admin checks it, Home shows what you gave.', 2400);
    await d.say('Money paid late goes to the family first. Once the family has R15,000, or has had its last payment, it comes back to helpers as money paid ahead, up to what you gave. It may not all come back.', 3000);
    await d.end('Thank you for helping. Izandla Ziyagezana.');
  } },
  'one': { title: 'One contribution at a time', member: 'BP-0104', start: 'home', docs: () => ({ ...LINE_DOCS(), ...PAID_UP() }), first: ['Sometimes more than one death is approved in the same week. New contributions open one at a time.', 'Sometimes more than one death is approved in the same week. New contributions now open one at a time.'], run: async (d, first) => {
    await d.say(first, 4200);
    await d.say('Home shows what you owe, for whom, and the day it is due.', 3000);
    await d.say('You have 5 days to pay R75. The next new contribution opens only after that.', 3600);
    await d.tap('#owecard [data-go="pay"]:not([data-first])');
    await d.say('Tap Pay now, and use your BP number as the reference.', 2800);
    await d.end('If you still owe an older contribution, please pay that one first. Siyabonga. Izandla Ziyagezana.');
  } },
};
for (const [n, v] of Object.entries(TWICE)) MEMBER['m-' + n] = { ...v, run: (d) => v.run(d, v.first[0]) };
/** Clips to share on WhatsApp, not in the app's Help: saved in tools/posts/out/ (left out of git). */
const SHARE = {
  ...Object.fromEntries(Object.entries(TWICE).map(([n, v]) => ['s-' + n, { ...v, title: v.title + ' (members)', run: (d) => v.run(d, v.first[1] || v.first[0]) }])),
};
/** A fix waiting for a second admin (made up), as the server keeps it: asked by Admin Two unless given. */
const FIX = (no, kind, label, summary, reason, by = 'two@example.com') => ({ [`${P}/fixes/${no}`]: { no, kind, label, summary, reason, status: 'to-check', askedBy: ADMINS[by], askedByEmail: by, at: at(0) } });
const NO_FIXES = { [`${P}/fixes/F-0012`]: undefined, [`${P}/fixes/F-0014`]: undefined };
/** Fix the money with one problem: 2 bank lines tied to the wrong payment and 1 payment recorded twice (made up). */
const LINE_ROWS = [
  { id: 'R-0001', kind: 'move', words: 'move bank line L1a2b3c (R75, 2026-12-10) from P-0471 to P-0468', bp: 'BP-0103', evidence: 'line R75, ref BP-0103, P-0468 slip 2026-12-10' },
  { id: 'R-0002', kind: 'move', words: 'move bank line L2b3c4d (R150, 2026-12-12) from P-0475 to P-0470', bp: 'BP-0106', evidence: 'line R150, ref BP-0106, P-0470 slip 2026-12-12' },
  { id: 'R-0003', kind: 'undo', words: 'undo P-0473: the same money as P-0472', bp: 'BP-0108', took: 75, owes: [], evidence: 'same slip as P-0472, one bank line R75' }];
let sentFix = false;
const FIX_ACTIONS = {
  adminFixMoney: () => ({ ok: true, super: true, tools: [{ id: 'bankLines', group: 'bank', title: 'Bank lines on the wrong payment', fn: 'adminBankRepair', count: 3, ready: 3, bps: ['BP-0103', 'BP-0106', 'BP-0108'],
    line: 'Claude found 3 things to put right: 2 bank lines tied to the wrong payment, and 1 payment recorded twice.', ...(sentFix ? { waiting: 'F-0015' } : {}) }],
    clear: ['Support holds after a restore', 'Money out not in the ledger'], checks: [], check: { at: new Date().toISOString(), passed: 9, failed: 0, unchecked: 0 },
    waiting: sentFix ? [{ no: 'F-0015', kind: 'bankRepair', group: 'bank', mine: true }] : [] }),
  adminBankRepair: (d) => { if (d.dryRun) return { ok: true, dryRun: true, okRows: LINE_ROWS, hand: [], gone: [], later: 0, waiting: '' };
    sentFix = true; Object.assign(docs, FIX('F-0015', 'bankRepair', 'Bank lines: move and undo (checked again)', 'Move 2 bank lines: P-0471 to P-0468, P-0475 to P-0470. Undo 1 payment: P-0473 (the same money as P-0472)', d.reason)); return { ok: true, waiting: true, no: 'F-0015' }; },
  adminFixDecide: { ok: true, result: { moved: [{ from: 'P-0471', to: 'P-0468' }, { from: 'P-0475', to: 'P-0470' }], undone: [{ no: 'P-0473' }] } },
};
/** A payment undone by mistake as a double (made up): Lindiwe really paid R75 twice; the bank statement shows both. */
const RESTORE_DOCS = () => { const p = (no, more) => ({ [`${P}/payments/${no}`]: { no, bp: 'BP-0103', member: 'Lindiwe Zulu', items: ['L-0007'], amount: 75, paidOn: inDays(-6), method: 'EFT / app', from: 'Lindiwe Zulu', file: 'slips/x.jpg', receivedAt: at(-6), ...more } });
  return { ...LINE_DOCS(), ...NO_FIXES, [`${P}/fixes/F-0016`]: undefined, ...p('P-0460', { status: 'confirmed', decidedAt: at(-6), decidedBy: 'Admin Two' }),
    ...p('P-0461', { status: 'undone', undoneAt: at(-3), undoneBy: 'Admin Two', undoneReason: 'Same money as P-0460', undonePair: 'P-0460', undoOwes: [] }) }; };
const RESTORE_ACTIONS = {
  adminRestorePayment: (d) => { if (d.dryRun) return { dry: { no: 'P-0461', bp: 'BP-0103', amount: 75, pair: 'P-0460', receivedAt: Date.now() - 6 * 864e5, paidOn: inDays(-6), paid: [], byCredit: [], credit: 75, creditNow: 75, holds: [], proof: { words: 'the bank statement has two R75 lines, one for each payment' } } };
    Object.assign(docs, FIX('F-0016', 'restorePayment', 'Restore a payment undone by mistake', 'Restore P-0461 (R75, BP-0103): undone as the same money as P-0460', d.reason)); return { waiting: true, no: 'F-0016' }; },
  adminFixDecide: { ok: true, result: { restored: true, no: 'P-0461', paid: [], credit: 75, holds: [] } },
};
/** Undoing a double: sent to a different full admin (2.31.0), and then waiting in To do. */
const UNDO_ACTIONS = { adminUndoPayment: (d) => { if (d.dryRun) return { ok: true, no: d.no, bp: 'BP-0103', amount: 75, took: 75, credit: 0, owes: [] };
  Object.assign(docs, FIX('F-0017', 'undoPayment', 'Undo a confirmed payment', `Undo ${d.no} (R75)`, d.reason, 'owner@example.com')); return { waiting: true, no: 'F-0017' }; } };
/** Pay a family from the start (made up): R15,000 collected, 3 approvers, nothing filled in yet. The answers move the request along. */
const REQ6 = `${P}/requests/C-0006`;
const PAY_DOCS = () => { const { payout, ...r } = docs[REQ6]; return { ...NO_FIXES, [REQ6]: r, [P]: { ...docs[P], payoutApprovers: [...docs[P].payoutApprovers, { email: 'three@example.com', name: 'Admin Three' }] } }; };
const PAY_ACTIONS = {
  adminRoster: async (x) => { const r = await actions.adminRoster(x); if (x.op === 'calls' && r.calls && r.calls['L-0007']) r.calls['L-0007'] = { ...r.calls['L-0007'], collected: 200, open: false, openedMs: Date.now() - 8 * 864e5 }; return r; },
  adminPayoutPrepare: (d) => { docs[REQ6] = { ...docs[REQ6], payout: { version: 1, part: 1, final: true, amount: d.amount, paidTo: d.paidTo, account: d.account, preparedBy: ADMINS[me], preparedByEmail: me, preparedAt: at(0), approvals: [] } }; return { ok: true }; },
  adminPayoutApprove: () => { const x = docs[REQ6]; x.payout.approvals.push({ name: ADMINS[me], email: me, at: at(0), version: 1 }); return { ok: true, agreed: x.payout.approvals.length > 1 }; },
  adminPayoutPaid: (d) => { const { payout: y, ...x } = docs[REQ6]; docs[REQ6] = { ...x, parts: [{ n: 1, amount: y.amount, final: true, paidAt: at(0), paidBy: ADMINS[me], bankRef: d.bankRef }], status: 'paid', paidAmount: y.amount, paidAt: at(0) }; return { ok: true, part: 1, final: true, held: 0, rest: 0 }; },
};
/* ---- 23 Dec 2026: approve a death, names that differ, leaving and coming back, the main member dies (made up; one block) ---- */
/** A made-up death certificate, as a picture (what "View death certificate" opens). */
const certPic = (surname, names, id, day) => ({ ok: true, url: 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="340" height="400" font-family="sans-serif"><rect width="340" height="400" fill="#f3efe2"/><rect x="10" y="10" width="320" height="380" fill="none" stroke="#7a8a6a" stroke-width="3"/>
  <text x="170" y="50" font-size="20" font-weight="700" text-anchor="middle">DEATH CERTIFICATE</text><text x="170" y="72" font-size="13" text-anchor="middle">Made up for this video</text>
  ${[['Surname', surname], ['First names', names], ['ID number', id], ['Date of death', day], ['Certificate no.', 'A7654321']].map(([k, v], i) => `<text x="28" y="${118 + i * 56}" font-size="13" fill="#555">${k}</text><text x="28" y="${140 + i * 56}" font-size="19" font-weight="700">${v}</text>`).join('')}</svg>`) });
const WAIT_ON = () => ({ [P]: { ...docs[P], waitFrom: '2026-11-30' } });
const NO_REQS = { [`${P}/requests/C-0007`]: undefined, [`${P}/requests/C-0009`]: undefined, [`${P}/requests/C-0012`]: undefined };
const CALM = { adminAlerts: { same: [], onward: [], certs: { months: 12, due: 0 } } }; // nothing else under Support requests
const DEMO_ID = '8001015009087'; // the example ID number the tests use, nobody's own
const REQ21 = `${P}/requests/C-0021`;
/** Admin Two reported this death for the member (all checks right), so the Owner approves it. */
const DEATH_DOCS = () => ({ ...NO_REQS, ...WAIT_ON(), [`${P}/calls/L-0007`]: { ...docs[`${P}/calls/L-0007`], open: false, status: 'closed', closedAt: at(-6) }, [`${P}/calls/L-0008`]: undefined, [REQ21]: { no: 'C-0021', bp: 'BP-0104', member: 'Jabu Nkosi', personId: 'f1', person: 'Florence Sample', role: 'dependent', relationship: 'Parent', dateOfDeath: inDays(-3),
  claimant: 'Jabu Nkosi', claimantCell: '0721234563', loginCell: '0721234563', status: 'pending', checks: '', file: 'certs/x.jpg', receivedAt: at(-1), keyedBy: 'Admin: Admin Two', keyedByEmail: 'two@example.com',
  passed: 'On the family list since 2026-11-20; Died after the group went live (2026-11-23); Member fully active since 2026-11-21 (joining fee confirmed); Reported 2 days after the death',
  robotRead: { names: 'FLORENCE NOMSA', surname: 'SAMPLE', certNo: 'A7654321', dateOfDeath: inDays(-3), confidence: 'high', idLast4: '9087', idPep: 'made-up' }, nameCheck: { result: 'match' } } });
const DEATH_ACTIONS = { ...CALM,
  adminFileLink: () => certPic('SAMPLE', 'FLORENCE NOMSA', DEMO_ID, inDays(-3)),
  adminUpdateRequest: (d) => {
    docs[REQ21] = { ...docs[REQ21], status: d.status, phoned: true, approvedBy: ADMINS[me], callId: 'L-0008', certNo: d.certNo };
    docs[`${P}/calls/L-0008`] = { id: 'L-0008', requestNo: 'C-0021', person: 'Florence Sample', bp: 'BP-0104', member: 'Jabu Nkosi', main: false, dateOfDeath: inDays(-3), amount: 75, open: true, status: 'open', openedAt: at(0), due: at(5) };
    return { ok: true, callId: 'L-0008' }; },
};
/** Two requests on a name hold: for one the family sends the right certificate, for the other the names really differ. */
const libRules = () => import('../../supabase/functions/api/lib/rules.js');
const heldReq = (no, bp, member, person, relationship, cell, certSurname, certNames, diff) => { const why = `Name does not match. List: ${person}. Certificate: ${certSurname}, ${certNames}. The surname matches; no first name matches.`;
  return { [`${P}/requests/${no}`]: { no, bp, member, person, relationship, role: 'dependent', dateOfDeath: inDays(-4), claimant: member, claimantCell: cell, status: 'pending', checks: '', file: 'certs/x.jpg', receivedAt: at(-1), phoneOpen: true, phoneFamily: { kind: 'hold', at: at(-1) },
    robotRead: { names: certNames, surname: certSurname, certNo: 'A7654321', dateOfDeath: inDays(-4), confidence: 'high' }, nameCheck: { result: 'mismatch', text: why, list: person, surname: certSurname, names: certNames, surnameMatches: true, firstMatches: 0, confidence: 'high', by: 'robot' },
    nameHold: { list: person, certSurname, certNames, result: 'mismatch', why, diff, by: 'System (name check)', at: at(-1) } } }; };
const NAME_DOCS = () => ({ ...NO_REQS, ...WAIT_ON(), ...heldReq('C-0022', 'BP-0104', 'Jabu Nkosi', 'Florence Sample', 'Parent', '0721234563', 'SAMPLE', 'ZODWA MARIA', 'first'), ...heldReq('C-0023', 'BP-0106', 'Bongani Mthembu', 'Themba Sample', 'Sibling', '0721234565', 'SAMPLE', 'PETER JOHN', 'first') });
const NAME_ACTIONS = { ...CALM,
  adminFileLink: () => certPic('SAMPLE', 'ZODWA MARIA', '-', inDays(-4)),
  adminNameHold: async (d) => { const k = `${P}/requests/${d.no}`, r = docs[k], who = { name: ADMINS[me], email: me };
    if (d.action === 'call') { docs[k] = { ...r, ...(await libRules()).phoneCallUpdate(r, who, d.answer, at(0)) }; return { ok: true, answer: d.answer, open: false }; }
    if (d.action === 'reject') { docs[k] = { ...r, nameHold: { ...r.nameHold, rejectAsk: { by: who.name, byEmail: me, at: at(0), certSurname: d.certSurname, certNames: d.certNames, why: r.nameHold.why, diff: 'first', reason: d.reason } } }; return { ok: true, asked: true }; }
    return { ok: true }; },
  adminReplaceCert: async (d) => { const k = `${P}/requests/${d.no}`, r = docs[k], R = await libRules();
    docs[k] = { ...r, ...R.certReplaceUpdate(r, R.certNameCheck(r.person, { surname: d.certSurname, names: d.certNames }), { name: ADMINS[me], email: me }, { path: 'certs/new.jpg', certHash: 'h', reason: d.reason, at: at(0) }) };
    return { ok: true, fits: true, held: false, same: [], text: `New certificate saved on ${d.no}. The names match the family list, so the name hold is cleared. A different full admin gives the final approval.` }; },
};
/** Leaving and coming back: Lindiwe leaves, then asks to come back; Zanele was marked as left by mistake. */
const LEFT_A = `${P}/members/BP-0103`, LEFT_B = `${P}/members/BP-0109`;
const LEFT_DOCS = () => ({ ...NO_REQS, ...WAIT_ON(), ...NO_FIXES, [`${P}/fixes/F-0018`]: undefined, [LEFT_A]: { ...docs[LEFT_A], credit: 75, joinedAt: at(-50), calls: { 'L-0007': { status: 'paid' } }, family: docs[LEFT_A].family.map((p) => ({ ...p, addedAt: at(-50) })) },
  [LEFT_B]: { ...docs[LEFT_B], calls: { 'L-0007': { status: 'paid' } }, status: 'left', leftAt: at(-2), leftReason: 'The member asked to leave' } });
const LEFT_ACTIONS = { ...CALM,
  adminOwed: ({ bp }) => { const m = docs[`${P}/members/${bp}`], a = Object.entries(m.arrears || {}); return { bp, name: `${m.name} ${m.surname}`, status: m.status, owed: a.map(([no, x]) => ({ no, label: `Bereavement contribution for the late ${x.person}`, amount: 75, full: 75, part: 0 })), credit: Number(m.credit || 0), room: 450, advanceRoom: 6, levy: 75, regFee: 65, waiting: [] }; },
  adminMember: ({ op, data }) => { const m = docs[LEFT_A];
    if (op === 'left') { docs[LEFT_A] = { ...m, status: 'left', leftAt: at(0), leftReason: data.reason }; return { ok: true }; }
    const { leftAt, leftReason, ...r } = m;
    docs[LEFT_A] = { ...r, status: 'active', rejoinedAt: at(0), pastLeaving: [{ leftAt, reason: leftReason, backAt: at(0), backBy: ADMINS[me], backReason: data.reason, familyWaits: true }], family: m.family.map((p) => ({ ...p, backAt: at(0) })),
      arrears: { 'L-0008': { amount: 75, person: 'Bongani Sample', openedAt: at(-18), due: at(-13), closedAt: at(-9), whileAway: true } }, onHold: { since: at(0), callId: 'L-0008' } };
    return { ok: true, from: inDays(30), owes: [{ id: 'L-0008', amount: 75 }] }; },
  adminLeftUndo: (d) => { Object.assign(docs, FIX('F-0018', 'leftUndo', 'Marked as left by mistake', `${d.bp}: marked as left on ${inDays(-2)} by mistake, so it counts as if they never left`, d.reason, me));
    docs[`${P}/fixes/F-0018`] = { ...docs[`${P}/fixes/F-0018`], bp: d.bp, data: { bp: d.bp, name: 'Zanele Cele', was: 'The member asked to leave', why: d.reason } };
    return { ok: true, waiting: true, no: 'F-0018', note: 'Sent to a second admin: a different full admin approves it in To do, Needs your approval (F-0018). Nothing has changed yet.' }; },
  adminFixDecide: () => { const { leftAt, leftReason, ...m } = docs[LEFT_B]; docs[LEFT_B] = { ...m, status: 'active' }; delete docs[`${P}/fixes/F-0018`]; return { ok: true, result: { ok: true, bp: 'BP-0109', missed: [] } }; },
};
/** The main member died (Mavis, C-0006, approved and its contribution open); Thabo is the next of kin on the family list. */
const KIN = `${P}/members/BP-0107`, KIN_DAY = '2026-11-22';
const KIN_DOCS = () => ({ ...NO_REQS, ...WAIT_ON(), ...NO_FIXES, [`${P}/fixes/F-0019`]: undefined, [KIN]: { ...docs[KIN], name: 'Mavis', surname: 'Ndlovu', joinedAt: at(-55), mainDeceasedAt: KIN_DAY, mainRequestNo: 'C-0006', calls: { 'L-0007': { status: 'paid' } },
  family: [['f0', 'Thabo Ndlovu', 'next-of-kin', 'Child', '0721234599'], ['f1', 'Nomsa Ndlovu', 'dependent', 'Child', ''], ['f2', 'Ayanda Ndlovu', 'dependent', 'Grandchild', '']].map(([id, name, role, relationship, cell]) => ({ id, name, role, relationship, cell, addedAt: at(-55), keyedBy: 'Member' })) } });
const KIN_ACTIONS = { ...CALM,
  adminTodoMore: () => { const m = docs[KIN]; return { payerLinks: [], payerTidy: {}, extra: [], remind: [], holds: [], kin: m.mainDeceasedAt ? [{ bp: 'BP-0107', name: 'Mavis Ndlovu', died: KIN_DAY, no: 'C-0006' }] : [{ bp: 'BP-0107', name: 'Thabo Ndlovu', signIn: true }] }; },
  adminOwed: { bp: 'BP-0107', name: 'Thabo Ndlovu', status: 'active', owed: [], credit: 0, room: 450, advanceRoom: 6, levy: 75, regFee: 65, waiting: [] },
  adminKin: (d) => { const asked = docs[`${P}/fixes/F-0019`] ? 'F-0019' : '';
    if (d.op === 'see') return { blocks: [], kin: { id: 'f0', name: 'Thabo Ndlovu', relationship: 'Child', cell: '0721234599' }, wasAdmin: false, asked };
    Object.assign(docs, FIX('F-0019', 'kinTakeover', 'The next of kin takes over', 'BP-0107: the next of kin becomes the main member, after C-0006', d.reason, me));
    docs[`${P}/fixes/F-0019`] = { ...docs[`${P}/fixes/F-0019`], bp: 'BP-0107', data: { bp: 'BP-0107', name: 'Thabo Ndlovu', late: 'Mavis Ndlovu' } };
    return { ok: true, waiting: true, no: 'F-0019', note: 'Sent to a second admin: a different full admin approves it in To do, Needs your approval (F-0019). Nothing has changed yet.' }; },
  adminFixDecide: () => { const { mainDeceasedAt, mainRequestNo, popia, rules, ...m } = docs[KIN], kin = m.family[0];
    docs[KIN] = { ...m, name: 'Thabo', cell: kin.cell, mainSince: kin.addedAt, family: m.family.slice(1), pastMain: [{ name: 'Mavis', surname: 'Ndlovu', mainDeceasedAt, mainRequestNo, kin, at: at(0), by: ADMINS[me] }] };
    delete docs[`${P}/fixes/F-0019`]; return { ok: true, result: { ok: true, bp: 'BP-0107', kin: 'done' } }; },
  adminMember: { wa: 'https://wa.me/27721234599?text=Sign-in', invite: 'https://wa.me/27721234599?text=Sign-in', link: 'https://example.com', text: 'Sign-in link' },
};
/** One request's fold on To do > Support requests, opened when it is not open yet (the page remembers what was open). */
const REQ = (no) => `#todolist [data-fold="r:${no}"]`;
const openReq = async (d, no, home) => { if (home) await d.tap('#todorows [data-tab="requests"]'); if (!(await d.pg.$(`${REQ(no)}[open]`))) await d.tap(`${REQ(no)} > summary`); };
/** The steps happen while Leah says them, so the video stays short. */
const during = (d, text, hold, steps) => Promise.all([d.say(text, hold), d.wait(500).then(steps)]);
/** 2.92.0: what needs a second admin is on To do > Approvals. Opens it, and the change this video asked for. */
const inApprovals = async (d) => { await d.tap('#app [data-go="inbox"]'); await d.wait(600); await d.tap('#ap [data-apopen^="fix:"]'); await d.see('#ap .apline:has(.apev .card)'); };
/** Open a member's page from Find. */
const openMember = async (d, bp) => { await d.tap('#botnav [data-nav="find"]'); await d.type('#fq', bp.slice(-3)); await d.wait(700); await d.tap(`#app [data-bp="${bp}"], #app button:has-text("${bp}")`); await d.wait(700); };
const FOUR = {
  'a-death': { title: 'Approve a death report', me: 'two@example.com', docs: DEATH_DOCS, actions: DEATH_ACTIONS, run: async (d) => {
    const c = REQ('C-0021');
    await d.scroll('#todorows [data-tab="requests"]'); await during(d, 'A death was reported. In To do, tap Support requests, and open it.', 2600, async () => { await d.wait(1500); await openReq(d, 'C-0021', true); });
    await d.scroll('#todolist .lockln'); await d.say('Did you report this death for the member? Then a different full admin approves it.', 3200);
    await d.as('owner@example.com'); await openReq(d, 'C-0021', true); await d.see(`${c} .checks`);
    await d.say('Read the review lines. Green is fine. Red needs two different full admins, or can never be approved.', 4000);
    await d.tap(`${c} button:has-text("View death certificate")`); await d.wait(500); await d.low(true);
    await d.say('Check the names, the ID number, the certificate number and the date of death.', 3000); await d.tap('[data-lbclose]'); await d.low(false);
    await d.scroll(`${c} [id^="phl"]`); await during(d, 'Phone the member, and be kind. Then tick the box.', 2200, async () => { await d.wait(2000); await d.tap(`${c} [id^="phl"]`); });
    await during(d, 'A passport number, or no ID number? Two different full admins always approve it.', 3200, async () => { await d.pick(`${c} [data-idkind]`, 'other'); await d.see(`${c} label[for^="ik"]`); });
    await d.pick(`${c} [data-idkind]`, 'id'); await d.see(`${c} label[for^="ik"]`); await during(d, 'This one has an ID number. Type all 13 digits.', 2200, async () => { await d.wait(1500); await d.type(`${c} [data-idcheck]`, DEMO_ID); });
    await d.see(`${c} .robotid`); await d.say('Check what Claude filled in too.', 2000);
    await d.scroll(`${c} [data-reqgo][data-to="approved"]`); await d.say('All right? Tap Approve this request, twice.', 2000); await d.twice(`${c} [data-reqgo][data-to="approved"]`); await d.wait(900);
    await during(d, 'Members have 5 days to pay R75, or it waits its turn. Once it is open, share it from Money.', 4000, async () => { await d.wait(3500); await d.tap('.mcall > summary'); await d.tap('.mcall .ccmore > summary'); await d.scroll('.ccmore a.btn.wa'); });
    await d.end('Never approve a request for your own family.');
  } },
  'a-names': { title: 'Names on the certificate do not match', docs: NAME_DOCS, actions: NAME_ACTIONS, run: async (d) => {
    await during(d, 'Names do not match? The request is on hold.', 2600, async () => { await d.tap('#todorows [data-tab="requests"]'); await d.wait(1200); await openReq(d, 'C-0022'); });
    await d.see('#todolist .namehold'); await d.say('The surname and at least one first name must be the same.', 2600);
    await d.see('#todolist .say'); await d.say('Phone or WhatsApp gently. Ask if the wrong certificate was sent, and promise nothing.', 3600);
    await d.scroll('[data-ans="new-cert"]'); await during(d, 'Tap what they said. Here, a new certificate is coming.', 2400, async () => { await d.wait(2500); await d.tap('[data-ans="new-cert"]'); });
    const a = REQ('C-0022'), b = REQ('C-0023');
    await during(d, 'Add it, type the names as printed, say why, and save.', 2600, async () => { await d.file(`${a} input[type="file"]`, 'certificate.pdf'); await d.pg.fill(`${a} input[id^="rcs"]`, 'Sample'); await d.type(`${a} input[id^="rcn"]`, 'Florence Nomsa'); await d.pick(`${a} [id^="rcr"][id$="-w"]`, 'The right one was sent on WhatsApp'); await d.scroll(`${a} [data-rcsave]`); }); await d.tap(`${a} [data-rcsave]`); await d.wait(1200);
    await openReq(d, 'C-0022'); await d.scroll(`${a} .certhist`); await d.say('The names match, so the hold is gone. A different full admin gives the final approval.', 3400);
    await d.pg.evaluate(() => document.querySelectorAll('#pops .pop').forEach((n) => { n.style.display = 'none'; })); await d.tap(`${a} > summary`); await openReq(d, 'C-0023');
    const mis = `${b} .nhopt > summary:has-text("Claude misread it")`;
    await d.scroll(mis); await during(d, 'Did Claude misread it? Open that, and type the names as printed.', 2800, async () => { await d.wait(1200); await d.tap(mis); await d.scroll(`${b} [data-nhmisread]`); });
    await d.scroll(`${b} [data-ans="differ"]`); await during(d, 'The names really differ? Tap that, and ask to reject.', 3000, async () => { await d.wait(2200); await d.tap(`${b} [data-ans="differ"]`); await d.wait(700); await d.scroll(`${b} [data-nhreject]`); });
    await d.tap(`${b} [data-nhreject]`); await d.wait(900);
    await d.as('two@example.com'); await openReq(d, 'C-0023', true); await d.see('#todolist .nhask');
    await d.say('Only two different full admins can reject it for the names. Look at the certificate first.', 3400);
    await d.scroll('[data-nhdisagree]'); await during(d, 'Not sure? Tap I don\'t agree, and say why. The hold stays.', 2600, async () => { await d.wait(1200); await d.tap('[data-nhdisagree]'); });
    await d.end('If it is rejected, phone the family kindly. They can report again with the right certificate.');
  } },
  'a-left': { title: 'A member leaves or comes back', docs: LEFT_DOCS, actions: LEFT_ACTIONS, run: async (d) => {
    const fold = async (h) => { await d.tap('#mt-more'); await d.tap(`#mp-more summary:has(h2:text-is("${h}"))`); await d.see(`#mp-more summary:has(h2:text-is("${h}"))`); }; // 2.124.0: the More tab
    await during(d, 'A member wants to leave? On their page: the More tab, then Mark as Left.', 2800, async () => { await openMember(d, 'BP-0103'); await fold('Mark as Left'); });
    await during(d, 'Choose why. Their whole family stops being supported.', 2800, () => d.pick('#lf-r-w', 'The member asked to leave')); await d.twice('#lf-go'); await d.wait(500);
    await d.see('h2:text-is("Give Back Credit")'); await d.say('Money paid ahead? Give it back on their page.', 2400);
    docs[LEFT_A] = { ...docs[LEFT_A], credit: 0, leftAt: at(-25) };
    await during(d, 'Later they ask to come back? On their page: the More tab, then Bring Back.', 2800, async () => { await openMember(d, 'BP-0103'); await fold('Bring Back'); });
    await d.say('They owe what they missed. Once it is all paid and checked, their hold ends after the 72 hours.', 4400);
    await d.say('The whole family also waits three months again. A death while they had left is never supported.', 3400);
    await d.pick('#bk-r-w', 'Asked to come back and will pay what was missed'); await d.twice('#bk-go'); await d.wait(900); await d.tap('#mt-fam'); await d.see('#famrows'); await d.wait(700);
    await during(d, 'Was it our mistake? Use Marked as Left by Mistake, also when Bring Back was already used.', 3600, async () => { await openMember(d, 'BP-0109'); await fold('Marked as Left by Mistake?'); });
    await during(d, 'Say what went wrong, and ask.', 2000, async () => { await d.pick('#lu-r-w', 'The wrong member was marked'); await d.scroll('#lu-go'); }); await d.tap('#lu-go'); await d.wait(700);
    await d.as('two@example.com'); await inApprovals(d); await d.say('A different full admin opens it in To do, Approvals. Then they tap Approve twice.', 3200);
    await d.twice('[data-fix][data-ok="1"]'); await d.wait(700);
    await d.end('It counts as if they never left. What they owed stays owed, with 5 days for what the mistake stopped them paying.');
  } },
  'a-kin': { title: 'When the main member dies', docs: KIN_DOCS, actions: KIN_ACTIONS, run: async (d) => {
    await d.tap('#todorows [data-tab="requests"]'); await d.scroll('#todopost [data-bp="BP-0107"]'); await d.say('A main member has died, and the death is approved. To do shows it here.', 3000);
    await d.tap('#todopost [data-bp="BP-0107"]'); await d.wait(900); await d.see('#app .card'); await d.say('The next of kin can take over once the contribution for the death has opened. First speak to the family, and say you are sorry.', 4600);
    await d.scroll('#kin-ok'); await during(d, 'Do they agree, and are they 18 or older? Tick the box, and say why.', 2800, async () => { await d.wait(1800); await d.tap('#kin-ok'); await d.pick('#kin-r-w', 'The family agreed on this person'); });
    await d.scroll('#kin-go'); await d.say('The BP number, the dates and the money stay the same. There is no new R65. The new main member\'s name leaves the family list.', 4600); await d.tap('#kin-go'); await d.wait(700);
    await d.as('two@example.com'); await inApprovals(d); await d.say('A different full admin opens it in To do, Approvals. Then they tap Approve twice.', 3200);
    await d.twice('[data-fix][data-ok="1"]'); await d.wait(900); await d.as('owner@example.com');
    await d.tap('#todorows [data-tab="requests"]'); await d.scroll('#todopost [data-bp="BP-0107"]'); await during(d, 'Now open the page of the new main member.', 2000, async () => { await d.wait(1200); await d.tap('#todopost [data-bp="BP-0107"]'); });
    await d.scroll('#kin-link'); await d.say('Tap Send Sign-in Link, twice. They choose their own secret code.', 2800); await d.twice('#kin-link'); await d.wait(600); await d.scroll('#kin-out .btn');
    await d.say('The old secret code no longer works.', 2000);
    await d.end('Last, ask how each person is related to the new main member, and who is the next of kin now.');
  } },
};
const ADMIN = {
  'a-holds': { title: 'Members on hold: talk to them', docs: () => { agreed = []; return {}; }, actions: HOLDS, run: async (d) => {
    await d.scroll('#todorows [data-tab="talk"]'); await d.say('To do: tap Talk to them today. Members on hold show here from the first day, unless a payment is waiting to be checked or there was a recent death.', 5600); await d.tap('#todorows [data-tab="talk"]');
    await d.see('[data-fold="h:leave"]'); await d.say('Want to leave: phone them once. They have 7 days to change their mind.', 2800);
    await d.see('[data-fold="h:help"]'); await d.say('Asked for help: tap WhatsApp them. The message is ready.', 2600);
    await d.see('[data-fold="h:passed"]'); await d.say('Their day has passed: send one kind reminder. There is no fine.', 2800);
    await d.see('[data-fold="h:silent"]'); await d.say('No choice yet: contact each one privately.', 2400);
    await d.see('label[for="hold-q"]'); await d.type('#hold-q', 'Zanele'); await d.say('Type a name to find someone in the list.', 2200);
    await d.tap('[data-hq*="zanele"] summary'); await d.see('[data-hq*="zanele"]'); await d.say('Contacted means an admin already sent them a WhatsApp or phoned them.', 3000);
    await d.tap('#hd-BP-0220 >> xpath=../summary'); await d.pg.fill('#hd-BP-0220', inDays(12)); await d.say('Agree on a day, at most 28 days away. Then tap Save the day.', 2800);
    await d.pg.fill('#hold-q', ''); await d.tap('[data-hagree="BP-0220"]'); await d.wait(600);
    await d.see('[data-fold="h:stay"]'); await d.tap('[data-fold="h:stay"] > summary'); await d.see('[data-fold="h:stay"]');
    await d.say('A wrong day? Tap Change the day, under Promised a day.', 2600);
    await d.end('Their support stays on hold until everything late is paid and checked. Never post this list in a group.');
  } },
  'a-line': { title: 'One contribution at a time', docs: LINE_DOCS, actions: LINE_ACTIONS, run: async (d) => {
    await d.say('Approve each death as before. The app now asks members for one new contribution at a time.', 3400); await d.tap('#botnav [data-nav="calls"]');
    await d.say('Money shows the contribution members are paying now.', 2600);
    await d.scroll('#inline'); await d.say('Next in line shows who is waiting, and about when each contribution opens.', 3400);
    await d.top(); await d.tap('#app [data-go="topay"]'); await d.tap('#app summary:has-text("C-0013")');
    await d.say('An approved request says it waits its turn. There is nothing to pay the family from yet.', 3400);
    await d.say('It opens by itself when the one before it has had its 5 days. You do not have to open the app.', 3600);
    await d.tap('#botnav [data-nav="calls"]'); await d.tap('#app .mcall > summary'); await d.tap('#app .mcall summary:has-text("More")');
    await d.end('When it opens, share it with the group from Money, under More.');
  } },
  'a-boost': { title: 'Help to finish a family', docs: () => { boosted = 0; return { [P]: { ...docs[P], boost: { on: true } } }; }, actions: BOOST_ADMIN, run: async (d) => {
    await d.say('When a contribution has ended below R15,000, members can be asked to help finish.', 4000);
    await d.tap('#botnav [data-nav="calls"]'); await d.tap('#app [data-go="topay"]'); await d.tap('#app summary:has-text("C-0006")');
    await d.scroll('.ppboost'); await d.say('Open the approved request. Under Pay the family, tap Check help to finish.', 3600);
    await d.say('No payment to this family may be filled in and waiting when you start.', 3400);
    await d.tap('[data-pboost][data-op="check"]'); await d.scroll('.ppboost');
    await d.say('The app works out the amount: what is missing, shared by active members not on hold, rounded up to R5, at most R30.', 5000);
    await d.say('It is each member\'s choice, never owed, and never a hold. Once per death. Tap Start help to finish, then tap again.', 5000);
    await d.tap('[data-pboost][data-op="start"]'); await d.tap('[data-pboost][data-op="start"]'); await d.wait(600);
    await d.scroll('.ppboost');
    await d.say('Members see it on Home and Pay for 7 days, or until the family can receive R15,000.', 4000);
    await d.say('The family\'s last payment waits until help closes. Then two approvers, as usual.', 2800);
    await d.end('Late contributions go to the family first, until it has R15,000 or its last payment. After that they go back to the helpers, up to what they gave.');
  } },
  'a-payment': { title: 'Check a payment', run: async (d) => {
    await d.say('To do is the first screen. Next thing to do: tap the big button.', 2600); await d.tap('#todorows [data-tab="payments"]');
    await d.say('Payments seen on the bank statement say so. Confirm them in one go here.', 3400);
    await d.say('Look Carefully is first: these have a warning. Tap a payment to open it.', 3200); await d.tap('.payrow'); await d.wait(700);
    await d.say('Look at the slip, and at what the app and the slip say. Tap the slip to see it large.', 3600);
    await d.say('A yellow box is a warning. Read it before you decide.', 2600);
    await d.scroll('.card.pay .pact'); await d.say('Right: slide to confirm. Wrong: tap Reject This Payment, lower down.', 2800); await d.tap('#app .back'); await d.wait(500);
    await d.scroll('#todonext'); await d.say('At the end, this button opens the next list.');
    await d.end('Confirmed payments go into the money ledger by themselves.');
  } },
  'a-cash': { title: 'Record a payment', run: async (d) => {
    await d.say('Tap Money on the bottom bar.'); await d.tap('#botnav [data-nav="calls"]');
    await d.scroll('#app [data-go="quick"]'); await d.say('Tap Record a payment.'); await d.tap('#app [data-go="quick"]');
    await d.scroll('#qk-q'); await d.say('Find the member by BP number or name.'); await d.type('#qk-q', '101'); await d.tap('[data-qk]');
    await d.say('The app shows what they owe. Tap an amount, or type what they paid.', 3000); await d.tap('.qbtns .mini >> nth=1');
    await d.down(220); await d.say('These lines show where the money goes: joining fee first, then the oldest contribution. Extra is kept for later.', 4200);
    await d.down(260); await d.say('Choose how they paid, and add the proof they sent.', 2800);
    await d.down(300); await d.say('Someone else paid for them? Type that name too.', 2400);
    await d.say('Save. A different admin then confirms it.', 2400);
    await d.scroll('text="Change what it\'s for"'); await d.end('Only use "Change what it\'s for" when the member asked for something else.');
  } },
  'a-slip': { title: 'Record a proof from WhatsApp', startUrl: '/demo/chat.html', run: async (d) => {
    await d.say('A member sends you their proof of payment on WhatsApp.', 3000);
    await d.say('Tap the picture to open it.'); await d.tap('#slip');
    await d.say('Tap Share.'); await d.tap('#share');
    await d.say('Choose Admin, our admin app. On Android, add the admin app to your home screen first, so it shows here.', 4400); await d.tap('#adminapp');
    await d.pg.waitForSelector('#qk-slip', { timeout: 15000 });
    await d.say('The app opens Record a payment with the slip, and reads it on this phone.', 3600);
    await d.pg.waitForSelector('#qk-x', { timeout: 90000 });
    await d.scroll('.qk-sug'); await d.say('It reads the amount, date and name, and asks: is this the same person?', 3800);
    await d.tap('[data-qkyes]');
    await d.scroll('.rec-seen'); await d.say('Yes fills in the form. Check the amount and date against the picture.', 3600);
    await d.scroll('#qk-x'); await d.say('Not them? Search for the member. Not our payment? Skip this slip, at the end.', 3800);
    await d.scroll('#qk-form .btn'); await d.end('Save. A different admin then confirms it. On an iPhone or a computer: Money, Record a payment, then choose the slip.');
  } },
  // For phones where Admin is not in WhatsApp's Share list (Samsung Internet, Huawei): save the slip, then choose it in the app.
  'a-slip-save': { title: 'Record a proof on Samsung or Huawei', startUrl: '/demo/chat.html', run: async (d) => {
    await d.say('On some Samsung and Huawei phones, Admin is not in WhatsApp\'s Share list. Save the slip instead.', 4400);
    await d.say('Tap the picture to open it.'); await d.tap('#slip');
    await d.say('Tap the three dots at the top.'); await d.tap('#more');
    await d.say('Tap Save. The slip goes to your Gallery.', 2600); await d.tap('#save');
    await d.pg.goto(`${BASE}/admin/index.html`); await d.pg.waitForTimeout(1500);
    await d.say('Now open the Admin app. Tap Money, then Record a payment.', 3000);
    await d.tap('#botnav [data-nav="calls"]'); await d.tap('#app [data-go="quick"]');
    await d.scroll('#qk-f'); await d.say('Tap Choose file, and pick the slip from your Gallery.', 3200);
    const el = d.pg.locator('#qk-f'), b = await el.boundingBox();
    if (b) await d.pg.evaluate(([x, y]) => window.__ring(x, y), [b.x + 50, b.y + b.height / 2]);
    const [chooser] = await Promise.all([d.pg.waitForEvent('filechooser'), el.click()]);
    await chooser.setFiles(path.join(__dirname, '..', 'screens', 'slip.png'));
    await d.say('The app reads the slip on this phone.', 2400);
    await d.pg.waitForSelector('#qk-x', { timeout: 90000 });
    await d.scroll('.qk-sug'); await d.say('It finds the amount, date and name, and asks: is this the same person?', 3800);
    await d.tap('[data-qkyes]');
    await d.scroll('.rec-seen'); await d.say('Yes fills in the form. Check it against the picture, then save.', 3400);
    await d.end('Tip: open the admin site in Chrome, tap the three dots, then Install app. On most phones Admin then shows in the Share list. If it does not, keep saving the slip.');
  } },
  // A made-up statement, read by a stand-in for the PDF reader (as in tests/screens/nav.cjs), against the made-up app figures.
  'a-bank': { title: 'Choose the bank statement', init: statementReader, run: async (d) => {
    await d.say('Tap Money, then Bank and app.'); await d.tap('#botnav [data-nav="calls"]');
    await d.tap('#app [data-go="bankgap"]');
    await d.say('Choose the statement (the PDF or the CSV file) from Capitec. It is read on this phone.', 3200);
    await d.tap('label[for="bg-f"]', { files: '#bg-f' }); await d.wait(900);
    await d.see('.bghead'); await d.say('Every line is kept. Do next shows what to do, the largest first.', 5000);
    await d.tap('#mc-fold > summary'); await d.scroll('#mc-out >> text=/Everything received/'); await d.say('Under the list, Totals and Excel: joining fees and contributions, the bank against the app.', 4600);
    await d.scroll('#mc-csv'); await d.say('Download the work list: every line of the statement, for Excel.', 3400);
    const who = 'details.bxnext:has(summary:has-text("Find who paid"))';
    await d.scroll(who); await d.say('Not clear who paid? Do next says Find who paid. Tap the line.', 3000); await d.tap(`${who} > summary`); await d.see(who);
    await d.say('Look at the reference and the slips, or ask. When you know who it is, tap Record.', 3400);
    await d.tap(`${who} [data-bgrec]`); await d.wait(600);
    await d.end('Choose the member and save. A different admin confirms it. Not known yet? Park it with a note.');
  } },
  // 2.56.0: Bank vs app, on a made-up statement worked out by the server's own code (fixture.cjs adminBankGap).
  'a-bankgap': { title: 'Bank and app: fix the gap', run: async (d) => {
    await d.say('Tap Money, then Bank and app.'); await d.tap('#botnav [data-nav="calls"]'); await d.tap('#app [data-go="bankgap"]');
    await d.see('.bghead'); await d.say('At the top: what the bank has more, and what the app has more. Each side must be R50 or less.', 3600);
    await d.see('label[for="bg-f"]'); await d.say('The statement can be the PDF, or the CSV file from the Capitec app.', 3400); // 2.59.0
    // 2.106.0: Do next first, then the same lines by kind.
    await d.scroll('#bg-next'); await d.say('Do next: the largest first. Tap a row to see who it most likely is, what your tap does, and its buttons.', 4200);
    await d.tap('[data-bxview="kind"]'); await d.scroll('[data-bxsec="match"]'); await d.say('Or tap By kind, to do several of the same kind at once.', 3000);
    await d.tap('[data-bxsec="match"] > summary'); await d.scroll('[data-bggrp="certain"] [data-bgmain="tienow"]'); await d.say('Lines the app is sure about: tap Tie now. A tie is only a note. No money moves.', 4000);
    await d.tap('[data-bggrp="certain"] [data-bgmain="tienow"]'); await d.wait(1200);
    // 2.59.0 (R3): where the likely ties come from.
    await d.tap('.bgtiebox:has([data-bgforget]) summary'); await d.scroll('[data-bgforget]');
    await d.say('Likely ties can come from a member\'s cellphone number, a payer the app learned from your ties, or Claude. Wrong payer? Forget it.', 5200);
    await d.scroll('#bg-tieall'); await d.say('Check each tick against the statement. Then tap the Tie button.', 3600);
    await d.tap('#bg-tieall'); await d.pg.waitForSelector('#ask-ok'); await d.say('A different full admin approves them all in one tap.', 2800); await d.tap('#ask-ok'); await d.wait(900);
    await d.tap('[data-bxsec="who"] > summary'); await d.tap('[data-bggrp="unrecorded"] .bxd > summary'); await d.scroll('[data-bggrp="unrecorded"] [data-bgrec]'); await d.say('Money a member paid that is not in the app: tap Record. A different admin confirms it.', 4200);
    // 2.58.0 (R2): the fixes inside the groups.
    await d.tap('[data-bggrp="unrecorded"] [data-bgtick]'); await d.tap('[data-bgticked="unrecorded"]'); await d.pg.waitForSelector('#ask');
    await d.say('Or tick lines, then Record the ticked lines. One line for several members? Split it. The amounts must add up to the bank line.', 5200);
    await d.tap('input[name="bg-one"][value="split"]'); await d.tap('#ask-ok'); await d.pg.waitForSelector('#bs-rows'); await d.say('Each member gets a payment for their share, for a different admin to confirm.', 3600); await d.tap('#ask-no');
    await d.tap('[data-bggrp="unknown"] .bxd > summary'); await d.scroll('[data-bggrp="unknown"] [data-bgpark]'); await d.say('Payer not known yet? Park it with a note: who it might be, and who you asked. No money moves.', 4800);
    await d.tap('[data-bxsec="out"] > summary'); await d.tap('[data-bggrp="outApp"] .bxd > summary'); await d.scroll('[data-bggrp="outApp"] [data-bgcorrect]'); await d.say('The wrong amount: Correct it to the bank line. Typed twice: Undo it in the ledger. A different full admin approves.', 5200);
    await d.tap('[data-bggrp="outBank"] .bxd > summary'); await d.scroll('[data-bggrp="outBank"] [data-go="fixmoney"]'); await d.say('Money out not in the ledger: tap Write it down.', 3000);
    await d.tap('#bg-exp > summary'); await d.tap('[data-bggrp="app"] .bxd > summary'); await d.scroll('[data-bgback]'); await d.say('Tied by the app, but wrong? Tap Put back. The app then leaves that line to you.', 4000);
    await d.tap('#bg-sum > summary'); await d.scroll('#bg-sum .bgbar'); await d.end('The bar fills up as each group is explained. At R0 apart, the top turns green: Bank and app agree.');
  } },
  'a-find': { title: 'Find a member, or add one', run: async (d) => {
    await d.say('Tap Find on the bottom bar.'); await d.tap('#botnav [data-nav="find"]');
    await d.say('Type a name, a BP number or a cellphone number.'); await d.type('#fq', 'Thandi'); await d.wait(900);
    await d.say('Tap a name to open that member.', 2400);
    await d.pg.fill('#fq', ''); await d.wait(300);
    await d.say('Or tap a list under Who Needs Something: Joining Fee Not Paid, On Hold, Paused, No Family List or Waiting List.', 4000); await d.tap('[data-filter="fee"]');
    await d.scroll('#f-all'); await d.say('Remind them all on WhatsApp. The arrow button downloads the list for Excel.', 3200);
    await d.top(); await d.low(true); await d.tap('#app [data-go="add"]'); await d.low(false); // the caption at the bottom: Add is at the top of the page
    await d.say('A full admin can add a member: tap Add at the top of Find. Type the names and cellphone number.', 3800);
    await d.type('#nm-n', 'Ayanda'); await d.type('#nm-s', 'Zungu'); await d.type('#nm-c', '072 555 0177'); await d.tap('#nm-go');
    await d.see('#nm-ask'); await d.say('Check the name and number once more: the sign-in link goes to that number. Then tap Yes: add them.', 4200); await d.tap('#nm-go');
    await d.scroll('#nm-out .btn');
    await d.say('They get a BP number and a sign-in link. Send the welcome on WhatsApp.', 3400);
    await d.end('The link works once. They choose their own secret code with it. Never post it in a group.');
  } },
  'a-doubles': { title: 'Undo a payment recorded twice', docs: () => ({ ...NO_FIXES, [`${P}/fixes/F-0017`]: undefined }), actions: UNDO_ACTIONS, run: async (d) => {
    await d.scroll('#todorows [data-tab="doubles"]'); await d.say('To do shows Possible doubles when the same money may be recorded twice.', 3400);
    await d.tap('#todorows [data-tab="doubles"]');
    await d.see('.card.dbl'); await d.say('See who recorded each payment, when, and what it paid for.', 3000);
    await d.say('Open both proofs, and check the bank statement.', 2600);
    await d.scroll('button:has-text("Both are real")'); await d.say('Two real payments? Tap Both are real, and say why.', 2800);
    await d.say('Is one still waiting to be checked? Reject the waiting one instead.', 2800);
    await d.tap('[data-dundo="P-0433:P-0431"]'); await d.pg.waitForSelector('#ask'); await d.low(true);
    await d.say('Undo the extra one. The app first says what changes: the money comes out, and what it paid is owed again.', 4800);
    await d.scroll('#ask-w'); await d.say('Choose why. The member reads this sentence.', 3200); await d.low(false);
    await d.type('#ask-i', 'Same slip as P-0431, one R75 on the statement');
    await d.say('Your note is only for the admins. Then tap Undo it.', 3400);
    await d.tap('#ask-ok'); await d.wait(600); await d.tap('#botnav [data-nav="todo"]'); await d.tap('#app [data-go="inbox"]'); await d.wait(600); await d.tap('#app button:has-text("With others")');
    await d.say('Nothing changes yet. It waits in Approvals to be approved.', 3200);
    await d.end('A different full admin approves it. Only a super admin can sometimes do both.');
  } },
  'a-family': { title: 'Approve a family change', docs: () => { const m = `${P}/members/BP-0102`; return { [P]: { ...docs[P], waitFrom: '2026-11-30' }, [m]: { ...docs[m], family: docs[m].family.slice(0, 5) }, [`${P}/stats/roster`]: { ...docs[`${P}/stats/roster`], list: docs[`${P}/stats/roster`].list.map((e) => (['BP-0102', 'BP-0106'].includes(e.bp) ? { ...e, fam: 5 } : e)) }, [`${P}/approvals/a1b`]: undefined }; }, run: async (d) => {
    await d.scroll('#todorows [data-tab="approvals"]'); await d.say('To do: tap Family changes. These are changes that members or admins sent in.'); await d.tap('#todorows [data-tab="approvals"]');
    await d.see('#todolist .card'); await d.say('Check the person against what the member asked for.', 2800);
    await d.say('A new person waits three months, but not a parent\'s new baby. The card shows the date.', 3400);
    await d.scroll('#todolist .swipe'); await d.say('Right: slide to approve. Wrong: tap Reject, and choose why.', 3000);
    await d.end('You cannot approve your own change. A different admin checks it.');
  } },
  'a-code': { title: 'Send a member a sign-in link', run: async (d) => {
    await d.scroll('#todorows [data-tab="codes"]'); await d.say('To do: tap Sign-in links to send. These members asked for a new secret code.', 3200); await d.tap('#todorows [data-tab="codes"]');
    await d.say('Tap Send sign-in link. The member chooses their own new code with it.'); await d.tap('[data-codesend]');
    await d.say('Send it on WhatsApp. It goes to the number we have on file.', 3000);
    await d.end('Never send a link to a different number. Admins never see codes.');
  } },
  'a-payout': { title: 'Pay a family', me: 'two@example.com', docs: PAY_DOCS, actions: PAY_ACTIONS, run: async (d) => {
    const open = async () => { await d.tap('#botnav [data-nav="calls"]'); await d.tap('#app [data-go="topay"]'); if (!(await d.pg.$('[data-fold="r:C-0006"][open]'))) await d.tap('#app summary:has-text("C-0006")'); };
    await d.say('Tap Money, then Families to pay. Open the approved request.', 2600); await open();
    await d.see('.ppbox'); await d.say('It shows what can be paid now. The final part is everything left: nothing is held back.', 3000);
    await d.see('#pa0, [id^="pa"][inputmode]'); await d.type('[id^="pk"]', 'Sample 1234567890'); await d.see('#pa0, [id^="pa"][inputmode]');
    await d.say('Fill in the amount and the bank account. No bank letter? Phone the family to check it.', 3600);
    await d.tap('[data-pp]'); await d.wait(500); await d.twice('[data-pap]'); await d.wait(500);
    await d.see('.ppneed'); await d.say('Two approvers must approve this exact payment.', 2400);
    await d.as('owner@example.com'); await open(); await d.scroll('[data-pap]'); await d.say('The second approver checks it, then taps I approve this payout.', 3000);
    await d.twice('[data-pap]'); await d.wait(500); await d.scroll('[data-ppd]'); await d.type('[id^="br"]', 'BP L-0007 P1');
    await d.say('A different full admin than the one who filled it in pays at the bank, and types the reference.', 4000);
    await d.twice('[data-ppd]'); await d.wait(800); await d.tap('#botnav [data-nav="calls"]'); await d.tap('#app [data-go="topay"]');
    await d.tap('#app summary:has-text("Paid")'); if (!(await d.pg.$('[data-fold="r:C-0006"][open]'))) await d.tap('#app summary:has-text("C-0006")'); await d.scroll('.donereq');
    await d.say('The family is fully paid now. Last, add the bank\'s proof: tap Money, open this contribution, then More.', 5200);
    await d.end('Never fill in, approve or pay for your own family.');
  } },
  'a-fix': { title: 'Lines on the wrong payment', me: 'two@example.com', docs: () => { sentFix = false; return { ...NO_FIXES, [`${P}/fixes/F-0015`]: undefined }; }, actions: FIX_ACTIONS, run: async (d) => {
    await d.say('Tap Money, Bank and app, then Checks on all records. It shows money problems the app found.', 3000); await d.tap('#botnav [data-nav="calls"]'); await d.tap('#app [data-go="bankgap"]'); await d.tap('.bxtabs [data-go="fixmoney"]');
    await d.scroll('[data-fmrow="t-bankLines"]'); await d.say('Here, bank lines sit on the wrong payment. Claude only suggests the fix.', 3000);
    await d.tap('[data-fmrow="t-bankLines"] > summary'); await d.see('[data-fmrow="t-bankLines"]'); await d.say('A super admin taps the row, and sees what the fix would do. Nothing is saved yet.', 3200);
    await d.see('.fmres'); await d.say('Compare each row with the slip and the bank statement.', 2600);
    await d.scroll('[data-fmdrop]'); await d.say('Not sure about a row? Tap Drop, and say why.', 2400);
    await d.pick('#fmw-bankLines-w', 'Checked on the bank statement'); await d.scroll('#fms-bankLines'); await d.say('Say why, then send it for approval.', 2200);
    await d.twice('#fms-bankLines'); await d.wait(600);
    await d.as('owner@example.com'); await d.say('Now a different full admin opens To do, Approvals.', 2600); await inApprovals(d);
    await d.say('Check it against the records. Then tap Approve twice.', 2800);
    await d.twice('[data-fix][data-ok="1"]'); await d.wait(600); await d.top(); await d.say('Done. The bank lines are on the right payments.', 2600);
    await d.end('If an undone payment had paid a contribution, that contribution is owed again.');
  } },
  'a-extra': { title: 'Give a member extra time', docs: () => { const m = `${P}/members/BP-0103`; return { ...LINE_DOCS(), [m]: { ...docs[m], calls: {}, onHold: null } }; }, actions: { adminExtraTime: (x) => (x.op === 'list' ? { settings: { on: true, maxDays: 3 }, asks: [] } : { until: Date.now() + 5 * 864e5 }), adminPayers: { payers: [], items: [] }, adminFlags: { flags: [] } }, run: async (d) => {
    await d.say('A member needs a few more days to pay? Do this before the due time. Tap Find.', 3400);
    await d.tap('#botnav [data-nav="find"]'); await d.type('#fq', '103'); await d.wait(900); await d.say('Find the member, and open their page.', 2200); await d.tap('#app [data-bp="BP-0103"], #app button:has-text("BP-0103")'); await d.wait(900);
    await d.tap('#mt-more'); await d.tap('#m-extra details:has(#xt-go) > summary'); await d.see('#m-extra details:has(#xt-go)'); await d.say('On their page: the More tab, then Extra Time.', 2800); // 2.124.0
    await d.scroll('#xt-d'); await d.pg.selectOption('#xt-d', '2'); await d.say('Choose the contribution, and how many extra days. The most is 3.', 3000);
    await d.pick('#xt-r-w', 'Gets paid after the due date'); await d.scroll('#xt-go'); await d.say('Say why, then tap Give Extra Time. One full admin is enough.', 3000);
    await d.tap('#xt-go'); await d.low(true); await d.say('It is saved at once. They are not put on hold for this contribution before the new time.', 3800); await d.low(false);
    await d.say('After the new time, the normal hold applies.', 2200);
    await d.end('Only once for each contribution, and not when they are already on hold. You decide each case.');
  } },
  'a-restore': { title: 'Restore a payment undone by mistake', me: 'two@example.com', docs: RESTORE_DOCS, actions: RESTORE_ACTIONS, run: async (d) => {
    await d.say('Was real money undone as a double? A super admin can ask to restore it.', 3000);
    await d.tap('#botnav [data-nav="find"]'); await d.type('#fq', '103'); await d.wait(900); await d.say('Find the member, and open their page.', 2200); await d.tap('#app [data-bp="BP-0103"], #app button:has-text("BP-0103")'); await d.wait(900);
    await d.tap('#mt-more'); await d.tap('#su-fold > summary'); await d.see('#su-fold'); await d.say('Tap More, and at the end open Super Admin.', 2400);
    await d.see('label[for="su-p"]'); await d.pg.selectOption('#su-p', 'P-0461'); await d.pick('#su-case', 'back'); await d.type('#su-r', 'Bank shows R75 twice'); await d.say('Choose the undone payment, what is wrong, and say why.', 2400);
    await d.scroll('#su-back'); await d.say('The bank line or the slip must show both amounts.', 2600);
    await d.tap('#su-back'); await d.pg.waitForSelector('#ask-ok'); await d.say('Check what it pays. Then tap Send for approval.', 2600);
    await d.tap('#ask-ok'); await d.wait(700);
    await d.as('owner@example.com'); await d.say('Now a different full admin opens To do, Approvals.', 2600); await inApprovals(d);
    await d.say('Check it against the records. Then tap Approve twice.', 2800);
    await d.twice('[data-fix][data-ok="1"]'); await d.wait(600); await d.top(); await d.end('Done. The payment is confirmed again. A payment can be restored only once.');
  } },
  ...FOUR,
};

/* ---------------- 23 Dec 2026: the boost pot (members and admins), reminders, early help, and a buddy's payment ---------------- */
/** WhatsApp cannot open here: a tap on a wa.me link shows a plain look-alike with the message the page really wrote (it runs in the page). */
function waLook() {
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest && ev.target.closest('a[href^="https://wa.me/"]'); if (!a) return;
    ev.preventDefault(); // the page's own handlers still run
    const box = document.createElement('div'); box.id = 'wa-look';
    box.style.cssText = 'position:fixed;inset:0;z-index:9000;background:#ECE5DD;color:#111;display:flex;flex-direction:column;justify-content:flex-end;font:15px/1.4 Roboto,Arial,sans-serif';
    box.innerHTML = '<div style="position:absolute;top:0;left:0;right:0;height:120px;background:#075E54"></div><div id="wa-text" style="margin:0 10px 8px;background:#fff;border-radius:10px;padding:10px 12px;white-space:pre-wrap;overflow-wrap:anywhere"></div>'
      + '<button type="button" id="wa-send" style="margin:0 10px 14px;border:0;border-radius:24px;background:#128C7E;color:#fff;font:700 17px Roboto,Arial,sans-serif;padding:13px">Send</button>';
    box.querySelector('#wa-text').textContent = new URL(a.href).searchParams.get('text') || '';
    box.querySelector('#wa-send').onclick = () => box.remove();
    document.body.appendChild(box);
  }, true);
}
/** The pot (made up): it holds R1,240, half of it is R620, and C-0006 collected R13,500 (180 members at R75), so R620 can be added. */
let potGave = 0;
const POT_DOCS = () => { potGave = 0; const { payout, ...r } = docs[REQ6]; return { ...NO_FIXES, [P]: { ...docs[P] }, [REQ6]: r }; };
const POT_ACTIONS = {
  adminPot: (x) => {
    const soc = docs[P], line = { id: 'L-0006', no: 'C-0005', in: 1050, out: 0 };
    if (x.op === 'on') { docs[P] = { ...soc, pot: { on: true } }; return { ok: true, on: true }; }
    if (x.op === 'add') { potGave = 620; docs[REQ6] = { ...docs[REQ6], potTop: { amount: 620, collected: 13500, by: ADMINS[me], byEmail: me, at: at(0) } }; return { ok: true, amount: 620 }; }
    return { on: true, balance: 1240 - potGave, into: 1050, gave: 190, gifts: 38, out: potGave, lines: [line, ...(potGave ? [{ id: 'L-0007', no: 'C-0006', in: 0, out: potGave }] : [])],
      can: potGave ? {} : { 'C-0006': 620 }, vote: '12 January: 140 yes, 9 no', by: 'Owner', at: Date.now(), everOn: true };
  },
  adminRoster: async (x) => { const r = await actions.adminRoster(x); if (x.op === 'calls' && r.calls && r.calls['L-0007']) r.calls['L-0007'] = { ...r.calls['L-0007'], collected: 180, open: false, openedMs: Date.now() - 12 * 864e5 }; return r; },
};
/** Remind today (made up): L-0007 opened 3 days ago and three members still owe it. The rows are as adminweek.js sends them. */
let reminded = [];
const REMIND_ROWS = [['BP-0103', 'Lindiwe', 'Zulu', '0721234562'], ['BP-0106', 'Bongani', 'Mthembu', '0721234565'], ['BP-0108', 'Lerato', 'Mahlangu', '0721234567']];
const REMIND_ACTIONS = {
  adminMarkReminded: (x) => { reminded.push(x.bp); return { ok: true }; },
  adminTodoMore: () => ({ payerLinks: [], payerTidy: {}, extra: [], kin: [], holds: [], remind: REMIND_ROWS.map(([bp, n, s, c]) => ({ bp, n, s, c, callId: 'L-0007', day: 3, owes: ['L-0007'],
    owesCalls: [{ id: 'L-0007', person: 'Mavis Ndlovu', amount: 75 }], reminded: reminded.includes(bp), call: { id: 'L-0007', person: 'Mavis Ndlovu', amount: 75, due: at(2) } })) }),
};
/** Early help (made up): Lindiwe paid R40 before Help to finish was on; the Owner marks it and Admin Two approves. */
let earlyKept = false;
const EARLY_ACTIONS = {
  adminEarly: (x) => {
    const pay = { no: 'P-0460', bp: 'BP-0103', amount: 40, paidOn: inDays(-1), at: Date.now() - 864e5, keep: 40 };
    const dry = { no: 'P-0460', bp: 'BP-0103', amount: 40, status: 'confirmed', fams: ['L-0007'], credit: 40, after: 0 };
    if (x.op === 'check') return { ok: true, dry };
    if (x.op === 'ask') { Object.assign(docs, FIX('F-0018', 'earlyHelp', 'Keep early help for Help to finish', 'BP-0103 P-0460 (R40, confirmed): keep R40 for Help to finish (L-0007)', x.why, 'owner@example.com'));
      return { ok: true, waiting: true, no: 'F-0018', note: 'Sent to a second admin: a different full admin approves it in To do, Needs your approval (F-0018). Nothing has changed yet.', dry }; }
    return { on: false, totals: { members: earlyKept ? 1 : 0, kept: earlyKept ? 40 : 0, given: 0, back: 0, waiting: 0 }, most: 50, amount: 40, days: 30,
      marks: earlyKept ? [{ bp: 'BP-0103', pay: 'P-0460', amount: 40, left: 40, gave: 0, back: 0, fams: ['L-0007'], at: Date.now(), by: 'Owner', approvedBy: 'Admin Two', why: 'The member said it is for the families', done: '' }] : [],
      waiting: [], families: [{ callId: 'L-0007', no: 'C-0006', short: 750 }],
      suggest: [...(earlyKept ? [] : [{ ...pay, status: 'confirmed', credit: 40 }]), { ...pay, no: 'P-0461', bp: 'BP-0106', amount: 115, status: 'to-check', credit: null }] };
  },
  adminFixDecide: () => { earlyKept = true; delete docs[`${P}/fixes/F-0018`]; return { ok: true, result: { ok: true, no: 'P-0460', kept: 40, waits: 0, used: 0 } }; },
};
/** A buddy (made up): Zanele pays the R75 that is late for Jabu (BP-0104, on hold), and the payment is saved as buddy.js saves it. */
const BUDDY_SLIP = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="360" height="420" font-family="Arial" font-size="19" fill="#222"><rect width="360" height="420" fill="#f3f3f3"/><rect width="360" height="72" fill="#2f7d32"/><text x="180" y="44" text-anchor="middle" font-size="23" fill="#fff">Payment successful</text><rect x="14" y="88" width="332" height="270" rx="10" fill="#fff"/><text x="32" y="130">From: Z SAMPLE</text><text x="32" y="172">Amount: R75.00</text><text x="32" y="214">Reference: BP-0104</text><text x="32" y="256">To: Sample Society</text><text x="32" y="330" font-size="14" fill="#888">Made-up example slip</text></svg>');
const BUDDY_DOCS = () => ({ ...HOLD_DOCS(), ...NO_FIXES, [P]: { ...docs[P], notice: null }, [`${P}/payments/P-0452`]: undefined, [`${P}/payments/P-0453`]: undefined, [`${P}/payments/P-0454`]: undefined, [`${P}/payments/P-0456`]: undefined });
const BUDDY_ACTIONS = {
  buddyInfo: { name: 'Jabu', bp: 'BP-0104', amount: 75, levy: 75, society: 'Sample Society', bank: { bank: 'Sample Bank', accountName: 'Sample Society', accountNumber: '0000000000', branchCode: '000000' } },
  buddyPay: (x) => {
    docs[`${P}/payments/P-0456`] = { no: 'P-0456', bp: 'BP-0104', member: 'Jabu Nkosi', items: ['L-0007'], amount: 75, due: 75, plan: { paid: ['L-0007'], took: { 'L-0007': 75 }, credit: 0, roundup: 0, short: {}, parts: {} },
      paidOn: x.paidOn, method: 'EFT', from: '0721234563', file: 'slips/x.jpg', checks: `Paid by a buddy, ${x.from}, with the member's own link`, doubles: [], buddy: x.from, status: 'to-check', receivedAt: at(0),
      proofRead: { amounts: [75], dates: [x.paidOn], times: [], ref: 'BP-0104' } };
    return { payNo: 'P-0456' };
  },
  adminFileLink: { ok: true, url: BUDDY_SLIP },
  adminPayHistory: (x) => (Array.isArray(x.nos) ? { counts: Object.fromEntries(x.nos.map((n) => [n, 0])) } : { no: x.no, bp: 'BP-0104', warnings: [], payments: [{ no: x.no, paidOn: inDays(0), receivedAt: new Date().toISOString(), amount: 75, status: 'waiting', paid: ['L-0007'], credit: 0, here: true }],
    morePayments: 0, credit: 0, credits: [], moreCredits: 0, owes: [{ no: 'L-0007', amount: 75 }], owesTotal: 75 }),
  adminDecidePayment: () => { delete docs[`${P}/payments/P-0456`]; return { ok: true, thanks: 'https://wa.me/27721234563?text=' + encodeURIComponent('Sawubona Jabu. Thank you! Sample Society has confirmed your payment of R75 (P-0456). Your payment is now marked as paid. Ngiyabonga kakhulu!') }; },
};
/** Drag "Slide to confirm" to the end, as a thumb does. */
async function slide(d) {
  await d.top(); await d.scroll('.swipe'); const k = await d.pg.locator('.swipe .swk').first().boundingBox(), w = await d.pg.locator('.swipe').first().boundingBox();
  await d.point('.swipe .swk'); await d.pg.mouse.move(k.x + 20, k.y + 20); await d.pg.mouse.down(); await d.pg.mouse.move(w.x + w.width - 6, k.y + 20, { steps: 25 }); await d.pg.mouse.up(); await d.wait(500);
}
// 2.54.0: shown to members only while the pot is on (app.js howShown), so "Members voted yes" is always true when it is seen.
MEMBER['m-pot'] = { title: 'The boost pot', member: 'BP-0104', start: 'home', docs: () => ({ ...LINE_DOCS(), ...PAID_UP(), [P]: { ...docs[P], notice: null, pot: { on: true } } }),
  actions: { submitPayment: { payNo: 'P-0455', amount: 80, items: ['L-0007'], boost: 0 } }, sent: { items: ['L-0007'], amount: 80, pot: 5, plan: { pot: 5, paid: ['L-0007'], took: { 'L-0007': 75 }, credit: 0, roundup: 5, short: {} } }, run: async (d) => {
    await d.say('Members voted yes to a boost pot. It can add a little when less than R15,000 comes in for a family.', 4200);
    await d.tap('#owecard [data-go="pay"]:not([data-first])'); await d.scroll('#pay-potbox'); await d.say('When you pay, you can add R5. It is your choice, and never ticked for you.', 3400);
    await d.tap('#pay-potbox'); await d.top(); await d.room(110, 300); await d.say('Tick it, and the total changes. Pay the total you see here.', 2800);
    await d.tap('#pay-next1'); await d.see('#pay-s2'); await d.say('What you owe is paid first. The R5 goes to the pot only when all of that is paid.', 3400);
    await d.tap('#v-pay .choice:has(input[value="EFT"])'); await d.tap('#pay-next2'); await d.see('#pay-s3'); await d.file('#pay-file', 'proof.png'); await d.say('Send the proof of payment, as always. An admin checks it.', 2600);
    await d.tap('#b-pay'); await d.room(110); await d.top(); await d.say('The R5 is not paid back, and it does not change your own support.', 3200);
    await d.say('It helps a little. It is not a promise that a family gets R15,000.', 3000);
    await d.end('Thank you. Izandla Ziyagezana.');
  } };
SHARE['s-pot'] = { ...MEMBER['m-pot'], title: 'The boost pot (members)' };
Object.assign(ADMIN, {
  'a-pot': { title: 'The boost pot', docs: POT_DOCS, actions: POT_ACTIONS, run: async (d) => {
    await d.say('The boost pot starts switched off. Members must vote yes first.', 2800);
    await d.tap('#botnav [data-nav="more"]'); await d.tap('#app [data-go="society"]'); await d.tap('#ss-pot > summary'); await d.see('#ss-pot');
    await d.say('Only a super admin switches it on, in More, Society settings. Tell members 14 days before the vote.', 3800);
    await d.tap('#ss-pot details > summary'); await d.say('It fills with contributions above what a family receives, and R5 a member chooses to add.', 3800);
    await d.type('#po-w', '12 January: 140 yes, 9 no'); await d.say('Write down when and how members voted, then tap Switch on twice.', 2800); await d.twice('#po-go'); await d.wait(900);
    await d.tap('#botnav [data-nav="calls"]'); await d.tap('#app [data-go="topay"]'); await d.tap('#app summary:has-text("C-0006")'); await d.see('.pppot');
    await d.say('Did collection end below R15,000? Families to pay shows what the pot can add.', 3600);
    await d.say('At most R1,000, never more than half the pot, and only once it holds R1,000.', 3600);
    await d.say('A full admin adds it before the payment is filled in. Never for their own family.', 3400); await d.twice('[data-ppot][data-op="add"]');
    await d.see('.pppot'); await d.say('Members who pay late repay the pot first. A family gets the pot or Help to finish, never both.', 4000);
    await d.end('Then pay the family as usual. Never promise a family the full R15,000.');
  } },
  'a-remind': { title: 'Remind members who still owe', docs: () => { reminded = []; return { ...LINE_DOCS(), [`${P}/calls/L-0007`]: { ...docs[`${P}/calls/L-0007`], openedAt: at(-3), due: at(2) } }; }, actions: REMIND_ACTIONS, init: waLook, run: async (d) => {
    await d.scroll('#todorows [data-tab="talk"]'); await d.say('On day 3 and day 4 after a contribution opens, full admins see Talk to them today in To do.', 3800);
    await d.tap('#todorows [data-tab="talk"]'); await d.top(); await d.room(110); await d.say('These members still owe. On day 5 their family\'s support goes on hold.', 3400);
    await d.say('Not here: anyone whose payment waits for a check. New holds also show, on day 1 and day 3.', 3800);
    await d.say('Tap Remind next to a name. WhatsApp opens with the message ready.', 2800);
    await d.tap('[data-remind$="BP-0103"]'); await d.say('Read it first. It says what they owe, the day to pay by, their reference and where to pay. Then tap Send.', 4400); await d.tap('#wa-send');
    await d.say('Tapping Remind marks them Reminded, even if you do not press Send.', 2800);
    await d.tap('#rt-all'); await d.scroll('#rq'); await d.say('Or tap Remind all, and go through them one by one. Tap Skip for someone you already reminded.', 3800);
    await d.tap('#rq-skip'); await d.tap('#rq-go'); await d.wait(900); await d.tap('#wa-send'); await d.say('The app does not send WhatsApp messages by itself. You tap Send for each person, and come back.', 3800);
    await d.tap('#rq-go'); await d.wait(900); await d.tap('#wa-send'); await d.say('If they still owe on day 4, they show here again.', 2400);
    await d.end('Remind people privately. Never post in the group who still owes.');
  } },
  'a-early': { title: 'Mark a payment as early help', docs: () => { earlyKept = false; return { ...NO_FIXES, [`${P}/fixes/F-0018`]: undefined }; }, actions: EARLY_ACTIONS, run: async (d) => {
    await d.say('Some members paid extra for a family before Help to finish was on.', 2800);
    await d.tap('#botnav [data-nav="more"]'); await d.tap('#app [data-go="society"]'); await d.wait(400); await d.tap('#ss-early > summary'); await d.see('#ss-early'); await d.wait(900);
    await d.see('[data-early="P-0460"]');
    await d.say('A super admin can keep it for the family: More, Society settings, Early help. First check what the member said.', 4400);
    await d.tap('[data-early="P-0460"]'); await d.see('label[for="ea-p"]'); await d.say('Tap Mark. Check the amount, at most R50, and the family.', 2400);
    await d.pick('#ea-r-w', 'The member said it is for the families'); await d.tap('#ea-check'); await d.see('#ea-dry'); await d.say('Say why, tap Check, then Send for approval.', 2200);
    await d.tap('#ea-ask'); await d.wait(900);
    await d.as('two@example.com'); await inApprovals(d); await d.say('A different full admin opens Approvals, checks it, and taps Approve twice.', 3400); await d.twice('[data-fix][data-ok="1"]'); await d.wait(500);
    await d.as('owner@example.com'); await d.tap('#botnav [data-nav="more"]'); await d.tap('#app [data-go="society"]'); await d.wait(400); await d.tap('#ss-early > summary'); await d.see('#ss-early .urow:has([data-eback])');
    await d.say('Now it is kept apart. When Help to finish starts for that family, what the member is asked comes from it.', 4000);
    await d.say('Not used? With Help to finish on, it is paid ahead again once its families had help, or after 30 days if none is asking.', 4800);
    await d.end('Sooner: the member can take it back on Home, or a super admin asks and a different full admin approves.');
  } },
  'a-buddy': { title: 'When a buddy pays for a member', startUrl: '/member/index.html?buddy=abcdefghjkmnpqrstuvw', docs: BUDDY_DOCS, actions: BUDDY_ACTIONS, run: async (d) => {
    await d.top(); await d.room(110); await d.say('A member who owes can send a private link to one person they trust. This is what that person sees.', 4200);
    await d.type('#bud-from', 'Zanele Sample'); await d.file('#bud-file', 'proof.png'); await d.scroll('#bud-go'); await d.say('They pay, type their name and add the proof. They do not sign in.', 3200);
    await d.tap('#bud-go'); await d.wait(500); await d.top(); await d.say('The link works once, and for 14 days. A member can have one buddy payment in 6 months.', 4000);
    await d.as('owner@example.com'); await d.tap('#todorows [data-tab="payments"]'); await d.wait(700); await d.tap('.payrow'); await d.see('.card.pay'); await d.say('It is in Payments to Check. The name on the slip can be the buddy\'s. That is fine.', 3800);
    await d.see('.card.pay .pwall'); await d.say('It says: Paid by a buddy, Zanele Sample, with the member\'s own link.', 4000);
    await d.see('.card.pay'); await d.say('Check the money as usual: the amount, the date and the bank statement. Then slide to confirm.', 3800); await slide(d);
    await d.say('Once everything late is paid and checked, support is back the day after the 72 hours end, counted from when the last proof reached the app.', 5800);
    await d.say('The society cannot give this money back. The buddy and the member settle it between themselves.', 4000);
    await d.end('Keep it private. Never post who needed a buddy.');
  } },
});

(async () => {
  const browser = await chromium.launch();
  // A video with its own locale gets a browser started in that language: headless Chromium draws a date box in the order of the
  // process's LANG (28/12/2026 for en-ZA), not the page's locale.
  const langs = {};
  const browserFor = async (v) => (!v.locale ? browser : langs[v.locale] || (langs[v.locale] = await chromium.launch({ env: { ...process.env, LANG: v.locale.replace('-', '_') + '.UTF-8', LANGUAGE: v.locale.replace('-', '_') } })));
  const only = process.env.ONLY || '';
  fs.mkdirSync(TMP, { recursive: true });
  const issues = [];
  const record = async (side, name, video) => {
    const v = { locale: 'en-ZA', ...video }; // dates as they show on a South African phone, in every video
    delete docs[SENT]; me = v.me || 'owner@example.com';
    const extra = v.docs ? v.docs() : {}, was = Object.fromEntries(Object.keys(extra).map((k) => [k, docs[k]])); Object.assign(docs, extra);
    for (const k of Object.keys(extra)) if (!extra[k]) delete docs[k]; // undefined: not there in this video (or only made during it)
    const ctx = await (await browserFor(v)).newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true, ...(v.locale ? { locale: v.locale } : {}), recordVideo: { dir: TMP, size: { width: W, height: H } } });
    await ctx.route('http://127.0.0.1:54321/**', async (r) => {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      const body = JSON.parse(r.request().postData() || '{}') || {}, fn = body.fn;
      const fakes = { submitPayment: { payNo: 'P-0455', amount: 140 }, adminAddMember: { bp: 'BP-0111', status: 'active', code: '5307', invite: 'https://wa.me/?text=Welcome' },
        adminMember: { ok: true, invite: 'https://wa.me/?text=Your%20new%20code' },
        adminApprovals: { ok: true, rows: [], groups: [], counts: { n: 0, mine: 0, toAccept: 0, toConfirm: 0 }, super: true, chips: {}, limits: { money: 10, records: 25, step: 25, openHours: 12 } }, // only what the video itself asked for
        adminActivate: { societies: [{ ...actions.adminActivate.societies[0], adminName: ADMINS[me] }] }, ...(v.actions || {}) };
      // 2.55.0: an action can answer from what the page sent (help to finish: see, check, start), as in the screens check's mock.
      const ans = async (f) => { const x = fakes[f]; if (x !== undefined) return typeof x === 'function' ? x(body.data || {}) : x; const y = await handle.answer(f, body.data); return y === undefined ? { ok: true } : y; };
      // 2.63.1: To do's one call for the alerts, people listed twice and Remind today/On hold, from this video's answers for the three.
      const fake = fn === 'adminTodoExtras' && !fakes[fn] ? await handle.extras(ans) : fakes[fn] !== undefined ? await ans(fn) : undefined;
      // The payment just sent shows in Your payments as "Sent" (only in the video that sends it).
      if (fn === 'submitPayment' && v.member) docs[SENT] = { no: 'P-0455', bp: v.member, items: ['REG', 'L-0007'], amount: 140, paidOn: new Date().toISOString().slice(0, 10), method: 'EFT / app', file: 'slips/x.jpg', status: 'to-check', receivedAt: { $date: new Date().toISOString() }, ...(v.sent || {}) };
      if (fake) return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ result: fake }) });
      if (fn === 'memberSignIn') return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ result: { token: memberTok(v.signinAs || 'BP-0101') } }) });
      return handle(r, issues);
    });
    // The chat look-alike for the share video (tests/demos/share/), on the same address as the app so the shared picture can be handed over.
    await ctx.route(`${BASE}/demo/**`, (r) => { const f = path.basename(new URL(r.request().url()).pathname);
      const file = f === 'slip.png' ? path.join(__dirname, '..', 'screens', 'slip.png') : path.join(__dirname, 'share', f);
      return fs.existsSync(file) ? r.fulfill({ path: file }) : r.fulfill({ status: 404, body: '' }); });
    await ctx.addInitScript(overlay);
    if (v.init) await ctx.addInitScript(v.init);
    if (side === 'admin') await ctx.addInitScript((email) => { if (location.protocol === 'about:') return; if (!localStorage.getItem('adminSession')) localStorage.setItem('adminSession', JSON.stringify({ access: 'x', refresh: 'y', exp: Date.now() + 864e5, email })); }, me);
    if (v.member) await ctx.addInitScript((t) => { sessionStorage.setItem('memberToken', JSON.stringify(t)); try { localStorage.setItem('bp-welcome-seen', '1'); } catch (e) { /* ignore */ } }, memberTok(v.member));
    const opened = Date.now();
    const pg = await ctx.newPage();
    pg.setDefaultTimeout(8000); // a step that cannot be done fails fast instead of hanging
    pg.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
    await pg.goto(v.startUrl ? BASE + v.startUrl : `${BASE}/${side}/index.html`); await pg.waitForTimeout(1500);
    await pg.evaluate(() => ['welcome-x', 'inst-x'].forEach((id) => { const b = document.getElementById(id); if (b && b.offsetParent) b.click(); }));
    const t0 = (Date.now() - opened) / 1000;
    const clips = [], clock = () => (Date.now() - opened) / 1000 - Math.max(0, t0 - 0.3);
    try { await v.run(demo(pg, clock, clips, name)); } catch (e) {
      issues.push(`${name}: ${e.message.split('\n')[0]} ${(e.message.match(/waiting for .*/) || [''])[0]}`);
      if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, `${name}-stopped.png`) }).catch(() => {}); // what the page showed
    }
    const endAt = clock() + 0.8; // stop the video just after the last step (closing the browser adds dead seconds)
    const vid = pg.video(); await ctx.close();
    for (const [k, d] of Object.entries(was)) { if (d) docs[k] = d; else delete docs[k]; }
    const out = v.share ? path.join(ROOT, '..', 'tools', 'posts', 'out', name + '.mp4') : path.join(ROOT, side, 'how', name + '.mp4');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const raw = path.join(TMP, name + '.raw.webm');
    await vid.saveAs(raw); await vid.delete();
    // Small files for members on prepaid data: skip the loading at the start and compress. MP4 (H.264) plays on every phone.
    // With a voiceover each clip is placed at the moment its caption appeared (adelay), then mixed into one quiet-free track.
    // 2.55.11: H.264 Main profile (level 3.1, crf 30) and AAC at 44.1 kHz in stereo: some phones would not play the High profile with
    // mono sound at the voice clips' 24 kHz (the owner's phone, 23 Dec 2026); a copy made this way played.
    const ins = clips.flatMap((c) => ['-i', c.f]);
    const mix = clips.length ? ['-filter_complex', clips.map((c, k) => `[${k + 1}:a]adelay=${Math.round(c.at * 1000)}:all=1[a${k}]`).join(';') + ';' + clips.map((c, k) => `[a${k}]`).join('') + `amix=inputs=${clips.length}:normalize=0[aout]`,
      '-map', '0:v', '-map', '[aout]', '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-b:a', '64k'] : ['-an'];
    const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, t0 - 0.3)), '-i', raw, ...ins, '-c:v', 'libx264', '-profile:v', 'main', '-level', '3.1', '-crf', '30', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', ...mix, '-t', endAt.toFixed(2), out]);
    if (ff.status !== 0) throw new Error('ffmpeg failed (is it installed?): ' + String(ff.stderr).slice(0, 300));
    const kb = (f) => (fs.existsSync(f) ? (fs.statSync(f).size / 1024).toFixed(0) : '-').padStart(5);
    console.log(`${name.padEnd(12)} ${kb(out)} KB  ${v.title}`);
  };
  // A clip fetched for the first time pauses the recording for a moment, so a video with new clips is recorded once more.
  const go = async (side, n, v) => { voiceMisses = 0; await record(side, n, v); if (voiceMisses) { console.log('  (new voice clips: recording again)'); await record(side, n, v); } };
  for (const [n, v] of Object.entries(MEMBER)) if (!only || only === n) await go('member', n, v);
  for (const [n, v] of Object.entries(ADMIN)) if (!only || only === n) await go('admin', n, v);
  for (const [n, v] of Object.entries(SHARE)) if (!only || only === n) await go('member', n, { ...v, share: true });
  await browser.close(); for (const b of Object.values(langs)) await b.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  const bad = issues.filter((x) => x.includes(': ')); if (bad.length) { console.log('\nPROBLEMS:\n' + [...new Set(bad)].join('\n')); process.exit(1); }
})();

module.exports = { MEMBER, ADMIN };

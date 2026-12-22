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
const { docs, P, actions } = require('../screens/fixture.cjs');
const SENT = `${P}/payments/P-0455`; // the payment the Pay video sends (made up), so Your payments shows it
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

/** Bring an element into view; when it sits under the caption or the admin bottom bar, move it to the middle of the screen. */
async function show(pg, el) {
  await el.scrollIntoViewIfNeeded();
  await el.evaluate((e) => { const r = e.getBoundingClientRect(); if (r.top < 110 || r.bottom > innerHeight - 80) e.scrollIntoView({ block: 'center' }); });
}
function demo(pg, clock, clips) {
  let n = 0;
  /** Show a caption; with VOICE=1 Leah reads it and the step lasts at least as long as she speaks. */
  const voiced = async (cap, text, hold) => {
    const v = VOICE ? speak(text) : null;
    await pg.evaluate(([s, t]) => window.__cap(s, t), [cap, text]);
    if (v) clips.push({ at: clock(), ...v });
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
    async down(px) { await pg.evaluate((y) => scrollBy({ top: y, behavior: 'smooth' }), px); await pg.waitForTimeout(700); },
    async top() { await pg.evaluate(() => scrollTo(0, 0)); await pg.waitForTimeout(400); },
    /** Room at the top of the page, so the caption does not hide the first line (px; 0 takes it away). */
    async room(px) { await pg.evaluate((p) => { document.body.style.paddingTop = p ? p + 'px' : ''; }, px); await pg.waitForTimeout(300); },
    async scroll(sel) { await show(pg, pg.locator(sel).first()); await pg.waitForTimeout(500); },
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
    await d.say('You get your BP number and your secret code straight away.', 3200);
    await d.say('Save the code on your own WhatsApp now. It is shown only once.'); await d.scroll('#jn-wa');
    await d.say('Then open your account to pay the joining fee and add your family.'); await d.scroll('#b-jn-in');
    await d.end('Support starts 30 days after you join, once an admin confirms your joining fee.');
  } },
  'm-signin': { title: 'Sign in', start: 'home', signinAs: 'BP-0108', run: async (d) => {
    await d.say('Tap Sign in on the home page.'); await d.tap('#signbtn');
    await d.say('Type your BP number. Just the number is fine.'); await d.type('#in-bp', '108');
    await d.say('Your cellphone number, then your secret code.'); await d.type('#in-cell', '072 123 4560'); await d.type('#in-code', '4821');
    await d.say('On your own phone, tick this to stay signed in.'); await d.tap('#in-keep');
    await d.tap('#b-signin'); await d.top(); await d.room(70);
    await d.say('Home greets you by name. One card shows what you owe, with one button to pay it.', 3600);
    await d.scroll('#tile-me'); await d.say('Under it are smaller tiles: My family, Report a death, Help and My details.', 3600);
    await d.end('Forgot your code? Tap "I forgot my secret code" on the sign-in page.');
  } },
  'm-pay': { title: 'Pay and send proof', member: 'BP-0108', start: 'home', run: async (d) => {
    await d.say('Home shows what you owe. Tap the Pay now button.'); await d.tap('#owecard [data-go="pay"]');
    // 2.35.0: one step per screen (Step 1 of 3, 2 of 3, 3 of 3).
    await d.say('Step 1 shows what you owe, big, and our bank account. Pay it at the bank or with your banking app.', 3400);
    await d.scroll('#v-pay [data-copy]'); await d.say('Use your BP number as the reference. Copy buttons help.');
    await d.scroll('#v-pay .bankwarn'); await d.say('Our bank account never changes. Never pay into any other account.', 3200);
    await d.say('When you have paid, tap I have paid. Next.'); await d.tap('#pay-next1');
    // 2.33.0: the quick amounts show only when there is a choice (one amount: the box is already filled with it).
    await d.say('Step 2: how much you paid, and how. Tap an amount, or type it.'); if (await d.pg.$('#pay-quick .mini')) await d.tap('#pay-quick .mini');
    await d.tap('#v-pay .choice:has(input[value="EFT"])'); await d.tap('#pay-next2');
    await d.say('Step 3: add the proof, a photo or the PDF from your bank.'); await d.file('#pay-file', 'proof.png');
    await d.tap('#b-pay');
    await d.say('Sent. An admin checks it against the bank statement.', 3000);
    await d.tap('#v-done [data-go="home"]'); await d.tap('#owecard [data-go="pay"]:visible, #tile-pay:visible');
    await d.scroll('#pay-mine'); await d.end('Then open Pay again. Your payments, at the end, shows where each payment is.');
  } },
  'm-family': { title: 'Add your family', member: 'BP-0104', start: 'home', run: async (d) => {
    await d.say('Signed in, tap My family.'); await d.tap('#tile-family');
    await d.say('Add your next of kin first, then the people you want supported. 14 people at most.', 3400);
    await d.scroll('#fam-rows');
    await d.type('#fam-rows [data-f="name"]', 'Sipho'); await d.pg.selectOption('#fam-rows [data-f="relationship"]', 'Brother'); await d.wait(600);
    await d.say('Fill in each person. Tap "Add another person" for more.'); await d.scroll('#fam-more');
    await d.say('Tick that the information is true, then save.'); await d.tap('#fam-ok'); await d.scroll('#b-fam');
    await d.end('Changes after your list is saved go to an admin to check.');
  } },
  'm-report': { title: 'Report a death', member: 'BP-0101', start: 'home', run: async (d) => {
    await d.say('We are sorry for your loss. Tap Report a death.'); await d.tap('#tile-report');
    await d.say('Your requests are at the top. Each one shows its steps, up to Family receives.', 3800);
    // 2.33.0: with requests already, "Report another death" opens the form (no new voice line: clips are kept).
    await d.tap('#rep-another'); await d.scroll('#rep-people'); await d.say('To report a new death, choose who passed away.');
    await d.tap('#rep-people .choice:not(:has(input[disabled])) >> nth=1'); await d.tap('#rep-next1');
    await d.scroll('#rep-s2'); await d.say('Choose the date of death.'); await d.tap('#v-report .choice:has(input[value="yesterday"])');
    // 2.18.0: "I checked: the names on the certificate are the same" comes before the certificate (no new voice line: clips are kept).
    await d.scroll('#rep-namesok'); await d.tap('#rep-namesok');
    await d.say('Add a photo or PDF of the death certificate.'); await d.file('#rep-file', 'certificate.pdf'); await d.tap('#rep-next2');
    await d.scroll('#rep-s3'); await d.say('Check the details, then type your name and cellphone number.', 2800);
    await d.type('#rep-name', 'Thabo Dube'); await d.type('#rep-cell', '072 999 0000');
    await d.tap('#rep-ok'); await d.scroll('#rep-ok');
    await d.end('An admin phones you. Follow each step under Your requests.');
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
const HOLD_DOCS = () => { const d = { ...LINE_DOCS(), ...PAID_UP() }, m = `${P}/members/BP-0104`; d[m] = { ...d[m], onHold: { since: new Date(Date.now() - 864e5), callId: 'L-0007' } }; d[`${P}/calls/L-0007`] = { ...d[`${P}/calls/L-0007`], openedAt: new Date(Date.now() - 6 * 864e5), due: new Date(Date.now() - 864e5) }; return d; };
const HOLD_ACTIONS = { memberHold: { choice: { state: 'none', ...PICK } }, memberChoose: { choice: { state: 'stay', until: inDays(7), ...PICK } } };
const HOLDS = { adminPledge: { ok: true }, adminTodoMore: { payerLinks: [], payerTidy: {}, extra: [], remind: [], holds: [
  { bp: 'BP-0103', n: 'Sipho', s: 'Zulu', c: '0720000003', kind: 'leave', amount: 150, until: '', credit: 75, confirmFrom: inDays(3), ready: false },
  { bp: 'BP-0104', n: 'Jabu', s: 'Nkosi', c: '0720000004', kind: 'help', amount: 75, until: '', credit: 0 },
  { bp: 'BP-0106', n: 'Lerato', s: 'Sample', c: '0720000006', kind: 'passed', amount: 150, until: inDays(-2), credit: 0 },
  { bp: 'BP-0107', n: 'Peter', s: 'Test', c: '0720000007', kind: 'stay', amount: 75, until: inDays(9), credit: 0 }] } };
/** BP-0104 with the joining fee paid, a family list and no payment waiting, so Home shows only the contribution. */
const PAID_UP = () => ({ [`${P}/members/BP-0104`]: { ...docs[`${P}/members/BP-0104`], regFee: { status: 'paid' }, family: docs[`${P}/members/BP-0101`].family.map((p) => { const { requestNo, ...rest } = p; return rest; }) },
  ...Object.fromEntries(Object.entries(docs).filter(([k, d]) => k.startsWith(`${P}/payments/`) && d.bp === 'BP-0104').map(([k, d]) => [k, { ...d, bp: 'BP-0109' }])) });
/**
 * 2.55.0, help to finish (made up): BP-0104 paid up with R60 paid ahead; the late Mavis Ndlovu's family (C-0006, L-0007) got less than
 * R15,000. The admins' To do: the contribution ended at R14,250, R750 missing, 150 members to ask, R5 each (2.55.2: any amount short).
 */
const BOOST_DOCS = () => { const d = { ...PAID_UP(), [P]: { ...docs[P], boost: { on: true } } }, m = `${P}/members/BP-0104`; d[m] = { ...d[m], calls: { ...(d[m].calls || {}), 'L-0007': 'paid' }, credit: 60 }; return d; };
let gave = false; // after "Use R20": Home shows what Jabu gave, and R40 paid ahead
const BOOST_MEMBER = { memberBoost: (x) => {
  if (x.op === 'give') { gave = true; docs[`${P}/members/BP-0104`] = { ...docs[`${P}/members/BP-0104`], credit: 40 }; return { ok: true, amount: 20, credit: 40 }; }
  if (gave) return { asks: [], mine: [{ no: 'C-0006', person: 'Mavis N.', gave: 20, back: 0, state: 'giving' }] };
  return { asks: [{ no: 'C-0006', person: 'Mavis N.', amount: 20, until: Date.now() + 6 * 864e5, credit: true }], mine: [] };
} };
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
/** Clips to share on WhatsApp, not in the app's Help: saved in tools/posts/out/ (left out of git). */
const SHARE = {
  's-buddy': { title: 'Ask someone you trust to help (members)', member: 'BP-0104', start: 'home', docs: HOLD_DOCS, actions: { ...HOLD_ACTIONS, memberBuddy: { token: 'abcdefghjkmnpqrstuvw', amount: 75 }, buddyInfo: { name: 'Jabu', bp: 'BP-0104', amount: 75, levy: 75, bank: { bank: 'Sample Bank', accountName: 'Sample Society', accountNumber: '0000000000', branchCode: '000000' } } }, run: async (d) => {
    await d.say('Is your support on hold, and money tight? You can ask one person you trust to help.', 3600);
    await d.tap('[data-pick="help"]'); await d.tap('#pk-bud summary'); await d.say('Make your own private link. Only you choose who gets it.', 3000);
    await d.tap('#pk-budgo'); await d.wait(400); await d.scroll('#pk-bud .btn'); await d.say('Send it on WhatsApp to that one person.', 2600);
    await d.pg.goto(d.pg.url().split('?')[0] + '?buddy=abcdefghjkmnpqrstuvw'); await d.wait(900);
    await d.say('They see what is late and our bank details. They do not need to sign in.', 3200);
    await d.scroll('#bud-from'); await d.say('They pay, then add their name and the proof. An admin checks it, as always.', 3400);
    await d.end('You settle it between yourselves. Izandla Ziyagezana. Hands wash each other.');
  } },
  's-hold': { title: 'Your support is on hold: choose one (members)', member: 'BP-0104', start: 'home', docs: HOLD_DOCS, actions: HOLD_ACTIONS, run: async (d) => {
    await d.say('If your family\u2019s support is on hold, Home now gives you three choices. Only our admins see your answer.', 4200);
    await d.scroll('#holdpick .pk-tabs'); await d.say('I am staying: choose a day to pay what is late. You can pay R75 at a time.', 3400);
    await d.tap('[data-pick="help"]'); await d.say('I need help: if money is tight, or there was a death in the family, an admin will contact you privately.', 4200);
    await d.tap('[data-pick="leave"]'); await d.say('I want to leave: you have 7 days to change your mind.', 3000);
    await d.tap('[data-pick="stay"]'); await d.tap('#pk-go'); await d.wait(400); await d.say('Your support is back 72 hours after everything late is paid.', 3000);
    await d.end('We would love you to stay. Siyabonga. Izandla Ziyagezana.');
  } },
  's-pot': { title: 'The boost pot (members)', member: 'BP-0104', start: 'home', docs: () => ({ ...PAID_UP(), [P]: { ...docs[P], pot: { on: true } } }), run: async (d) => {
    await d.say('Members voted yes to a boost pot. It helps a family when less than R15,000 comes in.', 4200);
    await d.tap('[data-go="pay"]');
    await d.scroll('#pay-potbox'); await d.say('When you pay, you can add R5. It is your choice, and never ticked for you.', 3800);
    await d.tap('#pay-potbox'); await d.say('Then pay the total you see here.', 2600);
    await d.say('The R5 is not paid back, and it does not change your own support.', 3400);
    await d.end('Thank you. Izandla Ziyagezana.');
  } },
  's-boost': { title: 'Help to finish (members)', member: 'BP-0104', start: 'home', docs: () => { gave = false; return BOOST_DOCS(); }, actions: BOOST_MEMBER, run: async (d) => {
    await d.say('When a contribution has ended below R15,000, members can help to finish. Members voted yes.', 4600);
    await d.scroll('#homeboost .boost'); await d.say('Home shows a gentle line: the family, and a small amount. This time R20.', 3800);
    await d.say('It is your choice. It never puts your support on hold.', 3000);
    await d.tap('[data-boostpay]'); await d.scroll('#pay-boostbox');
    await d.say('You can add it to a payment. From Home, the box is already ticked for you, and the total is shown.', 4200);
    await d.go('home'); await d.scroll('#homeboost .boost');
    await d.say('Or, if you owe nothing and have money paid ahead, you can use that. Tap, then tap again.', 3800);
    await d.tap('[data-boostuse]'); await d.tap('[data-boostuse]'); await d.wait(500);
    await d.say('What late members pay goes to the family first.', 2800);
    await d.say('Once the family has R15,000, or has had its last payment, what late members pay is given back to you, up to what you gave.', 7000);
    await d.say('It comes back as money paid ahead.', 2400);
    await d.end('Thank you for helping the family reach R15,000. Izandla Ziyagezana.');
  } },
  's-one': { title: 'One contribution at a time (members)', member: 'BP-0104', start: 'home', docs: () => ({ ...LINE_DOCS(), ...PAID_UP() }), run: async (d) => {
    await d.say('Sometimes more than one death is approved in the same week. New contributions now open one at a time.', 4200);
    await d.say('Home shows what you owe, for whom, and the day it is due.', 3000);
    await d.say('You have 5 days to pay R75. The next new contribution opens only after that.', 3600);
    await d.tap('#owecard [data-go="pay"]');
    await d.say('Tap Pay now, and use your BP number as the reference.', 2800);
    await d.end('If you still owe an older contribution, please pay that one first. Siyabonga. Izandla Ziyagezana.');
  } },
};
const ADMIN = {
  'a-holds': { title: 'Members on hold: talk to them', actions: HOLDS, run: async (d) => {
    await d.say('Members on hold now choose in the app: I am staying, I need help, or I want to leave.', 3400); await d.tap('#todorows [data-tab="holds"]');
    await d.say('Want to leave: they have 7 days to change their mind. Phone them once. Nothing happens by itself.', 3800);
    await d.scroll('[data-htold="BP-0104"]'); await d.say('Asked for help: tap WhatsApp them. The private message is written for you.', 3400);
    await d.tap('#hd-BP-0104 >> xpath=../summary'); await d.say('Agree on a day together, at most 28 days away. Their support stays on hold until everything late is paid.', 4000);
    await d.scroll('[data-hcall="BP-0106"]'); await d.say('Their day has passed: send one kind reminder. There is no fine, and nobody is removed.', 3600);
    await d.end('Only full admins see this list. Please never post it in a group.');
  } },
  'a-line': { title: 'One contribution at a time', docs: LINE_DOCS, actions: LINE_ACTIONS, run: async (d) => {
    await d.say('Approve each death as before. The app now asks members for one new contribution at a time.', 3400); await d.tap('#botnav [data-nav="calls"]');
    await d.say('Money shows the contribution members are paying now.', 2600);
    await d.scroll('#inline'); await d.say('Next in line shows who is waiting, and about when each contribution opens.', 3400);
    await d.top(); await d.tap('#app [data-go="topay"]'); await d.tap('#app summary:has-text("C-0013")');
    await d.say('An approved request says it waits its turn. There is nothing to pay the family from yet.', 3400);
    await d.say('It opens by itself when the one before it has had its 5 days. You do not have to open the app.', 3600);
    await d.tap('#botnav [data-nav="calls"]'); await d.tap('#app summary:has-text("More")');
    await d.end('When it opens, share it with the group from Money, under More.');
  } },
  'a-boost': { title: 'Help to finish a family', docs: () => { boosted = 0; return { [P]: { ...docs[P], boost: { on: true } } }; }, actions: BOOST_ADMIN, run: async (d) => {
    await d.say('When a contribution has ended below R15,000, members can be asked to help finish.', 4000);
    await d.tap('#botnav [data-nav="calls"]'); await d.tap('#app [data-go="topay"]'); await d.tap('#app summary:has-text("C-0006")');
    await d.scroll('.ppboost'); await d.say('Open the approved request. Under Pay the family, tap Check help to finish.', 3600);
    await d.say('No payment to this family may be filled in and waiting when you start.', 3400);
    await d.tap('[data-pboost][data-op="check"]'); await d.scroll('.ppboost');
    await d.say('The app works out the amount: what is missing, shared by active members not on hold, rounded up to R5, at most R30.', 5000);
    await d.say('It is each member\'s choice, never owed, and never a hold. Once per death.', 3400);
    await d.tap('[data-pboost][data-op="start"]'); await d.tap('[data-pboost][data-op="start"]'); await d.wait(600);
    await d.scroll('.ppboost');
    await d.say('Members see it on Home and Pay for 7 days, or until the family can receive R15,000.', 4000);
    await d.say('Then pay the family as usual, with two approvers.', 2800);
    await d.end('Late contributions go to the family first, until it has R15,000 or its last payment. After that they go back to the helpers, up to what they gave.');
  } },
  'a-payment': { title: 'Check a payment', run: async (d) => {
    await d.say('To do is the first screen. Next thing to do: tap the big button.', 2600); await d.tap('#todorows [data-tab="payments"]');
    await d.say('Payments seen on the bank statement say so. Confirm them in one go here.', 3400);
    await d.scroll('.card.pay .pthumb, .card.pay'); await d.say('Open the proof. Check the amount, date and reference against the bank statement.', 3600);
    await d.scroll('.card.pay .swipe');
    await d.say('Right: slide to confirm. Wrong: tap Reject and say why.', 3200);
    await d.scroll('#todonext'); await d.say('At the end, this button opens the next list.');
    await d.end('Confirmed payments go into the money ledger by themselves.');
  } },
  'a-cash': { title: 'Record a payment', run: async (d) => {
    await d.say('Tap Money on the bottom bar.'); await d.tap('#botnav [data-nav="calls"]');
    await d.scroll('#app [data-go="quick"]'); await d.say('Tap Record a payment.'); await d.tap('#app [data-go="quick"]');
    await d.scroll('#qk-q'); await d.say('Find the member by BP number or name.'); await d.type('#qk-q', '101'); await d.tap('[data-qk]');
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
    await d.say('The app opens Record a payment with the slip, and reads it on this phone.', 3600);
    await d.pg.waitForSelector('#qk-x', { timeout: 90000 });
    await d.scroll('.qk-sug'); await d.say('It reads the amount, date and name, and asks: is this the same person?', 3800);
    await d.tap('[data-qkyes]');
    await d.scroll('.rec-seen'); await d.say('Yes fills in the form. Check the amount and date against the picture.', 3600);
    await d.scroll('button:has-text("Close this slip")'); await d.say('Not them? Search for the member. Not our payment? Close this slip.', 3800);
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
    await d.end('Tip: open the admin site in Chrome, tap the three dots, then Install app. Then Admin shows in the Share list.');
  } },
  // A made-up statement, read by a stand-in for the PDF reader (as in tests/screens/nav.cjs), against the made-up app figures.
  'a-bank': { title: 'Check the bank statement', init: statementReader, run: async (d) => {
    await d.say('Tap Money, then Check the bank statement.'); await d.tap('#botnav [data-nav="calls"]');
    await d.tap('#app [data-go="reconcile"]');
    await d.say('Choose the statement PDF from Capitec. It is read on this phone.', 3200);
    await d.tap('label[for="mc-f"]', { files: '#mc-f' });
    await d.scroll('#mc-out >> text=/member known, not in the app/'); await d.say('The app compares it with what it has: money in the bank but not in the app, and the other way round.', 4600);
    await d.scroll('#mc-seen'); await d.say('Payments it finds are marked "in the bank", so To do can confirm them in one go. Nothing changes until you save.', 5000);
    await d.scroll('[data-link]'); await d.say('Under it: money in the bank that is not linked to a member.', 3000);
    await d.tap('[data-link]'); await d.say('Tap Link to member, type the BP number, then Show.', 2800);
    await d.type('.rec input', '104'); await d.tap('.rec .row .mini');
    await d.scroll('.rec .plan'); await d.say('The app shows what they owe and where the money goes.', 3000);
    await d.scroll('.rec .btn'); await d.end('Link to this member files a payment to check. A different admin confirms it.');
  } },
  'a-find': { title: 'Find a member, or add one', run: async (d) => {
    await d.say('Tap Find on the bottom bar.'); await d.tap('#botnav [data-nav="find"]');
    await d.say('Type a name, a BP number or a cellphone number.'); await d.type('#fq', 'Thandi'); await d.wait(900);
    await d.say('Tap a name to open that member.', 2400);
    await d.pg.fill('#fq', ''); await d.wait(300);
    await d.say('Or tap a list: Fee not paid, No family list, Paused, On hold or Waiting list.', 4000); await d.tap('[data-filter="fee"]');
    await d.scroll('#f-all'); await d.say('Remind them all on WhatsApp, or download the list for Excel.', 3200);
    await d.tap('#app [data-go="add"]');
    await d.say('Add a member is at the end of Find. Type the names and cellphone number.', 3400);
    await d.type('#nm-n', 'Ayanda'); await d.type('#nm-s', 'Zungu'); await d.type('#nm-c', '072 555 0177'); await d.tap('#nm-go');
    await d.scroll('#nm-out .btn');
    await d.say('They get a BP number and a secret code. Send the welcome on WhatsApp.', 3400);
    await d.end('The code is shown only once, so send it straight away.');
  } },
  'a-doubles': { title: 'Undo a payment recorded twice', run: async (d) => {
    await d.say('To do shows Possible doubles when the same money may be recorded twice.', 3400);
    await d.tap('#todorows [data-tab="doubles"]');
    await d.say('It is one list: money recorded twice, people on two family lists, and possibly the same person.', 4200);
    await d.scroll('.card.dbl'); await d.say('Both payments sit side by side: who recorded each, when, and what it paid for.', 4000);
    await d.say('Here both have the same proof file. Open both proofs and check the bank statement.', 3800);
    await d.tap('[data-dundo="0:b"]'); await d.pg.waitForSelector('#ask');
    await d.say('Undo the extra one. The app first says what changes: the money comes out, and what it paid is owed again.', 4800);
    await d.type('#ask-i', 'Same slip as P-0431, one R75 on the statement');
    await d.say('Say why, and add a screenshot of the bank lines if you have one. One admin is enough.', 4000);
    await d.tap('#ask-ok'); await d.wait(800);
    await d.scroll('details.fold'); await d.tap('details.fold summary'); await d.down(260);
    await d.say('Pairs dealt with move to Done, with who decided and why.', 3000);
    await d.scroll('button:has-text("Both are real")'); await d.end('Two real payments? Tap Both are real, and add a note.');
  } },
  'a-family': { title: 'Approve a family change', run: async (d) => {
    await d.say('To do: tap Family changes. Another admin keyed these in.'); await d.tap('#todorows [data-tab="approvals"]');
    await d.say('Check the person against what the member asked for.', 2800);
    await d.end('Approve, or decline with a reason. You cannot approve your own change.');
  } },
  'a-code': { title: 'Send a member a sign-in link', run: async (d) => {
    await d.say('To do: tap Code requests. These members asked for a new secret code.', 3200); await d.tap('#todorows [data-tab="codes"]');
    await d.say('Tap Send sign-in link. The member chooses their own new code with it.'); await d.tap('[data-codesend]');
    await d.say('Send it on WhatsApp. It goes to the number we have on file.', 3000);
    await d.end('Never send a link to a different number. Admins never see codes.');
  } },
  'a-payout': { title: 'Pay a family', run: async (d) => {
    await d.say('To do: tap Support requests. An approved request has a Pay the family part.', 3400); await d.tap('#todorows [data-tab="requests"]');
    await d.scroll('h2.sec:has-text("Pay the family")'); await d.say('1. One admin fills in the amount and the bank details.', 3000);
    await d.scroll('button:has-text("I approve this payout")'); await d.say('2. Two of the approvers approve. A change clears the approvals.', 3000);
    await d.end('3. Pay at the bank, then record the bank reference.');
  } },
};

(async () => {
  const browser = await chromium.launch();
  const only = process.env.ONLY || '';
  fs.mkdirSync(TMP, { recursive: true });
  const issues = [];
  const record = async (side, name, v) => {
    delete docs[SENT];
    const extra = v.docs ? v.docs() : {}, was = Object.fromEntries(Object.keys(extra).map((k) => [k, docs[k]])); Object.assign(docs, extra);
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true, recordVideo: { dir: TMP, size: { width: W, height: H } } });
    await ctx.route('http://127.0.0.1:54321/**', async (r) => {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      const body = JSON.parse(r.request().postData() || '{}') || {}, fn = body.fn;
      const fake0 = { submitPayment: { payNo: 'P-0455', amount: 140 }, adminAddMember: { bp: 'BP-0111', status: 'active', code: '5307', invite: 'https://wa.me/?text=Welcome' },
        adminMember: { ok: true, invite: 'https://wa.me/?text=Your%20new%20code' }, ...(v.actions || {}) }[fn];
      // 2.55.0: an action can answer from what the page sent (help to finish: see, check, start), as in the screens check's mock.
      const fake = typeof fake0 === 'function' ? await fake0(body.data || {}) : fake0;
      // The payment just sent shows in Your payments as "Sent" (only in the video that sends it).
      if (fn === 'submitPayment' && v.member) docs[SENT] = { no: 'P-0455', bp: v.member, items: ['REG', 'L-0007'], amount: 140, paidOn: new Date().toISOString().slice(0, 10), method: 'EFT / app', file: 'slips/x.jpg', status: 'to-check', receivedAt: { $date: new Date().toISOString() } };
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
    try { await v.run(demo(pg, clock, clips)); } catch (e) { issues.push(`${name}: ${e.message.split('\n')[0]}`); }
    const endAt = clock() + 0.8; // stop the video just after the last step (closing the browser adds dead seconds)
    const vid = pg.video(); await ctx.close();
    for (const [k, d] of Object.entries(was)) { if (d) docs[k] = d; else delete docs[k]; }
    const out = v.share ? path.join(ROOT, '..', 'tools', 'posts', 'out', name + '.mp4') : path.join(ROOT, side, 'how', name + '.mp4');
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
  for (const [n, v] of Object.entries(SHARE)) if (!only || only === n) await go('member', n, { ...v, share: true });
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  const bad = issues.filter((x) => x.includes(': ')); if (bad.length) { console.log('\nPROBLEMS:\n' + [...new Set(bad)].join('\n')); process.exit(1); }
})();

module.exports = { MEMBER, ADMIN };

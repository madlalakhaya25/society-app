// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Member site. Everything goes through the society's server, which only ever returns this
// member's own data.
import { call, member, db, doc, getDoc, collection, query, where, getDocs, VERSION, trackView } from './backend.js';
import { SOCIETY_ID, SOCIETY_NAME, LANGUAGE_PICKER } from './config.js';
import { applyLook, setSocietyLook, chooseLook, hasOwnLook, lookPicker } from './ui.js';
import { LANGS, startLang, setLang, watch, getLang, locale, toEnglish, t } from './i18n.js';
import { planFor, defaultItems, quickSteps } from './money.js';

const $ = (id) => document.getElementById(id);
/** Sentence case for a stored word such as "pending": first letter capital, dashes as spaces. */
const sc = (s) => { const v = String(s ?? '').replace(/-/g, ' '); return v.charAt(0).toUpperCase() + v.slice(1); };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const SID = (() => { try { const q = new URLSearchParams(location.search).get('s'); if (q && /^[a-z0-9-]{3,40}$/.test(q)) sessionStorage.setItem('sid', q); const k = sessionStorage.getItem('sid'); return k && /^[a-z0-9-]{3,40}$/.test(k) ? k : SOCIETY_ID; } catch (e) { return SOCIETY_ID; } })();
let SOC = null, ME = null, NEXT = 'home';

/* ---------- small helpers ---------- */
let ldN = 0;
function busy(on, text) { ldN = Math.max(0, ldN + (on ? 1 : -1)); $('loadtxt').textContent = text || 'Loading…'; $('loader').classList.toggle('hide', !ldN); }
async function run(name, data, text) {
  busy(true, text);
  try { return await call(name, data); }
  finally { busy(false); }
}
function show(v) {
  const read = v === 'privacy'; // the privacy notice, opened from the start page just to read
  trackView(SID, 'm', v);
  if (read) v = 'popia';
  $('popia-accept').classList.toggle('hide', read);
  if (v === 'popia') { const r = !!(SOC && SOC.rulesVersion); $('rules-box').classList.toggle('hide', !r); $('rules-ok-l').classList.toggle('hide', !r); }
  document.querySelectorAll('section.card').forEach((s) => s.classList.toggle('hide', s.id !== 'v-' + v));
  if (v === 'join') paintJoin();
  if (v === 'how') paintHow();
  if (v === 'help') paintHelp();
  const h = document.querySelector('#v-' + v + ' h1'); if (h) h.focus();
  window.scrollTo(0, 0);
  backTop(v); histPush(v);
  if (v === 'home') { renderAcct(); outboxSend(); }
}
/** A "Back" button (with a left arrow) at the top of every screen except the start page (the "Back to start" link at the bottom stays). */
const PARENT = { newcode: 'signin' };
/** Screens that need a signed-in member. */
const MEMBER_ONLY = ['family', 'pay', 'report', 'history', 'me'];
function backTop(v) {
  const sec = $('v-' + v); if (!sec || v === 'home' || v === 'done') return;
  let b = sec.querySelector(':scope > .backtop');
  if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'back backtop'; sec.prepend(b); }
  b.setAttribute('data-go', PARENT[v] || 'home'); b.setAttribute('data-back', '1'); b.textContent = t('Back'); b.insertAdjacentHTML('afterbegin', '<svg class="i" aria-hidden="true"><use href="#i-back"/></svg>');
}
/* The phone's Back button: each screen is a history entry, so Back returns to the screen before it. */
let DEPTH = 0, POPPING = false;
const TRANSIENT = ['signin', 'popia']; // steps on the way to a screen: the screen replaces them, so Back does not return to a sign-in form
function histPush(v) {
  if (POPPING || (history.state && history.state.v === v)) return;
  if (history.state && TRANSIENT.includes(history.state.v)) { try { history.replaceState({ v, d: DEPTH }, '', location.href); } catch (e) { /* ignore */ } return; }
  DEPTH += 1;
  try { history.pushState({ v, d: DEPTH }, '', location.href); } catch (e) { /* ignore */ }
}
try { history.replaceState({ v: 'home', d: 0 }, '', location.href); } catch (e) { /* ignore */ }
window.addEventListener('popstate', (e) => {
  const st = e.state || { v: 'home', d: 0 }; DEPTH = st.d || 0; POPPING = true;
  let r = null;
  try { if (MEMBER_ONLY.includes(st.v)) r = needMember(st.v); else show(st.v || 'home'); } catch (x) { r = null; }
  Promise.resolve(r).catch(() => show('home')).finally(() => { POPPING = false; });
});
function fail(boxId, e) {
  const b = $(boxId); b.textContent = e.message || String(e);
  b.scrollIntoView({ block: 'center', behavior: 'smooth' }); // so the message is never off-screen on a small phone
  try { navigator.vibrate && navigator.vibrate([60, 40, 60]); } catch { /* not supported */ }
}
function today() { return new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10); }
function rid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
function mask(name) { // "Sipho Mokoena" -> "Sipho M." so a shoulder-glance shows less
  const p = String(name || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0] || '';
}
/* Photo or PDF: "Take a photo" and "Choose from phone" fill the same slot per form. */
const PICK = {};
document.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => $(b.dataset.pick).click(); });
for (const pre of ['pay', 'rep']) for (const id of [pre + '-cam', pre + '-file']) {
  $(id).onchange = () => {
    const f = $(id).files && $(id).files[0]; if (!f) return;
    $(id).value = ''; if (pre === 'pay') SHARED = null; usePick(pre, f);
  };
}
function clearPick(pre) { delete PICK[pre]; $(pre + '-prev').classList.add('hide'); }
/** Show a chosen (or shared) file as the proof for this form. */
function usePick(pre, f) {
  PICK[pre] = f;
  const box = $(pre + '-prev'), img = box.querySelector('img');
  box.classList.remove('hide'); box.querySelector('div').textContent = f.name || 'Photo added';
  img.classList.toggle('hide', !/^image\//.test(f.type));
  if (/^image\//.test(f.type)) img.src = URL.createObjectURL(f);
}
/** A 64-bit "difference hash" of a picture (16 hex characters): close for the same slip cropped, resized or screenshotted again. */
function dHash(img) {
  try {
    const c = document.createElement('canvas'); c.width = 9; c.height = 8;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 9, 8);
    const d = g.getImageData(0, 0, 9, 8).data, lum = (x, y) => { const i = (y * 9 + x) * 4; return d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; };
    let out = '';
    for (let y = 0; y < 8; y++) { let v = 0; for (let x = 0; x < 8; x++) v = (v << 1) | (lum(x, y) > lum(x + 1, y) ? 1 : 0); out += v.toString(16).padStart(2, '0'); }
    return out;
  } catch (e) { return ''; }
}
/** A proof shared into the app from the banking app or WhatsApp (Android, app on the home screen). */
let SHARED = null;
function readFile(pre) {
  return new Promise((ok, bad) => {
    const f = PICK[pre];
    if (!f) return bad(new Error('Please add a photo or PDF.'));
    if (!/^image\/|^application\/pdf$/.test(f.type)) return bad(new Error('Please use a photo or a PDF file.'));
    const shrink = /^image\/(jpeg|png|webp)$/.test(f.type) && f.size > 700e3;
    const r = new FileReader();
    r.onload = () => {
      if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return ok({ type: f.type, data: String(r.result).split(',')[1] });
      const img = new Image(); // large phone photos are made smaller before sending (faster on slow data)
      img.onload = () => {
        const phash = dHash(img); // a fingerprint of the picture: the admins see if the same slip comes back cropped or resized
        if (!shrink) return ok({ type: f.type, data: String(r.result).split(',')[1], phash });
        const k = Math.min(1, 1400 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        ok({ type: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.82).split(',')[1], phash });
      };
      img.onerror = () => bad(new Error('We could not read that photo. Please try another one.'));
      img.src = String(r.result);
    };
    r.onerror = () => bad(new Error('We could not read that file. Please try again.'));
    r.readAsDataURL(f);
  });
}

/* ---------- My account summary (home) ---------- */
let ACCT = null; // { calls, payments } for the signed-in member
/** A member who joined after a contribution was due does not owe it (the same rule the server uses). */
const msOf = (v) => (v && v.toMillis ? v.toMillis() : v && v.$date ? Date.parse(v.$date) || 0 : v ? Date.parse(v) || 0 : 0);
const joinedInTime = (c) => { const due = msOf(c.due), j = msOf(ME && ME.joinedAt); return !due || !j || j < due; };
async function loadAcct() {
  const [calls, mine] = await Promise.all([
    getDocs(query(collection(db, `societies/${SID}/calls`), where('open', '==', true))),
    getDocs(query(collection(db, `societies/${SID}/payments`), where('bp', '==', ME.bp))),
  ]);
  ACCT = { calls: keptOwing().concat(calls.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => !(ME.arrears || {})[c.id] && joinedInTime(c))), payments: mine.docs.map((d) => d.data()) };
  return ACCT;
}
/** Contributions that were closed while this member still owed them, kept owing by the admins: shown and paid like open ones, first. */
function keptOwing() {
  return Object.entries(ME.arrears || {}).filter(([id]) => !(ME.calls || {})[id]).map(([id, a]) => ({ id, person: a.person, amount: a.amount, openedAt: a.openedAt, due: a.due, open: false, kept: true }));
}
const ms = (t) => (t && t.toMillis ? t.toMillis() : 0);
/* ---------- a super admin viewing this page as a member (read only; backend.js and the server refuse every change) ---------- */
function stopViewing() { member.signOut(); location.replace(location.pathname + location.search); }
function viewEnded() { $('viewas-t').textContent = t('Viewing as {bp} has ended. Open it again from the admin page.', { bp: member.viewing }); show('home'); }
if (member.viewing) {
  $('viewas-t').textContent = t('Viewing as {bp} (read only)', { bp: member.viewing });
  $('viewas').classList.remove('hide');
  $('viewas-x').onclick = stopViewing;
}
$('signout').onclick = () => {
  if (member.viewing) return stopViewing();
  try { sessionStorage.removeItem('bp-hello-x'); } catch { /* ignore */ }
  member.signOut(); ME = null; ACCT = null; NEXT = 'home';
  renderAcct(); show('home');
};
async function renderAcct() {
  const box = $('acct');
  $('front').classList.toggle('hide', !!member.token); if (!member.token) paintFront();
  $('mebtn').classList.toggle('hide', !member.token); $('mebtn').textContent = member.token && ME ? ME.bp : t('My details');
  ['tile-me', 'tile-hist'].forEach((id) => $(id).classList.toggle('hide', !member.token));
  $('langrow').classList.toggle('hide', !LANGUAGE_PICKER || !!member.token); // signed in, the language is under My details
  if (!member.token) { box.classList.add('hide'); $('hello').classList.add('hide'); $('paynow').classList.add('hide'); $('notice').classList.add('hide'); nudge('tile-pay', 0); nudge('tile-family', 0); $('tile-pay').classList.remove('main'); return; }
  // Signed in: the one-time welcome has done its job; it stays up for this visit and is gone next time.
  try { localStorage.setItem('bp-welcome', '1'); } catch { /* ignore */ }
  try {
    if (!ME) await loadMe();
    if (!ME) { box.classList.add('hide'); return; }
    await loadAcct();
  } catch { box.classList.add('hide'); return; }
  // A warm hello for a signed-in member (closed for this visit with the x).
  let helloOff = false; try { helloOff = sessionStorage.getItem('bp-hello-x') === '1'; } catch { /* ignore */ }
  const first = String(ME.name || '').trim().split(/\s+/)[0];
  $('hello').classList.toggle('hide', helloOff || !first);
  if (first) { $('hello-h').textContent = t('Welcome, {name}', { name: first }); $('hello-p').textContent = t('We are glad you are with us. Thank you for standing together with your fellow members.'); }
  const pending = new Set(); ACCT.payments.forEach((p) => { if (p.status === 'to-check') (p.items || []).forEach((n) => pending.add(n)); });
  const fee = Number(SOC.regFee) > 0 && ME.status === 'active';
  const paid = (ME.regFee || {}).status === 'paid';
  const live = (ME.family || []).filter((p) => !p.deceasedAt).length;
  const owed = ACCT.calls.filter((c) => !(ME.calls || {})[c.id] && ME.status === 'active' && !pending.has(c.id)).length;
  const row = (ok, label, text) => `<div class="ar ${ok ? 'yes' : 'todo'}"><span class="ai" aria-hidden="true">${ok ? '✓' : '!'}</span><span class="al">${esc(label)}</span><b>${esc(text)}</b></div>`;
  const rows = [];
  if (fee) rows.push(paid ? row(true, 'Registration fee', 'Paid') : pending.has('REG') ? row(true, 'Registration fee', 'Being checked') : row(false, 'Registration fee', 'Not paid yet'));
  rows.push(live ? row(true, 'Family list', `${live} ${live === 1 ? 'person' : 'people'}`) : row(false, 'Family list', 'Not registered yet'));
  const levyN = Number(SOC.levy || 0), held = levyN > 0 ? Math.floor(Number(ME.credit || 0) / levyN) : 0;
  if (held > 0) rows.push(row(true, 'Paid ahead', t(held > 1 ? '{n} contributions covered' : '{n} contribution covered', { n: held })));
  else if (Number(ME.credit) > 0) rows.push(row(true, 'Credit', `R${ME.credit} for your next contribution`));
  rows.push(owed ? row(false, 'Contributions', `${owed} to pay`) : row(true, 'Contributions', 'All paid'));
  const hold = ME.onHold && ME.onHold.since;
  const pausedFee = fee && !paid && ms((ME.regFee || {}).due) && ms((ME.regFee || {}).due) < Date.now();
  const aheadCta = levyN > 0 && ME.status === 'active' && !pausedFee && held < 6
    ? (held ? `<button class="btn btn2" type="button" data-go="pay">${esc(t('Pay ahead'))}</button>`
      : `<div class="note" style="margin-top:10px"><p style="margin:0">${esc(t('Pay ahead so you do not have to pay each time someone passes away.'))}</p><button class="btn btn2" type="button" data-go="pay">${esc(t('Pay ahead'))}</button></div>`) : '';
  const need = [];
  if (fee && !paid) need.push(pending.has('REG') ? 'wait for your registration fee to be checked' : 'pay the registration fee');
  if (!live) need.push('register your family list');
  const paused = fee && !paid && ms((ME.regFee || {}).due) && ms((ME.regFee || {}).due) < Date.now();
  const dueTxt = paused ? new Date(ms(ME.regFee.due)).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) : '';
  const head = paused ? (pending.has('REG') ? '<p class="st paused"><b>Your membership is paused.</b> Thank you, your registration fee is being checked. An admin will reactivate you once it is confirmed.</p>'
      : `<p class="st paused"><b>Your membership is paused.</b> The R${esc(SOC.regFee)} registration fee was due by ${esc(dueTxt)}. Open "Pay a contribution" and send your proof of payment. An admin will reactivate you once it is checked.</p>`)
    : ME.status === 'waiting' ? '<p class="st wait">You are on the waiting list. An admin will let you know when a place opens.</p>'
    : hold ? '<p class="st paused">Your family’s support is on hold because a contribution is not paid yet.</p>'
    : need.length ? `<p class="st todo">To be fully active: ${esc(need.map((x) => t(x)).join(' ' + t('and') + ' '))}.</p>` : '<p class="st ok">✓ You are fully active. Your family is supported.</p>';
  const all = ACCT.payments.slice().sort((a, b) => ms(b.receivedAt) - ms(a.receivedAt));
  const hist = all.length ? `<button class="link inl" type="button" data-go="history">${esc(t('All my payments ({n})', { n: all.length }))}</button>` : '';
  renderPayNow({ fee, paid, paused, pending, dueTxt, owedCalls: ACCT.calls.filter((c) => !(ME.calls || {})[c.id] && ME.status === 'active' && !pending.has(c.id)) });
  const payLine = payStatLine(all);
  $('mebtn').textContent = ME.bp;
  const payCount = owed + (fee && !paid && !pending.has('REG') ? 1 : 0);
  nudge('tile-pay', payCount);
  $('tile-pay').classList.toggle('main', payCount > 0); // something is owed: Pay stands out
  nudge('tile-family', live ? 0 : '!');
  renderNotice();
  box.innerHTML = `<h2 class="sech" style="margin-top:6px">My account · ${esc(ME.bp)}</h2>${head.replace(/<\/p>$/, payLine + '</p>')}${rows.join('')}${hist}${hold && paused ? '<p class="note" style="margin-top:10px">Your family’s support is on hold because a contribution is not paid yet.</p>' : ''}${aheadCta}`;
  box.classList.remove('hide');
}

/** A gold card at the top when something is owed (uses what loadAcct already loaded; no new server call). */
function renderPayNow({ fee, paid, pending, owedCalls }) {
  const box = $('paynow'), day = (t) => (ms(t) ? new Date(ms(t)).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' }) : '');
  let text = '';
  if (fee && !paid && !pending.has('REG')) {
    const d = day((ME.regFee || {}).due); text = t('R{amount} registration fee.', { amount: SOC.regFee }) + (d ? ' ' + t('Due {date}.', { date: d }) : '');
    // A paused member usually owes a contribution too: show it here as well, with the total, so they pay both at once.
    if (owedCalls.length) {
      const sum = owedCalls.reduce((a, c) => a + Number(c.amount || SOC.levy || 0), 0);
      text += ' ' + (owedCalls.length === 1 ? t('Also R{amount} for the late {who}.', { amount: sum, who: owedCalls[0].person }) : t('Also {n} contributions, R{amount}.', { n: owedCalls.length, amount: sum }))
        + ' ' + t('Total: R{amount}.', { amount: sum + Number(SOC.regFee || 0) });
    }
  } else if (owedCalls.length) { const c = owedCalls[0], d = day(c.due); text = t('R{amount} contribution for the late {who}.', { amount: c.amount || SOC.levy, who: c.person }) + (d ? ' ' + t('Due {date}.', { date: d }) : '') + (owedCalls.length > 1 ? ' ' + t('And {n} more.', { n: owedCalls.length - 1 }) : ''); }
  if (!text) { box.classList.add('hide'); return; }
  box.innerHTML = `<p>${esc(text)}</p><button class="btn" type="button" data-go="pay">Pay now</button>`;
  box.classList.remove('hide');
}
/** The latest payment's state, as the second line of the status card, so members can see it arrived (and do not send it again). */
function payStatLine(all) {
  const wait = all.find((p) => p.status === 'to-check');
  const done = all.find((p) => p.status === 'confirmed' && Date.now() - ms(p.decidedAt) < 7 * 864e5);
  const p = wait || done;
  if (!p) return '';
  // Held (2.6.0): it may be the same money as another payment of theirs, so an admin checks both before confirming it.
  const text = wait && wait.held ? t('Payment {no} (R{amount}) arrived. It looks like another payment of yours, so an admin is checking both. You do not need to send it again.', { no: p.no, amount: p.amount })
    : wait ? t('Payment {no} (R{amount}) arrived and is being checked. You do not need to send it again.', { no: p.no, amount: p.amount })
    : t('Thank you! Payment {no} (R{amount}) is confirmed.', { no: p.no, amount: p.amount });
  return `<span class="st-pay ${wait ? 'wait' : 'ok'}">${esc(text)}</span>`;
}
/** A small count on a home tile when something needs doing. */
function nudge(id, n) {
  const t = $(id); if (!t) return; let b = t.querySelector('.nudge');
  if (!n) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('span'); b.className = 'nudge'; t.appendChild(b); }
  b.textContent = n; b.setAttribute('aria-label', n === '!' ? 'Needs attention' : `${n} to pay`);
}
/** The admins' notice, until this member closes it (a new notice shows again). */
function renderNotice() {
  const n = SOC && SOC.notice, box = $('notice'); if (!box) return;
  const at = n && n.at && n.at.toMillis ? String(n.at.toMillis()) : n ? n.text.length + n.text.slice(0, 20) : '';
  let seen = ''; try { seen = localStorage.getItem('bp-notice') || ''; } catch { /* ignore */ }
  if (!n || !n.text || seen === at) { box.classList.add('hide'); return; }
  box.innerHTML = `<span class="ni" aria-hidden="true">📣</span><div><b>From the admins</b><p>${esc(n.text)}</p></div><button type="button" class="wx" aria-label="Close this notice">×</button>`;
  box.querySelector('button').onclick = () => { box.classList.add('hide'); try { localStorage.setItem('bp-notice', at); } catch { /* ignore */ } };
  box.classList.remove('hide');
}
/* ---------- society and member data ---------- */
async function loadSociety() {
  if (SOC) return SOC;
  if (!member.token) return {}; // the society's details are shown once signed in
  SOC = (await getDoc(doc(db, `societies/${SID}`))).data() || {};
  if (SOC.name) setName(SOC.name);
  setSocietyLook(SOC.look); paintLookPicker();
  return SOC;
}
/** "Colours" on the home page: this phone's own choice, or the society's look. */
function paintLookPicker() {
  lookPicker($('lookpick'), (l) => { chooseLook(l); $('lookreset').classList.remove('hide'); });
  $('lookreset').classList.toggle('hide', !hasOwnLook());
  $('lookreset').onclick = () => { chooseLook(''); paintLookPicker(); };
}
applyLook();
function setName(n) { $('sname').textContent = n; document.title = n; document.querySelectorAll('.socname').forEach((e) => { e.textContent = n; }); }
if (SOCIETY_NAME) setName(SOCIETY_NAME);
async function loadMe() {
  const bp = member.bp;
  if (!bp) return null;
  busy(true);
  try {
    await loadSociety();
    ME = (await getDoc(doc(db, `societies/${SID}/members/${bp}`))).data() || null;
    return ME;
  } finally { busy(false); }
}
const popiaOk = () => !!(ME && ME.popia && ME.popia.version === (SOC.popiaVersion || '1') && (!SOC.rulesVersion || (ME.rules && ME.rules.version === SOC.rulesVersion)));

/** Screens that need a signed-in member go through here: sign in -> privacy -> screen. */
async function needMember(v) {
  NEXT = v;
  if (member.viewing && !member.token) return viewEnded();
  if (!member.token) { $('si-step').textContent = v === 'report' ? 'Step 1 of 2' : 'Sign in'; show('signin'); if (!$('in-kept').classList.contains('hide')) setTimeout(() => $('in-code').focus(), 50); return; }
  if (!ME) await loadMe();
  if (!ME) { if (member.viewing) return viewEnded(); member.signOut(); return show('signin'); }
  if (!popiaOk() && !member.viewing) return show('popia'); // a super admin viewing the page sees it as it is, without accepting for the member
  return open(v);
}
function open(v) {
  if (v === 'family') renderFamily();
  if (v === 'pay') renderPay();
  if (v === 'report') renderReport();
  if (v === 'history') renderHistory();
  if (v === 'me') renderMe();
  show(v);
}

/* ---------- sign in and privacy ---------- */
const KEEP = 'bp-keep';
function keptMode(on) {
  $('in-kept').classList.toggle('hide', !on); $('f-bp').classList.toggle('hide', on); $('f-cell').classList.toggle('hide', on);
}
try {
  const k = JSON.parse(localStorage.getItem(KEEP) || 'null');
  if (k && k.bp && k.cell) { $('in-bp').value = k.bp; $('in-cell').value = k.cell; $('in-keep').checked = true; const n = String(k.bp).replace(/\D/g, ''); $('in-kept-bp').textContent = n ? 'BP-' + n.padStart(4, '0') : String(k.bp).toUpperCase(); keptMode(true); }
} catch { /* storage blocked: nothing to remember */ }
$('in-notme').onclick = () => { keptMode(false); $('in-bp').value = ''; $('in-cell').value = ''; $('in-keep').checked = false; try { localStorage.removeItem(KEEP); } catch { /* ignore */ } $('in-bp').focus(); };
function keepDetails() { // never the secret code
  try { if ($('in-keep').checked) localStorage.setItem(KEEP, JSON.stringify({ bp: $('in-bp').value.trim(), cell: $('in-cell').value.trim() })); else localStorage.removeItem(KEEP); } catch { /* ignore */ }
}
$('in-code-show').onclick = () => {
  const c = $('in-code'), on = c.type === 'password';
  c.type = on ? 'text' : 'password'; $('in-code-show').textContent = on ? 'Hide' : 'Show'; $('in-code-show').setAttribute('aria-pressed', String(on));
};
$('b-signin').onclick = async () => {
  $('e-signin').textContent = ''; $('b-help').classList.add('hide');
  try {
    const own = $('in-keep').checked; // "This is my own phone": stay signed in for 6 months
    const r = await run('memberSignIn', { sid: SID, bp: $('in-bp').value, cell: $('in-cell').value, code: $('in-code').value, ...(own ? { trusted: true } : {}) }, t('Signing in…'));
    member.set(r.token, own); // otherwise kept only until this tab closes (shared phones)
    keepDetails();
    $('in-code').value = ''; $('in-code').type = 'password'; $('in-code-show').textContent = 'Show';
    ME = null; await needMember(NEXT);
  } catch (e) { fail('e-signin', e); offerHelp(); }
};
/** The society's help number (empty if it has none), asked once. */
async function helpCell() {
  if (HELP === null) { try { HELP = (await call('helpInfo', { sid: SID })).helpCell || ''; } catch { return ''; } }
  return HELP;
}
/** Point a "WhatsApp an admin" button at the help number with a first message; hidden when the society has no help number. */
async function waAdmin(id, text) {
  const n = await helpCell(), a = $(id); if (!a) return false;
  a.classList.toggle('hide', !n);
  if (n) a.href = `https://wa.me/27${n.slice(1)}?text=${encodeURIComponent(text)}`;
  return !!n;
}
function paintHelp() {
  const who = ME ? ` My BP number is ${ME.bp}.` : '';
  waAdmin('help-wa', `Sawubona, I need help with the member page.${who}`).then((ok) => $('help-nowa').classList.toggle('hide', ok));
}
/** After a failed sign-in: a WhatsApp button to the society's help number (hidden if the society has not set one). The error message stays as it is. */
let HELP = null;
async function offerHelp() {
  if (!(await helpCell())) return;
  const typed = $('in-bp').value.trim(), digits = typed.replace(/\D/g, ''), bp = digits ? 'BP-' + digits.slice(0, 6).padStart(4, '0') : typed.slice(0, 12);
  const text = `Sawubona, I cannot sign in to the member page. My BP number is ${bp}.`;
  $('b-help').href = `https://wa.me/27${HELP.slice(1)}?text=${encodeURIComponent(text)}`; $('b-help').classList.remove('hide');
}
/* The one-time link from the invite message: BP number in the link, the last 4 digits of the cellphone typed here. */
let LINK = null;
$('b-link').onclick = async () => {
  $('e-link').textContent = '';
  const last4 = $('lk-last').value.replace(/\D/g, '');
  if (last4.length !== 4) { $('e-link').textContent = t('Please type the 4 digits.'); return; }
  try {
    const own = $('lk-keep').checked;
    const r = await run('memberLinkSignIn', { sid: SID, bp: LINK.bp, k: LINK.k, last4, ...(own ? { trusted: true } : {}) }, t('Signing in…'));
    member.set(r.token, own); $('lk-last').value = ''; LINK = null; ME = null; await needMember('home');
  } catch (e) { fail('e-link', e); }
};
$('b-newcode').onclick = async () => {
  $('e-newcode').textContent = ''; $('nc-done').classList.add('hide');
  if (!$('nc-bp').value.trim() || !$('nc-cell').value.trim()) { $('e-newcode').textContent = t('Please type your BP number and your cellphone number.'); return; }
  try {
    await run('requestNewCode', { sid: SID, bp: $('nc-bp').value, cell: $('nc-cell').value }, t('Sending…'));
    $('nc-done').classList.remove('hide'); $('b-newcode').classList.add('hide');
  } catch (e) { fail('e-newcode', e); }
};
$('b-popia').onclick = async () => {
  $('e-popia').textContent = '';
  const needRules = !!(SOC && SOC.rulesVersion);
  if (needRules && !$('rules-ok').checked) { $('e-popia').textContent = 'Please tick the box to accept the updated rules.'; return; }
  if (!$('popia-ok').checked) { $('e-popia').textContent = 'Please tick the box to show you agree.'; return; }
  try { await run('acceptPopia', { agree: true, rules: needRules }, 'Saving…'); ME.popia = { version: SOC.popiaVersion || '1' }; if (needRules) ME.rules = { version: SOC.rulesVersion }; open(NEXT); }
  catch (e) { fail('e-popia', e); }
};

/* ---------- My family ---------- */
function renderFamily() {
  $('fam-who').textContent = `${ME.bp} · ${mask(ME.name + ' ' + ME.surname)}`;
  const hold = ME.onHold && ME.onHold.since;
  $('fam-hold').classList.toggle('hide', !hold);
  if (hold) $('fam-hold').textContent = 'Your family’s support is on hold because a contribution is not paid yet. Pay it to switch your support back on.';
  const people = [{ name: `${ME.name} ${ME.surname}`, role: 'Main member' }].concat(ME.family || []);
  const liveN = (ME.family || []).filter((p) => !p.deceasedAt).length, left = Math.max(0, 14 - liveN);
  const fc = $('fam-count');
  fc.textContent = !liveN ? '' : left ? (left === 1 ? t('{n} of 14 people on your list. 1 place left.', { n: liveN }) : t('{n} of 14 people on your list. {left} places left.', { n: liveN, left })) : t('Your list is full: 14 people.');
  fc.classList.toggle('hide', !liveN); fc.classList.toggle('full', !left);
  renderFamilyForm();
  $('fam-list').innerHTML = people.map((p) => `<li><div class="n">${esc(mask(p.name))}${p.requestNo ? '<span class="tag">Request ' + esc(p.requestNo) + '</span>' : ''}</div><div class="r">${esc(p.role === 'next-of-kin' ? 'Next of kin' : p.role === 'Main member' ? 'Main member' : 'Dependant')}${p.relationship ? ' · ' + esc(p.relationship) : ''}</div></li>`).join('')
    + (people.length === 1 ? '<li><div class="r">Only the main member can be supported until the family list is registered.</div></li>' : '');
}

/** Open: first time, or for 7 days after an admin allows changes (as with the old family form). */
function familyOpen() {
  const live = (ME.family || []).filter((p) => !p.deceasedAt);
  const until = ME.familyOpenUntil && ME.familyOpenUntil.toMillis ? ME.familyOpenUntil.toMillis() : 0;
  return !live.length || until > Date.now() || (lockAt() > Date.now() && (ME.regFee || {}).status === 'paid');
}
const RELS = ['Spouse', 'Son', 'Daughter', 'Mother', 'Father', 'Brother', 'Sister', 'Grandchild', 'Grandmother', 'Grandfather', 'Aunt', 'Uncle', 'Niece', 'Nephew', 'Cousin', 'Mother-in-law', 'Father-in-law', 'Other'];
function famRow(i, nok) {
  const sn = ME && ME.surname && !/\//.test(ME.surname) ? ME.surname : '';
  return `<div class="frow${nok ? ' nok' : ''}" data-row="${i}">
    <div class="fhead">${nok ? 'Next of kin' : 'Person ' + i}</div>
    <input type="hidden" data-f="role" value="${nok ? 'next-of-kin' : 'dependent'}">
    <input type="text" data-f="name" placeholder="First name(s)" autocomplete="off" aria-label="First name(s)">
    <input type="text" data-f="surname" placeholder="Surname" value="${esc(sn)}" autocomplete="off" aria-label="Surname">
    <select data-f="relationship" aria-label="Relationship to you"><option value="">Relationship…</option>${RELS.map((r) => `<option value="${r}">${r}</option>`).join('')}</select>
    ${nok ? '<input type="tel" inputmode="tel" data-f="cell" placeholder="Cellphone (optional)" aria-label="Cellphone number">' : ''}</div>`;
}
const draftKey = () => 'bp-fam-draft-' + (ME && ME.bp);
function saveDraft() {
  try { sessionStorage.setItem(draftKey(), JSON.stringify([...$('fam-rows').querySelectorAll('.frow')].map((f) => Object.fromEntries([...f.querySelectorAll('[data-f]')].map((i) => [i.dataset.f, i.value]))))); } catch { /* ignore */ }
}
function restoreDraft() {
  try {
    const d = JSON.parse(sessionStorage.getItem(draftKey()) || 'null'); if (!Array.isArray(d)) return;
    const rows = [...$('fam-rows').querySelectorAll('.frow')];
    while (rows.length < d.length) { $('fam-rows').insertAdjacentHTML('beforeend', famRow(rows.length + 1, false)); rows.push($('fam-rows').lastElementChild); }
    d.forEach((v, i) => rows[i] && rows[i].querySelectorAll('[data-f]').forEach((el) => { if (v[el.dataset.f] != null && el.dataset.f !== 'role') el.value = v[el.dataset.f]; }));
  } catch { /* ignore */ }
}
function lockAt() { const t = SOC && SOC.familyLockAt; return t && t.toMillis ? t.toMillis() : 0; }
function renderFamilyForm() {
  const locked = lockAt() && Date.now() >= lockAt();
  const open = !locked && familyOpen();
  $('fam-open').classList.toggle('hide', !open);
  $('fam-closed').classList.toggle('hide', open || locked);
  $('fam-locked').classList.toggle('hide', !locked);
  if (locked) waAdmin('fam-wa', `Sawubona, I would like to change my family list. My BP number is ${ME.bp}.`);
  const note = $('fam-locknote');
  note.classList.toggle('hide', locked || !lockAt());
  if (lockAt() && !locked) note.textContent = `Family lists close on ${new Date(lockAt() - 60000).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })} at ${new Date(lockAt() - 60000).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}. After that only admins can add or change people.`;
  $('e-fam').textContent = ''; $('fam-ok').checked = false; $('fr-out').classList.add('hide');
  if (!open) return;
  const live = (ME.family || []).filter((p) => !p.deceasedAt);
  const hasNok = live.some((p) => p.role === 'next-of-kin');
  let n = 0;
  const room = Math.max(0, 14 - live.length), nokRow = !hasNok && room > 0;
  $('fam-rows').innerHTML = (nokRow ? famRow(0, true) : '') + Array.from({ length: Math.min(3, room - (nokRow ? 1 : 0)) }, () => famRow(++n, false)).join('');
  $('fam-more').classList.toggle('hide', live.length + $('fam-rows').querySelectorAll('.frow').length >= 14);
  restoreDraft();
  $('fam-rows').oninput = saveDraft; $('fam-rows').onchange = saveDraft;
  $('fam-more').onclick = () => {
    if (live.length + $('fam-rows').querySelectorAll('.frow').length >= 14) { $('e-fam').textContent = t('Your list is full: 14 people.'); return; }
    $('fam-rows').insertAdjacentHTML('beforeend', famRow(++n, false));
    if (live.length + $('fam-rows').querySelectorAll('.frow').length >= 14) $('fam-more').classList.add('hide');
  };
  const until = ME.familyOpenUntil && ME.familyOpenUntil.toMillis ? ME.familyOpenUntil.toMillis() : 0;
  if (live.length && until) $('fam-open-h').textContent = `You can add people until ${new Date(until).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })}. People already on your list stay on it.`;
}
$('b-fam').onclick = async () => {
  $('e-fam').textContent = '';
  const people = [...$('fam-rows').querySelectorAll('.frow')].map((f) => Object.fromEntries([...f.querySelectorAll('[data-f]')].map((i) => [i.dataset.f, i.value.trim()])))
    .filter((p) => p.name || p.relationship || p.cell);
  if (!people.length) { $('e-fam').textContent = 'Please add at least one person.'; return; }
  if (!$('fam-ok').checked) { $('e-fam').textContent = 'Please tick the box to confirm the information is true.'; return; }
  try {
    const r = await run('memberSaveFamily', { people, confirm: true }, 'Saving your family list…');
    try { sessionStorage.removeItem(draftKey()); } catch { /* ignore */ }
    ME = null; await loadMe(); renderFamily();
    $('fam-list').insertAdjacentHTML('beforebegin', `<div class="ok" id="fam-saved">Saved: ${r.added} ${r.added === 1 ? 'person' : 'people'} added. Thank you!</div>`);
    setTimeout(() => $('fam-saved')?.remove(), 6000);
  } catch (e) { fail('e-fam', e); }
};
$('b-fr').onclick = async () => {
  $('e-fr').textContent = ''; $('fr-out').classList.add('hide');
  try {
    await run('memberRequestAddPerson', { name: $('fr-n').value, surname: $('fr-s').value, relationship: toEnglish($('fr-r').value) }, t('Sending…'));
    $('fr-out').textContent = 'Sent. An admin will check and add this person.'; $('fr-out').classList.remove('hide');
    $('fr-n').value = ''; $('fr-s').value = ''; $('fr-r').value = '';
  } catch (e) { fail('e-fr', e); }
};

/* ---------- How-to videos (made from the made-up data of the screens check: tests/demos/record.cjs) ---------- */
const HOW = [['m-join', 'Join the society', 46, 400], ['m-signin', 'Sign in', 40, 330], ['m-pay', 'Pay and send proof', 40, 350], ['m-family', 'Add your family', 34, 270], ['m-report', 'Report a death', 39, 310]];
function paintHow() {
  if ($('how-list').childElementCount) return;
  $('how-list').innerHTML = HOW.map(([f, title, sec, kb]) => `<details class="how"><summary><svg class="i" aria-hidden="true"><use href="#i-play"/></svg><span><b>${esc(t(title))}</b><small>${esc(t('{s} seconds · about {kb} KB', { s: sec, kb }))}</small></span></summary>
    <video controls playsinline preload="none" width="360" height="720"><source src="how/${f}.mp4" type="video/mp4"></video></details>`).join('');
  // Only one video plays at a time; closing a video stops it.
  $('how-list').querySelectorAll('details').forEach((d) => { d.ontoggle = () => { const v = d.querySelector('video'); if (d.open) { $('how-list').querySelectorAll('details[open]').forEach((o) => { if (o !== d) o.open = false; }); v.play().catch(() => {}); } else v.pause(); }; });
}

/* ---------- Join ---------- */
let JINFO = null;
/** The facts people ask first, from the society's own settings. */
async function joinFacts() {
  if (!JINFO) { try { JINFO = await call('joinInfo', { sid: SID }); } catch { JINFO = {}; } }
  return JINFO;
}
async function paintFront() {
  const j = await joinFacts(); if (!j.levy && !j.regFee) return;
  const R = (n) => 'R' + String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); // R15 000, as written in South Africa
  const f = (n, label) => `<div class="fact"><b>${n}</b><span>${t(label)}</span></div>`;
  $('facts').innerHTML = (j.regFee ? f(R(j.regFee), 'once, to join') : '') + (j.levy ? f(R(j.levy), 'when a death is approved') : '') + (j.payout ? f(R(j.payout), 'up to, for the family') : '') + f(j.family || 14, 'people on your family list');
}
async function paintJoin() {
  const j = await joinFacts();
  $('jn-cost').classList.toggle('hide', !j.regFee); if (j.regFee) $('jn-cost').textContent = t('Joining fee: R{n}, paid once', { n: j.regFee });
  // The main list is full: joining puts the person on the waiting list, so say so before they fill anything in.
  $('jn-full').classList.toggle('hide', !j.full);
  if (j.full) $('jn-full').innerHTML = `<b>${esc(t('All {max} places are taken.', { max: j.max }))}</b> ${esc(t('Add your name to the waiting list. You would be number {n}. We will tell you when a place opens.', { n: (j.waiting || 0) + 1 }))}`;
  $('b-join').textContent = j.full ? t('Add me to the waiting list') : t('Join');
}
// While Join is greyed out, the line under it says why.
$('jn-ok').onchange = () => { $('b-join').disabled = !$('jn-ok').checked; $('jn-why').classList.toggle('hide', $('jn-ok').checked); };
$('b-join').disabled = true;
let JOINED = null; // { bp, cell, code } until the new member opens their account; never stored on the phone
$('b-join').onclick = async () => {
  $('e-join').textContent = ''; $('jn-out').classList.add('hide');
  try {
    const name = $('jn-n').value, cell = $('jn-c').value;
    const r = await run('joinSociety', { sid: SID, name, surname: $('jn-s').value, cell }, 'Saving…');
    $('jn-form').classList.add('hide');
    if (r.already || !r.code) {
      $('jn-out').innerHTML = `${esc(t('You are already a member. Your BP number is {bp}.', { bp: r.bp }))} ${esc(t('If you do not have your secret code, ask for a new one on the sign-in page.'))}`;
      $('jn-out').classList.remove('hide'); return;
    }
    JOINED = { bp: r.bp, cell, code: r.code };
    const first = String(name).trim().split(/\s+/)[0];
    $('jn-hi').textContent = t('Welcome, {name}. Your BP number is {bp}.', { name: first, bp: r.bp });
    $('jn-code').textContent = r.code;
    const digits = String(cell).replace(/\D/g, '').replace(/^27/, '0');
    const msg = `${SOC && SOC.name ? SOC.name + ': ' : ''}BP number ${r.bp}, secret code ${r.code}. Sign in at ${location.origin}${location.pathname}`;
    $('jn-wa').href = `https://wa.me/27${digits.slice(1)}?text=${encodeURIComponent(msg)}`;
    $('jn-next').textContent = r.status === 'waiting'
      ? t('The main list is full, so you are number {n} on the waiting list. An admin will let you know when a place opens.', { n: r.place || 1 })
      : t('Cover starts when an admin confirms your joining fee. Open your account to pay it and add your family.');
    $('jn-steps').classList.toggle('hide', r.status === 'waiting');
    $('jn-done').classList.remove('hide');
  } catch (e) { fail('e-join', e); }
};
$('b-jn-in').onclick = async () => {
  $('e-jn-in').textContent = '';
  if (!JOINED) return;
  try {
    const own = $('jn-keep').checked;
    const r = await run('memberSignIn', { sid: SID, bp: JOINED.bp, cell: JOINED.cell, code: JOINED.code, ...(own ? { trusted: true } : {}) }, t('Signing in…'));
    member.set(r.token, own);
    JOINED = null; ME = null; await needMember('home');
  } catch (e) { fail('e-jn-in', e); }
};

/* ---------- Pay ---------- */
let OWED = [];
/** Where each payment is: Sent -> Being checked -> Confirmed (the newest three). */
function trackHtml(list) {
  const recent = list.filter((p) => ['to-check', 'confirmed', 'rejected'].includes(p.status)).sort((a, b) => ms(b.receivedAt) - ms(a.receivedAt)).slice(0, 3);
  if (!recent.length) return '';
  const card = (p) => {
    const st = p.status === 'confirmed' ? 3 : 2, bad = p.status === 'rejected';
    const what = (p.items || []).map((n) => (n === 'REG' ? 'Registration fee' : /^ADV[1-6]$/.test(n) ? `${n[3]} contribution${n[3] > 1 ? 's' : ''} paid in advance` : n)).join(', ');
    const steps = ['Sent', 'Being checked', 'Confirmed'].map((t, i) => `<li class="${bad ? '' : i + 1 < st ? 'done' : i + 1 === st ? (st === 3 ? 'done' : 'now') : ''}"><i></i>${t}</li>`).join('');
    return `<div class="trk"><div class="th"><b>${esc(p.no)}</b> · R${esc(p.amount)} · ${esc(what)}</div>${bad ? '<p class="err" style="display:block;margin:8px 0 0">This payment was not accepted. Please speak to an admin.</p>' : `<ol class="steps">${steps}</ol>`}</div>`;
  };
  return '<h2 class="sech" style="margin-top:6px">My payments</h2>' + card(recent[0]) + `<button class="link inl" type="button" data-go="history">${esc(t('All my payments ({n})', { n: list.length }))}</button>`;
}
const partTxt = (o) => (o.part > 0 ? ` <span class="muted">(${esc(t('R{n} already paid', { n: o.part }))})</span>` : '');
let ROOM = 0;
const payAmount = () => Number(String($('pay-amt').value || '').replace(',', '.').replace(/[^\d.]/g, ''));
const payPlanItems = () => defaultItems(OWED, payAmount(), SOC.levy);
/** Where the money goes, in plain lines in the member's language (the same rule the server uses, money.js). */
function payPlanLines(plan) {
  const took = plan.took || {}, out = [];
  // Contributions are named after the person who passed away: members know the deaths by name, not by L-number.
  const who = (it) => (OWED.find((o) => o.no === it) || {}).person || '';
  (plan.paid || []).forEach((it) => out.push(['ok', it === 'REG' ? t('R{amount} for the registration fee', { amount: took[it] })
    : who(it) ? t('R{amount} for the late {name} ({id})', { amount: took[it], name: who(it), id: it }) : t('R{amount} for contribution {id}', { amount: took[it], id: it })]));
  Object.entries(plan.short || {}).forEach(([it, rest]) => out.push(['no', took[it] > 0
    ? (it === 'REG' ? t('R{amount} towards the registration fee: R{rest} still to pay', { amount: took[it], rest })
      : who(it) ? t('R{amount} towards the late {name} ({id}): R{rest} still to pay', { amount: took[it], name: who(it), id: it, rest }) : t('R{amount} towards contribution {id}: R{rest} still to pay', { amount: took[it], id: it, rest }))
    : (it === 'REG' ? t('The registration fee is not paid yet: R{rest} still to pay', { rest })
      : who(it) ? t('The late {name} ({id}): not paid yet, R{rest} still to pay', { name: who(it), id: it, rest }) : t('Contribution {id} is not paid yet: R{rest} still to pay', { id: it, rest }))]));
  const l = Number(SOC.levy || 0), c = Number(plan.credit || 0), n = l > 0 && c % l === 0 ? c / l : 0;
  if (c > 0) out.push(['ahead', n === 1 ? t('R{amount} kept for your next contribution', { amount: c }) : n > 1 ? t('R{amount} kept for your next {n} contributions', { amount: c, n }) : t('R{amount} kept for later contributions', { amount: c })]);
  if (plan.roundup > 0) out.push(['fund', t('R{amount} round-up kept by the fund', { amount: plan.roundup })]);
  return out;
}
const MARK = { ok: '✓', no: '…', ahead: '➜', fund: '+' };
function payShow() {
  const a = payAmount(), box = $('pay-plan');
  if (!(a > 0)) { box.innerHTML = ''; return; }
  const its = payPlanItems();
  if (!its.length) { box.innerHTML = ''; return; }
  const plan = planFor(a, its, OWED, { regFee: SOC.regFee, levy: SOC.levy });
  box.innerHTML = `<ul class="plan">${payPlanLines(plan).map(([k, x]) => `<li class="pl-${k}"><b aria-hidden="true">${MARK[k]}</b> ${esc(x)}</li>`).join('')}</ul>`;
}
async function renderPay() {
  $('e-pay').textContent = ''; clearPick('pay');
  $('pay-who').textContent = `${ME.bp} · ${mask(ME.name + ' ' + ME.surname)}`;
  document.querySelectorAll('input[name="pay-how"]').forEach((r) => { r.checked = r.value === 'EFT'; }); // most members pay by EFT or in the banking app
  if (SHARED) usePick('pay', SHARED); // a proof shared from the banking app or WhatsApp
  busy(true);
  try {
    const [calls, mine] = await Promise.all([
      getDocs(query(collection(db, `societies/${SID}/calls`), where('open', '==', true))),
      getDocs(query(collection(db, `societies/${SID}/payments`), where('bp', '==', ME.bp))),
    ]);
    const pending = new Set(), pendNos = [];
    mine.docs.forEach((d) => { const p = d.data(); if (p.status === 'to-check') { (p.items || []).forEach((n) => pending.add(n)); pendNos.push(p.no); } });
    OWED = [];
    // Part payments already confirmed (a short payment stays unpaid until topped up): only the rest is still to pay.
    const partOf = (no) => Math.max(0, Number((ME.part || {})[no] || 0));
    // Credit that payments waiting for a check would add (their stored plan, or ADVn for older ones): at most 6 contributions held.
    const levy = Number(SOC.levy || 0), paused = ME.status === 'active' && Number(SOC.regFee) > 0 && SOC.regFeeLive !== false && (ME.regFee || {}).status !== 'paid' && (ME.regFee || {}).due && ME.regFee.due.toMillis && ME.regFee.due.toMillis() < Date.now();
    const waitingCredit = mine.docs.reduce((t, d) => { const p = d.data(); if (p.status !== 'to-check') return t; return t + (p.plan ? Number(p.plan.credit || 0) : (p.items || []).filter((x) => /^ADV[1-6]$/.test(x)).reduce((a, x) => a + Number(x[3]) * levy, 0)); }, 0);
    ROOM = levy > 0 && ME.status === 'active' ? Math.max(0, 6 * levy - Number(ME.credit || 0) - waitingCredit) : 0;
    const canAhead = ROOM >= levy && levy > 0 && !paused;
    if (Number(SOC.regFee) > 0 && ME.status === 'active' && (ME.regFee || {}).status !== 'paid' && !pending.has('REG')) {
      const due = (ME.regFee || {}).due, ms = due && due.toMillis ? due.toMillis() : 0;
      const when = ms ? new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '';
      OWED.push({ no: 'REG', label: 'Once-off registration fee' + (when ? (ms < Date.now() ? ` (was due by ${when})` : ` (pay by ${when})`) : ''), amount: Number(SOC.regFee) - partOf('REG'), part: partOf('REG') });
    }
    // Oldest contribution first: the order the money pays them in (the server's rule).
    keptOwing().concat(calls.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => !(ME.arrears || {})[c.id] && joinedInTime(c))).sort((a, b) => (ms(a.openedAt) - ms(b.openedAt)) || String(a.id).localeCompare(String(b.id))).forEach((c) => {
      const full = Number(c.amount || SOC.levy);
      if (!(ME.calls || {})[c.id] && !pending.has(c.id) && ME.status === 'active') OWED.push({ no: c.id, person: c.person || '', label: `Bereavement contribution for the late ${c.person}`, amount: full - partOf(c.id), full, part: partOf(c.id) });
    });
    OWED.forEach((o) => { if (o.no === 'REG') o.full = Number(SOC.regFee); });
    // What they owe, as a list (no ticks): the amount they type pays it in this order.
    $('pay-owed').innerHTML = OWED.map((o) => `<p class="oneowe"><span class="amt">R${esc(o.amount)}</span> · <span>${esc(o.label)}</span>${partTxt(o)}</p>`).join('');
    $('pay-uptodate').classList.toggle('hide', !(OWED.length === 0 && canAhead));
    $('pay-uptodate').textContent = t('You are up to date.') + ' ' + t('Pay ahead so you do not have to pay each time someone passes away.');
    $('pay-none').classList.toggle('hide', OWED.length > 0 || canAhead);
    $('pay-track').innerHTML = trackHtml(mine.docs.map((d) => d.data()));
    // On hold: say so here too. If the payment for it is already sent, support comes back when an admin confirms it.
    const hold = ME.onHold && ME.onHold.since;
    $('pay-hold').classList.toggle('hide', !hold);
    if (hold) $('pay-hold').textContent = pending.has(ME.onHold.callId) ? t('Your family’s support is on hold. It switches back on when an admin confirms your payment.') : t('Your family’s support is on hold because a contribution is not paid yet. Pay it to switch your support back on.');
    const notes = [((ME.regFee || {}).status === 'paid' ? 'Already paid: Registration fee.' : ''), (pendNos.length ? `Waiting for an admin to check: ${esc(pendNos.map((n) => n.replace('-', '-\u2060')).join(', '))}.` : '')].filter(Boolean);
    $('pay-other').innerHTML = notes.length ? `<div class="note">${notes.join('<br>')}</div>` : '';
    const b = SOC.bank || {};
    $('pay-bank').innerHTML = `<div class="refbig"><span>${esc(t('Your payment reference'))}</span><b>${esc(ME.bp)}</b><button class="cpy" type="button" data-copy="${esc(ME.bp)}" aria-label="Copy the reference">Copy</button><p>${esc(t('Type this as the reference when you pay, so we can find your payment on the bank statement.'))}</p></div>` + [['Bank', b.bank], ['Account name', b.accountName], ['Account no.', b.accountNumber, 1], ['Branch code', b.branchCode]]
      .filter((x) => x[1]).map((x) => `<div class="bk${x[2] ? ' hascpy' : ''}"><span>${esc(x[0])}</span><b>${esc(x[1])}</b>${x[2] ? `<button class="cpy" type="button" data-copy="${esc(x[1])}" aria-label="Copy ${esc(x[0])}">Copy</button>` : ''}</div>`).join('');
    $('pay-date').value = today(); $('pay-date').max = today();
    const owedTotal = OWED.reduce((t, o) => t + o.amount, 0);
    $('pay-total').textContent = 'R' + owedTotal; document.querySelector('#v-pay .totalbar').classList.toggle('hide', !owedTotal);
    $('pay-order').classList.toggle('hide', OWED.length < 2); // more than one thing owed: the money pays them from the top
    // Quick amounts fill the box (what you owe, then more ahead); the box can always be typed over.
    const quick = quickSteps({ owed: OWED, levy, room: canAhead ? ROOM : 0 });
    $('pay-quick').innerHTML = quick.map((q, k) => `<button class="mini alt" type="button" data-q="${k}">${esc(q.n === 0 ? t('What you owe R{n}', { n: q.amount }) : q.owed ? t('+{n} ahead R{amount}', { n: q.n, amount: q.amount }) : t('{n} ahead R{amount}', { n: q.n, amount: q.amount }))}</button>`).join('');
    $('pay-quick').querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => { $('pay-amt').value = quick[Number(b.dataset.q)].amount; payShow(); }; });
    $('pay-amt').value = owedTotal || (canAhead ? levy : '');
    $('pay-amt').oninput = payShow; payShow();
    $('pay-steps').classList.toggle('hide', !OWED.length && !canAhead);
  } finally { busy(false); }
}
$('b-pay').onclick = async () => {
  $('e-pay').textContent = '';
  try {
    const amount = payAmount();
    if (!(amount > 0)) throw new Error(t('Type the amount you paid.'));
    const items = payPlanItems();
    if (!$('pay-date').value) throw new Error('Please choose the date you paid.');
    const how = document.querySelector('input[name="pay-how"]:checked');
    if (!how) throw new Error('Please choose how you paid.');
    const file = await readFile('pay');
    // Only the amount is sent: the server uses it for what is owed (oldest first), or as paid ahead.
    const data = { rid: rid(), amount, paidOn: $('pay-date').value, method: how.value, file };
    const adv = items.map((x) => /^ADV([1-6])$/.exec(x)).filter(Boolean).map((m) => Number(m[1]))[0] || 0;
    const what = items.filter((x) => !/^ADV/.test(x)).map((x) => (x === 'REG' ? t('the registration fee') : x)).concat(adv ? [t(adv > 1 ? '{n} contributions in advance' : '{n} contribution in advance', { n: adv })] : []).join(', ');
    let r;
    try { r = await run('submitPayment', data, 'Sending your proof of payment…'); } catch (e) {
      // No signal: keep the payment on this phone and send it when the phone is back online (the same rid, so it is never sent twice).
      if (!e.network || !outboxSave(data)) throw e;
      clearPick('pay'); SHARED = null;
      return done(t('Saved on this phone'), t('Waiting for signal'), t('R{amount} for {what}. Membership: {bp}.', { amount, what, bp: ME.bp }),
        t('No signal right now. Your payment is saved on this phone and will be sent when you are back online.'));
    }
    clearPick('pay'); SHARED = null;
    done(t('Payment received'), t('Payment {no} received', { no: r.payNo }), t('R{amount} for {what}. Membership: {bp}.', { amount: r.amount, what, bp: ME.bp }),
      t('An admin will check your proof of payment and mark it as paid. Please keep your payment number.'));
  } catch (e) { fail('e-pay', e); }
};

/* ---------- Payments waiting for signal: kept on this phone and sent when it is back online ---------- */
const OUTBOX = 'bp-outbox';
function outboxSave(data) {
  try { localStorage.setItem(OUTBOX, JSON.stringify({ bp: ME && ME.bp, data, at: Date.now() })); outboxNote(); return true; } catch { return false; }
}
function outboxGet() { try { return JSON.parse(localStorage.getItem(OUTBOX) || 'null'); } catch { return null; } }
function outboxNote(text) {
  const box = $('outbox'), o = outboxGet(), msg = text || (o && ME && o.bp === ME.bp ? t('A payment is saved on this phone and will be sent when you are back online.') : '');
  box.textContent = msg; box.classList.toggle('hide', !msg);
}
let outboxBusy = false;
async function outboxSend() {
  if (member.viewing) return; // a payment saved on this phone is never sent while an admin views someone's page
  const o = outboxGet();
  if (!o || outboxBusy || !ME || o.bp !== ME.bp || !navigator.onLine) return outboxNote();
  outboxBusy = true;
  try {
    const r = await call('submitPayment', o.data);
    try { localStorage.removeItem(OUTBOX); } catch { /* ignore */ }
    outboxNote(t('Your saved payment was sent: {no}.', { no: r.payNo }));
  } catch (e) {
    if (!e.network) { try { localStorage.removeItem(OUTBOX); } catch { /* ignore */ } outboxNote(t('Your saved payment could not be sent: {why}', { why: e.message })); } else outboxNote();
  } finally { outboxBusy = false; }
}
window.addEventListener('online', () => { outboxSend(); });

/* ---------- Report a death, in three steps: who, date and certificate, check and send ---------- */
let REP = 1;
function repGo(n) {
  REP = n;
  [1, 2, 3].forEach((i) => $('rep-s' + i).classList.toggle('hide', i !== n));
  $('rep-bar').querySelectorAll('i').forEach((x, i) => x.classList.toggle('on', i < n));
  $('rep-step').textContent = t('Step {n} of 3', { n });
  $('rep-back').classList.toggle('hide', n === 1);
  ['e-rep1', 'e-rep2', 'e-report'].forEach((id) => { $(id).textContent = ''; });
  if (n === 3) repSummary();
  const h = $('rep-s' + n).querySelector('h2'); if (h) { h.setAttribute('tabindex', '-1'); h.focus(); }
  window.scrollTo(0, 0);
}
const repWho = () => document.querySelector('input[name="rep-person"]:checked');
function repSummary() {
  const w = repWho(), f = PICK.rep;
  const rows = [['Who', w ? w.dataset.name : ''], ['Date of death', dodWords()], ['Death certificate', f ? t('Added') : '']];
  $('rep-sum').innerHTML = rows.map(([k, v]) => `<dt>${esc(t(k))}</dt><dd>${esc(v)}</dd>`).join('');
}
function renderReport() {
  clearPick('rep'); $('rep-ok').checked = false;
  document.querySelectorAll('input[name="rep-when"]').forEach((r) => { r.checked = false; });
  $('rep-other').classList.add('hide'); $('rep-dod').value = ''; $('rep-echo').textContent = '';
  const fee = Number(SOC.regFee) > 0 && SOC.regFeeLive !== false && (ME.regFee || {}).status !== 'paid';
  const closed = SOC.supportOpen === false;
  $('rep-block').classList.toggle('hide', !fee && !closed);
  $('rep-block').textContent = closed ? 'Support is not open yet. Please speak to an admin.' : fee ? `Support is only open to members who have paid the once-off R${SOC.regFee} registration fee. Please pay it first, or speak to an admin.` : '';
  $('rep-form').classList.toggle('hide', fee || closed);
  const people = [{ id: 'main', name: `${ME.name} ${ME.surname}`, role: 'Main member', requestNo: ME.mainRequestNo }].concat((ME.family || []).filter((p) => !p.deceasedAt || p.requestNo));
  const role = (p) => (p.role === 'next-of-kin' ? 'Next of kin' : p.role === 'Main member' ? 'Main member' : 'Dependant') + (p.relationship ? ' · ' + p.relationship : '');
  $('rep-people').innerHTML = people.map((p) => `<label class="choice"><input type="radio" name="rep-person" value="${esc(p.id)}" data-name="${esc(p.name)}"${p.requestNo ? ' disabled' : ''}><span><em class="who"><b>${esc(p.name)}</b><small>${esc(p.requestNo ? t('Request {no}', { no: p.requestNo }) : role(p))}</small></em></span></label>`).join('');
  $('rep-dod').max = today();
  if (!$('rep-cell').value) $('rep-cell').value = ME.cell || '';
  if (!$('rep-name').value) $('rep-name').value = `${ME.name} ${ME.surname}`;
  repGo(1);
}
$('rep-next1').onclick = () => { if (!repWho()) return fail('e-rep1', new Error(t('Please choose the person who passed away.'))); repGo(2); };
$('rep-next2').onclick = () => {
  if (!dodValue()) return fail('e-rep2', new Error(t('Please choose the date of death.')));
  if (!PICK.rep) return fail('e-rep2', new Error(t('Please add a photo or PDF.')));
  repGo(3);
};
$('rep-back').onclick = () => repGo(Math.max(1, REP - 1));
$('b-report').onclick = async () => {
  $('e-report').textContent = '';
  try {
    const w = repWho(), dod = dodValue();
    if (!w) { repGo(1); return; }
    if (!dod) { repGo(2); return; }
    const file = await readFile('rep');
    const r = await run('submitRequest', { rid: rid(), personId: w.value, dateOfDeath: dod, claimant: $('rep-name').value, claimantCell: $('rep-cell').value, consent: $('rep-ok').checked, file }, 'Sending your request…');
    clearPick('rep');
    done(t('Request received'), t('Request {no} received', { no: r.requestNo }), t('For the late {who}. Membership: {bp}.', { who: w.dataset.name, bp: ME.bp }),
      t('Our admins will check a few details and phone you. Please keep your request number.'));
    ME = null; await loadMe();
  } catch (e) { fail('e-report', e); }
};

/* Date of death: Today, Yesterday or another date (as in the old form). */
function dayIso(back) { return new Date(Date.now() + 2 * 36e5 - back * 864e5).toISOString().slice(0, 10); }
function dodValue() {
  const w = document.querySelector('input[name="rep-when"]:checked');
  return !w ? '' : w.value === 'today' ? dayIso(0) : w.value === 'yesterday' ? dayIso(1) : $('rep-dod').value;
}
function dodWords() {
  const v = dodValue(); return v ? new Date(v + 'T12:00:00').toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
}
document.querySelectorAll('input[name="rep-when"]').forEach((r) => r.addEventListener('change', () => {
  $('rep-other').classList.toggle('hide', !(r.value === 'other' && r.checked));
  if (r.value === 'other') $('rep-dod').focus();
  $('rep-echo').textContent = dodWords();
}));
$('rep-dod').addEventListener('change', () => { $('rep-echo').textContent = dodWords(); });

/* ---------- My payments: every payment, newest first, and the credit paid ahead ---------- */
async function renderHistory() {
  $('hist-who').textContent = `${ME.bp} · ${mask(ME.name + ' ' + ME.surname)}`;
  $('hist-list').innerHTML = ''; $('hist-credit').innerHTML = '';
  busy(true);
  try { await loadAcct(); } catch (e) { $('hist-list').innerHTML = `<p class="err">${esc(e.message || String(e))}</p>`; return; } finally { busy(false); }
  // Contributions paid from money paid ahead are listed with the payments too, dated when the credit was used.
  const used = (id) => (ME.creditLog || []).find((c) => c.amount < 0 && c.reason === `Used for ${id}`);
  const fromCredit = Object.entries(ME.calls || {}).filter(([, v]) => v === 'credit').map(([id]) => {
    const u = used(id), at = u ? u.at : null;
    return { no: id, amount: u ? Math.abs(u.amount) : Number(SOC.levy || 0), credit: true, status: 'confirmed', receivedAt: at, paidOn: ms(at) ? new Date(ms(at)).toISOString().slice(0, 10) : '' };
  });
  const all = ACCT.payments.concat(fromCredit).sort((a, b) => ms(b.receivedAt) - ms(a.receivedAt));
  const label = { 'to-check': 'Being checked', confirmed: 'Confirmed', rejected: 'Not accepted' };
  const forTxt = (p) => (p.items || []).map((n) => (n === 'REG' ? t('Registration fee') : /^ADV[1-6]$/.test(n) ? t(n[3] > 1 ? '{n} contributions in advance' : '{n} contribution in advance', { n: n[3] }) : n)).join(', ');
  // A payment that was not the exact amount: what is still to pay (a short payment), or the extra kept as credit.
  const appliedTxt = (p) => {
    const a = p.status === 'confirmed' && p.applied; if (!a) return '';
    const bits = Object.values(a.short || {}).filter((v) => v > 0).map((v) => t('R{n} still to pay', { n: v }));
    if (a.credit > 0) bits.push(t('R{n} kept as credit', { n: a.credit }));
    return bits.length ? ' · ' + bits.join(' · ') : '';
  };
  // A stacked list, not a table: a table squeezes the columns on a phone (and more so with large text), so words broke mid-word.
  $('hist-list').innerHTML = all.length
    ? `<div class="plist">${all.map((p) => `<div class="prow"><div class="pl"><b>${esc(p.no)}</b><b class="pamt">R${esc(p.amount)}</b></div><div class="pfor">${esc(p.credit ? t('Contribution {id}', { id: p.no }) : forTxt(p))}${appliedTxt(p)}${p.recordedBy ? ' · ' + esc(t('An admin recorded it for you')) : ''}</div><div class="pl"><span class="muted">${esc(p.paidOn || '')}</span><span class="pst ${esc(p.status)}">${esc(p.credit ? t('Paid from money paid ahead') : p.status === 'to-check' && p.held ? t('Being checked with your other payment') : t(label[p.status] || sc(p.status)))}</span></div></div>`).join('')}</div>`
    : `<div class="empty"><span class="eic" aria-hidden="true"><svg class="i"><use href="#i-receipt"/></svg></span><p>${esc(t('No payments yet.'))}</p><button class="btn btn2" type="button" data-go="pay">${esc(t('Pay a contribution'))}</button></div>`;
  const cl = (ME.creditLog || []).slice().reverse();
  if (cl.length || Number(ME.credit) > 0) {
    $('hist-credit').innerHTML = `<h2 class="sech">${esc(t('Paid ahead: R{amount}', { amount: ME.credit || 0 }))}</h2><p class="hint">${esc(t('Money paid ahead pays your next contributions by itself.'))}</p>`
      + (cl.length ? `<div class="plist">${cl.map((c) => `<div class="prow"><div class="pl"><span>${esc(/^Used for (L-\d+)$/.test(c.reason) ? t('Used for contribution {id}', { id: c.reason.slice(9) }) : c.reason)}</span><b class="pamt">${c.amount < 0 ? '−' : '+'}R${esc(Math.abs(c.amount))}</b></div><div class="muted">${esc(ms(c.at) ? new Date(ms(c.at)).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : '')}</div></div>`).join('')}</div>` : '');
  }
}

/* ---------- My details: who you are, the colours and the language, and signing out ---------- */
function renderMe() {
  const cell = String(ME.cell || '').replace(/\D/g, ''), shown = cell.length >= 7 ? `${cell.slice(0, 3)} ••• ${cell.slice(-4)}` : cell;
  $('me-kv').innerHTML = [['BP number', ME.bp], ['Name', `${ME.name} ${ME.surname}`], ['Cellphone number', shown]]
    .filter((x) => x[1]).map(([k, v]) => `<dt>${esc(t(k))}</dt><dd>${esc(v)}</dd>`).join('');
  $('me-big').checked = bigText();
  $('me-idnow').classList.toggle('hide', !ME.idLast4);
  if (ME.idLast4) $('me-idnow').textContent = t('Saved: ID number ending {n}', { n: ME.idLast4 });
  $('e-me-id').textContent = ''; $('me-id').value = '';
  $('e-me-code').textContent = ''; $('me-codeok').classList.add('hide'); ['me-oldcode', 'me-newcode', 'me-newcode2'].forEach((id) => { $(id).value = ''; });
  paintLookPicker();
}
/* Bigger writing: kept on this phone, for members who find the words small. */
function bigText(on) {
  if (on !== undefined) { try { localStorage.setItem('bp-big', on ? '1' : ''); } catch { /* ignore */ } }
  let v = false; try { v = localStorage.getItem('bp-big') === '1'; } catch { /* ignore */ }
  document.documentElement.classList.toggle('big', v);
  return v;
}
bigText();
$('me-big').onchange = () => bigText($('me-big').checked);
$('b-me-code').onclick = async () => {
  $('e-me-code').textContent = ''; $('me-codeok').classList.add('hide');
  const old = $('me-oldcode').value.trim(), n1 = $('me-newcode').value.trim(), n2 = $('me-newcode2').value.trim();
  if (!old) { $('e-me-code').textContent = t('Please type your current secret code.'); return; }
  if (n1 !== n2) { $('e-me-code').textContent = t('The two new codes are not the same.'); return; }
  try {
    const r = await run('memberChangeCode', { oldCode: old, newCode: n1 }, 'Saving…');
    member.set(r.token, r.trusted); // this phone stays signed in with the new code
    ['me-oldcode', 'me-newcode', 'me-newcode2'].forEach((id) => { $(id).value = ''; });
    $('me-codeok').textContent = t('Your secret code was changed. Use the new one the next time you sign in.'); $('me-codeok').classList.remove('hide');
  } catch (e) { fail('e-me-code', e); }
};
$('b-me-id').onclick = async () => {
  $('e-me-id').textContent = '';
  try {
    const r = await run('memberSetId', { idNumber: $('me-id').value }, 'Saving…');
    ME.idLast4 = r.last4; renderMe();
  } catch (e) { fail('e-me-id', e); }
};

/* The "received" screen after a payment or a support request. */
function done(h, box, what, next) {
  $('ok-h').textContent = h; $('ok-box').textContent = box; $('ok-what').textContent = what; $('ok-next').textContent = next;
  const ic = $('ok-icon'); ic.classList.remove('go'); ic.querySelectorAll('i').forEach((x) => x.remove());
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (let i = 0; i < 14; i++) { const c = document.createElement('i'), a = (i / 14) * 6.283, r = 70 + Math.random() * 40; c.style.cssText = `--x:${Math.round(Math.cos(a) * r)}px;--y:${Math.round(Math.sin(a) * r)}px;--r:${Math.round(Math.random() * 360)}deg;animation-delay:${(Math.random() * 0.2).toFixed(2)}s`; if (!(i % 3)) c.className = 'c2'; ic.appendChild(c); }
  }
  void ic.offsetWidth; ic.classList.add('go');
  try { navigator.vibrate && navigator.vibrate([40, 30, 80]); } catch { /* not supported */ }
  $('ok-wa').href = 'https://wa.me/?text=' + encodeURIComponent(`${SOCIETY_NAME || 'Busizwe Phuthuma'}: ${box}. ${what} ${t('Please keep this number.')}`);
  show('done');
}

/* ---------- No sign-in needed ---------- */
$('b-status').onclick = async () => {
  $('e-status').textContent = ''; $('st-out').classList.add('hide');
  try {
    const r = await run('requestStatus', { sid: SID, no: $('st-no').value, cell: $('st-cell').value }, 'Checking…');
    $('st-out').innerHTML = `<p>Request ${esc(r.no)} for ${esc(mask(r.person))}</p><p>${esc(sc(t(r.status)))}</p>`; $('st-out').classList.remove('hide');
  } catch (e) { fail('e-status', e); }
};
$('b-find').onclick = async () => {
  $('e-find').textContent = ''; $('fd-out').classList.add('hide');
  try {
    const r = await run('findMyNumber', { sid: SID, cell: $('fd-cell').value, surname: $('fd-sur').value }, 'Looking…');
    $('fd-out').innerHTML = r.found.map((x) => `<p>${esc(x.name)}: <span class="receipt">${esc(x.bp)}</span></p><button class="btn" type="button" data-signbp="${esc(x.bp)}">${esc(t('Sign in with it'))}</button>`).join(''); $('fd-out').classList.remove('hide');
    // Straight on to sign in with the number just found: BP and cellphone filled in, only the secret code left to type.
    $('fd-out').querySelectorAll('[data-signbp]').forEach((b) => { b.onclick = () => {
      keptMode(false); $('in-bp').value = b.dataset.signbp.replace(/^BP-0*/, ''); $('in-cell').value = $('fd-cell').value;
      needMember('home').then(() => setTimeout(() => $('in-code').focus(), 50)).catch((e) => alertBox(e));
    }; });
  } catch (e) { fail('e-find', e); }
};

/* Tap to copy (account number and reference). */
document.addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-copy]'); if (!b) return;
  const v = b.dataset.copy;
  try { await navigator.clipboard.writeText(v); } catch {
    const t = document.createElement('textarea'); t.value = v; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch { /* ignore */ } t.remove();
  }
  b.textContent = 'Copied'; b.classList.add('done'); $('pay-copy-help').textContent = 'Copied: ' + v;
  try { navigator.vibrate && navigator.vibrate(25); } catch { /* not supported */ }
  setTimeout(() => { b.textContent = 'Copy'; b.classList.remove('done'); }, 1600);
});

/* Add to home screen. Android offers its own prompt; iPhones need the Share button. */
let DEFER = null;
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const instClosed = () => { try { return Date.now() - Number(localStorage.getItem('bp-inst-x') || 0) < 30 * 864e5; } catch { return false; } };
const instShow = () => { if (!standalone() && !instClosed()) $('inst').classList.remove('hide'); };
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); DEFER = e; instShow(); });
if (/iphone|ipad|ipod/i.test(navigator.userAgent)) instShow();
$('inst-x').onclick = () => { $('inst').classList.add('hide'); try { localStorage.setItem('bp-inst-x', String(Date.now())); } catch { /* ignore */ } };
$('inst-go').onclick = async () => {
  if (DEFER) { DEFER.prompt(); await DEFER.userChoice.catch(() => {}); DEFER = null; $('inst').classList.add('hide'); return; }
  const h = $('inst-help'); h.textContent = /iphone|ipad|ipod/i.test(navigator.userAgent) ? t('On an iPhone: tap the Share button in Safari, then “Add to Home Screen”.') : t('In Chrome: tap the menu (three dots, top right), then “Add to Home screen” or “Install app”.'); h.classList.remove('hide');
};
window.addEventListener('appinstalled', () => { $('inst').classList.add('hide'); $('tile-inst').classList.add('hide'); });
// Always there under "Other help" until the app is on the home screen: the browser does not always offer it (and never on an iPhone).
if (!standalone()) $('tile-inst').classList.remove('hide');
$('tile-inst').onclick = async () => {
  if (DEFER) { DEFER.prompt(); await DEFER.userChoice.catch(() => {}); DEFER = null; return; }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  $('inst').classList.remove('hide');
  const h = $('inst-help');
  h.textContent = ios ? t('On an iPhone: tap the Share button in Safari, then “Add to Home Screen”.') : t('In Chrome: tap the menu (three dots, top right), then “Add to Home screen” or “Install app”.');
  h.classList.remove('hide');
  $('inst').scrollIntoView({ behavior: 'smooth', block: 'center' });
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

/* ---------- navigation ---------- */
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-go]'); if (!t) return;
  const v = t.getAttribute('data-go');
  if (t.hasAttribute('data-back') && DEPTH > 0) { history.back(); return; }
  if (v === 'mine') needMember('home').catch((e) => alertBox(e));
  else if (MEMBER_ONLY.includes(v)) needMember(v).catch((e) => alertBox(e));
  else if (v === 'newcode') { $('nc-bp').value = $('in-bp').value; $('nc-cell').value = $('in-cell').value; $('e-newcode').textContent = ''; $('nc-done').classList.add('hide'); $('b-newcode').classList.remove('hide'); show(v); }
  else show(v);
});
function alertBox(e) { show('home'); const p = document.createElement('p'); p.className = 'err'; p.textContent = e.message || String(e); $('v-home').prepend(p); setTimeout(() => p.remove(), 6000); }
loadSociety().catch(() => {});
renderAcct();

/* An invite link carries only the BP number (/?bp=0101): fill it in, show the sign-in screen, and take it out of the address bar. */
try {
  const params = new URLSearchParams(location.search), q = params.get('bp');
  if (q !== null) {
    const n = q.replace(/\D/g, '').slice(0, 6), k = String(params.get('k') || '');
    if (n && /^[a-z0-9]{10,40}$/.test(k) && !member.token) { LINK = { bp: 'BP-' + n.padStart(4, '0'), k }; $('lk-bp').textContent = LINK.bp; $('in-bp').value = LINK.bp; keptMode(false); show('link'); }
    else if (n && !member.token) { keptMode(false); $('in-bp').value = 'BP-' + n.padStart(4, '0'); $('in-cell').value = ''; $('in-keep').checked = false; needMember('home'); }
    params.delete('bp'); params.delete('k'); const rest = params.toString();
    history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
  }
} catch { /* the address is left as it is */ }

/*
 * "Pay here" link in the group message (/?go=pay): straight to the pay screen (after signing in).
 * A proof shared from the banking app or WhatsApp arrives as /?share=1 (the service worker keeps the file): open the pay screen with it.
 */
(async () => {
  try {
    const params = new URLSearchParams(location.search), go = params.get('go'), share = params.get('share') === '1';
    if (go !== 'pay' && !share) return;
    if (share) {
      const c = await caches.open('shared'), r = await c.match('proof');
      if (r) { const b = await r.blob(); SHARED = new File([b], decodeURIComponent(r.headers.get('x-name') || 'proof'), { type: b.type || r.headers.get('content-type') || 'image/jpeg' }); await c.delete('proof'); }
    }
    params.delete('go'); params.delete('share'); const rest = params.toString();
    history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    needMember('pay').catch((e) => alertBox(e));
  } catch { /* stay on the start page */ }
})();

/* One-time welcome for members coming from the old page (closed for good once dismissed). */
try { if (!localStorage.getItem('bp-welcome') && !member.viewing) $('welcome').classList.remove('hide'); } catch { $('welcome').classList.remove('hide'); }
$('hello-x').onclick = () => { $('hello').classList.add('hide'); try { sessionStorage.setItem('bp-hello-x', '1'); } catch { /* ignore */ } };
$('welcome-x').onclick = () => { $('welcome').classList.add('hide'); try { localStorage.setItem('bp-welcome', '1'); } catch { /* ignore */ } };

{ const c = document.querySelector('.copy'); if (c) c.append(` Version ${VERSION}`); }

/* Language: the choice is kept on this phone. Text that the page adds later is translated as it appears. */
(async () => {
  const sel = $('lang'), mine = $('me-lang'); if (!sel) return;
  sel.innerHTML = mine.innerHTML = LANGS.map(([c, n]) => `<option value="${c}">${n}</option>`).join('');
  // With the picker off, members always see English; ?lang=zu (kept for this visit only) previews a language for reviewers.
  const preview = (() => { try { const q = new URLSearchParams(location.search).get('lang'); if (q) sessionStorage.setItem('bp-lang-preview', q); return sessionStorage.getItem('bp-lang-preview') || ''; } catch { return ''; } })();
  const l = LANGUAGE_PICKER ? startLang() : (LANGS.some(([c]) => c === preview) ? preview : 'en');
  $('langrow').classList.toggle('hide', !LANGUAGE_PICKER || !!member.token); // signed in, it is under My details
  $('me-langbox').classList.toggle('hide', !LANGUAGE_PICKER);
  sel.value = mine.value = l;
  if (l !== 'en') await setLang(l, { remember: false });
  sel.onchange = () => { mine.value = sel.value; setLang(sel.value); };
  mine.onchange = () => { sel.value = mine.value; setLang(mine.value); };
  watch();
})();

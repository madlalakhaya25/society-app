// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Member site. Everything goes through the society's server, which only ever returns this
// member's own data.
import { call, member, db, doc, getDoc, collection, query, where, getDocs, VERSION, trackView } from './backend.js';
import { SOCIETY_ID, SOCIETY_NAME, LANGUAGE_PICKER } from './config.js';
import { pressWait, applyLook, setSocietyLook, setSocietyLoader, chooseLook, hasOwnLook, lookPicker, icon, bigWriting, fieldError, watchUpdate, clearStop, showFail, failKind, FAIL_WORDS } from './ui.js';
import { fmtDay, fmtMonth, fmtWhen, rand } from './fmt.js';
import { LANGS, startLang, setLang, watch, getLang, toEnglish, t } from './i18n.js';
import { planFor, keepsRound, defaultItems, quickSteps, stillOwed, helpCounts, topUpWords } from './money.js';
import { listNameParts, nameCase } from './names.js';
import { waitFor, waitStop, mainEntry, entryOn, awayOn, firstListOf, listsLocked, threeOn, rulesWant, RULES_THREE, WAIT_DAYS } from './waiting.js';
import { SWAPS, NEXT_STEP, LEAVING, RULES_NEW_LINE, JOIN_WAIT, joinFrom, waitPhase, wordsFor } from './waitwords.js';
import { meTrouble, linkPlan, outReason, savedPays, savedPayAdd, savedPayDrop, savedPayTrouble, savedHelpLost } from './saved.js';
import { holdState, backAgain, paymentNews } from './holdtext.js';
import { holdLine as holdDays, holdLineHtml } from './holdline.js';
import { wayBack, firstPay } from './wayback.js';
import { statusCard, peopleNow, lastPayment, sentences } from './status.js';
import { dueFor, callDue, daysLeft } from './streak.js';
import { markSvg, bandSvg, candleSvg, helpedCalls, ownColour, ownRows, helperSvg, beadIcon, beadSign, stageLine, stageList } from './beads.js';
import { quietMarks, quietNow, quietState, quietSteps, quietCalled } from './quiet.js';
import { placeOf, putBack, stopPutBack } from './keepplace.js';
import { familyGroups, withSpouse, initials, shortNames, personSays, toldNo } from './familymap.js';
import { requestRows } from './reqlist.js';
import { boostTicks, helpOnly, ALL } from './boostpick.js';
import { payReasonText, payNext } from './payreasons.js';
import { askFor as refAsk, plan as refPlan, remember as refRemember, shown as refShown, KEY as REF_KEY } from './reftip.js';
import { markMenu, sideBySide, onWidth, payParts, keepInView, dropFile } from './wide.js';
import { shrinks, shrunkSize, smaller, QUALITY } from './slipsize.js';
import { recordedFor, CASH_DIFF } from './slipmatch.js'; // CASH_DIFF: the cash deposit fee
import { proofProblem, readAmount, askBig, payBigLine, cashPay, helpButton, helpMatch, bigSplit, dateWords, rowDated, callPerson, firstEmpty, askOwnPhone, repStepOf, boostMineLine, newsShown, cameraPhoto, depositAsk, stopNews, waitBar, giftRows, payHelps, helpMoves, lessMoved, earlyGifts, earlyKept } from './memberux.js';
// An amount for a sentence that already says "R{amount}": "1,500" (the same format as everywhere, rand in fmt.js).
const num = (n) => rand(n).replace('R', '');

const $ = (id) => document.getElementById(id);
// 2.80.0: each Home tile's bead icon (index.html data-bead), and the bead band at the top of Help. The quiet Home keeps the line
// icons: its candle is the only bead work there.
for (const e of document.querySelectorAll('.tic[data-bead]')) e.insertAdjacentHTML('beforeend', beadIcon(e.dataset.bead, { cls: 'not-quiet' }));
$('help-band').innerHTML = bandSvg(32);

/*
 * Language (2.55.14: started first, and Home waits for it). The sentences the page builds were sometimes made before the language
 * file had arrived, so parts of Home stayed in English ("You owe", "· due …") and could not be translated afterwards.
 */
const LANG_READY = (async () => {
  const sel = $('lang'), mine = $('me-lang'); if (!sel) return;
  sel.innerHTML = mine.innerHTML = LANGS.map(([c, n]) => `<option value="${c}">${n}</option>`).join('');
  // With the picker off, members always see English; ?lang=zu (kept for this visit only) previews a language for reviewers.
  const preview = (() => { try { const q = new URLSearchParams(location.search).get('lang'); if (q) sessionStorage.setItem('bp-lang-preview', q); return sessionStorage.getItem('bp-lang-preview') || ''; } catch { return ''; } })();
  const l = LANGUAGE_PICKER ? startLang() : (LANGS.some(([c]) => c === preview) ? preview : 'en');
  $('langrow').classList.toggle('hide', !LANGUAGE_PICKER || !!member.token); // signed in, it is under My details
  $('me-langbox').classList.toggle('hide', !LANGUAGE_PICKER);
  sel.value = mine.value = l;
  // A language chosen later: Home is drawn again, so its sentences are made in the new language too.
  const pick = (code) => setLang(code).then(() => { if (ME) renderAcct(); });
  sel.onchange = () => { mine.value = sel.value; pick(sel.value); };
  mine.onchange = () => { sel.value = mine.value; pick(mine.value); };
  watch();
  if (l !== 'en') await setLang(l, { remember: false });
})().catch(() => {});
/**
 * The short day and month names in the member's language (2.55.14, memberux.js dateWords): from the language files, because many
 * phones do not know isiZulu, isiXhosa, Sesotho or Setswana dates and wrote them in English.
 */
const dateWord = (w) => ({ Sun: t('Sun'), Mon: t('Mon'), Tue: t('Tue'), Wed: t('Wed'), Thu: t('Thu'), Fri: t('Fri'), Sat: t('Sat'), Jan: t('Jan'), Feb: t('Feb'), Mar: t('Mar'),
  Apr: t('Apr'), May: t('May'), Jun: t('Jun'), Jul: t('Jul'), Aug: t('Aug'), Sep: t('Sep'), Oct: t('Oct'), Nov: t('Nov'), Dec: t('Dec') })[w];
const inLang = (s) => (getLang() === 'en' ? s : dateWords(s, dateWord));
/** "Sun, 27 Dec" and "Sun, 27 Dec, 09:16" in the member's language (fmt.js writes them; the names come from the language files). */
const shortDay = (v) => (v ? inLang(fmtDay(v, 'en-ZA')) : '');
/** "3 Dec": the day and month alone, where the whole date stands beside it (the bar of a wait). */
const dayMon = (v) => shortDay(v).split(', ').pop().replace(/ \d{4}$/, '');
const whenDay = (v) => (v ? inLang(fmtWhen(v, 'en-ZA')) : '');
/** Sentence case for a stored word such as "pending": first letter capital, dashes as spaces. */
const sc = (s) => { const v = String(s ?? '').replace(/-/g, ' '); return v.charAt(0).toUpperCase() + v.slice(1); };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const SID = (() => { try { const q = new URLSearchParams(location.search).get('s'); if (q && /^[a-z0-9-]{3,40}$/.test(q)) sessionStorage.setItem('sid', q); const k = sessionStorage.getItem('sid'); return k && /^[a-z0-9-]{3,40}$/.test(k) ? k : SOCIETY_ID; } catch (e) { return SOCIETY_ID; } })();
let SOC = null, ME = null, NEXT = 'home';

/* ---------- small helpers ---------- */
let ldN = 0;
function busy(on, text) { ldN = Math.max(0, ldN + (on ? 1 : -1)); $('loadtxt').textContent = text || 'Loading…'; $('loader').classList.toggle('hide', !ldN); pressWait(ldN > 0); }
async function run(name, data, text) {
  busy(true, text);
  try { return await call(name, data); }
  finally { busy(false); }
}
function show(v) {
  if (v === 'how') { v = 'help'; $('help-vids').open = true; } // the how-to videos are a row in Help (old links still open them)
  if (!POPPING) leaving();
  famShut(); // 2.125.0: an open person belongs to My Family only
  if (v !== 'home' && member.token) homeLine('');
  const read = v === 'privacy'; // the privacy notice, opened from the start page just to read
  trackView(SID, 'm', v);
  if ($('v-' + v) && $('v-' + v).classList.contains('hide')) NEWS.here.clear(); // 2.122.2: another page: the good news on the last one is seen
  if (v !== 'home' && $('tilefail')) $('tilefail').innerHTML = ''; // 2.97.0: why another page could not open goes once a page opens
  if (read) v = 'popia';
  $('popia-accept').classList.toggle('hide', read);
  if (v === 'popia' || v === 'help' || v === 'join') paintWait();
  if (v === 'popia') { const r = !!(SOC && SOC.rulesVersion); $('rules-box').classList.toggle('hide', !r); $('rules-ok-l').classList.toggle('hide', !r); $('rules-new').classList.toggle('hide', !(r && !read && rulesChanged())); }
  document.querySelectorAll('section.card').forEach((s) => s.classList.toggle('hide', s.id !== 'v-' + v));
  if (v === 'join') paintJoin();
  if (v === 'help') { paintHelp(); if (!SOC) joinFacts().then(paintWait); }
  if (v === 'me') document.querySelectorAll('#v-me details.merow').forEach((d) => { d.open = false; }); // 2.49.0: the rows start closed
  const h = document.querySelector('#v-' + v + ' h1'); if (h) h.focus();
  window.scrollTo(0, 0);
  if (WAS && WAS.id === 'v-' + v) putBack($(WAS.id), WAS); else stopPutBack(); // 2.95.1: Back: as it was left (keepplace.js)
  WAS = null;
  if (v !== 'done') DONE_BACK = -1;
  markMenu(v);
  backTop(v); histPush(v);
  if (v === 'home') renderAcct().then(outboxSend);
}
/** A "Back" button (with a left arrow) at the top of every screen except the start page. 2.49.0: the only one (no second link at the bottom). */
const PARENT = { newcode: 'signin', history: 'pay' }; // every payment is opened from Pay (2.11.0)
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
/** 2.55.14: the screen of each history entry by its depth (AT[d]), so Back after "Payment received" can skip the steps just sent. */
let AT = ['home'];
/** 2.95.1: how each screen stood when it was left, by its depth (in memory only), and how the one Back opens now stood. */
const LEFT = [];
let WAS = null;
/** The screen shown now is being left: its scroll place and open rows are kept. */
function leaving() { const s = document.querySelector('section.card:not(.hide)'); LEFT[DEPTH] = s ? { id: s.id, ...placeOf(s) } : null; }
/** The first entry of the steps of Pay or Report a death that end at this depth: opened again, both start at their first step. */
function firstStep() { let d = DEPTH; while (d > 0 && AT[d - 1] === AT[DEPTH]) d -= 1; return d; }
const TRANSIENT = ['signin', 'popia']; // steps on the way to a screen: the screen replaces them, so Back does not return to a sign-in form
function histPush(v) {
  if (POPPING || (history.state && history.state.v === v)) return;
  if (history.state && TRANSIENT.includes(history.state.v)) { AT[DEPTH] = v; try { history.replaceState({ v, d: DEPTH, at: AT }, '', location.href); } catch (e) { /* ignore */ } return; }
  stepPush({ v });
}
/** A new history entry one deeper: a screen, or a step of Pay or Report a death ({ v, ps } or { v, rs }). */
function stepPush(state) {
  DEPTH += 1; AT[DEPTH] = state.v; AT.length = DEPTH + 1; LEFT.length = DEPTH;
  state = { ...state, at: AT }; // the screens before it: known again after a refresh
  try { history.pushState({ ...state, d: DEPTH }, '', location.href); } catch (e) { /* ignore */ }
}
/**
 * 2.95.1: after a refresh the member is on the screen they were on (opened at the end of this file), and Back still works: the browser
 * keeps each entry. "Payment received" goes to the screen before Pay; one that needs what was lost (a sign-in, a private link) is Home.
 */
const AGAIN = (() => {
  const s = history.state || {}, on = Number.isInteger(s.d) && s.d >= 0 && Array.isArray(s.at);
  if (on) { DEPTH = s.d; AT = s.at.slice(0, s.d + 1); }
  if (on && (['help', 'find', 'join', 'status'].includes(s.v) || (MEMBER_ONLY.includes(s.v) && member.token))) return s.v;
  if (on && s.v === 'done' && doneBack() >= 0) return s.v;
  AT[DEPTH] = 'home';
  try { history.replaceState({ v: 'home', d: DEPTH, at: AT }, '', location.href); } catch (e) { /* ignore */ }
  return '';
})();
try { history.scrollRestoration = 'manual'; } catch (e) { /* an old browser */ } // the screens are drawn late: keepplace.js scrolls
/**
 * 2.55.14: after "Payment received" or "Request received", Back goes to where the member was before Pay or Report a death (Home),
 * not to the steps that were just sent (it went to Pay step 1). DONE_BACK: that entry's depth (-1: none known); SKIP_TO: on the way.
 */
let DONE_BACK = -1, SKIP_TO = -1, DONE_FOR = ''; // DONE_FOR: whose "Payment received" it is; Back never shows it to another member
function doneBack() {
  for (let d = DEPTH; d >= 0; d -= 1) { if (!AT[d]) return -1; if (!['pay', 'report', 'done'].includes(AT[d])) return d; }
  return -1;
}
/** 2.95.1: which screen was asked for last: one still loading when the member goes somewhere else (Back pressed twice) is not shown. */
let ASKED = 0;
window.addEventListener('popstate', (e) => {
  const sent = !$('v-done').classList.contains('hide');
  leaving(); ASKED += 1;
  const st = e.state || { v: 'home', d: 0 }; DEPTH = st.d || 0; AT[DEPTH] = st.v || 'home';
  if (SKIP_TO >= 0) { const to = SKIP_TO; if (DEPTH > to) { history.go(to - DEPTH); return; } SKIP_TO = -1; }
  else if (!$('v-done').classList.contains('hide') && DONE_BACK >= 0 && DEPTH > DONE_BACK) { SKIP_TO = DONE_BACK; DONE_BACK = -1; history.go(SKIP_TO - DEPTH); return; }
  // 2.35.0: Back between the steps of Pay, while Pay is on screen: the step before, with what was typed kept.
  if (st.v === 'pay' && !$('v-pay').classList.contains('hide')) { payGo(st.ps || 1, false); return; }
  // 2.55.14: Report a death, the same: the step before, with what was typed kept; then Your requests, or Home. 2.125.0: st.rq: one request.
  if (st.v === 'report' && !$('v-report').classList.contains('hide')) { repBack(repStepOf(st), st.rq); return; }
  // 2.125.0: My Family: the person that was tapped (st.fp), or the family again.
  if (st.v === 'family' && !$('v-family').classList.contains('hide')) { famOne(st.fp, false); return; }
  // 2.95.1: back on a later step of Pay or Report a death from another screen: to the first step (it opens there), never from 1 to 2.
  if (['pay', 'report'].includes(st.v) && !st.rq && firstStep() < DEPTH) { history.go(firstStep() - DEPTH); return; }
  POPPING = true; WAS = sent ? null : LEFT[DEPTH];
  let r = null;
  try { if (MEMBER_ONLY.includes(st.v)) r = needMember(st.v); else show(st.v === 'done' && DONE_FOR !== WHOSE ? 'home' : st.v || 'home'); } catch (x) { r = null; }
  Promise.resolve(r).catch((x) => alertBox(x, st.v)).finally(() => { POPPING = false; });
});
function fail(boxId, e) {
  const b = $(boxId); b.textContent = e.message || String(e);
  b.scrollIntoView({ block: 'center', behavior: 'smooth' }); // so the message is never off-screen on a small phone
  try { navigator.vibrate && navigator.vibrate([60, 40, 60]); } catch { /* not supported */ }
}
function today() { return new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10); }
function rid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
function mask(name) { // "Sipho Mokoena" -> "Sipho M." so a shoulder-glance shows less; 2.20.2: "SIPHO MOKOENA" too (nameCase)
  const p = nameCase(name).split(' '); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0] || '';
}
/* Photo or PDF: "Take a photo" and "Choose from phone" fill the same slot per form. */
const PICK = {};
// Report a death (2.18.0): the certificate is added only after "I checked: the names on the certificate are the same".
document.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => { if (/^rep-/.test(b.dataset.pick) && !namesTicked()) return; $(b.dataset.pick).click(); }; });
// 'bank' (2.20.0): the optional bank confirmation letter on Report a death, step 3.
for (const pre of ['pay', 'rep', 'bank', 'bud', 'pl']) for (const id of [pre + '-cam', pre + '-file']) {
  $(id).onchange = () => {
    const f = $(id).files && $(id).files[0]; if (!f) return;
    $(id).value = ''; takePick(pre, f, id.endsWith('-cam') ? 'cam' : 'file');
  };
}
/** A file the member chose, photographed or (2.99.0, Pay on a computer) dropped on the slip box: the same checks for all three. */
function takePick(pre, f, via) { if (pre === 'pay') { SHARED = null; kindReset(); } PICK_VIA[pre] = via; usePick(pre, f); }
dropFile($('pay-drop'), () => !$('v-pay').classList.contains('hide') && !$('pay-s3').classList.contains('hide') && !$('pay-s3').inert, (f) => takePick('pay', f, 'file'));
/** 2.75.0: how each form's file came: 'cam' (Take a photo), 'file' (Choose from phone) or 'share' (shared from the banking app). */
const PICK_VIA = {};
/** 2.75.0: the Pay file "Is this a cash deposit slip?" was answered for (asked once per file). */
let KIND_ASKED = null;
/** 2.75.0: the question goes, and is asked afresh, whenever the way of paying, the file or the step changes (never a stale answer). */
function kindReset() { KIND_ASKED = null; const b = $('pay-kindask'); if (b) { b.classList.add('hide'); b.innerHTML = ''; } }
function clearPick(pre) { delete PICK[pre]; delete PICK_VIA[pre]; $(pre + '-prev').classList.add('hide'); if (pre === 'pay') kindReset(); }
/** Where each form says what is wrong with its file. */
const PICK_ERR = { pay: 'e-pay', rep: 'e-rep2', bank: 'e-report', bud: 'e-bud', pl: 'e-pl' }; // pl: the member's own pay link (2.81.0)
/**
 * 2.55.14: what is wrong with a file, said as soon as it is chosen (memberux.js proofProblem), in the server's own words; before,
 * only at Send, after a large PDF had been sent in full. '' when it can be used.
 */
function pickTrouble(pre, f) {
  const why = proofProblem(f, pre);
  return why === 'type' ? t('Please use a photo or a PDF file.')
    : why !== 'size' ? '' : pre === 'pay' || pre === 'bud' || pre === 'pl' ? t('The file is too large (3 MB at most). Please send a photo of the slip instead.')
      : pre === 'bank' || pre === 'rql' ? t('The bank letter is too large. Please take a new photo of it, or use a smaller PDF.') : t('The file is too large. Please take a new photo of the certificate.');
}
/** Show a chosen (or shared) file as the proof for this form; a file that cannot be used is refused at once, and a good one clears the message. */
function usePick(pre, f) {
  const box0 = $(PICK_ERR[pre]), bad = pickTrouble(pre, f);
  if (bad) { clearPick(pre); fail(PICK_ERR[pre], new Error(bad)); if (pre === 'bud' || pre === 'pl') box0.classList.remove('hide'); return; }
  if (box0) { box0.textContent = ''; if (pre === 'bud' || pre === 'pl') box0.classList.add('hide'); }
  PICK[pre] = f;
  if (pre === 'bank') $('bank-fold').open = true; // the optional letter's fold (2.33.0) stays open to show it was added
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
    const shrink = shrinks(f.type, f.size);
    const r = new FileReader(), cannot = () => bad(new Error('We could not read that photo. Please try another one.'));
    r.onload = () => {
      const data = String(r.result).split(',')[1];
      if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return ok({ type: f.type, data });
      const img = new Image(); // photos over 250 KB are made smaller before sending (less data, faster on slow data; slipsize.js)
      img.onload = () => { try {
        const phash = dHash(img); // a fingerprint of the picture: the admins see if the same slip comes back cropped or resized
        if (!shrink) return ok({ type: f.type, data, phash });
        const { w, h } = shrunkSize(img.width, img.height), c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        const made = c.toDataURL('image/jpeg', QUALITY).split(',')[1];
        ok(smaller(made, data) === made ? { type: 'image/jpeg', data: made, phash } : { type: f.type, data, phash });
      } catch { cannot(); } }; // 2.125.3: no memory left for the picture: the tap ends, with words
      img.onerror = cannot;
      img.src = String(r.result);
    };
    r.onerror = () => bad(new Error('We could not read that file. Please try again.'));
    r.readAsDataURL(f);
  });
}

/* ---------- My account summary (home) ---------- */
let ACCT = null; // { bp, calls, payments }: the account as it was read last, and whose it is
/**
 * 2.125.0: whose answers this page holds (their BP number, once their record is here). Phones are shared: one member's sign-in ends, or they sign
 * out, and the next one signs in on the same open page, or in another window (2.125.2). So what was read says whose it is and goes when the member changes
 * (checkMember, forgetMember). HELD: the sign-in ended by itself: what they were filling in waits, in memory only, for the same member (forgetForms).
 * pageOf: is the page still theirs (the answer to something they sent may be shown)? stillFor: and is the phone not signed in as somebody else, so
 * something can be read or sent for them? Asked after each wait. A token that does not say whose it is is left to the server.
 */
let WHOSE = '', HELD = '';
const pageOf = (bp) => !!bp && WHOSE === bp;
const stillFor = (bp) => pageOf(bp) && (!!member.viewing || !member.bp || member.bp === bp);
/** The account, only when it is this member's: nothing else reads ACCT. */
const myAcct = () => (ACCT && ME && ACCT.bp === ME.bp ? ACCT : null);
/** Is the page still for the member who is signed in? When not, what was read for them goes; what they were filling in goes once somebody else is. */
function checkMember() {
  if (member.viewing) return;
  if (WHOSE && member.bp !== WHOSE) forgetMember(!member.bp);
  else if (HELD && member.bp && member.bp !== HELD) forgetForms(HELD);
}
let HOME_RUN = null; // Home being read and drawn now (renderAcct), so My Family waits for it and never reads the account twice
/** A member who joined after a contribution was due does not owe it (the same rule the server uses). */
const msOf = (v) => (v && v.toMillis ? v.toMillis() : v && v.$date ? Date.parse(v.$date) || 0 : v ? Date.parse(v) || 0 : 0);
/** When an owed item is due, in ms: owedNow keeps the member's own time as a number (dueFor), or the stored date. */
const dueMsOf = (v) => (typeof v === 'number' ? v : msOf(v));
// The due time a contribution had when it opened decides who owes it (firstDue when it was given more time later, 2.16.0).
const joinedInTime = (c) => { const due = msOf(c.firstDue || c.due), j = msOf(ME && ME.joinedAt); return !due || !j || j < due; };
// 2.26.0: the closed contributions, read once per visit (they do not change), for "paid on time in a row" (streak.js).
let CLOSED = null;
let PRE = null; // 2.53.0: these reads, already on their way since loadMe (the BP number is in the sign-in), so nothing waits in a line
const readAcct = (bp) => Promise.all([
    getDocs(query(collection(db, `societies/${SID}/calls`), where('open', '==', true))),
    getDocs(query(collection(db, `societies/${SID}/payments`), where('bp', '==', bp))),
    CLOSED && CLOSED.sid === SID ? CLOSED : getDocs(query(collection(db, `societies/${SID}/calls`), where('open', '==', false)))
      .then((r) => ({ sid: SID, list: r.docs.map((d) => ({ id: d.id, ...d.data() })) }), () => ({ sid: SID, list: [], failed: true })),
]);
/** The closed contributions, read again (the review of 24 Dec, B1: one that closed during the visit was in neither list). */
const readClosed = () => getDocs(query(collection(db, `societies/${SID}/calls`), where('open', '==', false)))
  .then((r) => ({ sid: SID, list: r.docs.map((d) => ({ id: d.id, ...d.data() })) }), () => ({ sid: SID, list: [], failed: true }));
/** Reads the account and keeps it. null, with nothing kept: the member it was read for is no longer the one here. */
async function loadAcct() {
  const p = PRE, bp = ME.bp; PRE = null;
  const early = p && p.bp === ME.bp && Date.now() - p.at < 15e3 ? await p.got.catch(() => null) : null;
  const [calls, mine, read] = early || await readAcct(bp);
  if (!stillFor(bp)) return null;
  const open = calls.docs.map((d) => ({ id: d.id, ...d.data() }));
  // A contribution that was open at the last read and is now in neither list has closed since: read the closed ones again. A read that
  // failed is not kept, and the way back then says no day (wayback.js callsOk).
  const gone = ((myAcct() || {}).allCalls || []).some((c) => c.open !== false && !open.some((o) => o.id === c.id) && !read.list.some((o) => o.id === c.id));
  const closed = gone ? await readClosed() : read;
  if (!stillFor(bp)) return null;
  CLOSED = closed.failed ? null : closed;
  ACCT = { bp, calls: keptOwing().concat(open.filter((c) => !(ME.arrears || {})[c.id] && joinedInTime(c))), allCalls: open.concat(closed.list), closedOk: !closed.failed, payments: mine.docs.map((d) => d.data()).filter((x) => x.status !== 'withdrawn').filter((x) => !(x.topUp && x.status !== 'confirmed' && x.status !== 'undone')) }; // 2.82.0: the server leaves a withdrawn recording out too (reads.js); 2.83.0: a top-up only once confirmed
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
  dropSignIn();
  renderAcct(); show('home');
};
/** Sign out on this phone and forget the member. ended: a sign-in that ended by itself (what they were filling in waits for them); else Sign out. */
function dropSignIn(ended = false) {
  member.signOut(); NEXT = 'home'; forgetMember(ended);
  $('otherbp').classList.add('hide');
}
/**
 * What was read for this member goes from the page, with what Home shows, and reads still under way for them are stopped (2.55.14; 2.125.0). What they
 * were filling in goes too, unless their sign-in ended by itself (keep): then it is kept for them alone, until somebody else signs in.
 */
function forgetMember(keep = false) {
  const who = WHOSE || HELD;
  if (keep) HELD = who; else forgetForms(who);
  WHOSE = ''; ME = null; ME_ERR = null; ACCT = null; HOME_RUN = null; PRE = null; MELOAD = null; MYREQ = null;
  QUIET = null; HOME_SEEN = ''; HOME_OWES = false; BOOST = { asks: [], mine: [] }; BOOST_PICK = BOOST_GAVE = ''; HELPER = { bp: '', months: [] }; HELPED = [];
  PAY_RUN += 1; FAM_RUN += 1; REQ_SEQ += 1;
  PAY_READ = ''; PAY_FIRST = false; PAY_ONE = 0; PAY_ONLY_HELP = () => false; PAY_REDRAW = () => {}; OWED = []; OWED_TOTAL = ROOM = 0; BOOST_ASKS = [];
  FAM = []; FAM_ERR = null; REQS = []; REP_NO = REP_HTML = REP_WANT = ''; REP_OPEN = false; REP_LIST = REP_Y = 0;
  ownPhoneAsk(null); paintOwnBeads(); $('fr-out').classList.add('hide');
  // Every other page draws itself for the member who opens it; Home keeps the last card until the new one is read, so it is emptied here.
  document.body.classList.remove('quiet'); homeTitle(); mePill('');
  ['acct', 'stopnote', 'pay-sent'].forEach((id) => { $(id).innerHTML = ''; $(id).classList.add('hide'); }); $('homeref').innerHTML = '';
}
/** What who was filling in goes: a death report, a slip, the family list and the person asked for. */
function forgetForms(who) {
  if (who) { SHARED = null; try { sessionStorage.removeItem('bp-fam-draft-' + who); } catch { /* ignore */ } } // nobody: a slip shared into the app waits for the sign-in
  HELD = ''; SAME_SAID = null; SENT = {}; repForget(); clearPick('pay');
  ['fr-n', 'fr-s', 'fr-r'].forEach((id) => { $(id).value = ''; });
}
/** The page is not this member's any more, with nobody tapping (looked at again, or a saved payment was refused): Home, and why when the sign-in ended. */
function leaveMember() {
  const ended = !member.token, at = pageNow(); forgetMember(ended);
  if (['home', 'popia', 'done', ...MEMBER_ONLY].includes(at)) show('home'); // Help and the pages anyone can open stay
  if (ended) endedLine('ended');
}
const pageNow = () => { const s = document.querySelector('section.card:not(.hide)'); return s ? s.id.slice(2) : ''; };
/**
 * 2.125.3: what a tap that sends runs (every one that asks sender). One at a time: from the tap, so also while a photo is made smaller, until all of it is
 * done a second tap does nothing, and the button fills or the loader shows (busy). However it ends, the button comes back.
 */
let SENDING = false;
const sends = (fn) => async (...a) => {
  if (SENDING) return;
  SENDING = true; busy(true);
  try { await fn(...a); } finally { SENDING = false; busy(false); }
};
/**
 * 2.125.3: the number that goes with a payment, a death report or a bank letter. The same form sent again unchanged, after no signal or when it is not
 * known if it was sent, keeps its number: the server gives its first answer again and saves nothing twice (member.js once). In memory only.
 * Only for 10 minutes from the first time: the server gives that answer for ever, also when an admin has rejected it since, and then the same form
 * must be saved as a new one. A payment still waiting on this phone keeps its number however long it waits (outboxDrop ends it).
 */
const SAME_MS = 10 * 60e3;
let SENT = {};
const sentKey = (what, files) => JSON.stringify([what, files.map((f) => (f ? [f.name, f.size, f.lastModified] : 0))]);
function sameRid(kind, what, ...files) {
  const key = sentKey(what, files);
  const was = SENT[kind], same = was && was.key === key && (Date.now() - was.at < SAME_MS || savedPays(outboxRaw()).some((o) => o.data.rid === was.rid));
  if (!same) SENT[kind] = { key, rid: rid(), at: Date.now() };
  return SENT[kind].rid;
}
/**
 * 2.125.2: every tap that sends something for a member asks these three, so none ends without a word.
 * sender: whose it is ('' after saying why it cannot be sent). A missing record is read again first. say(e): the form's own error line. bare: also with
 * no sign-in left (a payment without signal is kept on the phone).
 */
async function sender(say, bare = false) {
  const bp = WHOSE || HELD;
  if (!ME && bp && member.token && (!member.bp || member.bp === bp)) { try { await loadMe(); } catch (e) { say(e); return ''; } }
  if (ME && ME.bp === bp && stillFor(bp) && (bare || member.token || member.viewing)) return bp;
  stopSend('not'); return '';
}
/** The answer is here: may the page show it? When it is not theirs any more, only that it was sent is said. */
function answered(bp) {
  if (pageOf(bp)) return true;
  if (HELD === bp) forgetForms(bp); // sent, so not to be sent again
  stopSend('sent'); return false;
}
/** It failed: on the form; or, when the sign-in ended or the page is not theirs any more, on the sign-in or Home. */
function sendFailed(bp, e, say) {
  if (pageOf(bp) && !(e.code === 'unauthenticated' && !member.token)) return say(e);
  stopSend(e.network ? 'maybe' : 'not');
}
/**
 * Says what happened to what they sent (how: 'not', 'sent', 'maybe', or 'kept' on the phone), and opens the sign-in, which goes back to this page
 * with what was filled in; or, when somebody else is signed in now, that member's Home.
 */
function stopSend(how) {
  const at = pageNow(), v = MEMBER_ONLY.includes(at) ? at : at === 'popia' ? NEXT : 'home', other = !!member.token;
  if (other) checkMember(); else if (!member.viewing) forgetMember(true);
  if (!['signin', 'link'].includes(at)) { if (other || member.viewing) show('home'); else needMember(v).catch((e) => alertBox(e, v)); }
  homeLine(how === 'sent' ? t('It was sent. Please sign in again to see it.') : how === 'maybe' ? t('We do not know if it was sent. Please sign in again to check.')
    : how === 'kept' ? t('A payment is saved on this phone. Sign in to send it.') : `${t('It was not sent.')} ${other ? t('Another member is signed in on this phone now. Please sign out and sign in as yourself.') : t('Your sign-in on this phone has ended. Please sign in again.')}`);
}
/**
 * Load the signed-in member (2.22.5): 'none' (not signed in), 'ok', 'out' or 'retry' (saved.js meTrouble). 'out': the record is
 * not there or the server refuses this saved sign-in (the half signed-in home of 14 December), so the phone is signed out here.
 * A super admin viewing a member is never signed out here: the page shows that the viewing has ended, as before.
 */
/** 2.97.0: a page, or a part of one, that could not be read: the calm card (ui.js failCard) in the member's language. */
const failBox = (box, e, again, o = {}) => showFail(box, e, { again, say: t, signIn: () => { dropSignIn(true); needMember('home'); }, ...o });
let ME_ERR = null; // why the account could not be loaded, for the card
async function meState() {
  checkMember();
  const tok = member.token;
  if (!tok) return 'none';
  let err = null;
  try { if (!ME) await loadMe(); } catch (e) { err = e; }
  const now = member.token;
  if (now && now !== tok) return meState(); // someone signed in meanwhile: the answer was for the sign-in before
  if (ME) return 'ok';
  const st = meTrouble(err); ME_ERR = err;
  if (st === 'out' && !member.viewing) { dropSignIn(true); endedLine(outReason(tok, err)); }
  return st;
}
/** One line on Home, the sign-in and the link screen saying why this phone was signed out ('' clears it: .msg:empty is hidden). */
function endedLine(why) {
  const text = why === 'code' ? t('Your secret code was changed, so this phone was signed out. Please sign in with your new secret code.')
    : why === 'ended' ? t('Your sign-in on this phone has ended. Please sign in again.') : '';
  homeLine(text);
}
/** That line. On a signed-in Home it goes when Home is left (show). */
function homeLine(text) { document.querySelectorAll('.ended').forEach((e) => { e.textContent = text; }); }
/**
 * The account could not be loaded: say why (no signal, or our side) with Try again, and keep the sign-in (never sign out an offline
 * member). 2.97.0: the calm card. Home also opens straight after a payment was sent, so it never says "Nothing was changed." here.
 */
function acctRetry(box, e) {
  failBox(box, e, () => renderAcct().then(outboxSend));
  box.classList.remove('hide'); outboxNote();
}
/**
 * The button at the top right that opens My details (with Sign out). 2.55.14: a person drawing and the BP number, and read out as
 * "My details, BP-0104", so members know it is theirs (before, "BP-0104" alone, and few found Sign out).
 */
function mePill(bp) {
  const b = $('mebtn');
  b.innerHTML = icon('user') + `<span>${esc(bp || t('My details'))}</span>`;
  b.setAttribute('aria-label', bp ? t('My details, {bp}', { bp }) : t('My details'));
}
/** Home's title: "Sawubona, Nomsa" for a signed-in member (2.11.0: the greeting is the title), else "How can we help?". */
function homeTitle() {
  const first = member.token && ME ? String(ME.name || '').trim().split(/\s+/)[0] : '';
  if (quietHere()) { // 2.79.0: never the name of the main member who died
    $('home-h').textContent = first && !ME.mainDeceasedAt ? t('We are sorry for your loss, {name}', { name: first }) : t('We are sorry for your loss.'); return;
  }
  if (first && ME.mainDeceasedAt) { $('home-h').textContent = t('Sawubona'); return; } // never the name of the main member who died
  $('home-h').textContent = first ? t('Sawubona, {name}', { name: first }) : t('How can we help?');
}
function renderAcct() {
  const run = drawAcct(), over = () => { if (HOME_RUN === run) HOME_RUN = null; };
  HOME_RUN = run; run.then(over, over);
  return run;
}
async function drawAcct() {
  checkMember();
  const box = $('acct'), signed = !!member.token;
  document.body.classList.toggle('in', signed); // shows the signed-in tiles (.only-in) and hides Join, Help, Find my BP number and Check a request (.only-out)
  if (!signed) $('topnav').classList.add('hide');
  $('front').classList.toggle('hide', signed); if (!signed) LANG_READY.then(paintFront);
  $('mebtn').classList.toggle('hide', !signed); mePill(signed && ME ? ME.bp : '');
  $('langrow').classList.toggle('hide', !LANGUAGE_PICKER || signed); // signed in, the language is under My details
  await LANG_READY; // 2.55.14: the card's sentences are made in the member's language
  homeTitle();
  // 2.35.0: the Pay tile is hidden only while the big card's own Pay button is on screen. Signed out, or when the card cannot be
  // drawn, the tile is shown, so Pay can always be reached from Home. While the card loads, the tile stays as it was (no flicker).
  const payTile = (on) => $('tile-pay').classList.toggle('hide', !on);
  if (!signed) { QUIET = null; document.body.classList.remove('quiet'); payTile(true); box.classList.add('hide'); $('notice').classList.add('hide'); $('stopnote').classList.add('hide'); $('homeref').innerHTML = ''; nudge('tile-family', 0); return; }
  // A saved sign-in that cannot be used is signed out and Home is shown signed out; no connection: Try again (2.22.5).
  if (!myAcct() && box.classList.contains('hide')) { box.innerHTML = '<div class="acct-wait" aria-hidden="true"></div>'; box.classList.remove('hide'); } // 2.53.0: the card's place is kept, so the page does not jump
  const st = await meState();
  if (st === 'none' || (st === 'out' && !member.viewing)) return renderAcct();
  if (st !== 'ok') { payTile(true); if (st === 'retry' && !member.viewing) acctRetry(box, ME_ERR); else box.classList.add('hide'); return; }
  const bp = ME.bp;
  try { if (!(await loadAcct())) return; if (!$('v-family').classList.contains('hide')) paintFamily(); } catch (e) { if (!stillFor(bp)) return; payTile(true); if (meTrouble(e) === 'retry' && !member.viewing) acctRetry(box, e); else box.classList.add('hide'); return; }
  const quiet = await findQuiet(); // 2.79.0: before anything is drawn, so a grieving family never sees "All paid" first
  if (!stillFor(bp) || !ME) return;
  QUIET = quiet;
  document.body.classList.toggle('quiet', !!QUIET);
  $('topnav').classList.toggle('hide', !!QUIET); // 2.99.0: no menu for a family dealing with a death
  homeTitle();
  mePill(ME.bp);
  HOME_DAY = today(); HOME_SEEN = ME.bp;
  const s = homeState();
  HOME_OWES = s.owed.length > 0; // Help to finish's button says "Give R20" only when nothing is owed (paintBoost)
  // The main member died and nobody took over yet: the family is told who to speak to.
  const late = ME.mainDeceasedAt ? `<p class="st wait">${esc(t('We are sorry for your loss.'))} ${esc(t('The next of kin can take over this membership. Please speak to an admin. The BP number and the family list stay the same.'))}</p>` : '';
  if (QUIET) return paintQuiet(box, late, s, payTile);
  // 2.80.0: welcomed once, on the visit they joined, over the status card.
  box.innerHTML = late + (isFresh() ? welcomeCard() : '') + homeCard(s) + '<div id="homebud"></div><div id="holdpick"></div><div id="homeboost"></div><div id="homeearly"></div>' + checklist(s); // 2.72.2: #homeref is under the tiles (index.html)
  paintRefTip();
  paintBoost();
  paintEarly();
  if (s.hold) paintHoldPick();
  else paintOweBuddy(s);
  // 2.35.0 (layout A): something owed: the big card says it and its button opens Pay, so the Pay tile is not shown again (only when
  // that button is there); the other tiles are small under it. Nothing owed: the Pay tile is back across the top (payments, paying ahead).
  payTile(!box.querySelector('#owecard [data-go="pay"]'));
  nudge('tile-family', s.live ? 0 : '!');
  renderNotice(); renderStopNote();
  box.classList.remove('hide');
}

/**
 * What this member owes now, in the order a payment pays it: the joining fee (REG), then each contribution, oldest first, less
 * what was already part-paid, and less what the payments waiting for a check really pay (2.55.6, money.js stillOwed: the server's
 * rule). Home's card and the Pay screen both use this, so they always show the same amount.
 */
function owedNow(payments) {
  const waiting = payments.filter((p) => p.status === 'to-check');
  const partOf = (no) => Math.max(0, Number((ME.part || {})[no] || 0));
  const out = [];
  if (Number(SOC.regFee) > 0 && ME.status === 'active' && (ME.regFee || {}).status !== 'paid') {
    out.push({ no: 'REG', amount: Number(SOC.regFee) - partOf('REG'), full: Number(SOC.regFee), part: partOf('REG'), due: (ME.regFee || {}).due });
  }
  myAcct().calls.slice().sort((a, b) => (ms(a.openedAt) - ms(b.openedAt)) || String(a.id).localeCompare(String(b.id))).forEach((c) => {
    const full = Number(c.amount || SOC.levy);
    if (!(ME.calls || {})[c.id] && ME.status === 'active') out.push({ no: c.id, person: c.person || '', amount: full - partOf(c.id), full, part: partOf(c.id), due: dueFor(ME, c, msOf) || c.due }); // 2.26.0: with extra time, the member's own time
  });
  // 2.30.0, the server's rule: money paid ahead that is less than a contribution counts towards the oldest one still owed, so only
  // the rest is asked for (once the joining fee is paid). When the rest is paid, the two together pay it.
  const feeOpen = Number(SOC.regFee) > 0 && SOC.regFeeLive !== false && (ME.regFee || {}).status !== 'paid';
  return stillOwed(out, waiting, ME.credit, feeOpen);
}
/** Is something still late, once these waiting payments are counted (holdtext.js)? Kept owing (unless extra time still runs), what the
 * hold is for, or past its due time: the same as the server (pledge.js lateItems, rules.holdPaid). */
const isLate = (o) => {
  const kept = (ME.arrears || {})[o.no], h = ME.onHold || {}, due = dueMsOf(o.due);
  return o.no !== 'REG' && (kept ? !(msOf(kept.extraUntil) > Date.now()) : [h.callId].concat(h.also || []).includes(o.no) || (due > 0 && due < Date.now()));
};
const stillLate = (list) => owedNow(list).some(isLate);
/** Where this member stands on the way back from a hold (wayback.js): the one place Home, Pay and My family take the day from. */
const homeWay = (payments) => wayBack({ me: ME, payments, calls: myAcct().allCalls || [], callsOk: myAcct().closedOk !== false, msOf, isLate, owedOf: owedNow, notBefore: firstDay(),
  dueOf: (o) => msOf(((ME.arrears || {})[o.no] || {}).extraUntil) || dueMsOf(o.due),
  feeOpen: Number(SOC.regFee) > 0 && SOC.regFeeLive !== false && (ME.regFee || {}).status !== 'paid' });
/** What is already in for an owed item, each in a few words: paid, sent and being checked (2.55.6), and from money paid ahead. */
const partWords = (o) => [
  (o.part || 0) - (o.sent || 0) > 0.004 ? t('R{n} already paid', { n: num(o.part - (o.sent || 0)) }) : '',
  o.sent > 0 ? t('R{n} sent, being checked', { n: num(o.sent) }) : '',
  o.credit > 0 ? t('R{n} from your money paid ahead', { n: num(o.credit) }) : ''].filter(Boolean);
/** Where this member stands, from what loadAcct loaded (no extra server call). */
function homeState() {
  const fee = Number(SOC.regFee) > 0 && ME.status === 'active';
  const paid = (ME.regFee || {}).status === 'paid';
  const owed = owedNow(myAcct().payments);
  const regDue = msOf((ME.regFee || {}).due);
  return {
    feeSent: fee && !paid && !owed.some((o) => o.no === 'REG'), // all of the joining fee is waiting for a check
    fee, paid, owed, total: owed.reduce((n, o) => n + o.amount, 0),
    live: (ME.family || []).filter((p) => !p.deceasedAt).length,
    paused: fee && !paid && regDue > 0 && regDue < Date.now(), // the joining fee is late: membership paused
    hold: !!(ME.onHold && ME.onHold.since), // a contribution was not paid in time: the family's support is on hold
    levy: Number(SOC.levy || 0), credit: Number(ME.credit || 0),
    payments: myAcct().payments.slice().sort((a, b) => ms(b.receivedAt) - ms(a.receivedAt)),
  };
}
// Dates read "Tue, 8 Dec" in the member's language: shortDay and whenDay, at the top (2.55.14).
/** Money paid ahead, in one line (empty when there is none). */
function aheadLine(s) {
  if (!(s.credit > 0)) return '';
  const n = s.levy > 0 ? Math.floor(s.credit / s.levy) : 0;
  return n > 1 ? t('You have R{amount} paid ahead. It pays your next {n} contributions.', { amount: num(s.credit), n })
    : n === 1 ? t('You have R{amount} paid ahead. It pays your next contribution.', { amount: num(s.credit) })
      : t('You have R{amount} paid ahead for your next contribution.', { amount: num(s.credit) });
}
/**
 * What the member is told about a support hold (2.23.0, holdtext.js): not paid yet; paid and waiting for a check, with the day
 * support is back; or paid, and the 72-hour gap is not over yet. '' when there is nothing to say.
 * 2.33.0: the whole explanation once, on Home; Pay and My family say it in one short line (short).
 */
function holdLine(payments, short, quiet) {
  // The way back (24 Dec 2026): the same day as Home's steps; no day while it is not certain (wayback.js), whatever has been sent.
  const h = myAcct() ? homeWay(payments) : holdState(ME, payments, msOf, Date.now(), stillLate);
  if (!h) return '';
  if (h.kind === 'unclear' && h.checking && !h.total) return t('Your family’s support is on hold. We have your payment. Once an admin has checked it, we show the day support is back.');
  // Opened before the account is here: the day is never before the family's own waiting period either (homeWay knows it already).
  const from = !myAcct() && h.from && firstDay() > h.from ? firstDay() : h.from;
  const date = from ? shortDay(from) : '', open = ['unpaid', 'pay', 'unclear'].includes(h.kind);
  if (short) {
    // 2.79.0: the quiet Home is the start page, so it never says to look there.
    if (open) return quiet ? t('Your family’s support is on hold until everything late is paid and checked.')
      : t('Your family’s support is on hold until everything late is paid and checked. The start page says when it is back.');
    // With what falls due before that day, as Home says it (the review of 24 Dec).
    const back = h.kind === 'sent' ? t('Your family’s support is on hold. Once your payment is checked, it is back from {date}.', { date }) : t('Your family’s support is back from {date}.', { date });
    return [back, soonLine(h)].filter(Boolean).join(' ');
  }
  if (open) return t('Your family’s support is on hold until everything late is paid and checked. There is a 72-hour gap: if your payment reaches us on a Monday, support is back from Friday.');
  return h.kind === 'sent' ? t('Your family’s support is on hold. We have your payment: once it is checked, support is back from {date}, after the 72-hour gap. A death before then cannot be supported.', { date })
    : t('Thank you for paying. Your family’s support is back from {date}, after the 72-hour gap. A death before then cannot be supported.', { date });
}
/**
 * 2.33.0: when one owed item is due, in a few words after its name: "due Mon, 21 Dec, 09:08 (2 days left)", "due today at 09:08" or "was due
 * Mon, 21 Dec" (2.26.0 counted the days in a sentence of its own, with the amount again). '' with no date.
 */
function dueWords(due) {
  const d = typeof due === 'number' ? due : msOf(due); // a contribution's due time comes as ms (streak.js dueFor); the fee's as stored
  if (!d) return '';
  if (d < Date.now()) return t('was due {date}', { date: shortDay(due) });
  // 2.55.6: with the time: a contribution is late from that time of the day, not from the end of it.
  const n = daysLeft(d), date = whenDay(due);
  return n === 0 ? t('due today at {time}', { time: date.slice(-5) }) : n === 1 ? t('due {date} (1 day left)', { date }) : t('due {date} ({n} days left)', { date, n });
}
/**
 * "You owe R75" in the member's language, with the amount in its own span so it can be shown big on a line of its own (2.35.0,
 * layout A; on Pay since 2.123.0). The words around it are the translation of 'You owe R{amount}' (no new text to translate). 2.55.14: only "R75" is big
 * (memberux.js bigSplit): a word joined to it stays with the small words (isiZulu "Ukweleta u-" and "R75"; it was "u-R75").
 * The text reads the same: "You owe R75". bigAmt does the same for "Pay R100" and "Help R20" on Pay.
 */
function bigAmt(tpl, amount) {
  const p = bigSplit(tpl), amt = rand(amount);
  if (!p) return esc(tpl.replace('{amount}', num(amount)));
  return `${esc(p[0])}<span class="amt">${esc(amt)}</span>${esc(p[1])}`;
}
/** 'sent' and 'gap' (wayback.js): something still to pay falls due before support is back, so it must be paid too. '' when nothing does. */
const soonLine = (w) => (w && w.soon ? t('Please also pay R{amount} by {when}, or support goes on hold again.', { amount: num(w.soon.amount), when: whenDay(w.soon.due) }) : '');
/**
 * The way back (the owner, 24 Dec 2026), as a string of beads: each contribution late, paid or being checked, the check, the 72 hours, and a
 * gold bead with the day support is back. 2.123.0: folded under the status card; the day and what it needs are said on the card itself.
 */
function wayString(w) {
  const li = (cls, bead, head, more = [], row = '') => `<li${row ? ` class="${row}"` : ''}><span class="bd ${cls}">${bead}</span><span class="tx"><b>${esc(head)}</b>${more.filter(Boolean).map((x) => `<span class="d">${esc(x)}</span>`).join('')}</span></li>`;
  const beads = w.rows.map((o) => {
    const who = t('For the late {name}', { name: callWho(o.no) || mask(o.person) || o.no });
    if (o.state === 'paid') return li('step', icon('check'), who, [t('Paid')], 's');
    if (o.state === 'sent') return li('step', icon('clock'), who, [t('R{n} sent, being checked', { n: num(o.amount) })], 's');
    return li('open', esc(rand(o.amount)), who, [dueWords(o.due), ...partWords(o)]);
  }).join('');
  const [day, ...more] = wayWords(w);
  return `<details class="small way"><summary>${esc(sentences(t('We have your payment. This is the way back.')).pop())}</summary><ol class="string${w.rows.length > 3 ? ' many' : ''}">${beads}
    ${li('step', icon('check'), w.kind === 'gap' ? t('An admin checked your payment') : t('An admin checks your payment'), [], 's')}
    ${li('step', icon('clock'), t('The 72-hour gap'), [t('Counted from when all of it has reached us')], 's')}
    ${li('end', '<svg class="i" aria-hidden="true"><use href="#i-cal"/></svg>', day, more)}</ol></details>`;
}
/** The day support is back, always with what it needs ("If you pay R150 today…"), never alone while something is unpaid (wayback.js), and what is not supported before it. */
function wayWords(w) {
  const date = oneLine(shortDay(w.from)); // the day on one line ("Mon, 28" and "Dec" were split at 320 px)
  return (w.kind === 'pay' ? [t('If you pay R{amount} today, support is back from {date}', { amount: num(w.need), date }), t('The proof must reach us today too, and an admin must check it before that day.')]
    : [w.kind === 'gap' ? t('Support is back from {date}', { date }) : t('Once it is checked, support is back from {date}', { date }), soonLine(w)])
    .concat(t('A death before support is back cannot be supported.')).filter(Boolean);
}
/** The visit a member joined on (the BP number; kept in the page only), while there is nothing of concern to say first. */
let WELCOME = '';
const isFresh = () => WELCOME === ME.bp && ME.status === 'active';
/**
 * 2.80.0, welcome after joining: the bead diamond, the society's name, and the family list while they are here, if it is still empty. What is
 * owed and when support starts is on the status card under it.
 */
function welcomeCard() {
  return `<div class="bhero welcome" id="welcome">${markSvg()}<h2>${esc(t('Welcome to {name}', { name: SOC.name || SOCIETY_NAME }))}</h2>`
    + ((ME.family || []).length ? '' : `<p>${esc(t('Add your family list while you are here.'))}</p>`) + '</div>';
}
/** Everybody living on this membership with where their wait is (waiting.js, the rule My family shows). */
function peopleHere() {
  const asked = (p) => !!(p.requestNo || p.rejectedNo || p.nameRejectedNo), main = mainEntry(ME);
  return [...(ME.mainDeceasedAt ? [] : [{ p: main, asked: !!(ME.mainRequestNo || ME.mainRejectedNo || ME.mainNameRejectedNo) }]),
    ...(ME.family || []).filter((p) => !p.deceasedAt).map((p) => ({ p, asked: asked(p) }))].map((x) => { const w = waitFor(x.p, SOC); return { waiting: w.waiting, from: w.from, listed: w.listed, asked: x.asked }; });
}
/** The first day anybody here is supported, while everybody still waits; '' when somebody does not wait: support is back for them after a hold. */
function firstDay() {
  const list = peopleHere();
  return list.length && list.every((p) => p.waiting) ? list.map((p) => p.from).sort()[0] : '';
}
/** When this member must pay one owed thing: its own due time, or the end of extra time that was kept when the contribution closed. */
const ownDue = (o) => Math.max(msOf(((ME.arrears || {})[o.no] || {}).extraUntil), dueMsOf(o.due));
/** Late, on the status card: past its due time, or what the hold is for. One that closed early and is kept owing is not late before that. */
const lateNow = (o) => { const h = ME.onHold || {}, due = ownDue(o); return (due > 0 && due < Date.now()) || (o.no !== 'REG' && [h.callId].concat(h.also || []).includes(o.no)); };
/**
 * Was a contribution not paid by its due time, also when a payment sent after it is being checked now? Then the next hold check puts support on
 * hold, so the card never says "On". The server's rule (rules.paidInTime): a waiting payment counts only when it reached us before the due time.
 * Owed again after an undo: any payment being checked keeps support on (rules.arrearsLate).
 */
const sentLate = (payments) => owedNow([]).some((o) => {
  const kept = (ME.arrears || {})[o.no] || {};
  if (o.no === 'REG' || !lateNow(o) || (kept.undone && !kept.extraUntil)) return false;
  return owedNow(payments.filter((p) => msOf(p.receivedAt) > 0 && msOf(p.receivedAt) < ownDue(o))).some((x) => x.no === o.no);
});
/** A date that is never split over two lines (its time may go to the next one: 320 px with big writing). */
const oneLine = (s) => String(s).replace(/ (?!\d\d:)/g, '\u00a0');
/**
 * One thing owed: "R75 to pay by Mon, 4 Jan, 09:08" or "R75 is late", and under it, each on a line of its own, who it is for, how long is left
 * (or when it was due), and what is already in. With extra time an admin gave (2.27.2), the sentence that says so.
 */
function oweWords(o) {
  const kept = msOf(((ME.arrears || {})[o.no] || {}).extraUntil), due = ownDue(o), late = lateNow(o), amount = num(o.amount), when = oneLine(whenDay(due));
  const call = myAcct().calls.find((c) => c.id === o.no), extra = !late && (kept > 0 || (!!call && msOf(((ME.extra || {})[o.no] || {}).until) > callDue(call, msOf)));
  const name = callWho(o.no) || mask(o.person) || o.no, left = daysLeft(due), who = o.no === 'REG' ? t('Joining fee') : t('For the late {name}', { name });
  const [say, ...more] = extra ? [rand(o.amount), t('You have until {when} for the late {name}.', { when, name }).replace('..', '.')]
    : late ? [t('R{amount} is late', { amount }), who, due && due < Date.now() ? dueWords(due).replace(shortDay(due), oneLine) : ''] // only the date is kept whole: the line itself may be too long for 320 px
      : !due ? [rand(o.amount), who]
        : [t('R{amount} to pay by {when}', { amount, when }), who, left === 0 ? dueWords(due) : left === 1 ? t('1 day to go') : t('{n} days to go', { n: left })];
  return [say, ...more, ...partWords(o)];
}
/**
 * Who is supported and from when, as the sentences members already know ("All paid. You are supported from {date}. New members are supported three
 * months after they join."): { from: the member's own day while they wait, who, why }. A new member waits (waiting.js); after coming back
 * the whole family waits again (backAt on the people listed; before that release only the main member did).
 */
function supportWords() {
  const from = waitDay({ role: 'Main member' }), all = !!from && (ME.family || []).some((p) => p.backAt), three = !!from && waitFor(mainEntry(ME), SOC).three;
  const v = { date: oneLine(shortDay(from)), days: WAIT_DAYS };
  const [, who, why = ''] = sentences(!from ? t('All paid. Your family is supported.')
    : all && three ? t('All paid. You and your family are supported from {date}. After a member comes back, the whole family waits three months.', v)
      : all ? t('All paid. You and your family are supported from {date}. After a member comes back, the whole family waits {days} days.', v)
        : three ? t('All paid. You are supported from {date}. New members are supported three months after they join.', v)
          : t('All paid. You are supported from {date}. New members are supported {days} days after they join.', v));
  return { from, who, why: why && `${why}.` };
}
/** "Family support" on the status card: the value, then what is said small under it. say: status.js. */
function supportRow(say, s, w, sup, people, paused, waitLater) {
  const listed = s.live ? '' : t('Only the main member can be supported until the family list is registered.');
  const waits = !people.wait ? '' : people.wait === 1 ? t('1 person is still waiting') : t('{n} people are still waiting', { n: people.wait });
  return {
    hold: () => [t('On hold'), waitLater ? sup.who : ''],
    paused: () => [sentences(t('Your membership is paused.'))[0], paused],
    gap: () => [t('Supported from {date}', { date: oneLine(shortDay(w.from)) }), w.later ? waits : t('The 72-hour gap'), waitLater ? sup.who : ''],
    fee: () => [sup.from ? t('Support starts once an admin confirms your joining fee, and not before {date}.', { date: oneLine(shortDay(sup.from)) }) : t('Support starts when an admin confirms your joining fee.')],
    late: () => [t("Unpaid contributions put your family's support on hold."), sup.from ? sup.who : ''],
    from: () => [t('Supported from {date}', { date: oneLine(shortDay(w && w.later ? w.from : sup.from)) }), sup.why, listed],
    wait: () => [waits],
    yes: () => [sup.who, waits, listed],
    on: () => [people.on === 1 ? t('On, for 1 person') : t('On, for {n} people', { n: people.on }), sup.from ? sup.who : waits, listed],
  }[say]();
}
/** "Last payment" on the status card, always as it is now. about: the whole sentence about it, for 7 days (payStatLine); after that the reason alone. Ready HTML. */
function lastRow(p, about) {
  const amount = num(p.amount), on = oneLine(shortDay(p.decidedAt).split(', ').pop()); // "31 Dec", with the year when it is not this year
  return p.status === 'to-check' ? [esc(t('R{amount}, an admin is checking it', { amount })), ...(about ? [about] : [esc(p.no), esc(t('You do not need to send it again.'))])]
    : p.status === 'confirmed' ? [esc(on ? t('R{amount}, confirmed {date}', { amount, date: on }) : rand(p.amount)), on ? '' : esc(t('Confirmed'))]
      : [esc(p.status === 'rejected' ? t('R{amount}, not accepted', { amount }) : t('R{amount}, undone', { amount })), about || esc(whyTxt(p))];
}
/** What the card calls a hold: '' none, 'credit' when their money paid ahead covers what is late, else where they are on the way back (wayback.js). */
const holdKind = (w) => (!w ? '' : w.credit ? 'credit' : w.kind);
/** Is there something to pay on the card now? Not when all of it is sent, or when their money paid ahead pays it. */
const paysNow = (s, hold) => s.owed.length > 0 && hold !== 'credit';
/** What stands under the rows, never behind a tap: above all the way back from a hold, and what is not supported before that day. */
function statusNotes(st, hold, w, paused, holdTxt) {
  if (hold === 'credit') {
    // Their own money paid ahead is enough for everything late, so they are not asked to pay again. While a contribution is open the
    // hold check (every 15 minutes) uses it; with none open it is used when the next one opens (adminmembers.js applyHolds runs only
    // with an open contribution; admincalls.js applyCredit): the review of 24 Dec, S3.
    const anyOpen = (myAcct().allCalls || []).some((c) => c.open === true);
    return [anyOpen ? t('Your family’s support is on hold. Your money paid ahead is enough for what is late. Please do not pay again now: the app uses it within the hour.')
      : t('Your family’s support is on hold. Your money paid ahead is enough for what is late. Please do not pay again: it pays what is late when the next contribution opens.')];
  }
  if (hold === 'gap' && st.late) return [st.support.say === 'paused' ? '' : paused]; // late again: not "Everything late is paid", and no day
  if (paused || hold === 'unclear' || (hold === 'gap' && st.support.say === 'fee')) return [st.support.say === 'paused' ? '' : paused, holdTxt, soonLine(w)];
  if (hold === 'gap') return [`${t('Thank you for paying')}. ${t('Everything late is paid. This is the last step.')}`, ...wayWords(w).slice(1)]; // the day is in the row
  if (hold) return wayWords(w);
  if (st.head === 'list') return [`${sentences(t('You are on the waiting list. An admin will let you know when a place opens.'))[1]}.`];
  return st.head === 'again' ? [t('From {date}. Everything late is paid and checked. Siyabonga.', { date: oneLine(shortDay(backAgain(ME, msOf))) })] : [];
}
/** The header of the status card: one sentence, the most important thing now. */
function statusHead(head, s, w, sup) {
  const need = [s.fee && !s.paid ? 'wait for your joining fee to be checked' : '', s.live ? '' : 'register your family list'].filter(Boolean);
  return {
    list: () => sentences(t('You are on the waiting list. An admin will let you know when a place opens.'))[0],
    hold: () => t('Your family’s support is on hold'),
    owe: () => t('You owe R{amount}', { amount: num(s.total) }),
    gap: () => t('Support is back from {date}', { date: oneLine(shortDay(w.from)) }),
    paused: () => sentences(t('Your membership is paused.'))[0],
    todo: () => sentences(t('To be fully active: {things}.', { things: need.map((x) => t(x)).join(' ' + t('and') + ' ') }))[0],
    sent: () => t('Your payment arrived'),
    again: () => sentences(t('Your family is supported again.'))[0],
    from: () => sup.who,
    paid: () => t('All paid'),
    ok: () => sup.who,
  }[head]();
}
/**
 * Where this family stands today, from what loadAcct loaded: for the status card on Home and (2.125.0) for My Family, so the two pages can never
 * say different things. st: what the card says (status.js); w: the way back from a hold; sup: from when; paused: the sentence about a pause.
 */
function standing(s) {
  const w = homeWay(s.payments), hold = holdKind(w), sup = supportWords(), people = peopleNow(peopleHere()), p = lastPayment(s.payments, msOf);
  const waitLater = !!sup.from && (!w || w.later || sup.from > w.from); // a new member's own wait can end after the hold and its 72 hours: that day is said too
  const st = statusCard({ list: ME.status === 'waiting', hold, paused: !s.paused ? '' : s.feeSent ? 'sent' : 'owe', fee: s.fee && !s.paid, owed: s.owed.length, late: s.owed.filter(lateNow).length, sentLate: sentLate(s.payments),
    covered: owedNow([]).length > 0, checking: !!p && p.status === 'to-check', listed: s.live > 0, mainWait: !!sup.from, waitLater: !!sup.from && !!w && w.later, people, last: p ? p.status : '',
    back: !paymentNews(s.payments, msOf) && !!backAgain(ME, msOf) }); // 2.80.0: the first week after a hold is over
  const paused = !s.paused ? '' : s.feeSent ? t('Thank you, your joining fee is being checked. Your membership is paused until an admin confirms it.')
    : t('Your membership is paused until your joining fee is paid and checked.');
  return { w, hold, sup, people, p, waitLater, st, paused };
}
/**
 * The one status card at the top of Home (2.11.0; since 2.123.0 the status list, the owner's choice of 31 Dec 2026): the one most important
 * thing in the header, then Contributions, Family support and Last payment, each as it is now, and the Pay button when something is owed.
 * status.js chooses what each part says; the words are made here. It always tells the truth about the waiting list, a paused membership,
 * support on hold and when support starts, and says a sent payment arrived (so it is not sent again).
 */
function homeCard(s) {
  const { w, hold, sup, people, p, waitLater, st, paused } = standing(s);
  const news = payStatLine(s.payments), about = p && news.includes(`${esc(p.no)} (`) ? news : ''; // about this very payment: in its row, else under the rows
  // Money paid ahead is said when nothing is owed (while something is, partWords says what it pays); not while it may still pay what is late.
  const paid = () => [[st.contrib.say === 'covered' ? t('Nothing more to pay now') : t('All paid'), hold === 'sent' ? '' : aheadLine(s)]];
  const row = (r, label, lines, red = () => r.tone === 'bad') => (!r ? '' : `<li class="${r.tone}">${beadSign(r.sign)}<div><span class="lb">${esc(label)}</span>${lines().map(([b, ...small], i) => `<p class="ln${red(i) ? ' red' : ''}${r.say === 'fee' ? ' txt' : ''}"><b>${b}</b>${small.filter(Boolean).map((x) => `<small>${x}</small>`).join('')}</p>`).join('')}</div></li>`);
  const rows = row(st.contrib, t('Contributions'), () => (s.owed.length ? s.owed.map(oweWords) : paid()).map((l) => l.map(esc)), (i) => s.owed.length > 0 && lateNow(s.owed[i]))
    + row(st.support, t('Family support'), () => [supportRow(st.support.say, s, w, sup, people, paused, waitLater).map(esc)]) + row(st.last, t('Last payment'), () => [lastRow(p, about)]);
  const small = (x) => `<p class="sm">${x}</p>`;
  const notes = statusNotes(st, hold, w, paused, holdLine(s.payments)).filter(Boolean).map(esc).concat(news && !about ? news : []);
  const first = ['pay', 'sent'].includes(hold) ? firstPay(s.owed) : 0, top = hold === 'pay' ? 1 : notes.length; // on hold: the day support is back, Pay, then what it needs
  // The owner's choice, 31 Dec 2026: the payment that ends the hold (the amount in the sentence above it) is the first, filled button. Not when
  // that sentence asks for more than one contribution: then everything stays first.
  const ends = hold === 'pay' && first > 0 && Math.abs(first - w.need) < 0.005, btn = (main, more, text) => `<button class="btn${main ? '' : ' btn2'}" type="button" data-go="pay"${more}>${esc(text)}</button>`;
  const buttons = [btn(!ends, '', t('Pay R{amount} now', { amount: num(s.total) })), first ? btn(ends, ' data-first="1"', t('Pay R{amount} first', { amount: num(first) })) : ''];
  const pay = !paysNow(s, hold) ? '' : `<div class="sc-b">${(ends ? buttons.reverse() : buttons).join('')}</div>`;
  return `<div class="scard"${st.id ? ` id="${st.id}"` : ''} data-head="${st.head}"><div class="sc-h">${beadSign(st.sign)}<h2>${esc(statusHead(st.head, s, w, sup))}</h2></div><div class="beadline" aria-hidden="true"></div>${rows ? `<ul class="sc-r" role="list">${rows}</ul>` : ''}`
    + notes.slice(0, top).map(small).join('') + pay + notes.slice(top).map(small).join('') + (!s.paused && (['pay', 'sent'].includes(hold) || (st.support || {}).say === 'gap') ? wayString(w) : '') + '</div>';
}
/**
 * 2.79.0, "Your own beads" (in place of "4 in a row paid on time"), a row on My details since 2.123.0 (it was on Home, under "All
 * paid"): one bead for each family this member helped (beads.js helpedCalls, the server's rule), shown to nobody else. Paid beads only: never a gap, a score or a comparison. Tap a bead for the name.
 * 2.112.0: with it, the helper bead of each month they gave help to finish in (HELPER, the server's list of their own months): the
 * newest hangs from the string, older ones are smaller under it. Never an amount, a count of helpers, or a month without one.
 */
let HELPER = { bp: '', months: [] };
const helperMonths = () => (ME && HELPER.bp === ME.bp ? HELPER.months : []); // never the months of someone who signed in before on this phone
/** "December 2026"; in another language with the month word its dates use ("Dis 2026"). */
function monthWords(ym) {
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 15, 12);
  return (getLang() === 'en' ? `${d.toLocaleDateString('en-ZA', { month: 'long' })} ${d.getFullYear()}` : inLang(fmtMonth(d))).replace(/ /g, '\u00a0'); // on one line
}
function ownBeadsCard() {
  // Their own family's contribution is not "a family you helped". If the closed ones could not be read, that is not known: no beads.
  const ids = myAcct() && myAcct().closedOk !== false ? helpedCalls(ME, myAcct().allCalls) : [];
  const months = [...helperMonths()].sort().reverse();
  if (!ids.length && !months.length) return '';
  const bead = (at, x) => {
    const id = ids[at], name = callWho(id), who = name ? t('For the late {name}', { name }) : id;
    return `<button type="button" class="ob ob-${ownColour(at)}" style="--dy:${Math.round(56 * x * (1 - x))}px" data-who="${esc(who)}" aria-label="${esc(who)}"><i></i></button>`;
  };
  const helper = (ym, cls) => { const w = t('Helper bead, {month}', { month: monthWords(ym) }); return `<button type="button" class="ob ${cls}" data-edition="${esc(w)}" aria-label="${esc(w)}">${helperSvg(ym)}</button>`; };
  // A string that hangs in a gentle curve, six beads to a row; each bead sits on the curve.
  const row = (r) => {
    const n = r.to - r.from, left = Math.ceil(n / 2), at = (k) => r.from + k, list = (from, to, x) => Array.from({ length: to - from }, (_, i) => bead(at(from + i), x(i))).join('');
    return `<div class="obrow${r.helper ? ' hung' : ''}"><svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M0 8 Q50 36 100 8"/></svg>`
      + (r.helper ? `<span class="obside">${list(0, left, (i) => 0.37 * (i + 0.5) / left)}</span>${helper(months[0], 'obh')}<span class="obside">${list(left, n, (i) => 0.63 + 0.37 * (i + 0.5) / (n - left))}</span>` : list(0, n, (i) => (i + 0.5) / n)) + '</div>';
  };
  return `<div class="ownbeads" id="ownbeads"><p class="muted">${esc(t('Only you see this.'))}</p>${ownRows(ids.length, months.length > 0).map(row).join('')}
    ${months.length > 1 ? `<div class="obolds">${months.slice(1).map((ym) => helper(ym, 'obold')).join('')}</div>` : ''}
    ${ids.length ? `<p class="obsum">${esc(ids.length === 1 ? t('You helped 1 family. Siyabonga.') : t('You helped {n} families. Siyabonga.', { n: ids.length }))}</p>` : ''}
    ${months.length ? `<p class="obnote"><b id="ob-edition" aria-live="polite">${esc(t('Helper bead, {month}', { month: monthWords(months[0]) }))}</b>${esc(t('For the extra help you gave.'))}</p>` : ''}
    ${ids.length ? `<p class="hint" id="ob-who" aria-live="polite">${esc(t('Tap a bead to see the name.'))}</p>` : ''}</div>`;
}
function wireOwnBeads(box) {
  const card = box.querySelector('#ownbeads'); if (!card) return;
  card.onclick = (ev) => {
    const b = ev.target.closest('.ob'); if (!b) return;
    card.querySelectorAll('.ob').forEach((x) => x.classList.toggle('on', x === b));
    const said = card.querySelector(b.dataset.edition ? '#ob-edition' : '#ob-who'); // a helper bead says its month in the gold note
    said.textContent = b.dataset.edition || b.dataset.who;
  };
}
/**
 * The row on My details, from what Home has read already (no read of its own): not shown before Home was drawn, without a bead, or to a family
 * dealing with a death. The helper beads (2.112.0) come with what help to finish asks (loadBoost), so it is drawn again then.
 */
function paintOwnBeads() {
  const row = $('me-r-beads'), html = ME && myAcct() && HOME_SEEN === ME.bp && !QUIET ? ownBeadsCard() : '';
  row.classList.toggle('hide', !html); $('me-beads').innerHTML = html;
  wireOwnBeads(row);
}
/* ---------- the quiet Home (2.79.0, quiet.js) ---------- */
let QUIET = null, HOME_SEEN = ''; // HOME_SEEN: whose Home was drawn, so QUIET is known for them
const QUIET_NO = 'bp-quiet-no'; // what on the record was asked about and is not quiet, so Home does not wait for it again
const quietHere = () => !!(QUIET && member.token && ME);
/** Is this a family dealing with a death? Asked before Home is drawn, and only when the member's own record says it could be. */
async function findQuiet() {
  const me = ME, marks = quietMarks(me); // me: this member also after the wait
  if (!marks || me.status === 'waiting') return null;
  const certain = quietNow(me, null, Date.now(), msOf), key = `${me.bp}:${marks}`;
  let seen = ''; try { seen = localStorage.getItem(QUIET_NO) || ''; } catch { /* ignore */ }
  if (!certain && seen === key) return null;
  let list; try { list = await myRequests(); } catch { return certain; } // no signal: what the record makes certain, without steps
  const q = quietNow(me, list, Date.now(), msOf);
  if (member.viewing) return q; // 2.120.1: nothing about the viewed member is kept on the admin's phone, and that phone's own note stays
  try { if (q) localStorage.removeItem(QUIET_NO); else localStorage.setItem(QUIET_NO, key); } catch { /* ignore */ }
  return q;
}
/** A request's steps with their days, down the card: the calm blue thread (2.116.0, beads.js), on the quiet Home and in Your requests. */
function quietStepsHtml(r, state, cls = 'qsteps', marks = quietSteps(state), held = '') { // held: beside a step that waits, in place of its day
  if (!marks) return '';
  const labels = [t('Received'), t('Checked'), t('Members paying'), t('Family receives')];
  const days = [shortDay(r.received), shortDay(r.checked) || held, state === 'paying' ? t('until {date}', { date: shortDay(r.due) }) : '', shortDay(r.paid)];
  return stageList(marks.map((state, i) => ({ label: esc(labels[i]), state, day: esc(days[i]) })), { cls });
}
/** 2.120.0: the family took this payment as its last one (the server's final): said kindly, with nothing about any other amount. */
function finalWords(r) {
  return r.status === 'paid' && r.final ? t('This was the final payment, as agreed with your family. We are keeping you in our thoughts.') : '';
}
/** One request on the quiet Home, in calm words for where it is (quiet.js quietState). The rules and the money words are as before. */
function quietCard(r, ownPaid, many) {
  const state = quietState(r, Date.now(), msOf), rest = ownPaid && quietCalled(state, r) ? t('You do not need to do anything.') : '';
  const sent = t('An admin will phone you when the money is sent.');
  const [head, ...body] = {
    checking: () => [t('We are checking your request'), t('Our admins will check a few details and phone you. Please keep your request number.')],
    'name-hold': () => [t('Names being checked'), t('We are checking the names on the death certificate. They must match your family list: the same surname and at least one first name.'), t('An admin will phone you soon. If a wrong or unclear file was sent, tell the admin and send the right certificate on WhatsApp.')],
    waiting: () => [t('Your request is approved'), t('Members start paying about {date}. An admin will phone you when the money is sent.', { date: shortDay(r.opens) })],
    paying: () => [t('Members are paying now'), sent, rest],
    approved: () => [t('Your request is approved'), sent, rest],
    part: () => [t('Part of the money has been sent')],
    paid: () => [t('The family has been paid.'), r.amount > 0 && msOf(r.paid) ? t('The family received R{amount} on {date}.', { amount: num(r.amount), date: shortDay(r.paid) }) : '', finalWords(r)],
    again: () => ['', t('We are checking this request again. We are sorry for the wait. An admin will phone you.')],
    held: () => ['', t('We are checking this request. An admin will contact you.')],
    rejected: () => ['', t('Not approved. An admin will contact you to explain.')],
    'names-differ': () => ['', t('Request {no} could not be accepted because the name on the death certificate is not the same as the name on your family list.', { no: r.no })],
    'hold-stop': () => [t('We could not approve this request'), holdWhy(r), t('An admin will contact you.')], // 2.94.0: the dates are on the request itself
  }[state]();
  const see = ['name-hold', 'names-differ', 'hold-stop'].includes(state) ? `<button class="btn btn2" type="button" data-go="report" data-rq="${esc(r.no)}">${esc(t('See my request'))}</button>` : '';
  // The request number at the top of its card, with the name when there is more than one (the "not accepted" words say it already).
  const who = many ? `${r.no} · ${t('for the late {name}', { name: nameCase(r.name) })}` : state === 'names-differ' ? '' : t('Request {no}', { no: r.no });
  return `<div class="qcard">${who ? `<p class="qwho">${esc(who)}</p>` : ''}
    ${head ? `<h2>${esc(head)}</h2>` : ''}${body.filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join('')}${sentHtml(r)}${quietStepsHtml(r, state)}
    ${see}<a class="btn btn2 hide" data-qwa="${esc(r.no)}" id="qwa-${esc(r.no)}" href="#" target="_blank" rel="noopener">${esc(t('WhatsApp an admin'))}</a>${letterHtml(r, 'q')}</div>`;
}
/**
 * The member's own side, said quietly: what is still to pay (the family pays its own R75 too), a payment being checked, a hold or
 * a paused membership. Nothing is hidden that changes their support. Asks for other families (help to finish, paying ahead), the
 * admins' notice and the BP number tip wait (renderAcct does not draw them).
 */
function quietOwn(s, list) {
  const lines = [], states = list.map((r) => quietState(r, Date.now(), msOf));
  let pay = '';
  if (s.total > 0) {
    const first = s.owed[0], due = dueMsOf(first.due), amount = num(s.total);
    lines.push(!due ? t('Your own R{amount} is still to pay.', { amount })
      : due > Date.now() ? t('Your own R{amount} is still to pay, by {date}.', { amount, date: shortDay(first.due) })
        : t('Your own R{amount} is still to pay. It was due {date}.', { amount, date: shortDay(first.due) }));
    pay = `<button class="btn btn2" type="button" data-go="pay">${esc(t('Pay R{amount} now', { amount }))}</button>`;
  } else if (s.payments.some((p) => p.status === 'to-check')) lines.push(t('We have your payment. An admin will check it.'));
  else if (list.some((r, i) => quietCalled(states[i], r))) lines.push(t('Your own contribution is paid. Thank you.'));
  const hold = holdLine(s.payments, true, true), paused = !s.paused ? '' : s.feeSent ? t('Thank you, your joining fee is being checked. Your membership is paused until an admin confirms it.')
    : t('Your membership is paused until your joining fee is paid and checked.');
  const bad = payStatLine(s.payments.filter((p) => ['rejected', 'undone'].includes(p.status)));
  return `<div class="qown">${lines.length ? `<p>${esc(lines.join(' '))}</p>` : ''}${[paused, hold].filter(Boolean).map((x) => `<p class="st wait">${esc(x)}</p>`).join('')}${bad ? `<p class="st wait">${bad}</p>` : ''}${pay}</div>`;
}
function paintQuiet(box, late, s, payTile) {
  const q = QUIET, many = q.list.length > 1;
  // "For the late {name}" in small words, the name large under them (each person once).
  const who = q.names.map((n) => `<p class="qfor">${esc(t('For the late {name}')).replace('{name}', `<b>${esc(nameCase(n))}</b>`)}</p>`).join('');
  const own = quietOwn(s, q.list), ownPaid = !(s.total > 0) && !s.hold && !s.paused && !s.payments.some((p) => p.status === 'to-check');
  box.innerHTML = `${late}<div class="qhero">${candleSvg()}${who}<p class="qlala">Lala ngoxolo</p></div>`
    + q.list.map((r) => quietCard(r, ownPaid, many)).join('')
    + (q.list.length ? '' : `<div class="qcard"><a class="btn btn2 hide" data-qwa="" id="qwa-" href="#" target="_blank" rel="noopener">${esc(t('WhatsApp an admin'))}</a></div>`) + own;
  for (const a of box.querySelectorAll('[data-qwa]')) {
    waAdmin(a.id, a.dataset.qwa ? t('Sawubona, I am writing about my request {no}.', { no: a.dataset.qwa }) : `Sawubona, I need help with the member page. My BP number is ${ME.bp}.`);
  }
  $('homeref').innerHTML = '';
  payTile(true);
  nudge('tile-family', 0);
  box.classList.remove('hide');
}
/**
 * This member's own requests as memberRequests sent them (only theirs, only safe fields), kept for 2 minutes so Home does not ask
 * the server on every visit (members are on low data). Report a death always asks again.
 */
let MYREQ = null;
async function myRequests(fresh) {
  if (!fresh && MYREQ && MYREQ.bp === ME.bp && Date.now() - MYREQ.at < 2 * 60e3) return MYREQ.list;
  const bp = ME.bp, list = (await call('memberRequests', {})).requests || [];
  if (stillFor(bp)) MYREQ = { at: Date.now(), bp, list };
  return list;
}
/* ---------- help to finish (2.55.0, the server's boost.js) ---------- */
/**
 * What help to finish asks of this member now (memberBoost): { asks, mine }. Asked only once the society has used it (society.boost),
 * so it costs no data otherwise. The server decides who is asked: never a member on hold, the family's own member, or one who helped.
 */
let BOOST = { asks: [], mine: [] }, BOOST_PICK = '', BOOST_GAVE = '', HOME_OWES = false;
async function loadBoost() {
  BOOST = { asks: [], mine: [] };
  if (!SOC || !SOC.boost || !member.token) return BOOST;
  const bp = ME && ME.bp;
  try { const b = await call('memberBoost', { op: 'see' }); if (stillFor(bp)) { BOOST = b; HELPER = { bp, months: b.beads || [] }; } } catch { /* no signal: nothing is shown */ }
  return BOOST;
}
/** "Mavis N." inside a sentence; lateEnd: at the end of one ("for the late Mavis N."), so the full stop is not written twice. */
const lateName = (n) => mask(n);
const lateEnd = (n) => mask(n).replace(/\.$/, '');
/**
 * Home: a gentle, optional line for each family, and what the member gave (and what came back). 2.55.14 (the owner, 23 Dec 2026):
 * "Help the family of the late Mavis N.: R20" and one short line per family; how it works is said once, folded, under them all.
 * The button says "Give R20" when the member owes nothing (Pay then shows only the help), "Add it to a payment" while they owe.
 */
async function paintBoost() {
  const box = $('homeboost'); if (!box) return;
  const bp = ME && ME.bp;
  await loadBoost();
  if (!$('homeboost') || !stillFor(bp)) return;
  paintOwnBeads();
  const give = (a) => (helpButton(HOME_OWES) === 'give' ? t('Give R{amount}', { amount: num(a.amount) }) : t('Add it to a payment'));
  const ask = (a) => `<div class="boost"><h3>${esc(t('Help the family of the late {name}: R{amount}', { name: lateName(a.person), amount: num(a.amount) }))}</h3>
    <p>${esc(t('Your choice. It helps the family reach R15,000.'))} <span class="muted">${esc(t('Open until {date}.', { date: shortDay(a.until) }))}</span></p>
    <div class="row"><button class="btn btn2" type="button" data-boostpay="${esc(a.no)}">${esc(give(a))}</button>${a.credit ? `<button class="btn btn2" type="button" data-boostuse="${esc(a.no)}">${esc(t('Use R{amount} of my money paid ahead', { amount: num(a.amount) }))}</button>` : ''}</div>
    <p class="msg err hide" role="alert"></p></div>`;
  const how = BOOST.asks.length ? `<details class="small boosthow"><summary>${esc(t('How it works'))}</summary><p>${esc(t('Your choice. It helps the family reach R15,000. What late members pay goes to the family first. Once the family has R15,000, or has had its last payment, what late members pay is given back to you, up to what you gave.'))}</p></details>` : '';
  // 2.59.4 (memberux.js boostMineLine): nothing given back yet says "Thank you." ("Given back so far: R0" read like a mistake).
  const mineText = (m) => {
    const v = { gave: num(m.gave), back: num(m.back), name: lateEnd(m.person) }, line = boostMineLine(m);
    if (line === 'off') return t('You gave R{gave} to help finish for the late {name}. R{back} was given back. Late members did not pay the rest, so it is closed. Thank you.', v);
    if (line === 'back') return t('You gave R{gave} to help finish for the late {name}. It was given back as money paid ahead. Thank you.', v);
    if (line === 'some') return t('You gave R{gave} to help finish for the late {name}. Given back so far: R{back}.', v);
    return t('You gave R{gave} to help finish for the late {name}. Thank you.', v);
  };
  // 2.81.2 (the owner): one thank-you per family. Right after giving, that family's own line is the thank-you (announced), not a second one.
  const mine = (m) => `<p class="msg ok boostmine"${m.no === BOOST_GAVE ? ' role="status"' : ''}>${esc(mineText(m))}</p>`;
  const checking = (c) => `<p class="msg ok boostmine">${esc(t('Your R{amount} to help finish for the late {name} is being checked. Thank you.', { amount: num(c.amount), name: lateName(c.person) }))}</p>`;
  // 2.62.0: owing nothing with two or more families asked, one button gives to all of them in one payment (Pay opens with each
  // ticked); each family keeps its own line and button above.
  const sum = Math.round(BOOST.asks.reduce((t, a) => t + Number(a.amount), 0) * 100) / 100, n = BOOST.asks.length;
  const all = n > 1 && helpButton(HOME_OWES) === 'give' ? `<div class="row boostall"><button class="btn" type="button" data-boostpay="${ALL}">${esc(n === 2 ? t('Give R{amount} to both families', { amount: num(sum) }) : t('Give R{amount} to all {n} families', { amount: num(sum), n }))}</button></div>` : '';
  box.innerHTML = BOOST.asks.map(ask).join('') + all + how + (BOOST.checking || []).map(checking).join('') + BOOST.mine.filter((m) => newsOn(`help ${m.no} ${m.gave} ${m.back} ${m.state}`, Number(m.at) || 0)).map(mine).join(''); BOOST_GAVE = '';
  box.querySelectorAll('[data-boostpay]').forEach((b) => { b.onclick = () => { BOOST_PICK = b.dataset.boostpay; needMember('pay').catch((e) => alertBox(e)); }; });
  box.querySelectorAll('[data-boostuse]').forEach((b) => {
    b.onclick = sends(async () => {
      const a = BOOST.asks.find((x) => x.no === b.dataset.boostuse), err = b.closest('.boost').querySelector('[role="alert"]');
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = t('Tap again to give R{amount}', { amount: num(a.amount) }); return; }
      err.classList.add('hide');
      const say = (x) => { err.textContent = x.message; err.classList.remove('hide'); }, bp = await sender(say); if (!bp) return;
      try {
        await run('memberBoost', { op: 'give', no: a.no }, 'Saving…');
        if (!answered(bp)) return;
        // The money paid ahead changed: Home is read and drawn again; that family's "You gave R… Thank you." line is the one thank-you.
        BOOST_GAVE = a.no;
        ME = null; ACCT = null; await renderAcct();
      } catch (x) { sendFailed(bp, x, say); }
    });
  });
}
/* ---------- early help (2.55.8, the server's earlyrules.js) ---------- */
/**
 * Home: money the member paid early that two admins marked as early help for Help to finish (ME.early: only what is kept, and what went
 * back in the last 30 days). Drawn from what Home already read: no extra data. Shown also while Help to finish is off: it is their
 * money. They can make it money paid ahead again (it then pays what they owe, as all money paid ahead does).
 */
function paintEarly() {
  const box = $('homeearly'); if (!box || !ME) return;
  const e = ME.early || {}, left = Number(e.left || 0), told = e.told && Number(e.told.amount) > 0 && newsOn(`early ${e.told.amount} ${msOf(e.told.at)}`, msOf(e.told.at)) ? e.told : null;
  box.innerHTML = (left > 0 ? `<div class="boost early"><h3>${esc(t('R{amount} kept for Help to finish', { amount: num(left) }))}</h3>
    <p>${esc(t('You paid this early to help families. When Help to finish starts for a family, what you are asked for that family is taken from it.'))}</p>
    <p class="muted">${esc(t('It does not pay your contributions. What is not needed becomes money paid ahead again.'))}</p>
    <button class="btn btn2" type="button" id="early-back">${esc(t('Use it for my own payments instead'))}</button><p class="msg err hide" role="alert"></p></div>` : '')
    + (told ? `<p class="msg ok boostmine">${esc(t('R{amount} of your early help is money paid ahead again.', { amount: num(told.amount) }))}</p>` : '');
  const b = $('early-back'); if (!b) return;
  b.onclick = sends(async () => {
    const err = b.parentNode.querySelector('[role="alert"]');
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = t('Tap again to make it money paid ahead'); return; }
    err.classList.add('hide');
    const say = (x) => { err.textContent = x.message; err.classList.remove('hide'); }, bp = await sender(say); if (!bp) return;
    try { await run('memberBoost', { op: 'unkeep' }, 'Saving…'); if (!answered(bp)) return; ME = null; ACCT = null; await renderAcct(); } catch (x) { sendFailed(bp, x, say); }
  });
}
/* ---------- the BP number as the bank reference (2.70.0, the server's reftip.js) ---------- */
const refKept = () => { try { return JSON.parse(localStorage.getItem(REF_KEY) || 'null'); } catch { return null; } };
const refKeep = (k) => { try { localStorage.setItem(REF_KEY, JSON.stringify(k)); } catch { /* private window: asked again next time */ } };
/**
 * Home: a kind card for a member whose newest confirmed payment came into the bank without their BP number in the reference, with a
 * big Copy button and "Got it" (hidden until a newer payment without it). The server decides from the member's own tied bank line and
 * answers only yes or no; the phone asks only when the newest payment went through the bank, and keeps the answer for 12 hours.
 */
async function paintRefTip() {
  const box = $('homeref'); if (!box) return;
  if (!ME || !myAcct() || member.viewing) { box.innerHTML = ''; return; } // 2.72.2: outside the account card now, so cleared here
  const bp = ME.bp, last = refAsk(myAcct().payments);
  let k = refKept();
  const step = refPlan(k, bp, last);
  if (step === 'none') { box.innerHTML = ''; return; }
  if (step === 'ask') {
    let r; try { r = await call('memberRefTip', {}); } catch { return; } // no signal: nothing is shown
    k = refRemember(k, bp, last, r); refKeep(k);
  }
  if (!$('homeref') || !ME || ME.bp !== bp || !refShown(k)) { box.innerHTML = ''; return; }
  // The BP number in bold inside the sentence, in the member's language (the sentence is translated whole, then the number marked).
  const said = esc(t('Please use {bp} as the reference when you pay. It lets us find your payment in the bank straight away.', { bp })).replace(esc(bp), `<b class="code">${esc(bp)}</b>`);
  const copy = t('Copy {what}', { what: bp });
  box.innerHTML = `<div class="boost reftip"><p>${said}</p><div class="row"><button class="btn" type="button" data-copy="${esc(bp)}" data-label="${esc(copy)}">${esc(copy)}</button>
    <button class="linkbtn" type="button" id="reftip-ok">${esc(t('Got it'))}</button></div></div>`;
  $('reftip-ok').onclick = () => { refKeep({ ...k, ok: k.no }); box.innerHTML = ''; };
}
/* ---------- on hold: I am staying, I need help, I want to leave (2.51.0, the server's pledge.js) ---------- */
/** The wait after coming back, on "I want to leave" (2.115.0: three months once that day has come, both while it is ahead). */
function leaveWords() {
  const k = waitPhase(threeDay(), today());
  return k ? t(LEAVING[k], { date: threeDate() }) : t('You have 7 days to change your mind. If you come back, you pay what you missed, and you and your family wait 30 days.');
}
/** Ask the server what this member may choose, and draw it under the money card. No signal, or a death in the family: nothing is shown. */
async function paintHoldPick() {
  const bp = ME && ME.bp; let c = null; try { c = (await call('memberHold', {})).choice; } catch { return; }
  if (!stillFor(bp)) return;
  drawHoldPick(c);
}
function drawHoldPick(c, tab = '') {
  const box = $('holdpick'); if (!box) return;
  if (!c) { box.innerHTML = ''; return; }
  const shut = tab === '-'; if (shut) tab = ''; // the open row was tapped again: all three closed
  const R = { amount: num(c.amount) }, day = (d) => shortDay(d + 'T12:00:00+02:00');
  // 2.123.0: not asked "Cannot pay it all today?" when there is nothing to pay now; an answer already given still shows. Help has an admin's WhatsApp.
  if (c.state === 'none' && myAcct()) { const s = homeState(); if (!paysNow(s, holdKind(homeWay(s.payments)))) { box.innerHTML = ''; return; } }
  const said = c.state === 'stay' ? t('Siyabonga. You promised to pay R{amount} by {date}.', { ...R, date: day(c.until) })
    : c.state === 'passed' ? t('Your date has passed. You still owe R{amount}. Please pay, or talk to us.', R)
      : c.state === 'help' ? t('Thank you for telling us. An admin will contact you privately.')
        : c.state === 'leave' ? t('You asked to leave. An admin can confirm it from {date}. Until then you can change your mind.', { date: day(c.confirmFrom) }) : '';
  if (said && !tab && !shut) {
    box.innerHTML = `<div class="pick said" role="status"><p class="pk-said">${esc(said)}</p>${c.state === 'stay' ? `<p>${esc(t('Your support stays on hold until everything late is paid and checked. Support is back the day after the 72 hours end, counted from when your payment reaches us. If it reaches us on a Monday, support is back from Friday.'))}</p>` : ''}
      <button class="btn btn2" type="button" id="pk-other">${esc(c.state === 'leave' ? t('I want to stay') : c.state === 'passed' ? t('I need help') : t('Choose something else'))}</button><p class="msg err hide" id="pk-err" role="alert"></p></div>`;
    askBuddy(c);
    $('pk-other').onclick = () => (c.state === 'leave' ? choosePick({ choice: 'undo' }) : drawHoldPick(c, c.state === 'stay' || c.state === 'passed' ? 'help' : 'stay'));
    return;
  }
  // The way back (24 Dec 2026): three rows, each with what happens in a few words; the one tapped opens under it (tapped again, it closes).
  const on = tab, tabs = [['stay', t('I am staying'), t('Promise a day to pay')], ['help', t('I need help'), t('An admin contacts you privately')], ['leave', t('I want to leave'), t('You have 7 days to change your mind')]];
  const soon = new Date(Date.parse(c.today + 'T12:00:00Z') + 7 * 864e5).toISOString().slice(0, 10);
  const panel = !on ? '' : on === 'stay' ? (c.mayStay ? `<p>${esc(t('I will pay the R{amount} that is late by this day:', R))}</p><input type="date" id="pk-date" aria-label="${esc(t('The day I will pay'))}" min="${esc(c.today)}" max="${esc(c.last)}" value="${esc(soon)}">
      <p>${esc(t('You can pay R75 at a time. Your support stays on hold until everything late is paid and checked. Support is back the day after the 72 hours end, counted from when your payment reaches us. If it reaches us on a Monday, support is back from Friday.'))}</p><button class="btn" type="button" id="pk-go">${esc(t('Promise this day'))}</button>`
    : `<p>${esc(t('Please choose “I need help”. An admin will agree on a new date with you.'))}</p>`)
    : on === 'help' ? `<p>${esc(t('Money is tight, or there has been a death in the family. An admin will contact you privately, and can agree on a later day with you.'))}</p><button class="btn" type="button" id="pk-go">${esc(t('Ask an admin'))}</button>`
      : `<p>${esc(t('Your family will no longer be supported. Contributions you paid went to families and are not given back. Money you paid ahead is given back.'))}</p><p>${esc(leaveWords())}</p><button class="btn btn2" type="button" id="pk-go">${esc(t('Ask to leave'))}</button>`;
  box.innerHTML = `<div class="pick open"><h2>${esc(t('We would love you to stay'))}</h2><p>${esc(t('Cannot pay it all today? Please choose one. Only our admins see your answer.'))}</p>
    <div class="pk-tabs">${tabs.map(([k, l, m]) => `<button type="button" data-pick="${k}" aria-expanded="${k === on}"><span><b>${esc(l)}</b><small>${esc(m)}</small></span><svg class="i" aria-hidden="true"><use href="#i-chev"/></svg></button>${k === on ? `<div class="pk-body">${panel}</div>` : ''}`).join('')}</div>
    <p class="msg err hide" id="pk-err" role="alert"></p></div>`;
  box.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => { drawHoldPick(c, b.dataset.pick === on ? '-' : b.dataset.pick); const n = box.querySelector(`[data-pick="${b.dataset.pick}"]`); if (n) n.focus(); }; });
  if (on === 'help') askBuddy(c);
  const go = $('pk-go');
  if (go) go.onclick = () => {
    if (on === 'leave' && !go.dataset.sure) { go.dataset.sure = 1; go.textContent = t('Tap again: I want to leave'); return; }
    choosePick({ choice: on, ...(on === 'stay' ? { until: $('pk-date').value } : {}) });
  };
}
/** 2.52.0: "Ask a buddy": the member's own link for someone they choose (the server's buddy.js). Under I need help, and after a choice to stay. */
function askBuddy(c) {
  const box = $('holdpick') && ($('holdpick').querySelector('.pk-body') || $('holdpick').querySelector('.pick')); if (!box || c.state === 'leave') return;
  budLink(box, 'pk-err', true);
}
/**
 * The folded "Ask someone you trust to help" with Make my link, at the end of box; err: the id of the error line it uses. late: on hold
 * (the words say "what is late"); 2.74.0: false for a member who owes but is not on hold yet (paintOweBuddy). The WhatsApp message
 * follows what the server says the buddy is asked for.
 */
function budLink(box, err, late) {
  box.insertAdjacentHTML('beforeend', `<details class="small" id="pk-bud"><summary>${esc(t('Ask someone you trust to help'))}</summary>
    <p>${esc(late ? t('We make a private link for you. You choose who gets it. They see your first name, your BP number and what is late, and pay for you.') : t('We make a private link for you. You choose who gets it. They see your first name, your BP number and what you owe, and pay for you.'))}</p>
    <p>${esc(t('You settle it between yourselves. This can be done once in 6 months.'))}</p><button class="btn btn2" type="button" id="pk-budgo">${esc(t('Make my link'))}</button></details>`);
  $('pk-budgo').onclick = sends(async () => {
    $(err).classList.add('hide');
    const say = (x) => fail(err, x), bp = await sender(say); if (!bp) return;
    try {
      const r = await run('memberBuddy', {}, 'Saving…'), url = `${location.origin}${location.pathname}?buddy=${r.token}`;
      if (!answered(bp)) return; // the link is theirs alone
      const msg = r.late === false ? t('Hi. I need help with my burial society contribution (R{amount}). Can you help me? This is my private link: {url}', { amount: num(r.amount), url })
        : t('Hi. I am behind with my burial society contributions (R{amount}). Can you help me? This is my private link: {url}', { amount: num(r.amount), url });
      $('pk-budgo').outerHTML = `<p class="msg ok">${esc(t('Your link is ready. It works for 14 days, for one payment.'))}</p><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">${esc(t('Send it on WhatsApp'))}</a>`;
    } catch (x) { sendFailed(bp, x, say); }
  });
}
/**
 * 2.74.0 (the owner, 24 Dec 2026): a member who owes but is not on hold can ask a buddy too, so someone can help before a hold starts:
 * one quiet fold under the money card. Only when the card says something is owed (a payment waiting for a check already counts, as on
 * the card), never while viewing as a member, and not while the family is dealing with a death (mourningNow). The server checks it all again.
 */
async function paintOweBuddy(s) {
  const box = $('homebud'); if (!box || !ME || member.viewing || !(s.total > 0)) return;
  const bp = ME.bp;
  try { if (await mourningNow()) return; } catch { return; } // no signal: nothing is shown
  if (!$('homebud') || !ME || ME.bp !== bp) return;
  box.innerHTML = '<div class="owebud"></div>';
  budLink(box.firstChild, 'hb-err', false);
  box.firstChild.insertAdjacentHTML('beforeend', '<p class="msg err hide" id="hb-err" role="alert"></p>');
}
/**
 * A death the family is dealing with, as the server's pledge.js mourning: someone on the list (or the main member) died in the last 30
 * days, or one of the member's requests is still open. Requests are asked for only when the member reported a death (as paintHomeHold).
 */
/** A family dealing with a death gets no cheerful screen. No signal: what Home already knows. */
const grieving = async () => !!QUIET || mourningNow().catch(() => false);
async function mourningNow() {
  const died = [...(ME.family || []).map((f) => f && f.deceasedAt), ME.mainDeceasedAt, ...(ME.pastMain || []).map((x) => x && x.mainDeceasedAt)];
  if (died.some((at) => at && Date.now() - msOf(at) < 30 * 864e5)) return true;
  if (!ME.mainRequestNo && !(ME.family || []).some((p) => p.requestNo)) return false;
  return (await myRequests()).some((r) => ['pending', 'disputed', 'approved'].includes(r.status));
}
const choosePick = sends(async (data) => {
  const e = $('pk-err'), say = (x) => fail('pk-err', x); if (e) e.classList.add('hide');
  const bp = await sender(say); if (!bp) return;
  try { const c = (await run('memberChoose', data, 'Saving…')).choice; if (answered(bp)) drawHoldPick(c); } catch (x) { sendFailed(bp, x, say); }
});
/**
 * The account checklist: a row only while the family list is missing. 2.33.0: no joining fee row: the money card above says it
 * (owed, or being checked), so it is not said twice.
 */
function checklist(s) {
  const row = (ok, label, text) => `<div class="ar ${ok ? 'yes' : 'todo'}"><span class="ai">${icon(ok ? 'check' : 'warn')}</span><span class="al">${esc(t(label))}</span><b>${esc(t(text))}</b></div>`;
  return !s.live && ME.status === 'active' ? row(false, 'Family list', 'Not registered yet') : '';
}
/** Why a payment was not accepted or was undone (2.55.6): the sentence for the reason an admin chose, never what an admin typed. */
const whyTxt = (p) => t(payReasonText(p.memberWhy));
/**
 * 2.83.0, a top-up (money.js topUpWords): an admin found a confirmed payment of theirs was counted for less than the bank or the slip
 * shows, and a second admin confirmed the difference. Where that money went, in one sentence; '' for any other payment. A top-up that was
 * not accepted is never shown (loadAcct): it was the admins' own check, not the member's payment.
 */
function topUpTxt(p) {
  const w = topUpWords(p); if (!w) return '';
  const v = { amount: num(w.vars.amount), paid: num(w.vars.paid), date: shortDay(w.vars.date) };
  if (/, and the rest/.test(w.key)) return t('R{amount} paid what you owed, and the rest was added to your money paid ahead (your R{paid} payment on {date}).', v);
  return /paid what you owed/.test(w.key) ? t('R{amount} paid what you owed (your R{paid} payment on {date}).', v) : t('R{amount} added to your money paid ahead (your R{paid} payment on {date}).', v);
}
/**
 * 2.122.2: is this good news still to be told (memberux.js newsShown)? Once: it goes when the member leaves the page it is on, or the app.
 * what: 'pay P-…', 'help C-… …'; page: where it is drawn. Drawn while that page or the app is not in front, it does not count as seen.
 */
const NEWS_KEY = 'bp-news', NEWS = { raw: '', here: new Set() }; // raw: for a phone that keeps nothing (a private window), while the page is open
function newsOn(what, at, page = 'home') {
  const key = `${ME ? ME.bp : ''} ${what}`;
  let raw = NEWS.raw; try { raw = localStorage.getItem(NEWS_KEY) || raw; } catch { /* ignore */ }
  const r = newsShown(raw, key, at, NEWS.here);
  if (r.show && !document.hidden && !$('v-' + page).classList.contains('hide')) {
    NEWS.here.add(key); NEWS.raw = r.raw;
    try { localStorage.setItem(NEWS_KEY, r.raw); } catch { /* ignore */ }
  }
  return r.show;
}
/** The app went behind another one: what was on the page is seen. Back on Home, Home is drawn without it. */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { NEWS.gone = NEWS.here.size > 0; NEWS.here.clear(); return; }
  if (NEWS.gone && ME && myAcct() && !$('v-home').classList.contains('hide')) renderAcct();
  NEWS.gone = false;
});
/**
 * What a member must know about a payment besides where it is (the status card's "Last payment" says that, 2.123.0), as a whole sentence: one
 * that looks like another payment of theirs, one that was not accepted or undone in the last 7 days, with why, and a top-up (told once). Plain text.
 */
function payStatLine(all) {
  const wait = all.find((p) => p.status === 'to-check' && !p.topUp); // 2.83.0: a top-up waiting is the admins' check, not money the member sent
  // Held (2.6.0): it may be the same money as another payment of theirs, so an admin checks both before confirming it.
  if (wait) return !wait.held ? '' : esc(t('Payment {no} (R{amount}) arrived. It looks like another payment of yours, so an admin is checking both. You do not need to send it again.', { no: wait.no, amount: num(wait.amount) }));
  // 2.55.6: the newest decision of the last 7 days is said.
  const when = (p) => ms(p.status === 'undone' ? p.undoneAt : p.decidedAt);
  const p = all.filter((x) => ['confirmed', 'rejected', 'undone'].includes(x.status) && Date.now() - when(x) < 7 * 864e5).sort((a, b) => when(b) - when(a))[0];
  if (!p) return '';
  if (p.status === 'confirmed') return p.topUp && newsOn(`pay ${p.no}`, when(p)) ? esc(topUpTxt(p)) : ''; // 2.83.0; 2.122.2: once
  return esc(`${p.status === 'rejected' ? t('Payment {no} (R{amount}) was not accepted.', { no: p.no, amount: num(p.amount) }) : t('Payment {no} (R{amount}) was undone. It no longer counts.', { no: p.no, amount: num(p.amount) })} ${whyTxt(p)}`);
}
/** Our bank details, one line each, with Copy for the account number (Pay, and the buddy page). */
const bankLines = (b) => [['Bank', b.bank], ['Account name', b.accountName], ['Account no.', b.accountNumber, 1], ['Branch code', b.branchCode]]
      .filter((x) => x[1]).map((x) => `<div class="bk${x[2] ? ' hascpy' : ''}"><span>${esc(x[0])}</span><b>${esc(x[1])}</b>${x[2] ? `<button class="cpy" type="button" data-copy="${esc(x[1])}" aria-label="Copy ${esc(x[0])}">Copy</button>` : ''}</div>`).join('');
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
  box.innerHTML = `${icon('megaphone')}<div><b class="mh">From the admins</b><p>${esc(n.text)}</p></div><button type="button" class="xbtn" aria-label="Close this notice">${icon('x')}</button>`;
  box.querySelector('button').onclick = () => { box.classList.add('hide'); try { localStorage.setItem('bp-notice', at); } catch { /* ignore */ } };
  box.classList.remove('hide');
}
/** 2.76.0: a contribution they paid for was stopped: what they paid is money paid ahead now. Shown until they close it; never why. */
function renderStopNote() {
  const box = $('stopnote'), key = 'bp-stopped';
  let seen = ''; try { seen = localStorage.getItem(key) || ''; } catch { /* ignore */ }
  const x = stopNews(ME, seen, msOf);
  if (!x) { box.classList.add('hide'); return; }
  box.innerHTML = `${icon('coins')}<div><b class="mh">${esc(t('Your money is safe'))}</b><p>${esc(t('Contribution {id} was stopped. The R{amount} you paid for it is now money paid ahead. It pays what you still owe first, then your next contribution. You do not need to do anything.', { id: x.callId, amount: num(x.amount) }))}</p></div><button type="button" class="xbtn" aria-label="${esc(t('Close'))}">${icon('x')}</button>`;
  box.querySelector('button').onclick = () => { try { localStorage.setItem(key, `${seen} ${x.callId}`.trim().slice(-200)); } catch { /* ignore */ } box.classList.add('hide'); };
  box.classList.remove('hide');
}
/* ---------- society and member data ---------- */
let SOCLOAD = null; // the read in progress is shared (2.53.0: it was read twice on opening)
function loadSociety() {
  if (!SOCLOAD) SOCLOAD = readSociety().finally(() => { SOCLOAD = null; });
  return SOCLOAD;
}
async function readSociety() {
  if (SOC) return SOC;
  if (!member.token) return {}; // the society's details are shown once signed in
  SOC = (await getDoc(doc(db, `societies/${SID}`))).data() || {};
  if (SOC.name) setName(SOC.name);
  setSocietyLook(SOC.look); setSocietyLoader(SOC.loader); paintLookPicker();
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
let MELOAD = null; // { bp, run }: the read in progress: Home and an invite link opened at the same time share it (2.22.5)
async function loadMe() {
  const bp = member.bp;
  if (!bp) return null;
  checkMember();
  if (MELOAD && MELOAD.bp === bp) return MELOAD.run; // 2.125.0: never the read for the member who was signed in before
  busy(true);
  const load = { bp };
  MELOAD = load;
  load.run = (async () => {
    PRE = { bp, at: Date.now(), got: readAcct(bp) }; PRE.got.catch(() => {}); // a read that fails is asked again by loadAcct
    const [, me] = await Promise.all([loadSociety(), getDoc(doc(db, `societies/${SID}/members/${bp}`))]);
    if (member.bp !== bp) return null; // signed out, or another member signed in, meanwhile
    ME = me.data() || null; if (ME) { WHOSE = bp; HELD = ''; }
    return ME;
  })().finally(() => { if (MELOAD === load) MELOAD = null; busy(false); });
  return load.run;
}
/** The version of the rules box this page shows (data-version on "Our updated rules"; rules.RULES_VERSION on the server). */
function rulesShown() { return $('rules-box').dataset.version || ''; }
/** The day the wait becomes three months, or '' (2.115.0): from the society once signed in, else from what the Join page reads. */
const threeDay = () => (SOC ? threeOn(SOC) : (JINFO && JINFO.three) || '');
/** "1 Jan 2027": that day in the member's language, always with the year. */
const threeDate = () => yearDay(threeDay());
/** "30 Mar 2027": any day that way. */
const yearDay = (v) => inLang(fmtDay(v, 'en-ZA', new Date(0))).split(', ').pop();
const PAGE_RULES = { version: $('rules-box').dataset.version, line: $('rules-new').textContent, for: $('rules-new').dataset.for };
/**
 * 2.115.0: the rules box, Help and Join say the waiting period that is in force (waitwords.js). No date set: the page stays as it is.
 * With the date the rules box is a version of its own (RULES_THREE), so a member who accepts is recorded against what they read.
 */
function paintWait() {
  const three = threeDay(), phase = waitPhase(three, today()), date = three ? threeDate() : '', box = $('rules-box');
  if (!three && box.dataset.version === PAGE_RULES.version && !document.querySelector('[data-w3]')) return;
  box.dataset.version = three ? RULES_THREE : PAGE_RULES.version;
  $('rules-new').dataset.for = three ? RULES_THREE : PAGE_RULES.for;
  $('rules-new').textContent = three ? t(RULES_NEW_LINE, { date }) : t(PAGE_RULES.line);
  document.querySelectorAll('[data-w3more]').forEach((e) => e.remove());
  document.querySelectorAll('#rules-box li, #v-help .faq p, #jn-steps b').forEach((e) => {
    const n = e.firstChild, was = e.dataset.w3 || (n && n.__en) || e.textContent.replace(/\s+/g, ' ').trim(), x = SWAPS.find((s) => s.was === was);
    if (!x) return;
    const words = wordsFor(x, phase);
    if (words) { e.dataset.w3 = was; e.textContent = t(words, { date }); } else if (e.dataset.w3) { e.textContent = t(was); delete e.dataset.w3; }
    if (phase) (x.more || []).slice().reverse().forEach((m) => { const li = document.createElement('li'); li.dataset.w3more = '1'; li.textContent = t(m); e.after(li); });
  });
}
/** Has the member accepted the rules the society asks for, or newer ones (2.28.0, the same rule as rules.rulesAccepted on the server)? */
const rulesOk = () => { const want = rulesWant(SOC), v = String((ME && ME.rules && ME.rules.version) || ''); return !want || v === want || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v > want); };
const popiaOk = () => !!(ME && ME.popia && ME.popia.version === (SOC.popiaVersion || '1') && rulesOk());
/**
 * 2.28.0: the member accepted older rules than the ones this page shows, so the screen says in one line what is new. The line names
 * the rules it was written for (data-for): when the box changes again it stays hidden until it is written for the new rules.
 */
function rulesChanged() { const v = String((ME && ME.rules && ME.rules.version) || ''); return !!v && v < rulesShown() && $('rules-new').dataset.for === rulesShown(); }

/** Screens that need a signed-in member go through here: sign in -> privacy -> screen. */
async function needMember(v) {
  NEXT = v; checkMember();
  const mine = ASKED += 1;
  if (member.viewing && !member.token) return viewEnded();
  if (!member.token) { $('si-step').textContent = v === 'report' ? 'Step 1 of 2' : 'Sign in'; show('signin'); if (!$('in-kept').classList.contains('hide')) setTimeout(() => $('in-code').focus(), 50); return; }
  // 2.22.5: a saved sign-in the server refuses (or with no record) signs out and shows the sign-in, never "You do not have access
  // to that" on the half signed-in home; with no connection the member is told to try again and stays signed in.
  const st = await meState();
  if (mine !== ASKED) return;
  if (st === 'retry') throw ME_ERR; // alertBox says why
  if (!ME) { if (member.viewing) return viewEnded(); renderAcct(); return needMember(v); }
  if (!popiaOk() && !member.viewing) return show('popia'); // a super admin viewing the page sees it as it is, without accepting for the member
  await LANG_READY; // 2.55.14: the screen's sentences are made in the member's language
  if (mine !== ASKED) return;
  return open(v);
}
function open(v) {
  if (v === 'family') renderFamily();
  if (v === 'pay') renderPay();
  if (v === 'report') renderReport();
  if (v === 'history') renderHistory();
  if (v === 'me') renderMe();
  show(v);
  if (v === 'family' && (history.state || {}).fp) famOne(history.state.fp, false); // 2.125.0: Back, or a refresh, on a person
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
  c.type = on ? 'text' : 'password'; $('in-code-show').textContent = on ? t('Hide') : t('Show'); $('in-code-show').setAttribute('aria-pressed', String(on));
};
$('b-signin').onclick = async () => {
  $('e-signin').textContent = ''; $('b-help').classList.add('hide');
  // 2.55.14: an empty box is named here, before the server is asked (it answered "could not match" for a box left empty).
  const kept = !$('in-kept').classList.contains('hide');
  if (emptyBox([...(kept ? [] : [['in-bp', t('Please type your BP number.')], ['in-cell', t('Please type your cellphone number.')]]), ['in-code', t('Please type your secret code.')]])) return;
  try {
    const own = $('in-keep').checked; // "This is my own phone": stay signed in for 6 months
    const who = { sid: SID, bp: $('in-bp').value, cell: $('in-cell').value, code: $('in-code').value };
    const r = await run('memberSignIn', { ...who, ...(own ? { trusted: true } : {}) }, t('Signing in…'));
    member.set(r.token, own); // otherwise kept only until this tab closes (shared phones)
    checkMember(); // before anything is asked or kept for the one who signs in now
    keepDetails(); endedLine('');
    $('in-code').value = ''; $('in-code').type = 'password'; $('in-code-show').textContent = t('Show');
    // 2.55.14: not ticked: asked once, clearly, on the next screen (ownPhoneAsk); the details wait only for the answer, never stored.
    ownPhoneAsk(askOwnPhone({ ticked: own, viewing: !!member.viewing }) ? who : null);
    ME = null; await needMember(NEXT);
  } catch (e) { fail('e-signin', e); offerHelp(); }
};
/**
 * "Is this your own phone?" (2.55.14, the hands-on review): most members never ticked the small box, so they were signed out each
 * time the app closed. After signing in without it, one question at the top of the next screen. Yes signs in again as "own phone"
 * (6 months, and the BP number and cellphone remembered, as the box did), using the details just typed; No, or 10 minutes, and
 * they are forgotten. A super admin viewing a member's page is never asked.
 */
let OWNQ = null;
function ownPhoneAsk(who) {
  clearTimeout(OWNQ && OWNQ.timer); OWNQ = null;
  const box = $('ownq'); box.classList.toggle('hide', !who); box.innerHTML = '';
  if (!who) return;
  OWNQ = { who, timer: setTimeout(() => ownPhoneAsk(null), 10 * 60e3) };
  box.innerHTML = `<p><b class="mh">${esc(t('Is this your own phone?'))}</b>${esc(t('Yes: you stay signed in on this phone for 6 months. No: you are signed out when you close the app.'))}</p>
    <div class="row"><button class="btn" type="button" id="ownq-yes">${esc(t('Yes, my own phone'))}</button><button class="btn btn2" type="button" id="ownq-no">${esc(t('No'))}</button></div><p class="msg err hide" role="alert" id="e-ownq"></p>`;
  $('ownq-no').onclick = () => ownPhoneAsk(null);
  $('ownq-yes').onclick = async () => {
    const w = OWNQ && OWNQ.who; if (!w) return ownPhoneAsk(null);
    try {
      const r = await run('memberSignIn', { ...w, trusted: true }, t('Saving…'));
      if (!OWNQ || OWNQ.who !== w) return; // signed out meanwhile: never signed in again by a late answer
      member.set(r.token, true);
      $('in-keep').checked = true; keepDetails(); ownPhoneAsk(null);
    } catch (e) { $('e-ownq').textContent = e.message || String(e); $('e-ownq').classList.remove('hide'); }
  };
}
/** The society's help number (empty if it has none), asked once. */
async function helpCell() {
  if (HELP === null) { try { HELP = (await call('helpInfo', { sid: SID })).helpCell || ''; } catch { return ''; } }
  return HELP;
}
/** Point a "WhatsApp an admin" button at the help number with a first message; hidden when the society has no help number. */
async function waAdmin(id, text) {
  const bp = WHOSE, n = await helpCell(), a = $(id); if (!a || (bp && !stillFor(bp))) return false; // the text can have their BP number in it
  a.classList.toggle('hide', !n);
  if (n) a.href = `https://wa.me/27${n.slice(1)}?text=${encodeURIComponent(text)}`;
  return !!n;
}
function paintHelp() {
  paintHow();
  // 2.80.0: the bead band only once it is known the family is not grieving (also a death an admin recorded, with no quiet Home).
  const band = $('help-band'); band.classList.add('hide'); grieving().then((g) => band.classList.toggle('hide', g));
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
/*
 * The one-time link from the invite message (or "Send sign-in link"): BP number in the link, the last 4 digits of the cellphone typed
 * here, and (2.29.0) the secret code the member chooses now. Admins never see it.
 */
let LINK = null;
$('b-link').onclick = async () => {
  $('e-link').textContent = '';
  const last4 = $('lk-last').value.replace(/\D/g, '');
  const c1 = $('lk-code').value.trim(), c2 = $('lk-code2').value.trim();
  ['lk-code', 'lk-code2'].forEach((id) => fieldError($(id), ''));
  if (last4.length !== 4) { $('e-link').textContent = t('Please type the 4 digits.'); return; }
  if (!/^\d{6}$/.test(c1)) { fieldError($('lk-code'), t('Your secret code must be 6 digits.')); $('lk-code').focus(); return; }
  if (c1 !== c2) { fieldError($('lk-code2'), t('The two new codes are not the same.')); $('lk-code2').focus(); return; }
  try {
    const own = $('lk-keep').checked;
    const r = await run('memberLinkSignIn', { sid: SID, bp: LINK.bp, k: LINK.k, last4, newCode: c1, ...(own ? { trusted: true } : {}) }, t('Signing in…'));
    member.set(r.token, own); endedLine(''); ['lk-last', 'lk-code', 'lk-code2'].forEach((id) => { $(id).value = ''; }); LINK = null; ME = null; await needMember('home');
  } catch (e) { fail('e-link', e); }
};
$('b-newcode').onclick = async () => {
  $('e-newcode').textContent = ''; $('nc-done').classList.add('hide');
  if (emptyBox([['nc-bp', t('Please type your BP number.')], ['nc-cell', t('Please type your cellphone number.')]])) return;
  try {
    await run('requestNewCode', { sid: SID, bp: $('nc-bp').value, cell: $('nc-cell').value }, t('Sending…'));
    $('nc-done').classList.remove('hide'); $('b-newcode').classList.add('hide');
  } catch (e) { fail('e-newcode', e); }
};
$('b-popia').onclick = sends(async () => {
  $('e-popia').textContent = '';
  const needRules = !!(SOC && SOC.rulesVersion);
  if (needRules && !$('rules-ok').checked) { $('e-popia').textContent = 'Please tick the box to accept the updated rules.'; return; }
  if (!$('popia-ok').checked) { $('e-popia').textContent = 'Please tick the box to show you agree.'; return; }
  // 2.28.0: the page sends the version of the rules box it shows, so the member is recorded against the rules they read.
  const say = (e) => fail('e-popia', e), bp = await sender(say); if (!bp) return;
  try { const r = await run('acceptPopia', { agree: true, rules: needRules, rulesVersion: rulesShown() }, 'Saving…'); if (!answered(bp)) return; ME.popia = { version: SOC.popiaVersion || '1' }; if (needRules) ME.rules = { version: (r && r.rulesVersion) || SOC.rulesVersion }; open(NEXT); }
  catch (e) { sendFailed(bp, e, say); }
});

/* ---------- My Family ---------- */
/**
 * 2.125.0 (the owner's choice from drawings, 31 Dec 2026): everybody as a beaded circle in a group (familymap.js), and a tap opens the person.
 * The list is drawn apart from the form under it, so it can be drawn again (after a refresh the account comes later) with nothing typed lost.
 */
function renderFamily() { famAcct(); paintFamily(); renderFamilyForm(); }
let FAM = [], FAM_AT = '', FAM_BACK = false, FAM_RUN = 0, FAM_ERR = null;
/**
 * The account, when My Family is the first page opened (signing in straight to it, or a refresh): Home reads it otherwise. Until it is here nobody
 * is called supported or not (famHouse known: false); when it cannot be read, one line says so, with Try Again.
 */
async function famAcct() {
  const mine = FAM_RUN += 1, bp = ME.bp;
  FAM_ERR = null;
  if (myAcct()) return;
  try { if (HOME_RUN) await HOME_RUN.catch(() => {}); if (!myAcct() && ME && ME.bp === bp) await loadAcct(); } catch (e) { if (mine === FAM_RUN) FAM_ERR = e; }
  if (mine !== FAM_RUN || !ME || ME.bp !== bp || $('v-family').classList.contains('hide')) return;
  const at = document.activeElement === $('fam-load'); // Try Again was tapped: once the line is gone, the page's name has the focus
  paintFamily();
  if (at && myAcct()) document.querySelector('#v-family h1').focus({ preventScroll: true });
}
const famWait = () => (FAM_ERR ? `${t(FAIL_WORDS[failKind(FAM_ERR)][1])}.` : t('Loading…'));
$('fam-load').onclick = (ev) => {
  if (!ev.target.closest('button')) return;
  if (failKind(FAM_ERR) === 'out') { dropSignIn(true); needMember('family').catch((e) => alertBox(e, 'family')); return; }
  famAcct(); paintFamily(); $('fam-load').focus();
};
/**
 * Is this family's support on today? The same facts as Home's status card (standing). { off: nobody on this membership is supported today;
 * held: because of a hold; from: the day support is back after a hold, while the 72 hours run; line: the sentence that says so }. Before the
 * account is here (famAcct) nobody is called supported: known: false, and a circle says only the person's own wait.
 */
function famHouse() {
  const line = holdLine((myAcct() || {}).payments || [], true); // 2.33.0: the hold in one short line (Home explains it)
  if (!myAcct()) { const held = !!(ME.onHold && ME.onHold.since); return { known: !!line, off: true, calm: !held, held, from: '', line }; }
  const s = homeState(), { w, hold, sup, people, st, paused, waitLater } = standing(s), say = (st.support || {}).say || st.head;
  if (say === 'gap' || (hold === 'gap' && say === 'from')) return { known: true, off: false, held: false, from: w.from, line };
  const why = { hold: line, paused, fee: () => supportRow('fee', s, w, sup, people, paused, waitLater)[0], late: () => t("Unpaid contributions put your family's support on hold."), list: () => t('You are on the waiting list. An admin will let you know when a place opens.') }[say];
  return { known: true, off: why !== undefined, calm: say === 'fee' || say === 'list', held: say === 'hold', from: '', line: typeof why === 'function' ? why() : why || line };
}
/** A relation as it is written on the list, in the member's language; the form's own words also when an old list has them in capitals. */
function relWord(p) {
  const w = String(p.relationship || '').trim(), known = RELS.concat(OLD_RELS).find((r) => r.toLowerCase() === w.toLowerCase());
  return known ? t(known) : w ? w[0].toUpperCase() + w.slice(1) : '';
}
/** The heading of a group. The first one: You, and your husband or wife when there is one. When the main member died somebody else is reading. */
function famHead(group, people) {
  if (group === 'all') return t('Family List'); // after a takeover: how people are related to the member who died says nothing about the reader
  if (group === 'you') return ME.mainDeceasedAt ? (withSpouse(people) ? t('Main Member, Husband or Wife') : t('Main Member')) : withSpouse(people) ? t('You and Your Husband or Wife') : t('You');
  return { children: () => t('Children'), parents: () => t('Parents'), siblings: () => t('Brothers and Sisters'), grandchildren: () => t('Grandchildren'), grandparents: () => t('Grandparents'), other: () => t('Other Family') }[group]();
}
const MINUS = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg>';
/** One person: the beaded circle with a small sign for everything but "supported", the name, and the relation or from when. */
function famCircle(x) {
  const { p, say, from, name } = x, main = isMain(p), nok = p.role === 'next-of-kin', no = p.requestNo || toldNo(p), req = () => t('Request {no}', { no });
  const role = main ? t('Main member') : nok ? t('Next of kin') : relWord(p) || t('Dependant');
  const [cls, sign, line, sr] = { on: ['on', '', '', t('Supported')], wait: ['wait', icon('clock'), t('From {date}', { date: dayMon(from).replace(/ /g, '\u00a0') }), ''], off: ['off', MINUS, '', x.held ? t('On hold') : t('Not supported now')],
    load: ['load', '', from ? t('From {date}', { date: dayMon(from).replace(/ /g, '\u00a0') }) : '', famWait()], asked: ['asked', icon('file'), req(), ''], told: ['told', icon('file'), req(), notApproved()], died: ['died', '', t('Passed away'), ''] }[say];
  // "From 2 Jan" stands in place of the relation (the group and the person's own card say it); the main member and the next of kin keep theirs.
  const lines = (line && !main && !nok ? [] : [`<small>${esc(role)}</small>`]).concat(line ? `<small class="fs">${say === 'asked' || say === 'told' ? esc(line).replace(esc(no), '<span class="nw">$&</span>') : esc(line)}</small>` : '');
  return `<li><button type="button" class="fp ${cls}" data-fp="${esc(x.key)}"><span class="av" aria-hidden="true">${esc(initials(p.name))}${sign ? `<i>${sign}</i>` : ''}</span><b${name.length > 10 ? ' class="ln"' : ''}>${esc(name || t('Dependant'))}</b>${lines.join('')}${sr ? `<span class="sr">${esc(sr)}</span>` : ''}</button></li>`;
}
/** "Not approved", from the sentence a request that was not approved has. */
const notApproved = () => sentences(t('Not approved. An admin will contact you to explain.'))[0];
function paintFamily() {
  const house = famHouse(), live = (ME.family || []).filter((p) => !p.deceasedAt), liveN = live.length, left = Math.max(0, 14 - liveN);
  $('fam-hold').classList.toggle('hide', !house.line);
  const red = house.off && !house.calm; // the joining fee and the waiting list are no fault
  $('fam-hold').classList.toggle('paused', red); $('fam-hold').classList.toggle('wait', !red);
  $('fam-hold').textContent = house.line;
  const wait = myAcct() ? '' : `${esc(famWait())}${FAM_ERR ? ` <button class="link inl" type="button">${esc(t(failKind(FAM_ERR) === 'out' ? 'Sign in' : 'Try Again'))}</button>` : ''}`;
  $('fam-load').classList.toggle('hide', !wait); if ($('fam-load').innerHTML !== wait) $('fam-load').innerHTML = wait;
  const people = [{ id: 'main', name: `${ME.name} ${ME.surname}`, role: 'Main member', deceasedAt: ME.mainDeceasedAt || null, requestNo: ME.mainRequestNo || '', rejectedNo: ME.mainRejectedNo, nameRejectedNo: ME.mainNameRejectedNo }].concat(ME.family || []);
  const names = shortNames(people);
  FAM = people.map((p, i) => ({ p, key: p.id || `n${i}`, name: names[i], held: house.held, house, ...personSays(p, house, waitDay(p)) }));
  const fc = $('fam-count');
  // 2.125.0: how many, and how many places are left (the second sentence of the line members know).
  const room = left ? sentences(left === 1 ? t('{n} of 14 people on your list. 1 place left.', { n: liveN }) : t('{n} of 14 people on your list. {left} places left.', { n: liveN, left })).pop() : t('Your list is full: 14 people.').split(':')[0];
  const many = ME.mainDeceasedAt ? t(liveN === 1 ? '{n} person' : '{n} people', { n: liveN }) : liveN === 1 ? t('You and 1 person') : t('You and {n} people', { n: liveN });
  fc.innerHTML = liveN ? `<b>${esc(many)}</b> <span>${esc(room)}</span>` : '';
  fc.classList.toggle('hide', !liveN); fc.classList.toggle('full', !left);
  $('fam-list').innerHTML = familyGroups(people, !!ME.mainSince).map(({ group, people: g }) => `<h2 class="famh">${esc(famHead(group, g))}</h2><ul class="fpg" role="list">${g.map((p) => famCircle(FAM[people.indexOf(p)])).join('')}</ul>`).join('')
    + (people.length === 1 ? `<p class="hint">${esc(t('Only the main member can be supported until the family list is registered.'))}</p>` : '');
  if ($('fam-one').hasAttribute('open')) famOne(FAM_AT, false);
}
$('fam-list').onclick = (ev) => { const b = ev.target.closest('[data-fp]'); if (b) famOne(b.dataset.fp); };
/**
 * One person (2.125.0), in a sheet over the page: the name as the list always showed it, the relation, whether they are supported today or from
 * when and why, and a button for a mistake. It has its own place in the phone's history, so Back closes it, as Escape, Close and a tap beside
 * it do; the circle that was tapped has the focus again. fp: nobody (Back): it closes. push false: the history entry is there already.
 */
function famOne(fp, push = true) {
  const d = $('fam-one'), x = fp ? FAM.find((y) => y.key === fp) : null, open = d.hasAttribute('open');
  FAM_BACK = false;
  if (!x) { famShut(); if (open) { const b = [...document.querySelectorAll('[data-fp]')].find((y) => y.dataset.fp === FAM_AT); if (b) b.focus(); } return; }
  FAM_AT = fp;
  const html = oneHtml(x); if (!open || $('fam-one-in').dataset.html !== html) { $('fam-one-in').dataset.html = html; $('fam-one-in').innerHTML = html; }
  if (push && !POPPING) stepPush({ v: 'family', fp });
  if (!open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  if (!open || !d.contains(document.activeElement)) $('fam-one-h').focus();
  waAdmin('fam-wrong', `Sawubona, I would like to change my family list. My BP number is ${ME.bp}.`);
}
function famShut() { const d = $('fam-one'); if (!d.hasAttribute('open')) return; if (d.close) d.close(); else d.removeAttribute('open'); }
/** Close: one step back in the history, which closes it (popstate), so Back afterwards never opens it again. Once, however often it is tapped. */
function famBack() { if (FAM_BACK) return; if ((history.state || {}).fp) { FAM_BACK = true; history.back(); } else famOne(''); }
$('fam-one').addEventListener('cancel', (ev) => { ev.preventDefault(); famBack(); });
$('fam-one').addEventListener('close', () => { if ((history.state || {}).fp && !$('v-family').classList.contains('hide')) famBack(); }); // a phone whose own Back closes a dialog
$('fam-one').onclick = (ev) => { if (ev.target === $('fam-one') || ev.target.closest('[data-shut]')) famBack(); };
/** What the sheet says about one person. x: one of FAM. */
function oneHtml(x) {
  const { p, say, from, house } = x, main = isMain(p), line = (s, c = '') => (s ? `<p${c ? ` class="${c}"` : ''}>${esc(s)}</p>` : '');
  const role = [main ? t('Main member') : relWord(p) || t('Dependant'), p.role === 'next-of-kin' ? t('Next of kin') : ''].filter(Boolean).map((s) => line(s, 'osr')).join('');
  const no = p.requestNo || (say === 'told' ? toldNo(p) : ''), req = no ? t('Request {no}', { no }) : '';
  const own = ['off', 'wait', 'load'].includes(say) ? waitDay(p) : '', ends = () => line(own ? t('The waiting period for this person ends on {date}.', { date: shortDay(own) }) : ''), since = waitFor(main ? mainEntry(ME) : p, SOC).listed;
  const box = (cls, sign, html) => `<div class="osx ${cls}">${sign}<div>${html}</div></div>`, b = (s) => `<p><b>${esc(s)}</b></p>`;
  const said = { on: () => box('on', icon('check'), b(t('Supported'))) + line(since ? (main ? t('Joined {date}', { date: shortDay(since) }) : t('Added {date}', { date: shortDay(since) })) : '', 'osr'),
    // Their own wait: the bar and why (waitTag). Only the 72 hours after a hold: the day, and what is not supported before it.
    wait: () => (own && own === from ? box('wait', icon('clock'), waitTag(p, new Set())) + line(t('A death before that date cannot be supported.')) // never a sentence of waitWhy: that one is about a death
      : box('wait', icon('clock'), b(t('Supported from {date}', { date: shortDay(from) }))) + line(t('A death before support is back cannot be supported.'))),
    off: () => box('off', MINUS, (house.held ? b(t('On hold')) : '') + line(house.line)) + ends(), load: () => line(famWait()) + ends(),
    asked: () => line(req), told: () => box('off', icon('file'), b(req) + line(notApproved())), died: () => box('died', '', b(t('Passed away'))) + line(p.requestNo ? req : '') }[say]();
  return `<h2 id="fam-one-h" tabindex="-1">${esc(mask(p.name) || t('Dependant'))}</h2>${role}${said}
    ${no ? `<button class="btn" type="button" data-go="report" data-rq="${esc(no)}">${esc(t('See My Request'))}</button>` : ''}
    <a class="btn btn2 hide" id="fam-wrong" href="#" target="_blank" rel="noopener">${esc(t('Something Is Wrong Here'))}</a>
    <button class="link" type="button" data-shut>${esc(t('Close'))}</button>`;
}
/**
 * The waiting period (2.21.0, waiting.js: the same rule as the server): the day a person still waiting is supported from, or ''.
 * The main member waits too when they joined (or came back) on or after the start date (mainEntry). Never a person who passed away.
 */
const isMain = (p) => !!p && (p.role === 'Main member' || p.id === 'main');
function waitDay(p) {
  if (!p || p.deceasedAt) return '';
  const w = waitFor(isMain(p) ? mainEntry(ME) : p, SOC);
  return w.waiting ? w.from : '';
}
/**
 * 2.97.0: the bar of the wait, from the day it counts from to the day of support, with the days to go (memberux.js waitBar; the dates are
 * waiting.js's, as before). The same person on another member's list (p.alsoOn, 2.21.0) waits from this listing's own date; which
 * member is never shown. '' when the person does not wait. said: the reasons already on the page: each is said once, not for every person.
 */
function waitTag(p, said) {
  if (!waitDay(p)) return '';
  const e = isMain(p) ? mainEntry(ME) : p, w = waitFor(e, SOC), b = waitBar(w), from = shortDay(w.from), back = !!(w.back || e.rejoined);
  const sure = `<b>${esc(t('Supported from {date}', { date: from }))}.</b>`;
  // 2.115.0: the same reasons with three months. A list can have both, so the line for a new person says from which day.
  const why = back ? (w.three ? t('After a member comes back, the whole family waits three months.') : t('After a member comes back, the whole family waits {days} days.', { days: WAIT_DAYS }))
    : p.alsoOn ? (w.three ? t('Also on another member’s list, so this listing waits three months.') : t('Also on another member’s list, so this listing waits {days} days.', { days: WAIT_DAYS }))
      : isMain(p) && !e.kin ? (w.three ? t('New members wait three months.') : t('New members wait {days} days.', { days: WAIT_DAYS }))
        : w.three ? t('From {date}, each new person waits three months.', { date: threeDate() }) : t('Each new person waits {days} days.', { days: WAIT_DAYS });
  const line = `<p class="wsay">${sure}${said.has(why) ? '' : ' ' + esc(why)}</p>`;
  said.add(why);
  if (!b) return line;
  const date = dayMon(b.start), began = back ? t('Came back {date}', { date }) : w.asked ? t('You asked {date}', { date }) : isMain(p) && !e.kin ? t('Joined {date}', { date }) : t('Added {date}', { date });
  const left = b.left === 1 ? t('1 day to go') : t('{n} days to go', { n: b.left });
  return `<div class="hwait"><div role="img" aria-label="${esc(`${began}. ${t('Supported from {date}', { date: from })}. ${left}.`)}"><div class="hl-b">${b.pct > 0 ? `<span class="hl-past" style="width:${b.pct}%"></span>` : ''}<span class="hl-togo" style="width:${Math.round((100 - b.pct) * 10) / 10}%"></span></div>`
    + `<div class="hl-t ends"><span>${esc(began)}</span><b>${esc(left)}</b><span>${esc(dayMon(b.from))}</span></div></div>${line}</div>`;
}
/** Why a death on this day cannot be reported for this person (while they had left, or the waiting period), in the member's language, or ''. */
function waitWhy(p, dod) {
  if (!p) return '';
  const away = awayOn(ME, dod), e = isMain(p) ? mainEntry(ME, dod) : entryOn(p, dod), from = waitStop(e, dod, SOC), w = waitFor(e, SOC);
  if (away && away.sure) return t('We are very sorry for your loss. {name} passed away while this membership had ended, so this death cannot be supported. If you have questions, WhatsApp an admin.', { name: nameCase(p.name) });
  if (from && w.three) {
    const v = { name: nameCase(p.name), date: shortDay(from) };
    if (e.rejoined || w.back) return t('{name} is supported from {date}. After a member comes back, the whole family waits three months. A death before that date cannot be supported. If you have questions, WhatsApp an admin.', v);
    return isMain(p) && !e.kin ? t('{name} is supported from {date}. New members are supported three months after they join. A death before that date cannot be supported. If you have questions, WhatsApp an admin.', v)
      : t('{name} is supported from {date}. New people are supported three months after they are added to a family list. A death before that date cannot be supported. If you have questions, WhatsApp an admin.', v);
  }
  if (from && (e.rejoined || w.back)) return t('{name} is supported from {date}. After a member comes back, the whole family waits {days} days. A death before that date cannot be supported. If you have questions, WhatsApp an admin.', { name: nameCase(p.name), date: shortDay(from), days: WAIT_DAYS });
  if (from && isMain(p) && !e.kin) return t('{name} is supported from {date}. New members are supported {days} days after they join. A death before that date cannot be supported. If you have questions, WhatsApp an admin.', { name: nameCase(p.name), date: shortDay(from), days: WAIT_DAYS });
  return from ? t('{name} is supported from {date}. New people are supported {days} days after they are added to a family list. A death before that date cannot be supported. If you have questions, WhatsApp an admin.', { name: nameCase(p.name), date: shortDay(from), days: WAIT_DAYS }) : '';
}

/**
 * Open: first time, or for 7 days after an admin allows changes (as with the old family form). 2.55.5: once lists are locked, only
 * for a member who never had a list, to save it once (the same rule as the server's familyOpen).
 */
function familyOpen() {
  if (listsLocked(lockAt())) return firstListOf(ME);
  const live = (ME.family || []).filter((p) => !p.deceasedAt);
  const until = ME.familyOpenUntil && ME.familyOpenUntil.toMillis ? ME.familyOpenUntil.toMillis() : 0;
  return !live.length || until > Date.now() || (lockAt() > Date.now() && (ME.regFee || {}).status === 'paid');
}
const RELS = ['Spouse', 'Son', 'Daughter', 'Mother', 'Father', 'Brother', 'Sister', 'Grandchild', 'Grandmother', 'Grandfather', 'Aunt', 'Uncle', 'Niece', 'Nephew', 'Cousin', 'Mother-in-law', 'Father-in-law', 'Other'];
/** Words of older lists, before the form had its own: only shown (familymap.js puts them in their group). */
const OLD_RELS = ['Child', 'Parent', 'Husband', 'Wife', 'Sibling'];
/**
 * One person on the first family list. 2.55.14 (the hands-on review): the surname starts empty (it was the member's own surname on
 * every row, easy to leave wrong for a married sister or an in-law), with "Same surname as me" to fill it in one tap; the label says
 * all first names, as on the ID; and every box is on a line of its own (style.css .frow).
 */
function famRow(i, nok) {
  const sn = ME && ME.surname && !/\//.test(ME.surname) ? ME.surname : '';
  // 2.14.0: every box has its own label above it (not only a grey word inside it), like every other form in the app.
  const id = (f) => `fam-${i}-${f}`;
  return `<div class="frow${nok ? ' nok' : ''}" data-row="${i}">
    <div class="fhead">${esc(nok ? t('Next of kin') : t('Person {n}', { n: i }))}</div>
    <input type="hidden" data-f="role" value="${nok ? 'next-of-kin' : 'dependent'}">
    <div class="fld"><label for="${id('name')}">${esc(t('First names (all, as on the ID)'))}</label><input type="text" id="${id('name')}" data-f="name" autocomplete="off"></div>
    <div class="fld"><label for="${id('surname')}">${esc(t('Surname'))}</label><input type="text" id="${id('surname')}" data-f="surname" autocomplete="off">${sn ? `<button class="link inl samesn" type="button" data-sn="${id('surname')}">${esc(t('Same surname as me'))}</button>` : ''}</div>
    <div class="fld w"><label for="${id('rel')}">${esc(t('How they are related'))}</label><select id="${id('rel')}" data-f="relationship"><option value="">${esc(t('Choose…'))}</option>${RELS.map((r) => `<option value="${r}">${esc(t(r))}</option>`).join('')}</select></div>
    ${nok ? `<div class="fld w"><label for="${id('cell')}">${esc(t('Cellphone (optional)'))}</label><input type="tel" inputmode="tel" id="${id('cell')}" data-f="cell"></div>` : ''}</div>`;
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
  const locked = listsLocked(lockAt());
  const open = familyOpen();
  $('fam-open').classList.toggle('hide', !open);
  $('fam-closed').classList.toggle('hide', open || locked);
  $('fam-locked').classList.toggle('hide', open || !locked);
  // Everybody was removed: there is no list to change, so the heading says why nothing can be added.
  $('fam-locked-h').classList.toggle('hide', !!(ME.family || []).length);
  // 2.125.0: the people come first, so a button at the top goes to the form (it is there while the member can add or ask).
  $('fam-jump').classList.toggle('hide', !(ME.family || []).length || (!open && locked));
  $('fam-jump').onclick = () => { const h = $(open ? 'fam-add' : 'fam-ask'); h.scrollIntoView({ block: 'start' }); h.focus({ preventScroll: true }); };
  $('fam-once').classList.toggle('hide', !locked);
  if (locked) $('fam-open-h').textContent = 'Add your next of kin and the people you want supported (14 people at most).';
  if (locked) waAdmin('fam-wa', `Sawubona, I would like to change my family list. My BP number is ${ME.bp}.`);
  const note = $('fam-locknote');
  note.classList.toggle('hide', locked || !lockAt());
  if (lockAt() && !locked) note.textContent = `Family lists close on ${whenDay(lockAt() - 60000)}. After that only admins can add or change people.`;
  $('e-fam').textContent = ''; $('fam-ok').checked = false; famAsk(0); $('fr-out').classList.add('hide');
  if (!open) return;
  const live = (ME.family || []).filter((p) => !p.deceasedAt);
  const hasNok = live.some((p) => p.role === 'next-of-kin');
  let n = 0;
  const room = Math.max(0, 14 - live.length), nokRow = !hasNok && room > 0;
  $('fam-rows').innerHTML = (nokRow ? famRow(0, true) : '') + Array.from({ length: Math.min(3, room - (nokRow ? 1 : 0)) }, () => famRow(++n, false)).join('');
  $('fam-more').classList.toggle('hide', live.length + $('fam-rows').querySelectorAll('.frow').length >= 14);
  restoreDraft();
  $('fam-rows').oninput = $('fam-rows').onchange = () => { saveDraft(); famAsk(0); };
  $('fam-rows').onclick = (ev) => { const b = ev.target.closest('[data-sn]'); if (!b) return; const box = $(b.dataset.sn); box.value = ME.surname; fieldError(box, ''); saveDraft(); famAsk(0); };
  $('fam-ok').onchange = () => famAsk(0);
  $('fam-more').onclick = () => {
    if (live.length + $('fam-rows').querySelectorAll('.frow').length >= 14) { $('e-fam').textContent = t('Your list is full: 14 people.'); return; }
    $('fam-rows').insertAdjacentHTML('beforeend', famRow(++n, false)); famAsk(0);
    if (live.length + $('fam-rows').querySelectorAll('.frow').length >= 14) $('fam-more').classList.add('hide');
  };
  const until = ME.familyOpenUntil && ME.familyOpenUntil.toMillis ? ME.familyOpenUntil.toMillis() : 0;
  if (live.length && until) $('fam-open-h').textContent = `You can add people until ${shortDay(until)}. People already on your list stay on it.`;
}
/**
 * 2.55.5: a list that can be saved only once is saved with a second tap: the first says how many people it saves (n). 0 puts the
 * button back, also when anything in the form changes after the first tap.
 */
function famAsk(n) {
  const b = $('b-fam');
  if (n) b.dataset.sure = 1; else delete b.dataset.sure;
  b.textContent = n ? t('Tap Again to Save My Family List') : 'Save My Family List';
  $('fam-sure').textContent = !n ? '' : n === 1 ? t('You are saving 1 person. After this you cannot add anyone else yourself. Only an admin can.')
    : t('You are saving {n} people. After this you cannot add anyone else yourself. Only an admin can.', { n });
}
$('b-fam').onclick = sends(async () => {
  $('e-fam').textContent = '';
  const say = (e) => fail('e-fam', e), bp = await sender(say); if (!bp) return;
  const people = [...$('fam-rows').querySelectorAll('.frow')].map((f) => Object.fromEntries([...f.querySelectorAll('[data-f]')].map((i) => [i.dataset.f, i.value.trim()])))
    .filter((p) => p.name || p.relationship || p.cell);
  if (!people.length) { $('e-fam').textContent = 'Please add at least one person.'; return; }
  // 2.55.14: a person with no first name or no surname is named here (the server said only "Please enter the person's name and surname").
  for (const f of $('fam-rows').querySelectorAll('.frow')) {
    const v = (k) => f.querySelector(`[data-f="${k}"]`), used = ['name', 'relationship', 'cell'].some((k) => v(k) && v(k).value.trim());
    const gap = used && (!v('name').value.trim() ? ['name', t('Please type their first names.')] : !v('surname').value.trim() ? ['surname', t('Please type their surname.')] : null);
    if (gap) { fieldError(v(gap[0]), gap[1]); v(gap[0]).focus(); return; }
  }
  if (!$('fam-ok').checked) { $('e-fam').textContent = 'Please tick the box to confirm the information is true.'; return; }
  if (listsLocked(lockAt()) && !$('b-fam').dataset.sure) { famAsk(people.length); return; }
  famAsk(0); // an answer that is not a yes (a name missing, no signal) asks again
  try {
    const r = await run('memberSaveFamily', { people, confirm: true }, 'Saving your family list…');
    if (!answered(bp)) return;
    try { sessionStorage.removeItem(draftKey()); } catch { /* ignore */ }
    const was = ME; ME = null;
    try { await loadMe(); } catch { /* saved, but the new list cannot be read now */ }
    if (!answered(bp)) return;
    if (ME) renderFamily(); else { ME = was; $('fam-rows').innerHTML = ''; } // never the same people offered to be saved again
    $('fam-list').insertAdjacentHTML('beforebegin', `<div class="msg ok" id="fam-saved">Saved: ${r.added} ${r.added === 1 ? 'person' : 'people'} added. Thank you!</div>`);
    setTimeout(() => $('fam-saved')?.remove(), 6000);
  } catch (e) {
    sendFailed(bp, e, say); if (!pageOf(bp)) return;
    // The one save may have worked although its answer never came (a weak signal): look again, so the member sees the saved list.
    if (!listsLocked(lockAt())) return;
    const me = ME; ME = null;
    try { await loadMe(); } catch { /* still no signal: the form and what they typed stay */ }
    if (!pageOf(bp)) return;
    if (!ME) { ME = me; return; }
    if (!familyOpen()) { try { sessionStorage.removeItem(draftKey()); } catch { /* ignore */ } renderFamily(); }
  }
});
$('b-fr').onclick = sends(async () => {
  $('e-fr').textContent = ''; $('fr-out').classList.add('hide');
  const say = (e) => fail('e-fr', e), bp = await sender(say); if (!bp) return;
  try {
    await run('memberRequestAddPerson', { name: $('fr-n').value, surname: $('fr-s').value, relationship: toEnglish($('fr-r').value) }, t('Sending…'));
    if (!answered(bp)) return;
    $('fr-out').textContent = 'Sent. An admin will check and add this person.'; $('fr-out').classList.remove('hide');
    $('fr-n').value = ''; $('fr-s').value = ''; $('fr-r').value = '';
  } catch (e) { sendFailed(bp, e, say); }
});

/* ---------- How-to videos (made from the made-up data of the screens check: tests/demos/record.cjs) ---------- */
// [file, title, seconds, KB]: a unit test keeps them the same as the files (howvideos.test.mjs).
/** Change this when videos are recorded again: phones keep a played video for a week, and a new address is fetched at once (2.122.0). */
const HOW_R = 2122;
const HOW = [['m-join', 'Join the society', 49, 636], ['m-signin', 'Sign in', 55, 692], ['m-pay', 'Pay and send proof', 74, 860], ['m-one', 'One contribution at a time', 39, 448], ['m-family', 'Add your family', 86, 955], ['m-report', 'Report a death', 81, 950],
  ['m-hold', 'Your support is on hold: choose one', 87, 1295], ['m-buddy', 'Ask someone you trust to help', 59, 725], ['m-boost', 'Help to finish', 80, 1078],
  ['m-pot', 'The boost pot', 68, 828]];
/** Help to finish (2.55.4) and the boost pot are listed only while a super admin has them switched on (society.boost.on, society.pot.on): nobody sees them before that. */
const howShown = (soc) => HOW.filter(([f]) => { const k = { 'm-boost': 'boost', 'm-pot': 'pot' }[f]; return !k || !!(soc && soc[k] && soc[k].on === true); });
function paintHow() {
  const list = howShown(SOC), key = list.map(([f]) => f).join(' ');
  if ($('how-list').dataset.key === key) return; // drawn again only when the list changes (Help opened before signing in)
  $('how-list').dataset.key = key;
  $('how-list').innerHTML = list.map(([f, title, sec, kb]) => `<details class="how"><summary><svg class="i" aria-hidden="true"><use href="#i-play"/></svg><span><b>${esc(t(title))}</b><small>${esc(t('{s} seconds · about {kb} KB', { s: sec, kb }))}</small></span></summary>
    <video controls playsinline preload="none" width="360" height="720"><source src="how/${f}.mp4?r=${HOW_R}" type="video/mp4"></video></details>`).join('');
  // Only one video plays at a time; closing a video stops it.
  // 2.55.14: an opened video is brought into view from its title (it opened partly below the screen).
  $('how-list').querySelectorAll('details').forEach((d) => { d.ontoggle = () => { const v = d.querySelector('video'); if (d.open) { $('how-list').querySelectorAll('details[open]').forEach((o) => { if (o !== d) o.open = false; }); d.scrollIntoView({ block: 'start', behavior: 'smooth' }); v.play().catch(() => {}); } else v.pause(); }; });
}

/* ---------- Join ---------- */
let JINFO = null;
/** The join link's own address (sw.js DOOR and firebase.json know it too). */
const JOIN_PATH = /\/join$/i;
/** The facts people ask first, from the society's own settings. */
async function joinFacts() {
  if (!JINFO) { try { JINFO = await call('joinInfo', { sid: SID }); } catch { return {}; } } // not kept: asked again when the page is opened again
  return JINFO;
}
async function paintFront() {
  if (!$('front-band').firstChild) $('front-band').innerHTML = bandSvg(32); // 2.79.0: the bead band under the motto
  const j = await joinFacts(); if (!j.levy && !j.regFee) return;
  const R = (n) => rand(Math.round(Number(n))); // R15 000, as written in South Africa (fmt.js)
  const f = (n, label) => `<div class="fact"><b>${n}</b><span>${t(label)}</span></div>`;
  $('facts').innerHTML = (j.regFee ? f(R(j.regFee), 'once, to join') : '') + (j.levy ? f(R(j.levy), 'when a death is approved') : '') + (j.payout ? f(R(j.payout), 'up to, for the family') : '') + f(j.family || 14, 'people on your family list');
}
/** 2.79.0: the three joining steps with a bead mark each, filled once done, and what the next one asks. */
async function joinBeads() {
  for (const m of document.querySelectorAll('#jn-steps .bm')) m.innerHTML = markSvg(!!m.dataset.empty);
  const j = await joinFacts();
  $('jn-feeline').textContent = j.regFee ? t('R{n}, once. This is next.', { n: j.regFee }) : '';
}
/**
 * 2.122.0, "Know before you join": the society's own amounts, and the day someone who joins today is supported from. No day while joining is
 * closed or the list is full (their wait counts from a day nobody knows yet): then the line says how long the wait is.
 */
function paintKnow(j) {
  const day = j.open !== false && !j.full ? joinFrom(threeDay(), today()) : '';
  $('jn-from').classList.toggle('hide', !day);
  if (day) { $('jn-cal').innerHTML = beadIcon('calendar'); $('jn-day').textContent = t('Join today: supported from {date}', { date: yearDay(day).replace(/ /g, '\u00a0') }); }
  $('jn-cost').classList.toggle('hide', !j.regFee); if (j.regFee) $('jn-cost').textContent = t('Joining fee: R{n}, paid once', { n: j.regFee });
  if (j.levy) $('jn-levy').textContent = t('R{n} each time a death is approved, due within 5 days. You pay while you wait too.', { n: j.levy });
  $('jn-wait').textContent = t(JOIN_WAIT[day ? 'day' : joinPhase() || 'none'], { date: threeDay() ? threeDate() : '' });
}
async function paintJoin() {
  const j = await joinFacts(); paintWait();
  if (j.max) paintKnow(j); // not read: the card stays as index.html has it, without an amount or a day
  // The main list is full: joining puts the person on the waiting list, so say so before they fill anything in.
  $('jn-full').classList.toggle('hide', !j.full);
  // 2.122.0: joining is closed, said at the top too (before, only after the form was filled in and sent).
  if (j.open === false) { $('jn-full').textContent = t('Joining is closed at the moment. Please speak to an admin.'); $('jn-full').classList.remove('hide'); }
  else if (j.full) $('jn-full').innerHTML = `<b>${esc(t('All {max} places are taken.', { max: j.max }))}</b> ${esc(t('Add your name to the waiting list. You would be number {n}. We will tell you when a place opens.', { n: (j.waiting || 0) + 1 }))}`;
  $('b-join').textContent = j.full ? t('Add me to the waiting list') : t('Join');
}
// While Join is greyed out, the line under it says why.
$('jn-ok').onchange = () => { $('b-join').disabled = !$('jn-ok').checked; $('jn-why').classList.toggle('hide', $('jn-ok').checked); };
$('b-join').disabled = true;
const joinPhase = () => waitPhase(threeDay(), today());
let JOINED = null; // { bp, cell, code } until the new member opens their account; never stored on the phone
$('b-join').onclick = async () => {
  $('e-join').textContent = ''; $('jn-out').classList.add('hide');
  try {
    const name = $('jn-n').value, cell = $('jn-c').value;
    const r = await run('joinSociety', { sid: SID, name, surname: $('jn-s').value, cell }, 'Saving…');
    $('jn-form').classList.add('hide');
    if (r.already || !r.code) {
      $('jn-out').innerHTML = r.left ? esc(t('Welcome back. You were a member before, and your BP number is still {bp}. Please WhatsApp an admin, and they will help you come back on that number.', { bp: r.bp })) : `${esc(t('You are already a member. Your BP number is {bp}.', { bp: r.bp }))} ${esc(t('If you do not have your secret code, ask for a new one on the sign-in page.'))}`;
      $('jn-out').classList.remove('hide'); return;
    }
    JOINED = { bp: r.bp, cell, code: r.code };
    const first = String(name).trim().split(/\s+/)[0];
    $('jn-hi').textContent = t('Welcome, {name}. Your BP number is {bp}.', { name: first, bp: r.bp });
    $('jn-code').textContent = r.code;
    joinBeads();
    const digits = String(cell).replace(/\D/g, '').replace(/^27/, '0');
    const msg = `${SOC && SOC.name ? SOC.name + ': ' : ''}BP number ${r.bp}, secret code ${r.code}. Sign in at ${location.origin}${location.pathname}`;
    $('jn-wa').href = `https://wa.me/27${digits.slice(1)}?text=${encodeURIComponent(msg)}`;
    $('jn-next').textContent = r.status === 'waiting'
      ? t('The main list is full, so you are number {n} on the waiting list. An admin will let you know when a place opens.', { n: r.place || 1 })
      : joinPhase() ? t(NEXT_STEP[joinPhase()], { days: WAIT_DAYS, date: threeDate() }) : t('Support starts {days} days after you join, once an admin confirms your joining fee. People you add to your family list are supported {days} days after they are added. Open your account to pay the fee and add your family.', { days: WAIT_DAYS });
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
    WELCOME = JOINED.bp; JOINED = null; ME = null; await needMember('home');
  } catch (e) { fail('e-jn-in', e); }
};

/* ---------- Pay ---------- */
let OWED = [];
/** The newest payment a member sent (or an admin recorded for them), never one paid from money paid ahead. */
const newestPayment = (all) => all.find((p) => !p.credit && ['to-check', 'confirmed', 'rejected', 'undone'].includes(p.status));
/**
 * Pay > Your payments (2.49.0: one row under step 1, with where the newest payment is; before, the last three payments): it opens
 * every payment. Nothing when there are none yet.
 */
function paymentsBox(all) {
  const p = newestPayment(all);
  return all.length ? `<div class="merows"><button class="merow" type="button" data-go="history"><span>${esc(t('Your payments'))}${p ? `<small>${esc(p.no)} · ${esc(statusTxt(p))}</small>` : ''}</span></button></div>` : '';
}
/**
 * Where a payment is: Sent, Being checked, Confirmed, as beads on a thread (2.116.0, beads.js). calm: a grieving family's, the quiet blue
 * one. In zu, xh, st and tn the words are too long to stand side by side on a phone, so there the steps go under each other.
 */
function payThread(p, calm) {
  const ok = p.status === 'confirmed', steps = [t('Sent'), t('Being checked'), t('Confirmed')].map((x, i) => ({ label: esc(x), state: ok || !i ? 'done' : i === 1 ? 'now' : '' }));
  return calm || getLang() !== 'en' ? stageList(steps, { cls: 'steps', calm }) : stageLine(steps, { cls: 'steps', go: true });
}
/** One payment with its steps. */
function trackCard(p, calm = false) {
  if (['rejected', 'undone'].includes(p.status)) return notCounted(p);
  return `<div class="trk"><div class="th"><b>${esc(p.no)}</b> · ${esc(rand(p.amount))} · ${forHtml(p)}</div>${payThread(p, calm)}</div>`;
}
/**
 * 2.97.0: the newest payment when it was not accepted, or was undone: how far it got, why, and what to do next (payreasons.js payNext;
 * never what an admin typed). The button to send again is there only for the reasons where sending again is right. Amber where the
 * member must do something, navy where they need not. A payment an admin recorded, or a top-up, was not sent by the member: no "Sent"
 * step; and a top-up is never sent again by them (the payment it belongs to still counts), so an admin tells them why.
 */
function notCounted(p) {
  const undone = p.status === 'undone', { head, why, next, act } = payNext(p.topUp && payNext(p.memberWhy).act === 'slip' ? '' : p.memberWhy), quiet = !act && p.memberWhy !== 'other', sent = !p.recordedBy && !p.topUp;
  const step = (cls, ic, text) => `<li class="${cls}"><i>${ic ? icon(ic) : ''}</i><span>${esc(text)}</span></li>`;
  const say = !sent ? `${undone ? t('Undone') : t('Not accepted')}.` : undone ? t('Sent, then undone. Not counted.') : t('Sent, not accepted. Not counted.');
  const box = clearStop(quiet ? '' : 'warn', t(head), `<div class="hline"><ol class="hsteps" role="img" aria-label="${esc(say)}">${sent ? step('ok', 'check', t('Sent')) : ''}${step('no', 'bang', undone ? t('Undone') : t('Not accepted'))}${step('', '', t('Counted'))}</ol></div>`
    + `<p>${esc([undone ? t('This payment was undone. It no longer counts.') : '', why && t(why), t(next)].filter(Boolean).join(' '))}</p>`);
  const btn = act === 'slip' ? `<button class="btn" type="button" data-go="pay">${esc(t('Send the slip again'))}</button>`
    : act === 'ask' ? `<a class="btn btn2 hide" id="pn-wa" target="_blank" rel="noopener">${esc(t('WhatsApp an admin'))}</a>` : '';
  return `<div class="trk"><div class="th"><b>${esc(p.no)}</b> · ${esc(rand(p.amount))} · ${forHtml(p)}</div>${box}${btn}</div>`;
}
const partTxt = (o) => partWords(o).map((x) => ` <span class="muted">(${esc(x)})</span>`).join('');
let ROOM = 0, OWED_TOTAL = 0;
/** 2.54.0: the R5 the member chose to add for the boost pot, only while the society has one. */
const potAdd = () => ($('pay-pot').checked && (SOC.pot || {}).on ? 5 : 0);
/**
 * 2.55.0: help to finish the member chose on Pay, or 0. 2.62.0: one payment can help several families: BOOST_ASKS is every family
 * asked of them (the first is the box Pay always had, #pay-boost; the others are in #pay-boostmore), and boostAdd is all that is ticked.
 */
let BOOST_ASKS = [];
const boostTicked = () => BOOST_ASKS.filter((a, i) => (i === 0 ? $('pay-boost').checked : !!document.querySelector(`#pay-boostmore input[data-helpno="${a.no}"]:checked`)));
const boostAdd = () => Math.round(boostTicked().reduce((t, a) => t + Number(a.amount), 0) * 100) / 100;
/** 2.62.0: tick these families (request numbers) and no others. */
function boostTick(nos) {
  BOOST_ASKS.forEach((a, i) => { const box = i === 0 ? $('pay-boost') : document.querySelector(`#pay-boostmore input[data-helpno="${a.no}"]`); if (box) box.checked = nos.includes(a.no); });
}
// 2.55.14: "1,500" is fifteen hundred (the app writes thousands with a comma); "75,50" is still R75.50 (memberux.js readAmount).
const payAmount = () => readAmount($('pay-amt').value);
/**
 * 2.55.10: the help that counts for the amount typed, or 0: only when it covers everything owed plus the help (money.js helpCounts,
 * the same function the server uses). Less, and the server gives no help: all of it pays what is owed, then is paid ahead.
 */
const helpGive = () => helpCounts(payAmount(), boostAdd(), OWED);
/** What the rest of the money pays, as the server plans it (member.js saveSlip): nothing when the payment is only the help. */
const payPlanItems = () => { const rest = Math.round((payAmount() - helpGive()) * 100) / 100; return rest > 0.004 ? defaultItems(OWED, rest, SOC.levy) : []; };
/**
 * Where the money goes, in plain lines in the member's language (the same rule the server uses, money.js): [kind, words, code].
 * 2.55.14: a contribution is "the late Mavis N.", with its number (L-0007) small and grey after the words (code), not in them. how: the way of paying ticked (R5 or less over on a cash deposit is its fee, 2.127.0).
 */
function payPlanLines(plan, how) {
  const took = plan.took || {}, out = [];
  // Contributions are named after the person who passed away: members know the deaths by name, not by L-number.
  const who = (it) => mask((OWED.find((o) => o.no === it) || {}).person || '');
  (plan.paid || []).forEach((it) => out.push(['ok', it === 'REG' ? t('R{amount} for the joining fee', { amount: num(took[it]) })
    : who(it) ? t('R{amount} for the late {name}', { amount: num(took[it]), name: who(it) }) : t('R{amount} for contribution {id}', { amount: num(took[it]), id: it }), it !== 'REG' && who(it) ? it : '']));
  Object.entries(plan.short || {}).forEach(([it, rest]) => out.push(['no', took[it] > 0
    ? (it === 'REG' ? t('R{amount} towards the joining fee: R{rest} still to pay', { amount: num(took[it]), rest: num(rest) })
      : who(it) ? t('R{amount} towards the late {name}: R{rest} still to pay', { amount: num(took[it]), name: who(it), rest: num(rest) }) : t('R{amount} towards contribution {id}: R{rest} still to pay', { amount: num(took[it]), id: it, rest: num(rest) }))
    : (it === 'REG' ? t('The joining fee is not paid yet: R{rest} still to pay', { rest: num(rest) })
      : who(it) ? t('The late {name}: not paid yet, R{rest} still to pay', { name: who(it), rest: num(rest) }) : t('Contribution {id} is not paid yet: R{rest} still to pay', { id: it, rest: num(rest) })), it !== 'REG' && who(it) ? it : '']));
  const l = Number(SOC.levy || 0), c = Number(plan.credit || 0), n = l > 0 && c % l === 0 ? c / l : 0;
  if (c > 0) out.push(['ahead', n === 1 ? t('R{amount} kept for your next contribution', { amount: num(c) }) : n > 1 ? t('R{amount} kept for your next {n} contributions', { amount: num(c), n }) : t('R{amount} kept for later contributions', { amount: num(c) })]);
  if (plan.roundup > 0) out.push(['fund', potAdd() && Math.abs(plan.roundup - 5) < 0.005 ? t('R5 for the boost pot')
    : how === 'Cash deposit' ? t('R{amount} cash deposit fee', { amount: num(plan.roundup) }) : t('R{amount} round-up kept by the fund', { amount: num(plan.roundup) })]);
  if (helpGive()) boostTicked().forEach((a) => out.push(['fund', t('R{amount} to help finish for the late {name}', { amount: num(a.amount), name: lateName(a.person) })]));
  return out;
}
/** A contribution's number, small and grey after the words that name it (2.55.14). */
const codeTag = (id) => (id ? ` <small class="muted code">${esc(id)}</small>` : '');
/**
 * 2.55.10: help is ticked but the amount typed is less than everything owed plus the help, so nothing goes to help (helpCounts). One
 * plain line where the help line would be, and a button that puts the whole amount in the box (help stays ticked). The button says
 * "I paid R…", for a member who really paid the total: it must not invite one who paid less at the bank to claim more.
 */
function helpShort(a) {
  if (!(a > 0) || !boostAdd() || helpGive()) return '';
  const total = Math.round((OWED_TOTAL + boostAdd() + potAdd()) * 100) / 100, v = { amount: num(a), total: num(total) };
  const say = OWED_TOTAL > 0 ? t('R{amount} is less than R{total}, so nothing goes to help this time. It pays what you owe first.', v)
    : t('R{amount} is less than R{total}, so nothing goes to help this time. It is kept as your money paid ahead.', v);
  return `<div class="msg warn helpshort" role="status"><p>${esc(say)}</p><button class="btn btn2" type="button" id="pay-helpfix" data-total="${total}">${esc(t('I paid R{total}', { total: num(total) }))}</button></div>`;
}
// Drawn icons in front of each line (theme.css .il): paid, still owed, kept for the next contribution, to the fund.
const MARK = { ok: 'yes', no: 'wait', ahead: 'ahead', fund: 'fund' };
function payShow() {
  const a = payAmount(), box = $('pay-plan'), short = helpShort(a);
  if ($('pay-next2').dataset.sure && $('pay-next2').dataset.sure !== String(a)) payBigAsk(false); // another amount: asked again if still large
  if ($('pay-next2').dataset.helpasked !== String(a)) $('pay-helpask').classList.add('hide'); // 2.62.0: the help question was for another amount
  const show = (html) => {
    box.innerHTML = html + short;
    const fix = $('pay-helpfix');
    if (fix) fix.onclick = () => { $('pay-amt').value = fix.dataset.total; payShow(); $('pay-amt').focus(); };
  };
  // 2.33.0: only when the amount is not exactly what is owed (then it pays the list above as it is, and saying so again is clutter).
  if (!(a > 0) || (OWED.length && Math.abs(a - OWED_TOTAL) < 0.005)) { show(''); return; }
  const how = (document.querySelector('input[name="pay-how"]:checked') || {}).value || '';
  const give = helpGive(), its = payPlanItems(), rest = Math.round((a - give) * 100) / 100;
  if (!its.length && !give) { show(''); return; }
  const plan = its.length && rest > 0 ? planFor(rest, its, OWED, { regFee: SOC.regFee, levy: SOC.levy }, { keepRound: potAdd() > 0 || keepsRound({ method: how }) }) : {};
  if (!how && !potAdd()) plan.roundup = 0; // where R5 over goes depends on how it was paid: said once that is chosen
  show(`<ul class="plan il">${payPlanLines(plan, how).map(([k, x, id]) => `<li class="pl-${k} ${MARK[k]}">${esc(x)}${codeTag(id)}</li>`).join('')}</ul>`);
}
/**
 * The way back (24 Dec 2026): "Pay R75 first" on Home, or "One contribution" on Pay: this payment is for the oldest contribution only.
 * PAY_FIRST: Home asked for it; PAY_ONE: chosen on this visit to Pay (what one costs, else 0).
 */
let PAY_FIRST = false, PAY_ONE = 0;
/** Pay is only for the help (2.55.12, boostpick.js helpOnly), as renderPay set it up for this visit. */
let PAY_ONLY_HELP = () => false;
/** Under the bank details, for cash only: what to pay with the cash deposit fee (2.127.0, cashPay), the reference and the slip. */
function cashLine() {
  if (!ME) return;
  const help = boostAdd(), total = cashPay({ owed: OWED_TOTAL, help, pot: potAdd(), one: PAY_ONE, fee: CASH_DIFF }), bp = '\u0001';
  // The BP number in bold and on one line ("BP-" and "0121" were split at 360 px).
  $('pay-cash').innerHTML = esc(total ? t('Paying cash at a bank or ATM? Pay R{total}: R{amount} + the R{fee} cash deposit fee. Use {bp} as the reference and take a photo of the slip.', { total: num(total), amount: num(OWED_TOTAL + help), fee: num(CASH_DIFF), bp })
    : t('Paying cash at a bank or ATM? Use {bp} as the reference and take a photo of the slip.', { bp })).replace(bp, `<b class="bpno">${esc(ME.bp)}</b>`);
}
/**
 * The top of Pay step 1: the amount big, said once, then what it is for (2.35.0). One thing: what and when, with no amount again;
 * several: each with its amount, in the order the money pays them (the server's rule), and (2.55.14) "was due …" on a row already
 * late. 2.55.14 (the owner, 23 Dec 2026, memberux.js payBigLine): with the help or the R5 ticked while something is owed, the big
 * line is "Pay R100" and the parts are listed under it, each with its amount; owing nothing and only helping, "Help R20".
 * Returns the big line's kind ('' for none).
 */
function payTop() {
  cashLine();
  const extra = boostAdd() + potAdd(), kind = payBigLine({ owed: OWED_TOTAL, extra, helpOnly: PAY_ONLY_HELP() });
  const tpl = kind === 'owe' ? t('You owe R{amount}') : kind === 'pay' ? t('Pay R{amount}') : t('Help R{amount}');
  $('pay-big').innerHTML = kind ? `<p class="big">${bigAmt(tpl, kind === 'owe' ? OWED_TOTAL : OWED_TOTAL + extra)}</p>` : '';
  $('pay-big').classList.toggle('hide', !kind);
  const late = (o) => o.no !== 'REG' && rowDated({ no: o.no, dueMs: dueMsOf(o.due) }, '', Date.now());
  const row = (amount, what, more = '') => `<p class="oneowe"><span class="amt">${esc(rand(amount))}</span> · <span>${esc(what)}</span>${more}</p>`;
  const parts = kind === 'pay' ? [...boostTicked().map((a) => row(a.amount, t('Help to finish for the late {name}', { name: lateName(a.person) }))), potAdd() ? row(potAdd(), t('The boost pot')) : ''].join('') : '';
  $('pay-owed').innerHTML = OWED.length === 1 && !parts
    ? OWED.map((o) => `<p class="oneowe one"><span>${esc(o.label)}</span>${o.no !== 'REG' && dueWords(o.due) ? ` <span class="muted">· ${esc(dueWords(o.due))}</span>` : ''}${partTxt(o)}</p>`).join('')
    : OWED.map((o) => row(o.amount, o.label, (late(o) ? ` <span class="muted">· ${esc(dueWords(o.due))}</span>` : '') + partTxt(o))).join('') + parts;
  return kind === 'pay' || kind === 'help';
}
/**
 * 2.99.1: Pay that could not load shows only the card with Try again: with no bank details and nothing owed known, "I have paid. Next"
 * led on to an empty form. PAY_READ: the member whose Pay was drawn on this visit to the app: with no signal later the steps stay, and
 * a payment can still be kept on this phone. PAY_RUN: a slow read that ends after a newer one says and draws nothing.
 */
let PAY_READ = '', PAY_RUN = 0;
/** Shows or hides everything on Pay but its name, Back and the card (#pay-fail). */
function payReady(on) { $('pay-body').classList.toggle('hide', !on); if (!on) { $('pay-hold').classList.add('hide'); payDraw(); } }
/** The card on Pay. With the steps still there, Try again never clears a payment begun since: the account is read and the card goes. */
function payFail(e, from = null) {
  if (!from && ME && PAY_READ === ME.bp) { payGo(1, false); from = { said: paySaid(), file: PICK.pay }; }
  const begun = () => !!from && (PAY_AT > 1 || paySaid() !== from.said || PICK.pay !== from.file);
  failBox($('pay-fail'), e, async () => { // never "Nothing was changed." about payments: it could read as "your payment did not go"
    if (!begun()) return renderPay();
    const mine = PAY_RUN += 1;
    busy(true);
    try { await loadAcct(); if (mine === PAY_RUN) $('pay-fail').innerHTML = ''; } catch (x) { if (mine === PAY_RUN) payFail(x, from); } finally { busy(false); }
  });
}
async function renderPay() {
  const mine = PAY_RUN += 1;
  payReady(PAY_READ === ME.bp);
  outboxNote(); // what was sent from this phone in the last minute, here too
  $('e-pay').textContent = $('pay-fail').innerHTML = ''; clearPick('pay'); PAY_ONLY_HELP = () => false; payBigAsk(false);
  // 2.75.0 (the owner, 24 Dec 2026): nothing is ticked: the member chooses, so a cash deposit is not kept as EFT by mistake.
  document.querySelectorAll('input[name="pay-how"]').forEach((r) => { r.checked = false; });
  kindReset();
  if (SHARED) { PICK_VIA.pay = 'share'; usePick('pay', SHARED); } // a proof shared from the banking app or WhatsApp
  busy(true);
  let read = false; // 2.97.0: only a failed read gets the card with Try again
  try {
    await loadAcct();
    if (mine !== PAY_RUN) return;
    read = true; payReady(true);
    // Credit that payments waiting for a check would add (their stored plan, or ADVn for older ones): at most 6 contributions held.
    const levy = Number(SOC.levy || 0), paused = ME.status === 'active' && Number(SOC.regFee) > 0 && SOC.regFeeLive !== false && (ME.regFee || {}).status !== 'paid' && (ME.regFee || {}).due && ME.regFee.due.toMillis && ME.regFee.due.toMillis() < Date.now();
    const waitingCredit = myAcct().payments.reduce((t, p) => { if (p.status !== 'to-check') return t; return t + (p.plan ? Number(p.plan.credit || 0) : (p.items || []).filter((x) => /^ADV[1-6]$/.test(x)).reduce((a, x) => a + Number(x[3]) * levy, 0)); }, 0);
    ROOM = levy > 0 && ME.status === 'active' ? Math.max(0, 6 * levy - Number(ME.credit || 0) - waitingCredit) : 0;
    const canAhead = ROOM >= levy && levy > 0 && !paused;
    // What is owed, oldest first (the order the money pays it, the server's rule): the same list as Home's card.
    OWED = owedNow(myAcct().payments).map((o) => {
      if (o.no !== 'REG') return { ...o, label: t('Bereavement contribution for the late {who}', { who: nameCase(o.person) }) };
      const due = msOf(o.due), d = due ? shortDay(due) : '';
      return { ...o, label: !d ? t('Once-off joining fee') : due < Date.now() ? t('Once-off joining fee (was due by {d})', { d }) : t('Once-off joining fee (pay by {d})', { d }) };
    });
    const owedTotal = OWED.reduce((t, o) => t + o.amount, 0);
    $('pay-uptodate').classList.add('hide'); // shown below, once it is known whether Pay is only for the help (aheadShow)
    $('pay-uptodate').textContent = t('You are up to date.') + ' ' + t('Pay ahead so you do not have to pay each time someone passes away.');
    $('pay-none').classList.toggle('hide', OWED.length > 0 || canAhead);
    $('pay-mine').innerHTML = paymentsBox(historyList());
    // On hold: say so here too, in one short line (2.33.0; Home has the whole explanation). 2.23.0: the 72 hours (48 until 2.24.0)
    // count from when the payment reached us, not from when an admin checks it, but the hold itself ends only once everything late
    // is paid and an admin has checked it (2.59.3); support is back from the day after the 72 hours end. Once paid, the day it is back.
    const hold = holdLine(myAcct().payments, true);
    $('pay-hold').classList.toggle('hide', !hold);
    if (hold) $('pay-hold').textContent = hold;
    // 2.33.0: no "Already paid: joining fee" or "Waiting for an admin to check" notes: Your payments (below) shows each payment's step.
    const b = SOC.bank || {};
    $('pay-bank').innerHTML = `<div class="refbig"><span>${esc(t('Your payment reference'))}</span><b>${esc(ME.bp)}</b><button class="cpy" type="button" data-copy="${esc(ME.bp)}" aria-label="Copy the reference">Copy</button><p>${esc(t('Type this as the reference when you pay, so we can find your payment on the bank statement.'))}</p></div>` + bankLines(b);
    $('pay-date').value = today(); $('pay-date').max = today(); $('pay-datebox').open = false; payDateSum();
    OWED_TOTAL = owedTotal;
    // 2.35.0: no "Total to pay" bar: the big "You owe R…" at the top of step 1 is the total, said once.
    $('pay-order').classList.toggle('hide', OWED.length < 2); // more than one thing owed: the money pays them from the top
    // Quick amounts fill the box (what you owe, then more ahead); the box can always be typed over. 2.33.0: only when there is a
    // choice: with one amount, the box below is already filled with it.
    // The way back (24 Dec 2026): one contribution first, then everything; nothing ahead while something is late.
    const one = firstPay(OWED), late = OWED.some(isLate), quick = quickSteps({ owed: OWED, levy, room: canAhead ? ROOM : 0, first: one, late });
    PAY_ONE = PAY_FIRST ? one : 0; PAY_FIRST = false;
    const qLabel = (q) => (q.one ? t('One contribution R{n}', { n: num(q.amount) }) : one ? t('Everything R{n}', { n: num(q.amount) }) : t('What you owe R{n}', { n: num(q.amount) }));
    $('pay-quick').innerHTML = quick.length < 2 ? '' : quick.map((q, k) => `<button class="mini alt" type="button" data-q="${k}">${esc(q.n === 0 ? qLabel(q) : q.owed ? t('+{n} ahead R{amount}', { n: q.n, amount: num(q.amount) }) : t('{n} ahead R{amount}', { n: q.n, amount: num(q.amount) }))}</button>`).join('');
    $('pay-quick').querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => {
      const q = quick[Number(b.dataset.q)];
      if (one && q.n === 0) { chooseOne(q.one ? one : 0); return; }
      $('pay-amt').value = q.amount + potAdd() + boostAdd(); payShow();
    }; });
    // The same two on step 1, before the bank details, because most members pay before they come back for step 2.
    const chooseOne = (n) => {
      PAY_ONE = n;
      if (n) { $('pay-pot').checked = false; boostTick([]); } // help counts only on top of everything owed (money.js helpCounts)
      PAY_REDRAW(); $('pay-amt').value = Math.round((PAY_ONE || start()) * 100) / 100; payShow();
    };
    const oneShow = () => {
      $('pay-one').classList.toggle('hide', !one);
      $('pay-one').innerHTML = !one ? '' : `<div class="qbtns" role="group" aria-label="${esc(t('Choose what to pay now'))}">${quick.filter((q) => q.n === 0).map((q) => `<button class="mini alt" type="button" data-one="${q.one ? 1 : 0}" aria-pressed="${!!q.one === !!PAY_ONE}">${esc(qLabel(q))}</button>`).join('')}</div>`
        + `<p class="hint">${esc(late || ME.onHold ? t('Support is back only when everything late is paid and checked.') : t('Please pay the rest by its day, so your family’s support stays on.'))}</p>`;
      $('pay-one').querySelectorAll('[data-one]').forEach((b) => { b.onclick = () => { chooseOne(b.dataset.one === '1' ? one : 0); $('pay-one').querySelector(`[data-one="${b.dataset.one}"]`).focus(); }; });
    };
    const first = owedTotal || (canAhead ? levy : 0);
    // 2.55.0: help to finish, the member's choice (ticked when they came from Home's "Add it to a payment"). With nothing owed, the
    // payment can be for that alone.
    await loadBoost();
    if (mine !== PAY_RUN) return;
    // 2.55.2: with two families open, the one they chose on Home (before, always the first), if it is still asked (boostpick.js).
    // 2.62.0: every family asked has its own box (one payment can help several): the one tapped on Home first and ticked, or all of
    // them ticked from Home's "Give R35 to both families"; opened by itself, none is ticked.
    const choice = boostTicks(BOOST.asks, BOOST_PICK); BOOST_PICK = '';
    BOOST_ASKS = choice.asks; $('pay-helpask').classList.add('hide'); delete $('pay-next2').dataset.helpasked;
    const helpLabel = (a) => t('Add R{amount} to help finish for the late {name}', { amount: num(a.amount), name: lateName(a.person) });
    $('pay-boostbox').classList.toggle('hide', !BOOST_ASKS.length);
    if (BOOST_ASKS.length) $('pay-boostl').textContent = helpLabel(BOOST_ASKS[0]);
    $('pay-boostmore').innerHTML = BOOST_ASKS.slice(1).map((a) => `<label class="check"><input type="checkbox" data-helpno="${esc(a.no)}"><span>${esc(helpLabel(a))}</span></label>`).join('');
    $('pay-boostmore').classList.toggle('hide', BOOST_ASKS.length < 2);
    boostTick(choice.ticked);
    // 2.55.12: owing nothing and come from the help, Pay is only about the help: no "Pay ahead…" line and no "1 ahead" quick amounts
    // (helpOnly). Unticking the help brings them back; Pay opened by itself, or anything owed, shows them as before.
    const aheadShow = () => {
      const only = helpOnly({ owed: OWED.length, fromHelp: choice.ticked.length > 0, ticked: boostAdd() > 0 });
      $('pay-uptodate').classList.toggle('hide', !(OWED.length === 0 && canAhead) || only);
      $('pay-quick').classList.toggle('hide', only);
    };
    aheadShow();
    // Up to date and helping: the amount is the help alone (2.55.12: the pay-ahead quick amounts come back if the help is unticked).
    const start = () => (owedTotal || (boostAdd() ? 0 : first)) + potAdd() + boostAdd(), said = () => {
      // 2.55.14: the total is the big line at the top when something is owed or Pay is only for the help (payTop); this small line
      // is left for paying ahead with the R5 added.
      const on = (potAdd() || boostAdd()) && !payTop();
      $('pay-potsay').classList.toggle('hide', !on); $('pay-potsay').textContent = t('Thank you. Please pay R{amount} in total.', { amount: num(start()) });
    };
    $('pay-pot').checked = false; $('pay-potbox').classList.toggle('hide', !(first > 0 && (SOC.pot || {}).on)); $('pay-potsay').classList.add('hide');
    $('pay-pot').onchange = () => { if (potAdd() || boostAdd()) PAY_ONE = 0; oneShow(); $('pay-amt').value = Math.round((PAY_ONE || start()) * 100) / 100; payShow(); payTop(); said(); };
    $('pay-boost').onchange = () => { aheadShow(); $('pay-pot').onchange(); };
    $('pay-boostmore').querySelectorAll('input').forEach((x) => { x.onchange = $('pay-boost').onchange; });
    PAY_ONLY_HELP = () => helpOnly({ owed: OWED.length, fromHelp: choice.ticked.length > 0, ticked: boostAdd() > 0 });
    PAY_REDRAW = () => { oneShow(); aheadShow(); payShow(); payTop(); said(); };
    $('pay-amt').value = Math.round((PAY_ONE || start()) * 100) / 100 || '';
    oneShow(); payTop(); said();
    $('pay-amt').oninput = payShow; payShow();
    $('pay-steps').classList.toggle('hide', !OWED.length && !canAhead && !BOOST_ASKS.length);
    $('pay-none').classList.toggle('hide', OWED.length > 0 || canAhead || !!BOOST_ASKS.length);
    // A fresh Pay starts at step 1. Opened again from the phone's history at a later step, that entry becomes step 1 too.
    try { if (history.state && history.state.v === 'pay' && history.state.ps > 1) history.replaceState({ v: 'pay', d: history.state.d, at: history.state.at }, '', location.href); } catch { /* ignore */ }
    payGo(1, false); PAY_READ = ME.bp;
  } catch (e) {
    if (read) throw e;
    if (mine === PAY_RUN) payFail(e);
  } finally { busy(false); }
}
/**
 * Pay, one step per screen (2.35.0, layout B): 1 what to pay and our bank details, 2 how much, how and when, 3 the proof and Send.
 * Going forward adds a step to the phone's history, so the Back button at the top (it goes back in history) and the phone's Back
 * button go to the step before, keeping what was typed (popstate). push false: drawing a step without adding to the history.
 */
function payGo(n, push = true, still = false) {
  const redraw = still && n === PAY_AT; // the window became wider or narrower: the same step, so what it says stays
  PAY_AT = n; if (n === 3) PAY_SAID = paySaid();
  const side = payDraw();
  $('pay-bar').querySelectorAll('i').forEach((x, i) => x.classList.toggle('on', i < n));
  $('pay-step').textContent = side ? '' : t('Step {n} of 3', { n }); // side by side, each card has its number
  $('pay-mine').classList.toggle('hide', !side && n !== 1); // Your payments: under step 1 only
  if (!redraw) ['e-pay2', 'e-pay'].forEach((id) => { $(id).textContent = ''; });
  if (n !== 3) kindReset(); // 2.75.0: Back to step 2 (the way of paying may change): the question is asked again on Send
  if (side) push = false; // all three steps are one screen, so Back leaves Pay
  if (push && !POPPING) stepPush({ v: 'pay', ps: n });
  if (still || $('v-pay').classList.contains('hide')) return;
  const h = n === 1 ? $('v-pay').querySelector('h1') : $('pay-s' + n).querySelector('h2');
  if (h) { h.setAttribute('tabindex', '-1'); h.focus(); }
  if (!side || n === 1) window.scrollTo(0, 0);
}
/**
 * 2.99.0, side by side on a wide screen (wide.js): the three steps are all on screen and a step not reached yet waits. The checks at
 * each Next are the same. On a phone nothing can be changed once step 3 is open; here it can, so a change to the amount, the date,
 * the way of paying or what it is for closes step 3 again until Next is pressed (with its questions, as on a phone).
 */
let PAY_AT = 1, PAY_SAID = '';
const paySaid = () => JSON.stringify([$('pay-amt').value, $('pay-date').value, (document.querySelector('input[name="pay-how"]:checked') || {}).value || '', potAdd(), boostTicked().map((a) => a.no)]);
/** Shows, hides or greys the steps for PAY_AT. True when they are side by side (never while Pay could not load: payReady). */
function payDraw() {
  const side = sideBySide() && !$('pay-body').classList.contains('hide');
  $('v-pay').classList.toggle('side', side); $('v-pay').dataset.at = PAY_AT;
  payParts(PAY_AT, side).forEach((p, k) => { const s = $('pay-s' + (k + 1)); s.classList.toggle('hide', p.hide); s.classList.toggle('wait', p.wait); s.inert = p.wait; });
  return side;
}
keepInView([...document.querySelectorAll('#v-pay .pay-owe, #v-pay .pay-acct')]);
onWidth(() => { if (!$('v-pay').classList.contains('hide')) payGo(PAY_AT, false, true); });
for (const ev of ['input', 'change', 'click']) {
  $('pay-steps').addEventListener(ev, (e) => {
    if (PAY_AT !== 3 || !sideBySide()) return;
    if (e.target.closest('#pay-s3')) { PAY_SAID = paySaid(); return; } // "Is this a cash deposit slip?" sets the way of paying itself
    if (paySaid() !== PAY_SAID) payGo(2, false, true);
  });
}
/** Step 2's checks before step 3: the same as on Send (the amount, the date, how it was paid). '' when all is well. */
function payStep2Problem() {
  if (!(payAmount() > 0)) return t('Type the amount you paid.');
  if (!$('pay-date').value) { $('pay-datebox').open = true; return 'Please choose the date you paid.'; }
  if (!document.querySelector('input[name="pay-how"]:checked')) return t('Please choose how you paid.');
  return '';
}
/**
 * 2.75.0: the member chose EFT but the proof is a photo of a paper slip (memberux.js depositAsk): "Is this a cash deposit slip?" once
 * for this file. Yes ticks Cash deposit, No ticks EFT; either answer sends the proof at once, once (2.75.0: a second tap in the same
 * instant does nothing). true: the question is shown (nothing sent yet).
 */
async function payKindAsked(method) {
  const f = PICK.pay;
  if (!f || KIND_ASKED === f) return false;
  let camera = false;
  if (PICK_VIA.pay === 'file' && f.type === 'image/jpeg') { try { camera = cameraPhoto(new Uint8Array(await f.slice(0, 128 * 1024).arrayBuffer())); } catch (e) { camera = false; } }
  if (!depositAsk({ method, isPdf: f.type === 'application/pdf', via: PICK_VIA.pay, camera, asked: false })) return false;
  const box = $('pay-kindask');
  box.innerHTML = `<p><b>${esc(t('Is this a cash deposit slip?'))}</b></p><p>${esc(t('You chose EFT / app, but this looks like a photo of a paper slip.'))}</p>
    <div class="row col kindbtns"><button class="btn" type="button" id="pay-kindyes">${esc(t('Yes, cash deposit'))}</button><button class="btn btn2" type="button" id="pay-kindno">${esc(t('No, EFT'))}</button></div>`;
  box.classList.remove('hide');
  let answered = false;
  const go = (cash) => {
    if (answered || PICK.pay !== f) return;
    answered = true; box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    document.querySelectorAll('input[name="pay-how"]').forEach((r) => { r.checked = r.value === (cash ? 'Cash deposit' : 'EFT'); });
    KIND_ASKED = f; box.classList.add('hide');
    $('b-pay').click();
  };
  $('pay-kindyes').onclick = () => go(true);
  $('pay-kindno').onclick = () => go(false);
  box.scrollIntoView({ block: 'center' });
  $('pay-kindyes').focus();
  return true;
}
$('pay-next1').onclick = () => payGo(2);
document.querySelectorAll('input[name="pay-how"]').forEach((r) => r.addEventListener('change', kindReset)); // 2.75.0: a new choice, a new question
document.querySelectorAll('input[name="pay-how"]').forEach((r) => r.addEventListener('change', payShow)); // 2.103.0: where R5 over goes depends on how it was paid
/**
 * 2.102.0 (the owner, 27 Dec 2026): an admin may have recorded this payment from the bank statement already (slipmatch.js recordedFor: the
 * member's own payment, no slip yet, the same money within 3 days): "Is this the same payment?" once, before anything is sent, in the box of
 * the question above. Yes: the slip goes to that payment (sameAs) and no new one is made; more than one fits: the member taps theirs. No: it
 * goes as a normal payment, with which ones it is not (notSame). The server decides again. true: the question is shown (nothing sent yet).
 */
let SAME_SAID = null; // { f, key, add }: the answer for this file, amount, date and way of paying; it goes with the payment, also when kept on the phone
const sameKey = (x) => [x.amount, x.paidOn, x.method].join('|');
function paySameAsked(slip) {
  const f = PICK.pay;
  if (!f || (SAME_SAID && SAME_SAID.f === f && SAME_SAID.key === sameKey(slip))) return false;
  SAME_SAID = null;
  // Two bank lines of the same amount on the same day look the same to the member: one of them is asked about.
  const fits = recordedFor(slip, (myAcct() || {}).payments || []), list = fits.filter((p, i) => i === fits.findIndex((x) => x.amount === p.amount && x.paidOn === p.paidOn)).slice(0, 3);
  if (!list.length) return false;
  const box = $('pay-kindask'), one = list.length === 1, v = (p) => ({ amount: num(p.amount), date: shortDay(p.paidOn) });
  const yes = list.map((p, i) => `<button class="btn${one ? '' : ' btn2'}" type="button" data-same="${i}">${esc(one ? t('Yes, it is the same') : t('Yes, R{amount} on {date}', v(p)))}</button>`).join('');
  box.innerHTML = `<p><b>${esc(t('We may already have this payment.'))}</b></p><p>${esc(one ? t('We saw R{amount} in the bank on {date}. Is this the same payment?', v(list[0])) : t('We saw these payments of yours in the bank. Is it one of them?'))}</p>
    <div class="row col kindbtns">${yes}<button class="btn btn2" type="button" data-same="no">${esc(t('No, this is another payment'))}</button></div><p class="hint">${esc(t('If you are not sure, choose No. An admin will check it.'))}</p>`;
  box.classList.remove('hide');
  let answered = false;
  box.querySelectorAll('[data-same]').forEach((b) => { b.onclick = () => {
    if (answered || PICK.pay !== f) return;
    answered = true; box.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    const p = list[Number(b.dataset.same)];
    SAME_SAID = { f, key: sameKey(slip), add: p ? { sameAs: p.no } : { notSame: fits.slice(0, 5).map((x) => x.no) } };
    box.classList.add('hide');
    $('b-pay').click();
  }; });
  box.scrollIntoView({ block: 'center' });
  box.querySelector('[data-same]').focus();
  return true;
}
/**
 * 2.55.14 (the owner, 23 Dec 2026: a question, never a block): an amount of more than 7 contributions, and more than everything
 * asked for, is asked about once ("You typed R5,000. Is that right?", memberux.js askBig). Next again goes on with it; changing the
 * amount asks again if it is still that large.
 */
function payBigAsk(on) {
  const b = $('pay-next2'), a = payAmount();
  if (on) { b.dataset.sure = String(a); b.textContent = t('Yes, R{amount} is right', { amount: num(a) }); } else { delete b.dataset.sure; b.textContent = t('Next'); }
  $('pay-bigask').textContent = on ? t('You typed R{amount}. Is that right?', { amount: num(a) }) : '';
  $('pay-bigask').classList.toggle('hide', !on);
}
/**
 * 2.62.0 (a question, never a stop, as the large amount): no help is ticked, but the amount is what is owed plus the help asked for
 * one or more families (memberux.js helpMatch), so it may be meant as help: "Is this for Help to finish?" once. Yes ticks those
 * families; No keeps it as a normal payment. Either way Pay goes on to the proof.
 */
function payHelpAsk(nos) {
  const box = $('pay-helpask'), a = payAmount(), list = BOOST_ASKS.filter((x) => nos.includes(x.no));
  box.innerHTML = `<p><b>${esc(t('Is this for Help to finish?'))}</b></p><ul class="plan il">${list.map((x) => `<li class="pl-fund fund">${esc(t('R{amount} to help finish for the late {name}', { amount: num(x.amount), name: lateName(x.person) }))}</li>`).join('')}</ul>
    <div class="row"><button class="btn btn2" type="button" id="pay-helpyes">${esc(t('Yes, it is for Help to finish'))}</button><button class="btn btn2" type="button" id="pay-helpno">${esc(t('No, it is a normal payment'))}</button></div>`;
  box.classList.remove('hide'); $('pay-next2').dataset.helpasked = String(a);
  const go = () => { box.classList.add('hide'); $('pay-next2').onclick(); };
  $('pay-helpyes').onclick = () => { boostTick(nos); PAY_REDRAW(); go(); };
  $('pay-helpno').onclick = go;
  box.scrollIntoView({ block: 'center' });
}
/** 2.62.0: only while help to finish is asked of this member, no help is ticked, and asked once for this amount. true: asked now. */
function payHelpAsked(a) {
  if (!BOOST_ASKS.length || boostAdd() || $('pay-next2').dataset.helpasked === String(a)) return false;
  const nos = helpMatch({ amount: a, owed: OWED_TOTAL + potAdd(), asks: BOOST_ASKS });
  if (nos) payHelpAsk(nos);
  return !!nos;
}
/** Pay's redraw after the help boxes change (set by renderPay). */
let PAY_REDRAW = () => {};
$('pay-next2').onclick = () => {
  const bad = payStep2Problem();
  if (bad) { fail('e-pay2', new Error(bad)); return; }
  const a = payAmount(), sure = $('pay-next2').dataset.sure === String(a);
  if (payHelpAsked(a)) return; // 2.62.0: "Is this for Help to finish?" shown
  $('pay-helpask').classList.add('hide');
  if (!sure && askBig(a, OWED_TOTAL + boostAdd() + potAdd(), Number(SOC.levy || 0))) { payBigAsk(true); $('pay-bigask').scrollIntoView({ block: 'center' }); return; }
  payBigAsk(false);
  payGo(3);
};
/** 2.33.0: the folded date says which day is set: "Paid today. Change", or "Paid on Mon, 21 Dec. Change". */
function payDateSum() {
  const v = $('pay-date').value;
  $('pay-datesum').textContent = !v || v === today() ? t('Paid today. Change') : t('Paid on {date}. Change', { date: shortDay(v) });
}
$('pay-date').addEventListener('change', payDateSum);
/** What Pay holds now, as it is sent (without the slip). said: the answer to "Is this the same payment?". */
function payForm(said = {}) {
  // Only the amount is sent: the server uses it for what is owed (oldest first), or as paid ahead. 2.55.10: the help goes with it
  // only when it counts (helpGive), so money never goes to help after Pay said "nothing goes to help this time".
  // 2.62.0: every family ticked (helps); boost (the first) too, for a server that reads only one.
  const how = document.querySelector('input[name="pay-how"]:checked'), help = helpGive() > 0 ? boostTicked() : [];
  return { amount: payAmount(), paidOn: $('pay-date').value, method: how ? how.value : '', ...said, ...(potAdd() ? { pot: true } : {}), ...(help.length ? { helps: help.map((a) => a.no), boost: help[0].no } : {}) };
}
/**
 * 2.126.1: is the form on Pay, with its slip, the very payment that was sent before (was: SENT.pay)? The answer to "Is this the same payment?" is
 * left out: it is asked at Send, so it may not be given yet. A form without a slip is never the same one.
 */
function samePay(bp, was) {
  if (!was || !PICK.pay || pageNow() !== 'pay') return false;
  const bare = ({ sameAs, notSame, ...x }) => x, [[who, form], slip] = JSON.parse(was.key);
  return sentKey([who, bare(form)], []) === sentKey([bp, bare(payForm())], []) && JSON.stringify(slip) === JSON.stringify(JSON.parse(sentKey(0, [PICK.pay]))[1]);
}
$('b-pay').onclick = sends(async () => {
  $('e-pay').textContent = '';
  const say = (e) => fail('e-pay', e), bp = await sender(say, true); if (!bp) return;
  try {
    const amount = payAmount();
    if (!(amount > 0)) throw new Error(t('Type the amount you paid.'));
    const items = payPlanItems();
    if (!$('pay-date').value) { $('pay-datebox').open = true; throw new Error('Please choose the date you paid.'); }
    const how = document.querySelector('input[name="pay-how"]:checked');
    if (!how) throw new Error(t('Please choose how you paid.'));
    if (await payKindAsked(how.value)) return; // 2.75.0: "Is this a cash deposit slip?"
    // 2.102.0: "Is this the same payment?" Never with help to finish or the R5 for the boost pot: that is a new payment.
    const plain = !potAdd() && !(helpGive() > 0), slip = { amount, paidOn: $('pay-date').value, method: how.value };
    if (plain && paySameAsked(slip)) return;
    const said = plain && SAME_SAID && SAME_SAID.f === PICK.pay && SAME_SAID.key === sameKey(slip) ? SAME_SAID.add : {};
    const file = await readFile('pay');
    if (!stillFor(bp)) return stopSend('not'); // never sent with another member's sign-in
    const help = helpGive() > 0 ? boostTicked() : [];
    const form = { ...payForm(said), amount, method: how.value }; // the two that were checked above
    const data = { rid: sameRid('pay', [bp, form], PICK.pay), ...form, file };
    // What it is for, in words; help only when it counts (the server's answer once sent, r.boost: 0 when it did not count).
    // 2.55.14: a contribution is "the late Mavis N.", not "L-0007". The last full stop goes: the sentence's "{what}." ends it (no "N..").
    const what = (its, helpedList) => {
      const adv = its.map((x) => /^ADV([1-6])$/.exec(x)).filter(Boolean).map((m) => Number(m[1]))[0] || 0;
      return its.filter((x) => !/^ADV/.test(x)).map((x) => (x === 'REG' ? t('the joining fee') : lateCall(x))).concat(adv ? [t(adv > 1 ? '{n} contributions in advance' : '{n} contribution in advance', { n: adv })] : [])
        .concat(helpedList.map((a) => t('help to finish for the late {name}', { name: lateName(a.person) }))).join(', ').replace(/\.$/, '');
    };
    const meant = help.length ? helpGive() : 0;
    let r;
    try { r = await run('submitPayment', data, 'Sending your proof of payment…'); } catch (e) {
      // No signal: keep the payment on this phone and send it when the phone is back online (the same rid, so it is never sent twice).
      if (!e.network || !outboxSave(data, meant, bp)) throw e;
      if (!pageOf(bp)) { if (HELD === bp) forgetForms(bp); return stopSend('kept'); } // for the member who paid; 2.125.3: kept, so not to be sent again
      clearPick('pay'); SHARED = null;
      // 2.97.0: no tick, because nothing was sent yet: what went wrong (no signal, or our side), then Kept on this phone with Try now.
      return done(t(FAIL_WORDS[failKind(e)][1]), '', t('R{amount} for {what}. Membership: {bp}.', { amount, what: what(items, help), bp }), '', 'kept');
    }
    outboxDrop(data.rid); // also when it was kept from an earlier try
    if (!answered(bp)) return;
    clearPick('pay'); SHARED = null;
    const quiet = await grieving(); if (!answered(bp)) return;
    // 2.102.0: linked to the payment recorded from the bank: no new payment, so nothing new to wait for.
    if (r.linked) return done(t('Your slip is saved'), t('Linked to payment {no}', { no: r.payNo }), t('R{amount} for {what}. Membership: {bp}.', { amount: num(r.amount), what: what(r.items || [], []), bp }),
      r.status === 'confirmed' ? t('We counted this payment already. You do not need to do anything else.') : t('An admin is still checking this payment. You do not need to send the slip again.'), quiet ? 'calm' : '');
    // The families the server counted (r.helps, 2.62.0; r.boost: 0 when none counted, older servers).
    const helped = r.helps ? help.filter((a) => Number(r.helps[a.no]) > 0) : r.boost !== undefined && !(Number(r.boost) > 0) ? [] : help;
    done(t('Payment received'), t('Payment {no} received', { no: r.payNo }), t('R{amount} for {what}. Membership: {bp}.', { amount: num(r.amount), what: what(Array.isArray(r.items) ? r.items : items, helped), bp }),
      t('An admin will check your proof of payment and mark it as paid. Please keep your payment number.'), quiet ? 'calm' : 'joy');
  } catch (e) { sendFailed(bp, e, say); }
});

/* ---------- Payments waiting for signal: kept on this phone and sent when it is back online ---------- */
const OUTBOX = 'bp-outbox';
const outboxRaw = () => { try { return localStorage.getItem(OUTBOX); } catch { return null; } };
/** Kept with the ones saved before it. false: the phone could not keep it (full, or a private window); the earlier ones stay.
 *  help (2.57.2): the amount meant for help to finish, so the member can be told if it did not go (savedHelpLost). */
function outboxSave(data, help = 0, bp = ME && ME.bp) {
  try { localStorage.setItem(OUTBOX, savedPayAdd(outboxRaw(), { bp, data, at: Date.now(), ...(help > 0 ? { help } : {}) })); outboxNote(); return true; } catch { return false; }
}
/** This payment has its answer: off the phone, and the same form sent again is a new payment (2.125.3, sameRid). */
function outboxDrop(id) {
  if (SENT.pay && SENT.pay.rid === id) delete SENT.pay;
  try { const left = savedPayDrop(outboxRaw(), id); if (left) localStorage.setItem(OUTBOX, left); else localStorage.removeItem(OUTBOX); } catch { /* ignore */ }
}
const outboxMine = () => savedPays(outboxRaw()).filter((o) => ME && o.bp === ME.bp);
/** 2.57.2: the help in a saved payment did not go (savedHelpLost): where the money went instead. */
function helpLostWords(x) {
  const v = { amount: num(x.amount) };
  if (!x.amount) return x.owes ? t('The help did not go: it now pays what you owe first.') : t('The help did not go: it is kept as your money paid ahead.');
  return x.owes ? t('R{amount} did not go to help: it now pays what you owe first.', v) : t('R{amount} did not go to help: it is kept as your money paid ahead.', v);
}
/** Kept on this phone for the member signed in here, also while their account could not be loaded (then ME is not there yet). */
const outboxKept = () => (ME ? outboxMine() : savedPays(outboxRaw()).filter((o) => member.token && o.bp === member.bp));
let JUST_SAID = { at: 0, said: [] }; // kept for a minute, so Home opened from Try now still says it was sent
/**
 * What was just sent or refused (said), then what still waits on this phone. Signed out: only that a payment waits for a sign-in.
 * 2.97.0: what waits is a box of its own, "Kept on this phone" with Try now (#kept); a grieving family's quiet Home keeps the line.
 */
function outboxNote(said = []) {
  if (said.length) JUST_SAID = { at: Date.now(), bp: member.bp, said }; else if (member.token && JUST_SAID.bp === member.bp && Date.now() - JUST_SAID.at < 60e3) said = JUST_SAID.said;
  const box = $('outbox'), n = outboxKept().length, own = n > 0 && !!member.token && !quietHere();
  $('kept').classList.toggle('hide', !own);
  if (own) $('kept-n').textContent = n > 1 ? t('Open the app again with signal and your {n} payments will be sent. Sign in if asked. They count from when they reach us. Do not pay this money again.', { n }) : t('Open the app again with signal and your payment will be sent. Sign in if asked. It counts from when it reaches us. Do not pay this money again.');
  const waits = !member.token ? (savedPays(outboxRaw()).length ? t('A payment is saved on this phone. Sign in to send it.') : '') : own ? ''
    : n > 1 ? t('{n} payments are saved on this phone and will be sent when you are back online.', { n })
      : n ? t('A payment is saved on this phone and will be sent when you are back online.') : '';
  const msg = said.concat(waits || []).join(' ');
  box.textContent = msg; box.classList.toggle('hide', !msg);
  // 2.126.1: on Pay too, what was just sent or refused: somebody may be filling in the same payment there.
  const pay = $('pay-sent'), news = said.join(' '), fresh = news && pay.textContent !== news; pay.textContent = news; pay.classList.toggle('hide', !news);
  if (fresh && pageNow() === 'pay' && !/^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '')) pay.scrollIntoView({ block: 'center' });
}
let outboxBusy = false;
/**
 * 2.126.1: a payment kept on the phone was sent while Pay is open. When the form there is that very payment, it is emptied: a tap on Send would
 * make a second one. Any other form stays as it is typed. Is it being sent from Pay at this moment, it keeps its number: the server gives the same answer.
 */
function paySentElsewhere(bp, id) {
  const was = SENT.pay; outboxDrop(id);
  if (!was || was.rid !== id || !pageOf(bp)) return;
  if (SENDING) SENT.pay = { ...was, at: Date.now() }; // from now on again: kept more than 10 minutes ago, its old time would give the tap a new number
  else if (samePay(bp, was)) { clearPick('pay'); SHARED = null; renderPay(); }
}
/** Send what is saved, oldest first. Each keeps the rid it was made with, so the server saves it once however often it is sent. */
async function outboxSend() {
  if (member.viewing) return; // a payment saved on this phone is never sent while an admin views someone's page
  if (outboxBusy) return;
  const list = outboxMine();
  if (!list.length || !member.token || !navigator.onLine) return outboxNote();
  outboxBusy = true;
  const sent = [], said = [], lost = [], bp = ME.bp;
  let ended = false;
  try {
    for (const o of list) {
      if (!ME || o.bp !== ME.bp || (member.bp && member.bp !== o.bp)) break; // never with another member's sign-in
      try {
        const r = await call('submitPayment', o.data); paySentElsewhere(bp, o.data.rid); sent.push(r.payNo);
        const x = savedHelpLost(o, r); if (x) lost.push(helpLostWords(x));
      } catch (e) {
        const w = savedPayTrouble(e);
        if (w === 'stop') { ended = !member.token; break; }
        if (w === 'final') { outboxDrop(o.data.rid); said.push(t('Your saved payment could not be sent: {why}', { why: e.message })); }
      }
    }
  } finally { outboxBusy = false; }
  if (!pageOf(bp)) return outboxNote(); // what was sent is theirs to know
  if (sent.length) said.unshift(sent.length > 1 ? t('Your saved payments were sent: {no}.', { no: sent.join(', ') }) : t('Your saved payment was sent: {no}.', { no: sent[0] }), ...lost);
  if (ended) leaveMember(); // the payment stays saved: it goes after they sign in again. A form open now is never left on a page that cannot send it
  outboxNote(said);
  if (sent.length && !ended && !$('v-home').classList.contains('hide')) renderAcct(); // Home as it is now
}
window.addEventListener('online', () => { if (ME || !member.token) outboxSend(); else renderAcct().then(outboxSend); }); // opened without signal: load the account first
/**
 * Try now (2.97.0): the same sending as when the app is opened (each payment keeps its own number, so it is saved once however often this
 * is tapped). Sent, or refused with why: Home says it. Still here: the words under the button say so.
 */
document.querySelectorAll('[data-trynow]').forEach((b) => { b.onclick = async () => {
  const say = b.parentElement.querySelector('.kept-say');
  b.disabled = true; say.classList.add('hide');
  try { if (!ME) await renderAcct(); await outboxSend(); } finally { b.disabled = false; }
  if (outboxKept().length && member.token) { say.classList.remove('hide'); return; }
  if ($('v-home').classList.contains('hide')) show('home');
}; });

/* ---------- Report a death, in three steps: who, date and certificate, check and send ---------- */
/**
 * 2.55.14: one step per screen with the phone's history, as Pay (2.35.0): Next adds a step, so the Back button at the top and the
 * phone's Back button go to the step before with what was typed kept (before, both went Home and the form was emptied; a third
 * "Back" link at the bottom went one step). push false: drawing a step without adding to the history.
 */
let REP = 1;
function repGo(n, push = true) {
  REP = n;
  [1, 2, 3].forEach((i) => $('rep-s' + i).classList.toggle('hide', i !== n));
  $('rep-bar').querySelectorAll('i').forEach((x, i) => x.classList.toggle('on', i < n));
  $('rep-step').textContent = t('Step {n} of 3', { n });
  ['e-rep1', 'e-rep2', 'e-report'].forEach((id) => { $(id).textContent = ''; });
  if (n === 3) repSummary();
  if (push && !POPPING) stepPush({ v: 'report', rs: n });
  if ($('v-report').classList.contains('hide')) return;
  const h = $('rep-s' + n).querySelector('h2'); if (h) { h.setAttribute('tabindex', '-1'); h.focus(); }
  window.scrollTo(0, 0); // Your requests are hidden while the form is open (repFormShown), so the step is at the top
}
/**
 * Back to a step (repStepOf: 1 to 3), or (0) to the screen as it opened: Your Requests when the member has some, else step 1. rq: to one request
 * (2.125.0). From a request, the list is as it was left, with the focus on its line.
 */
function repBack(rs, rq) {
  if (rq && repReq(rq, false)) return;
  const was = REP_NO; REP_NO = '';
  if (rs) { if (REP_LIST && !REP_OPEN) { REP_OPEN = true; repFormShown(true); } repGo(rs, false); return; }
  if (REP_LIST) {
    REP_OPEN = false; repFormShown(false);
    const row = was && [...$('rep-mine').querySelectorAll('[data-rq]')].find((b) => b.dataset.rq === was);
    (row || $('rep-h')).focus({ preventScroll: true }); window.scrollTo(0, was ? REP_Y : 0);
    return;
  }
  repGo(1, false);
}
const repWho = () => document.querySelector('input[name="rep-person"]:checked');
function repSummary() {
  const w = repWho(), f = PICK.rep;
  const rows = [['Who', w ? w.dataset.name : ''], ['Date of death', dodWords()], ['Death certificate', f ? t('Added') : ''], ['Bank confirmation letter', PICK.bank ? t('Added') : t('Not added (optional)')]];
  $('rep-sum').innerHTML = rows.map(([k, v]) => `<dt>${esc(t(k))}</dt><dd>${esc(v)}</dd>`).join('');
}
/**
 * 2.55.14: what was typed and chosen (the person, the date, the certificate, the letter) stays while the member moves between
 * screens; the form starts empty again only after the request was sent, for another member, or after signing out (repForget).
 */
let REP_FOR = '', NC_FOR = '';
function repForget() { REP_FOR = ''; NC_FOR = ''; clearPick('rep'); clearPick('bank'); }
function renderReport() {
  if (REP_FOR !== ME.bp) {
    repForget(); REP_FOR = ME.bp;
    $('rep-ok').checked = false; $('rep-namesok').checked = false; $('bank-fold').open = false;
    document.querySelectorAll('input[name="rep-when"], input[name="rep-person"]').forEach((r) => { r.checked = false; });
    $('rep-other').classList.add('hide'); $('rep-dod').value = ''; $('rep-echo').textContent = ''; $('rep-wait').textContent = ''; $('rep-wait').classList.add('hide');
    $('rep-cell').value = ME.cell || ''; $('rep-name').value = `${ME.name} ${ME.surname}`;
  }
  const fee = Number(SOC.regFee) > 0 && SOC.regFeeLive !== false && (ME.regFee || {}).status !== 'paid';
  const closed = SOC.supportOpen === false;
  $('rep-block').classList.toggle('hide', !fee && !closed);
  $('rep-block').textContent = closed ? 'Support is not open yet. Please speak to an admin.' : fee ? `Support is only open to members who have paid the once-off ${rand(SOC.regFee)} joining fee. Please pay it first, or speak to an admin.` : '';
  // 2.33.0: a member who already reported a death sees Your Requests first and opens the form with the button in the card above them
  // (known from a request number on the list now; paintMyRequests decides once the requests are loaded).
  REP_BLOCKED = fee || closed; REP_OPEN = false; REP_NO = ''; REP_Y = 0;
  $('rep-kind').classList.toggle('hide', REP_BLOCKED); $('rep-say').classList.toggle('hide', REP_BLOCKED); $('rep-another').classList.toggle('hide', REP_BLOCKED); $('rep-mine').innerHTML = $('rep-mine').dataset.html = '';
  if ((history.state || {}).v === 'report' && history.state.rq) REP_WANT = history.state.rq; // 2.125.0: Back, or a refresh, on one request
  waAdmin('rep-wa', `Sawubona, I need help with the member page. My BP number is ${ME.bp}.`);
  REP_LIST = ME.mainRequestNo || (ME.family || []).some((p) => p.requestNo) ? 1 : 0;
  repFormShown(!REP_LIST);
  repPeople();
  $('rep-dod').max = today();
  repReporter(false);
  // A fresh Report starts at its first screen. Opened again from the phone's history at a later step, that entry becomes it too.
  try { if (history.state && history.state.v === 'report' && history.state.rs) history.replaceState({ v: 'report', d: history.state.d, at: history.state.at }, '', location.href); } catch { /* ignore */ }
  repGo(1, false);
  paintMyRequests();
}
/**
 * "Your full name" and "Your cellphone number": the member's own, but empty when the main member died (chosen now, or approved before):
 * somebody else is reporting, and an admin must never phone the person who passed away. What was typed stays.
 */
function repReporter(main) {
  const late = main || !!ME.mainDeceasedAt;
  for (const [id, own] of [['rep-cell', ME.cell || ''], ['rep-name', `${ME.name} ${ME.surname}`]]) {
    const v = $(id).value;
    $(id).value = late ? (v === own ? '' : v) : v || own;
  }
}
/**
 * Who passed away: everyone on the list, except those with a request already. 2.55.6: a number that points at a request that was
 * not approved counts as free, as on the server (member.js heldByRequest); free: those numbers, once the requests are loaded.
 */
function repPeople(free = []) {
  const people = [{ id: 'main', name: `${ME.name} ${ME.surname}`, role: 'Main member', requestNo: ME.mainRequestNo }].concat((ME.family || []).filter((p) => !p.deceasedAt || p.requestNo))
    .map((p) => (free.includes(p.requestNo) ? { ...p, requestNo: '' } : p));
  const role = (p) => (p.role === 'Main member' ? t('Main member') : [p.role === 'next-of-kin' ? t('Next of kin') : '', relWord(p)].filter(Boolean).join(', ') || t('Dependant')); // 2.125.0: only what tells people apart
  const was = (repWho() || {}).value; // 2.55.14: the person already chosen stays chosen when the list is drawn again
  $('rep-people').innerHTML = people.map((p) => `<label class="choice"><input type="radio" name="rep-person" value="${esc(p.id)}" data-name="${esc(p.name)}"${p.requestNo ? ' disabled' : ''}><span><em class="who"><b>${esc(p.name)}</b><small>${esc(p.requestNo ? t('Request {no}', { no: p.requestNo }) : role(p))}</small>${!p.requestNo && waitDay(p) ? `<small>${esc(t('Supported from {date}', { date: shortDay(waitDay(p)) }))}</small>` : ''}</em></span></label>`).join('');
  const again = was && [...document.querySelectorAll('input[name="rep-person"]')].find((r) => r.value === was && !r.disabled); if (again) again.checked = true;
}
/**
 * Report a death > Your requests (2.11.0): how each of this member's own requests is going, without typing a number. The server
 * (memberRequests) sends only this member's requests and only safe fields. "Check a request with its number" stays in Help.
 */
let REQ_SEQ = 0, REP_BLOCKED = false, REP_OPEN = false, REP_LIST = 0;
/** 2.125.0: the requests as the server sent them; the one that is open (its number, '' for the list), what is drawn of it, where the list was
 * scrolled to; and a request asked for from another page, opened once the list is here. */
let REQS = [], REP_NO = '', REP_HTML = '', REP_Y = 0, REP_WANT = '';
/**
 * What this screen shows: the form; one request; or (with requests already, or while nothing can be reported) the card that opens the form and
 * Your Requests under it (2.33.0). The form is never shown while support is closed: the card then says why, with no button.
 * 2.55.14: Your Requests are hidden while the form is open, so the step is at the top (it was about 1,400 px down, under them).
 */
function repFormShown(form) {
  const open = form && !REP_BLOCKED, one = !open && !!REP_NO;
  $('rep-form').classList.toggle('hide', !open);
  $('rep-top').classList.toggle('hide', open || one || !(REP_LIST || REP_BLOCKED));
  $('rep-mine').classList.toggle('hide', !REP_LIST || open || one);
  $('rep-help').classList.toggle('hide', open || one);
  $('rep-req').classList.toggle('hide', !one);
  if (!one) $('rep-h').textContent = t('Report a Death');
}
const repForm = () => { REP_OPEN = true; REP_NO = ''; repFormShown(true); repGo(1); };
$('rep-another').onclick = repForm;
$('rep-req').addEventListener('click', (ev) => { if (ev.target.closest('[data-again]')) repForm(); });
/**
 * May this death be reported again from its own request (not accepted for the names)? Only for someone still on the list whose newest request
 * this is, and not once their death was approved (the form would refuse them) or while reporting is blocked.
 */
function repAgain(r) {
  const p = [{ requestNo: ME.mainRequestNo, nameRejectedNo: ME.mainNameRejectedNo, deceasedAt: ME.mainDeceasedAt }].concat(ME.family || []).find((x) => x.nameRejectedNo === r.no || x.requestNo === r.no);
  return !REP_BLOCKED && !!p && !p.deceasedAt && (!p.requestNo || p.requestNo === r.no);
}
async function paintMyRequests() {
  const seq = ++REQ_SEQ, kept = MYREQ && MYREQ.bp === ME.bp ? MYREQ.list : null;
  let list = kept;
  if (kept) { await null; if (seq !== REQ_SEQ) return; drawRequests(kept); } // 2.125.0: at once, as Home read them; then as they are now
  try { list = await myRequests(true); } catch { list = kept || []; } // no signal: the form still works
  if (seq !== REQ_SEQ) return; // the screen was opened again meanwhile
  drawRequests(list);
  REP_WANT = '';
}
function drawRequests(list) {
  const free = list.filter((x) => x.status === 'rejected').map((x) => x.no), who = repWho();
  if (free.some((no) => no === ME.mainRequestNo || (ME.family || []).some((p) => p.requestNo === no))) {
    repPeople(free);
    const again = who && [...document.querySelectorAll('input[name="rep-person"]')].find((r) => r.value === who.value); if (again) again.checked = true;
  }
  REQS = list; REP_LIST = list.length;
  const html = list.length ? `<h2 class="famh">${esc(t('Your Requests'))}</h2><ul class="rql" role="list">${requestRows(list, Date.now(), msOf).map(requestRow).join('')}</ul>` : '';
  if ($('rep-mine').dataset.html !== html) { const at = document.activeElement, no = at && $('rep-mine').contains(at) && at.dataset.rq; $('rep-mine').dataset.html = html; $('rep-mine').innerHTML = html; if (no) { const b = [...$('rep-mine').querySelectorAll('[data-rq]')].find((x) => x.dataset.rq === no); if (b) b.focus({ preventScroll: true }); } }
  if (REP_NO && repReq(REP_NO, false, true)) return;
  REP_NO = '';
  repFormShown(REP_OPEN || !list.length);
  if (REP_WANT && !REP_OPEN && !$('v-report').classList.contains('hide') && repReq(REP_WANT, (history.state || {}).rq !== REP_WANT)) REP_WANT = '';
}
$('rep-mine').onclick = (ev) => { const b = ev.target.closest('[data-rq]'); if (b) repReq(b.dataset.rq); };
const lateHead = (r) => (r.person ? t('For the late {name}', { name: nameCase(r.person) }) : t('Request {no}', { no: r.no })); // 2.20.2: capitals per word
/**
 * One line of Your Requests: who it is for, and where it is now in the words its own page uses. One that asks something of the member has a gold
 * triangle, stands first (reqlist.js) and says "See what to do." as well.
 */
function requestRow({ r, state, act, icon: sign, tone, twin }) {
  const one = (s) => sentences(s)[0], day = (v) => shortDay(v);
  const say = {
    checking: () => t('We are checking your request'), 'name-hold': () => t('Names being checked'), approved: () => t('Your request is approved'),
    waiting: () => one(t('Members start paying about {date}. An admin will phone you when the money is sent.', { date: day(r.opens) })),
    paying: () => one(t('Members pay by {date}. An admin will phone you when the money is sent.', { date: day(r.due) })),
    part: () => one(t('R{amount} has been sent to you so far.', { amount: num(r.sent) })),
    paid: () => one(r.amount > 0 && msOf(r.paid) ? t('The family received R{amount} on {date}.', { amount: num(r.amount), date: day(r.paid) }) : t('The family has been paid.')),
    again: () => one(t('We are checking this request again. We are sorry for the wait. An admin will phone you.')), held: () => one(t('On hold. An admin will contact you.')),
  }[state] || (() => one(t('Not approved. An admin will contact you to explain.')));
  return `<li><button type="button" data-rq="${esc(r.no)}"><span class="dot ${tone}">${sign === 'minus' ? MINUS : icon(sign)}</span><span class="t"><b>${esc(lateHead(r))}</b>${twin ? `<small>${esc(t('Request {no}', { no: r.no }))}</small>` : ''}<small${act ? ' class="act"' : ''}>${esc(say())}${act ? `. ${esc(t('See what to do.'))}` : ''}</small></span>${icon('chev')}</button></li>`;
}
/**
 * One request, opened with a tap on its line (2.125.0): the name in the heading, then what matters now, then its steps with their days. It has its
 * own place in the phone's history. false: this member has no such request (now). stay: drawn again with what the server says now, in its place.
 */
function repReq(no, push = true, stay = false) {
  const r = REQS.find((x) => x.no === no); if (!r) return false;
  if (!REP_NO) REP_Y = window.scrollY;
  const html = requestCard(r);
  if (REP_NO !== no || REP_HTML !== html) { $('rep-req').innerHTML = REP_HTML = html; waRequest(r); }
  REP_NO = no; REP_OPEN = false;
  repFormShown(false); $('rep-h').textContent = lateHead(r);
  if (push && !POPPING) stepPush({ v: 'report', rq: no });
  if (!stay && !$('v-report').classList.contains('hide')) { $('rep-h').focus({ preventScroll: true }); window.scrollTo(0, 0); }
  return true;
}
/** The WhatsApp button of an open request goes to the help number with a first message for what it is about; no number: "speak to an admin". */
function waRequest(r) {
  const { no } = r, name = r.status === 'rejected' && r.why === 'name', hold = r.status === 'rejected' && r.why === 'hold', check = r.status === 'pending' && r.why === 'name-hold';
  const say = name ? t('Sawubona, my request {no} was not accepted because of the names. Please check it with me.', { no })
    : hold ? t('Sawubona, my request {no} was not approved because of the hold. Please check the dates with me.', { no }) // 2.94.0
      : check ? t('Sawubona, the names on my request {no} are being checked. Please help me with it.', { no }) : t('Sawubona, I am writing about my request {no}.', { no }); // 2.18.0
  waAdmin('rqwa-' + no, say).then((ok) => { const n = $('rqnowa-' + no); if (n) n.classList.toggle('hide', ok || !(name || hold || check)); });
}
/** An open request: what matters now in one card, with everything the family can do, then its steps (none for one that was not approved). */
function requestCard(r) {
  const now = { pending: 2, approved: 3, paid: 5 }[r.status] || 0, state = quietState(r, Date.now(), msOf); // the step happening now (5: every step done)
  const bad = r.status === 'rejected' || r.status === 'disputed', names = r.why === 'name-hold';
  const marks = [1, 2, 3, 4].map((n) => (n < now ? 'done' : n === now ? 'now' : ''));
  const day = (v) => shortDay(v), sent = t('An admin will phone you when the money is sent.'), p = (x) => (x ? `<p>${esc(x)}</p>` : '');
  const say = {
    checking: () => [t('We are checking your request'), t('Our admins are checking it and will phone you.')],
    waiting: () => [t('Your request is approved'), t('Members start paying about {date}. An admin will phone you when the money is sent.', { date: day(r.opens) })], // 2.50.0: waits its turn, one contribution at a time
    paying: () => [t('Members are paying now'), t('Members pay by {date}. An admin will phone you when the money is sent.', { date: day(r.due) })],
    approved: () => [t('Your request is approved'), sent],
    part: () => [t('Part of the money has been sent')], // 2.20.0: the lines below say what and when
    paid: () => [t('The family has been paid.'), r.amount > 0 && msOf(r.paid) ? t('The family received R{amount} on {date}.', { amount: num(r.amount), date: day(r.paid) }) : '', finalWords(r)],
    again: () => ['', t('We are checking this request again. We are sorry for the wait. An admin will phone you.')],
    held: () => ['', t('On hold. An admin will contact you.')],
    rejected: () => ['', t('Not approved. An admin will contact you to explain.')],
  }[state];
  const words = names ? heldCard(r) : state === 'names-differ' ? nameMismatchHtml(r) : state === 'hold-stop' ? holdStopHtml(r) : (([head, ...body]) => (head ? `<h2>${esc(sentences(head)[0])}</h2>` : '') + body.map(p).join(''))(say());
  const again = state === 'names-differ' && repAgain(r); // 2.125.0: the page says to report the death again, so its button is here
  const wa = `${again ? `<button class="btn" type="button" data-again>${esc(t('Report a Death'))}</button>` : ''}<a class="btn${(names || state === 'names-differ') && !again ? '' : ' btn2'} hide" id="rqwa-${esc(r.no)}" href="#" target="_blank" rel="noopener">${esc(t('WhatsApp an Admin'))}</a><p class="hint hide" id="rqnowa-${esc(r.no)}">${esc(t('Please speak to an admin.'))}</p>`;
  const steps = names ? quietStepsHtml(r, 'name-hold', 'steps', undefined, t('Names being checked')) : bad || r.why ? '' : quietStepsHtml(r, state, 'steps', marks);
  return `${r.person ? `<p class="rqno">${esc(t('Request {no}', { no: r.no }))}</p>` : ''}<div class="rqnow${state === 'hold-stop' ? ' plain' : ''}">${words}${sentHtml(r)}${letterHtml(r)}${wa}</div>${steps ? `<h2 class="famh">${esc(t('Where It Is Now'))}</h2><div class="trk steps4">${steps}</div>` : ''}`;
}
/**
 * Paid in parts (2.20.0): what was sent so far, when, and the last 4 digits of the account. Never what is still to come: it
 * depends on what members still pay. 2.20.1: once collection ended (r.ended, an amount is held back for 7 days) the line about
 * members still contributing goes, and the held amount is never mentioned or promised.
 */
function sentHtml(r) {
  if (!(r.status === 'approved' && r.sent > 0)) return '';
  return `<p class="hint"><b>${esc(t('R{amount} has been sent to you so far.', { amount: num(r.sent) }))}</b></p>
    ${msOf(r.sentAt) && r.last4 ? `<p class="hint">${esc(t('Paid on {date} into the account ending {last4}.', { date: shortDay(r.sentAt), last4: r.last4 }))}</p>` : ''}
    ${r.ended ? '' : `<p class="hint">${esc(t('Members are still contributing. An admin will phone you before the next payment.'))}</p>`}`;
}
/** The bank confirmation letter (2.20.0): optional; it can be added or replaced until the family is paid. */
// at: '' on Report a death, 'q' on the quiet Home, so the two never share an id.
function letterHtml(r, at = '') {
  const has = r.letter ? `<p class="hint">${esc(t('Bank confirmation letter added.'))}</p>` : '';
  if (!r.canLetter) return has;
  const id = at + esc(r.no);
  return `${has}<button class="link" type="button" data-rqletter="${id}">${esc(r.letter ? t('Replace the bank letter') : t('Add a bank confirmation letter'))}</button>
    <input id="rql-${id}" type="file" accept="image/*,application/pdf" class="sr" tabindex="-1" aria-hidden="true" data-rqfile="${esc(r.no)}" data-rqat="${at}">
    <div class="msg err" id="e-rql-${id}" role="alert"></div>`;
}
/** "Add a bank confirmation letter" in this box, on Report a death and on the quiet Home. */
function wireLetters(where, again) {
  where.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-rqletter]'); if (b) $('rql-' + b.dataset.rqletter).click();
  });
  where.addEventListener('change', sends(async (ev) => {
    const inp = ev.target.closest('[data-rqfile]'); if (!inp) return;
    const no = inp.dataset.rqfile, at = 'e-rql-' + inp.dataset.rqat + no, f = inp.files && inp.files[0]; if (!f) return;
    inp.value = '';
    const say = (e) => ($(at) ? fail(at, e) : homeLine(e.message)), bp = await sender(say); if (!bp) return;
    try {
      const bad = pickTrouble('rql', f); if (bad) throw new Error(bad); // 2.55.14: before anything is sent
      PICK.rql = f;
      const file = await readFile('rql');
      delete PICK.rql;
      if (!stillFor(bp)) return stopSend('not');
      await run('memberBankLetter', { rid: sameRid('rql', [bp, no], f), no, file }, 'Sending the letter…');
      if (!answered(bp)) return;
      delete SENT.rql; MYREQ = null; await again();
    } catch (e) { delete PICK.rql; sendFailed(bp, e, say); }
  }));
}
wireLetters($('rep-req'), () => paintMyRequests());
wireLetters($('acct'), () => renderAcct());
/**
 * A request on a name hold (2.18.0, "Names being checked"): gold, not red (a grieving family should not feel accused, and the
 * robot may have misread). The four steps with Received done and Checked held (!), what the rule is in one sentence, both names
 * side by side so the family can spot a wrong file themselves, what happens now, and a WhatsApp button with a ready first message
 * (waRequest points it). The server sends the names for this member's own request only (rules.memberRequestView).
 */
const twoNames = (r) => `<div class="namecmp"><p><small>${esc(t('On your family list'))}</small><b>${esc(nameCase(r.listName))}</b></p><p><small>${esc(t('On the certificate (as we read it)'))}</small><b>${esc(r.certName)}</b></p></div>`;
function heldCard(r) {
  return `<h2>${esc(t('The names do not match yet'))}</h2><p>${esc(t('We are checking the names on the death certificate. They must match your family list: the same surname and at least one first name.'))}</p>
    ${r.listName || r.certName ? twoNames(r) : ''}
    <p><b>${esc(t('What happens now?'))}</b> ${esc(t('An admin will phone you soon. If a wrong or unclear file was sent, tell the admin and send the right certificate on WhatsApp.'))}</p>`;
}
/**
 * A request not accepted because the names did not match (2.17.0, the owner's wording): what is on the list and on the
 * certificate, what differs, why, and what the member can do, with a WhatsApp button to the admins (waRequest points it).
 */
const DIFF = { surname: 'The surname is different.', first: 'None of the first names are the same.', both: 'The surname and the first names are different.' };
function nameMismatchHtml(r) {
  const p = (x) => `<p>${esc(x)}</p>`;
  return `<h2>${esc(t('We could not approve this request'))}</h2>${p(t('We are sorry for your loss.'))}
    ${p(t('Request {no} could not be accepted because the name on the death certificate is not the same as the name on your family list.', { no: r.no }))}
    ${twoNames(r)}${p(t(DIFF[r.diff] || DIFF.both))}
    ${p(t('All members agreed that names must match before support is given. This keeps support safe for every family.'))}
    <h3>${esc(t('What can I do?'))}</h3>
    <ul><li>${esc(t('If the wrong file was sent, report the death again with the right certificate.'))}</li><li>${esc(t('If you think we made a mistake, WhatsApp an admin.'))}</li></ul>
    ${p(t('The name on your list cannot be changed for this request.'))}`;
}
/**
 * 2.94.0, a request not approved because support was on hold on the day of the death, or in the 72-hour gap after (the owner,
 * 26 Dec 2026: the family sees it only after the rejection, a clear notice and the dates). Navy, not red: a grieving family is not
 * accused. The server sends the hold for this member's own request only, and only when it was the reason (rules.memberRequestView);
 * the days are worked out here each time the page opens (holdline.js, the server's own rule), so "still on hold" is as of today.
 */
const holdOf = (r) => holdDays({ since: msOf(r.hold.since), until: msOf(r.hold.until), again: msOf(r.hold.again) }, r.died, Date.now());
const holdWhy = (r) => ((holdOf(r) || {}).state === 'gap' ? t('The death was in the 72-hour gap after the hold. Your family’s support was not back yet.') : t('Your family’s support was on hold on the day of the death.'));
function holdStopHtml(r) {
  const l = holdOf(r), p = (x) => `<p>${esc(x)}</p>`;
  const long = (v) => shortDay(v).replace(/(\d) (?=\D)/, '$1\u00a0'), day = (v) => long(v).replace(/^[^,]*, /, ''), short = (v) => day(v).replace(/ \d{4}$/, ''); // "Sun, 20 Dec", "20 Dec", and never a year on the line; the day and its month stay together
  let line = '';
  if (l) {
    const death = day(r.died), from = day(l.from), until = day(l.ended), rows = [{ kind: 'hold', name: t('Support on hold'), text: l.still ? t('since {date}, still on hold', { date: from }) : t('{from} to {until}', { from, until }) }];
    if (!l.still) {
      rows.push({ kind: 'gap', name: t('The 72-hour gap'), text: t('until the end of {date}', { date: day(l.last) }) });
      // On hold again before support was back (rare): that hold may have ended since, so only the day it began.
      rows.push(l.next.kind === 'again' ? { kind: 'again', name: t('Support on hold'), text: t('again from {date}', { date: long(l.next.day) }) } : { kind: 'back', name: t('Support back'), text: t('from {date}', { date: long(l.next.day) }) });
    }
    const label = l.still ? t('Timeline: the death on {death} was during the hold, which started on {from} and is still on.', { death, from })
      : l.state === 'gap' && l.next.kind === 'back' ? t('Timeline: the death on {death} was in the 72-hour gap, after the hold ended on {until} and before support was back on {back}.', { death, until, back: day(l.next.day) })
        : l.state === 'gap' ? holdWhy(r) : t('Timeline: the death on {death} was during the hold, which was from {from} to {until}.', { death, from, until });
    line = holdLineHtml(l, { label, death: t('Death, {date}', { date: short(r.died) }), tick: short, rows }, esc);
  }
  return `<p class="hint">${esc(t('We are sorry for your loss.'))}</p>
    <section class="hbox"><h3>${icon('mark')}<span>${esc(t('We could not approve this request'))}</span></h3><div class="hbin">${p(holdWhy(r))}${p(t('The hold started because a contribution had not been paid.'))}${l && l.still ? p(t('Support is still on hold today.')) : ''}${line}</div></section>
    <p class="hint"><b>${esc(t('What happens now?'))}</b> ${esc(t('An admin will contact you.'))} ${esc(t('If you think we made a mistake, WhatsApp an admin.'))}</p>`;
}
/** The chosen person as kept on the family list (for the waiting period), or null for the main member. */
const repPerson = (w) => (!w ? null : w.value === 'main' ? { id: 'main', role: 'Main member', name: `${ME.name} ${ME.surname}` } : (ME.family || []).find((p) => p.id === w.value) || null);
$('rep-next1').onclick = () => {
  const w = repWho();
  if (!w) return fail('e-rep1', new Error(t('Please choose the person who passed away.')));
  // 2.21.0: a person still in the waiting period today: any death so far is before the day they are supported from. Said here,
  // before anything is uploaded.
  // Waiting because the member came back: a death before they left can still be reported, so the date decides (repWaitCheck).
  const who = repPerson(w), back = awayOn(ME, today()) || (isMain(who) ? mainEntry(ME).rejoined : waitFor(who, SOC).back);
  const why = back ? '' : waitWhy(who, today());
  if (why) return fail('e-rep1', new Error(why));
  repReporter(w.value === 'main');
  paintNameCheck(w);
  repGo(2);
};
/**
 * Step 2, before the upload (2.18.0): the name on the family list, large, with the surname in capitals as on a certificate, and the
 * name check's two rules as a checklist (the rule itself is the server's, names.js). The main member's own name is split as it is
 * kept (name, surname); a name on the list is split as the name check splits it (the last word, with van, der, du before it).
 */
function paintNameCheck(w) {
  // 2.55.14: the tick and the certificate stay when the same person is chosen again (Back, then Next); another person starts again.
  if (NC_FOR !== w.value) { $('rep-namesok').checked = false; clearPick('rep'); NC_FOR = w.value; }
  const p = w.value === 'main' ? { first: ME.name, surname: ME.surname } : listNameParts(w.dataset.name);
  const surname = String(p.surname || '').trim().toUpperCase();
  const firsts = String(p.first || '').trim().split(/\s+/).filter((x) => x.replace(/[^A-Za-z\u00C0-\u024F]/g, '').length > 1);
  const names = firsts.length > 1 ? `${firsts.slice(0, -1).join(', ')} ${t('or')} ${firsts[firsts.length - 1]}` : firsts[0] || '';
  $('rep-ncname').textContent = [String(p.first || '').trim(), surname].filter(Boolean).join(' ');
  $('rep-ncrules').innerHTML = [t('Surname on the certificate: {surname}, exactly', { surname }), names ? t('And at least one first name: {names}', { names }) : '']
    .filter(Boolean).map((x) => `<li class="yes">${esc(x)}</li>`).join('');
}
/** "I checked: the names on the certificate are the same" is needed before the certificate is added (2.18.0). */
function namesTicked() {
  if ($('rep-namesok').checked) return true;
  fail('e-rep2', new Error(t('Please check the names first, and tick the box.')));
  $('rep-namesok').focus();
  return false;
}
$('rep-namesok').onchange = () => { if ($('rep-namesok').checked) $('e-rep2').textContent = ''; };
/** A date of death in the waiting period: said as soon as the date is chosen, above the certificate (2.21.0). */
function repWaitCheck() {
  const why = dodValue() ? waitWhy(repPerson(repWho()), dodValue()) : '';
  $('rep-wait').textContent = why; $('rep-wait').classList.toggle('hide', !why);
  return !why;
}
$('rep-next2').onclick = () => {
  if (!dodValue()) return fail('e-rep2', new Error(t('Please choose the date of death.')));
  if (!repWaitCheck()) return;
  if (!namesTicked()) return;
  if (!PICK.rep) return fail('e-rep2', new Error(t('Please add a photo or PDF.')));
  repGo(3);
};
$('b-report').onclick = sends(async () => {
  $('e-report').textContent = '';
  const say = (e) => fail('e-report', e), bp = await sender(say); if (!bp) return;
  try {
    const w = repWho(), dod = dodValue();
    if (!w) { repGo(1); return; }
    if (!dod) { repGo(2); return; }
    if (!$('rep-namesok').checked) { repGo(2); namesTicked(); return; }
    const file = await readFile('rep');
    const bankLetter = PICK.bank ? await readFile('bank') : undefined; // optional: a missing letter never stops the request
    if (!stillFor(bp)) return stopSend('not'); // never sent with another member's sign-in
    const form = { personId: w.value, dateOfDeath: dod, claimant: $('rep-name').value, claimantCell: $('rep-cell').value, consent: $('rep-ok').checked };
    const r = await run('submitRequest', { rid: sameRid('rep', [bp, form], PICK.rep, PICK.bank), ...form, file, ...(bankLetter ? { bankLetter } : {}) }, 'Sending your request…');
    if (!answered(bp)) return;
    delete SENT.rep; repForget(); // the next report starts empty
    done(t('We are sorry for your loss.'), t('Request {no} received', { no: r.requestNo }), t('For the late {who}. Membership: {bp}.', { who: nameCase(w.dataset.name), bp }),
      t('Our admins will check a few details and phone you. Please keep your request number.'), 'calm');
    ME = null; MYREQ = null; loadMe().catch(() => {}); // sent and said: read again when a page needs it
  } catch (e) { sendFailed(bp, e, say); }
});

/* Date of death: Today, Yesterday or another date (as in the old form). */
function dayIso(back) { return new Date(Date.now() + 2 * 36e5 - back * 864e5).toISOString().slice(0, 10); }
function dodValue() {
  const w = document.querySelector('input[name="rep-when"]:checked');
  return !w ? '' : w.value === 'today' ? dayIso(0) : w.value === 'yesterday' ? dayIso(1) : $('rep-dod').value;
}
function dodWords() {
  const v = dodValue(); return v ? shortDay(v) : '';
}
document.querySelectorAll('input[name="rep-when"]').forEach((r) => r.addEventListener('change', () => {
  $('rep-other').classList.toggle('hide', !(r.value === 'other' && r.checked));
  if (r.value === 'other') $('rep-dod').focus();
  $('rep-echo').textContent = dodWords();
  repWaitCheck();
}));
$('rep-dod').addEventListener('change', () => { $('rep-echo').textContent = dodWords(); repWaitCheck(); });

/**
 * Every payment, newest first, with the contributions paid from money paid ahead (dated when the credit was used), and 2.104.0: the Help to
 * finish given from it (gift). Those rows have no payment number, so none is ever the newest payment (newestPayment). Needs loadAcct.
 */
function historyList() {
  // The last time credit paid it: it can be paid again after an undo, and credit may pay only the rest after a part payment (2.22.4).
  const used = (id) => (ME.creditLog || []).filter((c) => c.amount < 0 && c.reason === `Used for ${id}`).pop();
  const day = (at) => (ms(at) ? new Date(ms(at)).toISOString().slice(0, 10) : '');
  const gifts = giftRows(ME.creditLog).map((g) => ({ no: g.no, amount: g.amount, ...(g.from ? { from: g.from } : {}), credit: true, gift: true, status: 'confirmed', receivedAt: g.at, paidOn: day(g.at) }));
  const fromCredit = Object.entries(ME.calls || {}).filter(([, v]) => v === 'credit').map(([id]) => {
    const u = used(id), at = u ? u.at : null;
    return { no: id, amount: u ? Math.abs(u.amount) : Number(SOC.levy || 0) - Number((ME.partBeforeCredit || {})[id] || 0), credit: true, status: 'confirmed', receivedAt: at, paidOn: day(at) };
  });
  return myAcct().payments.concat(fromCredit, gifts).sort((a, b) => ms(b.receivedAt) - ms(a.receivedAt));
}
/** What a payment was for, in words. */
/** Who a contribution was for ("Mavis N."), from what the page has read (memberux.js callPerson); '' when not known. */
const callWho = (id) => mask(callPerson(id, OWED, (myAcct() || {}).calls, (myAcct() || {}).allCalls));
/** 2.55.14: "the late Mavis N." for a contribution in a sentence; its number when the name is not known. */
const lateCall = (id) => (callWho(id) ? t('the late {name}', { name: callWho(id) }) : id);
let HELPED = []; // 2.105.0: the families this member's payments help ([{ no, call, person }]), read only when a payment has help on it
async function loadHelped(list) {
  const bp = ME.bp; HELPED = [];
  if (list.some((p) => p.boost || (p.helps || []).length)) try { const f = (await call('memberBoost', { op: 'families' })).families || []; if (stillFor(bp)) HELPED = f; } catch { /* no signal: the rows say it without the name */ }
}
/** 2.118.0: ... as it is now: without what was moved to another family since (movedTxt says it on the same row). */
const helpsNow = (p) => { const all = payHelps(p, HELPED), moves = helpMoves(ME.creditLog, p.no); return moves.length ? lessMoved(all, moves).filter((x, i) => x.amount > 0 || !all[i].amount) : all; };
/** 2.118.0: help an admin moved: "R5 of your help for the late Mavis N. now helps the family of the late Oupa T." (one full stop). x: { from, to, amount }. */
const movedTxt = (x) => (callWho(x.from) && callWho(x.to) ? t('R{amount} of your help for the late {from} now helps the family of the late {to}.', { amount: num(x.amount), from: callWho(x.from), to: callWho(x.to).replace(/\.$/, '') }) : t('R{n} of your help now helps another family.', { n: num(x.amount) }));
/** 2.105.0: each family a payment helps, with its amount: "R15 to help finish for the late Mavis N." and its number small after it. */
const helpsHtml = (p) => helpsNow(p).map(({ amount, call: id, person }) => { const name = mask(person); return esc(amount > 0 ? (name ? t('R{amount} to help finish for the late {name}', { amount: num(amount), name }) : t('R{n} to help finish', { n: num(amount) }))
  : name ? t('Help to finish for the late {name}', { name }) : t('Help to finish')) + codeTag(id); });
/**
 * What a payment was for, as HTML (2.55.14: a contribution is "For the late Mavis N." with its number small and grey after it,
 * memberux.js; before, only "L-0007").
 */
const forHtml = (p) => (p.items || []).map((n) => (n === 'REG' ? esc(t('Joining fee')) : /^ADV[1-6]$/.test(n) ? esc(t(n[3] > 1 ? '{n} contributions in advance' : '{n} contribution in advance', { n: n[3] }))
  : callWho(n) ? esc(t('For the late {name}', { name: callWho(n) })) + codeTag(n) : esc(n)))
  .concat(helpsHtml(p)).join(', ') || (p.boost || (p.helps || []).length ? esc(t('Help to finish')) : ''); // 2.62.0: helps (several families)
/** A payment that was not the exact amount: what is still to pay (a short payment; 2.55.6: not once it is paid), or the extra that
 * was kept as credit (it may be used since). */
function appliedTxt(p) {
  const a = p.status === 'confirmed' && p.applied; if (!a) return '';
  const since = (id) => (id === 'REG' ? (ME.regFee || {}).status === 'paid' : !!(ME.calls || {})[id]);
  const bits = Object.entries(a.short || {}).filter(([id, v]) => v > 0 && !since(id)).map(([, v]) => t('R{n} still to pay', { n: num(v) }));
  // 2.55.0: what went to help finish was kept as credit first and given at once: it is not credit the member still has.
  // 2.55.8: early help (marked by two admins) is kept for Help to finish, not as credit for contributions.
  const early = earlyKept(ME.creditLog, p.no, a.early), kept = Math.round((Number(a.credit || 0) - Number(a.boost || 0) - early) * 100) / 100;
  if (kept > 0) bits.push(t('R{n} was kept as credit', { n: num(kept) }));
  // 2.105.0: what went to help finish is said by forHtml, for each family (helpsHtml).
  // 2.104.0: early help that went to a family since: which one, on this row (memberux.js earlyGifts); only the rest is still kept.
  const went = early > 0 ? earlyGifts(ME.creditLog, p.no) : [], rest = Math.round((early - went.reduce((s, g) => s + g.amount, 0)) * 100) / 100;
  const moves = helpMoves(ME.creditLog, p.no); // 2.118.0
  for (const g of lessMoved(went, moves).filter((x) => x.amount > 0)) bits.push(callWho(g.no) ? t('R{amount} to help finish for the late {name}', { amount: num(g.amount), name: callWho(g.no) }) : t('R{n} to help finish', { n: num(g.amount) }));
  if (rest > 0) bits.push(t('R{n} kept for Help to finish', { n: num(rest) }));
  bits.push(...moves.map(movedTxt));
  return bits.length ? ' · ' + bits.join(' · ') : '';
}
const PAY_LABEL = { 'to-check': 'Being checked', confirmed: 'Confirmed', rejected: 'Not accepted', undone: 'Undone' };
/** Where a payment is, in words. */
const statusTxt = (p) => (p.credit ? t('Paid from money paid ahead') : p.status === 'to-check' && p.held ? t('Being checked with your other payment') : t(PAY_LABEL[p.status] || sc(p.status)));
/** One payment as a stacked row, not a table: a table squeezes the columns on a phone (and more so with large text). */
// boxed: the reason stands in the box above the list (notCounted), so the row does not say it again.
const payRow = (p, boxed = false) => `<div class="prow"><div class="pl">${p.gift ? `<b class="pgt">${esc(callWho(p.no) ? t('Help to finish for the late {name}', { name: callWho(p.no) }) : t('Help to finish'))}${codeTag(p.no)}</b>` : `<b>${esc(p.no)}</b>`}<b class="pamt">${esc(rand(p.amount))}</b></div>${p.gift ? (p.from ? `<div class="pfor">${esc(movedTxt({ from: p.from, to: p.no, amount: p.amount }))}</div>` : '') : `<div class="pfor">${p.credit ? (callWho(p.no) ? esc(t('For the late {name}', { name: callWho(p.no) })) + codeTag(p.no) : esc(t('Contribution {id}', { id: p.no }))) : forHtml(p)}${p.topUp ? (topUpTxt(p) ? `<br>${esc(topUpTxt(p))}` : '') : `${esc(appliedTxt(p))}${p.recordedBy ? ' · ' + esc(t('An admin recorded it for you')) : ''}${p.corrected ? ' · ' + esc(t('The amount was corrected to match the bank.')) : ''}${p.slipOf ? ' · ' + esc(t('Your slip {no} is linked to this payment.', { no: p.slipOf })) : ''}`}</div>`}<div class="pl"><span class="muted">${esc(shortDay(p.paidOn))}</span><span class="pst ${esc(p.status)}">${esc(statusTxt(p))}</span></div>${!boxed && ['rejected', 'undone'].includes(p.status) ? `<div class="muted">${esc(whyTxt(p))}</div>` : ''}</div>`;
/** A line under Paid ahead, in fixed words (the server sends no other, reads.js memberCreditLine). */
function creditTxt(reason) {
  const [, kind, id] = String(reason || '').match(/^(.*?):? ((?:L|P)-\d+)$/) || [];
  return kind === 'Used for' ? t('Used for contribution {id}', { id }) : kind === 'Paid ahead' ? t('Paid ahead: {id}', { id }) : kind === 'Undone' ? t('Payment {id} was undone', { id }) : kind === 'Corrected' ? t('Payment {id} was corrected', { id })
    : kind === 'Owed again' ? t('{id} is owed again', { id }) : kind === 'Stopped' ? t('{id} was stopped: paid ahead again', { id }) : kind === 'Help to finish' ? t('Help to finish: {id}', { id }) : kind === 'Help to finish given back' ? t('Help to finish given back: {id}', { id })
      : kind === 'Kept for Help to finish' ? t('Kept for Help to finish: {id}', { id }) : kind === 'Early help used' ? t('Early help used: {id}', { id }) : kind === 'Early help back' ? t('Early help back: {id}', { id })
      : reason === 'Given back after leaving' ? t('Given back after leaving') : reason === 'Taken off by an admin' ? t('Taken off by an admin') : t('Added by an admin');
}
/** 2.118.0: the move a line under Paid ahead is about ({ from, to, amount }), or undefined. */
const movedOf = (c) => helpMoves([c], (c && c.pay) || '')[0];
/** 2.104.0: a line under Paid ahead, as HTML: whose contribution it was for where the page knows the name, with its number small after it. */
function creditHtml(c) {
  if (movedOf(c)) return esc(movedTxt(movedOf(c)));
  const id = (/L-\d+$/.exec(c.reason) || [''])[0], name = id ? callWho(id) : '';
  if (!name) return esc(creditTxt(c.reason));
  return /^Help to finish: /.test(c.reason) ? esc(t('Help to finish for the late {name}', { name })) + codeTag(id)
    : /^Used for/.test(c.reason) ? esc(t('For the late {name}', { name })) + codeTag(id) : `${esc(creditTxt(c.reason))}<br><span class="muted">${esc(t('For the late {name}', { name }))}</span>`;
}
/** Being checked, or confirmed and not seen yet (2.122.2: once; it was 7 days). */
const freshNews = (p) => p.status === 'to-check' || (p.status === 'confirmed' && newsOn(`pay ${p.no}`, msOf(p.decidedAt), 'history'));
/**
 * 2.80.0: the newest payment as a bead screen: the green tick once it is confirmed (the first time it is seen, freshNews), the hourglass while it is being
 * checked. A payment not accepted or undone, an older one, and a grieving family's keep the card with its steps (trackCard).
 * 2.116.0: under the words, where it is as beads on a thread.
 */
function receiptCard(p) {
  const ok = p.status === 'confirmed', items = p.items || [];
  const name = items.length === 1 && /^L-/.test(items[0]) && !p.boost && !(p.helps || []).length ? callWho(items[0]) : '';
  const all = !items.length && helpsNow(p), only = all && all.length === 1 && all[0].amount === Number(p.amount); // 2.105.0: only help, for one family: the amount once
  const forLine = name ? esc(t('R{amount} for the late {name}', { amount: num(p.amount), name })) : only ? forHtml(p) : `${esc(rand(p.amount))} · ${forHtml(p)}`;
  const lines = ok ? [forLine + esc(appliedTxt(p)), esc(t('{no} · checked on {date}. Siyabonga.', { no: p.no, date: shortDay(msOf(p.decidedAt)) }))]
    : p.held ? [esc(t('Payment {no} (R{amount}) arrived. It looks like another payment of yours, so an admin is checking both. You do not need to send it again.', { no: p.no, amount: num(p.amount) }))]
      : [esc(t('R{amount} is waiting for an admin to check it.', { amount: num(p.amount) })), esc(t('You do not need to send it again.')), `<span class="muted">${esc(p.no)} · ${forHtml(p)}</span>`];
  return `<div class="receipt-bead bhero">${beadIcon(ok ? 'check' : 'hourglass', { big: true })}<h2>${esc(ok ? t('Payment confirmed') : t('Payment sent'))}</h2>${lines.map((x) => `<p>${x}</p>`).join('')}${payThread(p, false)}</div>`;
}
/* ---------- Every payment (Pay > Your payments): the newest with its steps (2.49.0, it was on Pay), then every one ---------- */
async function renderHistory() {
  const bp = ME.bp;
  $('hist-who').textContent = `${ME.bp} · ${mask(ME.name + ' ' + ME.surname)}`;
  $('hist-new').innerHTML = $('hist-list').innerHTML = ''; $('hist-credit').innerHTML = '';
  busy(true);
  try { if (!(await loadAcct())) return; await loadHelped(myAcct().payments); if (!stillFor(bp)) return; } catch (e) { if (stillFor(bp)) failBox($('hist-list'), e, renderHistory); return; } finally { busy(false); }
  const all = historyList(), newest = newestPayment(all), calm = !!newest && await grieving(), beads = newest && freshNews(newest) && !calm;
  if (!stillFor(bp)) return;
  $('hist-new').innerHTML = newest ? (beads ? receiptCard(newest) : trackCard(newest, calm)) : '';
  if ($('pn-wa')) waAdmin('pn-wa', t('Sawubona, I am writing about my payment {no}.', { no: newest.no }));
  $('hist-list').innerHTML = all.length
    ? `<div class="plist">${all.map((p) => payRow(p, p === newest && !beads)).join('')}</div>`
    : `<div class="empty"><span class="eic" aria-hidden="true"><svg class="i"><use href="#i-receipt"/></svg></span><p>${esc(t('No payments yet.'))}</p><button class="btn btn2" type="button" data-go="pay">${esc(t('Pay a contribution'))}</button></div>`;
  const cl = (ME.creditLog || []).filter((c) => !/^Help moved here: /.test(c.reason)).reverse(); // 2.118.0: moved help is one line, in words: no money came in or went out
  if (cl.length || Number(ME.credit) > 0) {
    $('hist-credit').innerHTML = `<h2 class="sech">${esc(t('Paid ahead: R{amount}', { amount: num(ME.credit || 0) }))}</h2><p class="hint">${esc(t('Money paid ahead pays your next contributions by itself.'))}</p>`
      + (cl.length ? `<div class="plist">${cl.map((c) => `<div class="prow"><div class="pl"><span>${creditHtml(c)}</span>${movedOf(c) ? '' : `<b class="pamt">${c.amount < 0 ? '−' : '+'}${esc(rand(Math.abs(c.amount)))}</b>`}</div><div class="muted">${esc(shortDay(c.at))}</div></div>`).join('')}</div>` : '');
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
  paintLookPicker(); paintOwnBeads();
}
/* Bigger writing: kept on this phone, for members who find the words small (ui.js, the same on the admin site). */
const bigText = bigWriting;
bigText();
$('me-big').onchange = () => bigText($('me-big').checked);
$('b-me-code').onclick = sends(async () => {
  $('e-me-code').textContent = ''; $('me-codeok').classList.add('hide');
  const old = $('me-oldcode').value.trim(), n1 = $('me-newcode').value.trim(), n2 = $('me-newcode2').value.trim();
  ['me-oldcode', 'me-newcode2'].forEach((id) => fieldError($(id), ''));
  if (!old) { fieldError($('me-oldcode'), t('Please type your current secret code.')); $('me-oldcode').focus(); return; }
  if (n1 !== n2) { fieldError($('me-newcode2'), t('The two new codes are not the same.')); $('me-newcode2').focus(); return; }
  const say = (e) => fail('e-me-code', e), bp = await sender(say); if (!bp) return;
  try {
    const r = await run('memberChangeCode', { oldCode: old, newCode: n1 }, 'Saving…');
    if (!pageOf(bp)) { homeLine(t('Your secret code was changed. Use the new one the next time you sign in.')); return; } // never signed in again by a late answer
    if (stillFor(bp)) member.set(r.token, r.trusted); // this phone stays signed in with the new code
    ['me-oldcode', 'me-newcode', 'me-newcode2'].forEach((id) => { $(id).value = ''; });
    $('me-codeok').textContent = t('Your secret code was changed. Use the new one the next time you sign in.'); $('me-codeok').classList.remove('hide');
  } catch (e) { sendFailed(bp, e, say); }
});
$('b-me-id').onclick = sends(async () => {
  $('e-me-id').textContent = ''; fieldError($('me-id'), '');
  const say = (e) => { fieldError($('me-id'), e.message || String(e)); $('me-id').focus(); }, bp = await sender(say); if (!bp) return;
  try {
    const r = await run('memberSetId', { idNumber: $('me-id').value }, 'Saving…');
    if (!answered(bp)) return;
    ME.idLast4 = r.last4; renderMe();
  } catch (e) { sendFailed(bp, e, say); }
});

/* The "received" screen after a payment or a support request. */
/**
 * look: 'joy', a payment that reached us and waits for a check (the bead hourglass, 2.80.0; no confetti, it is not confirmed yet); 'calm', after a death is reported and
 * for a grieving family: no green tick and nothing cheerful, the muted bead candle; 'kept' a payment only kept on this phone: no tick, no
 * number to write down, and Try now (2.97.0); '' the tick and nothing more (2.53.0).
 */
function done(h, box, what, next, look = '') {
  const joy = look === 'joy', calm = look === 'calm', kept = look === 'kept';
  ['ok-icon', 'ok-box', 'ok-next', 'ok-tip', 'ok-wa'].forEach((id) => $(id).classList.toggle('hide', kept)); $('ok-kept').classList.toggle('hide', !kept);
  $('ok-kept').querySelector('.kept-say').classList.add('hide');
  $('ok-h').dataset.why = kept && h === t(FAIL_WORDS.offline[1]) ? 'offline' : ''; // theme.css .offbar: said once
  $('ok-h').textContent = h; $('ok-box').textContent = box; $('ok-what').textContent = what; $('ok-next').textContent = next;
  $('ok-box').className = (calm ? 'msg note' : 'msg ok') + (kept ? ' hide' : '');
  const ic = $('ok-icon'); ic.classList.remove('go'); ic.querySelectorAll('.beadsvg').forEach((x) => x.remove());
  ic.classList.toggle('calm', calm); ic.classList.toggle('beaded', joy || !look);
  if (joy || calm) ic.insertAdjacentHTML('beforeend', beadIcon(joy ? 'hourglass' : 'candle-muted', { big: true }));
  else if (!look) ic.insertAdjacentHTML('beforeend', beadIcon('check', { big: true })); // 2.113.0: the tick is beads too
  void ic.offsetWidth; ic.classList.add('go');
  if (joy) try { navigator.vibrate && navigator.vibrate([40, 30, 80]); } catch { /* not supported */ }
  $('ok-wa').href = 'https://wa.me/?text=' + encodeURIComponent(`${SOCIETY_NAME || 'Busizwe Phuthuma'}: ${box}. ${what} ${t('Please keep this number.')}`);
  const back = doneBack();
  show('done');
  DONE_BACK = back; DONE_FOR = WHOSE; // 2.55.14: the phone's Back goes there (Home), not to the steps just sent
}

/* ---------- No sign-in needed ---------- */
/** 2.55.14: the first empty box of a form is named before the server is asked (it answered "could not match"). true when one was. */
function emptyBox(boxes) {
  const id = firstEmpty(boxes.map(([b]) => [b, $(b).value]));
  if (!id) return false;
  fieldError($(id), boxes.find(([b]) => b === id)[1]); $(id).focus();
  return true;
}
$('b-status').onclick = async () => {
  $('e-status').textContent = ''; $('st-out').classList.add('hide');
  if (emptyBox([['st-no', t('Please type the request number.')], ['st-cell', t('Please type your cellphone number.')]])) return;
  try {
    const r = await run('requestStatus', { sid: SID, no: $('st-no').value, cell: $('st-cell').value }, 'Checking…');
    $('st-out').innerHTML = `<p>${esc(t('Request {no} for {who}', { no: r.no, who: mask(r.person) }))}</p><p>${esc(t(r.status, { no: r.no }))}</p>`; $('st-out').classList.remove('hide');
  } catch (e) { fail('e-status', e); }
};
$('b-find').onclick = async () => {
  $('e-find').textContent = ''; $('fd-out').classList.add('hide');
  if (emptyBox([['fd-cell', t('Please type your cellphone number.')], ['fd-sur', t('Please type your surname.')]])) return;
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
  // 2.70.0: a button with its own words (Home's "Copy BP-0123") gets them back; the others say Copy again.
  const was = b.dataset.label || 'Copy';
  b.textContent = 'Copied'; b.classList.add('done'); $('pay-copy-help').textContent = 'Copied: ' + v;
  try { navigator.vibrate && navigator.vibrate(25); } catch { /* not supported */ }
  setTimeout(() => { b.textContent = was; b.classList.remove('done'); }, 1600);
});

/* Add to home screen. Android offers its own prompt; iPhones need the Share button. */
let DEFER = null;
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
// 2.33.0: closed once, the Home box stays closed (it came back after 30 days before); My details keeps the button.
const instClosed = () => { try { return !!localStorage.getItem('bp-inst-x'); } catch { return false; } };
const instShow = () => { if (!standalone() && !instClosed()) $('inst').classList.remove('hide'); };
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); DEFER = e; instShow(); });
if (/iphone|ipad|ipod/i.test(navigator.userAgent)) instShow();
$('inst-x').onclick = () => { $('inst').classList.add('hide'); try { localStorage.setItem('bp-inst-x', String(Date.now())); } catch { /* ignore */ } };
$('inst-go').onclick = async () => {
  if (DEFER) { DEFER.prompt(); await DEFER.userChoice.catch(() => {}); DEFER = null; $('inst').classList.add('hide'); return; }
  const h = $('inst-help'); h.textContent = /iphone|ipad|ipod/i.test(navigator.userAgent) ? t('On an iPhone: tap the Share button in Safari, then “Add to Home Screen”.') : t('In Chrome: tap the menu (three dots, top right), then “Add to Home screen” or “Install app”.'); h.classList.remove('hide');
};
window.addEventListener('appinstalled', () => { ['inst', 'me-inst', 'me-inst-help'].forEach((id) => $(id).classList.add('hide')); });
// Always offered in My details until the app is on the home screen (the browser does not always offer it, and never on an iPhone).
// 2.33.0: the signed-out "Other help" tile is gone; the Home box shows until it is closed once.
if (!standalone()) $('me-inst').classList.remove('hide');
$('me-inst').onclick = async () => {
  if (DEFER) { DEFER.prompt(); await DEFER.userChoice.catch(() => {}); DEFER = null; return; }
  const h = $('me-inst-help');
  h.textContent = /iphone|ipad|ipod/i.test(navigator.userAgent) ? t('On an iPhone: tap the Share button in Safari, then “Add to Home Screen”.') : t('In Chrome: tap the menu (three dots, top right), then “Add to Home screen” or “Install app”.');
  h.classList.remove('hide');
};
watchUpdate((use) => { const b = $('newver'); b.classList.remove('hide'); b.onclick = () => { b.disabled = true; use(); }; });

/** Home left open past midnight says "today" about a new day: it is read again when the page is looked at (the way back's day moves on). */
let HOME_DAY = today();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ME && myAcct() && HOME_DAY !== today() && !$('v-home').classList.contains('hide')) renderAcct(); });
/** 2.125.0: looked at again after the sign-in ended by itself, or another member signed in from another tab: Home, with nothing that was read for the one before. */
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && WHOSE && !member.viewing && member.bp !== WHOSE) leaveMember();
});
/* ---------- navigation ---------- */
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-go]'); if (!t) return;
  const v = t.getAttribute('data-go');
  // 2.99.0: the page already open, tapped in the menu: to its top, with what was typed kept.
  if (t.closest('#topnav') && v !== 'home' && !$('v-' + v).classList.contains('hide')) { window.scrollTo(0, 0); return; }
  if (v === 'pay') PAY_FIRST = t.hasAttribute('data-first'); // Home's "Pay R75 first"
  if (v === 'report') REP_WANT = t.getAttribute('data-rq') || ''; // 2.125.0: "See my request" opens that request, with Your Requests before it
  if (t.hasAttribute('data-back') && DEPTH > 0) { history.back(); return; }
  ASKED += 1; POPPING = false; // 2.95.1: a screen still loading for Back is left for this one
  if (t.hasAttribute('data-back')) { AT = [v]; try { history.replaceState({ v, d: 0, at: AT }, '', location.href); } catch (e) { /* ignore */ } } // no step before it: in its place
  if (v === 'mine') needMember('home').catch((e) => alertBox(e));
  else if (MEMBER_ONLY.includes(v)) needMember(v).catch((e) => alertBox(e, v));
  else if (v === 'newcode') { $('nc-bp').value = $('in-bp').value; $('nc-cell').value = $('in-cell').value; $('e-newcode').textContent = ''; $('nc-done').classList.add('hide'); $('b-newcode').classList.remove('hide'); show(v); }
  else show(v);
});
/**
 * A page that could not open (v: which one): Home, with the calm card and Try again, which opens that page (2.97.0; before, a red box
 * that went away after 6 seconds); also when Back could not open it (it went to Home with no reason). When the account itself is not loaded, Home's own card says why (acctRetry), so it is said once.
 */
function alertBox(e, v = 'home') {
  show('home');
  if (member.token && !ME) return;
  let box = $('tilefail');
  if (!box) { box = document.createElement('div'); box.id = 'tilefail'; $('v-home').prepend(box); }
  failBox(box, e, () => { box.innerHTML = ''; needMember(v).catch((x) => alertBox(x, v)); });
}
loadSociety().catch(() => {});
renderAcct().then(outboxSend); // 2.55.6: a payment saved without signal goes when the app is opened again

/* An invite link carries only the BP number (/?bp=0101): fill it in, show the sign-in screen, and take it out of the address bar. */
/** The link's sign-in: the last-4-digits screen with the one-time link (k), else the sign-in screen with the BP number filled in. */
function openInvite(bp, k) {
  if (k) { LINK = { bp, k }; $('lk-bp').textContent = bp; $('in-bp').value = bp; keptMode(false); show('link'); return; }
  keptMode(false); $('in-bp').value = bp; $('in-cell').value = ''; $('in-keep').checked = false; needMember('home').catch((e) => alertBox(e));
}
/**
 * 2.22.5: an invite link opened on a phone that is already signed in is no longer ignored. A saved sign-in that cannot be used is
 * signed out (meState) and the link opens as on any phone; the link's own member opens Home as before; another member's working
 * sign-in asks which one to use (saved.js linkPlan).
 */
async function inviteWhenSignedIn(bp, k) {
  const as = member.bp, plan = linkPlan({ link: bp, k, signedAs: as, state: await meState() });
  if (plan === 'link' || plan === 'signin') openInvite(bp, k);
  else if (plan === 'ask') askOther(as, bp, k);
}
/** "This phone is signed in as BP-0101. The link is for BP-0102." with Sign out and use BP-0102 / Stay as BP-0101. */
function askOther(as, bp, k) {
  const box = $('otherbp');
  box.innerHTML = `<p>${esc(t('This phone is signed in as {bp}. The link is for {link}.', { bp: as, link: bp }))}</p>`
    + `<button class="btn" type="button" id="ob-out">${esc(t('Sign out and use {link}', { link: bp }))}</button>`
    + `<button class="btn btn2" type="button" id="ob-stay">${esc(t('Stay as {bp}', { bp: as }))}</button>`;
  $('ob-out').onclick = () => { dropSignIn(); renderAcct(); openInvite(bp, k); };
  $('ob-stay').onclick = () => box.classList.add('hide');
  box.classList.remove('hide');
  if (!$('v-home').classList.contains('hide')) box.scrollIntoView({ block: 'center' });
}
try {
  const params = new URLSearchParams(location.search), q = params.get('bp');
  if (q !== null) {
    const n = q.replace(/\D/g, '').slice(0, 6), k0 = String(params.get('k') || ''), k = /^[a-z0-9]{10,40}$/.test(k0) ? k0 : '';
    const bp = 'BP-' + n.padStart(4, '0');
    if (n && !member.token) openInvite(bp, k);
    else if (n && !member.viewing) inviteWhenSignedIn(bp, k).catch(() => {}); // a super admin viewing a member: the link is left alone, as before
    params.delete('bp'); params.delete('k'); const rest = params.toString();
    history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
  }
} catch { /* the address is left as it is */ }

/**
 * 2.97.0: what a link's page is about. No signal, or a fault on our side: the calm card, and Try again asks once more. Anything the
 * server says itself (the link has ended) is told by bad, as before; then there is nothing to show (null).
 */
async function infoOf(fn, data, boxId, bad) {
  for (;;) {
    try { const o = await run(fn, data); $(boxId).innerHTML = ''; return o; } catch (e) {
      if (['said', 'out'].includes(failKind(e))) { $(boxId).innerHTML = ''; bad(e); return null; }
      await new Promise((ok) => { failBox($(boxId), e, ok); });
    }
  }
}

/* 2.52.0: a buddy opens a member's link (?buddy=…). No sign-in, whoever is signed in on this phone; the link leaves the address bar. */
(async () => {
  let token = '';
  try {
    const params = new URLSearchParams(location.search); token = params.get('buddy') || ''; if (!token) return;
    params.delete('buddy'); const rest = params.toString();
    history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
  } catch { return; }
  const bad = (e) => { fail('e-bud', e); $('e-bud').classList.remove('hide'); };
  await LANG_READY; // 2.55.14: the page's sentences are made in the language chosen on this phone
  show('buddy');
  const o = await infoOf('buddyInfo', { sid: SID, token }, 'bud-fail', bad); if (!o) return;
    // 2.74.0: a member not on hold yet (late: false) is helped with what they owe; "late" and "support is back" are only for a hold.
    $('bud-who').textContent = o.amount > 0 && o.late === false ? t('{name} asked you to help with R{amount}.', { name: o.name, amount: num(o.amount) })
    : o.amount > 0 ? t('{name} asked you to help. R{amount} is late.', { name: o.name, amount: num(o.amount) }) + (o.amount > o.levy ? ' ' + t('Support is back only when all of it is paid. A smaller amount also helps.') : '')
    : t('Nothing is late for {name} any more. Thank you!', { name: o.name });
  $('bud-body').classList.remove('hide');
  if (!(o.amount > 0)) { [...$('bud-body').children].forEach((x) => { if (x.id !== 'bud-who') x.classList.add('hide'); }); return; }
  $('bud-bank').innerHTML = `<div class="refbig"><span>${esc(t('Payment reference'))}</span><b>${esc(o.bp)}</b><button class="cpy" type="button" data-copy="${esc(o.bp)}" aria-label="Copy the reference">Copy</button></div>` + bankLines(o.bank);
  $('bud-amt').value = o.amount; $('bud-date').value = $('bud-date').max = today();
  const id = rid();
  $('bud-go').onclick = async () => {
    $('e-bud').classList.add('hide');
    try {
      const file = await readFile('bud');
      const r = await run('buddyPay', { sid: SID, token, rid: id, from: $('bud-from').value, amount: readAmount($('bud-amt').value), paidOn: $('bud-date').value, file }, 'Sending…');
      $('bud-body').classList.add('hide'); $('bud-ok').classList.remove('hide');
      $('bud-ok').textContent = t('Thank you for helping {name}. We have your proof ({no}). An admin will check it.', { name: o.name, no: r.payNo });
    } catch (e) { bad(e); }
  };
})();

/*
 * 2.81.0 (the owner, 24 Dec 2026): a member opens their own pay link (?pay=…), sent by an admin on WhatsApp (the server's paylink.js).
 * No sign-in and nothing to type but the proof: first name, what they owe, the bank details with their BP number as the reference.
 * The link leaves the address bar at once and the page sends no referrer, so it is not passed on; the browser may still keep the
 * visit in its own history (and WhatsApp keeps the message), so it works 14 days and one proof only. Whoever
 * is signed in on this phone stays signed in: the page changes nothing else. "I will pay on" and "I need help" are WhatsApp messages
 * to the society's help number, which the member sends themselves; the page saves nothing for them.
 */
(async () => {
  let token = '';
  try {
    const params = new URLSearchParams(location.search); token = params.get('pay') || ''; if (!token) return;
    params.delete('pay'); const rest = params.toString();
    history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
  } catch { return; }
  const bad = (e) => { fail('e-pl', e); $('e-pl').classList.remove('hide'); };
  await LANG_READY;
  show('paylink');
  const o = await infoOf('payLinkInfo', { sid: SID, token }, 'pl-fail', bad); if (!o) return;
  $('pl-who').textContent = o.amount > 0 ? t('Sawubona {name}. You owe R{amount}.', { name: o.name, amount: num(o.amount) }) : t('Sawubona {name}. Nothing to pay right now. Thank you!', { name: o.name });
  $('pl-body').classList.remove('hide');
  if (!(o.amount > 0)) { [...$('pl-body').children].forEach((x) => { if (x.id !== 'pl-who') x.classList.add('hide'); }); return; }
  $('pl-keep').textContent = t('This page is only for you. Please do not share the link. It works until {date}, for one proof.', { date: shortDay(o.until) });
  $('pl-bank').innerHTML = `<div class="refbig"><span>${esc(t('Payment reference'))}</span><b>${esc(o.bp)}</b><button class="cpy" type="button" data-copy="${esc(o.bp)}" aria-label="Copy the reference">Copy</button></div>` + bankLines(o.bank);
  $('pl-amt').value = o.amount; $('pl-date').value = $('pl-date').max = today();
  // "I will pay on…" (at most 14 days away, as "I am staying") and "I need help": only when the society has a help number.
  const day = $('pl-day'), dayWa = $('pl-daywa');
  day.min = today(); day.max = new Date(Date.now() + 2 * 36e5 + 14 * 864e5).toISOString().slice(0, 10);
  waAdmin('pl-helpwa', t('Sawubona. This is {name}, {bp}. I need help to pay.', { name: o.name, bp: o.bp })).then((on) => {
    $('pl-later').classList.toggle('hide', !on);
    const point = () => waAdmin('pl-daywa', t('Sawubona. This is {name}, {bp}. I will pay R{amount} on {date}.', { name: o.name, bp: o.bp, amount: num(o.amount), date: shortDay(day.value) }));
    day.onchange = () => { fieldError(day, ''); point(); };
    dayWa.onclick = (ev) => { if (!day.value) { ev.preventDefault(); fieldError(day, t('Please choose a day.')); } };
  });
  const id = rid();
  $('pl-go').onclick = async () => {
    $('e-pl').classList.add('hide');
    try {
      const file = await readFile('pl');
      const r = await run('payLinkPay', { sid: SID, token, rid: id, amount: readAmount($('pl-amt').value), paidOn: $('pl-date').value, file }, 'Sending…');
      $('pl-body').classList.add('hide'); $('pl-ok').classList.remove('hide');
      $('pl-ok').textContent = t('Thank you, {name}. We have your proof ({no}). An admin will check it.', { name: o.name, no: r.payNo });
    } catch (e) { bad(e); }
  };
})();

/*
 * 2.122.0, the join link: /join (short enough to type from a video; firebase.json opens this page there) or /?go=join opens the Join
 * form straight away. Someone signed in on this phone stays on their own Home. The address is cleaned as for the other links.
 */
(async () => {
  try {
    const params = new URLSearchParams(location.search), path = location.pathname.replace(JOIN_PATH, '/');
    if (params.get('go') !== 'join' && path === location.pathname) return;
    params.delete('go'); const rest = params.toString();
    history.replaceState(history.state, '', path + (rest ? '?' + rest : '') + location.hash);
    if (member.token || member.viewing) return;
    const mine = ASKED;
    await LANG_READY;
    if (mine === ASKED && !$('v-home').classList.contains('hide')) show('join'); // not over a page opened meanwhile
  } catch { /* stay on the start page */ }
})();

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

/* 2.95.1: a refresh opens the same screen again (AGAIN), when the address did not ask for another one meanwhile. */
if (AGAIN && (history.state || {}).v === AGAIN) {
  if (AGAIN === 'done') history.go(doneBack() - DEPTH); // popstate opens it
  else if (['pay', 'report'].includes(AGAIN) && !history.state.rq && firstStep() < DEPTH) history.go(firstStep() - DEPTH); // popstate opens it at its first step
  else if (MEMBER_ONLY.includes(AGAIN)) needMember(AGAIN).catch((e) => alertBox(e));
  else show(AGAIN);
}

{ const c = document.querySelector('.copy'); if (c) c.append(` Version ${VERSION}`); }


// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin site. Reads and changes all go through the society's server, which checks the admin's
// role on every request (limited admins never see money) and logs every change.
// This file starts the site: sign-in, More, the Back button and the one click handler. Signing in opens To do (2.10.0: Home is
// gone). The screens live in the files it imports (state, shell, todo, todoitems, members, moneycheck, calls, more, pictures);
// where each job lives, and the old screen names that open it, are in adminnav.js.
import { call, admin, isLocal, VERSION, trackView, db, doc, getDoc } from './backend.js';
import { SOCIETY_NAME } from './config.js';
import { setSocietyLook, setSocietyLoader, icon, bigWriting, watchUpdate, fieldError, failKind } from './ui.js';
import { esc, fmtDate, R } from './format.js';
import { bandSvg } from './beads.js';
import { S, $, sp, full, superAdmin } from './state.js';
import { societyView } from './super.js';
import { view, busy, run, loadTodo, toast, stillHere, samsungNet, chromeLink, twoStep, pageCheck, readFailed } from './shell.js';
import { todoView, toPayView, reopenRequests, phoneClaim, selPay, decidePay, decideApp, rejectedSeen, openFold, openPay, loadFinished, doUndo, flushUndo, updateTitle, payShow, payChanged, listMoved } from './todo.js';
import { copiesGo, copyDismiss } from './copies.js';
import { seenDecide } from './nightcheck.js';
import { payNow, payAsSeen, payGone, openFile, decideCredit, decideCell, decideFix, sendCode, dismissCode, zoomToggle, closeLightbox, dblUndo, dblReject, dblKeep, dblLink, dblProof, takeOver, superConfirm, bossConfirm, payoutAct, readProofFor, askSure, fileForUpload, nameHoldAct, phonedDone, phoneCall, familyWa, openReplace, replaceCert, robotAsk, loadHist, payKind, askClaude } from './todoitems.js';
import { takeShared, quickView, findView, memberView, endQueue } from './members.js';
import { callsView, logView, addView, adminsView } from './calls.js';
import { ledgerView, pinView, popiaStatsView, howView } from './more.js';
import { forMembersView, openPart } from './formembers.js'; // 2.91.2: Society settings for every admin (the notice, the help number)
import { notSamePerson, notDuplicate, removeListed, mergeTwice } from './alerts.js';
import { moved, todoTab } from './adminnav.js';
import { idChecks } from './deathform.js';
import { reasonEl } from './reasons.js';
import { clearPops } from './popup.js';
import { SHEETS, watchSheets, cancelSheet, goneWords } from './sheet.js'; // 2.56.1: Back closes an open bottom sheet
import { keyOf, pageName, kept } from './backnav.js';
import { placeOf } from './keepplace.js';
import { payersView } from './payers.js';
// 2.67.0: screens most admins open rarely load the first time they are opened, so there is less to download before the sign-in
// page shows (Bank check and Bank vs app, Fix the money, the pictures, This week, App health). They are still kept for offline use (sw.js).
// A file that does not load is left as a problem of its own (Promise.reject), whatever the caller does with it (Back ignores
// errors): backend.js shows the usual message and reports it to Errors and slow calls as a page file that did not load.
const later = (file, name) => (...a) => import(file).then((m) => m[name](...a), (e) => { Promise.reject(e); });
const bankGapView = later('./bankgap.js', 'bankGapView'); // 2.56.0; 2.90.0: Bank and fixes, This statement (and the old bank statement check)
const cashView = later('./cashbatch.js', 'cashView'); // 2.90.0: Cash paid in together
const joinFeesView = later('./joinfees.js', 'joinFeesView'); // 2.101.0: Joining fees groups
const refTipView = later('./reftip.js', 'refTipView'); // 2.70.0, Reference reminders
const weekView = later('./week.js', 'weekView');
const healthView = later('./health.js', 'healthView'); // 2.91.2: App health (Errors and slow calls, Storage and backups, the owner's numbers)
const fixMoneyView = later('./fixmoney.js', 'fixMoneyView'); // 2.92.6: also the nightly checks and Other tools (adminnav.js moved)
const approvalsView = later('./approvals.js', 'approvalsView'); // 2.87.0: Approvals ('inbox': 'approvals' is To do's Family changes), at the top of To do (full admins)
const [lookView, deathNoticeView, progressView, boostProgressView, thanksView, closeCallView] = ['lookView', 'deathNoticeView', 'progressView', 'boostProgressView', 'thanksView', 'closeCallView'].map((n) => later('./pictures.js', n));

// Bigger writing, if this phone chose it (More, Colours and writing; 2.14.0, as on the member site).
bigWriting();

/* ---------- sign-in ---------- */
/**
 * 2.127.0: the name chosen and the "This is my own phone" tick, kept after a good PIN sign-in, so only the PIN is asked next time. Never the PIN.
 * Only for a phone ticked as the admin's own: on a shared phone the next admin could type their PIN under the name of the one before (wrong tries
 * lock that admin's PIN), and the phone would show who used it last. So signing in with no tick forgets both, and the next time it is not ticked.
 */
const OWN_KEY = 'admin-own';
function ownPhone(sid) { try { const k = JSON.parse(localStorage.getItem(OWN_KEY) || 'null'); return k && k.sid === sid && typeof k.name === 'string' ? k.name : ''; } catch { return ''; } }
function keepOwn(sid, name, own) { try { if (own) localStorage.setItem(OWN_KEY, JSON.stringify({ sid, name })); else localStorage.removeItem(OWN_KEY); } catch { /* private window: asked again next time */ } }
function loginView(msg) {
  clearPops(); // 2.96.0: signed out, so no message about a member stays on the screen
  S.nonav = true;
  AGAIN = null; KEEP.length = 0; // 2.95.1: whoever signs in next starts at To do, with nothing of the last page
  document.body.classList.remove('role-full');
  $('who').textContent = '';
  view(`<section class="lg">
    <div class="lghero"><img src="logo.jpg" alt=""><h1>Welcome back</h1></div>
    <div class="motto"><p class="motto1" lang="zu">Izandla Ziyagezana</p><p class="motto2">Hands wash each other</p>${bandSvg(32)}</div>
    <div class="msg err" id="lerr" role="alert">${esc(msg || '')}</div>
    <div class="card lgcard">
      <label for="lname">Your name</label><select id="lname"><option value="">Loading…</option></select>
      <label for="lpin">PIN</label><input id="lpin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8" placeholder="Your PIN">
      <label class="check"><input type="checkbox" id="ltrust"><span>This is my own phone<br><small class="muted">Stay signed in for 7 days</small></span></label>
      <button class="btn" id="lpingo" type="button">Sign in</button>
      <div class="lgor"><span>or</span></div>
      <button class="btn alt gbtn" id="lgo" type="button"><svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>Sign in with Google</button>
    </div>
    <p class="lgnote"><svg class="ic" width="16" height="16" aria-hidden="true"><use href="#i-check"/></svg> Only society admins can use this page. Every action is recorded with your name. On a shared phone, sign out when you finish.</p></section>`);
  const mine = ownPhone(S.sid);
  $('ltrust').checked = !!mine;
  admin.names(S.sid).then((names) => {
    $('lname').innerHTML = '<option value="">Choose your name</option>' + names.map((n) => `<option>${esc(n)}</option>`).join('');
    if (mine && names.includes(mine)) { $('lname').value = mine; $('lpin').focus(); } // a name that is gone from the list: nothing is chosen
  }, () => { $('lname').innerHTML = '<option value="">Could not load names. Use Google instead.</option>'; });
  const pinGo = async () => {
    $('lerr').textContent = '';
    if (!$('lname').value) { $('lerr').textContent = 'Choose your name.'; return; }
    busy(true, 'Signing in…');
    const sid = S.sid, name = $('lname').value, own = $('ltrust').checked; // read now: signing in draws the next page
    try { await admin.signInWithPin(sid, name, $('lpin').value, own); keepOwn(sid, name, own); }
    catch (e) { $('lerr').textContent = e.message; $('lpin').value = ''; }
    finally { busy(false); }
  };
  $('lpingo').onclick = pinGo;
  $('lpin').onkeydown = (ev) => { if (ev.key === 'Enter') pinGo(); };
  $('lgo').onclick = async () => {
    try {
      if (isLocal) { // local testing only: Google is not available offline
        const email = prompt('Test email (local testing only)', 'a@test.local');
        await admin.signInWithPassword(email, 'Test-only-password-1');
      } else admin.signInWithGoogle();
    } catch (e) { $('lerr').textContent = 'Sign-in did not finish. Please try again.'; }
  };
}
async function activate() {
  busy(true, 'Signing in…');
  try {
    // 2.53.0: the society is read at the same time (again only when this admin belongs to another one, or it was refused).
    const sid0 = S.sid, [r, soc0] = await Promise.all([call('adminActivate', {}), getDoc(doc(db, sp())).catch(() => null)]);
    const mine = r.societies.find((s) => s.sid === S.sid) || r.societies[0];
    if (!mine) { await admin.signOut(); return loginView('This account is not an admin. Ask the society owner to add you.'); }
    S.sid = mine.sid; S.societies = r.societies;
    S.me = { email: admin.session.email.toLowerCase(), name: mine.adminName || admin.session.email, role: mine.role, owner: mine.owner, popiaOk: mine.popiaOk, super: mine.super === true, bp: mine.bp || '', notMember: mine.notMember === true }; // 2.89.0: bp, notMember (alone.js)
    S.soc = ((mine.sid === sid0 && soc0) || await getDoc(doc(db, sp()))).data() || {};
    S.socAt = Date.now(); // To do does not read it again at once (alerts.js reloadSociety)
    setName(S.soc.name || SOCIETY_NAME || 'Society admin');
    setSocietyLook(S.soc.look); setSocietyLoader(S.soc.loader);
    $('who').textContent = S.me.name;
    document.body.classList.toggle('role-full', full());
    if (!S.me.popiaOk) return popiaView();
    // A slip shared from WhatsApp waits on this phone until it is used. Google sign-in comes back without "?share=1",
    // so look for a waiting slip after every sign-in, not only when the address says one was shared.
    const sharedNow = new URLSearchParams(location.search).get('share') === '1';
    if (sharedNow) history.replaceState(null, '', location.pathname);
    if (full()) {
      const got = await takeShared();
      S.shareMissed = sharedNow && !got; // opened from WhatsApp's Share, but the slip did not come through
      if (got || sharedNow) return openAs({ v: 'quick' });
    }
    start();
  } catch (e) { startFailed(e); } finally { busy(false); }
}
/**
 * 2.97.0: signed in, but the app could not start. No signal, or a fault on our side, is not the sign-in's fault: the calm card with Try
 * again, and the sign-in still one tap away. A sign-in that ended, or one the server refuses, shows the sign-in with why, as before.
 */
function startFailed(e) {
  if (['out', 'said'].includes(failKind(e))) return loginView(e.message);
  S.nonav = true;
  view('<section><h1>Welcome back</h1><div id="startfail"></div><button class="btn alt" type="button" id="startlogin">Sign in another way</button></section>');
  readFailed($('startfail'), e, activate, { sure: true });
  $('startlogin').onclick = () => loginView();
}
export function popiaView() {
  S.nonav = true;
  view(`<section><h1>Privacy and confidentiality</h1><div class="card">
    <p>Before you continue, please read this and accept it. You only do this once.</p>
    <p>• Members’ information (names, cellphone numbers, ID details, family lists, payment slips and death certificates) is private. Use it only to run ${esc(S.soc.name || 'the society')}.</p>
    <p>• Never share it outside the admin group. No screenshots, forwarding or showing it to friends or family. Do not post member details in WhatsApp groups.</p>
    <p>• Keep your PIN and your Google sign-in private. Never let someone else use your sign-in. Sign out on a shared phone.</p>
    <p>• Everything you do here is recorded with your name.</p>
    <p>• If information is lost or shared by mistake, or someone else knows your PIN, tell the other admins straight away and change your PIN.</p>
    <p>• When you stop being an admin, delete any member information you hold. Your access will be removed.</p>
    <label class="check"><input type="checkbox" id="pchk"><span>I have read this and I agree.</span></label>
    <div class="msg err" id="perr" role="alert"></div><button class="btn" id="pok" type="button">I accept and continue</button></div></section>`);
  $('pok').onclick = async () => {
    if (!$('pchk').checked) { $('perr').textContent = 'Please tick the box to show you agree.'; return; }
    try { await run('adminAcceptPopia', { agree: true }, 'Saving…'); S.me.popiaOk = true; start(); } catch (e) { $('perr').textContent = e.message; }
  };
}

/**
 * After signing in: To do, the first screen (2.10.0; Home and its warnings, numbers and tiles moved to To do, Find and Money).
 * 2.95.1: after a refresh, the page that was open (AGAIN), read again; Back from it still works.
 */
function start() {
  const st = AGAIN; AGAIN = null;
  if (!st) return openAs({ v: 'todo' });
  fresh(); at(st);
  const here = stillHere();
  // A page that could not be read again and drew nothing: To do.
  return Promise.resolve(openEntry(st)).catch(() => {}).then(() => { if (here() && S.drawn !== S.navN) openAs({ v: 'todo' }); });
}

/* ---------- More: the screens that are needed, but not every day, in groups (a bottom-bar button since 2.9.0) ---------- */
/**
 * Each item: [screen, label, who sees it]: 'all' admins, 'fin' full admins (money), 'super' super admins, 'owner' only, or
 * 'superOrOwner' (2.91.2: App health). A group
 * with nothing to show is left out. 2.10.0: Add a member is in Find, Listed twice in To do (Possible doubles), the Monthly report in
 * the Money ledger ("By month") and Bank deposits under the bank statement check in Money.
 * 2.32.0: This week (the summary, the admins' work and, for the owner, More numbers: was Insights) and Society settings (the
 * waiting period and extra time) are in Super admin; Payers is in To do > Confirm with one tap (2.34.0) and on each member's page.
 * 2.106.0: Confirm with one tap is a part of Approvals, not here. 2.47.0: Needs your approval is on To do; the tools used once in
 * a while (they were at the end of Fix the money) are in Super admin.
 * 2.91.2: 14 items became 11 (Member notice and Help number are in Society settings; App health is two pages and the owner's numbers).
 */
const MORE = [
  ['Help and records', [['how', 'How-to videos', 'all'], ['log', 'Activity log', 'all']]],
  ['My settings', [['pin', 'Change my PIN', 'all'], ['look', 'Colours and writing', 'all']]],
  // 2.91.2 (tidier screens): Society settings holds Member notice, Help number and Loading picture (each for the admins who could
  // change it before), so every admin opens it; This week has its four numbers.
  ['Society', [['society', 'Society settings', 'all'], ['thisweek', 'This week', 'fin']]],
  // 2.91.2: App health is Errors and slow calls, Storage and backups, and the owner's numbers that were on This week.
  // 2.92.6: Other tools is a fold at the end of Checks on all records (Money); the old name opens it there.
  ['Super admin', [['admins', 'Admins and PINs', 'owner'], ['popiastats', 'Privacy and rules', 'owner'], ['health', 'App health', 'superOrOwner']]],
];
const mayOpen = (who) => who === 'all' || (who === 'fin' && full()) || (who === 'owner' && S.me.owner) || (who === 'super' && superAdmin()) || (who === 'superOrOwner' && (superAdmin() || S.me.owner));
export function moreView() {
  const item = ([go, label]) => `<button type="button" data-go="${go}">${esc(label)}${go === 'society' && S.soc.notice ? ' <span class="badge">Notice on</span>' : ''}${icon('chev', 'i ich')}</button>`;
  const groups = MORE.map(([title, items]) => {
    const shown = items.filter(([, , who]) => mayOpen(who));
    const extra = title === 'My settings' ? `${S.societies.length > 1 ? `<button type="button" data-go="switchsoc"><span>Switch society<br><span class="muted">${esc(S.soc.name || S.sid)}</span></span>${icon('chev', 'i ich')}</button>` : ''}<button type="button" id="inst-adm" class="hide">Add this app to your home screen${icon('chev', 'i ich')}</button><p class="hint hide" id="inst-help"></p>${samsungNet() ? `<a href="${esc(chromeLink())}">Open Admin in Chrome${icon('chev', 'i ich')}</a>` : ''}` : '';
    return shown.length || extra ? `<h2 class="mg">${esc(title)}</h2><div class="menu">${shown.map(item).join('')}${extra}</div>` : '';
  }).join('');
  view(`<section><h1>More</h1>${groups}<p class="muted ver">Version ${esc(VERSION)}</p><button class="btn alt" id="out" type="button">Sign out</button></section>`);
  S.cur = 'more';
  $('out').onclick = () => admin.signOut();
  showInstall();
}

/*
 * Back: each screen an admin opens is a history entry, so the phone's Back button returns to the screen before it. 2.95.1: the Back
 * button at the top of a page does exactly the same (before, it opened a fixed page as a new entry, so it could go to the main screen,
 * and the phone's Back then went forward again). An entry: what it opens (backnav.js), d how many steps it is into the app, b the name
 * of the page before it (the button's words) and p that page's key.
 */
let DEPTH = 0, CUR = { v: 'todo' };
/** How each page before this one stood when it was left, by its number of steps (keepplace.js): in memory only. */
const KEEP = [];
/** After a refresh: the entry the browser kept (backnav.js kept); null after signing in. */
let AGAIN = kept(history.state);
const whoAmI = () => ({ owner: !!S.me.owner, full: full(), super: superAdmin() });
/** The search boxes, lists and tabs a page is given back with. Find's words and filter are given to it as it opens (navTo). */
const PLACE = { fields: ['lg-q', 'lg-bp', 'lg-a', 'lg-k', 'py-q', 'bg-st'], press: ['data-lv', 'data-bxview', 'data-bxdir'] };
/** This page is being left: how it stands. Not when it was still on its way (another page is then on screen). */
function leave() {
  KEEP[DEPTH] = S.drawn === S.navN ? { key: keyOf(CUR), q: $('fq') ? $('fq').value : '', filter: S.filter || '', page: S.keep ? S.keep() : null, ...placeOf($('app'), PLACE) } : null;
}
/** The page of this entry is the one open now. */
function at(st) { DEPTH = st.d || 0; CUR = { v: st.v, m: st.m, tab: st.tab, a: st.a }; S.backTo = DEPTH > 0 ? { name: st.b || '' } : null; }
/** A page opened by a tap: it starts as new, not as it was left the last time. */
function fresh() { S.navN = (S.navN || 0) + 1; S.was = null; }
function pushNav(st) {
  const same = keyOf(st) === keyOf(CUR);
  if (!same) leave();
  fresh();
  if (same) return;
  const to = { ...st, d: DEPTH + 1, b: pageName(CUR, whoAmI()), p: keyOf(CUR) };
  KEEP.length = to.d; at(to);
  try { SHEETS.push(to); } catch (e) { /* ignore */ }
}
/** Open a page in the place of this one: its history entry becomes that page's, so Back never returns to what was here. */
function openAs(st) {
  const s = history.state || {}, to = { ...st, d: s.d || 0, ...(s.d ? { b: s.b, p: s.p } : {}) };
  fresh(); at(to);
  try { history.replaceState(to, '', location.href); } catch (e) { /* ignore */ }
  return openEntry(to);
}
/**
 * 2.95.1: something was finished on its own page (a contribution closed, a family paid) and another page opens by itself. Back must not
 * return to the form that was sent: a step back when that page is the one before, else it takes this entry's place.
 */
export function doneTo(v, tab) {
  const st = { v, ...(tab ? { tab } : {}) };
  if (keyOf(st) === keyOf(CUR)) return navTo(v, tab);
  fresh();
  return SHEETS.settle(() => { if (DEPTH > 0 && (history.state || {}).p === keyOf(st)) history.back(); else openAs(st); });
}
/** One step back, as the phone's Back button. With no step in the app before this page (a link opened here): v opens in its place. */
export function stepBack(v, tab) { if (DEPTH > 0) { fresh(); history.back(); return undefined; } return doneTo(v, tab); }
/*
 * 2.126.0: one payment on a phone, and its history, are entries of Payments to Check: { v: 'todo', tab: 'payments', a: ['P-0452'] } and
 * a: ['P-0452', 'history'], so Back goes history, payment, list, and a refresh opens the same one. todo.js payShow draws them.
 */
const payEntry = (a) => ({ v: 'todo', tab: 'payments', ...(a.length ? { a } : {}) });
/** A tap opens a payment, or its history: a step further. */
/** The payment a button on Payments to Check belongs to: [its number, the amount on its card], from the card it stands on, not its place in the list. more: what goes between. */
function payAt(t, more = []) { const c = t.closest('[data-no]'), card = t.closest('.card.pay[data-no]'); return [c ? c.dataset.no : '', ...more, card ? card.dataset.amt : undefined]; }
function payOn(a) { pushNav(payEntry(a)); return payShow(a); }
/** Another payment (or the list) in the place of the one that is open: the arrows, and the next one after a decision. */
export function payHere(a, how) {
  return SHEETS.settle(() => {
    const s = history.state || {}, to = { ...payEntry(a), d: s.d || 0, ...(s.d ? { b: s.b, p: s.p } : {}) };
    fresh(); at(to);
    try { history.replaceState(to, '', location.href); } catch (e) { /* ignore */ }
    payShow(a, how);
  });
}
/** One payment of Payments to Check from a message ("Open P-0454"), wherever the admin is now. */
export function openPayment(no) {
  const one = openPay(no); // none on a laptop: there it is opened beside the list
  if (one.length && S.cur === 'todo' && S.tab === 'payments' && $('todolist')) return S.payOpen.length ? payHere(one) : payOn(one);
  pushNav({ v: 'todo', tab: 'payments', ...(one.length ? { a: one } : {}) });
  return navTo('todo', 'payments', one);
}
/** Back to the list, after the last payment: a step back when the list is before it, else in its place. */
export function payEnd() { return SHEETS.settle(() => { if (DEPTH > 0 && (history.state || {}).p === keyOf(payEntry([]))) { fresh(); history.back(); } else payHere([]); }); }
if (!AGAIN) try { history.replaceState({ v: 'todo', d: 0 }, '', location.href); } catch (e) { /* ignore */ }
try { history.scrollRestoration = 'manual'; } catch (e) { /* an old browser */ } // the pages are drawn late: keepplace.js scrolls
watchSheets();
/**
 * Open a screen by name. Old names (Home, the member lists, Listed twice, Bank deposits, the Monthly report, and the screens
 * taken away in 2.9.0) open the place where that job is now (moved() in adminnav.js), so old links and Back keep working.
 */
function navTo(name, tabIn, open = []) {
    endQueue(); // 2.72.2: "Remind N one after another" ends when another screen opens (its bar was shared by every screen)
    const to = moved(name, { owner: !!S.me.owner, full: full(), super: superAdmin() }), v = to.v, tab = 'tab' in to ? to.tab : tabIn;
    S.navOn = v; trackView(S.sid, 'a', v);
    // What needs a yes is on one page: Needs your approval and Confirm with one tap (and their old lists) open Approvals at that part.
    if (v === 'inbox' && tab) return approvalsView({ at: tab });
    const list = v === 'todo' && tab ? todoTab(tab, full()) : {};
    if (['second', 'confirm'].includes(list.tab)) { S.navOn = 'inbox'; return approvalsView({ at: to.at || list.at || list.tab, from: list.tab }); }
    if (v === 'todo') return todoView(tab, to.at, open);
    if (v === 'topay') return toPayView(); // 2.32.0: Families to pay, at the top of Money
    if (v === 'find') { if (S.was) S.filter = S.was.filter; else if (to.filter) S.filter = to.filter; return findView(S.was ? S.was.q : ''); } // 2.95.1: Back: the same words and filter
    if (v === 'calls') return callsView();
    if (v === 'quick') return quickView();
    if (v === 'log') return logView();
    if (v === 'health') return healthView(to.at || tab); // 2.91.2: errors, storage and backups, the owner's numbers (super admins and the owner)
    if (v === 'add') return addView();
    if (v === 'admins') return adminsView();
    if (v === 'fixmoney') return fixMoneyView(to.at || tab); // 2.41.0 (was Repair tools, 'tools': adminnav.js moved opens this); tab: the row to open
    if (v === 'inbox') return approvalsView(); // 2.87.0: everything Claude left for a person, in one place (full admins)
    if (v === 'ledger') return ledgerView(((S.was || {}).page || {}).shown, to.mode);
    if (v === 'bankgap') return bankGapView('', to.at || tab); // 2.56.0; tab: the section to open
    if (v === 'cash') return cashView(); // 2.90.0
    if (v === 'joinfees') return joinFeesView(); // 2.101.0
    if (v === 'reftip') return refTipView(); // 2.70.0
    if (v === 'switchsoc') { history.replaceState({ v: 'todo', d: 0 }, '', location.href); const o = S.societies.find((x) => x.sid !== S.sid); if (o) { try { sessionStorage.setItem('sid', o.sid); } catch (e) { /* ignore */ } location.reload(); } return; }
    if (v === 'pin') return pinView();
    if (v === 'popiastats') return popiaStatsView();
    // 2.32.0: the waiting period and extra time (super admins); 2.91.2: first, for every admin, what members see (formembers.js).
    if (v === 'society') { if (superAdmin()) societyView(); else forMembersView(); return openPart(to.at || tab); }
    if (v === 'how') return howView();
    if (v === 'more') return moreView();
    if (v === 'look') return lookView();
    if (v === 'thisweek') return weekView(); // 2.32.0: with Insights (old names week, errors, usage)
    if (v === 'payers') return payersView();
}
/** Opens the page of a history entry: Back, a refresh, or a page in the place of another. */
function openEntry(st) {
  if (st.m) { endQueue(); S.navOn = 'find'; trackView(S.sid, 'a', 'member'); return memberView(st.m); }
  if (st.v === 'picture') return pictureOf(st.a || []);
  if (st.v === 'close') return closeCallView((st.a || [])[0]);
  return navTo(st.v || 'todo', st.tab, st.a || []);
}
/** The request of a death notice picture, by its number: an open one, or a paid one (2.127.1: those are read apart, todo.js loadFinished). */
const noticeOf = (no) => ((S.todo && S.todo.requests) || []).find((r) => r.no === no) || (S.reqDone || []).find((r) => r.no === no && r.status === 'paid');
/** A picture to share, by its kind and number (2.95.1: before, coming back to one drew nothing). What it needs may have to be read first. */
async function pictureOf([kind, id, got]) {
  if (kind === 'prog') return progressView(id, Number(got) || 0);
  if (kind === 'thanks') return thanksView(id);
  if (kind === 'bprog') return boostProgressView(id);
  const here = stillHere();
  if (!noticeOf(id)) await Promise.all([loadTodo().catch(() => {}), loadFinished()]);
  if (!here()) return undefined;
  return noticeOf(id) ? deathNoticeView(noticeOf(id)) : stepBack('topay');
}
window.addEventListener('popstate', (e) => {
  if (!S.me || !signedInAs) return;
  // 2.56.1: with a bottom sheet open, Back closes it (as Cancel) and the page stays; the copy entry a closed sheet left is skipped.
  const sheet = SHEETS.pop();
  if (sheet === 'sheet') { cancelSheet(); return; }
  if (sheet === 'skip') return;
  const st = e.state || { v: 'todo', d: 0 };
  leave(); fresh(); at(st);
  const was = KEEP[DEPTH]; S.was = was && was.key === keyOf(CUR) ? was : null; // 2.95.1: as it was left (shell.js view, keepplace.js)
  // S.hop: Back between the payments' own pages draws them from what is read already (todo.js todoView).
  Promise.resolve().then(() => { S.hop = true; try { return openEntry(st); } finally { S.hop = false; } }).catch(() => {});
});

/* ---------- a top-up Claude proposed (2.84.0): open its bank line or slip on the To do card; the server keeps who opened them ---------- */
function openForTopUp(t) {
  return run('adminProposalOpen', { no: t.dataset.qtopen, what: t.dataset.what }, 'Opening…').then((r) => {
    if (r && (r.url || r.drive)) window.open(r.url || r.drive, '_blank', 'noopener');
    if (r && r.line) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = `Bank line ${r.line.d}: ${R(r.line.in)} in, balance ${R(r.line.bal)}. ${r.line.desc}`; t.after(p); }
    t.dataset.done = '1'; // 2.91.6: a drawn tick after its words (style.css), no longer a ✓ typed in
  }, (e) => toast(e));
}

/* ---------- one click handler for the whole site ---------- */
/** The buttons of To do's lists that go by the item's place in its list: none of them does anything once the list moved (todo.js listMoved). */
const PLACES = ['app', 'codesend', 'codeno', 'pp', 'pap', 'ppd', 'pcallrec', 'pstop', 'pfinish', 'pfinal', 'bletter', 'pbank', 'ppot', 'pboost', 'pback', 'reqrj', 'reqgo', 'req',
  'nhreject', 'nhconfirm', 'nhmisread', 'nhdisagree', 'fcall', 'phoned', 'fwa', 'rcopen', 'rcsave', 'notsame', 'merge'];
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('button,a'); if (!t) return;
  const d = t.dataset;
  const place = PLACES.find((k) => k in d); if (place && t.closest('#todolist, #todopre, #todopost') && listMoved(place, d[place])) return ev.preventDefault();
  // 2.95.1: Back is one step back, as the phone's button. With no step in the app (a link opened here) it opens the page it names.
  if (t.classList.contains('back')) return stepBack(d.go, d.tab);
  if (d.go === 'switchsoc') return navTo(d.go); // not a page: the site opens again
  if (d.go) {
    if (d.backto && DEPTH > 0 && (history.state || {}).p === keyOf({ v: d.go })) { history.back(); return undefined; } // "Back to To do" at a list's end
    if (d.open) openFold(d.open); // 2.56.1: "Open it in Families to pay" opens that request's row
    const one = d.openpay ? openPay(d.openpay) : []; // the quick wins (26 Dec 2026): Payments to Check opens at that payment
    pushNav({ v: d.go, tab: d.tab, ...(one.length ? { a: one } : {}) });
    return navTo(d.go, d.tab, one);
  }
  // 2.38.0: "Run the money check now" after a repair: open the checks and run it once (not again on Back). 2.92.6: Checks on all records.
  if (d.mcnow) { S.mcRunNow = true; pushNav({ v: 'fixmoney' }); return navTo('fixmoney'); }
  if (d.remind) { const [callId, bp] = d.remind.split('|'); run('adminMarkReminded', { callId, bp }, false).then(() => { t.innerHTML = `${icon('check')}Reminded`; t.classList.add('done'); }, () => {}); return; }
  if (d.bp) { pushNav({ m: d.bp }); return openEntry({ m: d.bp }); }
  // 2.126.0, Payments to Check on a phone: a row, the arrows, Payment History, and back to the list.
  if (d.payno) return payOn([d.payno]);
  if (d.paystep) return payHere([d.paystep], { step: t.getAttribute('aria-label') || '' });
  if (d.payhist) return payOn([d.payhist, 'history']);
  if (d.paylist) return payEnd();
  if (d.qtopen) return openForTopUp(t); // 2.84.0: a top-up Claude proposed, opened before it is confirmed
  if (d.askclaude) return askClaude(t); // 2.87.0: Ask Claude to fix this (a payment or a bank line)
  if (d.file) { phoneClaim(S.todo && (S.todo.payments || []).find((p) => p.file === d.file)); return openFile(d.file); }
  if (d.credit != null) return decideCredit(d.credit, d.ok === '1');
  if (d.cell != null) return decideCell(d.cell, d.ok === '1');
  if (d.fix != null) return decideFix(d.fix, d.ok === '1', t);
  if (d.codesend != null) return sendCode(Number(d.codesend));
  if (d.codeno != null) return dismissCode(Number(d.codeno));
  if (d.sel != null) return selPay(Number(d.sel), payAt(t)[0]);
  if (d.pay != null) return decidePay(...payAt(t, [d.d]));
  if (d.app != null) return decideApp(Number(d.app), d.ok === '1');
  if (d.rjseen) return rejectedSeen(d.rjseen);
  if (d.zoom) return zoomToggle();
  if (d.lbclose) return closeLightbox();
  if (d.undo) return doUndo();
  // 2.126.0: the two payment numbers and the amount on the card.
  if (d.dundo) return dblUndo(...d.dundo.split(':'), d.amt);
  if (d.dreject) return dblReject(...d.dreject.split(':'), d.amt);
  if (d.dlink) return dblLink(...d.dlink.split(':')); // 2.102.0
  if (d.dkeep) return dblKeep(...d.dkeep.split(':'), d.amt);
  if (d.cpygo) return copiesGo();
  if (d.cpyno) return copyDismiss(d.cpyno);
  if (d.takeover != null) return takeOver(payAt(t)[0]);
  if (d.superpay != null) return superConfirm(...payAt(t));
  if (d.bosspay != null) return bossConfirm(...payAt(t)); // 2.85.2: a top-up Claude suggested for this super admin
  // 2.82.0: "Withdraw my recording" on a payment card in To do (the member page wires its own).
  if (d.dproof) return dblProof(d.dproof);
  if (d.notsame != null) return notSamePerson(Number(d.notsame));
  if (d.nd) return notDuplicate(d.nd);
  if (d.rmdup) return removeListed(d.rmdup);
  if (d.merge != null) return mergeTwice(Number(d.merge));
  if (d.filter != null) { S.filter = S.filter === d.filter ? '' : d.filter; return findView($('fq') ? $('fq').value : ''); }
  if (d.pp != null || d.pap != null || d.ppd != null || d.pcallrec != null || d.pstop != null || d.pfinish != null || d.pfinal != null || d.bletter != null || d.pbank != null || d.ppot != null || d.pboost != null || d.pback != null) return payoutAct(d, t);
  // 2.39.0: a payment's fold-out: "Robot, read this", the whole history, reading it again, and the warning line over the buttons.
  if (d.robotask != null) return robotAsk(payAt(t)[0], t);
  if (d.histall != null) { t.disabled = true; t.textContent = 'Loading…'; return loadHist(payAt(t)[0], { all: true }); }
  if (d.histload != null) return loadHist(payAt(t)[0], { force: true });
  if (d.histgo != null && !$('ph' + d.histgo)) return payOn([payAt(t)[0], 'history']);
  if (d.histgo != null) { const h = $('ph' + d.histgo); if (h && h.scrollIntoView) h.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (d.paykind != null) return payKind(payAt(t)[0], d.m, t); // 2.75.0: cash deposit or EFT
  if (d.readproof != null) { const no = payAt(t)[0]; phoneClaim(payNow(no)); return readProofFor(no, t); }
  if (d.notice != null) { const x = noticeOf(d.notice); if (x) { pushNav({ v: 'picture', a: ['notice', x.no] }); deathNoticeView(x); } return; }
  if (d.prog) { pushNav({ v: 'picture', a: ['prog', d.prog, Number(d.got) || 0] }); return progressView(d.prog, Number(d.got) || 0); }
  if (d.bprog) { pushNav({ v: 'picture', a: ['bprog', d.bprog] }); return boostProgressView(d.bprog); } // 2.61.0: Help to finish progress, on the request
  if (d.thanks) { pushNav({ v: 'picture', a: ['thanks', d.thanks] }); return thanksView(d.thanks); }
  if (d.fixopen != null) { const b = $('fx' + d.fixopen); if (b) { b.hidden = !b.hidden; t.setAttribute('aria-expanded', String(!b.hidden)); } return; }
  if (d.fixamt != null) {
    const i = Number(d.fixamt), x = payAsSeen(...payAt(t)); if (!x) return;
    const amt = Number(t.dataset.amt || ($('fa' + i) && $('fa' + i).value));
    if (!(amt > 0)) return toast('Enter the amount on the slip.', 'hint');
    if (amt === Number(x.amount)) return toast(`It is already ${R(amt)}.`, 'hint');
    return askSure(`Change ${x.no} from ${R(x.amount)} to ${R(amt)}? A different admin must then confirm it.`, 'Change it').then((ok) => ok && payAsSeen(x.no, x.amount) && run('adminFixAmount', { no: x.no, amount: amt }, 'Saving…').then((r) => { toast(`${x.no} is now ${R(r.amount)}.`, 'done'); return payChanged(); }, (e) => toast(e)));
  }
  // 2.72.3: one of Claude's "seen in the bank" marks, decided by a person on the payment's card in To do (2.92.6: or its row in Approvals,
  // which has its own buttons, approvals.js).
  if (d.seenyes || d.seenno) return seenDecide(d.seenyes || d.seenno, !!d.seenyes).then((ok) => ok && payChanged());
  if (d.addproof != null) {
    const i = Number(d.addproof), no = payAt(t)[0], x = payNow(no), f = $('apf' + i) && $('apf' + i).files[0];
    if (!x) return payGone(no); if (!f) return toast('Choose the photo or PDF first.', 'hint');
    const send = (file, allowDup) => run('adminPaymentProof', { no: x.no, file, allowDup }, 'Saving…').then(() => { toast(`Proof saved on ${x.no}.`, 'done'); return payChanged(); }, async (e) => {
      if (/^Possible duplicate/.test(e.message) && !allowDup && await askSure(e.message.replace(/^Possible duplicate: /, '') + ' Save it anyway?', 'Save anyway')) return send(file, true);
      toast(e);
    });
    return fileForUpload(f).then((file) => send(file, false), (e) => toast(e));
  }
  if (d.pproof) {
    const f = $('ppf-' + d.pcall) && $('ppf-' + d.pcall).files[0];
    if (!f) return toast('Choose the proof of payment first.', 'hint');
    // 2.20.0: a part's proof (data-ppart) is added on the request under To do, and the page goes back there.
    const part = Number(d.ppart) || undefined;
    return fileForUpload(f).then((file) => run('adminPayoutProof', { no: d.pproof, file, ...(part ? { part } : {}) }, 'Saving…')).then(() => { toast('Proof saved.', 'done'); return d.pfrom === 'todo' ? loadTodo().then(reopenRequests) : callsView(); }, (e) => toast(e));
  }
  // 2.56.1 (item 3 of the admin review): a request is decided with buttons (todoitems.js reqButtons). Reject shows its reason box.
  if (d.reqrj != null) {
    const box = $('rjb' + d.reqrj); if (!box) return;
    box.hidden = !box.hidden; t.setAttribute('aria-expanded', String(!box.hidden));
    if (!box.hidden) { const r = reasonEl('rj' + d.reqrj); if (r) r.focus(); }
    return;
  }
  if (d.reqgo != null) return saveRequest(Number(d.reqgo), d.no, d.to, t);
  if (d.req != null) return saveRequest(Number(d.req), d.no, null, t);
  if (d.nhreject != null) return nameHoldAct(Number(d.nhreject), 'reject');
  if (d.nhconfirm != null) return nameHoldAct(Number(d.nhconfirm), 'confirm');
  if (d.nhmisread != null) return nameHoldAct(Number(d.nhmisread), 'misread');
  if (d.nhdisagree != null) return nameHoldAct(Number(d.nhdisagree), 'disagree');
  if (d.fcall != null) return phoneCall(Number(d.fcall), d.ans);
  if (d.phoned != null) return phonedDone(Number(d.phoned));
  if (d.fwa != null) return familyWa(Number(d.fwa)); // the link still opens WhatsApp: the save runs in the background
  if (d.rcopen != null) return openReplace(Number(d.rcopen));
  if (d.rcsave != null) return replaceCert(Number(d.rcsave));
  if (d.close) { pushNav({ v: 'close', a: [d.close] }); return closeCallView(d.close); }
});

/*
 * 2.29.0: the owner reset this admin's PIN and sent a one-time link (?pin=…). The admin chooses a new PIN here (6 to 8 digits) and is
 * signed in with it. The link works once, for 48 hours; the server says so plainly when it no longer works.
 */
let PIN_LINK = (() => { try { const k = new URLSearchParams(location.search).get('pin'); return k && /^[a-z0-9]{10,40}$/.test(k) ? k : ''; } catch (e) { return ''; } })();
function pinLinkView() {
  S.nonav = true;
  view(`<section class="lg"><div class="lghero"><img src="logo.jpg" alt=""><h1>Choose a new PIN</h1><p>The society owner reset your PIN. Choose a new one that only you know.</p></div>
    <div class="msg err" id="plerr" role="alert"></div>
    <div class="card lgcard">
      <label for="plpin">New PIN (6 to 8 digits)</label><input id="plpin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8">
      <label for="plpin2">Type it again</label><input id="plpin2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8">
      <label class="check"><input type="checkbox" id="pltrust"><span>This is my own phone<br><small class="muted">Stay signed in for 7 days</small></span></label>
      <button class="btn" id="plgo" type="button">Save my PIN</button>
      <button class="btn alt" id="plno" type="button">Not now: sign in another way</button>
    </div></section>`);
  const k = PIN_LINK, plain = () => location.pathname + `?s=${encodeURIComponent(S.sid)}`;
  $('plno').onclick = () => location.replace(plain());
  $('plgo').onclick = async () => {
    $('plerr').textContent = '';
    const p1 = $('plpin').value.trim(), p2 = $('plpin2').value.trim();
    if (!/^\d{6,8}$/.test(p1)) { $('plerr').textContent = 'Use 6 to 8 digits.'; return; }
    if (p1 !== p2) { $('plerr').textContent = 'The two PINs are not the same.'; return; }
    busy(true, 'Saving…');
    PIN_LINK = ''; // so the sign-in that follows opens the app
    try { await admin.setPinWithLink(S.sid, k, p1, $('pltrust').checked); history.replaceState(null, '', plain()); toast('Your new PIN is saved.', 'done'); }
    catch (e) { PIN_LINK = k; $('plerr').textContent = e.message; $('plpin').value = ''; $('plpin2').value = ''; }
    finally { busy(false); }
  };
}

// Act only when someone signs in or out (not when the sign-in is quietly renewed).
let signedInAs;
admin.onChange((s) => {
  if (PIN_LINK) { pinLinkView(); return; } // the link from the owner comes first, even on a phone already signed in
  const now = (s && s.access && s.email) || null;
  if (now === signedInAs) return;
  signedInAs = now;
  if (now) activate(); else loginView();
});

let deferredInstall = null;
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
/** "Add this app to your home screen" in More (My settings; it was at the top of Home): the install prompt on Android, a short how-to on iPhone. */
function showInstall() {
  const b = $('inst-adm'); if (!b) return;
  if (standalone() || (!deferredInstall && !isIos())) { b.classList.add('hide'); return; }
  b.classList.remove('hide');
  b.onclick = async () => {
    if (deferredInstall) { deferredInstall.prompt(); await deferredInstall.userChoice.catch(() => {}); deferredInstall = null; b.classList.add('hide'); return; }
    const h = $('inst-help'); h.textContent = 'On an iPhone: tap the Share button in Safari, then “Add to Home Screen”.'; h.classList.remove('hide');
  };
}
window.addEventListener('appinstalled', () => { const b = $('inst-adm'); if (b) b.classList.add('hide'); });
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; showInstall(); });
watchUpdate((use) => { const b = $('newver'); b.classList.remove('hide'); b.onclick = () => { b.disabled = true; use(); }; });
document.addEventListener('visibilitychange', () => { if (document.hidden) flushUndo(); });
window.addEventListener('pagehide', flushUndo);

/** Society name in the header, tab title and footer (known before sign-in from config.js). */
function setName(n) { $('sname').textContent = n; $('socname').textContent = n; S.name = n; updateTitle(); }
if (SOCIETY_NAME) setName(SOCIETY_NAME);

/**
 * Save a support request (adminUpdateRequest, the same fields as before 2.56.1). to: the new status (Approve, Reject, dispute, back to
 * pending) or null for Save note (the status stays). 2.56.1: the card is found again by its number, so a list read again in the
 * meantime never saves another request; Approve checks the boxes on the page first, then needs a second tap; Reject needs its reason
 * first, then a second tap.
 */
function saveRequest(i, no, to, btn) {
  const x = (S.todo.requests || [])[i];
  if (!x || (no && x.no !== no)) return toast(goneWords(no || 'the request'), 'problem');
  const v = (id) => ($(id + i) ? $(id + i).value : undefined), ph = $('ph' + i);
  if (!btn.dataset.armed && to === 'approved') {
    const phoned = !ph || ph.checked || x.phoned;
    fieldError($('phl' + i), phoned ? '' : 'Phone the member first, then tick this.');
    const ok = pageCheck(x.firstApproval ? [] : [...idChecks(v('ik'), i), ['cs' + i, 'text', 'Type the surname as on the death certificate.'],
      ['cn' + i, 'text', 'Type the first names as on the death certificate.'], ['cno' + i, 'min:5', 'Type the death certificate number.']]);
    if (!phoned && ok && $('phl' + i)) $('phl' + i).scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (!phoned || !ok) return;
  }
  if (!btn.dataset.armed && to === 'rejected' && !pageCheck([['rj' + i, 'reason', 'Choose why it is not approved, or type it.']])) return;
  const send = () => {
    const status = to || x.status, rej = status === 'rejected';
    return run('adminUpdateRequest', { no: x.no, status, phoned: ph ? ph.checked : undefined, idKind: v('ik'), idNumber: v('id'), certSurname: v('cs'), certNames: v('cn'), certNo: v('cno'), reason: rej ? v('rj') : v('rs'), sameChecked: $('sc' + i) ? $('sc' + i).checked : undefined, note: v('nt') }, 'Saving…')
      .then((r) => { toast(r.callId ? `Approved. Contribution ${r.callId} opened.` : r.waiting ? `Approved. It waits its turn: the contribution opens by itself${r.opens ? ` about ${fmtDate(r.opens)}` : ''}.` : r.second ? `First approval saved (${r.warns.length} ${r.warns.length === 1 ? 'warning' : 'warnings'}). A different full admin must approve it too.` : r.held ? r.text : rej && to ? `${x.no} not approved. ${r.forHold ? 'The family can now see the dates of the hold. ' : ''}Phone the family to explain. The death can be reported again.` : to === 'disputed' ? `${x.no} disputed. It stays open for more checks.` : 'Saved', r.held ? 'problem' : r.second ? 'sent' : 'done'); if (r.callId) return doneTo('calls'); if (r.held || to) return loadTodo().then(reopenRequests); return reopenRequests(); }, (e) => toast(e));
  };
  if (to === 'approved' || to === 'rejected') return twoStep(btn, send);
  return send();
}

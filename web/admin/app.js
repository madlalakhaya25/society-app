// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin site. Reads and changes all go through the society's server, which checks the admin's
// role on every request (limited admins never see money) and logs every change.
// This file starts the site: sign-in, Home, More, the Back button and the one click handler. The screens
// live in the files it imports (state, shell, todo, todoitems, members, moneycheck, calls, more, pictures).
import { call, admin, isLocal, VERSION, trackView, db, doc, getDoc } from './backend.js';
import { SOCIETY_NAME } from './config.js';
import { setSocietyLook } from './ui.js';
import { esc, first } from './format.js';
import { S, $, sp, full } from './state.js';
import { view, back, busy, run, loadTodo, toast, roster } from './shell.js';
import { openCodes, homeCharts, todoView, renderTodo, phoneClaim, selPay, decidePay, decideApp, doUndo, flushUndo, updateTitle } from './todo.js';
import { openFile, decideCredit, sendCode, dismissCode, zoomToggle, closeLightbox, dblUndo, dblKeep, dblProof, takeOver, payoutAct, readProofFor, askSure, fileForUpload } from './todoitems.js';
import { takeShared, quickView, findView, listView, memberView } from './members.js';
import { reconcileView } from './moneycheck.js';
import { curCallLine, callsView, reportView, logView, addView, adminsView } from './calls.js';
import { dupsView, depositsView, ledgerView, usageView, pinView, popiaStatsView, howView, noticeView } from './more.js';
import { guardHtml, wireGuard, reloadSociety, alertsHtml, wireAlerts, nextTab } from './alerts.js';
import { toolsView, helpCellView, lookView, deathNoticeView, progressView, thanksView, closeCallView } from './pictures.js';

/* ---------- sign-in ---------- */
function loginView(msg) {
  S.nonav = true;
  document.body.classList.remove('role-full');
  $('who').textContent = '';
  view(`<section class="lg">
    <div class="lghero"><img src="logo.jpg" alt=""><h1>Welcome back</h1><p>Thank you for looking after our members. Sign in to continue.</p></div>
    <div class="err" id="lerr" role="alert">${esc(msg || '')}</div>
    <div class="card lgcard">
      <label for="lname">Your name</label><select id="lname"><option value="">Loading…</option></select>
      <label for="lpin">PIN</label><input id="lpin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8" placeholder="Your PIN">
      <label class="check"><input type="checkbox" id="ltrust"><span>This is my own phone<br><small class="muted">Stay signed in for 7 days</small></span></label>
      <button class="btn" id="lpingo" type="button">Sign in</button>
      <div class="lgor"><span>or</span></div>
      <button class="btn alt gbtn" id="lgo" type="button"><svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>Sign in with Google</button>
    </div>
    <p class="lgnote"><svg class="ic" width="16" height="16" aria-hidden="true"><use href="#i-check"/></svg> Only society admins can use this page. Every action is recorded with your name. On a shared phone, sign out when you finish.</p></section>`);
  admin.names(S.sid).then((names) => {
    $('lname').innerHTML = '<option value="">Choose your name</option>' + names.map((n) => `<option>${esc(n)}</option>`).join('');
  }, () => { $('lname').innerHTML = '<option value="">Could not load names. Use Google instead.</option>'; });
  const pinGo = async () => {
    $('lerr').textContent = '';
    if (!$('lname').value) { $('lerr').textContent = 'Choose your name.'; return; }
    busy(true, 'Signing in…');
    try { await admin.signInWithPin(S.sid, $('lname').value, $('lpin').value, $('ltrust').checked); }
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
    const r = await call('adminActivate', {});
    const mine = r.societies.find((s) => s.sid === S.sid) || r.societies[0];
    if (!mine) { await admin.signOut(); return loginView('This account is not an admin. Ask the society owner to add you.'); }
    S.sid = mine.sid; S.societies = r.societies;
    S.me = { email: admin.session.email.toLowerCase(), name: mine.adminName || admin.session.email, role: mine.role, owner: mine.owner, popiaOk: mine.popiaOk, super: mine.super === true };
    S.soc = (await getDoc(doc(db, sp()))).data() || {};
    setName(S.soc.name || SOCIETY_NAME || 'Society admin');
    setSocietyLook(S.soc.look);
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
      if (got || sharedNow) return quickView();
    }
    home();
  } catch (e) { loginView(e.message); } finally { busy(false); }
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
    <div class="err" id="perr" role="alert"></div><button class="btn" id="pok" type="button">I accept and continue</button></div></section>`);
  $('pok').onclick = async () => {
    if (!$('pchk').checked) { $('perr').textContent = 'Please tick the box to show you agree.'; return; }
    try { await run('adminAcceptPopia', { agree: true }, 'Saving…'); S.me.popiaOk = true; home(); } catch (e) { $('perr').textContent = e.message; }
  };
}

/* ---------- home ---------- */
export async function home() {
  S.navOn = 'home'; trackView(S.sid, 'a', 'home');
  view(`<section><h1>Hello, ${esc(first(S.me.name))}</h1><div class="skel" aria-hidden="true"><i></i><i></i><i class="s"></i></div></section>`);
  busy(true);
  let s = { all: 0, fee: 0, nofam: 0 }, al = null;
  try { [s, , al] = await Promise.all([roster('summary'), loadTodo(), full() ? run('adminAlerts', {}, false).catch(() => null) : null, reloadSociety()]); } catch (e) { toast(e.message); } finally { busy(false); }
  const nt = nextTab(S.todo, full(), full() ? openCodes().length : 0);
  const t = S.todo;
  const stat = (n, l) => `<div class="stat"><div class="n">${esc(n)}</div><div class="l">${esc(l)}</div></div>`;
  const today = (tab, icon, label, n, cls = '') => `<button type="button" class="${cls} ${n ? '' : 'is-zero'}" data-go="todo" data-tab="${tab}"><span class="tic" aria-hidden="true"><svg class="i"><use href="#${icon}"/></svg></span><span class="tl">${label}</span><span class="badge ${n ? '' : 'zero'}">${n}</span></button>`;
  const tile = (go, icon, label, n, cls = '') => `<button type="button" class="tile ${cls}" data-go="${go}"><span class="tic" aria-hidden="true"><svg class="i"><use href="#${icon}"/></svg></span>${label}${n != null ? ` <span class="badge ${n ? '' : 'zero'}">${n}</span>` : ''}</button>`;
  view(`<section><h1>Hello, ${esc(first(S.me.name))}</h1>
    <div class="inst hide" id="inst-home"><button class="link inl" type="button" id="inst-home-go">Add this app to your home screen</button><p class="hint hide" id="inst-home-help"></p></div>
    <div class="hsearch"><svg class="i" aria-hidden="true"><use href="#i-search"/></svg><label for="hq" class="sr-only">Find a member</label><input id="hq" type="search" placeholder="Name, BP or cell" autocomplete="off" enterkeyhint="search"><button type="button" id="hqgo">Search</button></div>
    ${guardHtml()}
    <h2 class="sec">Today</h2>
    ${nt ? `<button class="btn" type="button" data-go="todo" data-tab="${nt}">Next thing to do ›</button>` : ''}
    ${(full() ? t.payments.length + openCodes().length : 0) + t.approvals.length + t.requests.length ? '' : `<div class="card alldone"><span class="adk" aria-hidden="true">🎉</span><div><b>All done for today</b><p class="muted" style="margin:2px 0 0">Nothing is waiting. Thank you, ${esc(first(S.me.name))}.</p></div></div>`}
    <div class="today">
      ${today('payments', 'i-pay', `Payments to check${t.payments.some((x) => x.seenOnStatement) ? ` <span class="muted">· ${t.payments.filter((x) => x.seenOnStatement).length} in the bank</span>` : ''}`, t.payments.length, 'fin')}
      ${today('approvals', 'i-family', 'Family changes', t.approvals.length)}
      ${today('requests', 'i-candle', 'Support requests', t.requests.length)}${full() && openCodes().length ? today('codes', 'i-chat', 'Code requests', openCodes().length) : ''}${full() && (S.todo.credits || []).length ? today('credits', 'i-coins', 'Credit changes', S.todo.credits.length, 'fin') : ''}${full() && (S.todo.doubles || []).length ? today('doubles', 'i-dups', 'Possible doubles', S.todo.doubles.length, 'fin') : ''}</div>
    ${full() ? alertsHtml(al) : ''}
    ${full() ? '<div id="curcall"></div>' : ''}
    <h2 class="sec">Members</h2><div class="grid">
      ${tile('find', 'i-search', 'Find a member')}
      ${tile('reg', 'i-receipt', 'Registration fees', s.all - s.fee)}
      ${tile('nofam', 'i-family', 'No family list', s.nofam)}</div>
    <h2 class="sec fin">Money</h2><div class="grid fin">
      ${tile('quick', 'i-receipt', 'Record proofs', null, 'fin')}
      ${tile('calls', 'i-coins', 'Contributions', null, 'fin')}
      ${tile('reconcile', 'i-chart', 'Money check', null, 'fin')}
      ${tile('ledger', 'i-bank', 'Money ledger', null, 'fin')}</div>
    <h2 class="sec">Numbers</h2>
    <div class="stats">${stat(s.active, 'Active members')}${s.waiting ? stat(s.waiting, 'Waiting list') : ''}${s.hold ? stat(s.hold, 'Support on hold') : ''}${homeCharts(s)}</div></section>`);
  S.cur = 'home'; S.filter = '';
  wireGuard(home); if (al) wireAlerts(al, home);
  if (full()) curCallLine();
  const find = () => { const q = $('hq').value.trim(); findView(q); };
  $('hqgo').onclick = find; $('hq').onkeydown = (e) => { if (e.key === 'Enter') find(); };
  showInstall();
}

/* ---------- More: the screens that are needed, but not every day, in groups (a bottom-bar button since 2.9.0) ---------- */
/**
 * Each item: [screen, label, who sees it]. Who sees it is the same as when these sat in the fold at the end of Home:
 * 'all' admins, 'fin' full admins (money) or 'owner' only. A group with nothing to show is left out.
 */
const MORE = [
  ['Help and records', [['how', 'How-to videos', 'all'], ['log', 'Activity log', 'all']]],
  // These move in the next release (Add a member and Listed twice to Find and To do; the report and deposits into Money).
  ['Members and money', [['add', 'Add a member', 'fin'], ['dups', 'Listed twice', 'all'], ['report', 'Monthly report', 'fin'], ['deposits', 'Bank deposits', 'all']]],
  ['My settings', [['pin', 'Change my PIN', 'all'], ['look', 'Colours', 'all']]],
  ['For members', [['notice', 'Member notice', 'all'], ['helpcell', 'Help number for members', 'fin']]],
  ['Owner', [['admins', 'Admins and PINs', 'owner'], ['popiastats', 'Privacy and rules', 'owner'], ['usage', 'Insights', 'owner'], ['tools', 'Repair tools', 'fin']]],
];
const mayOpen = (who) => who === 'all' || (who === 'fin' && full()) || (who === 'owner' && S.me.owner);
export function moreView() {
  const item = ([go, label]) => `<button type="button" data-go="${go}">${esc(label)}${go === 'notice' && S.soc.notice ? ' <span class="badge">On</span>' : ''} <span>›</span></button>`;
  const groups = MORE.map(([title, items]) => {
    const shown = items.filter(([, , who]) => mayOpen(who));
    // A full admin who is not the owner only has Repair tools in the last group: call it what it is.
    const name = title === 'Owner' && !S.me.owner ? 'Repairs' : title;
    const extra = title === 'My settings' ? `${S.societies.length > 1 ? `<button type="button" data-go="switchsoc"><span>Switch society<br><span class="muted">${esc(S.soc.name || S.sid)}</span></span> <span>›</span></button>` : ''}<button type="button" id="inst-adm" class="hide">Add this app to your home screen <span>›</span></button>` : '';
    return shown.length || extra ? `<h2 class="mg">${esc(name)}</h2><div class="menu">${shown.map(item).join('')}${extra}</div>` : '';
  }).join('');
  view(`<section>${back()}<h1>More</h1>${groups}<p class="muted ver">Version ${esc(VERSION)}</p><button class="btn alt" id="out" type="button">Sign out</button></section>`);
  S.cur = 'more';
  $('out').onclick = () => admin.signOut();
  if (deferredInstall) { $('inst-adm').classList.remove('hide'); $('inst-adm').onclick = () => { deferredInstall.prompt(); deferredInstall = null; $('inst-adm').classList.add('hide'); }; }
}

/* The phone's Back button: each screen an admin opens is a history entry, so Back returns to the screen before it. */
let DEPTH = 0, POPPING = false, CURNAV = 'home|';
function pushNav(st) {
  const key = (st.m ? 'm:' + st.m : st.v) + '|' + (st.tab || '');
  if (POPPING || key === CURNAV) return;
  CURNAV = key; DEPTH += 1;
  try { history.pushState({ ...st, d: DEPTH }, '', location.href); } catch (e) { /* ignore */ }
}
try { history.replaceState({ v: 'home', d: 0 }, '', location.href); } catch (e) { /* ignore */ }
/**
 * Screens taken away in 2.9.0, kept as names so old links and the Back button still land somewhere sensible: WhatsApp messages
 * (invites and family reminders are on the member page and in Find), the weekly summary and Problems (now inside Insights, for
 * the owner), Ideas and problems (never used), and Match bank statement (Money check already marks those payments "in the bank").
 */
function moved(v) {
  if (v === 'send') return 'find';
  if (v === 'week' || v === 'errors') return S.me.owner ? 'usage' : 'more';
  if (v === 'ideas') return 'more';
  if (v === 'bank') return full() ? 'reconcile' : 'todo';
  if (v === 'usage' && !S.me.owner) return 'more'; // Insights is the owner's page
  return v;
}
function navTo(v, tab) {
    v = moved(v);
    S.navOn = v; if (v !== 'home') trackView(S.sid, 'a', v);
    if (v === 'home') return home();
    if (v === 'todo') return todoView(tab);
    if (v === 'find') return findView('');
    if (v === 'reg' || v === 'nofam') return listView(v);
    if (v === 'calls') return callsView();
    if (v === 'quick') return quickView();
    if (v === 'report') return reportView();
    if (v === 'log') return logView();
    if (v === 'add') return addView();
    if (v === 'admins') return adminsView();
    if (v === 'tools') return toolsView();
    if (v === 'dups') return dupsView();
    if (v === 'deposits') return depositsView();
    if (v === 'ledger') return ledgerView();
    if (v === 'reconcile') return reconcileView();
    if (v === 'usage') return usageView();
    if (v === 'paused') { S.filter = 'paused'; return findView(''); }
    if (v === 'switchsoc') { const o = S.societies.find((x) => x.sid !== S.sid); if (o) { try { sessionStorage.setItem('sid', o.sid); } catch (e) { /* ignore */ } location.reload(); } return; }
    if (v === 'pin') return pinView();
    if (v === 'popiastats') return popiaStatsView();
    if (v === 'helpcell') return helpCellView();
    if (v === 'how') return howView();
    if (v === 'more') return moreView();
    if (v === 'look') return lookView();
    if (v === 'notice') return noticeView();
}
window.addEventListener('popstate', (e) => {
  if (!S.me) return;
  const st = e.state || { v: 'home', d: 0 };
  DEPTH = st.d || 0; CURNAV = (st.m ? 'm:' + st.m : st.v || 'home') + '|' + (st.tab || '');
  POPPING = true;
  let r; try { r = st.m ? (S.navOn = 'find', memberView(st.m)) : navTo(st.v || 'home', st.tab); } catch (x) { r = null; }
  Promise.resolve(r).catch(() => {}).finally(() => { POPPING = false; });
});

/* ---------- one click handler for the whole site ---------- */
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('button,a'); if (!t) return;
  const d = t.dataset;
  if (d.go) {
    pushNav({ v: d.go, tab: d.tab });
    return navTo(d.go, d.tab);
  }
  if (d.remind) { const [callId, bp] = d.remind.split('|'); run('adminMarkReminded', { callId, bp }, false).then(() => { t.textContent = 'Reminded ✓'; t.classList.add('done'); }, () => {}); return; }
  if (d.tab && t.closest('.tabs')) { S.tab = d.tab; return renderTodo(); }
  if (d.bp) { S.navOn = 'find'; trackView(S.sid, 'a', 'member'); pushNav({ m: d.bp }); return memberView(d.bp); }
  if (d.file) { phoneClaim(S.todo && (S.todo.payments || []).find((p) => p.file === d.file)); return openFile(d.file); }
  if (d.credit != null) return decideCredit(Number(d.credit), d.ok === '1');
  if (d.codesend != null) return sendCode(Number(d.codesend));
  if (d.codeno != null) return dismissCode(Number(d.codeno));
  if (d.sel != null) return selPay(Number(d.sel));
  if (d.pay != null) return decidePay(Number(d.pay), d.d);
  if (d.app != null) return decideApp(Number(d.app), d.ok === '1');
  if (d.zoom) return zoomToggle();
  if (d.lbclose) return closeLightbox();
  if (d.undo) return doUndo();
  if (d.dundo) { const [i, side] = d.dundo.split(':'); return dblUndo(Number(i), side); }
  if (d.dkeep != null) return dblKeep(Number(d.dkeep));
  if (d.takeover != null) return takeOver(Number(d.takeover));
  if (d.dproof) return dblProof(d.dproof);
  if (d.filter != null) { S.filter = S.filter === d.filter ? '' : d.filter; return findView($('fq') ? $('fq').value : ''); }
  if (d.pp != null || d.pap != null || d.ppd != null) return payoutAct(d, t);
  if (d.readproof != null) { phoneClaim(S.todo && S.todo.payments[Number(d.readproof)]); return readProofFor(Number(d.readproof), t); }
  if (d.notice != null) { const x = S.todo.requests[Number(d.notice)]; if (x) { pushNav({ v: 'picture' }); deathNoticeView(x); } return; }
  if (d.prog) { pushNav({ v: 'picture' }); return progressView(d.prog, Number(d.got) || 0); }
  if (d.thanks) { pushNav({ v: 'picture' }); return thanksView(d.thanks); }
  if (d.addproof != null) {
    const i = Number(d.addproof), x = S.todo.payments[i], f = $('apf' + i) && $('apf' + i).files[0];
    if (!x) return; if (!f) return toast('Choose the photo or PDF first.');
    const send = (file, allowDup) => run('adminPaymentProof', { no: x.no, file, allowDup }, 'Saving…').then(() => { toast(`Proof saved on ${x.no}.`); return loadTodo().then(() => todoView('payments')); }, async (e) => {
      if (/^Possible duplicate/.test(e.message) && !allowDup && await askSure(e.message.replace(/^Possible duplicate: /, '') + ' Save it anyway?', 'Save anyway')) return send(file, true);
      toast(e.message);
    });
    return fileForUpload(f).then((file) => send(file, false), (e) => toast(e.message));
  }
  if (d.pproof) {
    const f = $('ppf-' + d.pcall) && $('ppf-' + d.pcall).files[0];
    if (!f) return toast('Choose the proof of payment first.');
    return fileForUpload(f).then((file) => run('adminPayoutProof', { no: d.pproof, file }, 'Saving…')).then(() => { toast('Proof saved.'); callsView(); }, (e) => toast(e.message));
  }
  if (d.req != null) {
    const i = Number(d.req), x = S.todo.requests[i], v = (id) => ($(id + i) ? $(id + i).value : undefined);
    return run('adminUpdateRequest', { no: x.no, status: v('st') || x.status, phoned: $('ph' + i) ? $('ph' + i).checked : undefined, idNumber: v('id'), certName: v('cn'), certNo: v('cno'), reason: v('rs'), sameChecked: $('sc' + i) ? $('sc' + i).checked : undefined, note: v('nt') }, 'Saving…')
      .then((r) => { toast(r.callId ? `Approved. Contribution ${r.callId} opened.` : r.second ? `First approval saved (${r.warns.length} ✗). A different full admin must approve it too.` : 'Saved'); if (r.callId) return callsView(); return todoView('requests'); }, (e) => toast(e.message));
  }
  if (d.close) { pushNav({ v: 'close' }); return closeCallView(d.close); }
});

// Act only when someone signs in or out (not when the sign-in is quietly renewed).
let signedInAs;
admin.onChange((s) => {
  const now = (s && s.access && s.email) || null;
  if (now === signedInAs) return;
  signedInAs = now;
  if (now) activate(); else loginView();
});

let deferredInstall = null;
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
/** "Add this app to your home screen" at the top of the admin home: the install prompt on Android, a short how-to on iPhone. */
function showInstall() {
  const box = $('inst-home'); if (!box) return;
  if (standalone() || (!deferredInstall && !isIos())) { box.classList.add('hide'); return; }
  box.classList.remove('hide');
  $('inst-home-go').onclick = async () => {
    if (deferredInstall) { deferredInstall.prompt(); await deferredInstall.userChoice.catch(() => {}); deferredInstall = null; box.classList.add('hide'); return; }
    const h = $('inst-home-help'); h.textContent = 'On an iPhone: tap the Share button in Safari, then “Add to Home Screen”.'; h.classList.remove('hide');
  };
}
window.addEventListener('appinstalled', () => { const b = $('inst-home'); if (b) b.classList.add('hide'); });
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; showInstall(); const b = $('inst-adm'); if (b) { b.classList.remove('hide'); b.onclick = () => { deferredInstall.prompt(); deferredInstall = null; b.classList.add('hide'); }; } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
document.addEventListener('visibilitychange', () => { if (document.hidden) flushUndo(); });
window.addEventListener('pagehide', flushUndo);

/** Society name in the header, tab title and footer (known before sign-in from config.js). */
function setName(n) { $('sname').textContent = n; $('socname').textContent = n; S.name = n; updateTitle(); }
if (SOCIETY_NAME) setName(SOCIETY_NAME);

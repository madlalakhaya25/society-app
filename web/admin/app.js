// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin site. Reads and changes all go through the society's server, which checks the admin's
// role on every request (limited admins never see money) and logs every change.
import { call, admin, isLocal, VERSION, trackView, db, doc, getDoc, collection, query, where, orderBy, limit, getDocs } from './backend.js';
import { SOCIETY_ID, SOCIETY_NAME } from './config.js';
import { setSocietyLook, chooseLook, hasOwnLook, lookPicker } from './ui.js';
import { esc, fmtDate, fmtWhen, R, itemText, wa, first, methodLabel, sc } from './format.js';
import { parseStatement, reconcile } from './reconcile.js';
import { deathNotice, progressCard, thanksCard, thanksAmount, sharePicture, familiesLine } from './cards.js';
import { readProof, compare, proofText, factsFrom, membersOn, slipNote } from './proofread.js';
import { recordForm, planHtml, sourceText } from './record.js';

const $ = (id) => document.getElementById(id);

const startSid = () => { try { const q = new URLSearchParams(location.search).get('s'); if (q && /^[a-z0-9-]{3,40}$/.test(q)) sessionStorage.setItem('sid', q); const k = sessionStorage.getItem('sid'); return k && /^[a-z0-9-]{3,40}$/.test(k) ? k : SOCIETY_ID; } catch (e) { return SOCIETY_ID; } };
const S = { sid: startSid(), societies: [], soc: null, me: null, roster: [], todo: { payments: [], approvals: [], requests: [], codes: [], credits: [] }, tab: 'payments' };
const full = () => S.me && S.me.role === 'full';
const sp = (sid) => `societies/${sid || S.sid}`;

/* ---------- plumbing ---------- */
let ldN = 0;
function busy(on, t) { ldN = Math.max(0, ldN + (on ? 1 : -1)); $('loadtxt').textContent = t || 'Loading…'; $('loader').classList.toggle('hide', !ldN); }
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.remove('hide'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hide'), Math.max(3500, String(m).length * 70)); }
async function run(name, data, text) {
  if (text !== false) busy(true, text);
  try { return await call(name, { sid: S.sid, ...data }); }
  catch (e) { if (/POPIA/.test(e.message)) { popiaView(); throw new Error('Please accept the admin privacy rules first.'); } throw new Error(e.message || 'Could not reach the system.'); }
  finally { if (text !== false) busy(false); }
}
/** Background save: the screen moves on at once; a problem is shown when the server answers. */
function runBg(name, data, onOk, onFail) { run(name, data, false).then(onOk || (() => {}), (e) => { toast(e.message); if (onFail) onFail(e); }); }
/** After the slip's facts are saved: the same slip (same amount, date and minute) already on another payment, any member. */
const sameSlipMsg = (no, r) => (r && r.same && r.same.length ? `Same slip as ${r.same.map((x) => `${x.no} (${x.bp}, ${R(x.amount)})`).join(', ')}. Check before ${no} is confirmed.` : '');
window.__screen = () => S.cur || '';
window.__sid = () => S.sid;
function view(html) { flushUndo(); S.cur = ''; $('app').innerHTML = html; $('app').focus(); window.scrollTo(0, 0); paintNav(); }
/** The "‹ Home" (or parent) button at the top of every inner screen. It goes to the screen its label names. */
const back = (to = 'home', label = 'Home') => `<button class="back" type="button" data-go="${to}">‹ ${label}</button>`;
/** Bottom bar for signed-in admins: Home, To do (with the number waiting), Find, Money. Hidden on sign-in and POPIA screens. */
const NAV_GROUP = { home: 'home', todo: 'todo', find: 'find', reg: 'find', nofam: 'find', calls: 'calls', report: 'calls', quick: 'calls', reconcile: 'calls', ledger: 'calls' };
function paintNav() {
  const nav = $('botnav'); if (!nav) return;
  const show = !!S.me && !S.nonav; S.nonav = false;
  nav.classList.toggle('hide', !show); document.body.classList.toggle('hasnav', show);
  nav.querySelectorAll('[data-nav]').forEach((b) => { const on = b.dataset.nav === (NAV_GROUP[S.navOn] || ''); b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  paintNavBadge();
}
function paintNavBadge() {
  const b = $('nb-todo'); if (!b || !S.todo) return;
  const n = todoCount(); b.textContent = n > 99 ? '99+' : n; b.classList.toggle('zero', !n);
  b.setAttribute('aria-label', n ? `${n} waiting` : 'nothing waiting');
}
function twoStep(b, fn) {
  if (b.dataset.armed) { delete b.dataset.armed; fn(b); return; }
  b.dataset.armed = 1; const t = b.textContent; b.textContent = 'Tap again to ' + t.toLowerCase();
  setTimeout(() => { if (b.dataset.armed) { delete b.dataset.armed; b.textContent = t; } }, 4000);
}
const kv = (pairs) => '<div class="kv">' + pairs.filter((p) => p[1] !== '' && p[1] != null && p[1] !== false).map((p) => `<b>${esc(p[0])}</b><span>${esc(p[1])}</span>`).join('') + '</div>';
const empty = (t) => `<div class="card empty"><svg class="i" aria-hidden="true"><use href="#i-check"/></svg><p><b>All done.</b> ${esc(t || 'Nothing waiting here.')}</p></div>`;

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
    S.me = { email: admin.session.email.toLowerCase(), name: mine.adminName || admin.session.email, role: mine.role, owner: mine.owner, popiaOk: mine.popiaOk };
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
    if (full() && ((await takeShared()) || sharedNow)) return quickView();
    home();
  } catch (e) { loginView(e.message); } finally { busy(false); }
}
function popiaView() {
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

/* ---------- data ---------- */
async function loadRoster() { S.roster = ((await getDoc(doc(db, sp() + '/stats/roster'))).data() || {}).list || []; S.rosterAt = Date.now(); return S.roster; }
/** The roster is reused for a minute (it is the biggest read); after that it is refreshed. */
const freshRoster = () => (S.roster.length && Date.now() - (S.rosterAt || 0) < 60000 ? Promise.resolve(S.roster) : loadRoster());
async function loadTodo() {
  if (S.inflight) await S.inflight.catch(() => {});
  const qs = [
    getDocs(query(collection(db, sp() + '/approvals'), where('status', '==', 'waiting'))),
    getDocs(query(collection(db, sp() + '/requests'), where('status', 'in', ['pending', 'approved', 'disputed']))),
  ];
  if (full()) { qs.push(getDocs(query(collection(db, sp() + '/payments'), where('status', '==', 'to-check')))); qs.push(getDocs(query(collection(db, sp() + '/codeRequests'), where('status', '==', 'waiting')))); qs.push(getDocs(query(collection(db, sp() + '/creditChanges'), where('status', '==', 'to-check')))); }
  const dblP = full() ? run('adminDoubles', {}, false).catch(() => null) : Promise.resolve(null); // possible doubles: worked out on the server
  const [[a, r, p, c, k], dbl] = await Promise.all([Promise.all(qs), dblP]);
  const sortT = (x, k) => x.sort((m, n) => ((m[k] && m[k].toMillis ? m[k].toMillis() : 0) - (n[k] && n[k].toMillis ? n[k].toMillis() : 0)));
  S.todo = { approvals: sortT(a.docs.map((d) => d.data()), 'submittedAt'), requests: sortT(r.docs.map((d) => d.data()), 'receivedAt'), payments: p ? sortT(p.docs.map((d) => d.data()), 'receivedAt') : [], codes: c ? sortT(c.docs.map((d) => d.data()), 'at') : [], credits: k ? sortT(k.docs.map((d) => d.data()), 'at') : [], doubles: dbl ? dbl.open : [] };
  S.dblDone = dbl ? dbl.done : [];
  if (S.todo.requests.some((x) => x.status === 'approved') || (S.todo.approvals.length && !(S.roster || []).length)) await loadRoster().catch(() => {}); // payout figures; "List after: N of 14"
  updateTitle();
  return S.todo;
}
/** WhatsApp reminder for one member who has not paid a contribution: amount, their own BP reference and a link to the pay screen. */
/**
 * A reminder to one member. owes: every open contribution they still owe, oldest first. With more than one, the message
 * names each person, gives the total, and says a payment pays the oldest first (so nobody pays "for the new death" and
 * finds the old one still counted).
 */
function callRemindMsg(c, e, owes) {
  const site = (S.soc.memberUrl || '').replace(/\/$/, '');
  const list = owes && owes.length ? owes : [c];
  const pay = `Your payment reference: ${e.bp}\n${site ? `Pay here: ${site}/?go=pay` : 'Pay on the member page'}`;
  if (list.length === 1) return `Sawubona ${first(e.n)}. A reminder from ${S.soc.name || 'the society'}: the R${c.amount} bereavement contribution for the late ${c.person} (${c.id}) is due.\n\n${pay}\n\nTip: you can pay ahead for up to 6 contributions in the app, and they are paid for you automatically.\n\nThank you!`;
  const total = list.reduce((t, x) => t + Number(x.amount || 0), 0), old = list[0];
  return `Sawubona ${first(e.n)}. A reminder from ${S.soc.name || 'the society'}: you owe ${list.length} contributions.\n\n${list.map((x) => `• R${x.amount} for the late ${x.person} (${x.id})`).join('\n')}\n\nTotal: R${total}. A payment pays the oldest one first: R${old.amount} pays ${old.id} for the late ${old.person}.${e.hold ? `\nYour family's support is on hold until ${old.id} is paid.` : ''}\n\n${pay}\n\nThank you!`;
}
/** Contributions still open that opened before this one (oldest first): members who owe them pay those first. */
const olderOpen = (c) => (S.openOldest || []).filter((x) => x.id !== c.id && (x.openedAt && x.openedAt.toMillis ? x.openedAt.toMillis() : 0) < (c.openedAt && c.openedAt.toMillis ? c.openedAt.toMillis() : Infinity));
/** WhatsApp text for the members' group when a contribution opens. */
function groupMsg(c) {
  const site = (S.soc.memberUrl || '').replace(/\/$/, '');
  return `${S.soc.name || 'Busizwe Phuthuma'}: With sadness we share that our member ${c.member || ''}${c.bp ? ` (${c.bp})` : ''} has lost ${c.person}, who passed away on ${fmtDate(c.dateOfDeath) || c.dateOfDeath || ''}. The death has been verified by our admins.\n\nPlease pay your R${c.amount} contribution (${c.id}) by ${fmtWhen(c.due)}.${olderOpen(c).length ? ` If you have not yet paid ${olderOpen(c).map((x) => `${x.id} for the late ${x.person}`).join(' or ')}, you now owe R${olderOpen(c).reduce((t, x) => t + Number(x.amount || 0), 0) + Number(c.amount || 0)}: a payment pays the oldest contribution first.` : ''} Please use your BP number as the payment reference (for example BP-0123). Pay here${site ? `: ${site}/?go=pay` : ' on the member page'}, or send your proof of payment to an admin.\n\nTip: you can pay ahead for up to 6 contributions in the app, and they are paid for you automatically.\n\nIzandla Ziyagezana. Thank you.`;
}
/** WhatsApp text for members after the family was paid (rule 6.2: how much was collected and how much the family received). */
function afterMsg(c) {
  // Members see what the family received, never the total collected (it can be more than the payout limit).
  return `${S.soc.name || 'Busizwe Phuthuma'}: Thank you to everyone who contributed for the late ${c.person} (${c.id}). ${c.contributors} members contributed, and the family of ${c.member || 'our member'} received ${R(Math.min(Number(c.paidAmount || 0), Number(S.soc.payout || 15000)))} on ${fmtDate(c.paidAt)}. Izandla Ziyagezana.`;
}
const shareWa = (text) => 'https://wa.me/?text=' + encodeURIComponent(text);
/** Collected so far for a contribution, from the roster (members who have paid it). */
function collectedNow(callId) {
  const n = (S.roster || []).filter((e) => (e.pc || []).includes(callId)).length;
  return { n, amount: n * Number(S.soc.levy || 0) };
}
/** Paused: active, registration fee unpaid after the pay-by date (the same rule the server uses). */
const PZ = (e) => e.st === 'active' && e.fee !== 'paid' && e.fd > 0 && e.fd < Date.now();
/** The numbers admins work with leave out paused members: active = active and not paused. "all" counts everyone active (for places left). */
function summary() {
  const all = S.roster.filter((e) => e.st === 'active'), act = all.filter((e) => !PZ(e));
  return { max: Number(S.soc.maxMembers || 400), all: all.length, paused: all.length - act.length, active: act.length, waiting: S.roster.filter((e) => e.st === 'waiting').length,
    fully: act.filter((e) => e.fa).length, fee: all.filter((e) => e.fee === 'paid').length, nofam: act.filter((e) => !e.fam).length, hold: act.filter((e) => e.hold).length };
}

/* ---------- home ---------- */
async function home() {
  S.navOn = 'home'; trackView(S.sid, 'a', 'home');
  view(`<section><h1>Hello, ${esc(first(S.me.name))}</h1><div class="skel" aria-hidden="true"><i></i><i></i><i class="s"></i></div></section>`);
  busy(true);
  try {
    await Promise.all([freshRoster(), loadTodo()]);
    if (!S.roster.length && full()) { await run('adminRebuildRoster', {}, false); await loadRoster(); } // first run after migration
  } catch (e) { toast(e.message); } finally { busy(false); }
  const s = summary(), t = S.todo;
  const stat = (n, l) => `<div class="stat"><div class="n">${esc(n)}</div><div class="l">${esc(l)}</div></div>`;
  const today = (tab, icon, label, n, cls = '') => `<button type="button" class="${cls} ${n ? '' : 'is-zero'}" data-go="todo" data-tab="${tab}"><span class="tic" aria-hidden="true"><svg class="i"><use href="#${icon}"/></svg></span><span class="tl">${label}</span><span class="badge ${n ? '' : 'zero'}">${n}</span></button>`;
  const tile = (go, icon, label, n, cls = '') => `<button type="button" class="tile ${cls}" data-go="${go}"><span class="tic" aria-hidden="true"><svg class="i"><use href="#${icon}"/></svg></span>${label}${n != null ? ` <span class="badge ${n ? '' : 'zero'}">${n}</span>` : ''}</button>`;
  view(`<section><h1>Hello, ${esc(first(S.me.name))}</h1>
    <div class="inst hide" id="inst-home"><button class="link inl" type="button" id="inst-home-go">Add this app to your home screen</button><p class="hint hide" id="inst-home-help"></p></div>
    <div class="hsearch"><svg class="i" aria-hidden="true"><use href="#i-search"/></svg><label for="hq" class="sr-only">Find a member</label><input id="hq" type="search" placeholder="Name, BP or cell" autocomplete="off" enterkeyhint="search"><button type="button" id="hqgo">Search</button></div>
    <h2 class="sec">Today</h2>
    ${(full() ? t.payments.length + openCodes().length : 0) + t.approvals.length + t.requests.length ? '' : `<div class="card alldone"><span class="adk" aria-hidden="true">🎉</span><div><b>All done for today</b><p class="muted" style="margin:2px 0 0">Nothing is waiting. Thank you, ${esc(first(S.me.name))}.</p></div></div>`}
    <div class="today">
      ${today('payments', 'i-pay', `Payments to check${t.payments.some((x) => x.seenOnStatement) ? ` <span class="muted">· ${t.payments.filter((x) => x.seenOnStatement).length} in the bank</span>` : ''}`, t.payments.length, 'fin')}
      ${today('approvals', 'i-family', 'Family changes', t.approvals.length)}
      ${today('requests', 'i-candle', 'Support requests', t.requests.length)}${full() && openCodes().length ? today('codes', 'i-chat', 'Code requests', openCodes().length) : ''}${full() && (S.todo.credits || []).length ? today('credits', 'i-coins', 'Credit changes', S.todo.credits.length, 'fin') : ''}${full() && (S.todo.doubles || []).length ? today('doubles', 'i-coins', 'Possible doubles', S.todo.doubles.length, 'fin') : ''}</div>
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
    <div class="stats">${stat(s.active, 'Active members')}${s.waiting ? stat(s.waiting, 'Waiting list') : ''}${s.hold ? stat(s.hold, 'Support on hold') : ''}${homeCharts(s)}</div>
    <details class="more"><summary>More</summary><div class="menu">
      <button type="button" data-go="how">How-to videos <span>›</span></button>
      <button type="button" class="fin" data-go="add">Add a member <span>›</span></button>
      <button type="button" class="fin" data-go="report">Monthly report <span>›</span></button>
      <button type="button" data-go="send">WhatsApp messages <span>›</span></button>
      <button type="button" data-go="week">Weekly summary <span>›</span></button>
      <button type="button" data-go="notice">Member notice${S.soc.notice ? ' <span class="badge">On</span>' : ''} <span>›</span></button>
      <button type="button" data-go="dups">Listed twice <span>›</span></button>
      <button type="button" data-go="deposits">Bank deposits <span>›</span></button>
      <button type="button" data-go="ideas">Ideas and problems <span>›</span></button>
      <button type="button" data-go="log">Activity log <span>›</span></button>
      <button type="button" data-go="usage">${S.me.owner ? 'Insights' : 'How the app is doing'} <span>›</span></button>
      <button type="button" class="fin" data-go="errors">Problems <span>›</span></button>
      <button type="button" class="fin" data-go="helpcell">Help number <span>›</span></button>
      <button type="button" data-go="look">Colours <span>›</span></button>
      <button type="button" data-go="pin">Change my PIN <span>›</span></button>
      ${S.societies.length > 1 ? `<button type="button" data-go="switchsoc"><span>Switch society<br><span class="muted">${esc(S.soc.name || S.sid)}</span></span> <span>›</span></button>` : ''}
      ${S.me.owner ? '<button type="button" data-go="admins">Admins and PINs <span>›</span></button><button type="button" data-go="popiastats">Privacy and rules <span>›</span></button>' : ''}
      <button type="button" class="fin" data-go="tools">Repair tools <span>›</span></button>
      <button type="button" id="inst-adm" class="hide">Add this page to your home screen <span>›</span></button></div><p class="muted ver">Version ${esc(VERSION)}</p></details>
    <button class="btn alt" id="out" type="button">Sign out</button></section>`);
  S.cur = 'home'; S.filter = '';
  if (full()) curCallLine();
  const find = () => { const q = $('hq').value.trim(); findView(q); };
  $('hqgo').onclick = find; $('hq').onkeydown = (e) => { if (e.key === 'Enter') find(); };
  $('out').onclick = () => admin.signOut();
  showInstall();
  if (deferredInstall) { $('inst-adm').classList.remove('hide'); $('inst-adm').onclick = () => { deferredInstall.prompt(); deferredInstall = null; $('inst-adm').classList.add('hide'); }; }
}

/* ---------- to do ---------- */
async function todoView(tab) {
  S.tab = !full() && tab === 'payments' ? 'approvals' : tab || S.tab;
  view(`<section>${back()}<h1>To do</h1><div class="tabs">
    <button type="button" class="fin" data-tab="payments">Payments</button><button type="button" data-tab="approvals">Family</button><button type="button" data-tab="requests">Support</button><button type="button" class="fin" data-tab="codes">Codes</button></div>
    <button class="btn alt fin hide" type="button" id="bankbtn" data-go="bank">Match bank statement</button>
    <div id="thanksbox" aria-live="polite"></div><div id="todolist"><div class="skel"><i></i><i></i><i class="s"></i></div></div></section>`);
  S.cur = 'todo';
  await loadTodo().catch((e) => toast(e.message));
  renderTodo();
}
function renderTodo() {
  // The Credit tab is only there while credit changes wait for a second admin.
  const tabs = document.querySelector('.tabs');
  if (tabs && full() && (S.todo.credits || []).length && !tabs.querySelector('[data-tab="credits"]')) tabs.insertAdjacentHTML('beforeend', '<button type="button" class="fin" data-tab="credits">Credit</button>');
  // The Doubles tab: payments that may be the same money recorded twice, and those already dealt with.
  if (tabs && full() && ((S.todo.doubles || []).length || (S.dblDone || []).length || S.tab === 'doubles') && !tabs.querySelector('[data-tab="doubles"]')) tabs.insertAdjacentHTML('beforeend', '<button type="button" class="fin" data-tab="doubles">Doubles</button>');
  document.querySelectorAll('.tabs button').forEach((b) => {
    const k = b.getAttribute('data-tab'), n = k === 'codes' ? openCodes().length : (S.todo[k] || []).length;
    b.classList.toggle('on', k === S.tab);
    b.innerHTML = b.textContent.replace(/\d+$/, '').trim() + ` <span class="tc ${n ? '' : 'zero'}">${n}</span>`;
  });
  const list = S.todo[S.tab] || [], box = $('todolist');
  if (!box) return; // the admin moved to another page while the list was loading
  const bk = $('bankbtn'); if (bk) bk.classList.toggle('hide', S.tab !== 'payments' || !list.length);
  if (!list.length && S.tab !== 'doubles') { box.innerHTML = empty(); return; }
  if (S.tab === 'approvals') { box.innerHTML = appGroups(list); return; }
  if (S.tab === 'doubles') { box.classList.remove('splitmode'); box.innerHTML = dblList(list); return; }
  box.classList.toggle('splitmode', S.tab === 'payments' && wide());
  const onBank = S.tab === 'payments' ? seenToConfirm() : [];
  const bankBar = onBank.length ? `<div class="card onbankbar"><p><b>${onBank.length} ${onBank.length === 1 ? 'payment is' : 'payments are'} in the bank</b>: seen on the statement in the money check.</p><button class="btn" type="button" id="seen-go">Confirm the ${onBank.length} on the statement</button></div>` : '';
  if (S.tab === 'payments' && wide()) { box.innerHTML = bankBar + paySplit(list); seenWire(); loadThumbs(); autoReadProofs(); return; }
  box.innerHTML = bankBar + list.map((x, i) => (S.tab === 'payments' ? payCard(x, i) : S.tab === 'codes' ? codeCard(x, i) : S.tab === 'credits' ? creditCard(x, i) : reqCard(x, i))).join('');
  if (S.tab === 'payments') { seenWire(); loadThumbs(); autoReadProofs(); }
}
/** Waiting payments the bank statement shows arrived, that this admin may confirm (not cash they recorded themselves). */
function seenToConfirm() {
  const me = String(S.me.email || '').toLowerCase();
  return (S.todo.payments || []).filter((x) => x.seenOnStatement && String(x.recordedBy || '').toLowerCase() !== me);
}
function seenWire() { const b = $('seen-go'); if (b) b.onclick = confirmSeen; }
/** "Confirm the N on the statement": the statement decides. One by one on the server, with the usual 5-second undo first. */
async function confirmSeen() {
  const items = seenToConfirm(); if (!items.length) return;
  if (!(await askSure(`Confirm ${items.length} ${items.length === 1 ? 'payment' : 'payments'} that the bank statement shows: ${items.map((x) => x.no).join(', ')}?`, `Confirm ${items.length}`))) return;
  const before = S.todo.payments.slice();
  S.todo.payments = before.filter((x) => !items.includes(x)); renderTodo(); updateTitle();
  queueUndo(`Confirming ${items.length}…`,
    async () => {
      let ok = 0; const bad = [];
      for (const x of items) {
        try { const r = await run('adminDecidePayment', { no: x.no, decision: 'confirmed' }, false); ok += 1; if (r && r.thanks) addThanks(r.thanks); } catch (e) { bad.push(`${x.no}: ${e.message}`); }
      }
      toast(`${ok} confirmed${bad.length ? `, ${bad.length} not done` : ''}.`);
      if (bad.length) { failNote(bad.join(' · ')); await loadTodo(); if ($('todolist')) renderTodo(); updateTitle(); }
    },
    () => { S.todo.payments = before; renderTodo(); updateTitle(); });
}
/* ---------- payments on a laptop: the list on the left, the chosen payment on the right, keys C and R ---------- */
const WIDE = typeof matchMedia === 'function' ? matchMedia('(min-width: 900px)') : null;
const wide = () => !!(WIDE && WIDE.matches);
if (WIDE && WIDE.addEventListener) WIDE.addEventListener('change', () => { if (S.cur === 'todo' && $('todolist')) renderTodo(); });
S.sel = 0;
function paySplit(list) {
  S.sel = Math.max(0, Math.min(S.sel, list.length - 1));
  const x = list[S.sel];
  claimPay(x);
  const row = (p, i) => `<button type="button" class="srow${i === S.sel ? ' on' : ''}" data-sel="${i}" aria-current="${i === S.sel}"><b>${esc(p.no)} · ${R(p.amount)}</b><span class="muted">${esc(p.bp)} · ${esc(p.member)}</span>${p.seenOnStatement ? '<span class="chip ok">In the bank</span>' : ''}${checkingNow(p) ? `<span class="chip warn">${esc(p.checking.by)} is checking</span>` : ''}</button>`;
  return `<div class="split"><div class="slist" aria-label="Payments to check">${list.map(row).join('')}</div>
    <div class="sdetail">${payCard(x, S.sel)}<p class="muted keys">Keys: <kbd>C</kbd> confirm · <kbd>R</kbd> reject · <kbd>Z</kbd> undo · <kbd>↑</kbd> <kbd>↓</kbd> another payment</p></div></div>`;
}
/** Showing a payment on the right counts as opening it: other admins see who is checking it. */
function claimPay(x) {
  if (!x || claimPay.last === x.no) return; claimPay.last = x.no;
  run('adminChecking', { no: x.no }, false).then((r) => { if (r && r.by) toast(`${r.by} opened this payment ${ago(r.at)}. Maybe check a different one.`); }).catch(() => {});
}
/** On a phone there is no "shown on the right": opening a payment's proof (or reading it) counts as opening the payment. */
function phoneClaim(x) { if (x && S.cur === 'todo' && S.tab === 'payments' && !wide()) claimPay(x); }
function selPay(i) {
  const n = S.todo.payments.length; if (!n) return;
  S.sel = Math.max(0, Math.min(i, n - 1)); renderTodo();
  const r = document.querySelector('.srow.on'); if (r) r.scrollIntoView({ block: 'nearest' });
}
document.addEventListener('keydown', (ev) => {
  if (S.cur !== 'todo' || S.tab !== 'payments' || !wide() || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.target.closest && ev.target.closest('input, textarea, select, [contenteditable], #ask, #lb')) return;
  if (document.querySelector('#ask, #lb')) return;
  const k = ev.key.toLowerCase();
  if (k === 'arrowdown' || k === 'j') { ev.preventDefault(); selPay(S.sel + 1); }
  else if (k === 'arrowup' || k === 'k') { ev.preventDefault(); selPay(S.sel - 1); }
});
/** Waiting family changes, grouped by member; a group of two or more gets one "Approve all N" swipe. */
function appGroups(list) {
  const order = [], by = {};
  list.forEach((x, i) => { if (!by[x.bp]) { by[x.bp] = []; order.push(x.bp); } by[x.bp].push(i); });
  return order.map((bp) => {
    const idx = by[bp], first = list[idx[0]];
    const head = idx.length > 1 ? `<div class="card appall"><h2 style="margin-top:0">${esc(bp)} · ${esc(first.member)}</h2><p class="muted">${idx.length} changes are waiting for this member.</p>${swipe('appall', 0, bp, 'Approve all ' + idx.length)}</div>` : '';
    return head + idx.map((i) => appCard(list[i], i)).join('');
  }).join('');
}
/* ---------- possible doubles: two payments that may be the same money ---------- */
function dblSide(p, i, side) {
  const when = p.at ? fmtWhen(new Date(p.at)) : '';
  return `<div class="dside"><p><b>${esc(p.no)}</b> <span class="chip ${p.status === 'confirmed' ? 'ok' : 'warn'}">${esc(sc(p.status))}</span></p>
    <p class="muted">${p.by === 'the member' ? 'From the member' : 'Recorded by ' + esc(p.by)}${when ? ' · ' + esc(when) : ''}<br>Paid ${esc(p.paidOn)} · ${esc((p.items || []).map(itemText).join(', '))}</p>
    ${p.file ? `<button class="btn alt" type="button" data-file="${esc(p.file)}">Open proof</button>` : '<p class="muted">No proof (from the bank statement)</p>'}
    ${p.status === 'confirmed' ? `<button class="btn bad" type="button" data-dundo="${i}:${side}">Undo ${esc(p.no)}</button>` : '<p class="muted">Waiting for a check: reject it in Payments if it is the double.</p>'}</div>`;
}
function dblCard(x, i) {
  return `<div class="card dbl"><h3>${esc(x.member || x.bp)} · ${R(x.a.amount)} twice</h3>
    <p class="muted">${esc(x.bp)}${x.sameFile ? ' · <b class="bad-t">exactly the same proof file</b>' : ''}</p>
    <div class="dpair">${dblSide(x.a, i, 'a')}${dblSide(x.b, i, 'b')}</div>
    <button class="btn alt" type="button" data-dkeep="${i}">Both are real</button></div>`;
}
function dblList(list) {
  const done = S.dblDone || [];
  const row = (d) => `<div class="urow"><span><b>${esc((d.pair || []).join(' and '))}</b> · ${esc(d.bp)}<br><span class="muted">${d.decision === 'undone' ? `Undone ${esc(d.undone)}` : 'Both are real'}${d.reason ? ': ' + esc(d.reason) : ''} · ${esc(d.by)}${d.at ? ', ' + esc(fmtDate(new Date(d.at))) : ''}</span></span><span class="dpf">${d.proof ? `<button class="link inl" type="button" data-file="${esc(d.proof)}">Proof</button>` : ''}<button class="link inl" type="button" data-dproof="${esc(d.key)}">${d.proof ? 'Replace proof' : 'Add proof'}</button></span></div>`;
  return `<p class="muted">The same member and amount within 2 days, or paid on the same date. Open both proofs and compare. If it is the same money, undo the extra one: its credit comes off, and anything it paid is owed again.</p>
    ${list.length ? list.map(dblCard).join('') : '<div class="card"><p>No possible doubles right now.</p></div>'}
    ${done.length ? `<details class="card fold"><summary><h2>Done (${done.length})</h2></summary>${done.map(row).join('')}</details>` : ''}`;
}
/** Undo one payment of a pair: the server says what changes first, then the admin gives the reason and, if they like, a screenshot. */
async function dblUndo(i, side) {
  const x = (S.todo.doubles || [])[i]; if (!x) return;
  const p = x[side], other = x[side === 'a' ? 'b' : 'a'];
  let r; try { r = await run('adminUndoPayment', { no: p.no, dryRun: true }, 'Checking…'); } catch (e) { return toast(e.message); }
  const got = await askUndo(p.no, r, other.no); if (!got) return;
  let file = null;
  if (got.file) { try { file = await fileForUpload(got.file); } catch (e) { return toast(e.message); } }
  run('adminUndoPayment', { no: p.no, reason: got.reason, pair: other.no, file }, 'Undoing…').then((res) => {
    toast(`${p.no} undone${res.owes && res.owes.length ? ` · ${x.bp} owes ${res.owes.join(', ')} again` : ''}`);
    return loadTodo().then(renderTodo);
  }, (e) => toast(e.message));
}
function askUndo(no, r, other) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    const owes = (r.owes || []).length ? `<p class="warn">${esc(r.bp)} will owe ${esc(r.owes.join(', '))} again: the credit from ${esc(no)} already paid it.</p>` : '';
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">Undo ${esc(no)}?</h2>
      <p>${R(r.amount)} comes out of the money record. ${esc(r.bp)}'s credit goes down by ${R(r.took)} (to ${R(r.credit)}).</p>${owes}
      <label for="ask-i">Why?</label><input id="ask-i" autocomplete="off" value="${esc('Same money as ' + other)}">
      <label for="ask-f">Screenshot of the bank lines (if you have one)</label><input id="ask-f" type="file" accept="image/*,application/pdf">
      <p class="err hide" id="ask-e" role="alert"></p>
      <button type="button" class="btn bad" id="ask-ok">Undo it</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(d);
    const done = (v) => { d.remove(); resolve(v); };
    d.querySelector('#ask-ok').onclick = () => {
      const t = d.querySelector('#ask-i').value.trim();
      if (t.length < 3) { const e = d.querySelector('#ask-e'); e.textContent = 'Please say why (at least 3 letters).'; e.classList.remove('hide'); return; }
      done({ reason: t, file: d.querySelector('#ask-f').files[0] || null });
    };
    d.querySelector('#ask-no').onclick = () => done(null);
    d.querySelector('#ask-i').focus();
  });
}
/** Add or replace the proof on a pair already dealt with (for example the bank statement lines): pick a photo or PDF, then save. */
function dblProof(key) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*,application/pdf';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    let file; try { file = await fileForUpload(f); } catch (e) { return toast(e.message); }
    run('adminDoubleProof', { key, file }, 'Saving…').then(() => { toast('Proof saved.'); return loadTodo().then(renderTodo); }, (e) => toast(e.message));
  };
  inp.click();
}
async function dblKeep(i) {
  const x = (S.todo.doubles || [])[i]; if (!x) return;
  const note = await askText(`${x.a.no} and ${x.b.no} are both real?`, { label: 'Note (for example "two R75 on the statement")', ok: 'Both are real', required: false });
  if (note == null) return;
  run('adminDoubleKeep', { a: x.a.no, b: x.b.no, note }, 'Saving…').then(() => { toast('Kept both'); return loadTodo().then(renderTodo); }, (e) => toast(e.message));
}
/**
 * What an admin should check before confirming: the amount on the slip is not the payment's, or the same member has another
 * payment of the same amount within 2 days (the same money entered twice?), with a button to open that other proof.
 */
function payWarn(x) {
  const slip = x.read && !x.read.error ? slipNote(x.read, x) : '';
  const lines = (slip ? [esc(slip)] : []).concat((x.doubles || []).map((d) => `Possible double of <b>${esc(d.no)}</b> (${R(d.amount)}, ${d.by === 'the member' ? 'the member' : esc(d.by)}${d.status === 'confirmed' ? ', confirmed' : ''}).${d.file ? ` <button class="link inl" type="button" data-file="${esc(d.file)}">Open its proof</button>` : ''}`));
  return lines.length ? `<div class="warn dbl">${lines.map((t) => '⚠ ' + t).join('<br>')}</div>` : ''; // one box: the card must stay under 700px
}
function payCard(x, i) {
  // What a slip says is kept on the payment once read (here, or in Record proofs): show it without reading again.
  if (!x.read && x.proofRead && Array.isArray(x.proofRead.amounts)) x.read = { refs: [], dates: [], times: [], ...x.proofRead };
  const isImg = x.file && !/\.pdf(\?|$)/i.test(x.file);
  // No proof yet (recorded from the statement, or sent without one): a full admin can add it, for example a picture of the bank line.
  const addProof = !x.file && !x.driveUrl && full() ? `<details class="fold addproof"><summary>Add proof</summary><label for="apf${i}">Photo or PDF (for example the bank statement line)</label><input id="apf${i}" type="file" accept="image/*,application/pdf"><button class="btn" type="button" data-addproof="${i}">Save the proof</button></details>` : '';
  const proof = (isImg ? `<button type="button" class="pthumb" data-file="${esc(x.file)}" data-thumb="${esc(x.file)}" aria-label="Open the proof of payment"><span class="pth">Loading proof…</span></button>` : slipBtn(x, 'View proof of payment'))
    + (x.proofAddedBy ? `<p class="muted pgrey">Proof added by ${esc(x.proofAddedBy)}</p>` : '') + addProof;
  return `<div class="card pay"><h2 style="margin-top:0">${esc(x.member)} · ${R(x.amount)}</h2>
    ${proof}
    <p class="pfor">${x.plan ? '' : `<b>${esc((x.items || []).map(itemText).join(', '))}</b><br>`}Paid ${esc(x.paidOn || '')}${x.method ? ' · ' + esc(methodLabel(x.method)) : ''}</p>
    <p class="muted pgrey">${esc(x.no)} · ${esc(x.bp)}${!x.plan && x.from && x.from !== x.member ? ' · From ' + esc(x.from) : ''} · Sent ${esc(fmtWhen(x.receivedAt))}</p>
    ${x.seenOnStatement ? `<p class="onbank">✓ In the bank: seen on the statement ${esc(x.seenOnStatement.from)} to ${esc(x.seenOnStatement.to)}${x.seenOnStatement.by ? ` (checked by ${esc(x.seenOnStatement.by)})` : ''}</p>` : ''}
    <div id="pw${i}">${payWarn(x)}</div>
    ${checkingNow(x) ? `<p class="chk">👀 ${esc(x.checking.by)} is checking this (${esc(ago(x.checking.at))})</p>` : ''}
    ${x.plan ? `${planHtml(x.plan, S.soc.levy)}${x.recordedBy ? `<p class="psrc">${esc(sourceText(x))}${x.bankRef ? ` · Name on the bank: ${esc(x.bankRef)}` : ''}</p>` : ''}` : x.checks ? `<div class="warn">${esc(x.checks)}</div>` : ''}
    ${x.file ? `<div class="readout" id="ro${i}">${x.read ? readoutHtml(x) : `<button class="btn alt" type="button" data-readproof="${i}">Read the proof</button>`}</div>` : ''}
    <button class="btn bad" type="button" data-pay="${i}" data-d="rejected">Reject</button>${swipe('pay', i, 'confirmed', 'Slide to confirm')}</div>`;
}
/** "Read the proof": what the proof itself says, next to the payment (proofread.js). Only a help for the admin. */
function readoutHtml(x) {
  if (x.read.error) return `<p class="muted">${esc(x.read.error)}</p>`;
  const f = x.read, c = compare({ refs: [], ...f }, x), mark = { ok: '✓', differs: '✗', none: '?' };
  const row = (k, v, label, found) => `<li class="ro-${v}"><b>${mark[v]}</b> ${label}: ${v === 'none' ? 'not found on the proof' : esc(found)}${v === 'ok' ? ' (same)' : v === 'differs' ? ' (different)' : ''}</li>`;
  const day = (d) => fmtDate(new Date(d + 'T12:00:00'));
  // One line on the card (it must stay under 700px); the full reading opens with a tap.
  const bit = (v, t) => `<span class="ro-${v}">${mark[v]} ${esc(t)}</span>`;
  const line = [bit(c.amount, f.amounts.length ? f.amounts.map(R).join(', ') : 'amount'), bit(c.date, (f.dates || []).length ? day(f.dates[0]).replace(/ \d{4}$/, '') : 'date'), bit(c.ref, (f.refs || []).length ? f.refs[0] : 'ref')].join(' · ');
  return `<details class="fold ro-fold"><summary>Slip: ${line}</summary><ul class="ro">${row('a', c.amount, 'Amount', f.amounts.map(R).join(', '))}${row('r', c.ref, 'Reference', (f.refs || []).join(', '))}${row('d', c.date, 'Date', (f.dates || []).map(day).join(', '))}${(f.times || []).length ? `<li><b>·</b> Time: ${esc(f.times.join(', '))}</li>` : ''}${f.ref ? `<li><b>·</b> Reference typed by the payer: ${esc(f.ref)}</li>` : ''}</ul>
    <p class="muted">Machine reading can be wrong. Always look at the proof yourself.</p></details>`;
}
async function readProofFor(i, btn) {
  const x = S.todo.payments[i]; if (!x || !x.file) return;
  if (btn) { btn.disabled = true; btn.textContent = 'Reading… (the first time takes longer)'; }
  try {
    const r = await run('adminFileLink', { path: x.file }, false);
    x.read = await readProof(r.url, /\.pdf(\?|$)/i.test(x.file));
    // Kept on the payment for the money check: the reference links the bank line, the time orders payments within a day.
    if (!x.read.error) runBg('adminSaveProofFacts', { no: x.no, facts: { amounts: x.read.amounts, dates: x.read.dates, times: x.read.times, ref: x.read.ref } }, (r) => {
      const m = sameSlipMsg(x.no, r); if (!m) return;
      x.checks = [x.checks, m].filter(Boolean).join('; '); toast(m); const w2 = $('pw' + i); if (w2) w2.innerHTML = payWarn(x);
    });
  } catch (e) { x.read = { error: 'Could not read this proof. Look at it yourself.' }; }
  const box = $('ro' + i); if (box) box.innerHTML = readoutHtml(x);
  const w = $('pw' + i); if (w) w.innerHTML = payWarn(x);
}
/** Read the proofs on the payment cards by themselves, one at a time, while the cards are showing (no tap needed). */
let autoReading = false;
async function autoReadProofs() {
  if (autoReading) return; autoReading = true;
  try {
    for (;;) {
      const list = (S.todo && S.todo.payments) || [];
      const i = list.findIndex((x, k) => x.file && !x.read && !x.autoTried && $('ro' + k));
      if (i < 0) break;
      list[i].autoTried = true;
      const btn = document.querySelector(`[data-readproof="${i}"]`);
      await readProofFor(i, btn);
    }
  } finally { autoReading = false; }
}
/** Proof-of-payment pictures on the payment cards: fetched a few at a time, tapping one opens the large view. */
async function loadThumbs() {
  const todo = [...document.querySelectorAll('[data-thumb]:not([data-done])')];
  let n = 0;
  const worker = async () => {
    while (n < todo.length) {
      const b = todo[n++]; b.dataset.done = '1';
      try {
        const r = await run('adminFileLink', { path: b.dataset.thumb }, false);
        if (!r || !r.url || !document.body.contains(b)) continue;
        const img = new Image(); img.alt = 'Proof of payment';
        img.onload = () => { b.textContent = ''; b.appendChild(img); };
        img.onerror = () => { b.textContent = 'View proof of payment'; b.classList.add('nothumb'); };
        img.src = r.url;
      } catch { b.textContent = 'View proof of payment'; b.classList.add('nothumb'); }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}
/** A credit change waiting for a second full admin (adminCreditDecide). */
function creditCard(x, i) {
  const mine = x.recordedByEmail === S.me.email;
  return `<div class="card"><h2 style="margin-top:0">${esc(x.bp)} · ${esc(x.member || '')}</h2>${kv([['Change', `${x.amount < 0 ? 'Take off' : 'Add'} ${R(Math.abs(x.amount))}`], ['Why', x.reason], ...(x.ref ? [['Payment', x.ref]] : []), ['Asked by', `${x.recordedBy} · ${fmtWhen(x.at)}`]])}
    ${mine ? '<p class="muted">You asked for this. A different full admin must confirm it.</p>' : `<button class="btn" type="button" data-credit="${i}" data-ok="1">Confirm</button><button class="btn alt" type="button" data-credit="${i}" data-ok="0">Not accepted</button>`}</div>`;
}
function decideCredit(i, ok) {
  const x = S.todo.credits[i]; if (!x) return;
  const note = ok ? '' : prompt('Why is it not accepted?') || '';
  if (!ok && note.trim().length < 3) return toast('Say why it is not accepted.');
  run('adminCreditDecide', { no: x.no, decision: ok ? 'confirmed' : 'rejected', note }, 'Saving…').then((r) => {
    S.todo.credits.splice(i, 1); toast(ok ? `Done${r.usedFor && r.usedFor.length ? ': paid ' + r.usedFor.join(', ') + ' from it' : ''}` : 'Not accepted'); renderTodo(); updateTitle();
  }, (e) => toast(e.message));
}
/** A member asked for a new secret code: one tap makes it, then the admin sends it on WhatsApp to the number on file. */
function codeCard(x, i) {
  if (x.sent) return `<div class="card"><h2 style="margin-top:0">${esc(x.member)}</h2><p class="ok">The new code is ready. Send it to ${esc(first(x.member))} on WhatsApp. The old code no longer works.</p><a class="btn wa" href="${esc(x.wa)}" target="_blank" rel="noopener">WhatsApp ${esc(first(x.member))}</a></div>`;
  return `<div class="card"><h2 style="margin-top:0">${esc(x.member)}</h2>${kv([['BP number', x.bp], ['Asked', fmtWhen(x.at)]])}
    <p class="muted">Asked for a new secret code. It goes to the WhatsApp number we have on file.</p>
    <button class="btn" type="button" data-codesend="${i}">Make a new code</button><button class="btn alt" type="button" data-codeno="${i}">Close without sending</button></div>`;
}
function sendCode(i) {
  const x = S.todo.codes[i]; if (!x || x.sent) return;
  run('adminMember', { bp: x.bp, op: 'code' }, 'Making a new code…').then((r) => { x.sent = true; x.wa = r.invite; renderTodo(); updateTitle(); }, (e) => toast(e.message));
}
function dismissCode(i) {
  const x = S.todo.codes[i]; if (!x) return;
  run('adminMember', { bp: x.bp, op: 'dismissCodeRequest' }, 'Closing…').then(() => { S.todo.codes.splice(i, 1); renderTodo(); updateTitle(); }, (e) => toast(e.message));
}
/** How long the member's family list would be once this change (and the ones before it for the same member) is approved. */
function listAfter(x, i) {
  const e = (S.roster || []).find((r) => r.bp === x.bp); if (!e) return null;
  const step = (y) => (y.kind === 'remove' ? -1 : 1);
  const before = (S.todo.approvals || []).slice(0, i).filter((y) => y.bp === x.bp).reduce((a, y) => a + step(y), 0);
  return Math.max(0, Number(e.fam || 0) + before + step(x));
}
function appCard(x, i) {
  const n = listAfter(x, i);
  return `<div class="card"><h2 style="margin-top:0">${esc(x.person.name)}</h2>
    ${kv([['Member', x.bp + ' · ' + x.member], ['Relationship', x.person.relationship], ['As', x.person.role === 'next-of-kin' ? 'Next of kin' : 'Dependant'], ...(x.person.cell ? [['Cellphone', x.person.cell]] : []), ['Keyed in by', x.keyedBy], ['Sent', fmtWhen(x.submittedAt)], ...(n ? [['List after', `${n} of 14${n > 14 ? ' (too many: the list holds 14)' : ''}`]] : [])])}
    <button class="btn bad" type="button" data-app="${i}" data-ok="0">Reject</button>${swipe('app', i, '1', 'Slide to approve')}</div>`;
}
function reqCard(x, i) {
  const st = x.status;
  return `<div class="card"><h2 style="margin-top:0">${esc(x.no)} · ${esc(x.person)}</h2>
    ${kv([['Member', x.bp + ' · ' + x.member], ['Who passed away', `${x.person} (${x.role === 'Main member' ? 'main member' : x.relationship || x.role})`], ['Date of death', x.dateOfDeath], ['Reported by', x.claimant + ' · ' + x.claimantCell], ['Received', fmtWhen(x.receivedAt)], ['Status', sc(st)], ['Approved by', x.approvedBy], ['Contribution', x.callId]])}
    ${x.passed ? `<ul class="checks ok">${x.passed.split('; ').map((c) => `<li>✓ ${esc(c)}</li>`).join('')}</ul>` : ''}
    ${x.checks ? `<ul class="checks bad">${x.checks.split('; ').map((c) => `<li>✗ ${esc(c)}</li>`).join('')}</ul>` : ''}
    ${x.keyedBy && x.keyedBy !== 'Member' ? `<p class="muted">Reported by ${esc(x.keyedBy)} for the member.</p>` : ''}
    ${slipBtn(x, 'View death certificate')}
    <a class="btn wa" href="tel:${esc(x.claimantCell)}">Phone ${esc(first(x.claimant))}</a>
    <div class="fin">
      <label class="check"><input type="checkbox" id="ph${i}" ${x.phoned ? 'checked' : ''}><span>I phoned the member</span></label>
      <label for="st${i}">Status</label><select id="st${i}">${['pending', 'approved', 'disputed', 'rejected'].map((s) => `<option value="${s}"${s === st ? ' selected' : ''}>${sc(s)}</option>`).join('')}</select>
      ${st === 'pending' ? `<label for="id${i}">ID number on the death certificate</label><input id="id${i}" inputmode="numeric" maxlength="13">
        <label for="cn${i}">Full names and surname on the death certificate</label><input id="cn${i}" autocomplete="off">
        <label class="check"><input type="checkbox" id="sc${i}"><span>Same person: I checked with the member (only needed if the names differ)</span></label>` : ''}
      ${st === 'approved' ? payoutPanel(x, i) + `<button class="btn alt" type="button" data-notice="${i}">Make a death notice picture</button>` : ''}
    </div>
    <label for="nt${i}">Note (optional)</label><input id="nt${i}">
    <button class="btn" type="button" data-req="${i}">Save</button></div>`;
}
/** Paying the family: filled in by one admin, approved by every approver, then recorded with the bank reference. */
const approvers = () => (S.soc.payoutApprovers || []).filter((a) => a && a.email);
const amApprover = () => approvers().some((a) => a.email === S.me.email);
function payoutPanel(x, i) {
  const got = collectedNow(x.callId), limit = Number(S.soc.payout || 15000), most = Math.min(limit, got.amount);
  const p = x.payout, list = approvers();
  const form = (v) => `<label for="pa${i}">Amount for the family (R)</label><input id="pa${i}" inputmode="numeric" value="${esc(v.amount || most || '')}">
    <label for="pt${i}">Paid to (name)</label><input id="pt${i}" value="${esc(v.paidTo || x.claimant || '')}">
    <label for="pk${i}">Bank and account number</label><input id="pk${i}" value="${esc(v.account || '')}" autocomplete="off">
    <label for="pv${i}">How is the family paid?</label><select id="pv${i}" data-pvsel="${i}"><option value="">Straight from the society's account</option>${list.map((a) => `<option value="${esc(a.email)}" ${v.via && v.via.email === a.email ? 'selected' : ''}>Through ${esc(a.name)}</option>`).join('')}</select>
    <div id="pfw${i}" ${v.via ? '' : 'hidden'}><label for="pf${i}">Bank fees for that admin (R)</label><input id="pf${i}" inputmode="numeric" value="${esc(v.fee ?? 50)}"><p class="muted">The society pays that admin the amount plus their bank fees, and the admin pays the family and sends proof. Only the admins are on the society's bank profile, so members never see its balance.</p></div>
    <button class="btn" type="button" data-pp="${i}">${p ? 'Save: approvals start again' : 'Send to the approvers'}</button>`;
  const head = `<h2 class="sec">Pay the family</h2><div class="card infocard">${kv([['Collected so far', `${R(got.amount)} from ${got.n} members`], ['Family receives', `${R(most)} (what was collected, up to ${R(limit)})`]])}</div>`;
  if (list.length < 2) return head + `<p class="err">${S.me.owner ? 'First choose who approves payouts, under Admins and PINs.' : 'The owner must first choose who approves payouts.'}</p>`;
  if (!p) return head + form({});
  const has = (a) => (p.approvals || []).find((y) => y.email === a.email);
  const agreed = list.every(has);
  const mine = amApprover() && !has({ email: S.me.email });
  const viaTxt = p.via ? `${p.via.name}: the society pays ${R(p.amount + Number(p.fee || 0))} (${R(p.amount)} + ${R(p.fee || 0)} bank fees)` : 'Straight from the society\'s account';
  const iFilled = p.preparedByEmail === S.me.email;
  const changed = p.accountWas ? `<p class="err">The bank account was changed${p.accountChangedBy ? ` by ${esc(p.accountChangedBy)}` : ''}: it was ${esc(p.accountWas)}. Check the new account with the family before you approve.</p>` : '';
  return head + `<div class="card">${kv([['Amount', R(p.amount)], ['Paid to', p.paidTo], ['Account', p.account], ['Paid through', viaTxt], ['Filled in by', `${p.preparedBy}, ${fmtWhen(p.preparedAt)}`]])}${changed}
    ${list.map((a) => { const y = has(a); return `<div class="urow"><span>${y ? '✓' : '○'} <b>${esc(a.name)}</b></span><span class="${y ? 'chip ok' : 'chip warn'}">${y ? 'Approved ' + esc(fmtDate(y.at)) : 'Waiting'}</span></div>`; }).join('')}</div>
    ${mine ? `<button class="btn ok" type="button" data-pap="${i}">I approve this payout</button>` : ''}
    ${agreed && iFilled ? `<p class="ok">✓ Everyone approved.</p><p class="muted">You filled in this payout, so a different full admin pays it at the bank and records the reference.</p>`
      : agreed ? (p.via ? `<p class="ok">✓ Everyone approved. Pay ${esc(R(p.amount + Number(p.fee || 0)))} to ${esc(p.via.name)} at the bank (${esc(R(p.amount))} for the family + ${esc(R(p.fee || 0))} bank fees), then type the reference here. ${esc(p.via.name)} then pays the family and sends the proof.</p>
      <label for="br${i}">Bank payment reference</label><input id="br${i}"><button class="btn" type="button" data-ppd="${i}">The society has paid ${esc(p.via.name)}</button>`
      : `<p class="ok">✓ Everyone approved. Pay ${esc(R(p.amount))} at the bank, then type the reference here.</p>
      <label for="br${i}">Bank payment reference</label><input id="br${i}"><button class="btn" type="button" data-ppd="${i}">The family has been paid</button>`)
      : `<p class="muted">Money is sent only after everyone has approved.</p>`}
    <details class="card fold"><summary><h2>Change the payout</h2></summary>${form(p)}</details>`;
}
document.addEventListener('change', (ev) => { const s = ev.target.closest && ev.target.closest('[data-pvsel]'); if (s) { const w = $('pfw' + s.dataset.pvsel); if (w) w.hidden = !s.value; } });
function payoutAct(d, t) {
  const i = Number(d.pp ?? d.pap ?? d.ppd), x = S.todo.requests[i]; if (!x) return;
  const back2 = (msg) => () => { toast(msg); todoView('requests'); };
  if (d.pp != null) return run('adminPayoutPrepare', { no: x.no, amount: Number($('pa' + i).value), paidTo: $('pt' + i).value, account: $('pk' + i).value, ...($('pv' + i).value ? { via: $('pv' + i).value, fee: Number($('pf' + i).value || 0) } : {}) }, 'Saving…').then(back2('Sent to the approvers'), (e) => toast(e.message));
  if (d.pap != null) return twoStep(t, () => run('adminPayoutApprove', { no: x.no, version: x.payout.version }, 'Saving…').then((r) => back2(r.agreed ? 'Approved. Everyone has approved: it can be paid.' : 'Approved')(), (e) => toast(e.message)));
  return twoStep(t, () => run('adminPayoutPaid', { no: x.no, bankRef: $('br' + i).value }, 'Saving…').then(() => { toast(x.payout && x.payout.via ? `Saved: the society paid ${x.payout.via.name}. Add the proof the family was paid under Contributions.` : 'Paid. It is in the money ledger. Add the proof under Contributions.'); callsView(); }, (e) => toast(e.message)));
}
function addThanks(t) {
  const d = document.createElement('div'); d.className = 'card thanks';
  d.innerHTML = `<div class="tkhead"><span class="tkok" aria-hidden="true">✓</span><div><h2 style="margin:0">Payment confirmed</h2><p class="muted" style="margin:4px 0 0">${esc(t.name)}</p></div></div><p>Send a quick thank-you so they know their payment was received.</p><a class="btn wa" href="${esc(t.wa)}" target="_blank" rel="noopener">Send thank-you on WhatsApp</a><button class="btn alt" type="button">Close</button>`;
  d.querySelector('a').addEventListener('click', () => setTimeout(() => d.remove(), 1500));
  d.querySelector('button').onclick = () => d.remove();
  const box = $('thanksbox'); if (box) box.appendChild(d);
}
/**
 * The slip or certificate: uploaded in this app (opened with a 10-minute link), or brought over from the old app
 * (a Google Drive link, opened in Drive with the admin's own Google access, or a note such as "Cash receipt 007").
 */
function slipBtn(x, label) {
  if (x.file) return `<button class="btn alt" type="button" data-file="${esc(x.file)}">${esc(label)}</button>`;
  const old = String(x.driveUrl || '');
  if (/^https:\/\/(drive|docs)\.google\.com\//.test(old)) return `<a class="btn alt" href="${esc(old)}" target="_blank" rel="noopener noreferrer">${esc(label)} (Google Drive)</a>`;
  return old ? `<p class="muted">Slip: ${esc(old)}</p>` : '';
}
function slipLink(x) {
  if (x.file) return ` · <button class="lnk" type="button" data-file="${esc(x.file)}">View</button>`;
  const old = String(x.driveUrl || '');
  if (/^https:\/\/(drive|docs)\.google\.com\//.test(old)) return ` · <a class="lnk" href="${esc(old)}" target="_blank" rel="noopener noreferrer">View</a>`;
  return old ? ` · ${esc(old)}` : '';
}
/** A chosen photo or PDF as { type, data } (base64). Large photos are shrunk like on the member page. */
/** What the shared record form (record.js) needs from this page. */
const recDeps = { run: (...a) => run(...a), toast: (m) => toast(m), askSure: (...a) => askSure(...a), fileForUpload: (f) => fileForUpload(f) };
function fileForUpload(f) {
  return new Promise((ok, bad) => {
    if (!/^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(f.type)) return bad(new Error('Please use a photo or a PDF file.'));
    const r = new FileReader();
    r.onerror = () => bad(new Error('The file could not be read. Please try again.'));
    r.onload = () => {
      if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size <= 700e3) return ok({ type: f.type, data: String(r.result).split(',')[1] });
      const img = new Image();
      img.onerror = () => ok({ type: f.type, data: String(r.result).split(',')[1] });
      img.onload = () => {
        const k = Math.min(1, 1400 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        ok({ type: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.82).split(',')[1] });
      };
      img.src = String(r.result);
    };
    r.readAsDataURL(f);
  });
}
/** Which payments other admins are checking now (to notice a change). */
const checkingMarks = () => S.todo.payments.filter(checkingNow).map((x) => x.no + ':' + x.checking.by).join(',');
/** Another admin opened this payment in the last 10 minutes. */
function checkingNow(x) {
  const c = x && x.checking; if (!c || !c.by) return false;
  const t = c.at && c.at.toMillis ? c.at.toMillis() : new Date(c.at).getTime();
  return c.email !== S.me.email && Date.now() - t < 10 * 60e3;
}
function ago(v) { const t = v && v.toMillis ? v.toMillis() : new Date(v).getTime(), m = Math.max(0, Math.round((Date.now() - t) / 60e3)); return m < 1 ? 'just now' : `${m} min ago`; }
async function openFile(path) {
  // Opening a payment's proof marks it "being checked" so other admins pick a different one.
  const pay = /\/payments\/(P-\d+)\//.exec(path || '');
  if (pay) run('adminChecking', { no: pay[1] }, false).then((r) => { if (r && r.by) toast(`${r.by} opened this payment ${ago(r.at)}. Maybe check a different one.`); }).catch(() => {});
  try {
    const r = await run('adminFileLink', { path }, 'Opening…');
    if (/\.pdf(\?|$)/i.test(path)) { window.open(r.url, '_blank', 'noopener'); return; }
    openLightbox(r.url);
  } catch (e) { toast(e.message); }
}
/** A short question that opens inside the app (never the browser's pop-up box). Resolves to the text, or null if cancelled. */
function askText(title, { label = '', value = '', ok = 'Save', required = true, danger = false } = {}) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">${esc(title)}</h2>${label ? `<label for="ask-i">${esc(label)}</label>` : ''}<input id="ask-i" autocomplete="off" value="${esc(value)}"><p class="err hide" id="ask-e" role="alert"></p><button type="button" class="btn${danger ? ' bad' : ''}" id="ask-ok">${esc(ok)}</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(d);
    const input = d.querySelector('#ask-i');
    const done = (v) => { document.removeEventListener('keydown', key, true); d.remove(); resolve(v); };
    const submit = () => { const t = input.value.trim(); if (required && t.length < 3) { const e = d.querySelector('#ask-e'); e.textContent = 'Please type at least 3 letters.'; e.classList.remove('hide'); input.focus(); return; } done(t); };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(null); } else if (e.key === 'Enter' && document.activeElement === input) { e.preventDefault(); submit(); } };
    document.addEventListener('keydown', key, true);
    d.querySelector('#ask-ok').onclick = submit;
    d.querySelector('#ask-no').onclick = () => done(null);
    d.onclick = (e) => { if (e.target === d) done(null); };
    input.focus(); input.select();
  });
}
/** One family person: what can be done, in a bottom sheet. Resolves to 'fix' | 'nok' | 'cell' | 'rm' or null. */
function personSheet(p) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    const nok = p.role === 'next-of-kin';
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">${esc(p.name)}</h2><p class="muted">${nok ? 'Next of kin' : 'Dependant'}${p.relationship ? ' · ' + esc(p.relationship) : ''}</p>
      <button type="button" class="btn alt" data-a="fix">Fix name</button>${nok ? '' : '<button type="button" class="btn alt" data-a="nok">Make next of kin</button>'}${nok ? '<button type="button" class="btn alt" data-a="cell">Change cellphone</button>' : ''}<button type="button" class="btn alt bad" data-a="rm">Remove</button><button type="button" class="btn alt" data-a="">Cancel</button></div>`;
    document.body.appendChild(d);
    const done = (v) => { document.removeEventListener('keydown', key, true); d.remove(); resolve(v || null); };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
    document.addEventListener('keydown', key, true);
    d.querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => done(b.dataset.a); });
    d.onclick = (e) => { if (e.target === d) done(null); };
  });
}
/** A plain yes/no question in the same bottom sheet. */
function askSure(title, ok) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">${esc(title)}</h2><button type="button" class="btn" id="ask-ok">${esc(ok)}</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(d);
    const done = (v) => { d.remove(); resolve(v); };
    d.querySelector('#ask-ok').onclick = () => done(true); d.querySelector('#ask-no').onclick = () => done(false); d.onclick = (e) => { if (e.target === d) done(false); };
  });
}
/** The slip opens large on this page. Pinch to zoom on a phone, or tap the picture to zoom in and out. */
function openLightbox(url) {
  closeLightbox();
  const d = document.createElement('div'); d.id = 'lb'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Proof of payment');
  d.innerHTML = `<div class="lbbar"><button type="button" class="btn" data-lbclose="1">Close</button><button type="button" class="btn alt" data-zoom="1">Zoom</button><a class="btn alt" href="${esc(url)}" target="_blank" rel="noopener">Open in new tab</a></div><div class="lbbox"><img alt="Proof of payment" src="${esc(url)}"></div>`;
  d.querySelector('img').onerror = () => { closeLightbox(); window.open(url, '_blank', 'noopener'); };
  d.querySelector('img').onclick = zoomToggle;
  document.body.appendChild(d);
  d.querySelector('button').focus();
}
function zoomToggle() { const i = document.querySelector('#lb img'); if (i) i.classList.toggle('big'); }
function closeLightbox() { const d = $('lb'); if (d) d.remove(); }

/* ---------- swipe to confirm, and 5 seconds to undo ---------- */
function swipe(kind, i, val, label) {
  return `<div class="swipe" role="button" tabindex="0" aria-label="${esc(label)}. Or press Enter." data-sw="${kind}" data-i="${i}" data-v="${esc(val)}"><span class="swt">${esc(label)}</span><span class="swk" aria-hidden="true">›</span></div>`;
}
function swipeDone(el) {
  if (el.dataset.sw === 'pay') return decidePay(Number(el.dataset.i), el.dataset.v);
  if (el.dataset.sw === 'appall') return decideAppGroup(el.dataset.v);
  return decideApp(Number(el.dataset.i), el.dataset.v === '1');
}
let drag = null;
document.addEventListener('pointerdown', (ev) => {
  const k = ev.target.closest('.swk'); if (!k) return;
  const el = k.parentElement; drag = { el, k, x0: ev.clientX, max: el.clientWidth - k.offsetWidth - 8 };
  k.setPointerCapture(ev.pointerId); el.classList.add('drag'); ev.preventDefault();
});
document.addEventListener('pointermove', (ev) => {
  if (!drag) return;
  const dx = Math.max(0, Math.min(drag.max, ev.clientX - drag.x0));
  drag.dx = dx; drag.k.style.transform = `translateX(${dx}px)`; drag.el.style.setProperty('--p', dx / drag.max);
});
const endDrag = () => {
  if (!drag) return;
  const { el, k, dx = 0, max } = drag; drag = null; el.classList.remove('drag');
  if (dx >= max * 0.85) { k.style.transform = `translateX(${max}px)`; if (navigator.vibrate) navigator.vibrate(30); swipeDone(el); }
  else { k.style.transform = ''; el.style.setProperty('--p', 0); }
};
document.addEventListener('pointerup', endDrag); document.addEventListener('pointercancel', endDrag);
document.addEventListener('keydown', (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.classList && ev.target.classList.contains('swipe')) { ev.preventDefault(); swipeDone(ev.target); } });

let U = null;
function queueUndo(msg, commit, undo) {
  flushUndo();
  U = { commit, undo, t: setTimeout(flushUndo, 5000) };
  let b = $('undo'); if (!b) { b = document.createElement('div'); b.id = 'undo'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
  b.innerHTML = `<span>${esc(msg)}</span><button type="button" data-undo="1">Undo</button>`;
}
/** A failed action stays on screen until closed, so nobody thinks it worked when the item comes back. */
function failNote(m) {
  let b = $('failnote');
  if (!b) { b = document.createElement('div'); b.id = 'failnote'; b.setAttribute('role', 'alert'); document.body.appendChild(b); }
  b.innerHTML = `<b>Not saved.</b> ${esc(m)} <button type="button" id="failnote-x">Close</button>`;
  $('failnote-x').onclick = () => b.remove();
}
function flushUndo() {
  if (!U) return; const u = U; U = null; clearTimeout(u.t);
  const b = $('undo'); if (b) b.remove();
  S.inflight = Promise.resolve(u.commit()).catch((e) => { failNote(e.message); if ($('todolist')) todoView(S.tab); });
}
function doUndo() {
  if (!U) return; const u = U; U = null; clearTimeout(u.t);
  const b = $('undo'); if (b) b.remove();
  u.undo(); toast('Undone. Nothing was saved.');
}
function decidePay(i, d, onUndo) {
  const x = S.todo.payments[i]; if (!x) return;
  S.todo.payments.splice(i, 1); if ($('todolist')) renderTodo(); updateTitle();
  queueUndo(`${x.no} ${d === 'confirmed' ? 'confirmed' : 'rejected'}`,
    () => run('adminDecidePayment', { no: x.no, decision: d }, false).then((r) => { if (r.thanks) addThanks(r.thanks); }),
    () => { S.todo.payments.splice(i, 0, x); if ($('todolist')) renderTodo(); updateTitle(); if (onUndo) onUndo(); });
}
function decideApp(i, ok) {
  const x = S.todo.approvals[i]; if (!x) return;
  S.todo.approvals.splice(i, 1); renderTodo(); updateTitle();
  queueUndo(ok ? 'Approving…' : 'Rejecting…',
    () => run('adminDecideApproval', { id: x.id, approve: ok }, false),
    () => { S.todo.approvals.splice(i, 0, x); renderTodo(); updateTitle(); });
}

/** Approve every waiting change for one member at once (up to 30), with the same 5-second undo for the whole batch. */
function decideAppGroup(bp) {
  const before = S.todo.approvals.slice(), items = before.filter((x) => x.bp === bp).slice(0, 30); if (!items.length) return;
  S.todo.approvals = before.filter((x) => !items.includes(x)); renderTodo(); updateTitle();
  queueUndo(`Approving ${items.length}…`,
    async () => {
      const r = await run('adminDecideApproval', { ids: items.map((x) => x.id), approve: true }, false);
      const res = r.results || [], other = res.filter((x) => !x.ok && /different admin/.test(x.reason || '')).length, bad = res.filter((x) => !x.ok && !/different admin/.test(x.reason || ''));
      toast(`${r.done == null ? items.length : r.done} approved${other ? `, ${other} needs a different admin` : ''}${bad.length ? `, ${bad.length} not done` : ''}`);
      if (bad.length) failNote(bad[0].reason);
      if (r.skipped) { await loadTodo(); if ($('todolist')) renderTodo(); updateTitle(); }
    },
    () => { S.todo.approvals = before; renderTodo(); updateTitle(); });
}

/* ---------- live counts, tab title, dark-mode-safe charts ---------- */
const openCodes = () => S.todo.codes.filter((c) => !c.sent);
const todoCount = () => S.todo.payments.length + S.todo.approvals.length + S.todo.requests.length + openCodes().length + (S.todo.credits || []).length;
function updateTitle() { const n = S.me ? todoCount() : 0; document.title = (n ? `(${n}) ` : '') + (S.name || 'Admin') + ' · Admin'; paintNavBadge(); }
function paintBadges() {
  document.querySelectorAll('.today [data-tab]').forEach((b) => {
    const n = b.dataset.tab === 'codes' ? openCodes().length : (S.todo[b.dataset.tab] || []).length, g = b.querySelector('.badge'); if (!g) return;
    g.textContent = n; g.classList.toggle('zero', !n); b.classList.toggle('is-zero', !n);
  });
}
setInterval(async () => {
  if (!S.me || document.hidden || U || drag || !['home', 'todo'].includes(S.cur)) return;
  try {
    const before = todoCount(), marks = checkingMarks();
    await loadTodo();
    if (S.cur === 'home') paintBadges();
    else if (S.cur === 'todo' && !($('todolist') && $('todolist').contains(document.activeElement))) {
      // Redraw when new items arrive, or when another admin starts or stops checking a payment.
      if (todoCount() !== before) { renderTodo(); toast('New items to check'); } else if (checkingMarks() !== marks) renderTodo();
    }
  } catch (e) { /* try again next minute */ }
}, 60000);
const mLabel = (k) => new Date(k + '-01T00:00:00').toLocaleDateString('en-ZA', { month: 'short' });
function ring(pct) {
  const r = 26, c = 2 * Math.PI * r;
  return `<svg class="ring" viewBox="0 0 64 64" role="img" aria-label="${pct}%"><circle cx="32" cy="32" r="${r}" class="rbg"/><circle cx="32" cy="32" r="${r}" class="rfg" stroke-dasharray="${(c * pct / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 32 32)"/><text x="32" y="37" text-anchor="middle">${pct}%</text></svg>`;
}
function barsSvg(items, fmt = (v) => String(v)) {
  if (!items.length) return '';
  const W = 320, H = 150, pad = 22, max = Math.max(...items.map((x) => x.v), 1), bw = Math.min(34, (W - 2 * pad) / items.length - 6);
  const step = (W - 2 * pad) / items.length;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart">${items.map((x, i) => {
    const h = Math.round((H - 44) * x.v / max), cx = pad + step * i + step / 2;
    return `<rect x="${cx - bw / 2}" y="${H - 24 - h}" width="${bw}" height="${Math.max(h, 1)}" rx="4" class="bar1"/><text x="${cx}" y="${H - 8}" text-anchor="middle" class="ax">${esc(x.l)}</text><text x="${cx}" y="${H - 28 - h}" text-anchor="middle" class="val">${esc(fmt(x.v))}</text>`;
  }).join('')}</svg>`;
}
/** The registration-fee ring in the Numbers strip on the home page. */
function homeCharts(s) {
  const pct = s.all ? Math.round(100 * s.fee / s.all) : 0;
  return `<div class="stat chartcard wide" id="charts"><div class="ring-row" style="margin:0">${ring(pct)}<div><div class="n">${s.fee}</div><div class="l">Registration fee paid (of ${s.all})</div></div></div></div>`;
}

/* ---------- the contribution that is open now, in one line on Home ---------- */
async function curCallLine() {
  const box = $('curcall'); if (!box) return;
  let open = [];
  try { open = (await getDocs(query(collection(db, sp() + '/calls'), where('open', '==', true)))).docs.map((d) => d.data()); } catch (e) { return; }
  if (!$('curcall')) return;
  // Home shows only the contributions still running: once the due date has passed (or the family is paid and it is past due),
  // it is left to Contributions, where the members who still owe it are followed up.
  const ms = (t) => (t && t.toMillis ? t.toMillis() : t ? new Date(t).getTime() : 0);
  open = open.filter((c) => !(ms(c.due) > 0 && ms(c.due) < Date.now()));
  box.innerHTML = open.map((c) => {
    const liable = S.roster.filter((e) => owesCall(e, c)), owe = liable.filter((e) => !(e.pc || []).includes(c.id)).length, done = liable.length - owe;
    const pct = liable.length ? Math.round(100 * done / liable.length) : 0;
    return `<div class="card curcall"><span class="cch">${esc(c.id)} · for the late ${esc(c.person)}</span>
      <span class="ccn"><b>${done} of ${liable.length}</b> members have contributed · <b>${owe}</b> still to pay</span><span class="bar"><i style="width:${pct}%"></i></span>
      <button type="button" class="btn alt" data-go="calls">See who has paid</button></div>`;
  }).join('');
}

/* ---------- keyboard shortcuts (computer) ---------- */
document.addEventListener('keydown', (ev) => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const t = ev.target, typing = t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName);
  if (ev.key === 'Escape') { closeLightbox(); const h = $('kbhelp'); if (h) h.remove(); return; }
  if (typing || !S.me) return;
  if (ev.key === '/') { ev.preventDefault(); if ($('hq')) $('hq').focus(); else if ($('fq')) $('fq').focus(); else findView(''); return; }
  if (ev.key === '?') { const h = $('kbhelp'); if (h) return h.remove(); const d = document.createElement('div'); d.id = 'kbhelp'; d.className = 'card';
    d.innerHTML = '<h2 style="margin-top:0">Keyboard shortcuts</h2><p><kbd>/</kbd> Find a member</p><p><kbd>C</kbd> Confirm or approve (on a laptop: the payment shown)</p><p><kbd>R</kbd> Reject</p><p><kbd>↑</kbd> <kbd>↓</kbd> Another payment (laptop)</p><p><kbd>Z</kbd> Undo</p><p><kbd>Esc</kbd> Close this or a picture</p><p><kbd>?</kbd> Show or hide this</p>'; document.body.appendChild(d); return; }
  const k = ev.key.toLowerCase();
  if (k === 'z') return doUndo();
  if (!$('todolist') || (S.tab !== 'payments' && S.tab !== 'approvals')) return;
  const at = S.tab === 'payments' && wide() ? S.sel : 0; // on a laptop, the payment shown on the right; on a phone, the first one
  if (k === 'c') { if (S.tab === 'payments') { if (full()) decidePay(at, 'confirmed'); } else decideApp(0, true); }
  if (k === 'r') { if (S.tab === 'payments') { if (full()) decidePay(at, 'rejected'); } else decideApp(0, false); }
});
/* ---------- find and member page ---------- */
const FILTERS = [['fee', 'Fee not paid'], ['nofam', 'No family list'], ['paused', 'Paused (fee overdue)'], ['hold', 'On hold'], ['waiting', 'Waiting list'], ['gA', 'Group A'], ['gB', 'Group B'], ['gC', 'Group C'], ['gD', 'Group D']];
const FTEST = { fee: (e) => e.st === 'active' && e.fee !== 'paid', nofam: (e) => e.st === 'active' && !e.fam && !PZ(e), paused: PZ, hold: (e) => !!e.hold && !PZ(e), waiting: (e) => e.st === 'waiting', gA: (e) => e.g === 'A', gB: (e) => e.g === 'B', gC: (e) => e.g === 'C', gD: (e) => e.g === 'D' };
function findView(q) {
  S.filter = S.filter || '';
  view(`<section>${back()}<h1>Find a member</h1><div class="hsearch"><input id="fq" type="search" placeholder="Name, BP or cellphone (press / to jump here)" value="${esc(q || '')}" autocomplete="off"></div>
    <div class="chips" role="group" aria-label="Filters">${FILTERS.map(([k, l]) => `<button type="button" class="chip2 ${S.filter === k ? 'on' : ''}" aria-pressed="${S.filter === k}" data-filter="${k}">${l}</button>`).join('')}</div><div id="fres"></div></section>`);
  const go = async () => {
    if (!S.roster.length) await loadRoster();
    const s = $('fq').value.trim().toLowerCase(), d = s.replace(/\D/g, ''), f = FTEST[S.filter];
    const pool = f ? S.roster.filter(f) : S.roster;
    const hits = (s.length < 2 ? (f ? pool : []) : pool.filter((e) => `${e.bp} ${e.n} ${e.s}`.toLowerCase().includes(s) || (d.length >= 4 && e.c.includes(d))));
    const shown = hits.slice(0, 60);
    $('fres').innerHTML = !shown.length ? `<p class="muted">${s.length < 2 && !f ? 'Type at least 2 letters, or pick a filter.' : 'No member found.'}</p>`
      : `<div class="urow" style="border:0;padding:4px 0"><span class="muted">${hits.length} member${hits.length === 1 ? '' : 's'}${hits.length > shown.length ? ' (showing ' + shown.length + ')' : ''}</span><button class="mini alt" type="button" id="f-csv">Download for Excel</button></div>` + shown.map((e) => `<button class="item" type="button" data-bp="${esc(e.bp)}"><span class="nm">${esc(e.bp)} · ${esc(e.n)} ${esc(e.s)}</span><span class="sub">${esc(sc(e.st))}${e.g ? ' · group ' + esc(e.g) : ''}${e.fa ? ' · fully active' : ''}${e.hold ? ' · on hold' : ''}${FTEST.paused(e) ? ' · paused' : ''}</span></button>`).join('');
  };
  $('fres').addEventListener('click', (ev) => {
    if (ev.target.id !== 'f-csv') return;
    const s = $('fq').value.trim().toLowerCase(), d = s.replace(/\D/g, ''), f = FTEST[S.filter], pool = f ? S.roster.filter(f) : S.roster;
    const hits = s.length < 2 ? pool : pool.filter((e) => `${e.bp} ${e.n} ${e.s}`.toLowerCase().includes(s) || (d.length >= 4 && e.c.includes(d)));
    downloadCsv('Members' + (S.filter ? ' - ' + FILTERS.find((x) => x[0] === S.filter)[1] : ''), ROSTER_HEAD, rosterRows(hits));
  });
  $('fq').oninput = go; go(); $('fq').focus();
}
/** Contributions a member paid from credit (money paid ahead), with the amount and date from the credit history when it is still there. */
function creditPaid(m) {
  return Object.entries(m.calls || {}).filter(([, v]) => v === 'credit').map(([id]) => {
    const u = (m.creditLog || []).find((c) => c.amount < 0 && c.reason === `Used for ${id}`);
    return { id, amount: u ? Math.abs(u.amount) : Number(S.soc.levy || 0), at: u ? u.at : null };
  });
}
async function memberView(bp) {
  view(`<section>${back('find', 'Find')}<h1>${esc(bp)}</h1><div class="skel"><i></i><i></i><i class="s"></i></div></section>`);
  busy(true);
  let m, pays = [], reqs = [], waitAdds = 0, loadErr = '';
  try {
    m = (await getDoc(doc(db, `${sp()}/members/${bp}`))).data();
    const qs = [getDocs(query(collection(db, sp() + '/requests'), where('bp', '==', bp))), getDocs(query(collection(db, sp() + '/approvals'), where('bp', '==', bp)))];
    if (full()) qs.push(getDocs(query(collection(db, sp() + '/payments'), where('bp', '==', bp))));
    const [r, ap, p] = await Promise.all(qs); reqs = r.docs.map((d) => d.data()); pays = p ? p.docs.map((d) => d.data()) : [];
    waitAdds = ap.docs.map((d) => d.data()).filter((a) => a.status === 'waiting' && a.kind === 'add').length; // waiting additions count as taken, as the server counts them
  } catch (e) { loadErr = e.message || 'Something went wrong.'; } finally { busy(false); }
  if (loadErr && !m) {
    view(`<section>${back('find', 'Find')}<h1>${esc(bp)}</h1><p class="err">Could not load this member: ${esc(loadErr)}</p><button class="btn" type="button" id="again">Try again</button></section>`);
    $('again').onclick = () => memberView(bp);
    return;
  }
  if (!m) return view(`<section>${back('find', 'Find')}<h1>${esc(bp)}</h1><p class="err">Member not found.</p></section>`);
  if (loadErr) toast(loadErr);
  const fam = m.family || [];
  const taken = fam.filter((p) => !p.deceasedAt).length + waitAdds, placesLeft = Math.max(0, 14 - taken);
  view(`<section>${back('find', 'Find')}<h1>${esc(m.name)} ${esc(m.surname)}</h1>
    <div class="card">${kv([['BP number', m.bp], ['Cellphone', m.cell], ['Status', sc(m.status)], ['Registration fee', (m.regFee || {}).status === 'paid' ? 'Paid' : (m.status === 'active' && m.regFee && m.regFee.due && m.regFee.due.toMillis && m.regFee.due.toMillis() < Date.now() ? 'Not paid: membership PAUSED until an admin confirms it' : 'Not paid')], ['Joined', fmtDate(m.joinedAt)], ...(full() ? [['Credit', Number(m.credit) > 0 ? 'R' + m.credit + ' (pays the next contribution call)' : 'None']] : []), ['Support', m.onHold ? 'On hold (' + m.onHold.callId + ' not paid)' : 'Normal'], ['Privacy accepted', m.popia ? 'Yes' : 'Not yet']])}
      <a class="btn wa" href="${esc(wa(m.cell, `Sawubona ${first(m.name)}. `))}" target="_blank" rel="noopener">WhatsApp ${esc(first(m.name))}</a></div>
    ${m.status !== 'left' ? '<details class="card fold fin" id="rec-fold"><summary><h2>Record a payment</h2></summary><p class="muted">For cash given to you, or a bank payment the member sent you proof of (for example on WhatsApp).</p><div id="rec-box"></div></details>' : ''}
    <div class="fin"><h2 class="sec">Payments</h2><div class="card">${creditPaid(m).map((c) => `<div class="urow"><span><b>${esc(c.id)}</b> &middot; ${R(c.amount)}<br><span class="muted">Paid from credit (money paid ahead)${c.at ? ' · ' + esc(fmtDate(c.at)) : ''}</span></span></div>`).join('')}${pays.length ? pays.sort((a, b) => (a.no < b.no ? 1 : -1)).map((p) => `<div class="urow"><span><b>${esc(p.no)}</b> &middot; ${R(p.amount)}${slipLink(p)}<br><span class="muted">${esc((p.items || []).map((it) => (it === 'REG' ? 'Reg. fee' : it)).join(', '))}</span></span><span class="chip ${p.status === 'confirmed' ? 'ok' : p.status === 'rejected' || p.status === 'undone' ? 'bad' : 'warn'}">${esc(sc(p.status))}</span></div>`).join('') : creditPaid(m).length ? '' : '<p class="muted">No payments yet.</p>'}</div></div>
    <h2 class="sec">Family list (${fam.length})</h2><div class="card">
      ${fam.length ? `<div id="famrows">${fam.map((p, n) => `<button type="button" class="urow frow${fam.length > 5 && n >= 5 ? ' hide' : ''}" data-person="${esc(p.id)}"><span><b>${esc(p.name)}</b><br><span class="muted">${p.role === 'next-of-kin' ? 'Next of kin' : 'Dependant'}${p.relationship ? ' · ' + esc(p.relationship) : ''}${p.cell ? ' · ' + esc(p.cell) : ''}${p.deceasedAt ? ' · passed away ' + esc(p.deceasedAt) : ''}${p.requestNo ? ' · ' + esc(p.requestNo) : ''}</span></span><span aria-hidden="true">›</span></button>`).join('')}</div>${fam.length > 5 ? `<button type="button" class="btn alt" id="fam-all">Show all ${fam.length}</button>` : ''}` : '<p class="muted">No family list yet.</p>'}
      <details class="card fold"><summary><h2>Add people</h2></summary>
        <p class="plc ${placesLeft ? '' : 'full'}" id="ap-places"><b>${Math.min(14, taken)} of 14 · ${placesLeft ? `${placesLeft} ${placesLeft === 1 ? 'place' : 'places'} left` : 'full'}</b></p>
        ${placesLeft ? `<p class="muted">Fill in one block for each person. Tap "Add another person" for more.</p>
        <div id="ap-rows"></div><button class="btn alt" type="button" id="ap-more">Add another person</button>
        <p class="muted">A different admin approves them before they are added.</p><button class="btn" type="button" id="ap-go">Send for approval</button>` : '<p class="muted">This list is full. Remove someone first.</p>'}</details>
      <details class="card fold"><summary><h2>Let member add</h2></summary><p class="muted">Opens their family list on the member page for 7 days, so they can add people themselves (as with the old family form).${m.familyOpenUntil && m.familyOpenUntil.toMillis && m.familyOpenUntil.toMillis() > Date.now() ? ` Open now until ${esc(fmtDate(m.familyOpenUntil))}.` : ''}</p><button class="btn alt" type="button" id="al-go">Allow 7 days</button><div id="al-out"></div></details></div>
    ${reqs.length ? `<h2 class="sec">Support requests</h2><div class="card">${reqs.map((r) => `<p><b>${esc(r.no)}</b> · ${esc(r.person)} · ${esc(sc(r.status))}${slipLink(r)}</p>`).join('')}</div>` : ''}
    ${(m.creditLog || []).length ? `<div class="fin"><h2 class="sec">Credit history (now R${esc(m.credit || 0)})</h2><div class="card">${(m.creditLog || []).slice().reverse().map((c) => `<p><b>${c.amount < 0 ? '−' : '+'}R${esc(Math.abs(c.amount))}</b> · ${esc(c.reason)}${c.ref ? ' · ' + esc(c.ref) : ''}<br><span class="muted">${esc(c.by || '')} · ${esc(fmtDate(c.at))}</span></p>`).join('')}</div></div>` : ''}
    <div class="fin">
      <details class="card fold fin"><summary><h2>Credit (correct)</h2></summary><p class="muted"><b>Money they paid that is not in the app</b> (paid ahead, paid twice, or more than was recorded) is recorded as a payment with its proof: a different admin confirms it, and the extra is kept as their credit.</p><button class="btn" type="button" id="cr-pay">Record it as a payment</button><p class="muted" style="margin-top:12px">Take credit off only to correct credit added by mistake. Credit pays open contributions by itself: never take it off to pay one. A different full admin confirms it.</p><input type="hidden" id="cr-d" value="-1"><p class="muted" id="cr-h" style="margin:6px 0 0">Current credit: R${esc(m.credit || 0)}.</p><label for="cr-a" id="cr-al">Amount to take off (R)</label><input id="cr-a" inputmode="numeric"><label for="cr-f" id="cr-fl">Payment number (optional)</label><input id="cr-f" placeholder="Optional"><label for="cr-r">Why</label><input id="cr-r" placeholder="e.g. Added by mistake"><button class="btn bad" type="button" id="cr-go">Take credit off</button></details>
      <details class="card fold"><summary><h2>Edit details</h2></summary><label for="ed-n">Name(s)</label><input id="ed-n" value="${esc(m.name)}"><label for="ed-s">Surname</label><input id="ed-s" value="${esc(m.surname)}"><label for="ed-c">Cellphone</label><input id="ed-c" value="${esc(m.cell)}" inputmode="tel"><button class="btn" type="button" id="ed-go">Save</button></details>
      ${(() => {
        const pOk = !!(m.popia && m.popia.version === (S.soc.popiaVersion || '1')), rOk = !S.soc.rulesVersion || !!(m.rules && m.rules.version === S.soc.rulesVersion);
        const title = S.soc.rulesVersion ? 'Rules and privacy' : 'Privacy notice';
        if (pOk && rOk) { const a = S.soc.rulesVersion ? m.rules : m.popia; return `<div class="card"><h2>${title}</h2><p class="ok">Accepted ${esc(fmtDate(a.acceptedAt))} · ${esc(a.where || 'Member page')}</p></div>`; }
        return `<details class="card fold" open><summary><h2>${title}: not accepted yet</h2></summary><p class="muted">If ${esc(first(m.name))} cannot use the app, ask them on WhatsApp or in person, then record their yes here. Keep the WhatsApp message or voice note.</p>
          ${wa(m.cell, '') ? `<a class="btn wa" href="${esc(wa(m.cell, `Sawubona ${first(m.name)}. ${S.soc.name || 'Our group'} has updated ${S.soc.rulesVersion ? 'rules (shared in the WhatsApp group) and its privacy notice' : 'privacy notice'}. Please reply YES if you accept them. Thank you!`))}" target="_blank" rel="noopener">Ask on WhatsApp</a>` : ''}
          <label for="ac-h">How did they accept?</label><select id="ac-h"><option value="">Choose…</option><option>WhatsApp message</option><option>WhatsApp voice note</option><option>Phone call</option><option>In person</option></select>
          <label for="ac-d">Date</label><input id="ac-d" type="date"><button class="btn" type="button" id="ac-go">Record that they accepted</button></details>`;
      })()}
      ${(() => {
        const can = (m.status === 'active' ? [{ id: 'main', name: `${m.name} ${m.surname} (the member)` }] : []).concat(fam.filter((p) => !p.deceasedAt && !p.requestNo).map((p) => ({ id: p.id, name: p.name })));
        return `<details class="card fold"><summary><h2>Report a death</h2></summary><p class="muted">For a member who cannot use the app: the family sends you the death certificate (for example on WhatsApp). Never remove a person who passed away: report the death here.</p>
          <label for="rd-p">Who passed away?</label><select id="rd-p"><option value="">Choose…</option>${can.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select>
          <label for="rd-d">Date of death</label><input id="rd-d" type="date">
          <label for="rd-c">Who is reporting (full name)</label><input id="rd-c" value="${esc(`${m.name} ${m.surname}`)}">
          <label for="rd-cc">Their cellphone</label><input id="rd-cc" inputmode="tel" value="${esc(m.cell || '')}">
          <label for="rd-f">Death certificate (photo or PDF)</label><input id="rd-f" type="file" accept="image/*,application/pdf">
          <label class="check"><input type="checkbox" id="rd-ok"><span>The family gave me this information and the certificate.</span></label>
          <button class="btn" type="button" id="rd-go">Send the report</button></details>`;
      })()}
      ${(m.removed || []).length ? `<details class="card fold"><summary><h2>Removed from the list (${m.removed.length})</h2></summary>${m.removed.map((p) => `<div class="urow"><span><b>${esc(p.name)}</b> · ${esc(p.role === 'next-of-kin' ? 'Next of kin' : 'Dependant')}<br><span class="muted">Added ${esc(fmtDate(p.addedAt))} · removed ${esc(fmtDate(p.removedAt))} by ${esc(p.removedBy)}: ${esc(p.reason)}</span></span></div>`).join('')}</details>` : ''}
      <details class="card fold"><summary><h2>Sign-in link</h2></summary><p class="muted">Sends a link on WhatsApp. They open it and type the last 4 digits of their cellphone number. No secret code needed. It works once, for 48 hours.</p><button class="btn alt" type="button" id="ln-go">Make a sign-in link</button><div id="ln-out"></div></details>
      <details class="card fold"><summary><h2>Secret code</h2></summary><p class="muted">Give a new code if someone else knows theirs, or they forgot it.</p><button class="btn alt" type="button" id="cd-go">Give a new secret code</button><div id="cd-out"></div></details>
      ${m.status === 'waiting' ? '<button class="btn" type="button" id="act-go">Move onto the main list</button>' : ''}
      ${m.status !== 'left' ? `<details class="card fold"><summary><h2>Mark as left</h2></summary><p class="muted">Their whole family stops being supported. Their BP number is never reused.</p><label for="lf-r">Reason</label><input id="lf-r"><button class="btn bad" type="button" id="lf-go">Mark as left</button></details>` : ''}
    </div></section>`);
  const again = () => memberView(bp);
  const famOp = (op, personId, extra, msg) => run('adminFamily', { bp, op, personId, ...extra }, 'Saving…').then(() => { toast(msg); again(); }, (e) => toast(e.message));
  const famAll = $('fam-all'); if (famAll) famAll.onclick = () => { $('app').querySelectorAll('.frow.hide').forEach((r) => r.classList.remove('hide')); famAll.remove(); };
  $('app').querySelectorAll('[data-person]').forEach((b) => { b.onclick = async () => {
    const p = fam.find((x) => x.id === b.dataset.person); if (!p) return;
    const act = await personSheet(p);
    if (act === 'fix') { const n = await askText('Correct the name', { label: 'Full name', value: p.name, ok: 'Save name' }); if (n && n !== p.name) famOp('fix', p.id, { person: { name: n } }, 'Name fixed'); }
    else if (act === 'nok') { if (await askSure('Make ' + p.name + ' the next of kin?', 'Make next of kin')) famOp('nok', p.id, {}, 'Next of kin changed'); }
    else if (act === 'cell') { const c = await askText('Next of kin cellphone', { label: 'Cellphone number', value: p.cell || '', ok: 'Save number' }); if (c && c !== p.cell) famOp('cell', p.id, { person: { cell: c } }, 'Cellphone saved'); }
    else if (act === 'rm') { const r = await askText('Remove this person', { label: 'Why? (kept on record). If they passed away, do not remove them: use “Report a death” instead.', ok: 'Remove', danger: true }); if (r) famOp('remove', p.id, { reason: r }, 'Removed'); }
  }; });
  const RELS = ['Spouse', 'Child', 'Parent', 'Sibling', 'Grandchild', 'Cousin', 'Other'];
  let apN = 0;
  const addRow = () => {
    apN += 1; const i = apN;
    const d = document.createElement('div'); d.className = 'card aprow'; d.dataset.i = i;
    d.innerHTML = `<label for="apn${i}">Name(s)</label><input id="apn${i}" autocomplete="off"><label for="aps${i}">Surname</label><input id="aps${i}" autocomplete="off" value="${esc(m.surname || '')}"><label for="apr${i}">Relationship</label><input id="apr${i}" list="aprl" placeholder="e.g. Son, Mother, Cousin" autocomplete="off"><label class="check"><input type="checkbox" id="apk${i}"><span>Next of kin</span></label><div id="apc${i}w" hidden><label for="apc${i}">Next of kin cellphone</label><input id="apc${i}" type="tel" inputmode="tel" placeholder="e.g. 0821234567" autocomplete="off"></div>${i > 1 ? `<button class="mini alt" type="button" data-aprm="${i}">Remove this block</button>` : ''}`;
    $('ap-rows').appendChild(d);
    $('apk' + i).onchange = () => { $('apc' + i + 'w').hidden = !$('apk' + i).checked; };
    const rm = d.querySelector('[data-aprm]'); if (rm) rm.onclick = () => d.remove();
  };
  if ($('ap-rows') && placesLeft) { const dl = document.createElement('datalist'); dl.id = 'aprl'; dl.innerHTML = RELS.map((r) => `<option value="${r}">`).join(''); $('ap-rows').before(dl); addRow(); $('ap-more').onclick = () => { addRow(); const l = $('ap-rows').lastElementChild; l.querySelector('input').focus(); if ($('ap-rows').children.length >= placesLeft) $('ap-more').classList.add('hide'); }; if (placesLeft <= 1) $('ap-more').classList.add('hide'); }
  if ($('ap-go')) $('ap-go').onclick = () => {
    const people = [...document.querySelectorAll('.aprow')].map((d) => { const i = d.dataset.i; return { name: $('apn' + i).value, surname: $('aps' + i).value, relationship: $('apr' + i).value, role: $('apk' + i).checked ? 'next-of-kin' : 'dependent', cell: $('apk' + i).checked ? $('apc' + i).value : '' }; })
      .filter((p) => p.name.trim() || p.relationship.trim());
    if (!people.length) return toast('Fill in at least one person.');
    if (people.length > placesLeft) return toast(`Only ${placesLeft} ${placesLeft === 1 ? 'place is' : 'places are'} left on this list.`);
    run('adminFamily', { bp, op: 'addMany', persons: people }, 'Saving…').then((r) => { toast(r.note); again(); }, (e) => toast(e.message));
  };
  if (!full()) return;
  const rf = $('rec-fold');
  if (rf) rf.ontoggle = () => { if (rf.open && !rf.dataset.on) { rf.dataset.on = '1'; recordForm($('rec-box'), { bp, save: (d) => run('adminRecordCash', d, 'Saving…'), done: (r) => { toast(`${r.payNo} saved. Another admin (not you) confirms it.`); setTimeout(again, 1500); } }, recDeps); } };
  /* Credit (correct): taking credit off only. Money that came in is recorded as a payment (the button opens Record a payment). */
  const crHave = Number(m.credit || 0);
  $('cr-go').disabled = crHave < 1;
  $('cr-h').textContent = crHave < 1 ? 'This member has no credit to take off.' : `Current credit: R${crHave}. You can take off up to R${crHave}.`;
  $('cr-a').value = String(Math.min(75, Math.max(crHave, 0)) || '');
  $('cr-pay').onclick = () => { const rf = $('rec-fold'); if (!rf) return; rf.open = true; rf.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  $('cr-go').onclick = (ev) => twoStep(ev.target, () => run('adminAddCredit', { bp, amount: Number($('cr-d').value) * Math.abs(Number($('cr-a').value)), reason: $('cr-r').value, ref: $('cr-f').value }, 'Saving…').then((r) => { toast(`${r.no} sent: a different full admin confirms it in To do`); again(); }, (e) => toast(e.message)));
  $('ed-go').onclick = () => run('adminMember', { bp, op: 'details', data: { name: $('ed-n').value, surname: $('ed-s').value, cell: $('ed-c').value } }, 'Saving…').then(() => { toast('Saved'); again(); }, (e) => toast(e.message));
  $('rd-d').max = new Date().toISOString().slice(0, 10);
  $('rd-go').onclick = async () => {
    const f = $('rd-f').files[0];
    if (!$('rd-p').value) return toast('Choose who passed away.');
    if (!$('rd-d').value) return toast('Type the date of death.');
    if (!f) return toast('Add the death certificate.');
    if (!$('rd-ok').checked) return toast('Tick the box to confirm.');
    let file; try { file = await fileForUpload(f); } catch (e) { return toast(e.message); }
    run('adminReportDeath', { bp, personId: $('rd-p').value, dateOfDeath: $('rd-d').value, claimant: $('rd-c').value, claimantCell: $('rd-cc').value, consent: true, file }, 'Sending…')
      .then((r) => { toast(`${r.requestNo} received for ${r.person}. It is now under To do → Support.`); again(); }, (e) => toast(e.message));
  };
  $('ln-go').onclick = () => run('adminMember', { bp, op: 'link' }, 'Making a link…').then((r) => { $('ln-out').innerHTML = `<a class="btn wa" href="${esc(r.wa)}" target="_blank" rel="noopener">Send the link on WhatsApp</a>`; }, (e) => toast(e.message));
  if ($('ac-go')) {
    $('ac-d').value = new Date().toISOString().slice(0, 10);
    $('ac-go').onclick = () => { if (!$('ac-h').value) return toast('Choose how they accepted.'); run('adminMember', { bp, op: 'accepted', data: { how: $('ac-h').value, on: $('ac-d').value } }, 'Saving…').then(() => { toast('Acceptance recorded'); again(); }, (e) => toast(e.message)); };
  }
  $('cd-go').onclick = (ev) => twoStep(ev.target, () => run('adminMember', { bp, op: 'code' }, 'Saving…').then((r) => { $('cd-out').innerHTML = `<p class="ok">New code: <b>${esc(r.code)}</b>. It is shown only now.</p><a class="btn wa" href="${esc(r.invite)}" target="_blank" rel="noopener">Send it on WhatsApp</a>`; }, (e) => toast(e.message)));
  $('al-go').onclick = (ev) => twoStep(ev.target, () => run('adminAllowFamily', { bp }, 'Saving…').then((r) => {
    $('al-out').innerHTML = `<p class="ok">Open until ${esc(fmtDate(r.until))}.</p>${r.wa ? `<a class="btn wa" href="${esc(r.wa)}" target="_blank" rel="noopener">Tell them on WhatsApp</a>` : ''}`;
  }, (e) => toast(e.message)));
  if ($('act-go')) $('act-go').onclick = (ev) => twoStep(ev.target, () => run('adminMember', { bp, op: 'activate' }, 'Saving…').then(() => { toast('Moved onto the main list'); again(); }, (e) => toast(e.message)));
  if ($('lf-go')) $('lf-go').onclick = (ev) => twoStep(ev.target, () => run('adminMember', { bp, op: 'left', data: { reason: $('lf-r').value } }, 'Saving…').then(() => { toast('Marked as left'); again(); }, (e) => toast(e.message)));
}

/* ---------- match payments with the bank statement (nothing from the statement is saved) ---------- */
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function lineDate(l) {
  let m = l.match(/(20\d\d)[-/.](\d{1,2})[-/.](\d{1,2})/); if (m) return Date.UTC(+m[1], m[2] - 1, +m[3]);
  m = l.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d\d)\b/); if (m) return Date.UTC(+m[3], m[2] - 1, +m[1]);
  m = l.match(/\b(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ -,]*(20\d\d)?\b/); if (m && MON[m[2].toLowerCase()] != null) return Date.UTC(+(m[3] || new Date().getFullYear()), MON[m[2].toLowerCase()], +m[1]);
  return 0;
}
const lineAmounts = (l) => (l.match(/(?<![-\d.])R?\s?\d{1,3}(?:[ ,]\d{3})*[.,]\d{2}\b|R\s?\d+\b/g) || []).map((x) => Number(x.replace(/[R\s]/g, '').replace(/[ ,](?=\d{3}\b)/g, '').replace(',', '.')));
/** Best statement line for each payment waiting to be checked. */
function matchStatement(text, pays) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 6).map((l, i) => ({ i, l, low: l.toLowerCase(), d: lineDate(l), a: lineAmounts(l) }));
  const used = new Set(), out = [];
  const scored = [];
  pays.forEach((p, pi) => {
    const bpn = String(p.bp || '').replace(/\D/g, '').replace(/^0+/, ''), names = String(p.member || '').toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    const paid = Date.parse(p.paidOn) || 0;
    lines.forEach((L) => {
      if (!L.a.includes(Number(p.amount))) return;
      let s = 1, why = ['amount R' + p.amount];
      if (bpn && new RegExp('bp[\\s-]*0*' + bpn + '\\b|\\b0*' + bpn + '\\b', 'i').test(L.l.replace(/\d{1,3}(?:[ ,]\d{3})*[.,]\d{2}/g, ''))) { s += 2; why.push('BP number'); }
      if (names.some((w) => L.low.includes(w))) { s += 1; why.push('name'); }
      if (paid && L.d && Math.abs(L.d - paid) <= 4 * 864e5) { s += 1; why.push('date'); }
      scored.push({ pi, li: L.i, s, why });
    });
  });
  scored.sort((a, b) => b.s - a.s);
  const best = {};
  scored.forEach((x) => { if (best[x.pi] || used.has(x.li) || x.s < 2) return; best[x.pi] = x; used.add(x.li); });
  pays.forEach((p, pi) => out.push({ p, pi, m: best[pi] ? { ...best[pi], line: lines.find((L) => L.i === best[pi].li).l } : null }));
  out.free = lines.filter((L) => !used.has(L.i));
  return out;
}
/**
 * Statement lines no waiting payment matched, whose reference has a member's BP number: these members paid without sending
 * proof, and can be recorded straight from the line (the record form shows where the money goes before saving).
 */
function bpLines(free) {
  const byNo = new Map((S.roster || []).filter((e) => e.st === 'active').map((e) => [Number(e.bp.replace(/\D/g, '')), e]));
  return free.map((L) => {
    const text = L.l.replace(/\d{1,3}(?:[ ,]\d{3})*[.,]\d{2}/g, ' ');
    const m = text.match(/bp[\s-]*0*(\d{1,4})\b/i); if (!m) return null;
    const e = byNo.get(Number(m[1])); if (!e) return null;
    // The money in (the first positive amount; the balance comes after it). Any amount: the record form shows where it goes before saving.
    const amount = L.a.find((a) => a > 0);
    if (!amount) return null;
    return { e, amount, amts: L.a, line: L.l, date: L.d ? new Date(L.d).toISOString().slice(0, 10) : '' };
  }).filter(Boolean);
}
/** Every row of text in a statement PDF (read on this phone with pdf.js; nothing is uploaded). */
async function pdfRows(file) {
  busy(true);
  try {
    if (!window.pdfjsLib) {
      await new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'; s.onload = ok; s.onerror = () => bad(new Error('The PDF reader could not load. Check the connection and try again.')); document.head.appendChild(s); });
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const out = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const items = (await (await pdf.getPage(n)).getTextContent()).items.filter((i) => i.str && i.str.trim());
      const rows = [];
      for (const i of items) {
        const y = i.transform[5], x = i.transform[4];
        let r = rows.find((q) => Math.abs(q.y - y) < 3); if (!r) { r = { y, parts: [] }; rows.push(r); }
        r.parts.push({ x, s: i.str.trim() });
      }
      rows.sort((a, b) => b.y - a.y).forEach((r) => out.push(r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join('  ')));
    }
    return out;
  } finally { busy(false); }
}
/** The transaction rows of a statement PDF, one line per row. */
async function pdfLines(file) {
  const out = await pdfRows(file);
  const lines = out.filter((l) => /\b\d{1,2}[/.-]\d{1,2}[/.-]20\d\d\b|\b20\d\d[/.-]\d{1,2}[/.-]\d{1,2}\b/.test(l) && /\d[.,]\d{2}\b/.test(l) && !/Balance:|From Date|To Date|Print Date/i.test(l));
  if (!lines.length) throw new Error('No transactions were found in that PDF.');
  toast(`${lines.length} transactions read from the PDF.`);
  return lines.join('\n');
}
/* ---------- money check: the bank statement against what the app records ---------- */
/** Read-only. Only "Mark as seen" saves anything (a note on each payment); the statement itself is never saved or sent. */
async function reconcileView() {
  if (!full()) return home();
  view(`<section>${back()}<h1>Money check</h1>
    <div class="card"><p>Compare your bank statement with what the app records. Nothing changes unless you tap "Mark as seen" at the end.</p>
    <p class="muted">The statement is only read on this phone. It is not saved or sent anywhere. Use the Capitec statement PDF.</p>
    <label for="mc-f" class="mini alt" style="display:inline-flex;margin-top:8px">Choose the statement PDF</label><input id="mc-f" type="file" accept="application/pdf,.pdf" class="sr-only"></div><div id="mc-out"></div></section>`);
  await loadRoster().catch(() => {});
  $('mc-f').onchange = async () => {
    const f = $('mc-f').files[0]; if (!f) return;
    try {
      const parsed = parseStatement(await pdfRows(f));
      if (!parsed.lines.length) throw new Error('No transactions were found in that PDF.');
      busy(true); let fig; try { fig = await run('adminMoneyFigures', {}, false); } finally { busy(false); }
      renderMoney(reconcile({ parsed, figures: fig, roster: S.roster || [], coverFrom: fig.coverFrom || parsed.from }), parsed, fig);
    } catch (e) { toast(e.message); }
  };
}
const MC_GROUPS = [
  ['W', 'In the bank, waiting for a check (can be confirmed)'],
  ['A', 'In the bank, member known, not in the app'], ['B', 'Paid twice (an extra registration fee)'], ['C', 'In the bank, payer not identified'],
  ['D', 'Odd amounts'], ['E', 'In the app, not found in the bank'], ['S', 'Dealt with before'],
];
function renderMoney(res, parsed, fig) {
  const t = res.totals, c = res.cover, g = res.groups;
  const row = (label, val, extra = '') => `<div class="urow"><span>${label}</span><span><b>${val}</b>${extra}</span></div>`;
  const diff = (bank, app) => { const d = Math.round((bank - app) * 100) / 100; return d === 0 ? ' <span class="chip ok">Matches</span>' : ` <span class="chip ${d > 0 ? 'warn' : 'bad'}">${d > 0 ? 'Bank has ' + R(d) + ' more' : 'App has ' + R(-d) + ' more'}</span>`; };
  const calls = (fig.calls || []).slice(-3);
  const worklist = [].concat(...MC_GROUPS.map(([k, name]) => g[k].map((x) => [name, x.date, x.line, x.amount, x.bp, x.member, x.have, x.todo])));
  $('mc-out').innerHTML = `
    <h2 class="sec">The statement</h2><div class="card">${kv([['Period', `${fmtDate(res.from)} to ${fmtDate(res.to)}`], ['Balance when cover started', `${R(c.balanceAtCover)} (${fmtDate(c.coverFrom)})`], ['Balance now', R(c.closing)], ['Lines read', res.counts.lines]])}
      ${res.counts.unread ? `<p class="err">${res.counts.unread} line(s) could not be read exactly. Check the totals against the statement.</p>` : ''}</div>
    <h2 class="sec">Money in: bank against the app</h2><div class="card">
      ${row('Registration fees', `Bank ${R(t.bankFees)} · App ${R(t.appFees)}`, diff(t.bankFees, t.appFees))}
      ${row('Contributions (with paid ahead)', `Bank ${R(t.bankContrib)} · App ${R(t.appContrib)}`, diff(t.bankContrib, t.appContrib))}
      ${row('Everything received', `Bank ${R(t.bankIn)} · App ${R(t.appPaid + t.adminCredit)}`, diff(t.bankIn, t.appPaid + t.adminCredit))}
      <p class="muted">The app side is its confirmed payments plus ${R(t.adminCredit)} that admins added as credit. A bank line that is the fee (${R(fig.regFee)}, or ${R(fig.regFee + 5)} for a deposit) counts as a registration fee; everything else counts as contributions. ${t.unrecorded >= 0 ? `In the bank but not in the app: <b>${R(t.unrecorded)}</b>.` : `The app has <b>${R(-t.unrecorded)}</b> more than the bank.`}</p></div>
    <h2 class="sec">Since cover started (${esc(fmtDate(c.coverFrom))})</h2><div class="card">
      ${row('Balance when cover started', R(c.balanceAtCover), ' <span class="muted">money from before the claim</span>')}
      ${row('Registration fees in', R(c.feeAfter))}${row('Contributions in', R(c.contribAfter))}
      ${row('Money out', R(c.outAfter))}${row('Bank charges', R(c.feesAfter))}${row('Balance now', R(c.closing))}
      ${c.outLines.length ? `<details><summary>Money out (${c.outLines.length})</summary>${c.outLines.map((x) => `<p class="muted" style="margin:6px 0">${esc(fmtDate(x.date))} · ${esc(x.desc)} · <b>${R(x.amount)}</b></p>`).join('')}</details>` : ''}</div>
    <h2 class="sec">The claim and the advance, from the app</h2><div class="card">
      ${calls.length ? calls.map((x) => row(`${esc(x.id)}${x.open ? ' (open)' : ''}`, `${x.paid + x.fromCredit} member${x.paid + x.fromCredit === 1 ? '' : 's'} · ${R(x.amount * (x.paid + x.fromCredit))}`, ` <span class="muted">${x.paid} paid, ${x.fromCredit} from advance</span>`)).join('') : '<p class="muted">No contributions yet.</p>'}
      ${row('Contribution money in the bank', R(t.bankContrib))}
      ${row('= Paid directly for calls', R(t.appCalls))}${row('+ Advance received (paid ahead, and added by admins)', R(t.appAdvance + t.adminCredit))}
      ${row('+ Not in the app', R(Math.round((t.bankContrib - t.appCalls - t.appAdvance - t.adminCredit) * 100) / 100))}
      ${fig.advance ? `${row('Advance received, all time', R(fig.advance.receivedMember + fig.advance.receivedAdmin - fig.advance.removed))}${row('− Used on calls', R(fig.advance.used))}${row('= Still held for members', R(fig.advance.left + fig.advance.leftReturn), fig.advance.balanced ? '' : ' <span class="chip bad">Credit records differ</span>')}` : ''}</div>
    <h2 class="sec">To check</h2>${MC_GROUPS.map(([k, name]) => `<details class="card fold"${k === 'W' && g.W.length ? ' open' : ''}><summary><h2>${esc(name)} <span class="chip ${!g[k].length || k === 'S' ? 'ok' : 'warn'}">${g[k].length} · ${R(g[k].reduce((a, x) => a + x.amount, 0))}</span></h2></summary>${g[k].length ? g[k].slice(0, 150).map((x, i) => `<div class="mcrow" data-mc="${k}${i}"><p><b>${esc(x.bp)} ${esc(x.member)}</b> · ${R(x.amount)} · ${esc(fmtDate(x.date))}<br><span class="muted">${esc(x.line)}</span>${x.have ? `<br><span class="muted">App: ${esc(x.have)}</span>` : ''}<br>${esc(x.todo)}</p>${(x.could || []).length ? `<div class="could"><p class="muted">Could be (no bank line yet, similar amount, same or next day):</p>${x.could.map((c, j) => `<div class="urow"><span><b>${esc(c.no)}</b> · ${esc(c.bp)} ${esc(c.member)} · ${R(c.amount)} · ${esc(fmtDate(c.date))} · ${esc(methodLabel(c.method))}${c.time ? ` · proof ${esc(c.time)}` : ''}${c.ref ? ` · "${esc(c.ref)}"` : ''}</span><button class="mini" type="button" data-mcpair="${k}${i}:${j}">Yes, this is it</button></div>`).join('')}</div>` : ''}${k === 'S' ? (x.saved ? `<button class="link inl" type="button" data-mcundo="${k}${i}">Put back on the list</button>` : '') : k === 'W' ? '' : `<button class="mini alt" type="button" data-mcdone="${k}${i}">Dealt with…</button>`}</div>`).join('') : '<p class="muted">Nothing here.</p>'}</details>`).join('')}
    <div class="row tools"><button class="btn alt" type="button" id="mc-csv">Download the work list (Excel)</button>
    ${res.matched.length || (res.waitSeen || []).length ? `<button class="btn" type="button" id="mc-seen">Save this check (${res.matched.length + g.W.length} matched lines)</button>` : ''}</div>
    <p class="muted">"Save this check" remembers the matched lines and marks their payments as seen, so the next check only shows what is new. "Dealt with…" saves your note on one line. Nothing about the money changes.</p>`;
  $('mc-csv').onclick = () => downloadCsv('Money check', ['Group', 'Date', 'Bank line or app record', 'Amount (R)', 'BP number', 'Member', 'What the app has', 'What to do'], worklist);
  if ($('mc-seen')) $('mc-seen').onclick = async () => {
    const wait = res.waitSeen || [], nos = [...res.seen, ...wait];
    if (!(await askSure(`Remember ${res.matched.length} matched lines and mark ${nos.length} payments as seen on the statement?${wait.length ? ` ${wait.length} of them still wait for a check: To do will show they are in the bank.` : ''}`, 'Save this check'))) return;
    const lines = res.matched.map((m) => ({ key: m.key, d: m.line.d, desc: m.line.desc, amount: m.line.in, payNos: m.nos, bp: 'BP-' + String(m.n).padStart(4, '0') }));
    try {
      busy(true, 'Saving…');
      for (let i = 0; i < lines.length; i += 500) await run('adminSettleLines', { lines: lines.slice(i, i + 500) }, false);
      const r = nos.length ? await run('adminMarkSeen', { nos: nos.slice(0, 600), from: res.from, to: res.to }, false) : { marked: 0 };
      toast(`Saved: ${lines.length} lines remembered, ${r.marked} payments marked as seen.`); $('mc-seen').remove();
    } catch (e) { toast(e.message); } finally { busy(false); }
  };
  const item = (code) => g[code[0]][Number(code.slice(1))];
  $('mc-out').querySelectorAll('[data-mcdone]').forEach((b) => { b.onclick = async () => {
    const x = item(b.dataset.mcdone); if (!x) return;
    const note = await askText('What is this line?', { label: `${R(x.amount)} · ${x.line}. Your note is kept, and the line is not shown again.`, ok: 'Save note', value: x.bp ? x.bp + ': ' : '' });
    if (!note) return;
    run('adminSettleLines', { lines: [{ key: x.key, d: x.date, desc: x.line, amount: x.amount, bp: x.bp, note }] }, 'Saving…').then(() => { b.closest('.mcrow').innerHTML = `<p class="ok">✓ Saved: ${esc(note)}</p>`; }, (e) => toast(e.message));
  }; });
  $('mc-out').querySelectorAll('[data-mcpair]').forEach((b) => { b.onclick = () => {
    const [code, j] = b.dataset.mcpair.split(':'), x = item(code), c = x && (x.could || [])[Number(j)]; if (!c) return;
    const note = `Paired by hand with ${c.no} (${c.bp}): the bank reference is not the member's name`;
    run('adminSettleLines', { lines: [{ key: x.key, d: x.date, desc: x.line, amount: x.amount, payNos: [c.no], bp: c.bp, note }] }, 'Saving…').then(() => { b.closest('.mcrow').innerHTML = `<p class="ok">✓ ${esc(R(x.amount))} ${esc(x.line)} is ${esc(c.no)} for ${esc(c.bp)} ${esc(c.member)}.</p>`; }, (e) => toast(e.message));
  }; });
  $('mc-out').querySelectorAll('[data-mcundo]').forEach((b) => { b.onclick = () => {
    const x = item(b.dataset.mcundo); if (!x) return;
    run('adminSettleLines', { undo: x.key }, 'Saving…').then(() => { b.closest('.mcrow').innerHTML = '<p class="muted">Back on the list from the next check.</p>'; }, (e) => toast(e.message));
  }; });
}
async function bankView() {
  if (!full()) return home();
  view(`<section>${back('todo', 'To do')}<h1>Match with the bank statement</h1>
    <div class="card"><p>Copy the transactions from the Capitec app or online banking (or open the statement CSV and copy its rows) and paste them here. The app finds each payment waiting to be checked.</p>
    <p class="muted">The statement is only read on this phone. It is not saved or sent anywhere.</p>
    <label for="bk-t">Statement</label><textarea id="bk-t" rows="7" placeholder="e.g. 19 Nov 2026  BP123 THANDI  R65.00"></textarea>
    <label for="bk-f" class="mini alt" style="display:inline-flex;margin-top:8px">Or choose the statement PDF or a CSV file</label><input id="bk-f" type="file" accept="application/pdf,.pdf,.csv,text/csv,text/plain" class="sr-only">
    <button class="btn" type="button" id="bk-go">Find matches</button></div><div id="bk-out"></div></section>`);
  if (!S.todo.payments.length) await loadTodo().catch((e) => toast(e.message));
  $('bk-f').onchange = async () => {
    const f = $('bk-f').files[0]; if (!f) return;
    try {
      $('bk-t').value = /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name) ? await pdfLines(f) : await f.text();
      $('bk-go').click();
    } catch (e) { toast(e.message); }
  };
  await loadRoster().catch(() => {});
  $('bk-go').onclick = () => {
    const res = matchStatement($('bk-t').value, S.todo.payments);
    const found = res.filter((r) => r.m), sure = found.filter((r) => r.m.s >= 3);
    const extra = bpLines(res.free || []);
    $('bk-out').innerHTML = `<div class="wkgrid"><div class="wk"><div class="wkl">Waiting to be checked</div><div class="wkv">${res.length}</div></div><div class="wk"><div class="wkl">Found in the statement</div><div class="wkv">${found.length}</div></div></div>
      ${res.map((r) => `<div class="card bkm ${r.m ? (r.m.s >= 3 ? 'sure' : 'maybe') : 'none'}"><div class="urow" style="border:0;padding:0"><b>${esc(r.p.no)} · ${R(r.p.amount)} · ${esc(r.p.bp)} ${esc(r.p.member)}</b><span class="chip ${r.m ? (r.m.s >= 3 ? 'ok' : 'warn') : 'bad'}">${r.m ? (r.m.s >= 3 ? 'Found' : 'Possible') : 'Not found'}</span></div>
        <p class="muted" style="margin:6px 0 0">Paid on ${esc(r.p.paidOn || '?')} · ${esc(methodLabel(r.p.method))}</p>
        ${r.m ? `<p class="bkl">${esc(r.m.line)}</p><p class="muted" style="margin:0">Matched on ${esc(r.m.why.join(', '))}</p>` : '<p class="muted" style="margin:6px 0 0">No line with this amount. Check the bank before confirming.</p>'}
        ${r.m ? `<button class="btn ok" type="button" data-bkok="${esc(r.p.no)}">Confirm ${esc(r.p.no)}</button>` : ''}</div>`).join('')}
      ${sure.length > 1 ? `<button class="btn ok" type="button" id="bk-all">Confirm all ${sure.length} sure matches</button><p class="muted">Sure matches have the amount plus the BP number or name and date. Each confirm can be undone for 5 seconds.</p>` : ''}
      ${extra.length ? `<h2>Paid with a BP number, no proof sent (${extra.length})</h2><p class="muted">These lines have a member's BP number in the reference. Record them straight from the statement; a different admin confirms them.</p>
        ${extra.map((x, k) => `<div class="card bkm"><b>${esc(x.e.bp)} · ${esc(x.e.n)} ${esc(x.e.s)} · ${R(x.amount)}</b><p class="bkl">${esc(x.line)}</p><button class="btn" type="button" data-bkrec="${k}">Record for ${esc(x.e.bp)}</button></div>`).join('')}` : ''}`;
    S.bkExtra = extra;
    if ($('bk-all')) $('bk-all').onclick = async () => {
      if (!(await askSure(`Confirm all ${sure.length} payments that match the statement?`, 'Confirm all'))) return;
      let ok = 0; const bad = [];
      for (const r of sure) {
        try { const x = await run('adminDecidePayment', { no: r.p.no, decision: 'confirmed' }, false); ok++; if (x.thanks) addThanks(x.thanks); } catch (e) { bad.push(`${r.p.no}: ${e.message}`); }
      }
      toast(`${ok} confirmed.${bad.length ? ` ${bad.length} not: ${bad.join('; ')}` : ''}`);
      await loadTodo().catch(() => {}); $('bk-go').click();
    };
  };
  $('bk-out').addEventListener('click', (ev) => {
    const rec = ev.target.closest('[data-bkrec]');
    if (rec) {
      const x = (S.bkExtra || [])[Number(rec.dataset.bkrec)]; if (!x) return;
      // A preview first: what they owe and where this amount goes. Saving files it for a different admin to confirm.
      const box = document.createElement('div'); rec.replaceWith(box);
      recordForm(box, { bp: x.e.bp, fixed: { amount: x.amount, date: x.date }, saveLabel: `Save for ${x.e.bp}`,
        save: (d) => run('adminRecordFromStatement', { bp: x.e.bp, amount: x.amount, date: x.date, line: x.line, amounts: x.amts, items: d.items, allowDup: d.allowDup === true }, 'Saving…') }, recDeps);
      return;
    }
    const b = ev.target.closest('[data-bkok]'); if (!b) return;
    const i = S.todo.payments.findIndex((x) => x.no === b.dataset.bkok); if (i < 0) return;
    const card = b.closest('.bkm'); card.classList.add('gone'); b.remove();
    decidePay(i, 'confirmed', () => { card.classList.remove('gone'); card.insertAdjacentHTML('beforeend', `<button class="btn ok" type="button" data-bkok="${esc(S.todo.payments[i] ? S.todo.payments[i].no : '')}">Confirm again</button>`); });
  });
}

/* ---------- download for Excel, and send reminders one after another ---------- */
function downloadCsv(name, head, rows) {
  const q = (v) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const text = '\ufeff' + [head, ...rows].map((r) => r.map(q).join(',')).join('\r\n'); // BOM so Excel reads the names correctly
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name.replace(/[^\w .-]/g, '') + ' ' + new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  toast('Downloaded. It opens in Excel or Google Sheets.');
}
const rosterRows = (L) => L.map((e) => [e.bp, e.n, e.s, e.c, e.st, e.g || '', e.fee === 'paid' ? 'Paid' : 'Not paid', e.fam || 0, e.fa ? 'Yes' : 'No', e.hold ? 'Yes' : 'No']);
const ROSTER_HEAD = ['BP number', 'Name', 'Surname', 'Cellphone', 'Status', 'Group', 'Registration fee', 'Family people', 'Fully active', 'On hold'];
/** Opens WhatsApp for each person in turn: tap Send, come back, tap Next. */
function remindQueue(list, msg, onSent) {
  const q = list.filter((e) => wa(e.c, '')); let i = 0;
  const bar = document.createElement('div'); bar.id = 'rq'; bar.className = 'card';
  const paint = () => {
    const e = q[i];
    if (!e) { bar.innerHTML = '<p><b>All done.</b> Everyone on this list has been reminded.</p><button class="btn alt" type="button" id="rq-x">Close</button>'; bar.querySelector('#rq-x').onclick = () => bar.remove(); return; }
    bar.innerHTML = `<div class="rqh"><b>Reminders</b><span class="muted">${i + 1} of ${q.length}</span></div><div class="bar"><i style="width:${Math.round(100 * i / q.length)}%"></i></div>
      <p style="margin:10px 0 0"><b>${esc(e.bp)}</b> · ${esc(e.n)} ${esc(e.s)}</p>
      <a class="btn wa" id="rq-go" href="${esc(wa(e.c, msg(e)))}" target="_blank" rel="noopener">Send on WhatsApp</a>
      <div class="row"><button class="btn alt" type="button" id="rq-skip">Skip</button><button class="btn alt" type="button" id="rq-stop">Stop</button></div>`;
    bar.querySelector('#rq-go').onclick = () => { if (onSent) onSent(e); setTimeout(() => { i++; paint(); }, 400); };
    bar.querySelector('#rq-skip').onclick = () => { i++; paint(); };
    bar.querySelector('#rq-stop').onclick = () => bar.remove();
  };
  const old = $('rq'); if (old) old.remove();
  document.body.appendChild(bar); paint();
}

/* ---------- lists ---------- */
async function listView(kind) {
  if (!S.roster.length) { busy(true); await loadRoster().finally(() => busy(false)); }
  const act = S.roster.filter((e) => e.st === 'active');
  const L = kind === 'reg' ? act.filter((e) => e.fee !== 'paid') : act.filter((e) => !e.fam && !PZ(e));
  const title = kind === 'reg' ? 'Registration fee not paid' : 'Members without a family list';
  const now = Date.now(), dayOf = (ms) => new Date(ms).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
  const late = kind === 'reg' ? L.filter((e) => e.fd && e.fd < now).length : 0;
  const msg = (e) => kind === 'reg'
    ? `Sawubona ${first(e.n)}. A reminder from ${S.soc.name || 'the society'}: the once-off R${S.soc.regFee} registration fee for ${e.bp} is not paid yet. Please pay and send your proof of payment on the member page. Thank you!`
    : `Sawubona ${first(e.n)}. A reminder from ${S.soc.name || 'the society'}: please register your family list for ${e.bp} so your family can be supported. Thank you!`;
  view(`<section>${back()}<h1>${title}</h1><p class="muted">${L.length} of ${act.length} active members${late ? `, ${late} past the pay-by date` : ''}. Tap a name to open the member, or send a reminder.</p>
    ${L.length ? `<div class="row tools"><button class="btn" type="button" id="lv-all">Remind all</button><button class="btn alt" type="button" id="lv-csv">Download for Excel</button></div>` : ''}
    ${kind === 'reg' && full() ? `<details class="card fold"><summary><h2>Extend the deadline</h2></summary><p>Gives everyone who has not paid more days.</p><label for="rx-d">Extra days</label><input id="rx-d" type="number" min="1" max="60" value="7"><button class="btn" type="button" id="rx-go">Extend the deadline</button></details>` : ''}
    ${L.length ? L.map((e) => `<div class="urow"><button class="item" type="button" data-bp="${esc(e.bp)}"><span class="nm">${esc(e.bp)} · ${esc(e.n)} ${esc(e.s)}</span>${kind === 'reg' && e.fd ? `<span class="muted">${e.fd < now ? 'Was due' : 'Due'} ${esc(dayOf(e.fd))}</span>` : ''}</button>${wa(e.c, '') ? `<a class="mini" href="${esc(wa(e.c, msg(e)))}" target="_blank" rel="noopener">Remind</a>` : ''}</div>`).join('') : empty('Everyone is up to date.')}</section>`);
  if ($('lv-all')) $('lv-all').onclick = () => remindQueue(L, msg);
  if ($('lv-csv')) $('lv-csv').onclick = () => downloadCsv(title, ROSTER_HEAD, rosterRows(L));
  if ($('rx-go')) $('rx-go').onclick = (ev) => twoStep(ev.target, () => run('adminRegExtend', { days: Number($('rx-d').value) }, 'Saving…').then((r) => { toast(`Deadline moved by ${r.days} days for ${r.n} members.`); S.roster = []; listView('reg'); }, (e) => toast(e.message)));
}
/** A proof shared into the app from WhatsApp (kept by the service worker until it is used). True when one was waiting. */
async function takeShared() {
  try {
    if (typeof caches === 'undefined') return false;
    const c = await caches.open('shared'), r = await c.match('proof'); if (!r) return false;
    const b = await r.blob(); S.shared = new File([b], decodeURIComponent(r.headers.get('x-name') || 'proof'), { type: b.type || r.headers.get('content-type') || 'image/jpeg' });
    await c.delete('proof');
    return true;
  } catch (e) { return false; /* no shared proof */ }
}

/**
 * Record proofs of payment quickly, one member after another: for members who send their proof to an admin on WhatsApp.
 * Start from the slip (shared from WhatsApp, or chosen): the app reads it on this phone, suggests the member from the BP
 * number, cellphone, name and surname or initial and surname on it, and fills in the amount and date. The admin says
 * whether it is the same person, or searches, or closes the slip. Before a contribution opens, the payment is kept as advance
 * credit; when the death is approved it pays that contribution automatically. A different admin still confirms every payment.
 */
async function quickView() {
  busy(true);
  try { await loadRoster(); } catch (e) { toast(e.message); } finally { busy(false); }
  S.quickDone = S.quickDone || [];
  view(`<section>${back()}<h1>Record proofs of payment</h1>
    <p class="muted">For members who send you their proof of payment on WhatsApp. Share the slip into this app (or choose it below): it reads the amount, date and name, and suggests the member. Check, save, then do the next one. A different admin confirms each payment.</p>
    <div class="card" id="qk-slip"></div>
    <div class="card"><label for="qk-q">Member (BP number, name or cellphone)</label><input id="qk-q" autocomplete="off" placeholder="e.g. 252 or Nombela"><div id="qk-list"></div><div id="qk-form"></div></div>
    <div id="qk-done">${S.quickDone.length ? `<h2>Recorded now (${S.quickDone.length})</h2>${S.quickDone.map((d) => `<div class="urow"><span>${esc(d)}</span></div>`).join('')}` : ''}</div></section>`);
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const search = () => {
    const q = $('qk-q').value.trim(), n = norm(q), digits = q.replace(/\D/g, '');
    if (n.length < 2) { $('qk-list').innerHTML = ''; return; }
    const hits = S.roster.filter((e) => e.st === 'active' && (norm(e.bp).includes(n) || (digits.length >= 2 && e.bp.endsWith(digits.padStart(4, '0').slice(-4))) || norm(e.n + e.s).includes(n) || norm(e.s + e.n).includes(n) || (digits.length >= 6 && String(e.c || '').includes(digits)))).slice(0, 8);
    $('qk-list').innerHTML = hits.length ? hits.map((e) => `<button class="item" type="button" data-qk="${esc(e.bp)}"><span class="nm">${esc(e.bp)} · ${esc(e.n)} ${esc(e.s)}</span></button>`).join('') : '<p class="muted">No member found.</p>';
  };
  /** What was read from the slip, as one line for the form ("R500 · 3 Dec 2026 · reference Ellen T"). */
  const seenText = (f) => [f.amounts.length ? f.amounts.map((a) => R(a)).join(' or ') : '', f.dates[0] ? fmtDate(f.dates[0]) : '', f.ref ? `reference "${f.ref}"` : ''].filter(Boolean).join(' · ');
  const openForm = (bp) => {
    const e = S.roster.find((x) => x.bp === bp); if (!e) return;
    $('qk-list').innerHTML = ''; $('qk-q').value = `${e.bp} · ${e.n} ${e.s}`;
    const rd = S.slipRead && !S.slipRead.error ? S.slipRead : null, f = rd && rd.facts;
    if (S.shared) { S.slipBp = e.bp; slipBox(); }
    recordForm($('qk-form'), { bp: e.bp, shared: S.shared, prefill: f ? { amount: f.amounts[0], date: f.dates[0], amounts: f.amounts, dates: f.dates, seen: seenText(f) || 'nothing clear' } : null,
      saveLabel: 'Save and do the next one', save: (d) => run('adminRecordCash', d, 'Saving…'),
      done: (r, d) => {
        // What was read is kept on the payment, as "Read the proof" does: the reference and time help the money check.
        if (f && r.payNo) runBg('adminSaveProofFacts', { no: r.payNo, facts: { amounts: f.amounts, dates: f.dates, times: f.times, ref: f.ref } }, (x) => { const m = sameSlipMsg(r.payNo, x); if (m) toast(m); });
        S.quickDone.unshift(`${r.payNo} · ${e.bp} ${e.n} ${e.s} · ${R(d.amount)}`); S.shared = null; S.slipRead = null; S.slipBp = null;
        toast(`${r.payNo} saved. Another admin (not you) confirms it.`); quickView();
      } }, recDeps);
    $('qk-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const slipBox = async () => {
    const box = $('qk-slip'); if (!box) return;
    if (!S.shared) {
      box.innerHTML = `<h2>Start from the slip</h2><label for="qk-f">Proof of payment (photo, screenshot or PDF)</label><input id="qk-f" type="file" accept="image/*,application/pdf">
        <p class="muted">Or share it from WhatsApp into this app. It is read on this phone only.</p>
        <p class="muted">Admin not in WhatsApp's Share list (Samsung Internet, Huawei, iPhone)? Save the slip from WhatsApp (open it, then ⋮ and Save; on an iPhone, Share and Save Image), then choose it here.</p>`;
      $('qk-f').onchange = () => { const f = $('qk-f').files[0]; if (f) { S.shared = f; S.slipRead = null; S.slipBp = null; slipBox(); } };
      return;
    }
    const isImg = /^image\//.test(S.shared.type || '');
    if (S.slipUrl && S.slipFor !== S.shared) { URL.revokeObjectURL(S.slipUrl); S.slipUrl = null; }
    if (isImg && !S.slipUrl) { S.slipUrl = URL.createObjectURL(S.shared); S.slipFor = S.shared; }
    const pic = isImg ? `<img class="qk-pic" src="${esc(S.slipUrl)}" alt="The slip">` : `<p class="muted">${esc(S.shared.name)}</p>`;
    const closeBtn = '<button class="btn alt" type="button" id="qk-x">Close this slip</button><p class="muted">For a slip that is not a payment to the society, or not from one of our members. Nothing is saved.</p>';
    if (!S.slipRead) {
      box.innerHTML = `<h2>The slip</h2>${pic}<p class="muted" role="status">Reading the slip… (the first time takes longer)</p>`;
      const file = S.shared;
      try {
        const text = await proofText(file, /\.pdf$/i.test(file.name || ''));
        if (S.shared !== file) return;
        S.slipRead = { facts: factsFrom(text), ...membersOn(text, S.roster, S.soc.name || SOCIETY_NAME) };
      } catch (e) { if (S.shared !== file) return; S.slipRead = { error: true, facts: null, list: [] }; }
      return slipBox();
    }
    const rd = S.slipRead, f = rd.facts, picked = S.slipBp;
    const who = rd.list.map((x) => { const e = S.roster.find((m) => m.bp === x.bp) || { n: '', s: '' };
      return `<div class="urow qk-sug"><span><b>${esc(x.bp)} · ${esc(e.n)} ${esc(e.s)}</b><br><span class="muted">${esc(x.why)}${e.st === 'waiting' ? ' · waiting list' : ''}</span></span><button class="mini" type="button" data-qkyes="${esc(x.bp)}">Yes</button></div>`; }).join('');
    box.innerHTML = `<h2>The slip</h2>${pic}
      ${rd.error ? '<p class="warn">Could not read this slip. Look at it yourself and search for the member below.</p>'
        : `<p>${seenText(f) ? `Read: <b>${esc(seenText(f))}</b>` : 'No amount, date or reference could be read.'}</p>`}
      ${picked ? `<p class="ok">✓ Recording it for ${esc(picked)} below.</p>` : rd.list.length ? `<h3>Is this the same person?</h3>${who}<p class="muted">Not them? Search for the member below.</p>`
        : rd.error ? '' : '<p class="warn">No member\'s BP number, cellphone or name was found on the slip. Search for the member below, or close the slip.</p>'}
      ${closeBtn}`;
    box.querySelectorAll('[data-qkyes]').forEach((b) => { b.onclick = () => openForm(b.dataset.qkyes); });
    $('qk-x').onclick = () => { S.shared = null; S.slipRead = null; S.slipBp = null; quickView(); };
  };
  $('qk-q').oninput = search;
  $('qk-list').onclick = (ev) => { const b = ev.target.closest('[data-qk]'); if (b) openForm(b.dataset.qk); };
  slipBox();
  if (!S.shared) $('qk-q').focus();
}
/* ---------- contributions: who has contributed, money paid ahead, today ---------- */
const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;
const feeInUse = () => Number(S.soc.regFee || 0) > 0 && S.soc.regFeeLive !== false;
/** Who owes a contribution: active members who have paid the registration fee and joined before it was due (the same rule the server uses). */
const dueMs = (v) => (v && v.toMillis ? v.toMillis() : v && v.$date ? Date.parse(v.$date) || 0 : v ? Date.parse(v) || 0 : 0);
const owesCall = (e, c) => e.st === 'active' && (!feeInUse() || e.fee === 'paid') && !(c && dueMs(c.due) && e.j && e.j >= dueMs(c.due));
const cline = (mark, text, amount, note) => `<div class="cl"><span class="ci" aria-hidden="true">${mark}</span><span class="ct">${text}${note ? `<small>${note}</small>` : ''}</span><b>${amount}</b></div>`;
const person = (h, extra) => `<div class="urow"><button class="item" type="button" data-bp="${esc(h.bp)}"><span class="nm">${esc(h.bp)} · ${esc(h.name)}</span><span class="muted">${extra}</span></button></div>`;

/** One contribution: who owes it, who has contributed (paid themselves or from money paid ahead) and who still has to pay. */
function callCard(c, x, owe, liableN) {
  const paidSelf = x ? x.paidLiable : liableN - owe.length, fromAhead = x ? x.creditLiable : 0, still = owe.length;
  const done = paidSelf + fromAhead, total = x ? x.liable : liableN;
  const pct = total ? Math.round(100 * done / total) : 0;
  return `<details class="card fold" ${c.open ? 'open' : ''}><summary><h2>${esc(c.id)} · ${esc(c.person)} <span class="chip ${c.open ? 'warn' : 'ok'}">${c.open ? 'Open' : 'Closed'}</span></h2></summary>
      <div class="ring-row">${ring(pct)}<div><div class="big">${done} <small>of ${total} members have contributed</small></div><div class="muted">${R(done * c.amount)} of ${R(total * c.amount)}${c.open && c.due ? ` · due ${esc(fmtWhen(c.due))}` : ''}</div></div></div>
      <div class="clist">
        ${cline('✓', `${plural(paidSelf, 'member')} paid themselves`, R(paidSelf * c.amount))}
        ${x ? cline('✓', `${plural(fromAhead, 'member')} paid from money they had paid ahead`, R(fromAhead * c.amount)) : ''}
        ${c.open ? cline('○', `${plural(still, 'member')} still to pay`, R(still * c.amount)) : ''}
        ${x && x.others ? cline('+', `${plural(x.others, 'member')} who ${x.others === 1 ? 'has' : 'have'} not paid registration also paid`, R(x.others * c.amount)) : ''}
      </div>
      <p class="muted">Only active members who have paid the registration fee owe it (also those who joined after ${esc(c.id)} opened, but not those who joined after it was due): ${total} members.</p>
      ${!c.open && ((c.keptOwing || []).length || (c.removedAtClose || []).length) ? (() => {
        const still = (c.keptOwing || []).map((bp) => (S.roster || []).find((e) => e.bp === bp) || { bp, n: '', s: '' }).filter((e) => !(e.pc || []).includes(c.id) && e.st !== 'left');
        return `<p><b>At closing:</b> ${plural((c.keptOwing || []).length, 'member')} kept owing${(c.removedAtClose || []).length ? `, ${plural(c.removedAtClose.length, 'member')} removed (rule 7.2)` : ''}.</p>
          ${still.length ? `<h3>Still owing ${esc(c.id)} (${still.length})</h3>${still.slice(0, 400).map((e) => `<div class="urow"><span>${esc(e.bp)} · ${esc(e.n)} ${esc(e.s)}${e.hold ? ' · on hold' : ''}</span></div>`).join('')}` : `<p class="ok">✓ Everyone kept owing has paid it.</p>`}`;
      })() : ''}
      ${c.paidAmount ? `${kv([[c.paidVia ? 'Paid for the family' : 'Family received', `${R(c.paidAmount)} on ${fmtDate(c.paidAt)}${c.paidVia ? ` (through ${c.paidVia.name})` : ''}`]])}
        ${c.payoutProof ? `<p class="ok">✓ Proof the family was paid · added by ${esc(c.payoutProof.by)}, ${esc(fmtDate(c.payoutProof.at))} <button class="lnk" type="button" data-file="${esc(c.payoutProof.file)}">View</button></p>` : `<p class="warn">${c.paidVia ? `Waiting for ${esc(c.paidVia.name)}'s proof that the family was paid.` : 'Add the bank\'s proof that the family was paid.'}</p>`}
        ${full() && c.requestNo ? `<details class="fold"><summary>${c.payoutProof ? 'Replace the proof' : 'Add the proof the family was paid'}</summary><label for="ppf-${esc(c.id)}">Proof of payment (photo or PDF)</label><input id="ppf-${esc(c.id)}" type="file" accept="image/*,application/pdf"><button class="btn" type="button" data-pproof="${esc(c.requestNo)}" data-pcall="${esc(c.id)}">Save the proof</button></details>` : ''}<a class="btn wa" href="${esc(shareWa(afterMsg(c)))}" target="_blank" rel="noopener">Send the thank-you note to the group</a>${c.open ? '' : `<button class="btn alt" type="button" data-thanks="${esc(c.id)}">Make a thank-you picture</button>`}` : ''}
      <details><summary>More about ${esc(c.id)}</summary>${kv([['Amount', R(c.amount)], ['Opened', fmtWhen(c.openedAt)], ['Due', fmtWhen(c.due)], ['Request', c.requestNo]])}</details>
      ${c.open ? `<h3>Still to pay (${still})</h3>${owe.slice(0, 400).map((e) => `<div class="urow"><span>${esc(e.bp)} · ${esc(e.n)} ${esc(e.s)}${e.hold ? ' · on hold' : ''}</span>${wa(e.c, '') ? `<a class="mini ${(c.reminded || {})[e.bp] ? 'done' : ''}" data-remind="${esc(c.id)}|${esc(e.bp)}" target="_blank" rel="noopener" href="${esc(wa(e.c, callRemindMsg(c, e, S.owesAll ? S.owesAll(e) : null)))}">${(c.reminded || {})[e.bp] ? 'Reminded ✓' : 'Remind'}</a>` : ''}</div>`).join('')}
        <a class="btn wa" href="${esc(shareWa(groupMsg(c)))}" target="_blank" rel="noopener">Share with the members' group</a>
        <button class="btn alt" type="button" data-prog="${esc(c.id)}" data-got="${done * c.amount}">Make a progress picture</button>
        <button class="btn alt" type="button" data-thanks="${esc(c.id)}">Make a thank-you picture</button>
        <div class="row tools"><button class="btn" type="button" data-rqall="${esc(c.id)}">Remind all</button><button class="btn alt" type="button" data-callcsv="${esc(c.id)}">Download for Excel</button></div>
        <button class="btn bad" type="button" data-close="${esc(c.id)}">Close this contribution</button>` : ''}</details>`;
}
/** Money members paid ahead: how much is held now, and a short sum showing how it got there. */
function aheadCard(a) {
  const p = a.pot, lv = a.levy, used = a.calls.filter((c) => c.fromCredit > 0);
  return `<h2 class="sec">Money paid ahead</h2><div class="card">
      <p class="lead2"><b>${R(p.left)}</b> is held for ${plural(p.holders, 'member')} to pay future contributions.</p>
      <p class="muted">That pays ${plural(p.whole, 'contribution')} (${R(p.whole * lv)}).${p.rest ? ` ${R(p.rest)} is in amounts too small to pay a contribution yet.` : ''} When a contribution opens, it is paid from this money first.</p>
      <h3>How we got to ${R(p.left)}</h3>
      <div class="clist">
        ${cline('+', 'Paid ahead by members', R(p.receivedMember))}
        ${cline('+', 'Extra credit added by admins', R(p.receivedAdmin), 'when someone paid too much or paid twice')}
        ${p.removed ? cline('−', 'Taken off by admins', R(p.removed), 'corrections') : ''}
        ${used.map((c) => cline('−', `Used to pay ${esc(c.id)}`, R(c.fromCredit * c.amount), plural(c.fromCredit, 'member'))).join('')}
        ${p.leftReturn ? cline('−', 'To give back to members who left', R(p.leftReturn), plural(p.returning, 'member')) : ''}
        ${cline('=', '<b>Held now</b>', R(p.left))}
      </div>
      ${p.balanced ? '<p class="ok">✓ This adds up with what each member holds.</p>' : `<p class="err">This does not add up with what each member holds (a difference of ${R(Math.abs(p.creditAll - p.expected))}). Check the members' credit histories.</p>`}
      ${a.holders.length ? `<details><summary>Who has money paid ahead (${a.holders.length})</summary>${a.holders.map((h) => person(h, `${R(h.credit)}${h.whole ? ` · pays ${plural(h.whole, 'contribution')}` : ''}${h.rest ? ` + ${R(h.rest)}` : ''}`)).join('')}</details>` : ''}
      ${a.returning.length ? `<details><summary>To give back to members who left (${a.returning.length})</summary>${a.returning.map((h) => person(h, R(h.credit))).join('')}</details>` : ''}</div>`;
}
/** One line about today. */
function todayLine(a) {
  const t = a.today;
  const parts = [`${plural(t.paidDirect, 'member')} paid a contribution (${R(t.paidDirectAmount)})`];
  if (t.fromAdvance) parts.push(`${plural(t.fromAdvance, 'member')} ${t.fromAdvance === 1 ? 'was' : 'were'} paid from money paid ahead (${R(t.fromAdvanceAmount)})`);
  if (t.newAdvance) parts.push(`${plural(t.newAdvance, 'contribution')} ${t.newAdvance === 1 ? 'was' : 'were'} paid ahead for later (${R(t.newAdvanceAmount)})`);
  return `<h2 class="sec">Today · ${esc(fmtDate(t.date))}</h2><div class="card"><p style="margin:0">${parts.join('; ')}.</p></div>`;
}
async function callsView() {
  busy(true);
  let calls = [], adv = null;
  try { await loadRoster(); calls = (await getDocs(query(collection(db, sp() + '/calls'), orderBy('openedAt', 'desc'), limit(30)))).docs.map((d) => d.data()); } catch (e) { toast(e.message); } finally { busy(false); }
  if (full()) { try { adv = await run('adminAdvanceFigures', {}, false); } catch (e) { adv = null; } }
  const liableOf = (c) => S.roster.filter((e) => owesCall(e, c));
  const oweOf = (c) => liableOf(c).filter((e) => !(e.pc || []).includes(c.id));
  // Every open contribution a member still owes, oldest first (what their money pays first).
  const msOf = (v) => (v && v.toMillis ? v.toMillis() : v ? Date.parse(v) || 0 : 0);
  const openOldest = calls.filter((x) => x.open).sort((a, b) => msOf(a.openedAt) - msOf(b.openedAt));
  const owesAll = (e) => openOldest.filter((x) => !(e.pc || []).includes(x.id) && liableOf(x).some((y) => y.bp === e.bp));
  S.owesAll = owesAll; S.openOldest = openOldest; S.oweOf = oweOf; S.callList = calls;
  const card = (c) => callCard(c, adv && adv.calls.find((z) => z.id === c.id), oweOf(c), liableOf(c).length);
  const open = calls.filter((c) => c.open), closed = calls.filter((c) => !c.open);
  view(`<section>${back()}<h1>Contributions</h1>
    ${open.map(card).join('')}
    ${adv ? aheadCard(adv) : ''}
    ${adv ? todayLine(adv) : ''}
    ${closed.length ? `<h2 class="sec">Closed</h2>${closed.map(card).join('')}` : ''}
    ${calls.length ? '' : empty('No contributions yet. One opens when a support request is approved.')}</section>`);
  $('app').querySelectorAll('[data-rqall]').forEach((b) => { b.onclick = () => {
    const c = calls.find((x) => x.id === b.dataset.rqall); if (!c) return;
    remindQueue(oweOf(c).filter((e) => !(c.reminded || {})[e.bp]), (e) => callRemindMsg(c, e, owesAll(e)),
      (e) => run('adminMarkReminded', { callId: c.id, bp: e.bp }, false).catch(() => {}));
  }; });
  $('app').querySelectorAll('[data-callcsv]').forEach((b) => { b.onclick = () => { const c = calls.find((x) => x.id === b.dataset.callcsv); if (c) downloadCsv(`${c.id} still to pay`, ROSTER_HEAD, rosterRows(oweOf(c))); }; });
}
async function reportView() {
  busy(true);
  let pays = [], reqs = [];
  try {
    pays = (await getDocs(query(collection(db, sp() + '/payments'), where('status', '==', 'confirmed')))).docs.map((d) => d.data());
    reqs = (await getDocs(query(collection(db, sp() + '/requests'), where('status', '==', 'paid')))).docs.map((d) => d.data());
  } catch (e) { toast(e.message); } finally { busy(false); }
  const months = {};
  const mk = (v) => { const d = v && v.toDate ? v.toDate() : null; return d ? d.toISOString().slice(0, 7) : 'unknown'; };
  pays.forEach((p) => { const k = mk(p.decidedAt || p.receivedAt); months[k] = months[k] || { in: 0, reg: 0, con: 0, out: 0, n: 0 }; months[k].in += Number(p.amount || 0); months[k].n++; (p.items || []).includes('REG') ? months[k].reg++ : months[k].con++; });
  reqs.forEach((r) => { const k = mk(r.paidAt); months[k] = months[k] || { in: 0, reg: 0, con: 0, out: 0, n: 0 }; months[k].out += Number(r.paidAmount || 0); }); // what the family was actually paid, not the limit
  const rows = Object.keys(months).sort().reverse();
  const chartItems = Object.keys(months).filter((k) => k !== 'unknown').sort().slice(-8).map((k) => ({ l: mLabel(k), v: months[k].in }));
  const tot = rows.reduce((t, k) => ({ in: t.in + months[k].in, out: t.out + months[k].out, n: t.n + months[k].n }), { in: 0, out: 0, n: 0 });
  const kR = (v) => 'R' + (v >= 1000 ? Math.round(v / 100) / 10 + 'k' : v);
  view(`<section>${back()}<h1>Monthly report</h1>${rows.length ? `<div class="wkgrid"><div class="wk"><div class="wkl">Money in (all time)</div><div class="wkv">${R(tot.in)}</div></div><div class="wk"><div class="wkl">Paid out</div><div class="wkv">${R(tot.out)}</div></div><div class="wk"><div class="wkl">Confirmed payments</div><div class="wkv">${tot.n}</div></div><div class="wk"><div class="wkl">Balance (in less out)</div><div class="wkv">${R(tot.in - tot.out)}</div></div></div>
    <div class="card"><h3 class="ch" style="margin-top:0">Money in per month</h3>${barsSvg(chartItems, kR)}</div>
    <div class="card"><h3 class="ch" style="margin-top:0">Payments confirmed per month</h3>${barsSvg(Object.keys(months).filter((k) => k !== 'unknown').sort().slice(-8).map((k) => ({ l: mLabel(k), v: months[k].n })), (v) => String(v))}</div><div class="card tbl"><table class="t"><thead><tr><th align="left">Month</th><th align="right">Money in</th><th align="right">Payments</th><th align="right">Paid out</th></tr></thead><tbody>
    ${rows.map((k) => `<tr><td>${esc(k)}</td><td align="right">${R(months[k].in)}</td><td align="right">${months[k].n}</td><td align="right">${R(months[k].out)}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted">Money in counts confirmed payments by the month they were confirmed. Paid out counts support requests marked paid.</p>` : empty('No confirmed payments yet.')}</section>`);
}
async function logView() {
  busy(true);
  let rows = [];
  try { rows = (await getDocs(query(collection(db, sp() + '/log'), orderBy('at', 'desc'), limit(400)))).docs.map((d) => d.data()); } catch (e) { toast(e.message); } finally { busy(false); }
  // A filter: words (a BP number, a payment number, an action) and which admin, over the latest 400 entries.
  const admins = [...new Set(rows.map((r) => r.admin).filter(Boolean))].sort();
  view(`<section>${back()}<h1>Activity log</h1>
    <div class="card logf"><label for="lg-q">Find</label><input id="lg-q" type="search" placeholder="BP, payment number or action" autocomplete="off">
    <label for="lg-a">Admin</label><select id="lg-a"><option value="">Everyone</option>${admins.map((a) => `<option>${esc(a)}</option>`).join('')}</select>
    <p class="muted" id="lg-n" aria-live="polite"></p></div>
    <div class="card" id="lg-list"></div></section>`);
  const paint = () => {
    const q = $('lg-q').value.trim().toLowerCase(), a = $('lg-a').value;
    const hit = rows.filter((r) => (!a || r.admin === a) && (!q || `${r.action} ${r.details || ''} ${r.admin}`.toLowerCase().includes(q)));
    $('lg-n').textContent = q || a ? `${hit.length} of the latest ${rows.length}` : `The latest ${rows.length}`;
    $('lg-list').innerHTML = hit.map((r) => `<p><b>${esc(fmtWhen(r.at))}</b> · ${esc(r.admin)}: ${esc(r.action)}${r.details ? ' · <span class="muted">' + esc(r.details) + '</span>' : ''}</p>`).join('') || `<p class="muted">${rows.length ? 'Nothing matches.' : 'Nothing yet.'}</p>`;
  };
  $('lg-q').oninput = paint; $('lg-a').onchange = paint; paint();
}
function addView() {
  view(`<section>${back()}<h1>Add a member</h1><div class="card">
    <label for="nm-n">Name(s)</label><input id="nm-n"><label for="nm-s">Surname</label><input id="nm-s"><label for="nm-c">Cellphone</label><input id="nm-c" inputmode="tel">
    <p class="muted">They join the main list if there is space, otherwise the waiting list. They get a BP number and a secret code.</p>
    <div class="err" id="nm-e" role="alert"></div><button class="btn" type="button" id="nm-go">Add member</button><div id="nm-out"></div></div></section>`);
  $('nm-go').onclick = () => run('adminAddMember', { name: $('nm-n').value, surname: $('nm-s').value, cell: $('nm-c').value }, 'Saving…').then((r) => {
    $('nm-out').innerHTML = `<p class="ok">${esc(r.bp)} added (${esc(r.status === 'active' ? 'main list' : 'waiting list')}). Secret code: <b>${esc(r.code)}</b>. It is shown only now.</p><a class="btn wa" href="${esc(r.invite)}" target="_blank" rel="noopener">Send welcome on WhatsApp</a>`;
    S.roster = [];
  }, (e) => { $('nm-e').textContent = e.message; });
}
async function adminsView() {
  busy(true);
  let rows = [];
  try { rows = (await getDocs(collection(db, sp() + '/admins'))).docs.map((d) => d.data()); } catch (e) { toast(e.message); } finally { busy(false); }
  view(`<section>${back()}<h1>Admins</h1><div class="card">${rows.map((a) => `<div class="urow"><span><b>${esc(a.name)}</b> · ${esc(a.email)} · ${esc(sc(a.role))}${a.hasPin ? ' · has a PIN' : ''}</span><span>${full() ? `<button class="mini alt" type="button" data-pin="${esc(a.email)}" data-name="${esc(a.name)}">New PIN</button>` : ''}${a.email !== S.me.email ? ` <button class="mini alt" type="button" data-rmadm="${esc(a.email)}">Remove</button>` : ''}</span></div>`).join('')}</div>
    <div id="pin-out"></div>
    ${S.me.owner ? `<h2 class="sec">Who approves payouts</h2><div class="card"><p class="muted">Every person ticked must approve a payout to a family before the money is sent.</p>
      ${rows.filter((a) => a.role === 'full').map((a) => `<label class="check"><input type="checkbox" data-appr="${esc(a.email)}" ${approvers().some((x) => x.email === a.email) ? 'checked' : ''}><span>${esc(a.name)}</span></label>`).join('')}
      <button class="btn" type="button" id="ap-go">Save</button></div>` : ''}
    <details class="card fold"><summary><h2>Add or change an admin</h2></summary><label for="ad-n">Name</label><input id="ad-n"><label for="ad-e">Google account email</label><input id="ad-e" type="email">
    <label for="ad-r">Role</label><select id="ad-r"><option value="full">Full (money and payouts)</option><option value="limited">Limited (no money)</option></select>
    <button class="btn" type="button" id="ad-go">Save</button></details></section>`);
  if ($('ap-go')) $('ap-go').onclick = () => run('adminSetPayoutApprovers', { emails: [...document.querySelectorAll('[data-appr]:checked')].map((c) => c.dataset.appr) }, 'Saving…')
    .then((r) => { S.soc.payoutApprovers = r.approvers; toast('Saved'); adminsView(); }, (e) => toast(e.message));
  $('ad-go').onclick = () => run('adminSetAdmin', { email: $('ad-e').value, name: $('ad-n').value, role: $('ad-r').value }, 'Saving…').then(() => { toast('Saved'); adminsView(); }, (e) => toast(e.message));
  $('app').querySelectorAll('[data-pin]').forEach((b) => { b.onclick = () => twoStep(b, () => run('adminNewPin', { email: b.dataset.pin }, 'Making a new PIN…').then((r) => {
    $('pin-out').innerHTML = `<div class="card"><p class="ok">New PIN for ${esc(b.dataset.name)}: <b>${esc(r.pin)}</b>. It is shown only now. Their old PIN no longer works.</p><p class="muted">Give it to them in person or by phone, not in a group chat.</p></div>`;
  }, (e) => toast(e.message))); });
  $('app').querySelectorAll('[data-rmadm]').forEach((b) => { b.onclick = () => twoStep(b, () => run('adminSetAdmin', { email: b.dataset.rmadm, role: null }, 'Removing…').then(() => { toast('Removed. Their access stopped at once.'); adminsView(); }, (e) => toast(e.message))); });
}
/* ---------- WhatsApp work list (invites with a new code, family-list reminders) ---------- */
const SEND = { kind: 'invite', group: '', list: [], i: 0 };
async function sendView() {
  view(`<section>${back()}<h1>Send WhatsApp messages</h1><div class="card">
    <label for="sd-k">Message</label><select id="sd-k"><option value="invite">Invite + secret code</option><option value="family">Family list reminder</option></select>
    <label for="sd-g">Group</label><select id="sd-g"><option value="">All</option><option>A</option><option>B</option><option>C</option><option value="D">D · joined online or new number</option></select>
    <button class="btn alt" type="button" id="sd-go">Show next member</button></div>
    <div id="sd-box"></div><p class="muted">Send about 30 to 50 at a time, then take a break, so WhatsApp does not see it as spam. An invite gives the member a new secret code; their old code stops working.</p></section>`);
  $('sd-k').value = SEND.kind; $('sd-g').value = SEND.group;
  $('sd-go').onclick = async () => {
    SEND.kind = $('sd-k').value; SEND.group = $('sd-g').value;
    try { SEND.list = (await run('adminSendList', { kind: SEND.kind, group: SEND.group }, 'Loading…')).list; SEND.i = 0; showNextSend(); } catch (e) { toast(e.message); }
  };
}
function showNextSend() {
  const m = SEND.list[SEND.i];
  if (!m) { $('sd-box').innerHTML = empty('Nobody left in this group.'); return; }
  const famMsg = `Sawubona ${m.first}. A reminder from ${S.soc.name || 'the society'}: please register your family list for ${m.bp} so your family can be supported. Open the member page, choose My family and sign in. Thank you!`;
  $('sd-box').innerHTML = `<div class="card"><p class="muted">${SEND.list.length - SEND.i} left${SEND.group ? ' in group ' + esc(SEND.group) : ''}</p><h2>${esc(m.bp)} · ${esc(m.name)}</h2><p>Group ${esc(m.group)} · ${esc(m.cell)}</p>
    ${SEND.kind === 'invite' ? '<button class="btn wa" type="button" id="sd-send">Send invite on WhatsApp</button>' : `<a class="btn wa" id="sd-fam" href="${esc(wa(m.cell, famMsg))}" target="_blank" rel="noopener">Send reminder on WhatsApp</a><button class="btn alt" type="button" id="sd-mark">Mark as sent</button>`}
    <button class="btn alt" type="button" id="sd-skip">Skip</button></div>`;
  $('sd-skip').onclick = () => { SEND.i++; showNextSend(); };
  if ($('sd-send')) $('sd-send').onclick = async () => {
    const w = window.open('', '_blank'); // opened now, so the phone does not block it
    try { const r = await run('adminSendInvite', { bp: m.bp }, 'Making a new code…'); if (w) w.location = r.wa; else location.href = r.wa; SEND.i++; showNextSend(); }
    catch (e) { if (w) w.close(); toast(e.message); }
  };
  if ($('sd-mark')) $('sd-mark').onclick = () => run('adminMarkSent', { bp: m.bp }, false).then(() => { SEND.i++; showNextSend(); }, (e) => toast(e.message));
}

async function weekView() {
  let r = null;
  busy(true);
  try { r = await run('adminWeekly', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return;
  const rows = r.text.split('\n').slice(1).map((l) => l.match(/^([^:]+):\s*(.+)$/)).filter((m) => m && !/^Admin page$/.test(m[1]));
  const cell = (m) => { const f = m[2].match(/^(\d+) of (\d+)(.*)$/);
    return f ? `<div class="wk"><div class="wkl">${esc(m[1])}</div><div class="wkv">${esc(f[1])} <small>of ${esc(f[2])}${esc(f[3])}</small></div><div class="bar"><i style="width:${Math.round(100 * f[1] / Math.max(1, f[2]))}%"></i></div></div>`
      : `<div class="wk"><div class="wkl">${esc(m[1])}</div><div class="wkv">${esc(m[2])}</div></div>`; };
  view(`<section>${back()}<h1>Weekly summary</h1><p class="muted">${esc(new Date().toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' }))}</p><div class="wkgrid">${rows.map(cell).join('')}</div>
    <div class="card"><h2 style="margin-top:0">Share with the admins</h2><p class="muted">The same summary as a WhatsApp message.</p><details><summary>Show the message</summary><pre class="week">${esc(r.text)}</pre></details>
    <a class="btn wa" href="https://wa.me/?text=${encodeURIComponent(r.text)}" target="_blank" rel="noopener">Share on WhatsApp</a>
    <button class="btn alt" type="button" id="wk-copy">Copy</button></div></section>`);
  $('wk-copy').onclick = () => navigator.clipboard.writeText(r.text).then(() => toast('Copied'), () => toast('Could not copy. Select the text instead.'));
}

async function dupsView() {
  let r = null;
  busy(true);
  try { r = await run('adminDuplicates', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return;
  const who = (x) => `<b>${esc(x.name)}</b><br><span class="muted">${x.personId === 'main' ? 'Main member' : esc(x.relationship || 'Family')} · ${esc(x.bp)} · ${esc(x.member)}</span>`;
  view(`<section>${back()}<h1>People listed twice</h1><p class="muted">The same name on two family lists, or twice on one. Check with the members, then mark "Not the same" or remove the extra entry.</p>
    ${r.pairs.length ? r.pairs.map((p) => `<div class="card dup"><div class="dupp"><span class="dupn">1</span><p>${who(p.a)}</p></div><div class="dupp"><span class="dupn">2</span><p>${who(p.b)}</p></div>
      <div class="dupact"><button class="btn alt" type="button" data-nd="${esc(p.key)}">Not the same person</button>
      ${full() ? [p.a, p.b].filter((x) => x.personId !== 'main').map((x) => `<button class="btn bad" type="button" data-rm="${esc(x.bp)}|${esc(x.personId)}">Remove from ${esc(x.bp)}</button>`).join('') : ''}</div></div>`).join('') : empty('Nobody is listed twice.')}
    ${r.total > r.pairs.length ? `<p class="muted">Showing ${r.pairs.length} of ${r.total}.</p>` : ''}</section>`);
  $('app').querySelectorAll('[data-nd]').forEach((b) => { b.onclick = () => run('adminNotDuplicate', { key: b.dataset.nd }, 'Saving…').then(dupsView, (e) => toast(e.message)); });
  $('app').querySelectorAll('[data-rm]').forEach((b) => { b.onclick = async () => {
    const [bp, personId] = b.dataset.rm.split('|');
    const reason = await askText('Remove this person', { label: 'Why? (kept in the activity log)', value: 'Listed twice', ok: 'Remove', danger: true }); if (!reason) return;
    run('adminFamily', { bp, op: 'remove', personId, reason }, 'Removing…').then(() => { toast('Removed'); dupsView(); }, (e) => toast(e.message));
  }; });
}

async function depositsView() {
  busy(true);
  let r;
  try { r = await run('adminDeposits', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return view(`<section>${back()}<h1>Unlinked bank deposits</h1><p class="err">Could not load. Please try again.</p><button class="btn" type="button" data-go="deposits">Try again</button></section>`);
  const card = (d) => `<div class="card dep"><p><b>R${esc(d.amount)}</b> · ${esc(d.date)}<br><span class="muted">${esc(d.desc)}</span></p>
    ${d.hint ? `<p class="muted">Could be: ${esc(d.hint)}</p>` : ''}
    ${full() ? `<div class="dupact"><button class="btn" type="button" data-link="${esc(d.id)}">Link to member</button>
    <button class="btn alt" type="button" data-aside="${esc(d.id)}">Not a member payment</button></div>` : ''}</div>`;
  view(`<section>${back()}<h1>Unlinked bank deposits</h1>
    <p class="muted">Money on the bank statement that we could not tie to a member. Linking one files a payment to check, and a different admin confirms it.</p>
    <p><b>${r.open.length}</b> waiting · R${esc(r.total)} · ${r.done} dealt with</p>
    ${r.open.length ? r.open.map(card).join('') : empty('Nothing is waiting.')}
    ${full() ? `<details class="card fold"><summary><h2>Add a deposit</h2></summary>
      <label>Date<input id="dp-d" type="date"></label><label>Amount (R)<input id="dp-a" inputmode="decimal"></label>
      <label>Description (as on the statement)<input id="dp-t" maxlength="120"></label><button class="btn" type="button" id="dp-go">Add</button></details>` : ''}</section>`);
  $('app').querySelectorAll('[data-link]').forEach((b) => { b.onclick = () => {
    const id = b.dataset.link, d = r.open.find((x) => x.id === id); if (!d) return;
    const box = document.createElement('div'); b.replaceWith(box);
    recordForm(box, { askBp: true, fixed: { amount: d.amount, date: d.date }, saveLabel: 'Link to this member',
      save: (x) => run('adminDepositAssign', { id, bp: x.bp, items: x.items }, 'Saving…'), done: () => setTimeout(depositsView, 1500) }, recDeps);
    box.querySelector('input').focus();
  }; });
  $('app').querySelectorAll('[data-aside]').forEach((b) => { b.onclick = async () => {
    const reason = await askText('Set this deposit aside', { label: 'Why? (kept in the activity log)', ok: 'Set aside' }); if (!reason) return;
    run('adminDepositAssign', { id: b.dataset.aside, ignore: true, reason }, 'Saving…').then(() => { toast('Set aside'); depositsView(); }, (e) => toast(e.message));
  }; });
  if ($('dp-go')) $('dp-go').onclick = () => run('adminDepositAdd', { date: $('dp-d').value, amount: Number($('dp-a').value), desc: $('dp-t').value }, 'Saving…').then(() => { toast('Added'); depositsView(); }, (e) => toast(e.message));
}

/** The money ledger (full admins): every rand in and out of the fund, the balance, and other money waiting for a second admin. */
const LEDGER_PAGE = 60;
async function ledgerView(shown = LEDGER_PAGE) {
  busy(true);
  let r;
  try { r = await run('adminLedger', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return view(`<section>${back()}<h1>Money ledger</h1><p class="err">Could not load. Please try again.</p><button class="btn" type="button" data-go="ledger">Try again</button></section>`);
  const t = r.totals, c = r.check;
  const sign = (e) => (e.dir === 'in' ? '+' : '−') + R(e.amount);
  const what = (e) => (e.kind === 'payment' ? `Payment ${e.ref} · ${e.bp}` : e.kind === 'credit' ? `Added as credit · ${e.bp}` : e.kind === 'payout' ? `Paid to the family · ${e.ref}` : `${e.dir === 'in' ? 'Other money in' : 'Money out'} · ${e.ref}`);
  const row = (e) => `<div class="urow"><span><b>${esc(what(e))}</b><br><span class="muted">${esc(e.day)}${e.note ? ' · ' + esc(e.note) : ''}${e.by ? ' · ' + esc(e.recordedBy ? `${e.recordedBy}, confirmed by ${e.by}` : e.by) : ''}</span></span><b class="${e.dir === 'in' ? 'ok' : ''}">${esc(sign(e))}</b></div>`;
  const wait = (o) => `<div class="urow"><span><b>${o.dir === 'in' ? 'Money in' : 'Money out'} · ${esc(R(o.amount))}</b> · ${esc(o.no)}<br><span class="muted">${esc(o.day)} · ${esc(o.reason)} · ref ${esc(o.bankRef)} · recorded by ${esc(o.recordedBy)}</span></span>
    ${o.mine ? '<span class="chip warn">Another admin confirms</span>' : `<span class="row"><button class="mini" type="button" data-oc="${esc(o.no)}">Confirm</button><button class="mini alt" type="button" data-or="${esc(o.no)}">Not accepted</button></span>`}</div>`;
  const checkHtml = c.ok
    ? '<p class="ok">✓ Every confirmed payment and every payout to a family is in the ledger.</p>'
    : `<div class="card"><p class="err"><b>The ledger does not match the payments yet.</b></p><p class="muted">${c.missing.length ? `${c.missing.length} not in the ledger yet. ` : ''}${c.wrong.length ? `${c.wrong.length} with a different amount: ${esc(c.wrong.join(', '))}. ` : ''}${c.extra.length ? `${c.extra.length} for a payment or request that is not confirmed or paid: ${esc(c.extra.join(', '))}.` : ''}</p>
      ${S.me.owner && c.missing.length ? '<button class="btn" type="button" id="lg-fill">Add the earlier money to the ledger</button>' : ''}</div>`;
  view(`<section>${back()}<h1>Money ledger</h1>
    <p class="muted">Every rand that came into the fund or went out. Nothing here is ever changed or deleted: a mistake is put right with a new entry.</p>
    <div class="wkgrid"><div class="wk"><div class="wkl">Balance (in less out)</div><div class="wkv">${R(t.balance)}</div></div>
      <div class="wk"><div class="wkl">Held for members (paid ahead)</div><div class="wkv">${R(r.held)}</div></div>
      <div class="wk"><div class="wkl">Money in</div><div class="wkv">${R(t.in)}</div></div><div class="wk"><div class="wkl">Money out</div><div class="wkv">${R(t.out)}</div></div></div>
    ${checkHtml}
    <h2 class="sec">Where it came from and went</h2><div class="card">${kv([['Joining fees', R(t.reg)], ['Contributions', R(t.contrib)], ['Paid ahead', R(t.ahead)],
      ['More (or less) than was due', t.extra ? R(t.extra) : ''], ['Other money in', t.otherIn ? R(t.otherIn) : ''], ['Paid to families', R(t.payouts)], ['Other money out', R(t.otherOut)]])}</div>
    ${r.waiting.length ? `<h2 class="sec">Waiting for a second admin <small>${r.waiting.length}</small></h2><div class="card">${r.waiting.map(wait).join('')}</div>` : ''}
    ${S.me.owner ? `<details class="card fold" id="lg-cr"><summary><h2>Money added as credit</h2></summary>
      <p class="muted">Before 1.48.4, admins could add a member's advance payment straight onto their credit, so the money never came into the ledger. This finds those entries. Untick any that are not real money in (for example credit that was later taken off as counted twice), then add the rest once.</p>
      <div id="lg-crl"></div><button class="btn alt" type="button" id="lg-crf">Find them</button></details>` : ''}
    <details class="card fold"><summary><h2>Record other money</h2></summary>
      <p class="muted">For money in or out that is not a member's payment or a family's payout: costs, bank charges, corrections. A different admin confirms it before it counts.</p>
      <label>In or out<select id="lg-dir"><option value="out">Money out</option><option value="in">Money in</option></select></label>
      <label>Amount (R, whole rands)<input id="lg-amt" inputmode="numeric"></label><label>Date (as on the bank statement)<input id="lg-day" type="date"></label>
      <label>What was it for?<input id="lg-why" maxlength="120" placeholder="e.g. Admin costs"></label><label>Reference on the bank statement<input id="lg-ref" maxlength="60"></label>
      <button class="btn" type="button" id="lg-add">Save: a different admin confirms</button></details>
    <h2 class="sec">Entries <small>${t.count}, newest first</small></h2>
    <div class="card">${r.entries.length ? r.entries.slice(0, shown).map(row).join('') : '<p class="muted">Nothing in the ledger yet.</p>'}</div>
    ${r.entries.length > shown ? '<button class="btn alt" type="button" id="lg-more">Show more</button>' : ''}
    ${r.entries.length ? '<button class="btn alt" type="button" id="lg-csv">Download for Excel</button>' : ''}</section>`);
  const again = () => ledgerView(shown);
  $('lg-add').onclick = () => run('adminOtherAdd', { dir: $('lg-dir').value, amount: Number($('lg-amt').value), day: $('lg-day').value, reason: $('lg-why').value, bankRef: $('lg-ref').value }, 'Saving…')
    .then((x) => { toast(`${x.no} saved. A different admin confirms it.`); again(); }, (e) => toast(e.message));
  $('app').querySelectorAll('[data-oc]').forEach((b) => { b.onclick = () => twoStep(b, () => run('adminOtherDecide', { no: b.dataset.oc, decision: 'confirmed' }, 'Saving…').then(() => { toast('Confirmed. It is in the ledger.'); again(); }, (e) => toast(e.message))); });
  $('app').querySelectorAll('[data-or]').forEach((b) => { b.onclick = async () => {
    const note = await askText('Not accepted', { label: 'Why? (the admin who recorded it sees this)', ok: 'Not accepted', danger: true }); if (!note) return;
    run('adminOtherDecide', { no: b.dataset.or, decision: 'rejected', note }, 'Saving…').then(() => { toast('Not accepted'); again(); }, (e) => toast(e.message));
  }; });
  if ($('lg-more')) $('lg-more').onclick = () => ledgerView(shown + LEDGER_PAGE);
  if ($('lg-csv')) $('lg-csv').onclick = () => downloadCsv('money-ledger', ['Date', 'Entry', 'In or out', 'Amount', 'Reference', 'BP', 'Joining fee', 'Contributions', 'Paid ahead', 'More or less than due', 'Note', 'Confirmed by'],
    r.entries.map((e) => [e.day, e.id, e.dir === 'in' ? 'In' : 'Out', e.amount, e.ref, e.bp, ...(e.parts ? [e.parts.reg, e.parts.contrib, e.parts.ahead, e.parts.extra] : ['', '', '', '']), e.note, e.by]));
  if ($('lg-crf')) $('lg-crf').onclick = async () => {
    let d; try { d = await run('adminLedgerCredits', { dry: true }, 'Checking…'); } catch (e) { return toast(e.message); }
    if (!d.found.length) { $('lg-crl').innerHTML = '<p class="ok">✓ Nothing left to add: every credit entry is in the ledger.</p>'; $('lg-crf').classList.add('hide'); return; }
    const sum = () => [...document.querySelectorAll('[data-crid]')].filter((x) => x.checked).reduce((t, x) => t + Number(x.dataset.amt), 0);
    $('lg-crl').innerHTML = `${d.found.map((c) => `<label class="check"><input type="checkbox" data-crid="${esc(c.id)}" data-amt="${c.amount}" checked><span><b>${esc(c.bp)} · ${R(c.amount)}</b> · ${esc(c.kind === 'ahead' ? 'paid ahead' : 'paid more')}<br><span class="muted">${esc(c.day)} · ${esc(c.member)} · added by ${esc(c.by)}: ${esc(c.reason)}${c.ref ? ' (' + esc(c.ref) + ')' : ''}</span></span></label>`).join('')}
      <p><b id="lg-crs"></b></p><button class="btn" type="button" id="lg-cra">Add the ticked ones to the ledger</button>`;
    const paint = () => { $('lg-crs').textContent = `Ticked: ${R(sum())}`; }; paint();
    $('lg-crl').onchange = paint; $('lg-crf').classList.add('hide');
    $('lg-cra').onclick = async () => {
      const skip = [...document.querySelectorAll('[data-crid]')].filter((x) => !x.checked).map((x) => x.dataset.crid);
      const ok = await askText('Add money added as credit', { label: `This adds ${d.found.length - skip.length} entries, ${R(sum())} money in, to the ledger. It cannot be undone (a mistake is put right with a new entry). Type ADD to go ahead.` });
      if (!ok) return;
      if (ok.trim().toUpperCase() !== 'ADD') return toast('Nothing was added.');
      run('adminLedgerCredits', { skip }, 'Adding…').then((x) => { toast(`${x.added} entries added (${R(x.total)}).`); again(); }, (e) => toast(e.message));
    };
  };
  if ($('lg-fill')) $('lg-fill').onclick = async () => {
    let d; try { d = await run('adminLedgerBackfill', { dry: true }, 'Checking…'); } catch (e) { return toast(e.message); }
    const ok = await askText('Add the earlier money', { label: `This adds ${d.payments} confirmed payment${d.payments === 1 ? '' : 's'} (${R(d.totals.in)} in) and ${d.payouts} payout${d.payouts === 1 ? '' : 's'} (${R(d.totals.out)} out)${d.skipped.length ? `. Paid requests without an amount are left out: ${d.skipped.join(', ')}` : ''}. Type ADD to go ahead.`, ok: 'Add to the ledger' });
    if (!ok) return;
    if (ok.trim().toUpperCase() !== 'ADD') return toast('Nothing was added.');
    run('adminLedgerBackfill', {}, 'Adding…').then((x) => { toast(`${x.added} entries added.`); again(); }, (e) => toast(e.message));
  };
}

async function ideasView() {
  busy(true);
  let r;
  try { r = await run('adminIdeas', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return view(`<section>${back()}<h1>Ideas and problems</h1><p class="err">Could not load. Please try again.</p><button class="btn" type="button" data-go="ideas">Try again</button></section>`);
  const ST = ['new', 'planned', 'doing', 'done', 'not now']; // stored words; shown in sentence case
  const item = (i) => `<div class="idea"><div><span class="tag">${i.kind === 'bug' ? 'Problem' : 'Idea'}</span> <b>${esc(i.title)}</b></div>
    ${i.details ? `<p>${esc(i.details)}</p>` : ''}<p class="muted">${esc(i.by)} · ${new Date(i.at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}${i.note ? ' · ' + esc(i.note) : ''}</p>
    ${full() ? `<select data-idea="${esc(i.id)}" aria-label="Status">${ST.map((x) => `<option value="${x}"${x === i.status ? ' selected' : ''}>${sc(x)}</option>`).join('')}</select>` : `<span class="st">${esc(sc(i.status))}</span>`}</div>`;
  view(`<section>${back()}<h1>Ideas and problems</h1>
    <p class="muted">This is our suggestion box. Tell us what would make the app better, or what is not working. Please do not put member names or phone numbers here.</p>
    <label>What is it?<select id="ikind"><option value="idea">An idea</option><option value="bug">Something is not working</option></select></label>
    <label>In a few words<input id="ititle" maxlength="100" placeholder="e.g. Show the member's photo on the list"></label>
    <label>More detail (optional)<textarea id="idet" maxlength="600" rows="3"></textarea></label>
    <button class="btn" type="button" id="isend">Send</button>
    <h2 class="sec">What people have sent</h2>${r.items.length ? r.items.map(item).join('') : '<p class="muted">Nothing yet. Be the first!</p>'}</section>`);
  $('isend').onclick = async () => {
    try { await run('adminIdeaAdd', { kind: $('ikind').value, title: $('ititle').value, details: $('idet').value }); toast('Thank you! Your idea is in.'); ideasView(); } catch (e) { toast(e.message); }
  };
  document.querySelectorAll('select[data-idea]').forEach((el) => { el.onchange = async () => { try { await run('adminIdeaSet', { id: el.dataset.idea, status: el.value }); toast('Saved'); } catch (e) { toast(e.message); } }; });
}

/** Screen names as people know them (for the Insights page). */
const SCREEN_NAME = { home: 'Home', signin: 'Sign in', popia: 'Privacy', privacy: 'Privacy notice', family: 'My family', pay: 'Pay', report: 'Report a death', status: 'Check a request', find: 'Find', join: 'Join',
  link: 'Link sign-in', newcode: 'New code', todo: 'To do', member: 'Member page', reg: 'Registration fees', nofam: 'No family list', calls: 'Contributions', log: 'Activity log', add: 'Add a member', admins: 'Admins', send: 'WhatsApp', week: 'Weekly summary',
  dups: 'Listed twice', deposits: 'Bank deposits', ledger: 'Money ledger', errors: 'Problems', usage: 'Insights', ideas: 'Ideas', pin: 'My PIN', popiastats: 'Privacy and rules', bank: 'Bank statement', notice: 'Member notice', tools: 'Repair tools', paused: 'Paused', helpcell: 'Help number', how: 'How-to videos', picture: 'Picture', look: 'Colours' };
const REASON_HINT = { noMember: ['No such member', 'Check the BP number: it may be mistyped, or the person has left.'], cell: ['Cellphone does not match', 'Update the member\'s number on their page.'],
  code: ['Wrong code', 'Give the member a new secret code.'], blocked: ['Blocked after too many tries', 'Wait an hour, or give a new secret code.'] };
async function insightsView() {
  busy(true);
  let r;
  try { r = await run('adminInsights', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return view(`<section>${back()}<h1>Insights</h1><p class="err">Could not load the numbers. Please try again.</p><button class="btn" type="button" data-go="usage">Try again</button></section>`);
  const wk = (w) => new Date(w + 'T12:00:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
  const dy = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-ZA', { weekday: 'short' });
  const row = (l, v, note) => `<div class="urow"><span>${esc(l)}${note ? `<br><span class="muted">${esc(note)}</span>` : ''}</span><b>${esc(v)}</b></div>`;
  const hbars = (list) => { const max = Math.max(1, ...list.map((x) => x.n)); return list.length ? list.map((x) => `<div class="hb"><span class="hbl">${esc(SCREEN_NAME[x.screen] || x.screen)}</span><span class="hbt"><i style="width:${Math.max(3, Math.round(100 * x.n / max))}%"></i></span><b>${x.n}</b></div>`).join('') : '<p class="muted">No data yet. Counting started on 25 Nov 2026.</p>'; };
  const u = r.used, si = r.signIn, ss = r.selfService, fu = r.funnels, ad = r.admins;
  const reasons = Object.entries(si.reasons).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const fun = (name, f) => row(name, `${f.opened} → ${f.sent}`, f.opened ? `${Math.round(100 * f.sent / f.opened)}% of those who opened it sent something` : 'No one opened it this week');
  const hrs = (h) => `${String(h).padStart(2, '0')}`;
  const maxBusy = Math.max(1, ...r.busy);
  const busySvg = `<svg class="chart" viewBox="0 0 320 120" role="img" aria-label="Admin actions by hour of day">${r.busy.map((n, h) => { const bh = Math.round(80 * n / maxBusy), x = 8 + h * 12.5; return `<rect x="${x}" y="${96 - bh}" width="9" height="${Math.max(bh, 1)}" rx="2" class="bar1"/>${h % 3 === 0 ? `<text x="${x + 4.5}" y="112" text-anchor="middle" class="ax">${hrs(h)}</text>` : ''}`; }).join('')}</svg>`;
  view(`<section>${back()}<h1>Insights</h1>
    <p class="muted">Counts only. The only names are admins' names in the workload card.</p>
    <div class="card"><h2>Members using the app</h2>
      <div class="ring-row">${ring(u.ever)}<div><div class="n">${u.everN} of ${u.active}</div><div class="l">have signed in at least once</div></div></div>
      ${row('Signed in the last 7 days', u.last7 + '%', `${u.last7N} of ${u.active} active members`)}${row('Signed in today', u.today + '%')}
      <h3 class="ch">Share who signed in, by week</h3>${barsSvg(u.trend.map((t) => ({ l: wk(t.week), v: t.share })), (v) => v + '%')}</div>
    <div class="card"><h2>Sign-in health</h2>
      ${row('Success rate this week', si.ok + si.fail ? si.ratePct + '%' : 'No data yet', `${si.ok} worked, ${si.fail} did not`)}
      ${reasons.length ? reasons.map(([k, n]) => row(REASON_HINT[k][0], n, REASON_HINT[k][1])).join('') : '<p class="muted">No failed sign-ins this week.</p>'}</div>
    <div class="card"><h2>Self-service</h2>
      <h3 class="ch">Payments sent by members, per week</h3>${barsSvg(ss.weeks.map((w) => ({ l: wk(w.week), v: w.members })))}
      <h3 class="ch">Payments recorded by admins, per week</h3>${barsSvg(ss.weeks.map((w) => ({ l: wk(w.week), v: w.admins })))}
      <h3 class="ch">Death reports sent online, per week</h3>${barsSvg(ss.deathReports.map((w) => ({ l: wk(w.week), v: w.n })))}</div>
    <div class="card"><h2>Funnels this week</h2>${fun('Opened Pay → sent proof', fu.pay)}${fun('Opened Report → sent request', fu.report)}</div>
    <div class="card"><h2>Most used screens, 7 days</h2><h3 class="ch">Members</h3>${hbars(r.screens.m)}<h3 class="ch">Admins</h3>${hbars(r.screens.a)}</div>
    <div class="card"><h2>Admin workload</h2>
      ${row('Typical time to confirm a payment', ad.medianHoursToConfirm == null ? 'No data yet' : ad.medianHoursToConfirm + ' hours', 'Proof sent to confirmed (median)')}
      ${row('Oldest item waiting in To do', ad.oldestWaitingHours == null ? 'Nothing waiting' : ad.oldestWaitingHours >= 48 ? Math.round(ad.oldestWaitingHours / 24) + ' days' : ad.oldestWaitingHours + ' hours')}
      ${ad.workload.length ? ad.workload.map((w) => `<h3 class="ch">${esc(w.name)}</h3><div class="card tbl"><table class="t"><thead><tr><th align="left">Day</th><th align="right">Approved</th><th align="right">Confirmed</th><th align="right">Cash</th><th align="right">Keyed in</th></tr></thead><tbody>${w.days.map((d) => `<tr><td>${esc(dy(d.day))}</td><td align="right">${d.approvals}</td><td align="right">${d.confirmed}</td><td align="right">${d.cash}</td><td align="right">${d.keyed}</td></tr>`).join('')}</tbody></table></div>`).join('') : '<p class="muted">No admin actions in the last 7 days.</p>'}</div>
    <div class="card"><h2>Busy hours</h2><p class="muted">Admin actions by hour of day (South African time), last 14 days.</p>${busySvg}</div>
    <div class="card"><h2>Top refusals this week</h2>${r.refusals.length ? r.refusals.map((x) => row(x.message, x.n)).join('') : '<p class="muted">Nothing was refused this week.</p>'}</div>
    <p class="muted ver">Version ${esc(r.version)}. Page counts began on 25 Nov 2026, so earlier days show no data.</p></section>`);
}
async function usageView() {
  if (S.me.owner) return insightsView();
  busy(true);
  let r;
  try { r = await run('adminUsage', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return view(`<section>${back()}<h1>${S.me.owner ? 'Insights' : 'How the app is doing'}</h1><p class="err">Could not load the numbers. Please try again.</p><button class="btn" type="button" data-go="usage">Try again</button></section>`);
  const m = r.members, si = r.signIns, p = r.payments, rt = r.rates, ever = Math.round(100 * m.seenEver / Math.max(m.active, 1));
  const row = (l, v, note) => `<div class="urow"><span>${esc(l)}${note ? `<br><span class="muted">${esc(note)}</span>` : ''}</span><b>${esc(v)}</b></div>`;
  const bars = barsSvg(r.days.map((d) => ({ l: new Date(d.day + 'T12:00:00').toLocaleDateString('en-ZA', { weekday: 'short' }).slice(0, 3), v: d.members })));
  const tips = [];
  if (si.ok7d + si.fail7d >= 10 && rt.signInSuccess7d < 80) tips.push('Many sign-ins are failing. Give those members a new secret code, and remind them to use their BP number and cellphone.');
  if (p.week >= 5 && rt.selfService7d < 40) tips.push('Most payments are still handled by admins. Encourage members to send their own proof of payment on the Pay page.');
  if (p.medianHoursToConfirm != null && p.medianHoursToConfirm > 24) tips.push('Confirming a payment takes more than a day. A quick check each morning and evening will help.');
  if (p.waiting) tips.push(`${p.waiting} payments are waiting to be checked.`);
  if (m.paused) tips.push(`${m.paused} members are paused until their registration fee is confirmed.`);
  if (r.problems.errors24h) tips.push('There were system errors in the last 24 hours. See "Problems and refused requests".');
  view(`<section>${back()}<h1>${S.me.owner ? 'Insights' : 'How the app is doing'}</h1>
    <p class="muted">Counts only: no names, no money amounts. It measures whether members can find what they need without an admin.</p>
    <div class="card"><div class="ring-row">${ring(ever)}<div><div class="n">${m.seenEver} of ${m.active}</div><div class="l">active members have used the new app</div></div></div></div>
    <div class="card"><h2>In the last 24 hours</h2>
      ${row('Members who signed in', m.seen24h)}${row('Sign-ins that worked', si.ok24h, si.fail24h ? `${si.fail24h} did not match` : '')}${row('Refused requests', r.problems.refused24h, 'Mostly wrong codes or numbers')}${row('System errors', r.problems.errors24h)}</div>
    <div class="card"><h2>In the last 7 days</h2>
      ${row('Members who signed in', m.seen7d, `${Math.round(100 * m.seen7d / Math.max(m.active, 1))}% of active members`)}
      ${row('Sign-in success', (si.ok7d + si.fail7d ? rt.signInSuccess7d + '%' : 'No data yet'), 'Sign-ins that worked first time or after a retry')}
      ${row('Payments received', p.week, `${p.slips} sent by members themselves, ${p.byAdmin} recorded by admins`)}
      ${row('Paid without an admin keying it', rt.selfService7d + '%', 'The higher the better: members are helping themselves')}
      ${row('Time to confirm a payment', p.medianHoursToConfirm == null ? 'No data yet' : p.medianHoursToConfirm + ' hours', 'Typical (median)')}
      ${row('Family list saves', r.family.saves7d)}</div>
    <div class="card"><h2>Different members signing in each day</h2>${bars}</div>
    <div class="card"><h2>What this tells you</h2>${tips.length ? `<ul>${tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p>Nothing needs attention. The app is working well for members.</p>'}</div>
    <p class="muted ver">Version ${esc(r.version)}. Counting began on 23 Nov 2026, so older days show no data.</p></section>`);
}

async function errorsView() {
  busy(true);
  let rows = [];
  try { rows = (await getDocs(query(collection(db, sp() + '/errors'), orderBy('at', 'desc'), limit(100)))).docs.map((d) => d.data()); } catch (e) { toast(e.message); } finally { busy(false); }
  const sys = rows.filter((r) => r.kind === 'error' || r.kind === 'browser' || (!r.kind && !r.code)).length, ref = rows.length - sys;
  const TAG = { 'permission-denied': 'Not allowed', unauthenticated: 'Signed out', 'invalid-argument': 'Bad details', 'failed-precondition': 'Rule', 'resource-exhausted': 'Locked', 'not-found': 'Not found', 'already-exists': 'Already there', internal: 'System error', browser: 'Seen on the page' };
  view(`<section>${back()}<h1>Problems and refused requests</h1>
    <p class="muted">Members and admins were shown a friendly message each time. "Not allowed" is usually a wrong BP number, cellphone or secret code, or a sign-in that ran out. A "System error" is a fault: tell the owner if it keeps coming back. Nothing here includes codes or PINs.</p>
    ${rows.length ? `<p class="lead"><b>${sys}</b> system errors · <b>${ref}</b> refused requests (latest 100)</p><div class="card">${rows.map((r) => `<div class="urow"><span><b>${esc(fmtWhen(r.at))}</b> · ${esc(TAG[r.code] || (r.kind === 'error' ? 'System error' : 'Refused'))}${r.fn ? ' · ' + esc(r.fn) : ''}<br>
      <span class="muted">${esc(r.who || '')}${r.what ? ' · ' + esc(r.what) : ''}<br>${esc(r.message || '')}</span></span></div>`).join('')}</div>` : empty('Nothing yet. All good.')}</section>`);
}
function pinView() {
  view(`<section>${back()}<h1>Change my PIN</h1><div class="card"><p>Your PIN is for signing in with your name. Use 6 to 8 digits and keep it private.</p>
    <label for="pn-o">Current PIN (leave empty if you have never had one)</label><input id="pn-o" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8">
    <label for="pn-n">New PIN</label><input id="pn-n" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8">
    <label for="pn-c">New PIN again</label><input id="pn-c" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8">
    <div class="err" id="pn-e" role="alert"></div><button class="btn" type="button" id="pn-go">Change my PIN</button></div></section>`);
  $('pn-go').onclick = () => {
    $('pn-e').textContent = '';
    if ($('pn-n').value !== $('pn-c').value) { $('pn-e').textContent = 'The two new PINs are not the same.'; return; }
    run('adminChangePin', { oldPin: $('pn-o').value, newPin: $('pn-n').value }, 'Saving…').then(() => { if (admin.pinToken) { toast('Your PIN is changed. Please sign in again.'); admin.signOut(); } else { toast('Your PIN is changed.'); home(); } }, (e) => { $('pn-e').textContent = e.message; });
  };
}
async function popiaStatsView() {
  busy(true);
  let r = null;
  try { r = await run('adminPopiaStats', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return;
  const what = r.rulesVersion ? 'the updated rules and the privacy notice' : 'the privacy notice';
  const msg = (m) => `Sawubona ${first(m.name)}. ${S.soc.name || 'Our group'}: please open the member page and accept ${what} for ${m.bp}. It takes one minute. Thank you!`;
  const rows = [['Privacy notice version', r.version]];
  if (r.rulesVersion) rows.push(['Rules version', r.rulesVersion], ['Accepted the rules', `${r.rulesAccepted} of ${r.active}`]);
  rows.push([r.rulesVersion ? 'Accepted both' : 'Active members who accepted', `${r.accepted} of ${r.active}`], ['On the waiting list', r.waiting]);
  const lacks = (m) => (r.rulesVersion && m.rules === false && m.privacy === false ? 'Rules and privacy' : r.rulesVersion && m.rules === false ? 'Rules' : 'Privacy');
  view(`<section>${back()}<h1>${r.rulesVersion ? 'Privacy and rules' : 'POPIA acceptance'}</h1><div class="card">${kv(rows)}
    <div class="bar"><i style="width:${r.active ? Math.round(100 * r.accepted / r.active) : 0}%"></i></div></div>
    <div class="card"><h2>Admins</h2>${r.admins.map((a) => `<div class="urow"><span>${esc(a.name)}</span><span>${a.ok ? 'Accepted ' + esc(fmtDate(a.when)) : 'Not yet'}</span></div>`).join('')}</div>
    <h2 class="sec">Not accepted yet (${r.missing.length})</h2>
    ${r.missing.length ? r.missing.map((m) => `<div class="urow"><button class="item" type="button" data-bp="${esc(m.bp)}"><span class="nm">${esc(m.bp)} · ${esc(m.name)}</span><span class="muted">Still to accept: ${esc(lacks(m))}</span></button>${wa(m.cell, '') ? `<a class="mini" href="${esc(wa(m.cell, msg(m)))}" target="_blank" rel="noopener">Remind</a>` : ''}</div>`).join('') : empty('Everyone has accepted.')}</section>`);
}
function noticeView() {
  const n = S.soc.notice;
  view(`<section>${back()}<h1>Notice to members</h1><div class="card"><p>A short message on every member’s home page, for example a meeting date or a reminder. Keep it short and friendly.</p>
    ${n ? `<div class="ntc"><b>Showing now</b><p style="margin:4px 0">${esc(n.text)}</p><span class="muted">${esc(n.by || '')} · ${esc(fmtWhen(n.at))}</span></div>` : '<p class="muted">No notice is showing.</p>'}
    <label for="nt-t">Notice</label><textarea id="nt-t" rows="4" maxlength="400" placeholder="e.g. Members meeting on Sunday 30 November at 14:00 at the community hall.">${esc(n ? n.text : '')}</textarea>
    <p class="muted" id="nt-c"></p><button class="btn" type="button" id="nt-go">Show to members</button>${n ? '<button class="btn bad" type="button" id="nt-rm">Remove the notice</button>' : ''}</div></section>`);
  const cnt = () => { $('nt-c').textContent = `${$('nt-t').value.length} of 400 characters`; }; $('nt-t').oninput = cnt; cnt();
  const save = (text, msg) => run('adminSetNotice', { text }, 'Saving…').then(() => { S.soc.notice = text ? { text, at: new Date(), by: S.me.name } : null; toast(msg); noticeView(); }, (e) => toast(e.message));
  $('nt-go').onclick = () => { if ($('nt-t').value.trim()) save($('nt-t').value.trim(), 'Members now see this notice.'); };
  if ($('nt-rm')) $('nt-rm').onclick = (ev) => twoStep(ev.target, () => save('', 'Notice removed.'));
}
/** How-to videos for admins (made from made-up data: tests/demos/record.cjs). The member videos are on the member site. */
const HOW = [['a-payment', 'Check a payment', 31], ['a-slip', 'Record a proof from WhatsApp', 75], ['a-slip-save', 'Record a proof on Samsung or Huawei', 68],
  ['a-doubles', 'Undo a payment recorded twice', 71], ['a-cash', 'Record cash given to an admin', 33], ['a-family', 'Approve a family change', 23], ['a-code', 'Send a member a new code', 29], ['a-payout', 'Pay a family', 33]];
function howView() {
  const site = S.soc.memberUrl || '';
  view(`<section>${back()}<h1>How-to videos</h1><p class="muted">Short videos of the main tasks, with a voice and captions. Tap one to watch. The people and amounts are made up.</p>
    <div class="howlist">${HOW.map(([f, title, sec]) => `<details class="how"><summary><b>${esc(title)}</b><span class="muted">${sec} s</span></summary>
      <video controls playsinline preload="none" width="360" height="720"><source src="how/${f}.mp4" type="video/mp4"></video></details>`).join('')}</div>
    <div class="card"><h2>Videos for members</h2><p>Join, sign in, pay, add family and report a death. Members find them on the member site under "How-to videos". Send a member the link when they are stuck.</p>
    ${site ? `<a class="btn alt" href="${esc(site)}" target="_blank" rel="noopener">Open the member site</a>` : ''}</div></section>`);
  document.querySelectorAll('details.how').forEach((d) => { d.ontoggle = () => { const v = d.querySelector('video'); if (d.open) { document.querySelectorAll('details.how[open]').forEach((o) => { if (o !== d) o.open = false; }); v.play().catch(() => {}); } else v.pause(); }; });
}
/* ---------- Pictures to share on WhatsApp: death notice and contribution progress (drawn on this phone, cards.js) ---------- */
const MOTTO = () => (S.soc.motto != null ? S.soc.motto : 'Izandla Ziyagezana');
function pictureBox(name, make) {
  return { html: `<div class="card picbox"><img id="pic-img" alt="Picture preview"><button class="btn wa" type="button" id="pic-share">Share on WhatsApp</button><p class="muted">On a computer the picture is downloaded instead.</p></div>`,
    async draw() { const c = await make(); $('pic-img').src = c.toDataURL('image/png'); $('pic-share').onclick = async () => { const r = await sharePicture(await make(), name()); if (r === 'downloaded') toast('Picture saved to Downloads'); }; } };
}
function deathNoticeView(x) {
  const memberName = x.member || '', person = x.certName || x.person || '';
  const isMain = () => $('dn-w2').checked; // who passed away: a dependant on the member's family list (most often), or the member
  const data = () => ({ society: S.soc.name || SOCIETY_NAME, motto: MOTTO(), person: $('dn-p').value.trim(), born: $('dn-b').value, died: $('dn-d').value, member: $('dn-m').value.trim(), bp: x.bp, main: isMain(), families: $('dn-f').value.trim() });
  const box = pictureBox(() => 'Death notice ' + $('dn-p').value.trim(), () => deathNotice(data()));
  const main0 = x.role === 'Main member';
  view(`<section>${back()}<h1>Death notice picture</h1><p class="muted">Check the details, then share the picture with the members' group. Nothing here is saved.</p>
    <div class="card"><fieldset class="plain"><legend>Who passed away?</legend>
      <label class="check"><input type="radio" name="dn-w" id="dn-w1" ${main0 ? '' : 'checked'}><span>Someone on the member's family list</span></label>
      <label class="check"><input type="radio" name="dn-w" id="dn-w2" ${main0 ? 'checked' : ''}><span>The member</span></label></fieldset>
    <label for="dn-p">Name of the person who passed away</label><input id="dn-p" value="${esc(person)}">
    <label for="dn-b">Date of birth (optional)</label><input id="dn-b" type="date">
    <label for="dn-d">Date of death</label><input id="dn-d" type="date" value="${esc(String(x.dateOfDeath || '').slice(0, 10))}">
    <div id="dn-mbox"><label for="dn-m">Member</label><input id="dn-m" value="${esc(memberName)}"></div>
    <label for="dn-f">Our thoughts are with …</label><input id="dn-f" value="${esc(familiesLine(main0 ? person : memberName, person))}"></div>
    ${box.html}</section>`);
  let t = 0; const redraw = () => { clearTimeout(t); t = setTimeout(() => box.draw(), 250); };
  const who = () => { $('dn-mbox').classList.toggle('hide', isMain()); $('dn-f').value = familiesLine(isMain() ? $('dn-p').value : $('dn-m').value, $('dn-p').value); redraw(); };
  $('app').querySelectorAll('input').forEach((el) => { el.oninput = redraw; });
  $('dn-w1').onchange = who; $('dn-w2').onchange = who;
  $('dn-mbox').classList.toggle('hide', main0);
  box.draw();
}
async function progressView(id, collected) {
  let c = null;
  try { c = (await getDoc(doc(db, sp() + '/calls/' + id))).data(); } catch (e) { toast(e.message); }
  if (!c) return;
  const site = String(S.soc.memberUrl || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const box = pictureBox(() => `${id} progress`, () => progressCard({ society: S.soc.name || SOCIETY_NAME, motto: MOTTO(), id, person: c.person, collected, limit: Number(S.soc.payout || 15000), due: c.open && c.due ? (c.due.toDate ? c.due.toDate() : new Date(c.due)) : null, each: c.amount, site }));
  view(`<section>${back()}<h1>Progress picture</h1><p class="muted">${esc(id)} · for the late ${esc(c.person)}. Collected so far: ${R(collected)}.${collected > Number(S.soc.payout || 15000) ? ` That is ${R(collected - Number(S.soc.payout || 15000))} over the ${R(S.soc.payout || 15000)} limit: only admins see this. The picture shows ${R(S.soc.payout || 15000)}.` : ''} Share it to thank members and remind those who have not paid.</p>${box.html}</section>`);
  box.draw();
}
/**
 * Closing a contribution: everyone who still owes it gets a choice, "keep owing" (the default: it stays on their account, with
 * their hold, until they pay it) or "remove" (marked as left, rule 7.2). The server checks again and refuses to close until
 * every member who owes it has a choice; credit pays it for anyone who has enough before that.
 */
function closeCallView(id) {
  const c = (S.callList || []).find((x) => x.id === id); if (!c) return callsView();
  const owe = S.oweOf ? S.oweOf(c) : [];
  const due = c.due && c.due.toMillis ? c.due.toMillis() : 0, days = due ? Math.floor((Date.now() - due) / 864e5) : 0;
  view(`<section>${back('calls', 'Contributions')}<h1>Close ${esc(c.id)}</h1>
    <p class="muted">For the late ${esc(c.person)}. ${owe.length ? `<b>${plural(owe.length, 'member')} still ${owe.length === 1 ? 'owes' : 'owe'} it</b>${due ? ` (it was due ${esc(fmtWhen(c.due))}, ${days >= 0 ? plural(days, 'day') + ' ago' : 'not yet'})` : ''}. Choose for each one before closing. Members with enough credit are paid from it first.` : 'Everyone who owes it has paid.'}</p>
    ${owe.length ? `<div class="card"><p><b>Keep owing</b> (the default): it stays on their account, with their hold, until they pay it.<br><b>Remove (rule 7.2)</b>: marked as left; their family is no longer supported.</p>
      <div class="row tools"><button class="btn alt" type="button" data-clall="keep">Keep all owing</button><button class="btn alt" type="button" data-clall="remove">Remove all</button></div>
      <label for="cl-r">Reason for removing (kept on record)</label><input id="cl-r" value="Did not pay within 7 days (rule 7.2)"></div>
      <div class="card" id="cl-list">${owe.map((e) => `<div class="urow cl-row"><span><b>${esc(e.bp)}</b> · ${esc(e.n)} ${esc(e.s)}${e.hold ? ' · on hold' : ''}</span><select data-cl="${esc(e.bp)}" aria-label="${esc(e.bp)}"><option value="keep">Keep owing</option><option value="remove">Remove (rule 7.2)</option></select></div>`).join('')}</div>
      <p id="cl-sum" class="muted"></p>` : ''}
    <button class="btn bad" type="button" id="cl-go">Close ${esc(c.id)}</button></section>`);
  const sum = () => {
    if (!$('cl-sum')) return;
    const v = [...document.querySelectorAll('[data-cl]')].map((x) => x.value), k = v.filter((x) => x === 'keep').length, rm = v.length - k;
    $('cl-sum').textContent = `Keep owing: ${k} · Remove: ${rm}`;
    const b = $('cl-go'); delete b.dataset.armed; b.textContent = rm ? `Close ${c.id} and remove ${plural(rm, 'member')}` : `Close ${c.id}`;
  };
  document.querySelectorAll('[data-clall]').forEach((b) => { b.onclick = () => { document.querySelectorAll('[data-cl]').forEach((x) => { x.value = b.dataset.clall; }); sum(); }; });
  if ($('cl-list')) $('cl-list').onchange = sum; sum();
  $('cl-go').onclick = (ev) => {
    const decisions = Object.fromEntries([...document.querySelectorAll('[data-cl]')].map((x) => [x.dataset.cl, x.value]));
    twoStep(ev.target, () => run('adminCloseCall', { callId: c.id, decisions, others: 'keep', reason: $('cl-r') ? $('cl-r').value : '' }, 'Closing…').then((r) => {
      toast(`${c.id} closed.${r.kept.length ? ` ${plural(r.kept.length, 'member')} kept owing.` : ''}${r.removed.length ? ` ${plural(r.removed.length, 'member')} removed.` : ''}`); callsView();
    }, (e) => toast(e.message)));
  };
}
/** A thank-you picture for the members after a support payment. Shows what the family received, never more than the payout limit. */
async function thanksView(id) {
  let c = null, first = true;
  try {
    const all = (await getDocs(collection(db, sp() + '/calls'))).docs.map((x) => x.data());
    c = all.find((x) => x.id === id);
    const ms = (v) => (v && v.toMillis ? v.toMillis() : v ? Date.parse(v) || 0 : 0);
    first = !!c && !all.some((x) => x.id !== id && ms(x.openedAt) < ms(c.openedAt));
  } catch (e) { toast(e.message); }
  if (!c) return;
  const limit = Number(S.soc.payout || 15000), amount0 = thanksAmount(c.paidAmount, limit);
  const data = () => ({ society: S.soc.name || SOCIETY_NAME, motto: MOTTO(), id, person: $('th-p').value.trim(), amount: Math.min(Number($('th-a').value) || amount0, limit || Infinity), first: $('th-1').checked, from: $('th-f').value.trim() });
  const box = pictureBox(() => `${id} thank you`, () => thanksCard(data()));
  view(`<section>${back()}<h1>Thank-you picture</h1><p class="muted">To thank the members after a support payment. Share it once the family has received the money. Nothing here is saved.</p>
    <div class="card"><label for="th-p">Name of the person who passed away</label><input id="th-p" value="${esc(c.person || '')}">
    <label for="th-a">Amount the family received (R)</label><input id="th-a" inputmode="numeric" value="${esc(amount0)}"><p class="muted">At most the ${R(limit)} payout limit: anything collected over it is not shown to members.</p>
    <label class="check"><input type="checkbox" id="th-1" ${first ? 'checked' : ''}><span>Our first official support payment</span></label>
    <label for="th-f">From</label><input id="th-f" value="${esc(`the ${S.soc.name || SOCIETY_NAME} admins`)}"></div>${box.html}</section>`);
  let t = 0; $('app').querySelectorAll('.card input').forEach((el) => { el.oninput = el.onchange = () => { clearTimeout(t); t = setTimeout(() => box.draw(), 250); }; });
  box.draw();
}
function helpCellView() {
  const cur = S.soc.helpCell || '';
  view(`<section>${back()}<h1>Help number</h1><div class="card"><p>Members who cannot sign in see a "WhatsApp an admin" button that opens this number. Leave it empty to hide the button.</p>
    <label for="hc-c">WhatsApp number</label><input id="hc-c" type="tel" inputmode="tel" autocomplete="off" placeholder="e.g. 082 123 4567" value="${esc(cur)}">
    <p class="err" id="hc-e" role="alert"></p><button class="btn" type="button" id="hc-go">Save</button></div></section>`);
  $('hc-go').onclick = () => run('adminSetHelpCell', { cell: $('hc-c').value }, 'Saving…').then((r) => { S.soc.helpCell = r.helpCell || null; toast(r.helpCell ? 'Saved' : 'Removed'); helpCellView(); }, (e) => { $('hc-e').textContent = e.message; });
}
function lookView() {
  view(`<section>${back()}<h1>Colours</h1><div class="card"><h2>My colours</h2><p>The look on this phone only. Other admins and members are not changed.</p><div id="lk-mine"></div><button class="mini alt${hasOwnLook() ? '' : ' hide'}" type="button" id="lk-reset" style="margin-top:10px">Use the group's colours</button></div>
    ${full() ? `<div class="card"><h2>The group's colours</h2><p>The colours members and admins see until they choose their own. Every look uses the colours of the logo.</p><div id="lk-pick"></div><p class="err" id="lk-e" role="alert"></p></div>` : ''}</section>`);
  lookPicker($('lk-mine'), (l) => { chooseLook(l); $('lk-reset').classList.remove('hide'); });
  $('lk-reset').onclick = () => { chooseLook(''); lookView(); };
  if (full()) lookPicker($('lk-pick'), (l) => run('adminSetLook', { look: l }, 'Saving…').then((r) => { S.soc.look = r.look; setSocietyLook(r.look); toast('Saved'); if (!hasOwnLook()) lookView(); }, (e) => { $('lk-e').textContent = e.message; }), S.soc.look || 'shweshwe');
}
function toolsView() {
  view(`<section>${back()}<h1>Repair tools</h1><div class="card"><p>Rebuild the member list used by the admin screens from the member records.</p><button class="btn alt" type="button" id="t-ro">Rebuild member list</button>
    <p style="margin-top:18px">Check the 48-hour rule now instead of waiting for the next automatic check.</p><button class="btn alt" type="button" id="t-hold">Check unpaid now</button></div></section>`);
  $('t-ro').onclick = () => run('adminRebuildRoster', {}, 'Rebuilding…').then((r) => toast(`Done: ${r.members} members.`), (e) => toast(e.message));
  $('t-hold').onclick = () => run('adminRunHoldCheck', {}, 'Checking…').then((r) => toast(`${r.onHold} member(s) put on hold.`), (e) => toast(e.message));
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
function navTo(v, tab) {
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
    if (v === 'send') return sendView();
    if (v === 'week') return weekView();
    if (v === 'dups') return dupsView();
    if (v === 'deposits') return depositsView();
    if (v === 'ledger') return ledgerView();
    if (v === 'reconcile') return reconcileView();
    if (v === 'errors') return errorsView();
    if (v === 'usage') return usageView();
    if (v === 'ideas') return ideasView();
    if (v === 'paused') { S.filter = 'paused'; return findView(''); }
    if (v === 'switchsoc') { const o = S.societies.find((x) => x.sid !== S.sid); if (o) { try { sessionStorage.setItem('sid', o.sid); } catch (e) { /* ignore */ } location.reload(); } return; }
    if (v === 'pin') return pinView();
    if (v === 'popiastats') return popiaStatsView();
    if (v === 'helpcell') return helpCellView();
    if (v === 'how') return howView();
    if (v === 'look') return lookView();
    if (v === 'bank') return bankView();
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
    return run('adminUpdateRequest', { no: x.no, status: v('st') || x.status, phoned: $('ph' + i) ? $('ph' + i).checked : undefined, idNumber: v('id'), certName: v('cn'), sameChecked: $('sc' + i) ? $('sc' + i).checked : undefined, note: v('nt') }, 'Saving…')
      .then((r) => { toast(r.callId ? `Approved. Contribution ${r.callId} opened.` : 'Saved'); if (r.callId) return callsView(); return todoView('requests'); }, (e) => toast(e.message));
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

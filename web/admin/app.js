// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin site. Reads and changes all go through the society's server, which checks the admin's
// role on every request (limited admins never see money) and logs every change.
import { call, admin, isLocal, db, doc, getDoc, collection, query, where, orderBy, limit, getDocs } from './backend.js';
import { SOCIETY_ID, SOCIETY_NAME } from './config.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const S = { sid: SOCIETY_ID, soc: null, me: null, roster: [], todo: { payments: [], approvals: [], requests: [] }, tab: 'payments' };
const full = () => S.me && S.me.role === 'full';
const sp = (sid) => `societies/${sid || S.sid}`;
const fmtDate = (v) => { const d = v && v.toDate ? v.toDate() : v ? new Date(v) : null; return d && !isNaN(d) ? d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
const fmtWhen = (v) => { const d = v && v.toDate ? v.toDate() : v ? new Date(v) : null; return d && !isNaN(d) ? d.toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''; };
const R = (n) => 'R' + Number(n || 0).toLocaleString('en-ZA');
const itemText = (it) => (it === 'REG' ? 'Registration fee' : 'Contribution ' + it);
const wa = (cell, msg) => { const c = String(cell || '').replace(/\D/g, ''); return c.length === 10 ? 'https://wa.me/27' + c.slice(1) + '?text=' + encodeURIComponent(msg) : ''; };
const first = (n) => String(n || '').split(' ')[0];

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
function view(html) { $('app').innerHTML = html; $('app').focus(); window.scrollTo(0, 0); }
const back = (to = 'home', label = 'Home') => `<button class="back" type="button" data-go="${to}">‹ ${label}</button>`;
function twoStep(b, fn) {
  if (b.dataset.armed) { delete b.dataset.armed; fn(b); return; }
  b.dataset.armed = 1; const t = b.textContent; b.textContent = 'Tap again to ' + t.toLowerCase();
  setTimeout(() => { if (b.dataset.armed) { delete b.dataset.armed; b.textContent = t; } }, 4000);
}
const kv = (pairs) => '<div class="kv">' + pairs.filter((p) => p[1] !== '' && p[1] != null && p[1] !== false).map((p) => `<b>${esc(p[0])}</b><span>${esc(p[1])}</span>`).join('') + '</div>';
const empty = (t) => `<div class="card empty"><svg class="i" aria-hidden="true"><use href="#i-check"/></svg><p><b>All done.</b> ${esc(t || 'Nothing waiting here.')}</p></div>`;

/* ---------- sign-in ---------- */
function loginView(msg) {
  document.body.classList.remove('role-full');
  $('who').textContent = '';
  view(`<section><h1>Sign in</h1>
    <div class="err" id="lerr" role="alert">${esc(msg || '')}</div>
    <div class="card"><h2>With your name and PIN</h2>
      <label for="lname">Your name</label><select id="lname"><option value="">Loading…</option></select>
      <label for="lpin">PIN</label><input id="lpin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8">
      <button class="btn" id="lpingo" type="button">Sign in</button></div>
    <div class="card"><h2>Or with Google</h2><p>Use the Google account the society has registered for you.</p>
      <button class="btn alt" id="lgo" type="button">Sign in with Google</button></div>
    <p class="muted">Only society admins can use this page. Every action is recorded with your name. Keep your PIN private; on a shared computer, sign out when you finish.</p></section>`);
  admin.names(S.sid).then((names) => {
    $('lname').innerHTML = '<option value="">Choose your name</option>' + names.map((n) => `<option>${esc(n)}</option>`).join('');
  }, () => { $('lname').innerHTML = '<option value="">Could not load names. Use Google below.</option>'; });
  const pinGo = async () => {
    $('lerr').textContent = '';
    if (!$('lname').value) { $('lerr').textContent = 'Choose your name.'; return; }
    busy(true, 'Signing in…');
    try { await admin.signInWithPin(S.sid, $('lname').value, $('lpin').value); }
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
    S.sid = mine.sid;
    S.me = { email: admin.session.email.toLowerCase(), name: mine.adminName || admin.session.email, role: mine.role, owner: mine.owner, popiaOk: mine.popiaOk };
    S.soc = (await getDoc(doc(db, sp()))).data() || {};
    setName(S.soc.name || SOCIETY_NAME || 'Society admin');
    $('who').textContent = S.me.name;
    document.body.classList.toggle('role-full', full());
    if (!S.me.popiaOk) return popiaView();
    home();
  } catch (e) { loginView(e.message); } finally { busy(false); }
}
function popiaView() {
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
async function loadRoster() { S.roster = ((await getDoc(doc(db, sp() + '/stats/roster'))).data() || {}).list || []; return S.roster; }
async function loadTodo() {
  const qs = [
    getDocs(query(collection(db, sp() + '/approvals'), where('status', '==', 'waiting'))),
    getDocs(query(collection(db, sp() + '/requests'), where('status', 'in', ['pending', 'approved', 'disputed']))),
  ];
  if (full()) qs.push(getDocs(query(collection(db, sp() + '/payments'), where('status', '==', 'to-check'))));
  const [a, r, p] = await Promise.all(qs);
  const sortT = (x, k) => x.sort((m, n) => ((m[k] && m[k].toMillis ? m[k].toMillis() : 0) - (n[k] && n[k].toMillis ? n[k].toMillis() : 0)));
  S.todo = { approvals: sortT(a.docs.map((d) => d.data()), 'submittedAt'), requests: sortT(r.docs.map((d) => d.data()), 'receivedAt'), payments: p ? sortT(p.docs.map((d) => d.data()), 'receivedAt') : [] };
  return S.todo;
}
function summary() {
  const act = S.roster.filter((e) => e.st === 'active');
  return { max: Number(S.soc.maxMembers || 400), active: act.length, waiting: S.roster.filter((e) => e.st === 'waiting').length,
    fully: act.filter((e) => e.fa).length, fee: act.filter((e) => e.fee === 'paid').length, nofam: act.filter((e) => !e.fam).length, hold: act.filter((e) => e.hold).length };
}

/* ---------- home ---------- */
async function home() {
  view(`<section><h1>Hello, ${esc(first(S.me.name))}</h1><div class="skel" aria-hidden="true"><i></i><i></i><i class="s"></i></div></section>`);
  busy(true);
  try {
    await Promise.all([loadRoster(), loadTodo()]);
    if (!S.roster.length && full()) { await run('adminRebuildRoster', {}, false); await loadRoster(); } // first run after migration
  } catch (e) { toast(e.message); } finally { busy(false); }
  const s = summary(), t = S.todo;
  const stat = (n, l) => `<div class="stat"><div class="n">${esc(n)}</div><div class="l">${esc(l)}</div></div>`;
  const today = (tab, icon, label, n, cls = '') => `<button type="button" class="${cls} ${n ? '' : 'is-zero'}" data-go="todo" data-tab="${tab}"><span class="tic" aria-hidden="true"><svg class="i"><use href="#${icon}"/></svg></span><span class="tl">${label}</span><span class="badge ${n ? '' : 'zero'}">${n}</span></button>`;
  const tile = (go, icon, label, n, cls = '') => `<button type="button" class="tile ${cls}" data-go="${go}"><span class="tic" aria-hidden="true"><svg class="i"><use href="#${icon}"/></svg></span>${label}${n != null ? ` <span class="badge ${n ? '' : 'zero'}">${n}</span>` : ''}</button>`;
  view(`<section><h1>Hello, ${esc(first(S.me.name))}</h1>
    <div class="hsearch"><svg class="i" aria-hidden="true"><use href="#i-search"/></svg><label for="hq" class="sr-only">Find a member</label><input id="hq" type="search" placeholder="Name, BP or cellphone" autocomplete="off" enterkeyhint="search"><button type="button" id="hqgo">Search</button></div>
    <h2 class="sec">Today</h2><div class="today">
      ${today('payments', 'i-pay', 'Payments to check', t.payments.length, 'fin')}
      ${today('approvals', 'i-family', 'Family changes to approve', t.approvals.length)}
      ${today('requests', 'i-candle', 'Support requests', t.requests.length)}</div>
    <h2 class="sec">Numbers <small>Swipe for more ›</small></h2>
    <div class="stats">${stat(s.active + ' / ' + s.max, 'Active members')}${stat(s.fully, 'Fully active')}${stat(s.fee, 'Registration fee paid')}${stat(s.waiting, 'Waiting list')}${stat(s.hold, 'Support on hold')}${stat(s.nofam, 'No family list')}</div>
    <h2 class="sec">Members</h2><div class="grid">
      ${tile('find', 'i-search', 'Find a member')}
      ${tile('reg', 'i-receipt', 'Registration fee and status', s.active - s.fee)}
      ${tile('nofam', 'i-family', 'Members without a family list', s.nofam)}
      ${tile('add', 'i-join', 'Add a member', null, 'fin')}</div>
    <h2 class="sec fin">Money</h2><div class="grid fin">
      ${tile('calls', 'i-coins', 'Contributions', null, 'fin')}
      ${tile('report', 'i-chart', 'Monthly report', null, 'fin')}</div>
    <h2 class="sec">Messages and checks</h2><div class="grid">
      ${tile('send', 'i-chat', 'Send WhatsApp messages')}
      ${tile('week', 'i-cal', 'Weekly summary')}
      ${tile('dups', 'i-dups', 'People listed twice')}</div>
    <details class="more"><summary>Settings and records</summary><div class="menu">
      <button type="button" data-go="log">Activity log <span>›</span></button>
      <button type="button" class="fin" data-go="errors">System errors <span>›</span></button>
      <button type="button" data-go="pin">Change my PIN <span>›</span></button>
      ${S.me.owner ? '<button type="button" data-go="admins">Admins and PINs <span>›</span></button><button type="button" data-go="popiastats">POPIA acceptance <span>›</span></button>' : ''}
      <button type="button" class="fin" data-go="tools">Repair tools <span>›</span></button></div></details>
    <button class="btn alt" id="out" type="button">Sign out</button></section>`);
  const find = () => { const q = $('hq').value.trim(); findView(q); };
  $('hqgo').onclick = find; $('hq').onkeydown = (e) => { if (e.key === 'Enter') find(); };
  $('out').onclick = () => admin.signOut();
}

/* ---------- to do ---------- */
async function todoView(tab) {
  S.tab = !full() && tab === 'payments' ? 'approvals' : tab || S.tab;
  view(`<section>${back()}<h1>To do</h1><div class="tabs">
    <button type="button" class="fin" data-tab="payments">Payments</button><button type="button" data-tab="approvals">Family</button><button type="button" data-tab="requests">Support</button></div>
    <div id="thanksbox" aria-live="polite"></div><div id="todolist"><div class="skel"><i></i><i></i><i class="s"></i></div></div></section>`);
  await loadTodo().catch((e) => toast(e.message));
  renderTodo();
}
function renderTodo() {
  document.querySelectorAll('.tabs button').forEach((b) => {
    const k = b.getAttribute('data-tab'), n = S.todo[k].length;
    b.classList.toggle('on', k === S.tab);
    b.innerHTML = b.textContent.replace(/\d+$/, '').trim() + ` <span class="tc ${n ? '' : 'zero'}">${n}</span>`;
  });
  const list = S.todo[S.tab] || [], box = $('todolist');
  if (!list.length) { box.innerHTML = empty(); return; }
  box.innerHTML = list.map((x, i) => (S.tab === 'payments' ? payCard(x, i) : S.tab === 'approvals' ? appCard(x, i) : reqCard(x, i))).join('');
}
function payCard(x, i) {
  return `<div class="card"><h2 style="margin-top:0">${esc(x.no)} · ${R(x.amount)}</h2>
    ${kv([['Member', x.bp + ' · ' + x.member], ['For', (x.items || []).map(itemText).join(', ')], ['Paid on', x.paidOn], ['How', x.method], ['From', x.from], ['Sent', fmtWhen(x.receivedAt)]])}
    ${x.checks ? `<div class="warn">${esc(x.checks)}</div>` : ''}
    ${slipBtn(x, 'View proof of payment')}
    <p class="muted">Check the money is in the bank account before you confirm.</p>
    <div class="row"><button class="btn bad" type="button" data-pay="${i}" data-d="rejected">Reject</button><button class="btn ok" type="button" data-pay="${i}" data-d="confirmed">Confirm</button></div></div>`;
}
function appCard(x, i) {
  return `<div class="card"><h2 style="margin-top:0">${esc(x.person.name)}</h2>
    ${kv([['Member', x.bp + ' · ' + x.member], ['Relationship', x.person.relationship], ['As', x.person.role === 'next-of-kin' ? 'Next of kin' : 'Dependant'], ['Keyed in by', x.keyedBy], ['Sent', fmtWhen(x.submittedAt)]])}
    <div class="row"><button class="btn bad" type="button" data-app="${i}" data-ok="0">Reject</button><button class="btn ok" type="button" data-app="${i}" data-ok="1">Approve</button></div></div>`;
}
function reqCard(x, i) {
  const st = x.status;
  return `<div class="card"><h2 style="margin-top:0">${esc(x.no)} · ${esc(x.person)}</h2>
    ${kv([['Member', x.bp + ' · ' + x.member], ['Who passed away', `${x.person} (${x.role === 'Main member' ? 'main member' : x.relationship || x.role})`], ['Date of death', x.dateOfDeath], ['Reported by', x.claimant + ' · ' + x.claimantCell], ['Received', fmtWhen(x.receivedAt)], ['Status', st], ['Approved by', x.approvedBy], ['Contribution', x.callId]])}
    ${x.checks ? `<div class="warn">${esc(x.checks)}</div>` : ''}
    ${slipBtn(x, 'View death certificate')}
    <a class="btn wa" href="tel:${esc(x.claimantCell)}">Phone ${esc(first(x.claimant))}</a>
    <div class="fin">
      <label class="check"><input type="checkbox" id="ph${i}" ${x.phoned ? 'checked' : ''}><span>I phoned the member</span></label>
      <label for="st${i}">Status</label><select id="st${i}">${['pending', 'approved', 'paid', 'disputed', 'rejected'].map((s) => `<option ${s === st ? 'selected' : ''}>${s}</option>`).join('')}</select>
      ${st === 'pending' ? `<label for="id${i}">ID number on the death certificate</label><input id="id${i}" inputmode="numeric" maxlength="13">` : ''}
      ${st === 'approved' ? `<label for="br${i}">Bank payment reference</label><input id="br${i}"><label for="pt${i}">Paid to (name)</label><input id="pt${i}" value="${esc(x.claimant)}">` : ''}
    </div>
    <label for="nt${i}">Note (optional)</label><input id="nt${i}">
    <button class="btn" type="button" data-req="${i}">Save</button></div>`;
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
async function openFile(path) {
  const w = window.open('', '_blank');
  try { const r = await run('adminFileLink', { path }, 'Opening…'); if (w) w.location = r.url; else location.href = r.url; }
  catch (e) { if (w) w.close(); toast(e.message); }
}

/* ---------- find and member page ---------- */
function findView(q) {
  view(`<section>${back()}<h1>Find a member</h1><div class="hsearch"><input id="fq" type="search" placeholder="Name, BP or cellphone" value="${esc(q || '')}" autocomplete="off"></div><div id="fres"></div></section>`);
  const go = async () => {
    if (!S.roster.length) await loadRoster();
    const s = $('fq').value.trim().toLowerCase(), d = s.replace(/\D/g, '');
    const hits = s.length < 2 ? [] : S.roster.filter((e) => `${e.bp} ${e.n} ${e.s}`.toLowerCase().includes(s) || (d.length >= 4 && e.c.includes(d))).slice(0, 50);
    $('fres').innerHTML = s.length < 2 ? '<p class="muted">Type at least 2 letters.</p>' : !hits.length ? '<p class="muted">No member found.</p>'
      : hits.map((e) => `<button class="item" type="button" data-bp="${esc(e.bp)}"><span class="nm">${esc(e.bp)} · ${esc(e.n)} ${esc(e.s)}</span><span class="sub">${esc(e.st)}${e.fa ? ' · fully active' : ''}${e.hold ? ' · on hold' : ''}</span></button>`).join('');
  };
  $('fq').oninput = go; go(); $('fq').focus();
}
async function memberView(bp) {
  view(`<section>${back('find', 'Find')}<h1>${esc(bp)}</h1><div class="skel"><i></i><i></i><i class="s"></i></div></section>`);
  busy(true);
  let m, pays = [], reqs = [];
  try {
    m = (await getDoc(doc(db, `${sp()}/members/${bp}`))).data();
    const qs = [getDocs(query(collection(db, sp() + '/requests'), where('bp', '==', bp)))];
    if (full()) qs.push(getDocs(query(collection(db, sp() + '/payments'), where('bp', '==', bp))));
    const [r, p] = await Promise.all(qs); reqs = r.docs.map((d) => d.data()); pays = p ? p.docs.map((d) => d.data()) : [];
  } catch (e) { toast(e.message); } finally { busy(false); }
  if (!m) return view(`<section>${back('find', 'Find')}<h1>${esc(bp)}</h1><p class="err">Member not found.</p></section>`);
  const fam = m.family || [];
  view(`<section>${back('find', 'Find')}<h1>${esc(m.name)} ${esc(m.surname)}</h1>
    <div class="card">${kv([['BP number', m.bp], ['Cellphone', m.cell], ['Status', m.status], ['Registration fee', (m.regFee || {}).status === 'paid' ? 'Paid' : 'Not paid'], ['Joined', fmtDate(m.joinedAt)], ['Support', m.onHold ? 'On hold (' + m.onHold.callId + ' not paid)' : 'Normal'], ['Privacy accepted', m.popia ? 'Yes' : 'Not yet']])}
      <a class="btn wa" href="${esc(wa(m.cell, `Sawubona ${first(m.name)}. `))}" target="_blank" rel="noopener">WhatsApp ${esc(first(m.name))}</a></div>
    <h2 class="sec">Family list (${fam.length})</h2><div class="card">
      ${fam.length ? fam.map((p) => `<div class="urow"><div><b>${esc(p.name)}</b><div class="muted">${p.role === 'next-of-kin' ? 'Next of kin' : 'Dependant'}${p.relationship ? ' · ' + esc(p.relationship) : ''}${p.deceasedAt ? ' · passed away ' + esc(p.deceasedAt) : ''}${p.requestNo ? ' · ' + esc(p.requestNo) : ''}</div></div>
        <div class="row"><button class="mini alt" type="button" data-fix="${esc(p.id)}">Fix spelling</button>${p.role !== 'next-of-kin' ? `<button class="mini alt" type="button" data-nok="${esc(p.id)}">Make next of kin</button>` : ''}<button class="mini alt fin" type="button" data-rm="${esc(p.id)}">Remove</button></div></div>`).join('') : '<p class="muted">No family list yet.</p>'}
      <details class="card fold"><summary><h2>Add a person</h2></summary>
        <label for="ap-n">Name(s)</label><input id="ap-n"><label for="ap-s">Surname</label><input id="ap-s">
        <label for="ap-r">Relationship</label><input id="ap-r" placeholder="e.g. Son, Mother, Cousin">
        <label class="check"><input type="checkbox" id="ap-k"><span>Next of kin</span></label>
        <p class="muted">A different admin approves it before it is added.</p><button class="btn" type="button" id="ap-go">Send for approval</button></details>
      <details class="card fold"><summary><h2>Let the member add people</h2></summary><p class="muted">Opens their family list on the member page for 7 days, so they can add people themselves (as with the old family form).${m.familyOpenUntil && m.familyOpenUntil.toMillis && m.familyOpenUntil.toMillis() > Date.now() ? ` Open now until ${esc(fmtDate(m.familyOpenUntil))}.` : ''}</p><button class="btn alt" type="button" id="al-go">Allow changes for 7 days</button><div id="al-out"></div></details></div>
    ${reqs.length ? `<h2 class="sec">Support requests</h2><div class="card">${reqs.map((r) => `<p><b>${esc(r.no)}</b> · ${esc(r.person)} · ${esc(r.status)}${slipLink(r)}</p>`).join('')}</div>` : ''}
    <div class="fin"><h2 class="sec">Payments</h2><div class="card">${pays.length ? pays.sort((a, b) => (a.no < b.no ? 1 : -1)).map((p) => `<p><b>${esc(p.no)}</b> · ${R(p.amount)} · ${esc((p.items || []).map(itemText).join(', '))} · ${esc(p.status)}${slipLink(p)}</p>`).join('') : '<p class="muted">No payments yet.</p>'}</div>
      <details class="card fold"><summary><h2>Record a cash payment</h2></summary><label for="cs-i">What for (e.g. REG or L-0003)</label><input id="cs-i" value="${(m.regFee || {}).status === 'paid' ? '' : 'REG'}"><label for="cs-a">Amount (R)</label><input id="cs-a" inputmode="numeric"><label for="cs-d">Date</label><input id="cs-d" type="date"><p class="muted">A different admin confirms it.</p><button class="btn" type="button" id="cs-go">Record cash</button></details>
      <details class="card fold"><summary><h2>Edit details</h2></summary><label for="ed-n">Name(s)</label><input id="ed-n" value="${esc(m.name)}"><label for="ed-s">Surname</label><input id="ed-s" value="${esc(m.surname)}"><label for="ed-c">Cellphone</label><input id="ed-c" value="${esc(m.cell)}" inputmode="tel"><button class="btn" type="button" id="ed-go">Save</button></details>
      <details class="card fold"><summary><h2>Secret code</h2></summary><p class="muted">Give a new code if someone else knows theirs, or they forgot it.</p><button class="btn alt" type="button" id="cd-go">Give a new secret code</button><div id="cd-out"></div></details>
      ${m.status === 'waiting' ? '<button class="btn" type="button" id="act-go">Move onto the main list</button>' : ''}
      ${m.status !== 'left' ? `<details class="card fold"><summary><h2>Mark as left</h2></summary><p class="muted">Their whole family stops being supported. Their BP number is never reused.</p><label for="lf-r">Reason</label><input id="lf-r"><button class="btn bad" type="button" id="lf-go">Mark as left</button></details>` : ''}
    </div></section>`);
  const again = () => memberView(bp);
  const famOp = (op, personId, extra, msg) => run('adminFamily', { bp, op, personId, ...extra }, 'Saving…').then(() => { toast(msg); again(); }, (e) => toast(e.message));
  $('app').querySelectorAll('[data-fix]').forEach((b) => { b.onclick = () => { const p = fam.find((x) => x.id === b.dataset.fix); const n = prompt('Correct full name', p.name); if (n && n.trim() !== p.name) famOp('fix', p.id, { person: { name: n } }, 'Spelling fixed'); }; });
  $('app').querySelectorAll('[data-nok]').forEach((b) => { b.onclick = () => twoStep(b, () => famOp('nok', b.dataset.nok, {}, 'Next of kin changed')); });
  $('app').querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => { const r = prompt('Why remove this person? (logged)'); if (r) famOp('remove', b.dataset.rm, { reason: r }, 'Removed'); }; });
  $('ap-go').onclick = () => run('adminFamily', { bp, op: 'add', person: { name: $('ap-n').value, surname: $('ap-s').value, relationship: $('ap-r').value, role: $('ap-k').checked ? 'next-of-kin' : 'dependent' } }, 'Saving…').then((r) => { toast(r.note); again(); }, (e) => toast(e.message));
  if (!full()) return;
  $('cs-d').value = new Date().toISOString().slice(0, 10);
  $('cs-go').onclick = () => run('adminRecordCash', { bp, items: $('cs-i').value.split(/[,\s]+/).filter(Boolean).map((x) => x.toUpperCase()), amount: Number($('cs-a').value), paidOn: $('cs-d').value }, 'Saving…').then((r) => { toast(r.payNo + ' recorded. A different admin confirms it.'); again(); }, (e) => toast(e.message));
  $('ed-go').onclick = () => run('adminMember', { bp, op: 'details', data: { name: $('ed-n').value, surname: $('ed-s').value, cell: $('ed-c').value } }, 'Saving…').then(() => { toast('Saved'); again(); }, (e) => toast(e.message));
  $('cd-go').onclick = (ev) => twoStep(ev.target, () => run('adminMember', { bp, op: 'code' }, 'Saving…').then((r) => { $('cd-out').innerHTML = `<p class="ok">New code: <b>${esc(r.code)}</b>. It is shown only now.</p><a class="btn wa" href="${esc(r.invite)}" target="_blank" rel="noopener">Send it on WhatsApp</a>`; }, (e) => toast(e.message)));
  $('al-go').onclick = (ev) => twoStep(ev.target, () => run('adminAllowFamily', { bp }, 'Saving…').then((r) => {
    $('al-out').innerHTML = `<p class="ok">Open until ${esc(fmtDate(r.until))}.</p>${r.wa ? `<a class="btn wa" href="${esc(r.wa)}" target="_blank" rel="noopener">Tell them on WhatsApp</a>` : ''}`;
  }, (e) => toast(e.message)));
  if ($('act-go')) $('act-go').onclick = (ev) => twoStep(ev.target, () => run('adminMember', { bp, op: 'activate' }, 'Saving…').then(() => { toast('Moved onto the main list'); again(); }, (e) => toast(e.message)));
  if ($('lf-go')) $('lf-go').onclick = (ev) => twoStep(ev.target, () => run('adminMember', { bp, op: 'left', data: { reason: $('lf-r').value } }, 'Saving…').then(() => { toast('Marked as left'); again(); }, (e) => toast(e.message)));
}

/* ---------- lists ---------- */
async function listView(kind) {
  if (!S.roster.length) { busy(true); await loadRoster().finally(() => busy(false)); }
  const act = S.roster.filter((e) => e.st === 'active');
  const L = kind === 'reg' ? act.filter((e) => e.fee !== 'paid') : act.filter((e) => !e.fam);
  const title = kind === 'reg' ? 'Registration fee not paid' : 'Members without a family list';
  const now = Date.now(), dayOf = (ms) => new Date(ms).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
  const late = kind === 'reg' ? L.filter((e) => e.fd && e.fd < now).length : 0;
  const msg = (e) => kind === 'reg'
    ? `Sawubona ${first(e.n)}. A reminder from ${S.soc.name || 'the society'}: the once-off R${S.soc.regFee} registration fee for ${e.bp} is not paid yet. Please pay and send your proof of payment on the member page. Thank you!`
    : `Sawubona ${first(e.n)}. A reminder from ${S.soc.name || 'the society'}: please register your family list for ${e.bp} so your family can be supported. Thank you!`;
  view(`<section>${back()}<h1>${title}</h1><p class="muted">${L.length} of ${act.length} active members${late ? `, ${late} past the pay-by date` : ''}. Tap a name to open the member, or send a reminder.</p>
    ${kind === 'reg' && full() ? `<details class="card fold"><summary><h2>Extend the deadline</h2></summary><p>Gives everyone who has not paid more days.</p><label for="rx-d">Extra days</label><input id="rx-d" type="number" min="1" max="60" value="7"><button class="btn" type="button" id="rx-go">Extend the deadline</button></details>` : ''}
    ${L.length ? L.map((e) => `<div class="urow"><button class="item" type="button" data-bp="${esc(e.bp)}"><span class="nm">${esc(e.bp)} · ${esc(e.n)} ${esc(e.s)}${kind === 'reg' && e.fd ? ` · ${e.fd < now ? 'was due' : 'due'} ${esc(dayOf(e.fd))}` : ''}</span></button>${wa(e.c, '') ? `<a class="mini" href="${esc(wa(e.c, msg(e)))}" target="_blank" rel="noopener">Remind</a>` : ''}</div>`).join('') : empty('Everyone is up to date.')}</section>`);
  if ($('rx-go')) $('rx-go').onclick = (ev) => twoStep(ev.target, () => run('adminRegExtend', { days: Number($('rx-d').value) }, 'Saving…').then((r) => { toast(`Deadline moved by ${r.days} days for ${r.n} members.`); S.roster = []; listView('reg'); }, (e) => toast(e.message)));
}
async function callsView() {
  busy(true);
  let calls = [];
  try { await loadRoster(); calls = (await getDocs(query(collection(db, sp() + '/calls'), orderBy('openedAt', 'desc'), limit(30)))).docs.map((d) => d.data()); } catch (e) { toast(e.message); } finally { busy(false); }
  const act = S.roster.filter((e) => e.st === 'active');
  view(`<section>${back()}<h1>Contributions</h1>${calls.length ? calls.map((c) => {
    const owe = act.filter((e) => !(e.pc || []).includes(c.id) && e.j <= ((c.openedAt && c.openedAt.toMillis) ? c.openedAt.toMillis() : 0));
    const paid = act.length - owe.length;
    return `<details class="card fold" ${c.open ? 'open' : ''}><summary><h2>${esc(c.id)} · ${esc(c.person)}</h2></summary>
      ${kv([['Status', c.open ? 'Open' : 'Closed'], ['Amount', R(c.amount)], ['Opened', fmtWhen(c.openedAt)], ['Due', fmtWhen(c.due)], ['Request', c.requestNo], ['Paid', `${paid} of ${act.length}`], ['Expected', R(paid * c.amount) + ' of ' + R(act.length * c.amount)]])}
      ${c.open ? `<h3>Not paid yet (${owe.length})</h3>${owe.slice(0, 400).map((e) => `<div class="urow"><span>${esc(e.bp)} · ${esc(e.n)} ${esc(e.s)}${e.hold ? ' · on hold' : ''}</span>${wa(e.c, '') ? `<a class="mini ${(c.reminded || {})[e.bp] ? 'done' : ''}" data-remind="${esc(c.id)}|${esc(e.bp)}" target="_blank" rel="noopener" href="${esc(wa(e.c, `Sawubona ${first(e.n)}. A reminder from ${S.soc.name || 'the society'}: the R${c.amount} bereavement contribution for the late ${c.person} (${c.id}) is due. Please pay and send your proof of payment on the member page. Thank you!`))}">${(c.reminded || {})[e.bp] ? 'Reminded ✓' : 'Remind'}</a>` : ''}</div>`).join('')}
        <button class="btn bad" type="button" data-close="${esc(c.id)}">Close this contribution</button>` : ''}</details>`;
  }).join('') : empty('No contributions yet. One opens when a support request is approved.')}</section>`);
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
  reqs.forEach((r) => { const k = mk(r.paidAt); months[k] = months[k] || { in: 0, reg: 0, con: 0, out: 0, n: 0 }; months[k].out += Number(S.soc.payout || 0); });
  const rows = Object.keys(months).sort().reverse();
  view(`<section>${back()}<h1>Monthly report</h1>${rows.length ? `<div class="card"><table style="width:100%;border-collapse:collapse"><thead><tr><th align="left">Month</th><th align="right">Money in</th><th align="right">Payments</th><th align="right">Paid out</th></tr></thead><tbody>
    ${rows.map((k) => `<tr><td>${esc(k)}</td><td align="right">${R(months[k].in)}</td><td align="right">${months[k].n}</td><td align="right">${R(months[k].out)}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted">Money in counts confirmed payments by the month they were confirmed. Paid out counts support requests marked paid.</p>` : empty('No confirmed payments yet.')}</section>`);
}
async function logView() {
  busy(true);
  let rows = [];
  try { rows = (await getDocs(query(collection(db, sp() + '/log'), orderBy('at', 'desc'), limit(150)))).docs.map((d) => d.data()); } catch (e) { toast(e.message); } finally { busy(false); }
  view(`<section>${back()}<h1>Activity log</h1><div class="card">${rows.map((r) => `<p><b>${esc(fmtWhen(r.at))}</b> · ${esc(r.admin)}: ${esc(r.action)}${r.details ? ' · <span class="muted">' + esc(r.details) + '</span>' : ''}</p>`).join('') || '<p class="muted">Nothing yet.</p>'}</div></section>`);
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
  view(`<section>${back()}<h1>Admins</h1><div class="card">${rows.map((a) => `<div class="urow"><span><b>${esc(a.name)}</b> · ${esc(a.email)} · ${esc(a.role)}${a.hasPin ? ' · has a PIN' : ''}</span><span>${full() ? `<button class="mini alt" type="button" data-pin="${esc(a.email)}" data-name="${esc(a.name)}">New PIN</button>` : ''}${a.email !== S.me.email ? ` <button class="mini alt" type="button" data-rmadm="${esc(a.email)}">Remove</button>` : ''}</span></div>`).join('')}</div>
    <div id="pin-out"></div>
    <details class="card fold"><summary><h2>Add or change an admin</h2></summary><label for="ad-n">Name</label><input id="ad-n"><label for="ad-e">Google account email</label><input id="ad-e" type="email">
    <label for="ad-r">Role</label><select id="ad-r"><option value="full">Full (money and payouts)</option><option value="limited">Limited (no money)</option></select>
    <button class="btn" type="button" id="ad-go">Save</button></details></section>`);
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
  view(`<section>${back()}<h1>Weekly summary</h1><div class="card"><pre class="week">${esc(r.text)}</pre>
    <a class="btn wa" href="https://wa.me/?text=${encodeURIComponent(r.text)}" target="_blank" rel="noopener">Share on WhatsApp</a>
    <button class="btn alt" type="button" id="wk-copy">Copy</button></div></section>`);
  $('wk-copy').onclick = () => navigator.clipboard.writeText(r.text).then(() => toast('Copied'), () => toast('Could not copy. Select the text instead.'));
}

async function dupsView() {
  let r = null;
  busy(true);
  try { r = await run('adminDuplicates', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return;
  const who = (x) => `${esc(x.name)} <span class="muted">(${x.personId === 'main' ? 'main member' : esc(x.relationship || 'family')} on ${esc(x.bp)} · ${esc(x.member)})</span>`;
  view(`<section>${back()}<h1>People listed twice</h1><p class="muted">The same name on two family lists, or twice on one. Check with the members, then mark "Not the same" or remove the extra entry.</p>
    ${r.pairs.length ? r.pairs.map((p, i) => `<div class="card"><p>${who(p.a)}</p><p>${who(p.b)}</p>
      <button class="mini alt" type="button" data-nd="${esc(p.key)}">Not the same person</button>
      ${full() ? [p.a, p.b].filter((x) => x.personId !== 'main').map((x) => ` <button class="mini bad" type="button" data-rm="${esc(x.bp)}|${esc(x.personId)}">Remove from ${esc(x.bp)}</button>`).join('') : ''}</div>`).join('') : empty('Nobody is listed twice.')}
    ${r.total > r.pairs.length ? `<p class="muted">Showing ${r.pairs.length} of ${r.total}.</p>` : ''}</section>`);
  $('app').querySelectorAll('[data-nd]').forEach((b) => { b.onclick = () => run('adminNotDuplicate', { key: b.dataset.nd }, 'Saving…').then(dupsView, (e) => toast(e.message)); });
  $('app').querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => {
    const [bp, personId] = b.dataset.rm.split('|');
    const reason = prompt('Reason for removing (kept in the activity log):', 'Listed twice'); if (!reason) return;
    run('adminFamily', { bp, op: 'remove', personId, reason }, 'Removing…').then(() => { toast('Removed'); dupsView(); }, (e) => toast(e.message));
  }; });
}

async function errorsView() {
  busy(true);
  let rows = [];
  try { rows = (await getDocs(query(collection(db, sp() + '/errors'), orderBy('at', 'desc'), limit(60)))).docs.map((d) => d.data()); } catch (e) { toast(e.message); } finally { busy(false); }
  view(`<section>${back()}<h1>System errors</h1><p class="muted">Problems the system ran into. Members were shown a friendly message. Tell the owner if the same error keeps coming back.</p>
    ${rows.length ? `<div class="card">${rows.map((r) => `<div class="urow"><span><b>${esc(fmtWhen(r.at))}</b> · ${esc(r.fn || '')}<br><span class="muted">${esc(r.message || '')}</span></span></div>`).join('')}</div>` : empty('No errors.')}</section>`);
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
    run('adminChangePin', { oldPin: $('pn-o').value, newPin: $('pn-n').value }, 'Saving…').then(() => { toast('Your PIN is changed.'); home(); }, (e) => { $('pn-e').textContent = e.message; });
  };
}
async function popiaStatsView() {
  busy(true);
  let r = null;
  try { r = await run('adminPopiaStats', {}, false); } catch (e) { toast(e.message); } finally { busy(false); }
  if (!r) return;
  const msg = (m) => `Sawubona ${first(m.name)}. ${S.soc.name || 'The society'}: please open the member page and accept the privacy notice for ${m.bp}. It takes one minute. Thank you!`;
  view(`<section>${back()}<h1>POPIA acceptance</h1><div class="card">${kv([['Notice version', r.version], ['Active members who accepted', `${r.accepted} of ${r.active}`], ['On the waiting list', r.waiting]])}
    <div class="bar"><i style="width:${r.active ? Math.round(100 * r.accepted / r.active) : 0}%"></i></div></div>
    <div class="card"><h2>Admins</h2>${r.admins.map((a) => `<div class="urow"><span>${esc(a.name)}</span><span>${a.ok ? 'Accepted ' + esc(fmtDate(a.when)) : 'Not yet'}</span></div>`).join('')}</div>
    <h2 class="sec">Not accepted yet (${r.missing.length})</h2>
    ${r.missing.length ? r.missing.map((m) => `<div class="urow"><button class="item" type="button" data-bp="${esc(m.bp)}"><span class="nm">${esc(m.bp)} · ${esc(m.name)}</span></button>${wa(m.cell, '') ? `<a class="mini" href="${esc(wa(m.cell, msg(m)))}" target="_blank" rel="noopener">Remind</a>` : ''}</div>`).join('') : empty('Everyone has accepted.')}</section>`);
}
function toolsView() {
  view(`<section>${back()}<h1>Repair tools</h1><div class="card"><p>Rebuild the member list used by the admin screens from the member records.</p><button class="btn alt" type="button" id="t-ro">Rebuild member list</button>
    <p style="margin-top:18px">Check the 48-hour rule now instead of waiting for the next automatic check.</p><button class="btn alt" type="button" id="t-hold">Check unpaid contributions now</button></div></section>`);
  $('t-ro').onclick = () => run('adminRebuildRoster', {}, 'Rebuilding…').then((r) => toast(`Done: ${r.members} members.`), (e) => toast(e.message));
  $('t-hold').onclick = () => run('adminRunHoldCheck', {}, 'Checking…').then((r) => toast(`${r.onHold} member(s) put on hold.`), (e) => toast(e.message));
}

/* ---------- one click handler for the whole site ---------- */
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('button,a'); if (!t) return;
  const d = t.dataset;
  if (d.go) {
    const v = d.go;
    if (v === 'home') return home();
    if (v === 'todo') return todoView(d.tab);
    if (v === 'find') return findView('');
    if (v === 'reg' || v === 'nofam') return listView(v);
    if (v === 'calls') return callsView();
    if (v === 'report') return reportView();
    if (v === 'log') return logView();
    if (v === 'add') return addView();
    if (v === 'admins') return adminsView();
    if (v === 'tools') return toolsView();
    if (v === 'send') return sendView();
    if (v === 'week') return weekView();
    if (v === 'dups') return dupsView();
    if (v === 'errors') return errorsView();
    if (v === 'pin') return pinView();
    if (v === 'popiastats') return popiaStatsView();
  }
  if (d.remind) { const [callId, bp] = d.remind.split('|'); run('adminMarkReminded', { callId, bp }, false).then(() => { t.textContent = 'Reminded ✓'; t.classList.add('done'); }, () => {}); return; }
  if (d.tab && t.closest('.tabs')) { S.tab = d.tab; return renderTodo(); }
  if (d.bp) return memberView(d.bp);
  if (d.file) return openFile(d.file);
  if (d.pay != null) return twoStep(t, () => {
    const x = S.todo.payments[Number(d.pay)]; if (!x) return;
    S.todo.payments.splice(Number(d.pay), 1); renderTodo();
    toast(`${x.no} ${d.d === 'confirmed' ? 'confirmed' : 'rejected'}. Saving…`);
    runBg('adminDecidePayment', { no: x.no, decision: d.d }, (r) => { if (r.thanks) addThanks(r.thanks); }, () => todoView('payments'));
  });
  if (d.app != null) return twoStep(t, () => {
    const x = S.todo.approvals[Number(d.app)]; if (!x) return;
    S.todo.approvals.splice(Number(d.app), 1); renderTodo();
    toast((d.ok === '1' ? 'Approved' : 'Rejected') + '. Saving…');
    runBg('adminDecideApproval', { id: x.id, approve: d.ok === '1' }, null, () => todoView('approvals'));
  });
  if (d.req != null) {
    const i = Number(d.req), x = S.todo.requests[i], v = (id) => ($(id + i) ? $(id + i).value : undefined);
    return run('adminUpdateRequest', { no: x.no, status: v('st') || x.status, phoned: $('ph' + i) ? $('ph' + i).checked : undefined, idNumber: v('id'), bankRef: v('br'), paidTo: v('pt'), note: v('nt') }, 'Saving…')
      .then((r) => { toast(r.callId ? `Approved. Contribution ${r.callId} opened.` : 'Saved'); todoView('requests'); }, (e) => toast(e.message));
  }
  if (d.close) return twoStep(t, () => run('adminCloseCall', { callId: d.close }, 'Closing…').then(() => { toast('Closed'); callsView(); }, (e) => toast(e.message)));
});

// Act only when someone signs in or out (not when the sign-in is quietly renewed).
let signedInAs;
admin.onChange((s) => {
  const now = (s && s.access && s.email) || null;
  if (now === signedInAs) return;
  signedInAs = now;
  if (now) activate(); else loginView();
});

/** Society name in the header, tab title and footer (known before sign-in from config.js). */
function setName(n) { $('sname').textContent = n; $('socname').textContent = n; document.title = n + ' · Admin'; }
if (SOCIETY_NAME) setName(SOCIETY_NAME);

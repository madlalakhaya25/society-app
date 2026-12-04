// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Plumbing every admin screen uses (loader, messages, server calls, showing a screen, the bottom bar),
// and loading the roster and the To do lists.
import { call, db, collection, query, where, getDocs } from './backend.js';
import { esc, fmtDate, fmtWhen, R, first } from './format.js';
import { popiaView } from './app.js';
import { $, S, sp, full } from './state.js';
import { flushUndo, todoCount, updateTitle } from './todo.js';

/* ---------- plumbing ---------- */
let ldN = 0;
export function busy(on, t) { ldN = Math.max(0, ldN + (on ? 1 : -1)); $('loadtxt').textContent = t || 'Loading…'; $('loader').classList.toggle('hide', !ldN); }
export function toast(m) { const t = $('toast'); t.textContent = m; t.classList.remove('hide'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hide'), Math.max(3500, String(m).length * 70)); }
export async function run(name, data, text) {
  if (text !== false) busy(true, text);
  try { return await call(name, { sid: S.sid, ...data }); }
  catch (e) { if (/POPIA/.test(e.message)) { popiaView(); throw new Error('Please accept the admin privacy rules first.'); } throw new Error(e.message || 'Could not reach the system.'); }
  finally { if (text !== false) busy(false); }
}
/** Background save: the screen moves on at once; a problem is shown when the server answers. */
export function runBg(name, data, onOk, onFail) { run(name, data, false).then(onOk || (() => {}), (e) => { toast(e.message); if (onFail) onFail(e); }); }
/** After the slip's facts are saved: the same slip (same amount, date and minute) already on another payment, any member. */
export const sameSlipMsg = (no, r) => (r && r.same && r.same.length ? `Same slip as ${r.same.map((x) => `${x.no} (${x.bp}, ${R(x.amount)})`).join(', ')}. Check before ${no} is confirmed.` : '');
window.__screen = () => S.cur || '';
window.__sid = () => S.sid;
export function view(html) { flushUndo(); S.cur = ''; $('app').innerHTML = html; $('app').focus(); window.scrollTo(0, 0); paintNav(); }
/** The "Home" (or parent) button, with a left arrow, at the top of every inner screen. It goes to the screen its label names. */
export const back = (to = 'home', label = 'Home') => `<button class="back" type="button" data-go="${to}"><svg class="i" aria-hidden="true"><use href="#i-back"/></svg>${label}</button>`;
/** Bottom bar for signed-in admins: Home, To do (with the number waiting), Find, Money. Hidden on sign-in and POPIA screens. */
const NAV_GROUP = { home: 'home', todo: 'todo', find: 'find', reg: 'find', nofam: 'find', calls: 'calls', report: 'calls', quick: 'calls', reconcile: 'calls', ledger: 'calls' };
function paintNav() {
  const nav = $('botnav'); if (!nav) return;
  const show = !!S.me && !S.nonav; S.nonav = false;
  nav.classList.toggle('hide', !show); document.body.classList.toggle('hasnav', show);
  nav.querySelectorAll('[data-nav]').forEach((b) => { const on = b.dataset.nav === (NAV_GROUP[S.navOn] || ''); b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  paintNavBadge();
}
export function paintNavBadge() {
  const b = $('nb-todo'); if (!b || !S.todo) return;
  const n = todoCount(); b.textContent = n > 99 ? '99+' : n; b.classList.toggle('zero', !n);
  b.setAttribute('aria-label', n ? `${n} waiting` : 'nothing waiting');
}
export function twoStep(b, fn) {
  if (b.dataset.armed) { delete b.dataset.armed; fn(b); return; }
  b.dataset.armed = 1; const t = b.textContent; b.textContent = 'Tap again to ' + t.toLowerCase();
  setTimeout(() => { if (b.dataset.armed) { delete b.dataset.armed; b.textContent = t; } }, 4000);
}
export const kv = (pairs) => '<div class="kv">' + pairs.filter((p) => p[1] !== '' && p[1] != null && p[1] !== false).map((p) => `<b>${esc(p[0])}</b><span>${esc(p[1])}</span>`).join('') + '</div>';
export const empty = (t) => `<div class="card empty"><svg class="i" aria-hidden="true"><use href="#i-check"/></svg><p><b>All done.</b> ${esc(t || 'Nothing waiting here.')}</p></div>`;

/* ---------- data ---------- */
/**
 * The member list stays on the server: each screen asks for what it shows. op: find, quick, list, brief, summary, calls,
 * slip or reconcile (see supabase/functions/api/lib/adminroster.js).
 */
export const roster = (op, d = {}, text = false) => run('adminRoster', { op, ...d }, text);
export async function loadTodo() {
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
  // "List after: N of 14" on family changes, and the money collected for an approved support request (payout figures).
  const bps = [...new Set(S.todo.approvals.map((x) => x.bp))], ids = [...new Set(S.todo.requests.filter((x) => x.status === 'approved' && x.callId).map((x) => x.callId))];
  const [b, cf] = await Promise.all([bps.length ? roster('brief', { bps }).catch(() => null) : null, ids.length ? roster('calls', { ids }).catch(() => null) : null]);
  S.brief = Object.fromEntries(((b && b.list) || []).map((e) => [e.bp, e])); S.callFig = (cf && cf.calls) || {};
  updateTitle();
  return S.todo;
}
/** WhatsApp reminder for one member who has not paid a contribution: amount, their own BP reference and a link to the pay screen. */
/**
 * A reminder to one member. owes: every open contribution they still owe, oldest first. With more than one, the message
 * names each person, gives the total, and says a payment pays the oldest first (so nobody pays "for the new death" and
 * finds the old one still counted).
 */
export function callRemindMsg(c, e, owes) {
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
export function groupMsg(c) {
  const site = (S.soc.memberUrl || '').replace(/\/$/, '');
  return `${S.soc.name || 'Busizwe Phuthuma'}: With sadness we share that our member ${c.member || ''}${c.bp ? ` (${c.bp})` : ''} has lost ${c.person}, who passed away on ${fmtDate(c.dateOfDeath) || c.dateOfDeath || ''}. The death has been verified by our admins.\n\nPlease pay your R${c.amount} contribution (${c.id}) by ${fmtWhen(c.due)}.${olderOpen(c).length ? ` If you have not yet paid ${olderOpen(c).map((x) => `${x.id} for the late ${x.person}`).join(' or ')}, you now owe R${olderOpen(c).reduce((t, x) => t + Number(x.amount || 0), 0) + Number(c.amount || 0)}: a payment pays the oldest contribution first.` : ''} Please use your BP number as the payment reference (for example BP-0123). Pay here${site ? `: ${site}/?go=pay` : ' on the member page'}, or send your proof of payment to an admin.\n\nTip: you can pay ahead for up to 6 contributions in the app, and they are paid for you automatically.\n\nIzandla Ziyagezana. Thank you.`;
}
/** WhatsApp text for members after the family was paid (rule 6.2: how much was collected and how much the family received). */
export function afterMsg(c) {
  // Members see what the family received, never the total collected (it can be more than the payout limit).
  return `${S.soc.name || 'Busizwe Phuthuma'}: Thank you to everyone who contributed for the late ${c.person} (${c.id}). ${c.contributors} members contributed, and the family of ${c.member || 'our member'} received ${R(Math.min(Number(c.paidAmount || 0), Number(S.soc.payout || 15000)))} on ${fmtDate(c.paidAt)}. Izandla Ziyagezana.`;
}
export const shareWa = (text) => 'https://wa.me/?text=' + encodeURIComponent(text);
/** Collected so far for a contribution (members who have paid it), as loadTodo got it from the server. */
export function collectedNow(callId) {
  const n = ((S.callFig || {})[callId] || {}).collected || 0;
  return { n, amount: n * Number(S.soc.levy || 0) };
}

/**
 * WhatsApp's Share list shows Admin only when the app was added to the home screen from Chrome. Samsung phones open links in
 * Samsung Internet, and an app added from there never shows in that list. On Samsung Internet: say so, with a button that
 * opens this page in Chrome (or the Play Store page for Chrome when it is not installed).
 */
export const samsungNet = () => /SamsungBrowser/i.test(navigator.userAgent) && /Android/i.test(navigator.userAgent);
export function chromeHtml(id = 'chr') {
  const u = new URL(location.href);
  const fallback = encodeURIComponent('https://play.google.com/store/apps/details?id=com.android.chrome');
  const intent = `intent://${u.host}${u.pathname}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
  return `<div class="card warnbox" id="${id}"><h2>Sharing proofs from WhatsApp</h2><p>This phone opened Admin in <b>Samsung Internet</b>. Admin only shows in WhatsApp's Share list when it is added from <b>Chrome</b>.</p>
    <ol class="steps"><li>Tap the button below to open Admin in Chrome, and sign in.</li><li>In Chrome tap ⋮, then <b>Add to Home screen</b> (or <b>Install app</b>), then <b>Install</b>.</li><li>Use the new Admin icon. You can delete the old one.</li></ol>
    <a class="btn" href="${esc(intent)}">Open Admin in Chrome</a></div>`;
}

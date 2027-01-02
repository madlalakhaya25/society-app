// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Plumbing every admin screen uses (loader, messages, server calls, showing a screen, the bottom bar),
// and loading the roster and the To do lists.
import { call, admin, db, collection, query, where, getDocs, useGate, useReads } from './backend.js';
import { callGate } from './callgate.js'; // 2.122.1
import { esc, fmtDate, fmtWhen, R, nameCase } from './format.js';
import { popiaView } from './app.js';
import { $, S, sp, full, superAdmin, aloneNow } from './state.js';
import { superOnly } from './confirmby.js'; // 2.103.0
import { NAV_GROUP, toPayCount, waitsInLine } from './adminnav.js';
import { pressWait, emptyState, loadingState, fieldError, showFail } from './ui.js';
import { flushUndo, todoCount, updateTitle, claimCheck } from './todo.js';
import { collectionEnded } from './parts.js';
import { remindMsg } from './remindmsg.js';
import { tapAgain, formProblems } from './adminux.js';
import { reasonEl } from './reasons.js';
import { lostWords } from './deathform.js';
import { paintMenu } from './sidemenu.js';
import { onlyReads, doublesFrom, needsOf } from './todowaves.js';
import { waitingMine, waitText, todoLink } from './waitfor.js';
import { slipKeeper } from './slipkeep.js';
import { newNames } from './casetext.js';
import { backWords } from './backnav.js';
import { putBack, stopPutBack } from './keepplace.js';
import { toast, notLoaded, savesNothing, dropLoads } from './popup.js';

/* ---------- plumbing ---------- */
useGate(callGate({ page: () => S.navN || 0 })); // 2.122.1: reads take turns, a save always goes at once
useReads((name, data) => savesNothing(name, data, onlyReads)); // 2.127.0: how long a call may take, and what is said when no answer comes
let ldN = 0;
export function busy(on, t) { ldN = Math.max(0, ldN + (on ? 1 : -1)); $('loadtxt').textContent = t || 'Loading…'; $('loader').classList.toggle('hide', !ldN); pressWait(ldN > 0); }
// 2.96.0: the pop-up message (done, sent, hint or problem) is popup.js; every screen still takes it from here.
export { toast, notLoaded };
export async function run(name, data, text) {
  if (text !== false) busy(true, text);
  const changed = () => { if (!onlyReads(name, data)) S.changes = (S.changes || 0) + 1; }; // 2.78.0: counted as it starts and as it ends (todowaves.js)
  changed();
  try { const r = await call(name, { sid: S.sid, ...data }); if (RECORDS.has(name)) recordedNow(); return r; }
  catch (e) {
    if (/POPIA/.test(e.message)) { popiaView(); throw new Error('Please accept the admin privacy rules first.'); }
    // 2.88.3: whether the call reached the server and how it ended (network, status) stay with the error: after a batch that stopped,
    // Approvals reads the inbox again to say what was really done.
    const x = new Error(newNames(e.message) || 'We could not reach the system.'); // 2.127.0: today's page names in errors too, as in notes
    if (e.network) x.network = true; if (e.status) x.status = e.status; if (e.code) x.code = e.code;
    x.read = savesNothing(name, data, onlyReads); // 2.96.0: whether it could have saved anything (popup.js failWords)
    throw x;
  }
  finally { changed(); if (text !== false) busy(false); }
}
/* ---------- 2.78.0: waiting for a different person (waitfor.js) ---------- */
// The calls that file a payment recorded by this admin, for a different admin to confirm (adminpay.js filePayment, adminbankfix.js).
// 2.82.0: and withdrawing one (withdraw.js), so the count goes down at once. 2.102.0: and linking its slip (linkslip.js).
const RECORDS = new Set(['adminRecordCash', 'adminRecordFromStatement', 'adminDepositAssign', 'adminBankSplit', 'adminBankGroup', 'adminWithdrawPayment', 'adminLinkSlip']);
let waitT = 0;
/** After a recording: the payments this admin may not confirm are read once, after the last of a row of recordings (Record all). */
function recordedNow() {
  S.recorded = true;
  clearTimeout(waitT);
  waitT = setTimeout(() => { readWaiting().then(paintWait, () => {}); }, 800);
}
/** The payments waiting for a check (the same read as To do's first wave), counted for this admin. One read, only after a recording. */
async function readWaiting() {
  const snap = await getDocs(query(collection(db, sp() + '/payments'), where('status', '==', 'to-check')));
  S.waitMine = waitingMine(snap.docs.map((d) => d.data()), S.me.email, aloneNow());
}
/** The card: how many of this admin's payments wait, and one button that writes the WhatsApp text. '' when none wait. */
export function waitCard(w, ask = 'Ask an admin on WhatsApp') {
  if (!w || !w.n) return '';
  const link = todoLink({ origin: location.origin, path: location.pathname, sid: S.sid, many: (S.societies || []).length > 1 });
  const who = superOnly(S.soc) && !superAdmin() ? 'super' : 'different'; // 2.103.0
  return `<div class="card waitc"><p><b>${w.n} ${w.n === 1 ? 'payment' : 'payments'} (${esc(R(w.cents / 100))})</b> you recorded or changed ${w.n === 1 ? 'waits' : 'wait'} for a ${who} admin to check.</p>
    <a class="btn wa" href="${esc(shareWa(waitText(w, link, (c) => R(c / 100), who)))}" target="_blank" rel="noopener">${ask}</a></div>`;
}
/** Where a screen shows the card after this admin recorded payments on this visit (filled in again when the count is read). */
export const waitSlot = () => `<div data-waitbox>${S.recorded ? waitCard(S.waitMine) : ''}</div>`;
function paintWait() { document.querySelectorAll('[data-waitbox]').forEach((el) => { el.innerHTML = waitCard(S.waitMine); }); }

/* ---------- 2.78.0: one slip, one download (slipkeep.js) ---------- */
export const slips = slipKeeper({
  ask: (path) => run('adminFileLink', { path }, false),
  get: async (url) => { const res = await fetch(url).catch(() => { throw Object.assign(new Error('We could not reach the system. Please check your internet connection and try again.'), { network: true, read: true }); }); if (!res.ok) throw new Error('Could not open the proof.'); return res.blob(); },
});

/**
 * 2.31.0: risky fixes are only asked here; a different full admin approves them in To do, Needs your approval. 2.34.0: only
 * undoing a payment, paying more than banked, a bank line, the waiting period and the day asked. True (and the note shown) when the answer
 * says it is waiting, so the caller does not say it was done.
 */
export function sentToSecond(r) {
  if (!r || !r.waiting) return false;
  toast(newNames(r.note) || 'Sent to a second admin. Nothing has changed yet.', 'sent'); // the quick wins: the server's notes say today's page names
  return true;
}
/**
 * 2.97.0: a page, or a part of one, that could not be read: the calm card in box (ui.js failCard), which tells no signal from a fault on
 * our side and from a sign-in that ended, with one button. Only where the call that failed reads. again: reads it once more. sure: the
 * list is not one that is drawn again after a save, so "Nothing was changed." is true for certain.
 */
export const readFailed = (box, e, again, { sure = false } = {}) => showFail(box, e, { again, sure, signIn: () => admin.signOut() });
/** Background save: the screen moves on at once; a problem is shown when the server answers. */
export function runBg(name, data, onOk, onFail) { run(name, data, false).then(onOk || (() => {}), (e) => { toast(e); if (onFail) onFail(e); }); }
/** After the slip's facts are saved: the same slip (same amount, date and minute) already on another payment, any member. */
export const sameSlipMsg = (no, r) => (r && r.same && r.same.length ? `Same slip as ${r.same.map((x) => `${x.no} (${x.bp}, ${R(x.amount)})`).join(', ')}. Check before ${no} is confirmed.` : '');
window.__screen = () => S.cur || '';
window.__sid = () => S.sid;
// A payment card being closed gives its claim back (2.25.0, todo.js claimCheck): looked at once the new page has said what it is.
// 2.95.1: a page opened by Back is put as it was left (S.was, app.js popstate) until the admin does something on it. S.keep: a page's own
// function saying what else to keep of it (approvals.js, more.js); it finds that again in S.was.page.
export function view(html) {
  dropLoads(); // 2.96.0: "It did not load" about a page they have left
  flushUndo(); S.cur = ''; S.keep = null; S.drawn = S.navN; $('app').innerHTML = html; nameBack(); $('app').focus(); window.scrollTo(0, 0); paintNav(); setTimeout(claimCheck, 0);
  if (S.was) giveBack(); else stopPutBack();
}
/**
 * 2.126.0: another part of the page that is open, drawn from what is read already (a payment in Payments to Check, todo.js payShow): as view(),
 * but the page and its 5 seconds to undo stay.
 */
export function viewHere() {
  dropLoads(); S.drawn = S.navN; nameBack(); window.scrollTo(0, 0); setTimeout(claimCheck, 0);
  if (S.was) giveBack(); else stopPutBack();
}
let given = null; // the kept place that is being given back now
function giveBack() { const was = given = S.was; putBack($('app'), was, { ended: () => { if (S.was === was) S.was = null; } }); }
/**
 * 2.98.0: a page shown in a part of the one that is open (a member beside the list in Find, members.js memberIn): the same as view() for
 * Back (its words, and how it was left), but the rest of the screen stays as it is.
 */
export function viewIn(box, html) {
  dropLoads(); flushUndo(); S.keep = null; S.drawn = S.navN; box.innerHTML = html; nameBack();
  if (S.was && S.was !== given) giveBack();
}
/** 2.95.1: for a page that reads before it draws: false once another page was opened meanwhile (Back pressed twice), so it draws nothing. */
export function stillHere() { const n = S.navN; return () => n === S.navN; }
/** 2.95.1: the Back buttons of the page say the page they go to: the one before this (app.js at). With none, the page the button was made for. */
function nameBack() {
  if (!S.backTo) return;
  $('app').querySelectorAll('.back').forEach((b) => {
    if (b.hasAttribute('aria-label')) b.setAttribute('aria-label', backWords(S.backTo.name, true));
    else b.lastChild.textContent = backWords(S.backTo.name);
  });
}
/**
 * The Back button, with a left arrow, at the top of every inner screen. 2.95.1: it goes one step back, as the phone's Back button, and
 * says the name of that page (nameBack). The page given here (To do unless another is given; tab opens one To do list) is only for a
 * page with none before it. The four bottom-bar screens (To do, Find, Money, More) have none.
 */
export const back = (to = 'todo', label = 'To do', tab = '') => `<button class="back" type="button" data-go="${to}"${tab ? ` data-tab="${tab}"` : ''}><svg class="i" aria-hidden="true"><use href="#i-back"/></svg>${label}</button>`;
/** The Back button on a screen that belongs to More, Find or Money. */
export const backMore = () => back('more', 'More');
export const backFind = () => back('find', 'Find');
export const backMoney = () => back('calls', 'Money');
/** Bottom bar for signed-in admins (2.10.0): To do (with the number waiting), Find, Money, More. Hidden on sign-in and POPIA screens. */
function paintNav() {
  const nav = $('botnav'); if (!nav) return;
  const show = !!S.me && !S.nonav; S.nonav = false;
  nav.classList.toggle('hide', !show); document.body.classList.toggle('hasnav', show);
  nav.querySelectorAll('[data-nav]').forEach((b) => { const on = b.dataset.nav === (NAV_GROUP[S.navOn] || ''); b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  paintNavBadge();
}
export function paintNavBadge() {
  paintMenu(); // 2.98.0: the same buttons as a menu down the left on a laptop
  const b = $('nb-todo'); if (!b || !S.todo) return;
  const n = todoCount(); b.textContent = n > 99 ? '99+' : n; b.classList.toggle('zero', !n);
  b.setAttribute('aria-label', n ? `${n} waiting` : 'nothing waiting');
  // 2.32.0: the families to pay (approved support requests) are counted on the Money button, not in To do (full admins see it).
  const m = $('nb-calls'), p = full() ? toPayCount(S.todo) : 0;
  if (m) { m.textContent = p; m.classList.toggle('zero', !p); m.setAttribute('aria-label', p ? `${p} ${p === 1 ? 'family' : 'families'} to pay` : 'no family to pay'); }
}
export function twoStep(b, fn) {
  // The second tap puts the button's own words back, for a page that stays as it is (Send Sign-in Link).
  if (b.dataset.armed) { b.textContent = b.dataset.armed; delete b.dataset.armed; fn(b); return; }
  // 2.56.1: the label as it was, never lowercased ("Tap again: I approve this payout", not "Tap again to i approve this payout").
  const t = b.textContent; b.dataset.armed = t; b.textContent = tapAgain(t);
  // 2.91.0: only these words are put back: when the label changed since ("Accept 2" to "Accept 3"), an old timer leaves it alone.
  setTimeout(() => { if (b.dataset.armed === t) { delete b.dataset.armed; b.textContent = t; } }, 4000);
}
/**
 * 2.56.1 (item 5 of the admin review): a form is checked on the page before anything is sent or a button is armed. rules: [[id, kind,
 * words]] (adminux.js formProblems: 'text', 'reason', 'cell', 'some', 'digits13'). Each box that is wrong gets its words under it, in
 * red, until it is typed in again (ui.js fieldError); the first one gets the cursor. A reason list (reasons.js) is marked on the list
 * while a common reason is chosen, else on its box. True when the form can go.
 */
export function pageCheck(rules) {
  const rows = (rules || []).filter(([id]) => $(id));
  const mark = (id) => reasonEl(id);
  rows.forEach(([id]) => fieldError(mark(id), ''));
  const bad = formProblems(rows.map(([id, kind, words]) => [id, $(id).value, kind, words]));
  bad.forEach((b) => { const el = mark(b.key); fieldError(el, b.words); if (el.tagName === 'SELECT') el.addEventListener('change', () => fieldError(el, ''), { once: true }); });
  if (bad.length) { const el = mark(bad[0].key); el.focus({ preventScroll: true }); if (el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  return !bad.length;
}
/** Label and value rows. A third item is a class for the value (2.18.0: 'kvbad' for a red status, "On hold: names do not match"). */
export const kv = (pairs) => '<div class="kv">' + pairs.filter((p) => p[1] !== '' && p[1] != null && p[1] !== false).map((p) => `<b>${esc(p[0])}</b><span${p[2] ? ` class="${esc(p[2])}"` : ''}>${esc(p[1])}</span>`).join('') + '</div>';
// Empty and loading: one calm style on both sites (ui.js: a round icon and one line).
export const empty = (t) => emptyState(`<b>All done.</b> ${esc(t || 'Nothing waiting here.')}`);
export const loading = (t) => loadingState(esc(t || 'Loading…'));

/* ---------- data ---------- */
/**
 * The member list stays on the server: each screen asks for what it shows. op: find, quick, list, brief, summary, calls,
 * slip or reconcile (see supabase/functions/api/lib/adminroster.js).
 */
export const roster = (op, d = {}, text = false) => run('adminRoster', { op, ...d }, text);
/**
 * 2.63.1: the possible doubles read every payment on the server (adminDoubles), the heaviest To do read. To do's 60-second poll
 * reuses the answer it got in the last 5 minutes; saving anything reads it again at once. 2.78.0: opening a list within a minute of
 * To do uses the answer To do just got, or waits for the one on its way (todowaves.js doublesFrom). Confirming is never affected: the
 * server checks the pairs again itself (adminDecidePayment).
 */
function loadDoubles(poll) {
  if (!full()) return Promise.resolve(null);
  const changes = S.changes || 0, from = doublesFrom({ poll, kept: S.dbl, coming: S.dblP, changes });
  if (from === 'kept') return Promise.resolve(S.dbl.r);
  if (from === 'wait') return S.dblP.p;
  const p = run('adminDoubles', {}, false).then((r) => { S.dbl = { r, at: Date.now(), changes }; return r; }, () => null).finally(() => { if (S.dblP && S.dblP.p === p) S.dblP = null; });
  S.dblP = { p, changes };
  return p;
}
const withDoubles = (dbl) => ({ doubles: dbl ? dbl.open : [], copies: (dbl && dbl.copies) || [] });
/** What waits (the first wave, 2.78.0): every list of To do except the possible doubles, oldest first. */
async function readLists() {
  const list = (coll, ...w) => getDocs(query(collection(db, sp() + '/' + coll), ...w)), none = () => null;
  const [a, r, ph, p, c, k, n, f, adm] = await Promise.all([
    list('approvals', where('status', '==', 'waiting')),
    list('requests', where('status', 'in', ['pending', 'approved', 'disputed'])),
    // "Phone the family" (2.17.0): name holds and requests not accepted for the names, until an admin has phoned (phonedDone).
    // 2.55.6: any request that was not approved too. Full admins only: a limited admin never gets the family's number.
    ...(!full() ? [] : [list('requests', where('phoneOpen', '==', true)).catch(none),
      list('payments', where('status', '==', 'to-check')), list('codeRequests', where('status', '==', 'waiting')), list('creditChanges', where('status', '==', 'to-check')),
      list('cellChanges', where('status', '==', 'to-check')).catch(none), list('fixes', where('status', 'in', ['to-check', 'running'])).catch(none),
      // 2.103.0: only while super admins alone confirm payments: the admins, so a card can say when nobody may confirm it (confirmby.js).
      superOnly(S.soc) ? list('admins').catch(none) : null]),
  ]);
  const ms = (v) => (v && v.toMillis ? v.toMillis() : 0), rows = (x, by) => (x ? x.docs.map((d) => d.data()).sort((m, q) => ms(m[by]) - ms(q[by])) : []);
  const payments = rows(p, 'receivedAt');
  S.admins = adm ? adm.docs.map((d) => d.data()) : null;
  // 2.78.0: a slip is kept in memory only while its payment waits (one that was decided is dropped), and the waiting count is fresh.
  if (p) { slips.keepOnly(payments.map((x) => x.file)); S.waitMine = waitingMine(payments, S.me.email, aloneNow()); }
  return { approvals: rows(a, 'submittedAt'), requests: rows(r, 'receivedAt'), phone: rows(ph, 'receivedAt'), payments, codes: rows(c, 'at'), credits: rows(k, 'at'), cells: rows(n, 'at'), fixes: rows(f, 'at') };
}
/** 2.56.1 (item 9 of the admin review): family changes this admin keyed in that were rejected, with why (To do says each once). */
async function loadRejected() {
  const rj = await getDocs(query(collection(db, sp() + '/approvals'), where('keyedByEmail', '==', String(S.me.email || '').toLowerCase()), where('status', '==', 'rejected'))).catch(() => null);
  S.myRejected = rj ? rj.docs.map((d) => d.data()) : [];
}
/** The first screen's first wave (2.78.0): what waits. The possible doubles stay as they were until loadRest brings them. */
export async function loadFirst() {
  if (S.inflight) await S.inflight.catch(() => {});
  const was = S.todo || {}, lists = await readLists();
  if (S.todo !== was) return; // a list was opened meanwhile: its answer is newer, and its cards go by place in the list
  S.todo = { ...lists, doubles: was.doubles || [], copies: was.copies || [] }; S.todoNew = null;
  updateTitle();
}
/** The first screen's second wave (2.78.0): the possible doubles, and this admin's rejected family changes. */
export async function loadRest() {
  const t = S.todo;
  const [dbl] = await Promise.all([loadDoubles(false), loadRejected()]);
  // A list opened (or something was saved) meanwhile and read To do again: its answer is newer, and its cards go by place in the list.
  if (S.todo !== t) return;
  Object.assign(S.todo, withDoubles(dbl)); S.dblDone = dbl ? dbl.done : [];
  updateTitle();
}
/** All of To do, for a list or the 60-second poll (poll: 2.63.1). 2.78.0: only what the open list shows is read besides the lists. */
export async function loadTodo({ poll = false } = {}) {
  if (S.inflight) await S.inflight.catch(() => {});
  const need = needsOf(S.tab);
  const [lists, dbl] = await Promise.all([readLists(), loadDoubles(poll), S.tab ? null : loadRejected()]);
  S.todo = { ...lists, ...withDoubles(dbl) }; S.todoNew = null; // the newest again (todo.js holdList)
  // 2.126.0: what this phone read from a slip (or that it could not) stays with the payment when the list is read again.
  for (const x of S.todo.payments || []) { const r = (S.slipReads || {})[x.no]; if (r && r.file === x.file) { x.read = r.read; x.autoTried = true; } }
  S.dblDone = dbl ? dbl.done : [];
  // "List after: N of 14" on family changes, and the money collected for an approved support request (payout figures).
  const bps = need.brief ? [...new Set(S.todo.approvals.map((x) => x.bp))] : [], ids = need.money ? [...new Set(S.todo.requests.filter((x) => x.status === 'approved' && x.callId).map((x) => x.callId))] : [];
  const [b, cf] = await Promise.all([bps.length ? roster('brief', { bps }).catch(() => null) : null, ids.length ? roster('calls', { ids }).catch(() => null) : null]);
  if (need.brief) S.brief = Object.fromEntries(((b && b.list) || []).map((e) => [e.bp, e]));
  if (need.money) { S.callFig = (cf && cf.calls) || {}; await loadPayoutFigures(); }
  // 2.50.0: approved requests whose contribution waits its turn: when each is expected to open (rare, so asked for only then).
  const line = S.todo.requests.some(waitsInLine) ? await run('adminLine', {}, false).catch(() => null) : null;
  S.line = Object.fromEntries(((line && line.line) || []).map((x) => [x.no, x.opens]));
  updateTitle();
  return S.todo;
}
/** What the payout steps on a request card show besides what was collected (S.callFig). */
async function loadPayoutFigures() {
  // The held amount's 7 days (2.20.1): asked for only when a request holds an amount back or its collection has ended (rare).
  const limit = Number((S.soc || {}).payout || 15000), nos = S.todo.requests.filter((x) => x.status === 'approved' && x.callId && (x.heldBack || (() => {
    const f = S.callFig[x.callId] || {};
    return collectionEnded({ collected: collectedNow(x.callId).amount, limit, open: f.open !== false, openedAt: f.openedMs || 0 }).ended;
  })())).map((x) => x.no);
  const held = nos.length ? await run('adminPayoutHeld', { nos }, false).catch(() => null) : null;
  S.held = (held && held.held) || {};
  // 2.54.0: what the boost pot can give these families (pot.js); asked only while it is on.
  S.pot = nos.length && full() && ((S.soc || {}).pot || {}).on ? await run('adminPot', { op: 'see' }, false).catch(() => null) : null;
  // 2.55.0: help to finish (boost.js): which families can start it, and what each one has; asked while it is on, or a request has one.
  S.boost = full() && ((nos.length && ((S.soc || {}).boost || {}).on) || S.todo.requests.some((x) => x.boost)) ? await run('adminBoost', { op: 'see' }, false).catch(() => null) : null;
  // 2.31.0: the money seen in the bank, for a final part, a release or a payout in one go waiting to be paid (adminPayoutBanked,
  // full admins). Rare: only requests with such a payment filled in are asked about.
  const capNos = full() ? S.todo.requests.filter((x) => x.status === 'approved' && x.payout && (!x.payout.part || x.payout.final || x.payout.release)).map((x) => x.no) : [];
  const bk = await Promise.all(capNos.slice(0, 10).map((no) => run('adminPayoutBanked', { no }, false).then((b) => [no, b], () => null)));
  S.banked = Object.fromEntries(bk.filter(Boolean));
}
/**
 * What else To do shows (2.10.0, these were warnings and a list on Home and in More): possible same person, payouts with no
 * proof after 7 days and certificates due to be deleted (alerts, full admins), people listed on two family lists (dups, every
 * admin), and Remind today, extra time, payer links and On hold (more, full admins; 2.26.0). They read the whole member list on
 * the server, so they are kept for 2 minutes rather than asked for on every refresh; force after an admin dealt with one of them.
 * 2.63.1: one call (adminTodoExtras) that reads the member list once, instead of three at the same moment (on 23 Dec 2026 the
 * database stopped them: "statement timeout"). A page asking while a load is on its way waits for it instead of asking again.
 */
const EXTRA_MS = 2 * 60e3;
export function loadExtras(force) {
  if (!force && S.extra && Date.now() - S.extra.at < EXTRA_MS) return Promise.resolve(S.extra);
  if (!force && S.extraP) return S.extraP;
  const p = extrasNow().then((x) => { S.extra = { ...x, at: Date.now() }; updateTitle(); return S.extra; }).finally(() => { if (S.extraP === p) S.extraP = null; });
  S.extraP = p;
  return p;
}
/** { alerts, dups, more } from the server; a part that failed is null (the list is then left out, as before). */
async function extrasNow() {
  try {
    const r = await run('adminTodoExtras', {}, false);
    return { alerts: r.alerts || null, dups: r.dups || null, more: r.more || null, refunds: r.refunds || [] }; // 2.89.1: refunds, for To do's doors
  } catch (e) {
    // A server from before 2.63.1 ("This page is out of date"): the three calls, one after another (never all at once).
    if (!/out of date/i.test(e.message)) return { alerts: null, dups: null, more: null };
    const one = (fn) => run(fn, {}, false).catch(() => null);
    const alerts = full() ? await one('adminAlerts') : null, dups = await one('adminDuplicates'), more = full() ? await one('adminTodoMore') : null;
    return { alerts, dups, more };
  }
}
/** A reminder to one member (remindmsg.js). owes: every contribution they still owe, oldest first. */
export const callRemindMsg = (c, e, owes) => remindMsg(S.soc, c, e, owes);
/** Contributions still open that opened before this one (oldest first): members who owe them pay those first. */
const olderOpen = (c) => (S.openOldest || []).filter((x) => x.id !== c.id && (x.openedAt && x.openedAt.toMillis ? x.openedAt.toMillis() : 0) < (c.openedAt && c.openedAt.toMillis ? c.openedAt.toMillis() : Infinity));
/** WhatsApp text for the members' group when a contribution opens. Names with capitals per word (2.20.2), as on the pictures.
 *  2.55.6: never a BP number: with a name it opens the way to someone's membership, and the group is shared on. */
export function groupMsg(c) {
  const site = (S.soc.memberUrl || '').replace(/\/$/, '');
  return `${S.soc.name || 'Busizwe Phuthuma'}: With sadness we share that ${lostWords(c, nameCase, fmtDate(c.dateOfDeath) || c.dateOfDeath || '')}. The death has been verified by our admins.\n\nPlease pay your ${R(c.amount)} contribution (${c.id}) by ${fmtWhen(c.due)}.${olderOpen(c).length ? ` If you have not yet paid ${olderOpen(c).map((x) => `${x.id} for the late ${nameCase(x.person)}`).join(' or ')}, you now owe ${R(olderOpen(c).reduce((t, x) => t + Number(x.amount || 0), 0) + Number(c.amount || 0))}: a payment pays the oldest contribution first.` : ''} Please use your BP number as the payment reference (for example BP-0123). Pay here${site ? `: ${site}/?go=pay` : ' on the member page'}, or send your proof of payment to an admin.\n\nTip: you can pay ahead for up to 6 contributions in the app, and they are paid for you automatically.\n\nIzandla Ziyagezana. Thank you.`;
}
/** WhatsApp text for members after the family was paid (rule 6.2: how much was collected and how much the family received). */
export function afterMsg(c) {
  // 2.20.0: only after the final part (the page shows the button then); never the limit or a part as if it were everything.
  if (!(Number(c.paidAmount) > 0)) return '';
  // Members see what the family received, never the total collected (it can be more than the payout limit).
  return `${S.soc.name || 'Busizwe Phuthuma'}: Thank you to everyone who contributed for the late ${nameCase(c.person)} (${c.id}). ${c.contributors} members contributed, and the family of ${nameCase(c.member) || 'our member'} received ${R(Math.min(Number(c.paidAmount || 0), Number(S.soc.payout || 15000)))} on ${fmtDate(c.paidAt)}. Izandla Ziyagezana.`;
}
export const shareWa = (text) => 'https://wa.me/?text=' + encodeURIComponent(text);
/**
 * 2.29.0: a one-time link for one person (a member's sign-in link, an admin's link to choose a new PIN): send it on WhatsApp, or copy
 * it. Never a code or a PIN: the person chooses it themselves. wa: a wa.me link with the message (to the number on file), or ''
 * (then Share on WhatsApp lets the admin choose the chat). Wire the Copy button with wireCopy.
 */
export function linkOut({ wa: waUrl = '', text = '', link = '', note = '' }) {
  return `<div class="card">${note ? `<p class="msg ok">${esc(note)}</p>` : ''}<a class="btn wa" href="${esc(waUrl || shareWa(text || link))}" target="_blank" rel="noopener">${waUrl ? 'Send it on WhatsApp' : 'Share on WhatsApp'}</a>
    <button class="btn alt" type="button" data-copy="${esc(text || link)}">Copy the message</button><p class="muted">It works once and stops working when it expires or a newer one is sent. Do not post it in a group.</p></div>`;
}
/** The Copy buttons made by linkOut, inside el. */
export function wireCopy(el) {
  (el || document).querySelectorAll('[data-copy]').forEach((b) => { b.onclick = () => navigator.clipboard.writeText(b.dataset.copy).then(() => toast('Copied. Paste it in WhatsApp.', 'done'), () => toast('Could not copy: use Send it on WhatsApp.', 'problem')); });
}
/** Collected so far for a contribution (members who have paid it), as loadTodo got it from the server. */
export function collectedNow(callId) {
  const n = ((S.callFig || {})[callId] || {}).collected || 0;
  return { n, amount: n * Number(S.soc.levy || 0) };
}

/** Samsung Internet (the Samsung browser) on Android: Repair tools offers to open Admin in Chrome instead. */
export const samsungNet = () => /SamsungBrowser/i.test(navigator.userAgent) && /Android/i.test(navigator.userAgent);
/** A link that opens this page in Chrome (or Chrome's Play Store page when it is not installed). */
export function chromeLink() {
  const u = new URL(location.href);
  const fallback = encodeURIComponent('https://play.google.com/store/apps/details?id=com.android.chrome');
  return `intent://${u.host}${u.pathname}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
}

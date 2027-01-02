// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// To do, the first screen (2.10.0): the rows of work with their counts, each list with a button to the next one, payments on a
// laptop, swipe to confirm with 5 seconds to undo, live counts and the tab title, and keyboard shortcuts on a computer.
import { esc, R, first, nameCase, fmtWhen } from './format.js';
import { S, full, $, sp, superAdmin, aloneNow, confirmOff } from './state.js';
import { view, viewHere, back, busy, loadTodo, loadFirst, loadRest, loadExtras, toast, empty, run, paintNavBadge, loading, roster, waitCard, notLoaded, stillHere, readFailed } from './shell.js';
import { rejectBar, wireRejectBar } from './rejectmany.js'; // 2.91.1: Reject several (Payments to check, Possible doubles)
import { LINES_ONCE, seenPlan, leftWords } from './lineask.js'; // 2.104.0
import { payAsSeen, payNow, payGone, changedWords, histWaits, newNote, askAmount, askBank, askReject, confirmNow, dblList, loadThumbs, autoReadProofs, payCard, codeCard, kindAsk, nobodyNow, fixCard, reqCard, doneReqCard, phoneCard, askSure, addThanks, askText, checkingNow, appCard, listAfter, checkingMarks, closeLightbox, claimFor, releaseClaim, claimNow, paintClaims, beating, beatStart, beatStop, confirmBlocked, heldNow, loadHist, forgetHist, loadPayWarns, histCount, histSection, withdrawSend } from './todoitems.js';
import { sortPays, keepOrder, nextAfter, samePlaces, seenMark, sameAmount } from './paycheck.js'; // 2.126.0: Payments to Check, a sorted list
import { listHtml, headHtml, goneHtml, watchPin } from './payone.js';
import { payHere, payEnd, openPayment } from './app.js';
import { amountStop } from './claim.js';
import { guardHtml, wireGuard, reloadSociety, sameHtml, onwardHtml, listedHtml, twiceHtml, certsNote } from './alerts.js';
import { todoRows, waitingCount, nextList, TODO_ROWS, requestGroups, todoTab, fixTwo, isOther, mainRows, otherRows, waitingForOther, asksOther, waitsInLine, doorsOf, listMark, itemMark } from './adminnav.js';
import { db, collection, query, where, orderBy, limit, getDocs } from './backend.js';
import { findView } from './members.js';
import { copiesHtml, copiesWire } from './copies.js';
import { icon, emptyState } from './ui.js';
import { markSvg, beadIcon } from './beads.js';
import { moreHtml, moreWire, flagsInto } from './todomore.js'; // 2.84.2: flagsInto, Claude's flags on the cards they are about
import { holdsHtml, holdsWire } from './holdtalk.js';
import { kinTodo } from './kin.js';
import { stopWire } from './callstop.js';
import { payerWaiting } from './flags.js';
import { loadMoneyCheck, moneyLineHtml } from './nightcheck.js';
import { backupLineHtml } from './storage.js'; // 2.66.0: the owner's nightly backup is late (super admins)
import { goneWords } from './sheet.js';
import { rejectedForMe, rejectedLine, tooManyAfter, payoutStage, isFamilyFix } from './adminux.js';
import { approvers, canFillNow } from './payouts.js';
import { pageCounts } from './aprows.js'; // the quick wins: one Approvals number
import { inWaves } from './todowaves.js';
import { undoPop, dropPop, dropAct, sayOnly, TWO_ADMIN } from './popup.js';
import { waitingMine } from './waitfor.js';
import { paneRow } from './wide.js'; // 2.98.0: the laptop layout
import { panes, onPanes, beside, freshPane, paneHtml, showPane } from './beside.js';
import { twoCols, nextPayHtml, openCallHtml, shownPayHtml } from './todowide.js';

/* ---------- to do ---------- */
// 2.80.0: each row of work has its bead icon (beads.js); a support request is the muted candle.
const ICON = { payments: 'hourglass', approvals: 'family', requests: 'candle-muted', second: 'person', confirm: 'people', remind: 'bell', codes: 'chat', doubles: 'coin', holds: 'helping-hands', talk: 'bell' }; // 2.93.0: talk (Remind today and On hold)
/** The rows as this admin sees them (money rows only for full admins). */
export const rowsNow = () => todoRows(S.todo, S.extra, full(), String((S.me && S.me.email) || '').toLowerCase(), { approvers: (S.soc || {}).payoutApprovers || [], alone: aloneNow() });
/**
 * To do. With no list: the rows of work (the first screen). With a group (2.32.0: payments, approvals, requests, doubles, codes,
 * remind; second and confirm open Approvals: app.js navTo): its parts, each under its own heading, then a button to the next group. An old
 * list name (credits, extra, payerlinks, onward, copies, phone, cells, fixes) opens its group at that part (adminnav.js todoTab);
 * at: the part to show. A name the app does not know (notseen, before 2.11.2; check and flags, before 2.34.0), or a money group for
 * a limited admin, opens the rows.
 * open (2.126.0): on Payments to Check, the payment that is open on a phone, ['P-0452'], or its history, ['P-0452', 'history'] (app.js keeps
 * it in the page's history entry, so Back, a refresh and a link open the same one). Between the list and its payments the page is not read
 * again (S.hop: Back), and the 5 seconds to undo go on.
 */
export async function todoView(tab, at, open = []) {
  const to = todoTab(tab || '', !!full());
  if (S.hop && to.tab === 'payments' && S.tab === 'payments' && S.cur === 'todo' && $('todolist') && $('todolist').dataset.ready) { payShow(open, { back: true }); return; }
  const stay = S.cur === 'todo' && S.tab === 'payments' && $('todolist') ? S.payNo || '' : '';
  S.tab = to.tab; S.at = at || to.at || ''; S.todoDrawn = null;
  payOpened.clear(); // 2.98.0: beside the list, the first one is only shown until the admin opens one
  // 2.95.1: by Back, the row that was open is beside the list again; a payment is then only shown (its slip and its claim need a tap).
  const back1 = S.was ? S.was.page || {} : null; if (!back1) freshPane(S.tab);
  S.copyRes = null; // the results of the last "Undo Claude's copies" press show only until the list is opened again
  if (!S.tab) { S.filter = ''; return rowsView(); } // as Home did, the first screen clears the Find filter
  const label = TODO_ROWS.find((r) => r[0] === S.tab)[1];
  const pays = S.tab === 'payments'; S.payOpen = pays ? open : []; S.payOrder = [];
  view(`<section${pays ? ' class="pays"' : ''}>${back()}${pays ? `<div id="payhead">${headHtml({ no: open[0] })}</div>` : `<h1>${esc(label)}</h1>`}
    <div id="thanksbox" aria-live="polite"></div><div id="todopre"></div><div id="todolist"${S.tab === 'requests' ? ' class="nobead"' : ''}>${loading()}</div><div id="todopost"></div><div id="todonext"></div></section>`);
  S.cur = 'todo';
  if (S.tab === 'payments') S.keep = () => ({ pay: ((S.todo.payments || [])[S.sel] || {}).no });
  const here = stillHere();
  const extras = ['doubles', 'requests', 'talk'].includes(S.tab);
  // 2.63.1: the lists first (with the possible doubles), then the extras: never both heavy reads at the same moment.
  // 2.97.0: a list that could not be read says so in its place; before, the page under the message could say that everything was checked.
  const bad = await loadTodo().then(() => null, (e) => e);
  if (bad) { if (here()) readFailed($('todolist'), bad, () => todoView(tab, at, open)); return; }
  if (extras) await loadExtras();
  if (back1 && back1.pay) setSel(Math.max(0, (S.todo.payments || []).findIndex((x) => x.no === back1.pay)));
  else if (pays && !back1) setSel(Math.max(0, placeOfNo(stay) < 0 ? placeOfNo(payList()[0]) : placeOfNo(stay))); // a laptop shows the first one of the sorted list, or the one that was beside it
  if (pays && wide() && open[0] && !back1) S.payAt = open[0]; // the page was read again on a wider screen
  renderTodo();
  showPart();
}
/** Scroll to the part an old link asked for (an old list name, 2.32.0), once. */
function showPart() {
  const el = S.at && $('part-' + S.at); S.at = ''; S.payAt = '';
  if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
}
/**
 * The quick wins (26 Dec 2026): Payments to Check opens with this payment open ("Confirm it in To do"). On a phone it is the page itself:
 * what its history entry opens (2.126.0); on a laptop it is opened beside the list.
 */
export function openPay(no) { if (wide()) { S.payAt = no; return []; } return [no]; }
/**
 * Families to pay (2.32.0, at the top of Money): the approved support requests, each with the same card as before (the payout
 * steps: filled in, 2 of the approvers approve, a different full admin pays, the bank's proof). Paid and rejected requests are in a
 * "Finished" fold at the end. Counted on the Money button, not in To do.
 */
export async function toPayView() {
  view(`<section>${back('calls', 'Money')}<h1>Families to pay</h1>
    <div id="thanksbox" aria-live="polite"></div><div id="todolist" class="nobead">${loading()}</div></section>`);
  S.cur = 'todo'; S.tab = 'topay'; S.at = ''; if (!S.was) freshPane(S.tab);
  const here = stillHere(), bad = await Promise.all([loadTodo(), loadFinished()]).then(() => null, (e) => e);
  if (bad) { if (here()) readFailed($('todolist'), bad, toPayView); return; }
  renderTodo();
}
/** Back to the list a request card is on after it was saved: Families to pay, or Support requests. */
export const reopenRequests = () => (S.tab === 'topay' ? toPayView() : todoView('requests'));
/** Today's date in words, for the greeting: "Monday 7 December". */
function todayWords() {
  const d = new Date();
  return `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()]} ${d.getDate()} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getMonth()]}`;
}
/**
 * The first screen (2.35.0, layout A, the owner's choice of 19 Dec 2026: "the dashboard looks too busy"): greeting and date, the
 * change-waiting guard (never hidden), the money check (full admins, only when something is wrong), then one "Next thing to do" card for the first group with
 * something waiting (Payments to check first, the oldest payment first) with one big button that opens it. Under it, "Also
 * waiting": one short row for each other group with something in it, and one line for each open contribution ("R75 · L-0123 · 12
 * still owe", opening Remind today). 2.106.0: Confirm with one tap is a part of Approvals, counted there. 2.47.0: what waits for this admin's
 * approval is one row above the card (or the card itself, when it is the first thing waiting); what they asked for themselves is
 * one quiet row at the end.
 */
async function rowsView() {
  view(`<section><h1>Hello, ${esc(first(S.me.name))}</h1><p class="muted lead0" id="todowait">${esc(todayWords())}</p><div id="todorows">${loading()}</div></section>`);
  S.cur = 'todo';
  busy(true);
  // 2.78.0: two waves (todowaves.js): what waits is shown at once, then the rest is added. The possible doubles and the extras are
  // still never asked at the same moment (2.63.1: on 23 Dec 2026 the database stopped the heaviest reads, statement timeout).
  const mine = S.wave = {}, here = stillHere();
  let bad = null; // 2.97.0: what waits could not be read: the page says so, never "All done for today"
  await inWaves({
    first: [() => loadFirst().catch((e) => { bad = e; throw e; }), () => reloadSociety(60e3), loadMoneyCheck], second: [loadRest, loadOpenCalls, loadApprovals], last: () => loadExtras(),
    latest: () => S.wave === mine, shown: () => busy(false), failed: (e) => { if (!bad) notLoaded(here, e, rowsView); }, // the card on the page, or the pop-up: never both
    paint: (waiting) => { S.restWait = waiting; if (!bad) paintRows(); else if (here()) readFailed($('todorows'), bad, rowsView); },
  });
}
/**
 * The contributions open now, with how many members still owe each (full admins; the same count as Money), kept for 2 minutes:
 * the first screen draws often. A failed read only leaves the lines out.
 */
const CALLS_MS = 2 * 60e3;
async function loadOpenCalls() {
  if (!full()) return;
  if (S.openCalls && Date.now() - S.openCalls.at < CALLS_MS) return;
  try {
    // 2.78.0: one call: the server knows which are open (before, they were read here and then asked about).
    // 2.98.0: on a laptop the open contribution has its own card, with who it is for and when it is due (as Money reads them).
    const [figs, docs] = await Promise.all([roster('calls', { open: true }), panes() ? getDocs(query(collection(db, sp() + '/calls'), where('open', '==', true))).then((r) => r.docs.map((d) => d.data()), () => []) : []]);
    const fig = figs.calls || {}, of = (id) => docs.find((c) => c.id === id) || {};
    S.openCalls = { at: Date.now(), list: Object.keys(fig).sort().map((id) => ({ id, amount: fig[id].amount, owe: fig[id].oweN, done: fig[id].done, liable: fig[id].liable, stopped: !!fig[id].stopped, person: of(id).person || '', due: of(id).due || null })) };
  } catch (e) { S.openCalls = { at: Date.now(), list: [] }; }
}
/**
 * 2.87.0: Approvals (approvals.js, the screen 'inbox'), full admins: what Claude left for a person, kept for 2 minutes like the
 * contributions. The quick wins (26 Dec 2026): the rows themselves (the server reads them all for the count anyway), so To do and Money
 * count exactly what the page's For me tab counts (approvalTabs). A failed read leaves the line out (Needs your approval shows instead).
 */
export async function loadApprovals() {
  if (!full()) return;
  if (S.approvals && Date.now() - S.approvals.at < CALLS_MS) return;
  try { const o = await run('adminApprovals', {}, false); S.approvals = { at: Date.now(), counts: o.counts || {}, rows: o.rows || [] }; } catch (e) { S.approvals = { at: Date.now(), counts: null, rows: null }; }
  await loadWaitMoney(); // after the inbox, never at the same moment
}
/**
 * 2.92.6, checks made simple: Claude's "seen in the bank" marks and other money waiting for a second admin, rows in Approvals (they were
 * on the Nightly check page and the money ledger). Two small reads on the server (adminWaitingMoney); kept as long as the inbox.
 * force: read again (Approvals, when it opens). A failed read leaves them out (the ledger still lists other money waiting).
 */
export async function loadWaitMoney(force = false) {
  if (!full()) return;
  if (!force && S.waitMoney && Date.now() - S.waitMoney.at < CALLS_MS) return;
  try { const o = await run('adminWaitingMoney', {}, false); S.waitMoney = { at: Date.now(), seen: o.seen || [], others: o.others || [] }; } catch (e) { S.waitMoney = { at: Date.now(), seen: [], others: [], failed: e.message }; }
}
/** The Approvals page's own tab counts, { me, others } (aprows.js pageCounts), or null until the inbox and To do's lists are read. */
export function approvalTabs() {
  if (!full() || !S.approvals || !S.approvals.rows || !S.todo) return null;
  return pageCounts(S.approvals.rows, approvalParts(), S.todo.requests, approvers(), { email: String(S.me.email || '').toLowerCase() });
}
/** 2.98.0: the same for the left menu, which goes on with the rows read last while they wait to be read again, so its number does not jump. */
export function menuTabs() {
  if (S.approvals && S.approvals.rows) { apKept = { sid: S.sid, rows: S.approvals.rows }; return approvalTabs(); }
  if (!full() || !S.todo || !apKept.rows || apKept.sid !== S.sid) return null;
  return pageCounts(apKept.rows, approvalParts(), S.todo.requests, approvers(), { email: String(S.me.email || '').toLowerCase() });
}
let apKept = { sid: '', rows: null };
/** "2 for you · 3 with other admins", under Approvals on To do and Money. */
export const approvalsSub = (c) => [c.me ? `${c.me} for you` : 'Nothing for you now', c.others ? `${c.others} with other admins` : ''].filter(Boolean).join(' · ');
/** 2.89.0: the doors (adminnav.js doorsOf): links to approvals that are only on their own page. They open it, nothing more. */
function doorsHtml() {
  const list = full() ? doorsOf(S.todo, S.extra && S.extra.refunds, S.me.email) : [];
  const to = (d) => (d.bp ? `data-bp="${esc(d.bp)}"` : `data-go="${esc(d.go)}" data-open="${esc(d.open)}"`);
  return list.length ? `<h2 class="sec">On other pages</h2>${list.map((d) => `<button type="button" class="othert" ${to(d)}><span class="tic" aria-hidden="true"><svg class="i"><use href="#i-check"/></svg></span><span class="tl">${esc(d.label)}<small>${esc(d.sub)}</small></span><svg class="i chev" aria-hidden="true"><use href="#i-chev"/></svg></button>`).join('')}` : '';
}
/**
 * The line at the top of To do (2.87.0; it replaces 2.85.2's "Claude's proposals" line, whose proposals it counts). The quick wins (26 Dec
 * 2026, "one Approvals door and one number"): the one door to Approvals on To do, with the page's own For me number, and how many are with
 * other admins (it replaces the "Needs your approval" and "With another admin" rows, which opened the same page). With nothing for this
 * admin it opens With others. Nothing when nothing waits there.
 */
function approvalsLine() {
  const c = approvalTabs();
  if (!c || (!c.me && !c.others)) return '';
  const sub = approvalsSub(c);
  return `<button type="button" data-go="inbox"${c.me ? '' : ' data-tab="others"'} aria-label="${esc(`Approvals${c.me ? `: ${c.me} for you` : ''}. ${sub}`)}"><span class="tic" aria-hidden="true">${beadIcon('check')}</span><span class="tl">Approvals<small>${esc(sub)}</small></span>${c.me ? `<span class="badge">${c.me}</span>` : ''}</button>`;
}
/** "R75 · L-0123 · 12 still owe": one line per open contribution, opening Remind today. */
function callLines(only = () => true) {
  if (!full() || !S.openCalls) return '';
  return S.openCalls.list.filter(only).map((c) => `<button type="button" class="callline" data-go="todo" data-tab="remind"><span class="tic" aria-hidden="true">${beadIcon('coin')}</span><span class="tl">${esc(R(c.amount))} · ${esc(c.id)}${c.owe != null ? ` · ${c.owe} still owe` : ''}<small>Remind today</small></span></button>`).join('');
}
// 2.32.0: the red labels say what they mean ("Support was on hold", "Names do not match"); the same counts as before.
const pills = (r) => `${r.clash ? `<span class="pill">Support was on hold${r.clash > 1 ? ` (${r.clash})` : ''}</span> ` : ''}${r.hold ? `<span class="pill">Names do not match${r.hold > 1 ? ` (${r.hold})` : ''}</span> ` : ''}`;
/** One row of work, opening its group (To do's "Also waiting"). A group with nothing waiting is drawn calm. */
const rowHtml = (r) => `<button type="button" data-go="todo" data-tab="${r.key}"${r.n || r.quiet ? '' : ' class="is-zero"'}><span class="tic" aria-hidden="true">${beadIcon(ICON[r.key])}</span><span class="tl">${esc(r.label)}${r.sub || r.hold || r.clash ? `<small>${pills(r)}${esc(r.sub || '')}</small>` : ''}</span>${r.n || !r.quiet ? `<span class="badge">${r.n}</span>` : icon('chev', 'i chev')}</button>`;
/**
 * 2.35.0: the oldest thing in the group the "Next thing to do" card opens, in one or two short lines, so the admin knows what
 * the button opens: the oldest payment to check (who, BP number, how much, when it was sent), or the oldest family change or death
 * report. Other groups say nothing more than their grey line.
 */
function nextPreview(key) {
  const t = S.todo || {};
  if (key === 'payments' && (t.payments || []).length) { const x = t.payments[0]; return `<b>${esc(x.member)}</b> · ${esc(x.bp)}<br>${esc(R(x.amount))}${x.receivedAt ? ` · sent ${esc(fmtWhen(x.receivedAt))}` : ''}`; }
  if (key === 'approvals' && (t.approvals || []).length) { const x = t.approvals[0]; return `<b>${esc(x.member || '')}</b> · ${esc(x.bp || '')}`; }
  if (key === 'requests') { const x = (t.phone || [])[0] || (t.requests || []).find((r) => r && (!r.status || ['pending', 'disputed'].includes(r.status))); if (x) return `<b>${esc(x.no)}</b> · ${esc(nameCase(x.person))}`; }
  return '';
}
/** "3 waiting. The oldest is first." under the group's name on the "Next thing to do" card. */
const nextCount = (r) => `${r.n} waiting.${['payments', 'approvals', 'requests'].includes(r.key) ? ' The oldest is first.' : ''}`;
/** Draw the rows again (after a refresh, or when another admin dealt with something). */
function paintRows() {
  const box = $('todorows'); if (!box) return;
  // The quick wins: with the Approvals line drawn, Needs your approval (and With another admin) are in its number, not rows of their own.
  const line = approvalsLine(), rows = rowsNow().filter((r) => !line || r.key !== 'second'), main = mainRows(rows), next = nextList(rows), r0 = main.find((r) => r.key === next);
  const appr = main.find((r) => r.key === 'second'), asked = full() && !line ? waitingForOther(S.todo, String(S.me.email || '').toLowerCase(), aloneNow()) : 0;
  const quiet = (tab, ic, label, sub) => `<button type="button" class="othert" data-go="inbox" data-tab="${tab}"><span class="tic" aria-hidden="true"><svg class="i"><use href="#${ic}"/></svg></span><span class="tl">${esc(label)}<small>${esc(sub)}</small></span><svg class="i chev" aria-hidden="true"><use href="#i-chev"/></svg></button>`;
  const a = (S.extra && S.extra.alerts) || null;
  const pre = r0 ? nextPreview(r0.key) : '', more = line || doorsHtml() || main.some((r) => r.quiet); // 2.89.0: "Nothing is waiting" only when that is so
  const nextCard = r0 ? `<div class="card nextup"><p class="nxk">Next thing to do</p><h2>${esc(r0.label)}</h2><p class="muted nxn">${pills(r0)}${esc(nextCount(r0))}</p>
      ${pre ? `<p class="nxp">${pre}</p>` : r0.sub ? `<p class="muted nxs">${esc(r0.sub)}</p>` : ''}
      <button class="btn nxgo" type="button" data-go="todo" data-tab="${r0.key}">Start with the next one${icon('chev', 'i ich')}</button></div>`
    : S.restWait ? `<div class="card">${loading('Checking what else is waiting…')}</div>`
    : `<div class="card alldone">${markSvg()}<b>${more ? 'Your lists are done' : 'All done for today'}</b><p class="muted">${more ? 'Only what is named on this page still waits.' : 'Nothing is waiting.'} Thank you, ${esc(first(S.me.name))}.${more ? '' : ' Go and rest.'}</p></div>`;
  if (panes()) return paintWide(box, { line, main, r0, appr, asked, quiet, a, nextCard });
  const also = main.filter((r) => (r.n || r.quiet) && r !== r0 && r !== appr).map(rowHtml).join('') + callLines();
  box.innerHTML = `${guardHtml()}
    ${moneyLineHtml() ? `<div class="today tdtop">${moneyLineHtml()}</div>` : ''}
    ${superAdmin() && backupLineHtml(a) ? `<div class="today tdtop">${backupLineHtml(a)}</div>` : ''}
    ${line ? `<div class="today tdtop">${line}</div>` : ''}
    ${appr && appr.n && appr !== r0 ? `<div class="today tdtop">${rowHtml(appr)}</div>` : ''}
    ${nextCard}
    ${also ? `<h2 class="sec">Also waiting</h2><div class="today">${also}</div>` : ''}
    ${S.restWait && r0 ? '<p class="muted" role="status">Checking what else is waiting…</p>' : ''}
    ${asked ? quiet('others', 'i-check', `With another admin (${asked})`, 'You asked for these. A different full admin decides.') : ''}
    ${doorsHtml()}
    ${full() ? certsNote(a) : ''}
    ${rejectedHtml()}`;
  wireGuard(rowsView);
}
/** 2.98.0: the same parts in two columns on a laptop (todowide.js); p: what paintRows worked out. */
function paintWide(box, p) {
  const { line, main, r0, appr, a } = p, pays = S.todo.payments || [];
  const wcall = (c) => !c.stopped && c.owe != null && c.done != null; // a stopped one keeps its line
  const also = main.filter((r) => (r.n || r.quiet) && r !== r0 && r !== appr).map(rowHtml).join('') + callLines((c) => !wcall(c));
  let next = p.nextCard;
  if (r0 && r0.key === 'payments' && pays.length) {
    S.nxAt = (S.nxAt || 0) % pays.length;
    const x = pays[S.nxAt];
    next = nextPayHtml(x, { n: pays.length, top: `<p class="nxk">Next thing to do</p><h2>${esc(r0.label)}</h2><p class="muted nxn">${pills(r0)}${esc(S.nxAt ? `${r0.n} waiting. This is number ${S.nxAt + 1}.` : nextCount(r0))}</p>`,
      chip: checkingNow(x) ? `<p><span class="chip warn" data-chk="${esc(x.no)}">${esc(claimNow(x).chip)}</span></p>` : '', chev: icon('chev', 'i ich'), pic: icon('receipt', 'i') });
  }
  box.innerHTML = twoCols({ above: guardHtml(),
    left: `${next}
      ${also ? `<div class="card walso"><h2 class="sec">Also waiting</h2><div class="today">${also}</div></div>` : ''}
      ${S.restWait && r0 ? '<p class="muted" role="status">Checking what else is waiting…</p>' : ''}
      ${p.asked ? p.quiet('others', 'i-check', `With another admin (${p.asked})`, 'You asked for these. A different full admin decides.') : ''}
      ${doorsHtml()}
      ${full() ? certsNote(a) : ''}
      ${rejectedHtml()}`,
    side: `${line}${appr && appr.n && appr !== r0 ? rowHtml(appr) : ''}${moneyLineHtml()}${superAdmin() ? backupLineHtml(a) : ''}`,
    calls: full() && S.openCalls ? S.openCalls.list.filter(wcall).map((c) => openCallHtml(c, Number(S.soc.payout || 15000))).join('') : '' });
  wireGuard(rowsView);
  // Skip only shows the next one here: the payment it leaves still waits.
  const skip = $('nx-skip'); if (skip) skip.onclick = () => { S.nxAt += 1; paintRows(); const b = $('nx-skip'); if (b) b.focus({ preventScroll: true }); };
}
/**
 * 2.56.1 (item 9 of the admin review): a family change this admin keyed in was rejected: why, once, until they tap OK (kept on this
 * phone). Calm, at the end: nothing to do but to know.
 */
const SEEN_REJ = 'bp-seen-rejected';
const seenRej = () => { try { return JSON.parse(localStorage.getItem(SEEN_REJ) || '[]'); } catch (e) { return []; } };
function rejectedHtml() {
  const list = rejectedForMe(S.myRejected, seenRej()).slice(0, 5);
  return list.length ? `<h2 class="sec">Family changes you keyed in</h2>${list.map((a) => `<div class="card infocard"><p>${esc(rejectedLine(a))}</p><button class="btn alt sm" type="button" data-rjseen="${esc(a.id)}">OK</button></div>`).join('')}` : '';
}
export function rejectedSeen(id) {
  try { localStorage.setItem(SEEN_REJ, JSON.stringify([...seenRej(), id].slice(-100))); } catch (e) { /* private browsing: shown again next time */ }
  paintRows();
}
/** A part's heading on a group's page (2.32.0), with its count; id part-… so an old link can open it. */
const partHead = (key, label, n) => `<h2 class="sec" id="part-${key}">${esc(label)} <small>${n}</small></h2>`;
export function renderTodo() {
  const box = $('todolist');
  if (!box) { if (S.cur === 'inbox' && S.apPaint) S.apPaint(); return; } // the admin moved to another page while the list was loading (or decided it on Approvals: that page is drawn again)
  S.listDrawn = listMark(S.tab, S.todo, S.extra); // what its buttons mean
  S.todoDrawn = S.todo; S.paysBehind = S.heldSaid = false; NEWER.splice(0).forEach((id) => dropPop(id));
  paintNext();
  const pre = $('todopre'), post = $('todopost');
  if (pre) pre.innerHTML = ''; if (post) post.innerHTML = '';
  if (S.tab !== 'payments') box.classList.remove('splitmode');
  if (S.tab === 'topay') { box.innerHTML = toPayHtml(S.todo.requests || []); wireFolds(box); stopWire(box, reopenRequests); beside(box, { page: 'topay', label: 'Families to pay', cards: ':scope>.card' }); return; }
  if (S.tab === 'doubles') { box.innerHTML = doublesHtml(); wireRejectBar(box, 'dbl'); beside(box, { page: 'doubles', label: 'Possible doubles', cards: '.card.dbl,.card.dup' }); flagsInto(box, { place: 'doubles' }); return; } // 2.84.2: flags under the pairs
  // 2.93.0 (fewer money tools): one "Talk to them today": Remind today (2.26.0, todomore.js), On hold: talk to them (2.51.0, holdtalk.js),
  // then Reference reminders (its own page, read only when opened: one read less on a phone). Every mark and WhatsApp link stays.
  if (S.tab === 'talk') {
    const row = rowsNow().find((r) => r.key === 'talk') || { parts: {} };
    box.innerHTML = partHead('remind', 'Remind today', row.parts.remind || 0) + moreHtml('remind') + partHead('holds', 'On hold: talk to them', row.parts.holds || (row.quiet ? '' : 0)) + holdsHtml()
      + `<h2 class="sec" id="part-refs">Reference reminders</h2><p class="muted">Members whose bank payments came in without their BP number as the reference: a WhatsApp reminder each.</p><button class="btn alt" type="button" data-go="reftip">Open Reference reminders${icon('chev', 'i ich')}</button>`;
    moreWire(box, 'remind'); holdsWire(box); return;
  }
  if (S.tab === 'requests') {
    // 2.32.0: Phone the family first, then the requests to check (a name hold, pending, disputed).
    // 2.56.1 (item 11 of the admin review): a request on a name hold that is still open shows once, under Names do not match, with
    // the family's answers there (todoitems.js nameHoldHtml); before, it was here too.
    const open = new Set((S.todo.requests || []).filter((r) => r.nameHold && ['pending', 'disputed'].includes(r.status)).map((r) => r.no));
    const phone = (S.todo.phone || []).map((x, i) => [x, i]).filter(([x]) => !(x.nameHold && x.status !== 'rejected' && open.has(x.no)));
    if (pre && phone.length) pre.innerHTML = partHead('phone', 'Phone the family', phone.length) + phone.map(([x, i]) => phoneCard(x, i)).join('');
    // 2.34.0: family payment proof is back here, after the requests (full admins; adminAlerts).
    const a = (S.extra && S.extra.alerts) || {}, onward = full() ? a.onward || [] : [], kin = full() ? ((S.extra && S.extra.more) || {}).kin || [] : [];
    box.innerHTML = supportHtml(S.todo.requests || [], !phone.length && !onward.length && !kin.length); wireFolds(box);
    beside(box, { page: 'requests', label: 'Support requests', cards: ':scope>.card', pre });
    if (post) post.innerHTML = (onward.length ? partHead('onward', 'Family payment proof', onward.length) + onwardHtml(a) : '')
      + (kin.length ? partHead('kin', 'Main member passed away', kin.length) + kinTodo(kin) : '')
      + (!full() ? `<button class="btn alt" type="button" data-go="topay">Approved and finished requests${icon('chev', 'i ich')}</button>` : '');
    flagsInto(post, { place: 'requests' }); // 2.84.2: certificates, family additions and family payment proof Claude flagged
    return;
  }
  if (S.tab === 'payments') { renderPays(box, post); return; }
  const list = S.todo[S.tab] || [];
  // A code just made stays on the list (with its WhatsApp button) even when no request is left open: it still has to be sent.
  if (!list.length) { box.innerHTML = empty(''); return; }
  box.innerHTML = S.tab === 'approvals' ? appGroups(list) : list.map(codeCard).join('');
}
/**
 * The list was read again while the page stays as it is (2.126.0: the admin is busy on it, or typed something). S.todo stays the one the
 * page was drawn from, so a place still means the same item, and the newer one is kept in S.todoNew: what is tapped is compared with it.
 */
function holdList() {
  if (!S.todoDrawn || S.todo === S.todoDrawn) return;
  S.todoNew = S.todo; S.todo = S.todoDrawn;
}
/** The list each button by place is about (app.js PLACES): a support request when it is not named here; '' goes by S.extra (listMark). */
const LIST_OF = { app: 'approvals', appall: 'approvals', codesend: 'codes', codeno: 'codes', fcall: 'phone', phoned: 'phone', fwa: 'phone', notsame: '', merge: '' };
/** While a newer list is kept: is what this button is about another there, or gone? Without a button: is the list another? */
function movedInNew(key, at) {
  if (!S.todoNew) return false;
  if (!key) return S.listDrawn !== listMark(S.tab, S.todoNew, S.extra);
  const list = key in LIST_OF ? LIST_OF[key] : 'requests'; if (!list) return false;
  const all = S.todo[list] || [], now = (S.todoNew[list] || []).map((x) => itemMark(list, x));
  return (key === 'appall' ? all.filter((x) => x.bp === at) : [all[Number(at)]]).some((x) => x && !now.includes(itemMark(list, x)));
}
/**
 * Was another list read behind the page (2.126.0)? Then a button that goes by its place could mean another item: nothing is done, the page
 * is drawn again and says so. The guard for every list but Payments to Check and Possible Doubles, which go by their numbers.
 * key and at: the button and its place. While a newer list is kept (holdList) only a button whose own item changed is refused.
 */
export function listMoved(key, at) {
  if (!S.listDrawn || !$('todolist')) return false;
  const typed = typedIn(); if (typed) holdList();
  if (S.listDrawn === listMark(S.tab, S.todo, S.extra) && !movedInNew(key, at)) return false;
  // What was typed on the page is never thrown away by this: the admin says when.
  if (typed) sayNewer('Not saved: this list changed while you were looking. What you typed is still here. Copy it first if you need it.', 'problem');
  else {
    toast('Not saved: this list changed while you were looking. Look at it again.', 'problem');
    if (S.todoNew) { S.todo = S.todoNew; S.todoNew = null; withoutU(); }
    renderTodo();
  }
  return true;
}
/** The window got wider or narrower: a list with something typed in it stays as it is drawn (a payment is drawn for the width: always again). */
const keepTyped = () => S.tab !== 'payments' && typedIn();
const NEW_LIST = { label: 'Show the New List', fn: () => readOn() };
/** The open messages with that button (2.126.1): they go when the list is drawn (renderTodo), or a tap on one would throw away what is typed after it. */
const NEWER = [];
function sayNewer(words, kind) { NEWER.push(toast(words, kind, { stay: true, act: NEW_LIST })); }
/** To do is read again after something was saved in the background: drawn again, but never over what was typed meanwhile. */
export const readBehind = () => loadTodo().then(() => { if (!$('todolist')) return; if (typedIn()) holdList(); else renderTodo(); }, () => {});
/** The boxes the admin typed in, chose from or put a file in (2.126.0). A box the page itself filled in is not one. */
const TYPED = new WeakSet();
for (const t of ['input', 'change']) document.addEventListener(t, (ev) => { if (ev.target && ev.target.matches) TYPED.add(ev.target); }, true);
/** Is there something the admin typed on this list that is not saved yet? Then the page is not drawn again by itself. Ticks and search boxes do not count. */
export function typedIn() {
  return [...document.querySelectorAll('#todolist input, #todolist textarea, #todolist select, #todopre input, #todopre textarea, #todopre select, #todopost input, #todopost textarea, #todopost select')].some((el) => {
    if (!TYPED.has(el) || /^(checkbox|radio|search)$/.test(el.type)) return false;
    if (el.type === 'file') return !!(el.files && el.files.length);
    if (el.tagName !== 'SELECT') return el.value.trim() !== el.defaultValue.trim();
    const all = [...el.options], first = all.find((o) => o.defaultSelected) || all[0]; return !!first && el.value !== first.value;
  });
}
/* ---------- Payments to Check (2.126.0, the owner's choice from drawings, 31 December 2026) ---------- */
/**
 * The first screen is the list, sorted (paycheck.js groupOf): Look Carefully, Slip Not Read Yet, Slip and App Agree, Seen in the Bank (with
 * its button) and For a Different Admin. On a phone a tap opens one payment, with the one before and after it; it opened as a fold in
 * the list before (2.39.0). On a laptop the list and the opened one are beside each other, as before. Nothing is read for a payment that
 * is only on the list: no picture, no slip and no history.
 */
export const ctxOf = (x) => ({ email: S.me.email, alone: aloneNow(), held: heldNow(x), kindAsk: kindAsk(x), nobody: nobodyNow(x), warns: histCount(x), hist: histNow(x), checking: checkingNow(x) });
/** Its history as the warnings use it. While it is asked again after a failure: what was known before it, if anything. */
function histNow(x) { const h = (S.hist || {})[x.no] || {}, d = h.data || null; return d && d.error && h.busy ? (d.before ? { warnings: d.before } : null) : d; }
const payGroups = () => sortPays(S.todo.payments, ctxOf);
/** The payment numbers in the order of the list. */
const payList = () => payGroups().flatMap((g) => g.rows.map((r) => r.x.no));
const placeOfNo = (no) => (S.todo.payments || []).findIndex((x) => x.no === no);
let listHtmlNow = ''; // the list as it was drawn last: drawn again only when it is different
function renderPays(box, post) {
  S.todo.payments = (S.todo.payments || []).filter((x) => !x.gone); // samePlaces
  // An amount that changed since it was drawn last: what was worked out for the old one is read again.
  for (const x of S.todo.payments) if (x.no in (S.payAmt || {}) && !sameAmount(S.payAmt[x.no], x.amount)) forgetHist(x.no);
  S.payAmt = Object.fromEntries(S.todo.payments.map((x) => [x.no, x.amount]));
  const list = S.todo.payments, one = !wide() && S.payOpen[0], groups = payGroups(), now = groups.flatMap((g) => g.rows.map((r) => r.x.no)), had = focusOn(box);
  // While a payment is open the order stays as the admin saw it; the list itself is always sorted anew.
  S.payOrder = one ? keepOrder(S.payOrder, now) : now;
  box.dataset.ready = '1'; box.classList.toggle('splitmode', wide() && !!list.length); listHtmlNow = '';
  document.querySelector('.pays').classList.toggle('one', !!one); // the thank-you card is under the payment, so the slide never moves
  const i = one ? placeOfNo(one) : -1, x = list[i], hist = !!x && S.payOpen[1] === 'history', head = $('payhead');
  const h = headHtml({ n: list.length, order: S.payOrder, no: one || '', hist, x }); if (head && head.innerHTML !== h) { const step = focusOn(head); head.innerHTML = h; step(head); }
  if (one) {
    if (!x) { box.innerHTML = goneHtml(one, nextAfter(S.payOrder, one, notMine)); return; }
    if (hist) { box.innerHTML = histSection(x, i, { page: true }); loadHist(x.no); return; }
    const details = box.querySelector(`.payone[data-no="${CSS.escape(x.no)}"] .pdet`), was = !!details && details.open;
    box.innerHTML = payCard(x, i); if (was) box.querySelector('.pdet').open = true;
    loadThumbs(); autoReadProofs(); loadHist(x.no); loadPayWarns(); watchPin(); had(box); return;
  }
  paintCopies(post);
  if (!list.length) { box.innerHTML = (S.todo.copies || []).length ? '' : emptyState('<b>Nothing Left to Check.</b> Every payment is checked. Siyabonga.'); return; }
  // 2.78.0: this admin's own payments wait for a different admin: one button to tell the others (waitfor.js).
  const waitBar = payWait();
  const rejBar = rejectBar('pay'); // 2.91.1: Reject several, under the list
  if (wide()) {
    const at = placeOfNo(S.payAt); if (at >= 0) { setSel(at); payOpened.add(S.payAt); } else keepSel(list); // "Open this payment", and links to one payment
    box.innerHTML = paySplit(list, groups) + waitBar + rejBar; wireRejectBar(box, 'pay'); seenWire(); loadPayWarns(); had(box);
    // Only shown: no slip, no reading and no history yet. After a decision the next one is only shown too, with the focus on its name (headFocus).
    if (payOpened.has((list[S.sel] || {}).no)) { loadThumbs(); autoReadProofs(); loadHist(list[S.sel].no); }
    return;
  }
  box.innerHTML = listHtmlNow = payListHtml(groups) + waitBar + rejBar;
  wireRejectBar(box, 'pay'); seenWire(); loadPayWarns(); had(box);
}
/** This admin's own payments that wait for a different admin. */
const payWait = () => waitCard(waitingMine(S.todo.payments, S.me.email, aloneNow()), 'Ask an Admin on WhatsApp');
/** The list in its parts; sel(row): on a laptop, how its row stands beside the opened one. */
function payListHtml(groups, sel = () => null) {
  // 2.25.0: who is checking a payment now, on its row.
  const chip = (p) => (checkingNow(p) ? `<span class="chip warn" data-chk="${esc(p.no)}">${esc(claimNow(p).chip)}</span>` : '');
  const unread = groups.some((g) => ['agree', 'bank'].includes(g.key) && g.rows.some((r) => histCount(r.x) === undefined));
  return listHtml(groups, { row: (r) => ({ chip: chip(r.x), sel: sel(r) }), bank: bankBar(groups), note: unread ? 'Their payment histories are not checked for warnings yet. Open a payment to see its own.' : '' });
}
/** "Confirm the N on the Statement", under Seen in the Bank; some of the N may stand under Look Carefully, so it says so. */
function bankBar(groups) {
  const on = seenToConfirm(), off = confirmOff(); if (!on.length) return ''; // 2.103.0: no button for an admin who confirms no payment now: the plain sentence
  const part = groups.find((g) => g.key === 'bank'), rest = on.filter((x) => !(part && part.rows.some((r) => r.x.no === x.no))).map((x) => x.no);
  const also = rest.length ? `<p>${part ? 'Also seen' : 'Seen'} on the bank statement: ${esc(rest.join(', '))}. Look at ${rest.length === 1 ? 'it' : 'them'} first.</p>` : '';
  return `<div class="onbankbar">${also}${off ? `<p class="msg infonote">${esc(off)}</p>` : `<button class="btn" type="button" id="seen-go">Confirm the ${on.length} on the Statement</button>`}</div>`;
}
/** What a button is about: its payment's number and the amount on it (a slide), its payment's number (the card around it, a row), or nothing. */
const aboutOf = (el) => { const c = el.closest('[data-no]'), d = c ? c.dataset : {}; return `${el.dataset.payno || d.no || ''} ${el.dataset.sw ? d.amt : ''}`; };
/**
 * What has the focus in box, to give it back after the box is drawn again: the same row, step or button of the SAME payment. Never the slide
 * or a button of another payment that came in its place, so a key that is held or pressed again decides nothing about the next one.
 */
function focusOn(box) {
  const f = document.activeElement, here = box && box.contains(f) && f !== box, about = here ? aboutOf(f) : '';
  const at = here ? ['payno', 'no', 'paystep', 'payhist', 'pay', 'sw', 'file'].filter((k) => f.dataset[k] != null).map((k) => `[data-${k}="${CSS.escape(f.dataset[k])}"]`)[0] || (f.id && '#' + CSS.escape(f.id)) || '' : '';
  return (b) => { const el = at && [...b.querySelectorAll(at)].find((e) => aboutOf(e) === about); if (el) el.focus({ preventScroll: true }); };
}
/** After a decision: the focus goes to the name of the payment that is there now (a laptop), or to the page's heading; never to its slide. */
function headFocus() { const h = document.querySelector('#paypane h2') || document.querySelector('#payhead h1'); if (h) h.focus({ preventScroll: true }); }
/** The payments that wait for a different admin and say nothing else: never opened by themselves after a decision. */
const notMine = (no) => payGroups().some((g) => g.key === 'other' && g.rows.some((r) => r.x.no === no));
/** The histories' warnings were read (todoitems.js loadPayWarns, paintHist): the list is sorted again when that changes it. */
export function countsShown() {
  const box = $('todolist'); if (!box || S.tab !== 'payments' || S.cur !== 'todo' || S.payOpen[0] && !wide() || busyIn(box) || drag) return;
  if (!wide()) { const g = payGroups(); if (listHtmlNow && listHtmlNow !== payListHtml(g) + payWait() + rejectBar('pay')) renderTodo(); return; }
  const was = box.querySelector('.slist'); if (!was) return;
  const t = document.createElement('div'); t.innerHTML = splitList(S.todo.payments, payGroups());
  if (t.innerHTML !== was.innerHTML) { was.innerHTML = t.innerHTML; seenWire(); }
}
/**
 * Another view of this page (app.js: a tap, the arrows, Back, the next one after a decision): the list ([]), one payment, or its history.
 * back: it opens as it was left (keepplace.js), with the focus on the payment that was open.
 */
export function payShow(open, { back: came = false, step = '' } = {}) {
  const from = S.payOpen[0]; S.payOpen = open; renderTodo(); viewHere();
  const row = !open.length && from && document.querySelector(`[data-payno="${CSS.escape(from)}"]`), door = came && open.length === 1 && from === open[0] && document.querySelector('[data-payhist]');
  const arrow = step && document.querySelector(`#payhead [aria-label="${CSS.escape(step)}"]:not([disabled])`); // the same arrow again
  const to = row || door || arrow || document.querySelector('#payhead h1'); if (to) to.focus({ preventScroll: true });
  if (row && !came) row.scrollIntoView({ block: 'center' });
}
/** Payments to Check > Payments Recorded Twice (2.32.0: was its own row, "Undo the robot's copies"), under the payments. */
function paintCopies(post) {
  const copies = S.todo.copies || [];
  if (!post || !full() || (!copies.length && !S.copyRes)) return;
  post.innerHTML = partHead('copies', 'Payments Recorded Twice', copies.length) + copiesHtml(copies);
  copiesWire(post);
}
/**
 * What waits for a yes in To do's own lists, for Approvals (approvals.js, which draws it since the one Approvals page; before, the pages
 * Needs your approval and Confirm with one tap were drawn here). i is its place in S.todo; a card's buttons go by its own number (2.126.0).
 *   fixes, cells: what needs a different full admin (adminnav.js TWO_ADMIN_FIXES, and cellphone numbers); mine: this admin asked for it,
 *     so it waits for another admin
 *   old, credits, extra: asked of a second admin before 2.34.0, now for any full admin, the one who asked included; payers: how many
 *     payers to check (2.36.0: with the "No check needed" card)
 */
export function approvalParts() {
  // 2.89.0: asksOther (adminnav.js): what this admin asked for waits for another admin, unless they confirm it alone now (state.js aloneNow).
  const t = S.todo, me = String(S.me.email || '').toLowerCase(), mine = (x, k) => asksOther(x, me, aloneNow(), k === 'fixes');
  const m = (S.extra && S.extra.more) || {}, w = S.waitMoney || {}, all = (list) => (list || []).map((x, i) => ({ x, i }));
  return { fixes: all(t.fixes).filter(({ x }) => fixTwo(x)).map((f) => ({ ...f, mine: mine(f.x, 'fixes') })), old: all(t.fixes).filter(({ x }) => !fixTwo(x)),
    cells: all(t.cells).map((c) => ({ ...c, mine: mine(c.x, 'cells') })), credits: all(t.credits), extra: all(m.extra), payers: payerWaiting(m),
    // 2.92.6: Claude's seen marks (two full admins on a confirmed payment; mine: this admin cannot take the next step, block says why)
    // and other money waiting (a different full admin; mine: this admin recorded it).
    seen: all(w.seen).map((s) => ({ ...s, mine: !!s.x.mine })), others: all(w.others).map((o) => ({ ...o, mine: !!o.x.mine })) };
}
/* ---------- Support requests in folds (2.20.2) ---------- */
/**
 * Paid and rejected requests, newest first, read when Support requests opens (not on every refresh, and never counted as waiting):
 * the last FINISHED_MAX, to look back on. A failed read only leaves the two groups out.
 */
const FINISHED_MAX = 30;
export async function loadFinished() {
  const q = query(collection(db, sp() + '/requests'), where('status', 'in', ['paid', 'rejected']), orderBy('receivedAt', 'desc'), limit(FINISHED_MAX));
  S.reqDone = await getDocs(q).then((r) => r.docs.map((d) => d.data()), () => S.reqDone || []);
}
/** What is open, kept while the admin stays on the site (this tab only). A private window may refuse: then nothing is remembered. */
const FOLDS_KEY = 'bp-support-folds';
function foldsNow() { try { return JSON.parse(sessionStorage.getItem(FOLDS_KEY) || '{}') || {}; } catch { return {}; } }
/** 2.56.1: open one request's row (and the Approved fold) before its list is drawn. */
export function openFold(no) { foldSave('g:approved', true); foldSave('r:' + no, true); }
function foldSave(k, open) { try { const f = foldsNow(); f[k] = open; sessionStorage.setItem(FOLDS_KEY, JSON.stringify(f)); } catch { /* not remembered */ } }
export const isOpen = (k, dflt) => { const v = foldsNow()[k]; return typeof v === 'boolean' ? v : dflt; };
/** The status label on a closed row: the app's words, coloured like the rest of the site (a name hold is the red label). */
const PILL = { hold: '<span class="pill">Names do not match</span>', pending: '<span class="chip warn">Pending</span>', disputed: '<span class="chip bad">Disputed</span>', approved: '<span class="chip info">Approved</span>', paid: '<span class="chip ok">Paid</span>', rejected: '<span class="chip bad">Rejected</span>' };
/** The groups on each page (2.32.0): Support requests has the ones to check; Families to pay (Money) the approved and finished. */
const TO_CHECK = ['paid', 'rejected', 'approved'];
const TO_PAY = ['approved', 'paid', 'rejected'];
/**
 * Support requests (2.20.2, the owner: "the list gets long"): a fold for each group (Names do not match, Pending, Disputed, adminnav.js
 * requestGroups) with its count, and in it one short row per request: the number, the person who passed away, the member's BP
 * number and the status. A row opens to the full card, which works as before. The groups with work open at first, the rows
 * closed; what the admin opens or closes is remembered (foldsNow). 2.32.0: the approved, paid and rejected requests are on
 * Families to pay (toPayHtml); a status the app does not know yet stays here, so a request is never hidden.
 */
function supportHtml(list, showEmpty = true) {
  const groups = requestGroups(list).filter((g) => !TO_CHECK.includes(g.key));
  if (!groups.length) return showEmpty ? empty() : '';
  return groups.map((g) => groupHtml(g, list.length)).join('');
}
/** Families to pay (2.32.0): the approved requests, then the last paid and rejected ones, closed (loadFinished). */
function toPayHtml(list) {
  const open = new Set(list.map((x) => x.no));
  const done = (S.reqDone || []).filter((x) => x && !open.has(x.no));
  const groups = requestGroups(list.concat(done)).filter((g) => TO_PAY.includes(g.key));
  const approved = groups.some((g) => g.key === 'approved');
  // Paying a family more than the bank has shown waits for a different full admin: its card is here, with the family (Approvals has a door).
  const over = full() ? approvalParts().fixes.filter((f) => isFamilyFix(f.x)) : [];
  return (over.length ? partHead('famfix', 'Paying more than the bank shows', over.length) + over.map((f) => fixCard(f.x, f.i)).join('') : '') + (approved || over.length ? '' : empty('No family is waiting to be paid.')) + groups.map((g) => groupHtml(g, list.length, done.length)).join('');
}
/** One fold of requests; a row whose place is past the open list (n) is a finished request, drawn read-only. */
function groupHtml(g, n, nDone = 0) {
  const row = ({ x, i }) => {
    const k = 'r:' + x.no, card = i < n ? reqCard(x, i) : doneReqCard(x);
    return `<details class="acc req" data-fold="${esc(k)}"${isOpen(k, false) ? ' open' : ''}><summary><span class="srq"><span class="srqh"><b>${esc(x.no)}</b> · ${esc(nameCase(x.person))}</span>
      <small class="srqs">${x.holdClash && ['pending', 'disputed'].includes(x.status) ? '<span class="pill">Support was on hold</span> ' : ''}${(g.key === 'approved' && i < n && stagePill(x)) || PILL[g.key] || `<span class="chip">${esc(g.label)}</span>`} <span>${esc(x.bp)}</span></small></span></summary>${card}</details>`;
  };
  const k = 'g:' + g.key;
  return `<details class="acc grp" data-fold="${esc(k)}"${isOpen(k, g.open) ? ' open' : ''}><summary><span>${esc(g.label)} <span class="accn">· ${g.items.length}</span></span></summary>
      ${g.key === 'paid' || g.key === 'rejected' ? `<p class="muted accnote">Finished${nDone >= FINISHED_MAX ? `: the last ${FINISHED_MAX} paid or rejected` : ''}. Nothing to do here.</p>` : ''}${g.items.map(row).join('')}</details>`;
}
/**
 * 2.56.1 (item 1 of the admin review): on Families to pay, each approved request says where it stands, closed: "Fill in", "Waiting for
 * 2 approvals (1 of 2): you", "Ready to pay", "Add the bank's proof" (adminux.js payoutStage). Full admins only (the money).
 */
function stagePill(x) {
  if (!full()) return '';
  let st = null;
  try { st = payoutStage(x, approvers(), { email: String(S.me.email || '').toLowerCase() }, { line: waitsInLine(x), canFill: !x.payout && canFillNow(x) }); } catch (e) { return ''; }
  return st ? `<span class="chip ${st.me ? 'warn' : 'info'}">${esc(st.text)}</span>` : '';
}
/** Remember each fold the admin opens or closes. */
export function wireFolds(box) { box.querySelectorAll('details[data-fold]').forEach((d) => { d.addEventListener('toggle', () => foldSave(d.dataset.fold, d.open)); }); }
/** At the end of each list: a button to the next list with something waiting (this replaces the row of tabs). */
export function paintNext() {
  const box = $('todonext'); if (!box) return;
  const rows = rowsNow(), next = nextList(rows, S.tab), r = rows.find((x) => x.key === next);
  box.innerHTML = r ? `<button class="btn alt" type="button" data-go="todo" data-tab="${r.key}">Next: ${esc(r.label)} (${r.n})${icon('chev', 'i ich')}</button>`
    : isOther(S.tab) ? '<p class="muted">Nothing else is waiting.</p><button class="btn alt" type="button" data-go="more" data-backto="1">Back to More</button>'
      : `<p class="muted">Nothing else is waiting.</p><button class="btn alt" type="button" data-go="todo" data-backto="1">Back to To do</button>`;
}
/**
 * Possible doubles (2.10.0): one list in three parts. Money recorded twice (full admins), people on two family lists (every
 * admin; was "Listed twice" in More) and main members who may be the same person (full admins; was a warning on Home).
 */
function doublesHtml() {
  const a = (S.extra && S.extra.alerts) || {}, d = (S.extra && S.extra.dups) || { pairs: [], total: 0 }, twice = d.twice || [];
  const money = S.todo.doubles || [], same = full() ? a.same || [] : [];
  const head = (t, n) => `<h2 class="sec">${esc(t)} <small>${n}</small></h2>`;
  const parts = [];
  if (full() && (money.length || (S.dblDone || []).length)) parts.push(head('Money recorded twice', money.length) + dblList(money) + rejectBar('dbl'));
  if (twice.length) parts.push(head('Listed twice on one family list', twice.length) + twiceHtml(twice));
  if (d.pairs.length) parts.push(head('People on two family lists', d.total || d.pairs.length) + listedHtml(d));
  if (same.length) parts.push(head('Possible same person', same.length) + sameHtml(same));
  return parts.join('') || empty('No possible doubles right now.');
}
/** Waiting payments the bank statement shows arrived, that this admin may confirm (not cash they recorded themselves). Payments
 * Claude matched are left out: a person opens each of those (2.72.3: unless a full admin already confirmed Claude's mark). */
function seenToConfirm() {
  const me = String(S.me.email || '').toLowerCase();
  return (S.todo.payments || []).filter((x) => x.seenOnStatement && (!x.seenOnStatement.robot || !!(x.seenOnStatement.ok && x.seenOnStatement.ok.by)) && !amountStop(x) && String(x.recordedBy || '').toLowerCase() !== me);
}
function seenWire() { const b = $('seen-go'); if (b) b.onclick = confirmSeen; }
/** "Confirm the N on the statement": the statement decides. One by one on the server, with the usual 5-second undo first. */
async function confirmSeen() {
  if ($('ask')) return; // a key that is held: one question at a time
  let items = seenToConfirm(); if (!items.length || confirmOff()) return;
  // 2.104.0: each needs its bank line: the one the statement check found goes with it; one without is left for its own card.
  const asked = {};
  try { for (let i = 0; i < items.length; i += LINES_ONCE) Object.assign(asked, ((await run('adminPayHistory', { nos: items.slice(i, i + LINES_ONCE).map((x) => x.no), lines: true }, 'Reading the bank lines…')) || {}).lines); } catch (e) { return toast(e); }
  // 2.126.0: the payments as they are now, each found by its number; the question names the amount of each, and only that amount is confirmed.
  const could = new Set(items.map((x) => x.no)); items = seenToConfirm().filter((x) => could.has(x.no));
  const plan = seenPlan(items, asked), more = new Map(plan.go.map((g) => [g.x.no, { ...g.more, sawAmount: Number(g.x.amount) }]));
  items = plan.go.map((g) => g.x);
  if (!items.length) return toast(plan.left.length ? leftWords(plan.left) : 'Nothing was confirmed: these payments are not waiting any more.', 'hint', { stay: true });
  if (!(await askSure(`Confirm ${items.length} ${items.length === 1 ? 'payment' : 'payments'} that the bank statement shows: ${items.map((x) => `${x.no} (${R(x.amount)})`).join(', ')}?${plan.words ? ` ${plan.words}` : ''}`, `Confirm ${items.length}`))) return;
  const stop = changedSince(items, seenToConfirm()); if (stop) { toast(`${stop} Nothing was confirmed.`, 'problem', { stay: true }); if ($('todolist')) renderTodo(); return; }
  items = items.map((x) => payNow(x.no));
  S.todo.payments = S.todo.payments.filter((x) => !more.has(x.no)); if ($('todolist')) renderTodo(); updateTitle();
  if (S.cur === 'todo' && S.tab === 'payments') headFocus();
  queueUndo(`Confirming ${items.length} ${items.length === 1 ? 'payment' : 'payments'}`,
    async () => {
      let ok = 0; const bad = [];
      for (const x of items) {
        try { const r = await run('adminDecidePayment', { no: x.no, decision: 'confirmed', ...more.get(x.no) }, false); ok += 1; if (r && r.thanks) addThanks(r.thanks); } catch (e) { bad.push(`${x.no}: ${e.message}`); }
      }
      if (!bad.length) toast(`${ok} confirmed`, 'done');
      else { failNote(bad, `${ok} confirmed, ${bad.length} not done`); readOn(); }
    },
    () => { putBack(items); if ($('todolist')) renderTodo(); updateTitle(); }, undefined, items.map((x) => x.no));
}
/** The payments of a question, asked again when it was answered: '' while each still waits with the amount it had, else which one changed. rows: { no, amount }. */
export function changedSince(rows, now) {
  const by = new Map((now || []).map((x) => [x.no, x])), gone = rows.filter((r) => !by.has(r.no)), other = rows.find((r) => by.has(r.no) && !sameAmount(r.amount, by.get(r.no).amount));
  return other ? changedWords(other.no, by.get(other.no).amount) : gone.length ? `${gone.map((r) => r.no).join(', ')} changed or ${gone.length === 1 ? 'is' : 'are'} not waiting any more. Look at the list again.` : '';
}
/** Undo: payments back on the list, each once (the list may have been read again meanwhile, with them on it). at: the place of a single one. */
function putBack(items, at = -1) {
  const nos = new Set(items.map((x) => x.no)), rest = (S.todo.payments || []).filter((p) => !nos.has(p.no)), i = at < 0 ? rest.length : Math.min(at, rest.length);
  S.todo.payments = [...rest.slice(0, i), ...items, ...rest.slice(i)];
}
/** The list was read again: what waits for its 5 seconds to undo is not on it. */
const withoutU = () => { if (U && U.nos.length && S.todo) S.todo.payments = (S.todo.payments || []).filter((x) => !U.nos.includes(x.no)); };
/* ---------- payments on a laptop: the list on the left, the chosen payment on the right, keys C and R ---------- */
const WIDE = typeof matchMedia === 'function' ? matchMedia('(min-width: 900px)') : null;
const wide = () => !!(WIDE && WIDE.matches);
if (WIDE && WIDE.addEventListener) WIDE.addEventListener('change', () => { if (S.cur === 'todo' && $('todolist') && !keepTyped()) { S.payAt = (S.payOpen || [])[0] || ''; renderTodo(); S.payAt = ''; } });
// 2.98.0: with or without the opened one beside the list (1100 px).
onPanes(() => { if (S.cur === 'inbox' && S.apPaint) S.apPaint(true); else if (S.cur === 'todo' && $('todolist')) { if (!keepTyped()) renderTodo(); } else if (S.cur === 'todo' && $('todorows')) paintRows(); });
S.sel = 0; S.payOpen = []; S.payOrder = []; // payOpen: on a phone, what is open ([], [no] or [no, 'history']); payOrder: the numbers as the list shows them
/**
 * 2.98.0: the payments this admin opened on this visit (a tap on its row, "Open This Payment", the arrow keys, C or R). The first one on the
 * right is only shown (wide.js paneRow): before, it was claimed for this admin and its slip was read (and logged as opened) by itself.
 */
const payOpened = new Set();
/**
 * 2.126.0: the payment beside the list stays the same one when the list is read again, wherever it stands now (selNo: as it was drawn;
 * '' when the admin or a decision chose another). When it is gone, the one in its place is only shown, never open with its slide.
 */
let selNo = '';
const setSel = (i) => { S.sel = i; selNo = ''; };
function keepSel(list) {
  if (!selNo) return;
  const at = placeOfNo(selNo); if (at >= 0) { S.sel = at; return; }
  if (payOpened.has(selNo)) toast(`${selNo} is not waiting any more.`, 'hint');
  payOpened.delete((list[Math.max(0, Math.min(S.sel, list.length - 1))] || {}).no);
}
function paySplit(list, groups) {
  S.sel = Math.max(0, Math.min(S.sel, list.length - 1));
  const x = list[S.sel], mine = paneRow(list.map((p) => p.no), x.no, payOpened).opened;
  if (mine) claimPay(x); else if (claimPay.last) { releaseClaim(claimPay.last); claimPay.last = ''; }
  S.payNo = selNo = x.no;
  const card = mine ? payCard(x, S.sel, { aside: true }) + histSection(x, S.sel) : shownPayHtml(x, S.sel, checkingNow(x) ? `<p><span class="chip warn" data-chk="${esc(x.no)}">${esc(claimNow(x).chip)}</span></p>` : '');
  return `<div class="split"><div class="slist" data-scrolls="payments" role="group" aria-label="Payments to Check">${splitList(list, groups)}</div>
    ${paneHtml('paypane', `${card}<p class="muted keys">Keys: <kbd>Enter</kbd> open, <kbd>C</kbd> confirm, <kbd>R</kbd> reject, <kbd>Z</kbd> undo, <kbd aria-label="Up arrow">${icon('up')}</kbd> <kbd aria-label="Down arrow">${icon('down')}</kbd> another payment</p>`)}</div>`;
}
/** The list beside the opened one: the same parts and rows as on a phone. */
function splitList(list, groups) {
  const mine = payOpened.has((list[S.sel] || {}).no);
  return payListHtml(groups, (r) => ({ cur: r.i === S.sel, cls: r.i === S.sel ? ` on${mine ? '' : ' shown'}` : '' }));
}
/**
 * One admin, one decision (2.6.0): showing a payment on the right claims it (the server refuses everyone else's Confirm or Reject
 * meanwhile, and since 2.25.0 the heartbeat keeps it while it is on screen); moving to another payment gives the last one back.
 * 2.27.2: a payment this admin cannot confirm (confirmBlocked, for example the owner on one Claude recorded for them) is not claimed
 * by showing it, so the other admins can confirm it. Rejecting it still claims it first (decidePay).
 */
function claimPay(x) {
  if (!x || claimPay.last === x.no) return;
  releaseClaim(claimPay.last); claimPay.last = x.no;
  if (!confirmBlocked(x)) claimFor(x);
}
const mineNow = (x) => ((S.mine || {})[x.no] || 0) > Date.now();
/**
 * On a phone there is no "shown on the right": touching a payment's card to decide it (the proof, Read the proof, Reject or the
 * slide) claims it, so an admin who confirms without opening the proof still holds it first. 2.27.2: touching a payment this admin
 * cannot confirm does not claim it; rejecting it does (reject: true).
 */
export function phoneClaim(x, reject = false) {
  if (!x || S.cur !== 'todo' || S.tab !== 'payments' || wide() || (S.payOpen || [])[0] !== x.no) return; // 2.126.0: the payment that is open
  // 2.25.0: one payment at a time. Touching another one gives the last one back (as moving on a laptop does).
  if (beating() && beating() !== x.no) releaseClaim(beating());
  if (!reject && confirmBlocked(x)) return;
  if (mineNow(x)) beatStart(x.no); // still this admin's (for example after Undo): the heartbeat goes on
  else if (!checkingNow(x)) claimFor(x);
}
/**
 * The payment was closed (2.25.0): the admin left Payments to Check, went back to the list or to another payment (2.126.0), or the payment is
 * no longer on the list. Its claim is given back at once and the heartbeat stops. Called after every page change (shell.js view) and after each refresh of the list.
 */
export function claimCheck() {
  const no = beating(); if (!no) return;
  const open = S.cur === 'todo' && S.tab === 'payments' && (S.todo.payments || []).some((p) => p.no === no) && (wide() ? claimPay.last === no : (S.payOpen || [])[0] === no);
  if (open) return;
  releaseClaim(no);
  if (claimPay.last === no) claimPay.last = '';
}
document.addEventListener('pointerdown', (ev) => {
  const c = ev.target.closest && ev.target.closest('.card.pay[data-no]');
  if (c && !wide()) phoneClaim(payNow(c.dataset.no));
}, true);
/** no: the row's own payment, wherever it stands now. */
export function selPay(i, no = '') {
  if (no) { i = placeOfNo(no); if (i < 0) return payGone(no); }
  const n = S.todo.payments.length; if (!n) return;
  setSel(Math.max(0, Math.min(i, n - 1))); payOpened.add(S.todo.payments[S.sel].no); renderTodo(); showPane($('paypane'));
  const r = document.querySelector('.srow.on'); if (r) r.scrollIntoView({ block: 'nearest' });
}
/** The payment above (-1) or below (1) the chosen one, as the sorted list shows them (2.126.0). */
function stepPay(by) { const o = S.payOrder, at = o.indexOf((S.todo.payments[S.sel] || {}).no), i = placeOfNo(o[Math.max(0, Math.min(o.length - 1, at + by))]); if (i >= 0) selPay(i); }
document.addEventListener('keydown', (ev) => {
  if (S.cur !== 'todo' || S.tab !== 'payments' || !wide() || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.target.closest && ev.target.closest('input, textarea, select, [contenteditable], #ask, #lb')) return;
  if (document.querySelector('#ask, #lb')) return;
  const k = ev.key.toLowerCase();
  if (k === 'arrowdown' || k === 'j') { ev.preventDefault(); stepPay(1); }
  else if (k === 'arrowup' || k === 'k') { ev.preventDefault(); stepPay(-1); }
  // 2.98.0: Enter opens the one that is only shown, when no button or link has the focus.
  else if (k === 'enter' && !ev.repeat && !ev.target.closest('button, a, summary, .swipe') && !payOpened.has((S.todo.payments[S.sel] || {}).no)) { ev.preventDefault(); selPay(S.sel); }
});
/** Waiting family changes, grouped by member; a group of two or more gets one "Approve all N" swipe. */
function appGroups(list) {
  const order = [], by = {};
  list.forEach((x, i) => { if (!by[x.bp]) { by[x.bp] = []; order.push(x.bp); } by[x.bp].push(i); });
  return order.map((bp) => {
    const idx = by[bp], first = list[idx[0]];
    // 2.56.1: no "Approve all" when one of them would make the list too long (each card says so).
    const head = idx.length > 1 && !idx.some((i) => tooManyAfter(listAfter(list[i], i)))? `<div class="card appall"><h2 style="margin-top:0">${esc(bp)} · ${esc(first.member)}</h2><p class="muted">${idx.length} changes are waiting for this member.</p>${swipe('appall', 0, bp, 'Approve all ' + idx.length)}</div>` : '';
    return head + idx.map((i) => appCard(list[i], i)).join('');
  }).join('');
}
/* ---------- swipe to confirm, and 5 seconds to undo ---------- */
/** of: { no, amt }: the payment's number and the amount on the slide (or a family change's id): what it confirms, wherever it stands in the list. */
export function swipe(kind, i, val, label, of = {}) {
  return `<div class="swipe" role="button" tabindex="0" aria-label="${esc(label)}. Or press Enter." data-sw="${kind}" data-i="${i}" data-v="${esc(val)}"${of.no ? ` data-no="${esc(of.no)}"` : ''}${of.amt != null ? ` data-amt="${esc(of.amt)}"` : ''}><span class="swt">${esc(label)}</span><span class="swk" aria-hidden="true">${icon('chev')}</span></div>`;
}
function swipeDone(el) {
  if (el.dataset.sw === 'pay') return decidePay(el.dataset.no, el.dataset.v, el.dataset.amt);
  if (el.dataset.sw === 'appall') return listMoved('appall', el.dataset.v) ? undefined : decideAppGroup(el.dataset.v);
  const i = el.dataset.no ? S.todo.approvals.findIndex((a) => a.id === el.dataset.no) : Number(el.dataset.i);
  if (i < 0) { toast(goneWords('this change'), 'problem'); return renderTodo(); } // decided by another admin while it was being slid
  return decideApp(i, el.dataset.v === '1');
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
// One press, one decision: a key that is held (ev.repeat) never confirms, also when another slide came in its place; nor under an open question.
document.addEventListener('keydown', (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.classList && ev.target.classList.contains('swipe')) { ev.preventDefault(); if (!ev.repeat && !$('ask')) swipeDone(ev.target); } });

let U = null;
/** msg and sub are shown while nothing is saved yet: they say what is about to happen ("Confirming P-0012"), never that it is done. nos: the payments it is about. */
function queueUndo(msg, commit, undo, sub, nos = []) {
  flushUndo();
  U = { msg, commit, undo, nos, t: setTimeout(flushUndo, 5000) };
  undoPop(msg, sub);
}
// The payment card itself says "You changed the amount, so a different admin must confirm this payment." (todoitems.js): when
// To do is on screen (it loads again and shows the card), the same words are not shown again.
const ON_CARD = /You changed the amount, so a different admin must confirm/i;
/**
 * A failed action stays on screen until closed, so nobody thinks it worked when the item comes back. The two-admin rule ("a different
 * admin must confirm") is not a failure: it is how the app works, so it is a calm hint, never red. Only real problems say "Not saved".
 * e: the error of one action, with head, what it was ("Confirming P-0012"), or the lines of several confirmed at once, with head, how many went through and how many did not.
 */
function failNote(e, head = '', nos = []) {
  const act = nos.length === 1 && openAct(nos[0]);
  if (!Array.isArray(e)) {
    if ($('todolist') && ON_CARD.test(e.message)) return;
    if (e.network || TWO_ADMIN.test(e.message) || /^Something went wrong/.test(e.message)) return toast(e, 'problem', { about: head, act });
    return toast(`Not saved\n${e.message}`, 'problem', { act });
  }
  const parts = e.filter((p) => !($('todolist') && ON_CARD.test(p)));
  if (!parts.length) return toast(head, 'hint');
  const calm = parts.every((p) => TWO_ADMIN.test(p));
  toast(`${head}\n${parts.join(' · ')}`, calm ? 'hint' : 'problem', { stay: true });
}
export function flushUndo() {
  if (!U) return; const u = U; U = null; clearTimeout(u.t); dropPop('undo');
  S.inflight = Promise.resolve(u.commit()).catch((e) => {
    const card = failNote(e, u.msg, u.nos);
    // Read again: when another admin dealt with it meanwhile, there is nothing to open any more.
    if ($('todolist')) paysAgain().then(() => { if (card && u.nos.length === 1 && !payNow(u.nos[0])) dropAct(card); });
  });
}
/** "Open P-0454" on a message about a payment that is not the one on the screen (2.126.0): the page moved on to the next one before the save was refused. */
const openAct = (no) => ({ label: `Open ${no}`, fn: () => {
  if (S.cur !== 'todo' || S.tab !== 'payments' || !$('todolist')) return openPayment(no);
  if (!payNow(no)) { toast(`${no} is not waiting any more.`, 'hint'); return renderTodo(); }
  return wide() ? selPay(0, no) : openPayment(no);
} });
/**
 * To do is read again after a save (or one that failed): the open list as it is, with the same payment open. 2.126.0: while another decision
 * still has its 5 seconds to undo, the list is only read and drawn again: opening the page anew would save that one at once.
 */
const paysAgain = () => (U ? readOn() : todoView(S.tab, '', S.payOpen));
/** The lists read and drawn again where they are. Never awaited in what queueUndo commits: loadTodo waits for that commit to end first (S.inflight). */
const readOn = () => loadTodo().then(() => { withoutU(); if ($('todolist')) renderTodo(); updateTitle(); }, (e) => toast(e));
/** After a payment on this page was changed (its amount, its proof, Claude's bank match): read again, only while this page is still open. */
export const payChanged = () => (S.cur === 'todo' && S.tab === 'payments' ? todoView('payments', '', S.payOpen) : loadTodo().then(updateTitle));
export function doUndo() {
  if (!U) return; const u = U; U = null; clearTimeout(u.t); dropPop('undo');
  u.undo(); sayOnly('Undone. Nothing was saved.');
}
/**
 * Confirm (d 'confirmed') or reject one payment: by its number (no) and the amount that stood on the slide, the card or the button (amt),
 * never by a place in the list. It is looked up now and again after every question: gone, or with another amount, nothing is decided and
 * the page says why (payAsSeen); the server compares the amount once more in the save itself (sawAmount).
 */
export async function decidePay(no, d, amt) {
  if ($('ask')) return; // a question is open already
  let x = payAsSeen(no, amt); if (!x) return;
  if (d === 'confirmed' && confirmOff()) { toast(confirmOff(), 'hint'); if ($('todolist')) renderTodo(); return; } // 2.103.0: the key C too
  if (d === 'confirmed' && histWaits(x)) return;
  if (d === 'confirmed' && newNote(x)) { toast(`There is a new note on ${no}. Look at it first.`, 'problem'); if ($('todolist')) renderTodo(); return; }
  // 2.48.0: the slip shows another amount: say why it is right, or stop and correct it.
  if (d === 'confirmed' && !checkingNow(x)) {
    const amountWhy = await askAmount(x);
    if (amountWhy == null) { if ($('todolist')) renderTodo(); return; } // the slider goes back
    const line = await askBank(x); // 2.104.0: its bank line, or why there is none
    if (line == null) { if ($('todolist')) renderTodo(); return; }
    x = payAsSeen(no, amt); if (!x) return;
    return sendPay(x, d, { ...(amountWhy ? { amountWhy } : {}), ...line });
  }
  // 2.55.6: the reason the member reads, and a note for the admins if they like.
  if (d === 'rejected' && !checkingNow(x)) {
    const got = await askReject(no);
    if (!got) { if ($('todolist')) renderTodo(); return; }
    // 2.93.0: "I recorded this by mistake" in the same box: withdrawn (the server's own rules), not rejected.
    const one = !wide(), order = S.payOrder.slice();
    if (got.withdraw) return withdrawSend(x, got.withdraw, got.sameAs).then(() => loadTodo()).then(() => { withoutU(); if (one && S.payOpen[0] === no && placeOfNo(no) < 0) payNext(nextAfter(order, no, notMine)); else if ($('todolist')) renderTodo(); });
    x = payAsSeen(no, amt); if (!x) return;
    return sendPay(x, d, got);
  }
  return sendPay(x, d);
}
/** On a phone, after a payment was dealt with: the next one opens in its place; with none left for this admin, the list, which says so. */
const payNext = (no) => (no ? payHere([no]) : payEnd());
/** x: the payment as payAsSeen gave it. more: { amountWhy, lineKey, noLineWhy } when confirming, { memberWhy, note, sameAs } when rejecting. */
function sendPay(x, d, more = {}) {
  const i = placeOfNo(x.no), sawAmount = Number(x.amount);
  // Another admin holds it: the server would refuse, so say so now and keep the card.
  if (checkingNow(x)) { toast(`${x.checking.by} is checking ${x.no}. Pick a different one.`, 'hint'); if ($('todolist')) renderTodo(); return; }
  phoneClaim(x, d === 'rejected');
  // 2.27.2: on a laptop a payment this admin cannot confirm was not claimed when shown; rejecting it claims it first.
  if (wide() && d === 'rejected' && confirmBlocked(x) && !mineNow(x)) claimFor(x);
  if (beating() === x.no) beatStop(); // decided: nothing more to say "still checking" about
  // 2.126.0: the next one is the next of the sorted list: on a laptop it is shown beside it.
  const one = $('todolist') && !wide() && S.payOpen[0] === x.no, order = S.payOrder.slice(), to = nextAfter(order, x.no, notMine);
  S.todo.payments = S.todo.payments.filter((p) => p.no !== x.no);
  if (wide()) setSel(Math.max(0, placeOfNo(order[order.indexOf(x.no) + 1] || order[order.length - 2])));
  if (one) payNext(to); else if ($('todolist')) { renderTodo(); headFocus(); }
  updateTitle();
  const what = `${R(x.amount)}${x.member ? `, ${x.member}` : ''}`;
  queueUndo(`${d === 'confirmed' ? 'Confirming' : 'Rejecting'} ${x.no}`,
    () => (d === 'confirmed' ? confirmNow(x, { sawAmount, ...more }) : run('adminDecidePayment', { no: x.no, decision: d, sawAmount, ...more }, false)).then((r) => { toast(`${r.already ? 'Already saved: ' : ''}${x.no} ${d === 'confirmed' ? 'confirmed' : 'rejected'}\n${what}`, 'done'); if (r.thanks) addThanks(r.thanks); }),
    () => {
      putBack([x], i); S.payOrder = keepOrder(order, S.todo.payments.map((p) => p.no)); if (wide()) setSel(placeOfNo(x.no));
      // On a phone the payment is open again, unless the admin is on the list now: its row is back there.
      if (one && $('todolist') && S.payOpen[0] && !wide()) payHere([x.no]); else if ($('todolist')) renderTodo();
      updateTitle();
    }, `${what}. Not saved yet.`, [x.no]);
}
/**
 * Approve or reject one family change, with 5 seconds to undo. 2.56.1 (item 9 of the admin review): Reject asks why first (a short
 * list, or type it); the reason is kept on the change and in the log, and the admin who keyed it in sees it on To do.
 */
export async function decideApp(i, ok) {
  let x = S.todo.approvals[i]; if (!x) return;
  let reason = '';
  if (!ok) {
    if ($('ask')) return;
    reason = await askText(`Reject this change for ${x.bp}?`, { label: 'Why? (kept in the log; the admin who keyed it in sees it)', reasons: 'rejectFamily', ok: 'Reject', danger: true });
    if (reason == null) { if ($('todolist')) renderTodo(); return; } // the slider goes back
    i = S.todo.approvals.findIndex((a) => a.id === x.id);
    if (i < 0) { toast(goneWords(`the change for ${x.bp}`), 'problem'); if ($('todolist')) renderTodo(); return; }
    x = S.todo.approvals[i];
  }
  S.todo.approvals.splice(i, 1); renderTodo(); updateTitle();
  queueUndo(`${ok ? 'Approving' : 'Rejecting'} the change for ${x.bp}`,
    // A merge (2.19.0) also ends a pair in Possible doubles: read that list again next time.
    () => run('adminDecideApproval', { id: x.id, approve: ok, ...(ok ? {} : { reason }) }, false).then((r) => { toast(`Change for ${x.bp} ${ok ? 'approved' : 'rejected'}`, 'done'); if (x.kind === 'merge' && S.extra) S.extra.at = 0; return r; }),
    () => { S.todo.approvals.splice(i, 0, x); renderTodo(); updateTitle(); });
}

/** Approve every waiting change for one member at once (up to 30), with the same 5-second undo for the whole batch. */
function decideAppGroup(bp) {
  const before = S.todo.approvals.slice(), items = before.filter((x) => x.bp === bp).slice(0, 30); if (!items.length) return;
  S.todo.approvals = before.filter((x) => !items.includes(x)); renderTodo(); updateTitle();
  queueUndo(`Approving ${items.length} ${items.length === 1 ? 'change' : 'changes'} for ${bp}`,
    async () => {
      const r = await run('adminDecideApproval', { ids: items.map((x) => x.id), approve: true }, false);
      const res = r.results || [], other = res.filter((x) => !x.ok && /different admin/.test(x.reason || '')).length, bad = res.filter((x) => !x.ok && !/different admin/.test(x.reason || ''));
      const n = r.done == null ? items.length : r.done, head = `${n} approved${bad.length ? `, ${bad.length} not done` : ''}`, more = other ? `${other} ${other === 1 ? 'needs' : 'need'} a different admin.` : '';
      if (bad.length) toast(`${head}\n${[bad[0].reason, more].filter(Boolean).join(' ')}`, 'problem');
      else toast(`${head}${more ? `\n${more}` : ''}`, n ? 'done' : 'hint');
      if (r.skipped) readOn();
    },
    () => { S.todo.approvals = before; renderTodo(); updateTitle(); });
}

/* ---------- live counts, tab title, dark-mode-safe charts ---------- */
export const openCodes = () => S.todo.codes.filter((c) => !c.sent);
/** Everything waiting on To do: the same sum as its rows (the To do button's number and the tab title). */
export const todoCount = () => (S.me ? waitingCount(mainRows(rowsNow())) : 0);
/** 2.35.0: everything waiting in Confirm with one tap (2.106.0: a part of Approvals), so a new one is noticed too. */
const otherCount = () => (S.me ? waitingCount(otherRows(rowsNow())) : 0);
export function updateTitle() { const n = todoCount(); document.title = (n ? `(${n}) ` : '') + (S.name || 'Admin') + ' · Admin'; paintNavBadge(); }
/**
 * Every 30 seconds while To do is open. Every other time (once a minute, as before) the whole of To do is read again (2.63.1: the
 * possible doubles, the heaviest read, at most every 5 minutes; anything an admin saves reads them again at once). In between
 * (2.25.0), only when another admin holds a payment on the list, just the payments to check are read again (one small read), so
 * "checking now (active 20 s ago)", "has not been active for 2 min" and the chip going away when it is free stay right.
 */
/** Is the admin in the middle of something in the list? 2.98.0: the opened one's own frame having the focus is not that. */
const busyIn = (box) => { const f = document.activeElement; return !!box && box.contains(f) && !f.matches('.sdetail, #pay-open, h2'); };
let tick = 0;
setInterval(async () => {
  // 2.56.1: never while a sheet is open (its answer is for the item as it was shown).
  if (!S.me || document.hidden || U || drag || S.cur !== 'todo' || $('ask')) return;
  tick += 1;
  try {
    // 2.126.0: also drawn again when what an admin sees of a payment is another now: its amount, a note, a warning (paycheck.js seenMark).
    const seenNow = () => (S.tab === 'payments' ? (S.todo.payments || []).map(seenMark).join() : ''), marksNow = () => seenNow() + checkingMarks();
    const before = todoCount() + otherCount(), marks = marksNow(), seen = seenNow(), was = S.todo.payments;
    if (tick % 2) {
      if (S.tab !== 'payments' || !(S.todo.payments || []).some(checkingNow)) return;
      await loadClaims();
    } else await loadTodo({ poll: true }); // 2.63.1: the possible doubles at most every 5 minutes here (shell.js loadDoubles)
    withoutU(); // decided while it was being read
    // 2.126.0: not drawn again while the admin types or stands on a button of the page, nor when a slide, an undo or a question began while
    // the list was on its way: each button still means the payment it was drawn for. Another list keeps what it was drawn from.
    // 2.126.0: nor while something typed is not saved yet, wherever the cursor is (before, it was emptied).
    const inIt = !!(drag || U || $('ask')) || busyIn($('todolist')), typed = typedIn(), busyNow = inIt || typed;
    if (busyNow && S.tab === 'payments' && S.todo.payments !== was) {
      S.todo.payments = samePlaces(was, S.todo.payments);
      if (seenNow() !== seen || S.todo.payments.some((x) => x.gone)) S.paysBehind = true; // the page does not show it yet
    } else if (busyNow && S.tab && S.tab !== 'payments') holdList();
    const held = typed && !inIt && (S.tab === 'payments' ? S.paysBehind : movedInNew());
    if (!S.tab) paintRows();
    else if (!busyNow) {
      // Redraw when new items arrive, or when another admin starts or stops checking a payment.
      // 2.126.0: also when one is gone and another came (the same number): the buttons of most lists go by their place.
      if (todoCount() + otherCount() !== before) { renderTodo(); toast('New items to check', 'hint'); } else if (S.paysBehind || marksNow() !== marks || S.listDrawn !== listMark(S.tab, S.todo, S.extra)) renderTodo(); else paintClaims();
    } else paintClaims();
    // Said once for each drawing of the list: it is behind, and what to do. A save is refused only on an item that changed (listMoved).
    if (held && !S.heldSaid) { S.heldSaid = true; sayNewer('There is a newer list\nWhat you typed is still here. You can save it, but not when another admin worked on the same item. The new list opens without it.', 'hint'); }
    claimCheck();
  } catch (e) { /* try again next time */ }
}, 30000);
/** Who is checking which payment, read again on its own: the claim marks of the payments to check (2.25.0). */
async function loadClaims() {
  const snap = await getDocs(query(collection(db, sp() + '/payments'), where('status', '==', 'to-check')));
  const marks = Object.fromEntries(snap.docs.map((d) => { const p = d.data(); return [p.no, p.checking || null]; }));
  for (const x of S.todo.payments || []) if (x.no in marks) x.checking = marks[x.no];
}
export const mLabel = (k) => new Date(k + '-01T00:00:00').toLocaleDateString('en-ZA', { month: 'short' });
export function ring(pct) {
  const r = 26, c = 2 * Math.PI * r;
  return `<svg class="ring" viewBox="0 0 64 64" role="img" aria-label="${pct}%"><circle cx="32" cy="32" r="${r}" class="rbg"/><circle cx="32" cy="32" r="${r}" class="rfg" stroke-dasharray="${(c * pct / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 32 32)"/><text x="32" y="37" text-anchor="middle">${pct}%</text></svg>`;
}
export function barsSvg(items, fmt = (v) => String(v)) {
  if (!items.length) return '';
  const W = 320, H = 150, pad = 22, max = Math.max(...items.map((x) => x.v), 1), bw = Math.min(34, (W - 2 * pad) / items.length - 6);
  const step = (W - 2 * pad) / items.length;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart">${items.map((x, i) => {
    const h = Math.round((H - 44) * x.v / max), cx = pad + step * i + step / 2;
    return `<rect x="${cx - bw / 2}" y="${H - 24 - h}" width="${bw}" height="${Math.max(h, 1)}" rx="4" class="bar1"/><text x="${cx}" y="${H - 8}" text-anchor="middle" class="ax">${esc(x.l)}</text><text x="${cx}" y="${H - 28 - h}" text-anchor="middle" class="val">${esc(fmt(x.v))}</text>`;
  }).join('')}</svg>`;
}
/* ---------- keyboard shortcuts (computer) ---------- */
document.addEventListener('keydown', (ev) => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const t = ev.target, typing = t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName);
  if (ev.key === 'Escape') { closeLightbox(); const h = $('kbhelp'); if (h) h.remove(); return; }
  if (typing || !S.me || $('ask') || ev.repeat) return; // 2.55.6: never the payment behind an open question. 2.126.0: nor a key that is held
  if (ev.key === '/') { // Find a member: opens Find (through the bottom bar, so Back works) and puts the cursor in the search box
    ev.preventDefault(); if (!$('fq')) { const nb = document.querySelector('#botnav [data-go="find"]'); if (nb) nb.click(); else findView(''); }
    if ($('fq')) $('fq').focus(); return;
  }
  if (ev.key === '?') { const h = $('kbhelp'); if (h) return h.remove(); const d = document.createElement('div'); d.id = 'kbhelp'; d.className = 'card';
    d.innerHTML = `<h2 style="margin-top:0">Keyboard shortcuts</h2><p><kbd>/</kbd> Find a member</p><p><kbd>C</kbd> Confirm or approve (on a laptop: the payment shown)</p><p><kbd>R</kbd> Reject</p><p><kbd aria-label="Up arrow">${icon('up')}</kbd> <kbd aria-label="Down arrow">${icon('down')}</kbd> Another payment (laptop)</p><p><kbd>Z</kbd> Undo</p><p><kbd>Esc</kbd> Close this or a picture</p><p><kbd>?</kbd> Show or hide this</p>`; document.body.appendChild(d); return; }
  const k = ev.key.toLowerCase();
  if (k === 'z') return doUndo();
  if (!$('todolist') || (S.tab !== 'payments' && S.tab !== 'approvals')) return;
  if (S.tab === 'payments' && wide() && /^[cr]$/.test(k) && full() && !payOpened.has((S.todo.payments[S.sel] || {}).no)) return selPay(S.sel); // 2.98.0: only shown: the first C or R opens it
  // 2.126.0: C and R are about the payment that is open on the screen: its number and the amount on it. Its history alone: neither.
  if (S.tab === 'payments') { const c = document.querySelector('#todolist .card.pay[data-no]'); if (c && full() && (k === 'c' || k === 'r')) decidePay(c.dataset.no, k === 'c' ? 'confirmed' : 'rejected', c.dataset.amt); return; }
  if ((k === 'c' || k === 'r') && listMoved('app', 0)) return;
  if (k === 'c') decideApp(0, true);
  if (k === 'r') decideApp(0, false);
});

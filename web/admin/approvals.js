// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.87.0, Approvals (To do > Approvals, the screen 'inbox': 'approvals' is To do's Family changes; full admins): everything Claude left for a person to decide, in one place, grouped by kind with
// counts: Claude's proposals, its top-up suggestions and the top-ups from it waiting in To do, its bank line ties and repairs, its undo
// suggestions, its flags, and what it could not fix when asked. One line each (what, the BP and P numbers, rands, why). Tapping a line
// opens it here: its slip and bank line are shown (the server keeps that this admin opened them, and logs it). Tick and tap once:
// Accept (the first admin), Confirm (a different admin, only rows they opened: at most 10 that change money, 25 in all), or Turn down
// with one reason. The server checks every rule again for each row and says which went through and why the others did not
// (lib/adminapprovals.js). 2.87.2: when Open shows nothing (a slip that could not load), the row says so and nothing is kept as opened.
// The older pages stay; doing it by hand is still there, folded under "Do it by hand instead".
// 2.88.2 (the owner's first use, 25 Dec 2026): each row says where it stands for this admin (the server's rowState): "Accepted by you ·
// waiting for a second admin" with no tick box, "Accepted by Thandi · open and confirm" with a tick for Confirm, why this admin cannot
// take it, or why it was not done the last time (with Dismiss when the row cannot go ahead as it is). Only rows this admin can act on
// have a tick box; "Tick all" and "Accept all" take only those. What is ticked goes in batches of the server's limits, one after another,
// with how far it is ("Accepting 26–50 of 82…"), and each row done says Done (apbatch.js).
// 2.88.3 ("0 of 82 accepted" when 23 were saved, 25 Dec 2026): rows the server had no time for are sent next by themselves; Claude's
// proposals go 10 at a time; when a call fails the inbox is read again and the page says what really happened ("23 of 82 accepted before
// the server stopped; 59 left"), the rows done showing their new state; a row already done is "already done", neutral, never red.
// 2.88.3 (the owner's decision of 25 Dec 2026: "2nd admin has to open every single one? no bulk action?", "yes build the first option"):
// Claude's proposals that move no money (set the method, set the paid date, tie to money added by hand, take off a second bank line)
// show their bank line, the payment as it is and the change on the row itself for the admin who confirms (when they tap "Show these on
// the rows", 25 a tap; nothing is kept as opened when the page loads), and (the owner, 25 Dec 2026:
// "show slips inline too") the payment's slip as a small picture that opens full size; the server keeps each row it served as opened,
// so "Tick all" and Confirm take 25 at once. Rows that move money keep Open, one by one.
// 2.88.5 (the owner's decision of 25 Dec 2026, "yes build the warning"): a proposal this admin can accept says when only one other admin,
// or nobody, could confirm it once they accept it (red when nobody, amber when only a super admin's override or one admin); one already
// accepted that only one admin or nobody can confirm says so, with the way out (turn it down as Not sure). When a bulk Accept holds any
// such row, the question says how many and offers to leave them out (apwarn.js). Numbers only, never who.
// 2.88.6 (the owner's decision of 25 Dec 2026, "yes build the batch confirm with one reason"): a super admin Claude works for ticks the
// rows only they can confirm (with the override) together with the others; Confirm asks once for the reason and the tick, and the server
// checks each row again (one reason kept on every one, a log line each). The rest after a stop for time goes with the same reason. And a
// stuck row (accepted; only one admin or nobody can confirm it, and not this admin) can be ticked for Turn down only: "Tick the stuck
// ones (N)" in its group; Accept and Confirm leave it out with a short note; "Tick all" does not take it.
// 2.88.8 (the owner, 26 Dec 2026: three of Claude's bank line repairs the server refused, "Nothing to ask for: no row is OK now", and no
// Dismiss): a repair row that cannot go ahead has Dismiss, as every other group. It asks for one reason (it starts with "No longer
// needed: the bank line is already in order"; the admin can change it) and drops the row through the drop on Fix the money
// (adminBankRepairDrop: open rows only, a person, a reason). "Dismiss the N that cannot go ahead" drops them all with one reason, each
// in its own save with its own log line. A row only a super admin can accept keeps no Dismiss (a super admin deals with it).
// 2.88.8 (26 Dec 2026: the second admin turned down 18 rows the owner was to confirm with the override, because "Stuck?" told her to):
// a row is stuck only when nobody can confirm it, not even a super admin with the override (the server's rowState and overridable);
// one admin or the override is a grey "Waiting for…" (apwarn.js stuckNote), and the admin who accepted a row is never told to turn it down.
// 2.88.9 (26 Dec 2026: the owner accepted Q-0150 to Q-0167 himself, and only the away third admin could confirm them): the admin who
// accepted one of Claude's proposals can take the accept back. Those rows get a tick for that only ("Tick the ones you accepted (N)" in
// the group; never by "Tick all"), and "Take back my accept" sends them, in the usual batches. Each goes back to proposed, for any full
// admin to accept again; Turn down, Accept and Confirm leave them out. Admins a super admin marked away are not counted any more (the
// server's numbers), so the warnings say who can really confirm.
// The one Approvals page (the plan of 26 Dec 2026, docs/handoff/next/money-layout, picture C): For me, With others and Done. It brings
// together this inbox and what waited on Needs your approval (fixes, cellphone numbers) and Confirm with one tap (payer links and things
// asked before 2.34.0), each record once (aprows.js allItems). Those names and links open this page at that part (app.js navTo).
//   For me: family payments (doors to Families to pay only, never a tick or an approve button here), what moves money (opened first, then
//     it may be ticked), records only, and what one admin is enough for. With others: what waits for a different admin.
//   Done: what this admin decided on this visit (apdone.js), with links to the activity log and Claude's history.
// A row is what is wrong in plain words with the amount on the right, then who and the code small and grey. Tapped, it opens in place (one
// at a time) with its slip, bank line and buttons. The bar at the bottom shows only when something is ticked. No rule, limit or server
// call changed.
// 2.93.1 (26 Dec 2026): Claude's proposals page has no Accept, Confirm or Not right any more, so what only its cards had is on the opened
// row here: Turn down on one this admin cannot take a step on (their own ask, or one for another admin), and a super admin's take back of
// another admin's accept, with a reason. The same server calls and checks as on the card.
// 2.93.3 (the owner, 26 Dec 2026: 96 "Claude saw it in the bank" rows, each opened and pressed): Claude's seen marks have a tick box, "Tick
// all" and "Accept all" like the inbox's rows (aprows.js markRow), and go in the same run in batches of their own (apbatch.js, nightcheck.js
// seenMany). The ones to accept and the ones to confirm are two groups with their own button. Never turned down here: Not seen is on the row.
import { esc, R, nameCase, fmtDate } from './format.js';
import { S, $ } from './state.js';
import { icon } from './ui.js';
import { view, loading, run, toast, twoStep, loadTodo, loadExtras, roster, notLoaded, readFailed } from './shell.js';
import { sendInBatches, summaryText, afterStopText, isMark } from './apbatch.js';
import { newNames } from './casetext.js';
import { acceptWarn, stuckNote, warnedOf, bulkWarnText, overrideAsk, stuckOf, skipNote, DROP_WHY, dropProblem, dropRows, dropAsk, mineOf, UNACCEPT_STEP } from './apwarn.js';
import { askText, fixCard, cellCard, creditCard } from './todoitems.js';
import { approvalParts, paintNext, loadWaitMoney } from './todo.js';
import { seenDecide, seenMany } from './nightcheck.js';
import { moreHtml, moreWire } from './todomore.js';
import { extraCard } from './flags.js';
import { approvers } from './payouts.js';
import { TABS, SECTIONS, placeOf, allItems, familyDoors, familyFixes, doorHtml, tabCounts, rowTitle, rowCode, rowSection, othersChip, cardActs } from './aprows.js';
import { doneHere, noteDone } from './apdone.js';
import { paneRow } from './wide.js';
import { panes, paneHtml, showPane } from './beside.js'; // 2.98.0: on a laptop the opened row is beside the list
import { OVERRIDE_MIN, OVERRIDE_TICK, overrideProblem, unacceptProblem } from './propwait.js';

const CHIPS = [['wrong', 'Wrong record'], ['fixed', 'Already fixed'], ['unsure', 'Not sure']];
// 2.90.0 names: Fix the money is Checks on all records, Bank vs app is Bank and fixes (both in Money).
/** Where a row's own page is, to do it by hand or see more. 2.93.1: none for Claude's proposals (decided here only). */
const PAGE = { tus: ['fixmoney', 'Checks on all records'], tuw: ['todo', 'To do'], tie: ['bankgap', 'Bank and app'], rep: ['fixmoney', 'Checks on all records'], undo: ['fixmoney', 'Checks on all records'], fix: ['todo', 'To do'], flag: ['fixmoney', 'Checks on all records'], ask: ['fixmoney', 'Checks on all records'] };
const ticked = new Set();
const opened = new Set();
/** Rows done in this visit (2.88.2): they say Done until the inbox is read again. */
const doneNow = new Set();
/** 2.88.3: the evidence shown on rows in this visit (key => { lines, facts }), and why a row's could not be. */
const shown = new Map(), notShown = new Map();
let last = null;
/** What the page shows now: the tab, the row opened in place, the evidence read for each opened row, and what is still being read. */
let tab = 'me', openKey = '', goTo = '', loadErr = '', reading = false, items = [];
const evs = new Map(), names = new Map();

/** at: a tab (others, done) or an old To do list's name (aprows.js placeOf); from: 'confirm' when it was opened from More. */
export function approvalsView({ at = '', from = '' } = {}) {
  const more = from === 'confirm';
  view(`<section><div class="aphd"><button class="back" type="button" data-go="${more ? 'more' : 'todo'}" aria-label="Back to ${more ? 'More' : 'To do'}"><svg class="i" aria-hidden="true"><use href="#i-back"/></svg></button><h1>Approvals</h1></div><div id="ap">${loading()}</div><div id="todonext"></div></section>`);
  S.cur = 'inbox'; S.tab = more ? 'confirm' : 'second';
  ticked.clear(); opened.clear(); doneNow.clear(); shown.clear(); notShown.clear(); evs.clear();
  [tab, goTo] = placeOf(at); openKey = ''; last = null; loadErr = ''; reading = true;
  // To do's cards (todoitems.js, todomore.js) draw their list again after a decision: on this page, that is this (todo.js renderTodo).
  // 2.95.1: Back opens the page at the tab it was left at, with the same row open (keptRow). S.keep: what is kept when it is left.
  const was = (S.was || {}).page; keptRow = null;
  if (was) { tab = was.tab; goTo = ''; keptRow = was.key ? was : null; }
  S.keep = () => ({ tab, key: openKey, ev: evs.get(openKey) || '', at: evAt });
  const mine = S.apPaint = (same) => { if (same !== true) S.approvals = null; if ($('ap')) paint(last || {}); };
  return readAll(() => S.cur === 'inbox' && S.apPaint === mine);
}
/** The inbox with To do's lists, then the extras (2.63.1: never the heavy reads at the same moment), then the members' names. */
async function readAll(still) {
  let bad = null;
  await Promise.all([load(), loadTodo().catch((e) => { bad = e; })]);
  if (bad && !loadErr) notLoaded(still, bad, () => approvalsView({ at: tab, from: S.tab === 'confirm' ? 'confirm' : '' })); // 2.97.0: loadErr has its own card on the page: never both
  if (!still()) return;
  paint(last || {});
  await loadWaitMoney(true); // 2.92.6: Claude's seen marks and other money waiting (two small reads, after the heavy ones)
  if (!still()) return;
  await loadExtras().catch((e) => { if (!loadErr) toast(e); });
  if (!still()) return;
  reading = false; paint(last || {});
  const el = goTo && $(`apsec-${goTo}`); goTo = '';
  if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
}

/** Reads the inbox and paints it. True when it was read (2.88.3: after a failed call, what it says is only trusted when it was). */
async function load() {
  const box = $('ap'); if (!box) return false;
  let o;
  try { o = await run('adminApprovals', {}, false); loadErr = ''; } catch (e) { loadErr = e; if (last) paint(last); return false; }
  last = o || {};
  S.approvals = { at: Date.now(), counts: last.counts || {}, rows: last.rows || [] }; // the quick wins: To do and Money count what this page counts
  for (const r of last.rows || []) if (r.opened) opened.add(r.key);
  openKept();
  if ($('ap')) paint(last);
  return true;
}
/**
 * 2.95.1: after Back, the row that was open is open again. Never by asking for its slip or bank line again (that call is kept as "this
 * admin opened it", which Confirm needs): only what this admin already saw is shown, while the server still counts it as opened (the row
 * did not change) and its slip link works. Any other inbox row stays closed, to be opened by a tap.
 */
let keptRow = null, evAt = 0;
const EV_MS = 9 * 60e3; // a slip link works for 10 minutes
function openKept() {
  const k = keptRow; keptRow = null;
  if (!k) return;
  if ((last.rows || []).some((r) => r.key === k.key)) {
    if (!k.ev || !opened.has(k.key) || Date.now() - k.at > EV_MS) return;
    evs.set(k.key, k.ev); evAt = k.at;
  }
  openKey = k.key;
}
/** The members' names on the rows (a second, small read: the rows show the BP number until it comes, or if it does not). */
async function readNames() {
  const bps = [...new Set(items.filter((x) => x.who && !x.name && !names.has(x.who)).map((x) => x.who))].slice(0, 200);
  if (!bps.length) return;
  bps.forEach((bp) => names.set(bp, '')); // asked once
  try { for (const m of (await roster('brief', { bps })).list || []) names.set(m.bp, nameCase([m.n, m.s].filter(Boolean).join(' '))); } catch (e) { return; }
  document.querySelectorAll('#ap [data-apwho]').forEach((el) => { const n = names.get(el.dataset.apwho); if (n) el.textContent = n; });
}

/**
 * 2.88.3: the rows of a group this admin may confirm whose evidence can show on the row (the server marks them inline) and that are not
 * opened or shown yet. The review of #344: nothing is shown or kept as opened when the page loads; the admin taps "Show these on the
 * rows", at most 25 at a time.
 */
const inlineWaiting = (gkey) => ((last && last.rows) || []).filter((r) => groupKey(r) === gkey && r.inline && r.tick === 'confirm' && !opened.has(r.key) && !shown.has(r.key) && !notShown.has(r.key));
/** One tap: the server shows those rows (their bank lines, the payment, the change and the slip) and keeps each one it served as opened. */
async function showInline(gkey) {
  const keys = inlineWaiting(gkey).slice(0, 25).map((r) => r.key);
  if (!keys.length) return;
  let o;
  try { o = await run('adminApprovalOpen', { op: 'inline', keys }, 'Showing…'); } catch (e) { failed(e); return; }
  for (const x of o.rows || []) { shown.set(x.key, x); opened.add(x.key); }
  for (const x of o.refused || []) notShown.set(x.key, x.why);
  if ($('ap')) paint(last);
}
/** The evidence shown on a row that is not opened (2.88.3), or why it could not be shown. '' for the others. */
const inlineOf = (key) => (shown.has(key) ? inlineHtml(shown.get(key)) : notShown.has(key) ? `<p class="muted">${esc(notShown.get(key))}</p>` : '');
/**
 * The owner's decision of 25 Dec 2026, "show slips inline too": a slip picture shows small on the row, loaded only when the row scrolls
 * into view (loading="lazy"), and opens full size on tap; a PDF or a slip in Google Drive is a link. The link works for 10 minutes.
 */
const https = (u) => (/^https:\/\//.test(String(u || '')) ? String(u) : ''); // only an https link goes into src or href
const slipThumb = (s) => {
  const url = https(s.url), drive = https(s.drive);
  if (url && s.image) return `<a class="pthumb" href="${esc(url)}" target="_blank" rel="noopener" aria-label="Slip of ${esc(s.payNo)}, full size"><img src="${esc(url)}" alt="Slip of ${esc(s.payNo)}" loading="lazy" decoding="async"></a>`;
  if (url || drive) return `<a class="pthumb nothumb" href="${esc(url || drive)}" target="_blank" rel="noopener">Slip of ${esc(s.payNo)}${drive && !url ? ' (Google Drive)' : ''}</a>`;
  return `<p class="muted">The slip of ${esc(s.payNo)} could not be shown: tap Open.</p>`;
};
const inlineHtml = (ev) => `${(ev.slips || []).map(slipThumb).join('')}${(ev.lines || []).map((l) => `<p class="muted">${l.from ? 'Bank line it is on now' : 'Bank line'} ${esc(l.d)}: ${esc(R(l.in))} in. ${esc(l.desc)}</p>`).join('')}
  ${(ev.facts || []).map(([k, v]) => `<p class="muted">${esc(k)}: ${esc(v)}</p>`).join('')}`;

const groupKey = (r) => (r.group === 'seen' ? `seen:${r.next}` : r.group === 'prop' ? `prop:${r.kind}` : r.group === 'fix' ? `fix:${r.fixKind || ''}` : r.group);
/** Every row that may be ticked: the inbox's, and (2.93.3) Claude's seen marks this admin can take a step on. */
const tickRows = () => [...((last || {}).rows || []), ...items.filter((x) => x.src === 'seen' && x.r).map((x) => x.r)];
/** 2.88.2: a row this admin can tick (the server's rowState: '' when step A was theirs, or they may not take the next step). */
const tickable = (r) => !!r.tick && !doneNow.has(r.key);
/** "Tick all" and "Accept all" take only rows that can go now (not one refused last time, which can still be ticked by itself). */
const goesNow = (r) => tickable(r) && !r.skipAll;
/** A row that moves money is opened before it can be ticked, by itself or with "Tick all". "Accept all" is as before: accepting changes nothing yet. */
const toOpen = (r) => rowSection(r) === 'money' && !opened.has(r.key);
// 2.105.0: one Claude is not certain of has no box: it is opened and decided by its own buttons, never with others (the server refuses it too).
const boxed = (r) => tickable(r) && !r.likely && (!toOpen(r) || ticked.has(r.key) || ['reject', 'unaccept'].includes(r.tick));
const inAll = (r) => goesNow(r) && !toOpen(r);
const chipHtml = (r) => {
  if (doneNow.has(r.key)) return `<span class="apchip done">${esc('Done')}</span>`;
  if (r.likely && !doneNow.has(r.key)) return `<span class="apchip wait">Claude is not certain: open it</span>`;
  if (!r.chip) return '';
  // The section says to open it first, so a row to confirm only says who accepted it (and that a reason is asked, 2.88.6).
  const words = r.tick === 'confirm' ? `${String(r.chip).split(' · ')[0]}${r.over ? ' · confirm with a reason' : ''}` : r.chip;
  return `<span class="apchip${['yours', 'waiting'].includes(r.state) ? ' wait' : ''}">${esc(words)}</span>`;
};

const idOf = (key) => `ape-${key.replace(':', '_')}`;
/** What a row waits for or why this admin cannot take it (the server's words), or why it was not done the last time. '' when it can go. */
const stepOf = (r) => (doneNow.has(r.key) ? '' : r.stuck ? 'Tick it to turn it down (Accept and Confirm leave it out).' : r.tick === 'unaccept' ? UNACCEPT_STEP : r.state === 'refused' ? `Not done the last time you tried: ${r.whyNot}`
  : r.state === 'blocked' ? `You cannot accept it: ${r.whyNot}` : r.state === 'waiting' && r.whyNot ? r.whyNot : '');

/**
 * A row alone of its kind in its part, that moves no money: its buttons (Accept, Confirm once it was opened or shown, Take back, Turn
 * down or Dismiss) are on the row itself, so there is no extra tap to open it. A row that moves money is always opened first.
 */
const quickOf = (it) => it.src === 'inbox' && !it.r.likely && rowSection(it.r) !== 'money' && items.filter((x) => x.r && x.tab === it.tab && x.sec === it.sec && groupKey(x.r) === groupKey(it.r)).length === 1;
/**
 * One line: what is wrong in plain words with the amount on the right, then who and the code, small and grey. The tick box is there only
 * when the row can be ticked now (never an empty space for one). Tapped, it opens in place.
 */
function rowHtml(it) {
  const r = it.r, on = openKey === it.key, id = idOf(it.key), done = it.done || (r && doneNow.has(r.key));
  const tick = r && !it.done && boxed(r) ? `<label class="bgtick"><input type="checkbox" data-aptick="${esc(r.key)}" aria-label="Tick ${esc(it.code || r.key)}"${ticked.has(r.key) ? ' checked' : ''}></label>` : '';
  const who = it.name ? esc(nameCase(it.name)) : it.who ? `<span data-apwho="${esc(it.who)}">${esc(names.get(it.who) || it.who)}</span>` : '';
  // 2.88.5: who could still confirm it (a number from the server, never who): in few words here, in full when it is opened.
  const warn = r && !done ? acceptWarn(r) : null, stuck = r && !done ? stuckNote(r) : '', step = r && !on && ['refused', 'blocked'].includes(r.state) ? stepOf(r) : '';
  const chip = it.done ? '<span class="apchip done">Done</span>' : r ? chipHtml(r) : it.tab === 'others' ? `<span class="apchip wait">${esc(othersChip(it))}</span>` : '';
  const inline = on || !r ? '' : inlineOf(r.key);
  return `<div class="mrow apline${tick ? '' : ' nt'}${on ? ' on' : ''}" data-aprow="${esc(it.key)}">${tick}
    <div class="mbody"><button class="aprb" type="button" data-apopen="${esc(it.key)}" aria-expanded="${on}" aria-controls="${esc(id)}"><span class="mhead"><span>${esc(it.title)}</span>${it.amount ? `<b class="amt">${esc(R(it.amount))}</b>` : ''}<svg class="i chev" aria-hidden="true"><use href="#i-chev"/></svg></span>
      <span class="muted mdesc">${[who + (it.more ? ` and ${it.more} more` : ''), esc(it.code)].filter(Boolean).join(' · ')}</span></button>
    <p class="apst">${chip}${warn && !on ? `<span class="apchip ${warn.level === 'err' ? 'stop' : 'wait'}">${warn.level === 'err' ? 'Nobody else can confirm it' : r.confirmers === 1 ? 'One other admin can confirm it' : 'Only a super admin can confirm it'}</span>` : ''}</p>
    ${r && r.why && tick && !on ? `<p class="mwhy apwhy">${esc(r.why)}</p>` : ''}
    ${r && !on && !done && r.doesShort ? `<p class="muted mdesc apdoes">If you do this: ${esc(r.doesShort)}.</p>` : ''}
    ${step ? `<p class="${r.state === 'refused' && !r.calm ? 'msg err' : 'muted'} mdesc">${esc(step)}</p>` : ''}
    ${stuck ? `<p class="muted mdesc apstuck">${esc(stuck)}</p>` : ''}</div>
    <div class="apev" id="${esc(id)}"${on || inline ? '' : ' hidden'}>${on ? panelHtml(it, warn) : inline}</div>
    ${r && !on && !done && quickOf(it) ? `<div class="row apquick">${inlineWaiting(groupKey(r)).some((x) => x.key === r.key) ? `<button class="btn alt" type="button" data-apshow="${esc(groupKey(r))}">Show it here</button>` : ''}${actsHtml(r)}</div>` : ''}</div>`;
}

/** 2.105.0: "If you do this:" (worked out by the server, not by Claude) and what Claude checked. '' on a proposal made before 2.105.0. */
const doesHtml = (r) => `${(r.does || []).length ? `<p class="mwhy"><b>If you do this:</b></p><ul class="apdoes">${r.does.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}${(r.proof || []).map((l) => `<p class="muted">${esc(l)}</p>`).join('')}`;
/** An opened row: To do's own card, or the slip and bank line, the whole line, who must act, and its buttons. */
function panelHtml(it, warn) {
  if (it.src === 'cell') return cellCard(it.c.x, it.c.i);
  if (it.src === 'credit') return creditCard(it.c.x, it.c.i);
  if (it.src === 'extra') return extraCard(it.a.x, it.a.i);
  if (it.src === 'payers') return moreHtml('payerlinks');
  if (it.src === 'fix') return fixCard(it.f.x, it.f.i);
  if (it.src === 'seen') return seenPanel(it.s.x);
  if (it.src === 'other') return otherPanel(it.m.x, it.m.mine);
  const r = it.r, page = PAGE[r.group], step = stepOf(r);
  const facts = `<div class="fix">${evs.get(r.key) || inlineOf(r.key)}<p>${esc(r.what)}</p>${r.why ? `<p class="mwhy">Why: ${esc(r.why)}</p>` : ''}${doesHtml(r)}</div>`;
  return `${facts}
    ${warn ? `<p class="msg ${warn.level === 'err' ? 'err' : 'warn'} dbl apwarn">${esc(warn.text)}</p>` : ''}
    ${step ? `<p class="${r.state === 'refused' && !r.calm ? 'msg err' : 'muted'} mdesc">${esc(step)}</p>` : ''}
    ${it.f ? fixCard(it.f.x, it.f.i) : actsHtml(r) + cardHtml(r)}
    <div class="mlinks">${page ? `<button class="link inl" type="button" data-go="${esc(page[0])}">By hand: ${esc(page[1])}</button>` : ''}</div>`;
}
/**
 * 2.92.6, checks made simple: one of Claude's "seen in the bank" marks (was the card "Claude saw these in the bank" on the Nightly check
 * page). The owner, 26 Dec 2026: Claude's seen marks need a second admin. On a confirmed payment one full admin accepts it and a different
 * full admin confirms it (x.step accept, then confirm); on a payment still waiting for a check one admin says yes (x.step one: the payment
 * still needs its own second admin). Not seen: one admin. x.block: why this admin cannot take the next step (the server checks the same,
 * adminSeenDecide). Claude cannot. Numbers only, never members' names.
 */
const SEEN_YES = { accept: 'Accept: seen in the bank', confirm: 'Confirm: seen in the bank', one: 'Yes, seen in the bank' };
function seenPanel(x) {
  const no = esc(x.no), step = x.step || 'one';
  const yes = x.block ? `<p class="muted">${esc(x.block)}</p>` : `<button class="btn" type="button" data-apseen="${no}" data-yes="1" data-step="${esc(step)}">${SEEN_YES[step] || SEEN_YES.one}</button>`;
  const done = x.done ? '<p class="msg ok">Done.</p>' : `<div class="row">${yes}<button class="btn alt" type="button" data-apseen="${no}">Not seen</button></div>`;
  const how = step === 'one' ? `${x.acceptedBy ? `Accepted by ${x.acceptedBy} before the payment was re-opened: a different full admin taps Yes. ` : ''}It does not count until a full admin finds it on the statement and taps Yes. The payment still needs its own check.`
    : step === 'confirm' ? `Accepted by ${x.acceptedBy || 'an admin'}. A different full admin finds it on the statement and confirms it. Confirming makes it count for paying a family.`
      : 'Two admins: one finds it on the statement and accepts it, a different full admin confirms it. Only then does it count.';
  return `<div class="fix"><p><b>${no} · ${esc(R(x.amount))}</b> · ${esc(x.bp)} · paid ${esc(fmtDate(x.paidOn) || x.paidOn)}${x.status === 'to-check' ? ' · still waiting for a check' : ''}</p>
    <p>Claude: on the statement ${esc(fmtDate(x.from) || x.from)} to ${esc(fmtDate(x.to) || x.to)}.</p>
    <p class="muted">${esc(how)} Not seen takes Claude's mark off.</p></div>
    ${done}<div class="mlinks"><button class="link inl" type="button" data-go="bankgap">Open the statement</button>${x.bp ? `<button class="link inl" type="button" data-bp="${esc(x.bp)}">Open ${esc(x.bp)}</button>` : ''}</div>`;
}
/**
 * 2.92.6: other money waiting for a second admin (was under "Waiting for a second admin" on the money ledger, which still lists it). A
 * different full admin confirms it, or a super admin alone when that is on; Reject needs a reason (adminOtherDecide checks both).
 */
function otherPanel(x, mine) {
  const no = esc(x.no);
  const acts = x.done ? '<p class="msg ok">Done.</p>' : mine ? '<p class="muted">Another admin confirms this one.</p>'
    : `<div class="row"><button class="btn" type="button" data-apother="${no}" data-step="confirm">Confirm</button><button class="btn bad" type="button" data-apother="${no}" data-step="reject">Reject</button></div><p class="muted">Confirming puts it in the ledger now.</p>`;
  return `<div class="fix"><p><b>${x.dir === 'in' ? 'Money in' : 'Money out'}: ${esc(x.reason)}</b> · ${esc(R(x.amount))}</p>
    <p class="muted mdesc">${esc([x.no, fmtDate(x.day) || x.day, x.bankRef ? `ref ${x.bankRef}` : '', x.recordedBy ? `recorded by ${x.recordedBy}` : ''].filter(Boolean).join(' · '))}${x.own ? '. You confirm this one alone; it is kept in the log as confirmed alone by a super admin' : ''}</p></div>
    ${acts}<div class="mlinks"><button class="link inl" type="button" data-go="ledger">Open the money ledger</button></div>`;
}
/** A seen mark or other money decided here: it stays on the page marked Done, and is in Done (apdone.js). */
function decidedHere(it, how) {
  const x = it.src === 'seen' ? it.s.x : it.m.x;
  x.done = true; S.approvals = null;
  noteDone({ key: it.key, title: it.title, amount: it.amount, who: it.who, code: it.code, how });
  openKey = ''; paint(last || {});
}
/** The buttons of an opened row: the same steps as the bar at the bottom, for this row only. */
function actsHtml(r) {
  if (doneNow.has(r.key)) return '';
  const b = (step, label, cls) => `<button class="btn${cls}" type="button" data-apone="${step}" data-key="${esc(r.key)}">${label}</button>`;
  const go = r.tick === 'accept' ? b('accept', 'Accept', '') + '<p class="muted">Accepting changes nothing yet: it must still be confirmed.</p>'
    : r.tick === 'confirm' && opened.has(r.key) ? b('confirm', 'Confirm', '') + '<p class="muted">Confirming makes the change now.</p>'
      : r.tick === 'unaccept' ? b('unaccept', 'Take back my accept', ' alt') : '';
  const no = r.dismiss ? `<button class="btn bad" type="button" data-apdismiss="${esc(r.key)}">Dismiss</button>`
    : ['accept', 'confirm', 'reject', 'dismiss'].includes(r.tick) ? b('reject', r.tick === 'dismiss' ? 'Dismiss' : 'Turn down', ' bad') : '';
  // 2.88.6: a super admin who may confirm one of Claude's proposals as the admin it works for: Confirm asks once for the reason and the tick.
  return go + no;
}
/** 2.93.1: what only a proposal's own card had before (aprows.js cardActs), on its opened row. The server checks each again. */
function cardHtml(r) {
  const a = doneNow.has(r.key) ? {} : cardActs(r);
  return `${a.takeBack ? `<button class="btn alt" type="button" data-apback="${esc(r.key)}">Take back this accept</button><p class="muted">Any full admin can then accept it. Your reason is kept in the log.</p>` : ''}
    ${a.down ? `<button class="btn bad" type="button" data-apdown="${esc(r.key)}">Turn down</button>` : ''}`.trim();
}

/** 2.93.3: what a tap on a group of seen marks does, under its links. */
const SEEN_NOTE = { 'seen:accept': 'Find each on the statement first. A different admin then confirms.', 'seen:confirm': 'Find each on the statement first. Confirming makes them count for paying a family.' };
const allWords = (all) => (all.length && all.every((r) => ticked.has(r.key)) ? 'Untick all' : `Tick all ${all.length}`);
/** The rows of one kind in a section, with what can be done to all of them at once (only when there is more than one). */
function groupHtml(gkey, list, groups) {
  const mine = list.filter((x) => x.r).map((x) => x.r), one = list.length < 2;
  const g = (groups || []).find((x) => x.key === gkey || (mine[0] && x.key === mine[0].group)) || {};
  const n = mine.filter((r) => r.state === 'accept' && goesNow(r)).length;
  const all = mine.filter(inAll);
  const show = Math.min(25, inlineWaiting(gkey).length); // 2.88.3: what one tap shows on the rows
  const stuck = stuckOf(mine.filter((r) => tickable(r))).length; // 2.88.6: only by this link, never by Tick all
  const yours = mineOf(mine.filter((r) => tickable(r))).length; // 2.88.9: the ones this admin accepted, to take back
  const drops = dropRows(mine.filter((r) => !doneNow.has(r.key))).length; // 2.88.8: repairs that cannot go ahead, one reason for all
  // As before the one page: "N to accept · N waiting for a second admin" (2.88.2; 2.89.0 words when a super admin confirms alone).
  const nx = (k) => mine.filter((r) => r.next === k && !doneNow.has(r.key)).length, acc = nx('accept'), conf = nx('confirm'), look = nx('dismiss');
  const counts = [acc ? `${acc} to accept` : '', conf ? `${conf} ${mine.some((r) => r.alone) ? 'accepted, waiting to be confirmed' : 'waiting for a second admin'}` : '', look ? `${look} to look at` : ''].filter(Boolean).join(' · ');
  // One row alone: no links here (a row that moves no money has its buttons on the row, "Show it here" too; the others are opened first).
  const tools = one ? '' : `${all.length > 1 ? `<button class="link inl" type="button" data-aptickall="${esc(gkey)}">${allWords(all)}</button>` : ''}
    ${n > 1 ? `<button class="link inl" type="button" data-apacceptkind="${esc(gkey)}">Accept all ${n}</button>` : ''}
    ${show ? `<button class="link inl" type="button" data-apshow="${esc(gkey)}">Show these on the rows (${show})</button>` : ''}
    ${stuck ? `<button class="link inl" type="button" data-aptickstuck="${esc(gkey)}">Tick the stuck ones (${stuck})</button>` : ''}
    ${yours ? `<button class="link inl" type="button" data-aptickmine="${esc(gkey)}">Tick the ones you accepted (${yours})</button>` : ''}
    ${drops > 1 ? `<button class="link inl" type="button" data-apdropall="${esc(gkey)}">Dismiss the ${drops} that cannot go ahead</button>` : ''}`.trim();
  const head = tools || (counts && !one);
  return `${head ? `<div class="aptools" data-apgroup="${esc(gkey)}"><b>${esc(g.label || list[0].title)}</b>${counts ? `<small class="apcount">${esc(counts)}</small>` : ''}${tools ? `<div class="mlinks">${tools}</div>` : ''}${tools && SEEN_NOTE[gkey] ? `<small class="apcount">${esc(SEEN_NOTE[gkey])}</small>` : ''}</div>` : ''}${list.map(rowHtml).join('')}`;
}
/** A section: its heading with how many wait, then one card of rows, the same kind together. */
function sectionHtml(key, label, list, doors = [], groups = []) {
  if (!list.length && !doors.length) return '';
  const kinds = new Map();
  for (const x of list) { const k = x.src === 'seen' ? `seen:${x.s.x.step}` : x.r ? groupKey(x.r) : `${x.src}:${x.title}`; kinds.set(k, [...(kinds.get(k) || []), x]); }
  const n = doors.length + list.filter((x) => !x.done).reduce((s, x) => s + (x.n || 1), 0);
  return `<h2 class="sec" id="apsec-${key}">${esc(label)} <small>${n}</small></h2><div class="card aplist">${doors.map(doorHtml).join('')}${[...kinds].map(([k, l]) => groupHtml(k, l, groups)).join('')}</div>`;
}

/** Done: what this admin decided on this visit, then where all of it is kept. */
function doneHtml() {
  return `${doneHere.length ? `<h2 class="sec">Decided on this visit <small>${doneHere.length}</small></h2><div class="card aplist">${doneHere.map((d) => `<div class="mrow apline nt"><div class="mbody"><p class="mhead"><span>${esc(d.title)}</span>${d.amount ? `<b class="amt">${esc(R(d.amount))}</b>` : ''}</p><p class="muted mdesc">${esc([d.who, d.code].filter(Boolean).join(' · '))}</p><p class="apst"><span class="apchip done">${esc(d.how)}</span></p></div></div>`).join('')}</div>`
    : '<p class="muted">Nothing decided on this visit yet.</p>'}
    <button class="btn alt" type="button" data-go="log">Activity log${icon('chev', 'i ich')}</button><button class="btn alt" type="button" data-go="bankgap" data-tab="did">What Claude did${icon('chev', 'i ich')}</button>`;
}

function paint(o) {
  const lim = o.limits || {}, sum = o.counts || {}, p = approvalParts(), me = { email: String(S.me.email || '').toLowerCase() };
  items = allItems(o.rows || [], p);
  const doors = familyDoors((S.todo || {}).requests, approvers(), me, familyFixes(o.rows, p.fixes)), c = tabCounts(items, doors);
  const here = items.filter((x) => x.tab === tab);
  const lists = tab === 'me' ? SECTIONS.map(([k, label]) => sectionHtml(k, label, here.filter((x) => x.sec === k), k === 'family' ? doors.filter((d) => d.me) : [], o.groups))
    : tab === 'others' ? [sectionHtml('family', 'Families: other admins approve', [], doors.filter((d) => !d.me)),
      sectionHtml('mine', 'Asked or accepted by you', here.filter((x) => !x.r || x.r.state === 'yours'), [], o.groups), sectionHtml('rest', 'For another admin', here.filter((x) => x.r && x.r.state !== 'yours'), [], o.groups)] : [];
  const none = !lists.some(Boolean) && !reading && !loadErr;
  $('ap').innerHTML = `<div class="tabs aptabs" role="group" aria-label="Approvals">${TABS.map(([k, label]) => { const n = c[k] || 0; return `<button type="button" data-aptab="${k}" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}">${label}${n ? ` <span class="tc">${n}</span>` : ''}</button>`; }).join('')}</div>
    ${tab !== 'done' && Number(sum.n || 0) ? `<p class="muted apsum">${esc([`${Number(sum.n)} waiting`, sum.toAccept ? `${Number(sum.toAccept)} you can accept` : '', sum.toConfirm ? `${Number(sum.toConfirm)} you can confirm` : ''].filter(Boolean).join(' · '))}</p>` : ''}
    <div id="ap-res" aria-live="polite"></div>
    ${loadErr ? '<p><b>What Claude left could not be read.</b></p><div id="ap-fail"></div>' : ''}
    ${o.proposalsError ? `<p class="msg err">Claude's proposals could not be read: ${esc(o.proposalsError)}</p>` : ''}
    ${tab === 'done' ? doneHtml() : `${panes() ? '<div class="split beside"><div class="slist" data-scrolls="inbox" role="group" aria-label="Approvals">' : ''}${lists.join('')}
    ${reading ? '<p class="muted" role="status">Checking what else is waiting…</p>' : ''}
    ${none ? `<div class="empty"><span class="eic ok" aria-hidden="true"><svg class="i"><use href="#i-check"/></svg></span><p>${tab === 'me' ? 'Nothing waiting for you. Well done.' : 'Nobody is waiting on another admin.'}</p>${tab === 'me' && c.others ? `<button class="link inl" type="button" data-aptab="others">See the ${c.others} with others</button>` : ''}</div>` : ''}
    <details class="fold aphow"><summary>How this works</summary><p class="muted">Everything Claude left for a person, and what another admin asked for. Claude only suggests. A full admin accepts; ${o.alone ? 'you, or a different full admin, open' : 'a different full admin opens'} it (tap it: the slip and the bank line show here) and ${o.alone ? 'confirm. "Super admin confirms alone" is on, so you may confirm what you accepted' : 'confirms'}. A proposal that moves no money can show its bank line and slip on its row, so there is nothing to open. A row that moves money is opened first; then it can be ticked. Many ticked are sent in batches (${Number(lim.step || 25)} at a time; Confirm ${Number(lim.money || 10)} that change money, or 10 that Claude saw in the bank). A family payment is approved on its own card, always by two people.</p></details>
    <div class="mlinks apfoot"><button class="link inl" type="button" data-go="bankgap" data-tab="did">What Claude did</button><button class="link inl" type="button" data-go="society" data-tab="claude">Claude's switch and limits</button><button class="link inl" type="button" data-go="payers">Payer register</button></div>${panes() ? `</div>${paneHtml('ap-pane')}</div>` : ''}`}
    <div class="apbar" id="ap-bar" hidden>
      <div class="apbrow"><p><b id="ap-n"></b><span class="muted" id="ap-n2"></span></p><button class="link inl" type="button" id="ap-downgo" aria-expanded="false" aria-controls="ap-down">Turn down</button>
      <div class="apbgo"><button class="btn alt" type="button" id="ap-unaccept">Take back my accept</button><button class="btn" type="button" id="ap-accept">Accept</button><button class="btn" type="button" id="ap-confirm">Confirm</button></div></div>
      <div id="ap-down" hidden><p class="muted">Why is it turned down?</p><div class="apchips">${CHIPS.map(([k, label]) => `<button class="btn alt sm" type="button" data-apreject="${k}">${label}</button>`).join('')}</div>
        <label for="ap-note">Note (optional)</label><input id="ap-note" maxlength="120" autocomplete="off"></div>
    </div>`;
  if (loadErr) readFailed($('ap-fail'), loadErr, load); // 2.97.0
  wire(o);
  placeOpen();
  count();
  if (tab === 'me') paintNext(); else if ($('todonext')) $('todonext').innerHTML = '';
  if (!reading) readNames();
}
/** Draw one row again (opened, closed, or its tick box is there now), keeping the rest of the page as it is. */
function paintRow(key) {
  const el = document.querySelector(`#ap [data-aprow="${CSS.escape(key)}"]`), it = items.find((x) => x.key === key);
  if (!el || !it) return null;
  el.outerHTML = rowHtml(it);
  const now = document.querySelector(`#ap [data-aprow="${CSS.escape(key)}"]`);
  wireRows(now, last || {});
  placeOpen();
  return now;
}
/**
 * 2.98.0, on a laptop: the opened row's slip, bank line and buttons (already wired) move from the row to the right of the list, under its
 * name. With none opened, the first row is only shown there: its words and one button to open it. Showing it asks the server nothing, so
 * it is never kept as opened, has no tick box and nothing to accept (wide.js paneRow); a tap opens it, by the same call as its row.
 */
function placeOpen() {
  const pane = $('ap-pane'); if (!pane) return;
  const here = items.filter((x) => x.tab === tab), rowOf = (key) => document.querySelector(`#ap [data-aprow="${CSS.escape(key)}"]`);
  const first = [...document.querySelectorAll('#ap .slist [data-aprow]')].map((el) => el.dataset.aprow);
  const { key, opened: isOpen } = paneRow(first, openKey, new Set(openKey ? [openKey] : [])), it = here.find((x) => x.key === key), row = it && rowOf(key);
  document.querySelectorAll('#ap .apline.shown').forEach((el) => el.classList.remove('shown'));
  document.querySelectorAll('#ap [data-apopen]').forEach((b) => b.setAttribute('aria-current', String(isOpen && b.dataset.apopen === key)));
  if (!row) { pane.innerHTML = ''; pane.hidden = true; return; }
  pane.hidden = false;
  const who = [it.name ? esc(nameCase(it.name)) : it.who ? `<span data-apwho="${esc(it.who)}">${esc(names.get(it.who) || it.who)}</span>` : '', esc(it.code)].filter(Boolean).join(' · ');
  const ev = isOpen && (row.querySelector('.apev') || $(idOf(key))); // drawn just now, or here already
  pane.setAttribute('aria-label', it.title);
  pane.innerHTML = `<div class="card appane"><div class="aphead"><div><h2>${esc(it.title)}</h2><p class="muted">${who}</p></div>${it.amount ? `<b class="amt">${esc(R(it.amount))}</b>` : ''}</div></div>`;
  const card = pane.firstChild;
  if (isOpen) { if (ev) card.append(ev); return; }
  row.classList.add('shown');
  const words = it.r ? `<p>${esc(it.r.what)}</p>${it.r.why ? `<p class="mwhy">Why: ${esc(it.r.why)}</p>` : ''}${doesHtml(it.r)}` : '';
  card.insertAdjacentHTML('beforeend', `${words}<button class="btn" type="button">${it.src === 'inbox' ? 'Open the slip and the bank line' : 'Open this one'}</button>${it.src === 'inbox' ? '<p class="muted">It counts as opened by you only when you open it.</p>' : ''}`);
  card.querySelector('.btn').onclick = () => toggle(key);
}

/** A row to confirm whose slip and bank line this admin has not opened. 2.93.3: a seen mark has neither; it is looked for on the statement. */
const unopened = (key) => !isMark(key) && !opened.has(key);
/** What is ticked, and whether one tap may send it (the server checks again). The bar shows only when something is ticked. */
function count() {
  const bar = $('ap-bar'); if (!bar) return;
  const rows = tickRows().filter((r) => ticked.has(r.key)), marks = rows.filter((r) => isMark(r.key)); // 2.93.3
  const notOpen = rows.filter((r) => r.tick === 'confirm' && unopened(r.key)).length;
  const acc = rows.filter((r) => r.tick === 'accept').length, conf = rows.filter((r) => r.tick === 'confirm').length;
  const down = rows.filter((r) => r.tick === 'reject').length, over = rows.filter((r) => r.tick === 'confirm' && r.over).length;
  const back = rows.filter((r) => r.tick === 'unaccept').length; // 2.88.9
  const downable = rows.length - back - marks.length, toCount = marks.filter((r) => r.tick === 'confirm').length;
  const notes = [toCount ? `Confirm makes ${toCount} count for paying a family` : '',
    marks.length && downable ? `Turn down leaves out the ${marks.length} Claude saw in the bank` : '', over ? `${over} as the admin Claude works for` : '', down ? `${down} to turn down only` : '', notOpen ? `${notOpen} not opened yet (open before Confirm)` : ''].filter(Boolean).join(' · ');
  bar.hidden = !rows.length;
  $('ap-n').textContent = `${rows.length} ticked`; $('ap-n2').textContent = notes ? ` ${notes}` : '';
  // A button waiting for its second tap starts again when what is ticked changes: the second tap never sends something else.
  const btn = (id, n, label, alt) => { const b = $(id); b.hidden = !n; delete b.dataset.armed; b.textContent = label; b.classList.toggle('alt', alt); };
  btn('ap-accept', acc, `Accept ${acc}`, conf > 0); btn('ap-confirm', conf, `Confirm ${conf}`, false); btn('ap-unaccept', back, `Take back ${back}`, true);
  $('ap-downgo').hidden = !downable;
  document.querySelectorAll('#ap [data-aptickall]').forEach((b) => { b.textContent = allWords(tickRows().filter((r) => groupKey(r) === b.dataset.aptickall && inAll(r))); });
  if (!downable) openDown(false);
}
/** The reasons to turn the ticked ones down, in the bar. */
function openDown(on) {
  const d = $('ap-down'), b = $('ap-downgo'); if (!d || !b) return;
  d.hidden = !on; b.setAttribute('aria-expanded', String(on));
}

/** Show a row's slip and bank line (the server keeps that this admin opened it). */
function evHtml(ev) {
  if (panes()) { // 2.98.0: the slip and the bank line side by side, the slip as a picture when it is one
    const l = (ev.lines || []).map((x) => `<dl class="wtab"><div><dt>Date</dt><dd>${esc(x.d)}</dd></div><div><dt>Words</dt><dd>${esc(x.desc)}</dd></div><div><dt>Amount</dt><dd>${esc(R(x.in))} in</dd></div><div><dt>Balance</dt><dd>${esc(R(x.bal))}</dd></div></dl>`).join('');
    const f = (ev.facts || []).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
    return `<div class="evcols"><div><h3 class="sec">The slip</h3>${(ev.slips || []).map((x) => slipThumb({ ...x, image: !!x.url && !/\.pdf(\?|$)/i.test(x.url) })).join('') || '<p class="muted">No slip.</p>'}</div><div><h3 class="sec">The bank line</h3>${l || '<p class="muted">No saved bank line.</p>'}</div></div>${f ? `<dl class="wtab">${f}</dl>` : ''}`;
  }
  const slips = (ev.slips || []).map((s) => `<p><a class="btn alt sm" href="${esc(s.url || s.drive)}" target="_blank" rel="noopener">Slip of ${esc(s.payNo)}${s.drive ? ' (Google Drive)' : ''}</a></p>`).join('');
  const lines = (ev.lines || []).map((l) => `<p class="muted">Bank line ${esc(l.d)}: ${esc(R(l.in))} in, balance ${esc(R(l.bal))}. ${esc(l.desc)}</p>`).join('');
  const facts = (ev.facts || []).map(([k, v]) => `<p class="muted">${esc(k)}: ${esc(v)}</p>`).join('');
  return `${slips || '<p class="muted">No slip.</p>'}${lines || '<p class="muted">No saved bank line.</p>'}${facts}`;
}

const failed = (e) => toast(e);
/** Which went through and why the others did not. */
/**
 * 2.88.2 (the owner, 25 Dec 2026: "so many errors"): after a run, one tidy line ("18 accepted · 7 not done") and a fold with each row
 * not done and its plain reason. A reason that is expected and harmless (already done, waiting for a second admin: the server marks it
 * harmless) is neutral; only a real "no" is red. Each row in the list below says its own reason too (the server keeps it on the row).
 */
function said(out, word, stopText = '', rows = new Map()) {
  const res = (out && out.results) || [], bad = res.filter((x) => !x.ok), good = res.filter((x) => x.ok);
  const step = { accepted: 'accept', confirmed: 'confirm', 'turned down': 'reject', 'taken back': 'unaccept' }[word];
  const real = bad.filter((x) => !x.harmless), already = bad.filter((x) => x.already).length;
  const head = out.stopped ? stopText || summaryText(step, out) : batchWords(word, good.length, bad.length - already, already);
  // 2.127.0: each row by the name it has in the list (a bank line repair was "move-L1df…-3" here, its own key).
  const code = (key) => { const d = rows.get(key); return (d && (rowCode(d) || rowTitle(d))) || key.split(':')[1]; };
  const name = (key) => { const d = rows.get(key), t = d ? rowTitle(d) : '', c = code(key); return t && t !== c ? `${t} · ${c}` : c; };
  const row = (x) => `<li><b>${esc(name(x.key))}</b>: ${esc(newNames(x.error))}</li>`;
  const box = $('ap-res');
  if (box) box.innerHTML = `<div class="card"><p><b>${esc(head)}</b></p>
    ${bad.length ? `<details class="fold"><summary>${esc(`Why ${bad.length} ${bad.length === 1 ? 'was' : 'were'} not done`)}</summary>
      ${real.length ? `<ul class="msg err">${real.map(row).join('')}</ul>` : ''}${bad.length > real.length ? `<ul class="muted">${bad.filter((x) => x.harmless).map(row).join('')}</ul>` : ''}</details>` : ''}
    ${good.length ? `<details class="fold"><summary>${esc(`The ${good.length} ${word}`)}</summary><p class="muted">${esc(good.map((x) => code(x.key)).join(', '))}</p></details>` : ''}</div>`;
  toast(head, out.stopped || real.length ? 'problem' : good.length ? 'done' : 'hint');
}
/** How a decided row reads in Done. */
const HOW = { accept: 'Accepted', confirm: 'Confirmed', reject: 'Turned down', unaccept: 'Accept taken back' };
/** "18 accepted · 2 already done · 5 not done" (the same words as the server's approvals.batchLine). */
const batchWords = (word, good, bad, already = 0) => `${good} ${word}${already ? ` · ${already} already done` : ''}${bad ? ` · ${bad} not done` : ''}`;
/**
 * 2.88.2: sends the rows in batches of the server's limits, one after another, saying how far it is; each row done says Done at once.
 * A batch that does not reach the server (or is refused as a whole) stops it: the page says what was done. Then the inbox is read again.
 */
function send(step, keys, b, extra = {}, { asked = false } = {}) {
  if (!keys.length) return toast('Tick at least one.', 'hint');
  const word = { accept: 'accepted', confirm: 'confirmed', reject: 'turned down', unaccept: 'taken back' }[step];
  const byKey = new Map(tickRows().map((r) => [r.key, r]));
  const rows = [...keys.filter((k) => !isMark(k)), ...keys.filter(isMark)].map((k) => byKey.get(k) || { key: k, changes: 'money' }); // 2.93.3: seen marks last, so the calls are few
  // 2.88.5: an Accept holding rows that only one other admin (or nobody) could confirm asks first, instead of "Tap again".
  if (step === 'accept' && !asked) {
    const warned = warnedOf(rows);
    if (warned.length) {
      askWarned(warned.length, rows.length).then((ans) => {
        if (ans === 'all') send(step, keys, b, extra, { asked: true });
        else if (ans === 'leave') {
          const out = new Set(warned.map((r) => r.key));
          out.forEach((k) => ticked.delete(k));
          const box = $('ap');
          if (box) box.querySelectorAll('[data-aptick]').forEach((c) => { c.checked = ticked.has(c.dataset.aptick); });
          count();
          const rest = keys.filter((k) => !out.has(k));
          if (rest.length) send(step, rest, b, extra, { asked: true });
          else toast(`Left out ${out.size}. Nothing was accepted.`, 'hint');
        }
      });
      return;
    }
  }
  // 2.88.6: the batch's id the server answers goes back with the rest (the same reason; the server checks it again each call).
  let ovBatch = '';
  const call = async (batch, text) => {
    if (batch.every(isMark)) return seenMany(step, batch, text); // 2.93.3: a batch is all seen marks or none (apbatch.js batchesOf)
    const r = await run('adminApprovalsDecide', { step, keys: batch, ...extra, ...(extra.ov ? { ov: { ...extra.ov, ...(ovBatch ? { batch: ovBatch } : {}) } } : {}) }, text);
    if (r && r.batch) ovBatch = r.batch;
    return r;
  };
  const go = async () => {
    const out = await sendInBatches(step, rows, (last || {}).limits, call, ({ results }) => {
      for (const x of results || []) if (x && x.ok) { const d = byKey.get(x.key); if (d) noteDone({ key: d.key, title: rowTitle(d), amount: d.amount, who: names.get((d.bps || [])[0]) || (d.bps || [])[0] || '', code: rowCode(d), how: HOW[step] }); doneNow.add(x.key); ticked.delete(x.key); const el = document.querySelector(`[data-aprow="${CSS.escape(x.key)}"] .apst`); if (el) el.innerHTML = '<span class="apchip done">Done</span>'; }
    });
    ticked.clear(); S.approvals = null; openKey = ''; // To do's count is read again
    // 2.93.3: seen marks done stay on the page as Done; when some were not done, the marks are read again, so each says where it stands now.
    let marksRead = true;
    if (keys.some(isMark) && (out.stopped || out.results.some((x) => !x.ok))) {
      const was = S.waitMoney;
      await loadWaitMoney(true);
      if (S.waitMoney.failed) { S.waitMoney = was; marksRead = false; }
    }
    const fresh = await load(); // the rows done show their new state (also those of a call that failed after saving some)
    doneNow.clear();
    // A tie, a repair, a top-up or a fix is also in To do's own lists: read again, so what was decided is not shown a second time.
    if (keys.some((k) => /^(?:tie|rep|fix|tus|tuw):/.test(k))) { await loadTodo().catch(() => {}); if ($('ap')) paint(last || {}); }
    // 2.88.3: a call that failed may have saved some rows before it stopped: say what the inbox shows now, never "0 of 82".
    said(out, word, out.stopped ? afterStopText(step, out, fresh && marksRead ? tickRows() : null).text : '', byKey);
  };
  if (asked) go(); else twoStep(b, go); // the question was the second step
}

/**
 * 2.88.5: the bulk Accept's question when k of the n rows could be confirmed by only one other admin or nobody: 'all' (accept them
 * anyway), 'leave' (untick those and accept the rest) or null (cancelled).
 */
function askWarned(k, n) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const w = bulkWarnText(k, n);
    const d = document.createElement('div'); d.id = 'ask';
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">${esc(w.title)}</h2>
      <p class="muted">${esc(w.leaveNote)}</p>
      <button type="button" class="btn alt" id="ask-all">${esc(w.anyway)}</button><button type="button" class="btn" id="ask-leave">${esc(w.leave)}</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(d);
    const done = (v) => { document.removeEventListener('keydown', key, true); d.remove(); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
    document.addEventListener('keydown', key, true);
    d.querySelector('#ask-all').onclick = () => done('all');
    d.querySelector('#ask-leave').onclick = () => done('leave');
    d.querySelector('#ask-no').onclick = () => done(null);
    d.onclick = (e) => { if (e.target === d) done(null); };
    d.querySelector('#ask-leave').focus();
  });
}

/**
 * 2.88.6: the reason (at least 10 letters) and the tick, once for the batch (the askText question is the second step), then the rows in
 * batches with the same reason. The server checks it once a call and each row on its own.
 */
async function confirmOver(keys, k, b) {
  const q = overrideAsk(k, keys.length);
  const why = await askText(`${q.title} ${q.text}`, { label: `Why you confirm them yourself, at least ${OVERRIDE_MIN} letters (it goes in the log)`, ok: 'Confirm', tick: OVERRIDE_TICK });
  if (why == null) return;
  // 2.88.7: also refused here, before anything is sent, when the reason holds a cellphone, ID or account number (the server's words).
  const bad = overrideProblem(why, true); if (bad) return toast(bad, 'hint');
  send('confirm', keys, b, { ov: { why: why.trim(), own: true } }, { asked: true });
}

/**
 * 2.88.8: drop Claude's bank line repairs with one reason (the question is the second step). The server checks the reason again and
 * drops each row on its own (adminBankRepairDrop), with its own log line.
 */
async function dropRepairs(rows, b) {
  if (!rows.length) return;
  const q = dropAsk(rows);
  const why = await askText(q.title, { label: 'Why? (kept in the log)', value: DROP_WHY, ok: q.ok });
  if (why == null) return;
  const bad = dropProblem(why); if (bad) return toast(bad, 'hint');
  send('reject', rows.map((r) => r.key), b, { why: why.trim() }, { asked: true });
}

/** Tick or untick these rows by a link of their group (all of them ticked already: unticked), then draw the page again. */
function tickThese(rows, o) {
  const keys = rows.map((r) => r.key), all = keys.every((k) => ticked.has(k));
  keys.forEach((k) => (all ? ticked.delete(k) : ticked.add(k)));
  paint(o);
}
/** Only this row is ticked, and the reasons to turn it down are open. */
function turnDown(key) {
  ticked.clear(); ticked.add(key);
  document.querySelectorAll('#ap [data-aptick]').forEach((c) => { c.checked = ticked.has(c.dataset.aptick); });
  count(); openDown(true);
  const n = $('ap-down').querySelector('button'); if (n) n.focus({ preventScroll: true });
  toast('Choose why it is turned down\nWrong record, Already fixed or Not sure.', 'hint');
}
/** 2.88.9: a super admin takes back another admin's accept, with a reason (the question is the second step); the inbox is then read again. */
async function takeBack(key) {
  const why = await askText('Take back this accept?', { label: `Why, at least ${OVERRIDE_MIN} letters (it goes in the log)`, ok: 'Take back' });
  if (why == null) return;
  const bad = unacceptProblem(why); if (bad) return toast(bad, 'hint');
  let r;
  try { r = await run('adminProposalDecide', { step: 'unaccept', no: key.split(':')[1], why: why.trim() }, 'Saving…'); } catch (e) { return failed(e); }
  const no = ((r && r.results) || []).find((x) => !x.ok);
  ticked.clear(); openKey = '';
  await load();
  toast(no ? no.error : 'Accept taken back. It waits to be accepted again.', no ? 'problem' : 'done');
}
/** Open a row in place (the one that was open closes), or close it. */
function toggle(key) {
  const was = openKey, it = items.find((x) => x.key === key);
  if ($('ap-pane') && was === key) return showPane($('ap-pane')); // 2.98.0: beside the list it stays open until another is opened
  const show = () => {
    openKey = was === key ? '' : key;
    if (was && was !== key) paintRow(was);
    // The second one of its kind that is open now can be ticked with the others: its links ("Tick all 2") come with the whole list.
    const k = it && it.r && groupKey(it.r), more = k && (last.rows || []).filter((r) => groupKey(r) === k && inAll(r)).length > 1 && !document.querySelector(`#ap [data-aptickall="${CSS.escape(k)}"]`);
    if (more) paint(last || {});
    const el = more ? document.querySelector(`#ap [data-aprow="${CSS.escape(key)}"]`) : paintRow(key), b = el && el.querySelector('[data-apopen]');
    if ($('ap-pane')) showPane($('ap-pane')); else if (b) b.focus({ preventScroll: true });
    count();
  };
  if (!it || it.src !== 'inbox' || was === key) return show(); // To do's own cards and Claude's seen marks have everything on them already
  run('adminApprovalOpen', { key }, 'Opening…').then((ev) => { evs.set(key, evHtml(ev || {})); evAt = Date.now(); opened.add(key); show(); }, (e) => {
    // 2.87.2: nothing was shown, so nothing is kept as opened; the row says why ("Could not load the slip; try again.").
    const el = document.createElement('div');
    el.innerHTML = `<p class="msg err" role="alert">${esc(e.message || 'Could not load the slip; try again.')}</p>`;
    evs.set(key, el.innerHTML); show(); failed(e);
  });
}
function wireRows(box, o) {
  box.querySelectorAll('[data-aptick]').forEach((c) => { c.onchange = () => { if (c.checked) ticked.add(c.dataset.aptick); else ticked.delete(c.dataset.aptick); count(); }; });
  box.querySelectorAll('[data-apopen]').forEach((b) => { b.onclick = () => toggle(b.dataset.apopen); });
  box.querySelectorAll('[data-apshow]').forEach((b) => { b.onclick = () => showInline(b.dataset.apshow); }); // 2.88.3; on a row alone too
  // The buttons of an opened row: the same steps as the bar, for this row only.
  box.querySelectorAll('[data-apone]').forEach((b) => {
    b.onclick = () => {
      const key = b.dataset.key, step = b.dataset.apone, r = (o.rows || []).find((x) => x.key === key);
      if (!r) return;
      if (step === 'reject') return turnDown(key);
      if (step === 'confirm' && r.over) return confirmOver([key], 1, b);
      send(step, [key], b);
    };
  });
  box.querySelectorAll('[data-apback]').forEach((b) => { b.onclick = () => takeBack(b.dataset.apback); });
  box.querySelectorAll('[data-apdown]').forEach((b) => { b.onclick = () => turnDown(b.dataset.apdown); });
  // 2.88.2: Dismiss on a row that cannot go ahead as it is: only that row is ticked and the reasons to turn it down open.
  box.querySelectorAll('[data-apdismiss]').forEach((b) => {
    b.onclick = () => {
      // 2.88.8: a bank line repair is dropped with a reason box (the drop on Fix the money), not with the chips.
      const r = (o.rows || []).find((x) => x.key === b.dataset.apdismiss);
      if (r && r.group === 'rep') return dropRepairs([r], b);
      turnDown(b.dataset.apdismiss);
    };
  });
  moreWire(box, 'confirm'); // To do's cards: extra days and who pays for whom
  // 2.92.6: Claude's seen marks and other money waiting, decided on their row.
  box.querySelectorAll('[data-apseen]').forEach((b) => {
    b.onclick = () => twoStep(b, async () => {
      const it = items.find((x) => x.key === `seen:${b.dataset.apseen}`), yes = !!b.dataset.yes;
      const did = it ? await seenDecide(b.dataset.apseen, yes, yes ? b.dataset.step : '') : '';
      if (did) decidedHere(it, did === 'accepted' ? 'Accepted: a different admin confirms it' : did === 'confirmed' ? 'Seen in the bank' : 'Mark taken off');
    });
  });
  box.querySelectorAll('[data-apother]').forEach((b) => {
    const no = b.dataset.apother, it = () => items.find((x) => x.key === `other:${no}`);
    b.onclick = b.dataset.step === 'confirm'
      ? () => twoStep(b, () => run('adminOtherDecide', { no, decision: 'confirmed' }, 'Saving…').then(() => { toast('Confirmed. It is in the ledger.', 'done'); if (it()) decidedHere(it(), 'Confirmed'); }, (e) => toast(e)))
      : async () => {
        const note = await askText('Reject this?', { label: 'Why? (the admin who recorded it sees this)', reasons: 'notOther', ok: 'Reject', danger: true }); if (!note) return;
        run('adminOtherDecide', { no, decision: 'rejected', note }, 'Saving…').then(() => { toast('Rejected', 'done'); if (it()) decidedHere(it(), 'Rejected'); }, (e) => toast(e));
      };
  });
}

function wire(o) {
  const box = $('ap'), of = (g) => tickRows().filter((r) => groupKey(r) === g);
  wireRows(box, o);
  // Nothing stays ticked on a tab that is not shown.
  box.querySelectorAll('[data-aptab]').forEach((b) => { b.onclick = () => { tab = b.dataset.aptab; ticked.clear(); openKey = ''; paint(o); const on = box.querySelector('.aptabs .on'); if (on) on.focus({ preventScroll: true }); }; });
  box.querySelectorAll('[data-aptickall]').forEach((b) => { b.onclick = () => tickThese(of(b.dataset.aptickall).filter(inAll), o); }); // 2.88.2: only rows that can go now
  // 2.88.6: the stuck rows of a group, for Turn down (tapped again: unticked).
  box.querySelectorAll('[data-aptickstuck]').forEach((b) => { b.onclick = () => tickThese(stuckOf(of(b.dataset.aptickstuck).filter(tickable)), o); });
  /** 2.88.6: ticked rows Accept and Confirm leave out (stuck ones: Turn down only), said in a short note. */
  const skipped = () => skipNote([...ticked].filter((k) => (o.rows || []).some((r) => r.key === k && r.tick === 'reject')).length);
  box.querySelectorAll('[data-apacceptkind]').forEach((b) => {
    b.onclick = () => send('accept', of(b.dataset.apacceptkind).filter((r) => r.state === 'accept' && goesNow(r)).map((r) => r.key), b);
  });
  const acc = $('ap-accept');
  if (acc) acc.onclick = () => {
    const keys = [...ticked].filter((k) => tickRows().some((r) => r.key === k && r.tick === 'accept')), note = skipped();
    if (note) toast(note, 'hint');
    if (keys.length || !note) send('accept', keys, acc);
  };
  const conf = $('ap-confirm');
  if (conf) conf.onclick = () => {
    const keys = [...ticked].filter((k) => tickRows().some((r) => r.key === k && r.tick === 'confirm'));
    const notOpen = keys.filter(unopened), note = skipped();
    if (notOpen.length) return toast(`Open ${notOpen.map((k) => k.split(':')[1]).slice(0, 5).join(', ')} first\nTap each line.`, 'hint');
    if (note) toast(note, 'hint');
    if (!keys.length) { if (!note) toast('Tick at least one.', 'hint'); return; }
    const k = keys.filter((x) => (o.rows || []).some((r) => r.key === x && r.over)).length;
    if (!k) return send('confirm', keys, conf);
    // 2.88.6: one reason and one tick for every row confirmed as the admin Claude works for; the others go through as usual.
    confirmOver(keys, k, conf);
  };
  const down = $('ap-downgo'); if (down) down.onclick = () => openDown($('ap-down').hidden);
  // 2.88.9: rows ticked to take an accept back are never turned down with the others. 2.93.3: nor are Claude's seen marks.
  box.querySelectorAll('[data-apreject]').forEach((b) => { b.onclick = () => send('reject', [...ticked].filter((k) => !isMark(k) && !(o.rows || []).some((r) => r.key === k && r.tick === 'unaccept')), b, { chip: b.dataset.apreject, note: ($('ap-note') || {}).value || '' }); });
  // 2.88.9: "Tick the ones you accepted" (tapped again: unticked), and Take back my accept for the rows ticked for it.
  box.querySelectorAll('[data-aptickmine]').forEach((b) => { b.onclick = () => tickThese(mineOf(of(b.dataset.aptickmine).filter(tickable)), o); });
  const unacc = $('ap-unaccept');
  if (unacc) unacc.onclick = () => {
    const keys = [...ticked].filter((k) => (o.rows || []).some((r) => r.key === k && r.tick === 'unaccept'));
    if (!keys.length) return toast('Tick the ones you accepted first\nUse "Tick the ones you accepted".', 'hint');
    send('unaccept', keys, unacc);
  };
  box.querySelectorAll('[data-apdropall]').forEach((b) => {
    b.onclick = () => dropRepairs(dropRows(of(b.dataset.apdropall).filter((r) => !doneNow.has(r.key))), b);
  });
}
